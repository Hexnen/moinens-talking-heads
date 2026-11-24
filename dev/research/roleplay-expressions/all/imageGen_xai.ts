import { XAI_PROVIDER } from "../config.js";
import { GPT_IMAGE_TIMEOUT_MS, imageMimeOf, type ImageGenResult } from "./shared.js";

export type XaiResolution = "1k" | "2k";

/**
 * Błąd żądania xAI z KOSZTEM pobranym mimo niepowodzenia (chargedCost) — xAI kasuje
 * za odrzucony obraz (np. moderacja treści). Kolejka księguje chargedCost jako wasted.
 */
export class XaiError extends Error {
  status = 0;
  code = "";
  moderated = false;
  chargedCost = 0;
}

/**
 * Cennik xAI Grok Imagine (grok-imagine-image-quality) — FALLBACK, gdy odpowiedź nie
 * niesie usage. Realny koszt bierzemy z `usage.cost_in_usd_ticks` (patrz niżej); cennik
 * to tylko awaryjne oszacowanie: baza za rozdzielczość + $0.01 za KAŻDĄ referencję.
 */
const XAI_IMAGE_PRICE: Record<XaiResolution, number> = { "1k": 0.05, "2k": 0.07 };
const XAI_REF_INPUT_PRICE = 0.01;
/** xAI i2i przyjmuje maks. 3 referencje (docs + zmierzone). Nadmiar rzuca, NIGDY nie obcina. */
const XAI_MAX_REFERENCES = 3;
/** Przelicznik `usage.cost_in_usd_ticks` → USD (zmierzone: 500000000 ticks = $0.05 @1k). */
const XAI_TICKS_PER_USD = 1e10;

/**
 * xAI Grok Imagine (Warsztat: model „grok" + silnik sekcji NSFW). ZMIERZONE realnym
 * kluczem (docs.x.ai bywały niedostępne):
 *  - txt2img (bez referencji): JSON POST /images/generations.
 *  - i2i (z referencjami): JSON POST /images/edits z polem `image_url` = TABLICA data-URI
 *    (do 3). UWAGA: xAI NIE przyjmuje multipartu na edycji (415 „Expected application/json") —
 *    obraz idzie inline stringiem, nie jako część pliku (inaczej niż OpenAI /images/edits).
 * Obraz wraca jako `data[0].b64_json`. xAI używa `aspect_ratio` (nie size) + `resolution`
 * (1k/2k) i NIE ma sztywnej bramki treści — stąd jedyny provider dopuszczony w NSFW.
 * Koszt REALNY z `usage.cost_in_usd_ticks / 1e10`; cennik tylko jako fallback.
 */
export async function generateWithXai(p: {
  apiKey: string;
  model: string;
  prompt: string;
  references?: Buffer[];
  /** Aspekt kadru (xAI `aspect_ratio`); puste = "1:1". Sylwetka/NSFW → "2:3" (pion). */
  aspectRatio?: string;
  /** Rozdzielczość wyjścia; puste = "1k" ($0.05); "2k" = $0.07. */
  resolution?: XaiResolution;
}): Promise<ImageGenResult> {
  const aspectRatio = p.aspectRatio || "1:1";
  const resolution: XaiResolution = p.resolution === "2k" ? "2k" : "1k";
  const refs = p.references || [];
  if (refs.length > XAI_MAX_REFERENCES) {
    throw new Error(
      `xAI ${p.model}: ${refs.length} referencji przekracza limit i2i ` +
        `(${XAI_MAX_REFERENCES}). Usuń nadmiar w projekcie.`,
    );
  }

  // Referencje inline jako data-URI (base64) — obie ścieżki xAI to JSON.
  const dataUris = refs.map((buf) => `data:${imageMimeOf(buf)};base64,${buf.toString("base64")}`);
  const body: Record<string, unknown> = {
    model: p.model,
    prompt: p.prompt,
    response_format: "b64_json",
    aspect_ratio: aspectRatio,
    resolution,
  };
  // Bez referencji → txt2img (n:1); z referencjami → i2i z `image_url` (tablica data-URI).
  const endpoint = refs.length ? "/images/edits" : "/images/generations";
  if (refs.length) body.image_url = dataUris;
  else body.n = 1;

  const res = await fetch(`${XAI_PROVIDER.baseURL}${endpoint}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${p.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GPT_IMAGE_TIMEOUT_MS),
  });

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    // xAI KASUJE nawet za odrzucony obraz: błąd (np. moderacja treści
    // „imagine:content-moderated") niesie usage.cost_in_usd_ticks. Wyciągamy ten
    // koszt i dołączamy do wyjątku (chargedCost) — kolejka księguje go jako
    // WASTED, żeby spend projektu nie kłamał (memory: zawsze realny koszt).
    let errBody: any = null;
    try {
      errBody = JSON.parse(detail);
    } catch {
      /* nie-JSON */
    }
    const ticks = Number(errBody?.usage?.cost_in_usd_ticks);
    const chargedCost = isFinite(ticks) && ticks > 0 ? ticks / XAI_TICKS_PER_USD : 0;
    const code = typeof errBody?.code === "string" ? errBody.code : "";
    const moderated = code === "imagine:content-moderated" || /content.?moderat/i.test(detail);
    const human = moderated
      ? "odrzucone przez moderację treści xAI"
      : errBody?.error || detail.slice(0, 300);
    const err = new XaiError(
      `xAI ${p.model} ${res.status}: ${human}` +
        (chargedCost > 0 ? ` — xAI pobrał $${chargedCost.toFixed(4)} mimo odrzucenia` : ""),
    );
    err.status = res.status;
    err.code = code;
    err.moderated = moderated;
    err.chargedCost = chargedCost;
    throw err;
  }

  const json: any = await res.json();
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64 || typeof b64 !== "string") {
    throw new Error(
      `xAI images: brak b64_json w odpowiedzi (${JSON.stringify(json).slice(0, 300)})`,
    );
  }
  // Koszt REALNY z usage; brak/0 → deterministyczny fallback z cennika.
  const ticks = Number(json?.usage?.cost_in_usd_ticks);
  const cost =
    isFinite(ticks) && ticks > 0
      ? ticks / XAI_TICKS_PER_USD
      : XAI_IMAGE_PRICE[resolution] + refs.length * XAI_REF_INPUT_PRICE;
  return { buffer: Buffer.from(b64, "base64"), cost, raw: json };
}
