import { OPENAI_PROVIDER } from "../config.js";
import { GPT_IMAGE_TIMEOUT_MS, imageMimeOf, type ImageGenResult } from "./shared.js";

export type OpenAIImageQuality = "low" | "medium" | "high";
export type OpenAIImageSize = "1024x1024" | "1024x1536" | "1536x1024";

/**
 * Tokeny GPT Image 2 (OpenAI direct) za 1M — cennik OFICJALNY, cytat z
 * https://developers.openai.com/api/docs/pricing#image-generation (pobrany
 * 2026-07-15): text input **$5**, image input **$8**, image output **$30**.
 *
 * NIE „poprawiać" outputu z powrotem na $32/M (siedziało tu do 2026-07-15 i
 * zawyżało KAŻDY obraz sync o ~6,7%). $30/M to jedyna stawka spójna z tabelą
 * per-obraz OPENAI_IMAGE_PRICES niżej, która pochodzi z tego samego cennika:
 *   • high 1024×1536: 5500 tok × $30/M = $0.165 = cena z tabeli ✓ (× $32/M = $0.176 ✗)
 *   • medium 1024×1536: 1372 tok × $30/M = $0.041 ✓
 *   • high 1024×1024: ~7000 tok × $30/M = $0.211 ✓
 * Po $32/M nie zgadza się ŻADNA z nich — tabela i stawka tokenowa muszą się
 * domykać, bo opisują ten sam obraz. To, że Gemini Flash Lite Image ma ten sam
 * $30/M za obraz, jest przypadkiem, a nie zanieczyszczeniem cennika.
 */
const OPENAI_TEXT_INPUT_PER_TOKEN = 5 / 1e6;
const OPENAI_IMAGE_INPUT_PER_TOKEN = 8 / 1e6;
const OPENAI_IMAGE_OUTPUT_PER_TOKEN = 30 / 1e6;

/** Cennik per obraz (fallback, gdy odpowiedź nie zwróci usage) — stawki OpenAI 2026-04-21. */
const OPENAI_IMAGE_PRICES: Record<OpenAIImageQuality, Record<OpenAIImageSize, number>> = {
  low: { "1024x1024": 0.006, "1024x1536": 0.005, "1536x1024": 0.005 },
  medium: { "1024x1024": 0.053, "1024x1536": 0.041, "1536x1024": 0.041 },
  high: { "1024x1024": 0.211, "1024x1536": 0.165, "1536x1024": 0.165 },
};

/**
 * Sufit obrazów wejściowych /images/edits dla modeli GPT Image (w tym gpt-image-2
 * i snapshotu gpt-image-2-2026-04-21): API reference OpenAI, opis parametru
 * `image` — „You can provide up to 16 images." (DALL·E 2 = 1 obraz, stąd mit).
 * Nadmiar rzuca, NIGDY nie obcina: prompt nazywa referencje ref1…refN po kolei,
 * więc urwana lista zostawia model z instrukcjami o obrazach, których nie dostał.
 */
const OPENAI_EDIT_REFERENCE_LIMIT = 16;

/**
 * GPT Image 2 BEZPOŚREDNIO przez OpenAI (nie OpenRouter — tam brak Images API,
 * a droga chat/completions dropuje size/quality). Bez referencji → JSON
 * /images/generations; z referencjami → multipart /images/edits (do 16 obrazów,
 * input_fidelity pomijamy — w v2 wyłączone). Obraz wraca ZAWSZE jako b64_json.
 * Koszt: usage (tokeny × stawki) gdy jest, inaczej cennik per obraz.
 */
