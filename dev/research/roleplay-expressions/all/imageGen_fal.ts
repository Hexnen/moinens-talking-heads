import { FAL_PROVIDER } from "../config.js";
import {
  GEN_TIMEOUT_MS,
  fetchImageBuffer,
  type ImageGenParams,
  type ImageGenResult,
} from "./shared.js";

/**
 * Cennik fal.ai per jednostka rozliczeniowa (x-fal-billable-units). Klein 4b edit ≈ $0.01
 * za megapiksel = ~1.0 jednostka na obraz 1MP (square_hd 1024² ≈ 1.05 MP). fal nie zwraca
 * kosztu w body — bierzemy liczbę jednostek z nagłówka i mnożymy przez tę stawkę.
 */
const FAL_UNIT_PRICE: Record<string, number> = {
  "fal-ai/flux-2/klein/4b/edit": 0.01,
};
/** Domyślna stawka za jednostkę, gdy model nie jest w cenniku (best-effort ~ klein). */
const FAL_DEFAULT_UNIT_PRICE = 0.01;
/** Fallback liczby jednostek, gdy brak nagłówka (square_hd 1024² ≈ 1.05 MP ≈ 1 jednostka). */
const FAL_FALLBACK_UNITS = 1.05;

export async function generateWithFal(p: ImageGenParams): Promise<ImageGenResult> {
  // fal.ai FLUX.2 klein edit: referencje jako data URI w image_urls (max 4). Bez referencji
  // model edycji zwróci 422 — malarz kieruje generację base OD ZERA na OpenRouter, więc tu
  // referencje są zwykle obecne, ale zabezpieczamy się czytelnym błędem.
  const image_urls = (p.references || [])
    .slice(0, 4)
    .map((buf) => `data:image/png;base64,${buf.toString("base64")}`);
  if (!image_urls.length) {
    throw new Error("fal.ai edit wymaga ≥1 referencji (image_urls) — generuj base przez OpenRouter.");
  }
  // Aspekt → najbliższy preset fal (fal nie przyjmuje dowolnych wymiarów po nazwie).
  const falImageSize =
    p.aspectRatio === "2:3"
      ? "portrait_4_3"
      : p.aspectRatio === "3:2"
        ? "landscape_4_3"
        : "square_hd";
  const body = {
    prompt: p.prompt,
    image_urls,
    image_size: falImageSize,
    num_images: 1,
    output_format: "png",
    // sync_mode: zwróć obraz jako data URI w images[0].url (bez drugiego pobrania hosta).
    sync_mode: true,
    // Post-genowy klasyfikator NSFW; sztywna bramka promptu (422) i tak działa niezależnie.
    enable_safety_checker: !p.nsfw,
  };

  const res = await fetch(`${FAL_PROVIDER.baseURL}/${p.model}`, {
    method: "POST",
    headers: {
      Authorization: `Key ${p.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(GEN_TIMEOUT_MS),
  });

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    throw new Error(`fal.ai ${p.model} ${res.status}: ${detail.slice(0, 500)}`);
  }

  // fal nie zwraca kosztu w body — liczba jednostek rozliczeniowych jest w nagłówku.
  // Odczytujemy ją PRZED konsumpcją body (nagłówki są dostępne od razu).
  const unitsHeader = Number(res.headers.get("x-fal-billable-units"));
  const units = isFinite(unitsHeader) && unitsHeader > 0 ? unitsHeader : FAL_FALLBACK_UNITS;
  const unitPrice = FAL_UNIT_PRICE[p.model] ?? FAL_DEFAULT_UNIT_PRICE;
  const cost = units * unitPrice;

  const json: any = await res.json();
  const url: unknown = json?.images?.[0]?.url;
  if (typeof url !== "string" || !url) {
    throw new Error(`fal.ai: brak images[0].url w odpowiedzi (${JSON.stringify(json).slice(0, 300)})`);
  }
  const buffer = await fetchImageBuffer(url);
  return { buffer, cost, raw: json };
}
