import type { WorkshopModel } from "../workshop.js";

/**
 * Stawki batch OpenAI za 1M tokenów = DOKŁADNIE sync ÷ 2, z tego samego cennika
 * co generateGptImage — cytat z https://developers.openai.com/api/docs/pricing#image-generation
 * (pobrany 2026-07-15): text input **$2.50**, image input **$4**, image output
 * **$15**. Jedno źródło stawek dla sync i batch — bez tego koszt kotwicy (sync)
 * i min (batch) liczyłby się wg rozjechanych cenników (audyt).
 *
 * NIE „poprawiać" outputu z powrotem na $16/M (siedziało tu do 2026-07-15,
 * ~6,7% za dużo). WERYFIKACJA na zapisanym batchu „men" (men.json, 2026-07-14):
 * wszystkie 10/10 min wychodzi CO DO GROSZA jako 1536 image_tokens × $4/M +
 * 81–87 text_tokens × $2.50/M + 1372 tok. obrazu × $15/M — np. $0.0269340 przy
 * 84 tok. tekstu, a same koszty min różnią się skokami po $0.0000025 = dokładnie
 * jeden token tekstu. Po $16/M i bez rozbicia ta sama mina dawałaby $0.0284320 —
 * kwoty, której nie ma w ŻADNYM zapisanym rekordzie.
 */
export const OPENAI_BATCH_TEXT_IN = 2.5 / 1e6;
export const OPENAI_BATCH_IMAGE_IN = 4 / 1e6;
export const OPENAI_BATCH_OUT = 15 / 1e6;
/**
 * Stawki Gemini Flash Lite Image za 1M tokenów (cennik ai.google.dev 2026-07-14,
 * zweryfikowany fetchem): input $0.25, output OBRAZ $30, output TEKST $1.50 —
 * batch = dokładnie ÷2. UWAGA: wyjście modelu miewa obok obrazu też tokeny
 * TEKSTOWE (candidatesTokensDetails) — liczone po stawce tekstowej, nie
 * obrazkowej (wcześniejszy błąd zawyżał koszt miny o ~$0.005).
 *
 * TARYFĘ wyznacza ENDPOINT (research 2026-07-14): batchGenerateContent = −50%
 * automatycznie; pole usageMetadata.serviceTier jest wyłącznie informacyjne i w
 * batchu ZAWSZE pokazuje SERVICE_TIER_STANDARD (enum zna tylko tiery interaktywne
 * standard/flex/priority — „batch" nie jest jego wartością). NIE wnioskować
 * taryfy z tego pola — caller mówi, którą drogą poszło żądanie.
 *
 * STAWKI PER MODEL (USD za 1M tokenów, cennik Google zweryfikowany dla input +
 * obraz-output; batch = dokładnie ÷2 standardu):
 *  - nano (Flash Lite): in $0.25, obraz $30, tekst $1.50;
 *  - flash (Flash):      in $0.50, obraz $60, tekst $3.00;
 *  - pro (Pro):          in $2.00, obraz $120, tekst $12.00.
 * outText dla flash/pro jest WYPROWADZONY (×2/×4 skala Lite) i przy generacji
 * obrazu pomijalny — tokeny tekstowe wyjścia są nieliczne. gpt nie idzie tą drogą.
 */
const GEMINI_RATES: Record<
  "nano" | "flash" | "pro",
  { standard: { in: number; outImage: number; outText: number }; batch: { in: number; outImage: number; outText: number } }
> = {
  nano: {
    standard: { in: 0.25 / 1e6, outImage: 30 / 1e6, outText: 1.5 / 1e6 },
    batch: { in: 0.125 / 1e6, outImage: 15 / 1e6, outText: 0.75 / 1e6 },
  },
  flash: {
    standard: { in: 0.5 / 1e6, outImage: 60 / 1e6, outText: 3.0 / 1e6 },
    batch: { in: 0.25 / 1e6, outImage: 30 / 1e6, outText: 1.5 / 1e6 },
  },
  pro: {
    standard: { in: 2.0 / 1e6, outImage: 120 / 1e6, outText: 12.0 / 1e6 },
    batch: { in: 1.0 / 1e6, outImage: 60 / 1e6, outText: 6.0 / 1e6 },
  },
};

/** Koszt jednej odpowiedzi Gemini z usageMetadata (rozbicie modalności; taryfę
 *  podaje caller — batch=true dla wyników z batchGenerateContent, model wybiera
 *  tabelę stawek). „gpt" nie ma stawek Gemini (nigdy tu nie trafia → fallback nano). */
export function geminiResponseCost(
  u: any,
  opts: { batch: boolean; model: WorkshopModel },
): number {
  const table = GEMINI_RATES[opts.model as "nano" | "flash" | "pro"] ?? GEMINI_RATES.nano;
  const rates = opts.batch ? table.batch : table.standard;
  const inTok = Number(u?.promptTokenCount ?? u?.prompt_token_count) || 0;
  const outTok = Number(u?.candidatesTokenCount ?? u?.candidates_token_count) || 0;
  const details = u?.candidatesTokensDetails ?? u?.candidates_tokens_details ?? [];
  const outImg = Array.isArray(details)
    ? details
        .filter((d: any) => d?.modality === "IMAGE")
        .reduce((s: number, d: any) => s + (Number(d?.tokenCount ?? d?.token_count) || 0), 0)
    : 0;
  const img = outImg || outTok; // brak rozbicia → potraktuj całość jak obraz (górna granica)
  const text = Math.max(0, outTok - img);
  return inTok * rates.in + img * rates.outImage + text * rates.outText;
}
