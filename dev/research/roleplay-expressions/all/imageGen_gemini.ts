import { GEMINI_PROVIDER } from "../config.js";
import { GEN_TIMEOUT_MS, imageMimeOf, type ImageGenResult } from "./shared.js";

/**
 * Nano Banana 2 Lite BEZPOŚREDNIO przez Google Gemini API (alternatywa dla OpenRoutera):
 * sync models/<model>:generateContent, auth nagłówkiem x-goog-api-key. Referencje jako
 * parts inline_data (base64 + mime z imageMimeOf) + text. generationConfig wymusza wyjście
 * obrazkowe (response_modalities ["IMAGE"]) i prosi o aspekt 2:3 w 1K — realnie wraca
 * 848×1264 (patrz komentarz przy image_config). Zwraca buffer + PEŁNY json w raw
 * (z usageMetadata) — KOSZT liczy CALLER
 * (geminiResponseCost z {batch:false}), bo stawki żyją w workshopBatch. Brak obrazu →
 * czytelny błąd z tekstem odpowiedzi.
 */
export async function generateWithGeminiDirect(p: {
  apiKey: string;
  model: string;
  prompt: string;
  references?: Buffer[];
  /** Nazwy referencji („ref1"…) — parts Gemini przyjmują przeplot tekstu i obrazów,
   *  więc etykieta idzie DOSŁOWNIE tuż przed swoim obrazem: {text:"ref1:"},
   *  {inline_data}, {text:"ref2:"}, … Puste/niedopasowane długością = same obrazy
   *  (nazwy niesie wtedy deklaracja kolejności w prompcie). */
  referenceNames?: string[];
  /** Aspekt kadru (image_config.aspect_ratio); puste = 2:3 (pion kotwicy warsztatu).
   *  Extras warsztatu proszą o 1:1 (token VTT) / 3:2 (pasek VS). */
  aspectRatio?: "1:1" | "2:3" | "3:2";
}): Promise<ImageGenResult> {
  const refs = p.references || [];
  const labels = p.referenceNames?.length === refs.length ? p.referenceNames : null;
  const parts: unknown[] = [];
  for (const [i, buf] of refs.entries()) {
    if (labels) parts.push({ text: `${labels[i]}:` });
    parts.push({
      inline_data: { mime_type: imageMimeOf(buf), data: buf.toString("base64") },
    });
  }
  parts.push({ text: p.prompt });
  const body = {
    contents: [{ parts }],
    generationConfig: {
      response_modalities: ["IMAGE"],
      // Prosimy o zadany aspekt w rozmiarze 1K — innego rozmiaru Flash Lite nie
      // umie. UWAGA: to jest ŻĄDANIE, nie wynik. Realnie dla 2:3 wraca 848×1264
      // (zmierzone 2026-07-15 na 7 obrazach), czyli ~2:2.98 i mniej pikseli niż
      // kotwica gpt 1024×1536 — nie zakładaj równych wymiarów obu modeli.
      image_config: { aspect_ratio: p.aspectRatio ?? "2:3", image_size: "1K" },
    },
  };

  const res = await fetch(
    `${GEMINI_PROVIDER.baseURL}/v1beta/models/${p.model}:generateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": p.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(GEN_TIMEOUT_MS),
    },
  );

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    throw new Error(`Gemini ${p.model} ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const respParts = json?.candidates?.[0]?.content?.parts ?? [];
  const imgPart = respParts.find((x: any) => x?.inlineData?.data || x?.inline_data?.data);
  const b64 = imgPart?.inlineData?.data || imgPart?.inline_data?.data;
  if (!b64 || typeof b64 !== "string") {
    const txt = respParts
      .map((x: any) => (typeof x?.text === "string" ? x.text : ""))
      .filter(Boolean)
      .join(" ");
    throw new Error(
      `Gemini: brak obrazu w odpowiedzi${txt ? ` — ${txt.slice(0, 300)}` : ` (${JSON.stringify(json).slice(0, 300)})`}`,
    );
  }
  // Koszt liczy caller z usageMetadata (raw) — tu zwracamy 0 jako placeholder.
  return { buffer: Buffer.from(b64, "base64"), cost: 0, raw: json };
}