export async function generateGptImage(p: {
  apiKey: string;
  model: string;
  prompt: string;
  references?: Buffer[];
  /**
   * MASKA INPAINTINGU (opcjonalna, tylko z referencjami → /images/edits). Kontrakt
   * OpenAI: PNG z kanałem alfa, DOKŁADNIE te same wymiary co obraz, a
   * PRZEZROCZYSTE piksele wyznaczają obszar DO REGENERACJI (reszta wraca
   * nietknięta). Maska odnosi się do PIERWSZEGO obrazu `image[]`, więc wysyłający
   * powinien podać dokładnie jedną referencję (patrz runWorkshopEdit).
   * Przygotowanie bajtów (wymiary, PNG, alfa): workshopEditMask.normalizeMask.
   */
  mask?: Buffer;
  size?: OpenAIImageSize;
  quality?: OpenAIImageQuality;
}): Promise<ImageGenResult> {
  const size = p.size ?? "1024x1024";
  const quality = p.quality ?? "medium";
  const refs = p.references || [];
  if (refs.length > OPENAI_EDIT_REFERENCE_LIMIT) {
    throw new Error(
      `OpenAI ${p.model}: ${refs.length} referencji przekracza limit /images/edits ` +
        `(${OPENAI_EDIT_REFERENCE_LIMIT}). Usuń nadmiar w projekcie.`,
    );
  }

  let res: Response;
  if (refs.length) {
    const form = new FormData();
    form.set("model", p.model);
    form.set("prompt", p.prompt);
    form.set("size", size);
    form.set("quality", quality);
    for (const buf of refs) {
      const mime = imageMimeOf(buf);
      form.append(
        "image[]",
        new Blob([new Uint8Array(buf)], { type: mime }),
        mime === "image/webp" ? "ref.webp" : "ref.png",
      );
    }
    // Maska idzie OBOK obrazów, zawsze jako PNG (alfa) — wiąże się z image[0].
    if (p.mask) {
      form.set("mask", new Blob([new Uint8Array(p.mask)], { type: "image/png" }), "mask.png");
    }
    res = await fetch(`${OPENAI_PROVIDER.baseURL}/images/edits`, {
      method: "POST",
      headers: { Authorization: `Bearer ${p.apiKey}` },
      body: form,
      signal: AbortSignal.timeout(GPT_IMAGE_TIMEOUT_MS),
    });
  } else {
    res = await fetch(`${OPENAI_PROVIDER.baseURL}/images/generations`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${p.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: p.model, prompt: p.prompt, size, quality, n: 1 }),
      signal: AbortSignal.timeout(GPT_IMAGE_TIMEOUT_MS),
    });
  }

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    throw new Error(`OpenAI ${p.model} ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64 || typeof b64 !== "string") {
    throw new Error(
      `OpenAI images: brak b64_json w odpowiedzi (${JSON.stringify(json).slice(0, 300)})`,
    );
  }
  // Koszt z realnych tokenów usage; brak usage → deterministyczny cennik per obraz.
  const inTok = Number(json?.usage?.input_tokens);
  const outTok = Number(json?.usage?.output_tokens);
  // INPUT rozbijamy na text ($5/M) i obraz ($8/M) TYLKO wtedy, gdy odpowiedź sama
  // niesie `usage.input_tokens_details` — API reference zna tam `text_tokens`/
  // `image_tokens`, ale zastrzega cały obiekt usage jako „For gpt-image-1 only",
  // więc dla v2 nie jest to zagwarantowane. Bez rozbicia NIE zgadujemy proporcji:
  // cały input idzie po $8/M, czyli po GÓRNEJ granicy (text jest tańszy) — świadome,
  // mikroskopijne zawyżenie (~$0.0003 na kotwicy) zamiast zmyślonego podziału.
  const det = json?.usage?.input_tokens_details;
  const imgInTok = Number(det?.image_tokens);
  const txtInTok = Number(det?.text_tokens);
  const inCost =
    isFinite(imgInTok) && isFinite(txtInTok) && imgInTok + txtInTok > 0
      ? imgInTok * OPENAI_IMAGE_INPUT_PER_TOKEN + txtInTok * OPENAI_TEXT_INPUT_PER_TOKEN
      : inTok * OPENAI_IMAGE_INPUT_PER_TOKEN;
  const cost =
    isFinite(inTok) && isFinite(outTok) && inTok + outTok > 0
      ? inCost + outTok * OPENAI_IMAGE_OUTPUT_PER_TOKEN
      : OPENAI_IMAGE_PRICES[quality][size];
  return { buffer: Buffer.from(b64, "base64"), cost, raw: json };
}
