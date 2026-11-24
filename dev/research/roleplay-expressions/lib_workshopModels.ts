/** Modele warsztatu — na sztywno (bez konfiguracji per user). „nano" = Gemini 3.1
 *  Flash LITE Image; „flash" i „pro" = mocniejsze modele rodziny Gemini (patrz niżej). */
export type WorkshopModel = "gpt" | "nano" | "flash" | "pro" | "grok" | "qwen";
export const WORKSHOP_MODELS: Record<
  WorkshopModel,
  { slug: string; label: string; provider: string }
> = {
  // GPT Image 2 BEZPOŚREDNIO przez OpenAI Images API (klucz OpenAI) — pełne
  // size/quality, których OpenRouter dropuje; patrz generateGptImage.
  gpt: { slug: "gpt-image-2", label: "GPT Image 2", provider: "OpenAI (direct)" },
  // Nano Banana 2 Lite przez OpenRouter Images API (ta sama ścieżka co malarz).
  nano: {
    slug: "google/gemini-3.1-flash-lite-image",
    label: "Nano Banana 2 Lite",
    provider: "OpenRouter",
  },
  // Nano Banana 2 (Gemini 3.1 Flash Image) — mocniejszy niż Lite, dostępny na
  // OpenRouterze (sync) i przez Gemini direct (sync/batch).
  flash: {
    slug: "google/gemini-3.1-flash-image",
    label: "Nano Banana 2 (Gemini 3.1 Flash Image)",
    provider: "OpenRouter",
  },
  // Nano Banana Pro (Gemini 3 Pro Image) — NIE ma go na OpenRouterze, więc sync
  // idzie WYŁĄCZNIE przez Gemini direct (slug podany dla kompletności, nie do wyboru).
  pro: {
    slug: "google/gemini-3-pro-image",
    label: "Nano Banana Pro (Gemini 3 Pro Image)",
    provider: "Google Gemini (direct)",
  },
  // xAI Grok Imagine (quality) — model ogólny (obok gpt/nano/…) ORAZ jedyny silnik
  // sekcji NSFW: xAI nie ma sztywnej bramki treści (tryb „spicy"). Sync-only (brak
  // batch API); txt2img /images/generations + img2img /images/edits (patrz generateWithXai).
  grok: {
    slug: "grok-imagine-image-quality",
    label: "Grok Imagine (quality)",
    provider: "xAI (direct)",
  },
  // Qwen-Image-Edit-2511 (Alibaba) przez Runware — DRUGI silnik sekcji NSFW, obok
  // Groka. Model INSTRUKCYJNY z referencjami (`referenceImages`, 1–3), architektura
  // `qwen_image_edit_plus`; Runware nie ma bramki treści (ZMIERZONE 2026-08-04 —
  // patrz imageGen/runwareEdit.ts). Wyłącznie edycja: brak txt2img, więc każdy target
  // musi mieć referencję (kotwica/sylwetka). Sync-only (Runware nie ma batcha).
  qwen: {
    slug: "alibaba:qwen-image-edit@2511",
    label: "Qwen Image Edit 2511",
    provider: "Runware",
  },
};

/** Jakość PRZODU na GPT (OpenAI direct): high = hero $0.165, medium = iteracje $0.041.
 *  Dotyczy wyłącznie kotwicy gpt (miny/ujęcia zawsze medium; nano nie ma pokrętła). */
export type WorkshopAnchorQuality = "high" | "medium";
export function workshopAnchorQualityOf(v: unknown): WorkshopAnchorQuality {
  return v === "medium" ? "medium" : "high";
}

export function workshopModelOf(v: unknown): WorkshopModel | null {
  return v === "gpt" || v === "nano" || v === "flash" || v === "pro" || v === "grok" || v === "qwen"
    ? v
    : null;
}

/**
 * MODELE DOPUSZCZONE W SEKCJI NSFW — jedyne źródło prawdy dla trasy generacji i
 * edycji (obie muszą decydować tak samo). Kryterium: provider BEZ sztywnej bramki
 * treści na prompt. Dziś dwa:
 *  • grok (xAI) — tryb „spicy", txt2img + i2i, płaskie $0.05/obraz + $0.01/ref;
 *  • qwen (Runware) — Qwen-Image-Edit-2511, TYLKO edycja z referencji, ~$0.012/obraz
 *    (ZMIERZONE 2026-08-04: 1 ref/30 kroków $0.01162, 2 refy $0.01974), silne
 *    trzymanie tożsamości i pozy bazy.
 * OpenAI/Gemini/OpenRouter mają bramkę — nie dopisuj ich tutaj.
 */
export const WORKSHOP_NSFW_MODELS: WorkshopModel[] = ["grok", "qwen"];

export function workshopNsfwModelAllowed(model: WorkshopModel): boolean {
  return WORKSHOP_NSFW_MODELS.includes(model);
}

/**
 * Czy model ma tryb BATCH (async u providera, −50%). xAI (grok) i Runware (qwen)
 * nie mają batch API — jadą wyłącznie syncem („teraz"). Jawna odmowa na trasie
 * zamiast cichego mapowania na Gemini Batch.
 */
export function workshopBatchSupported(model: WorkshopModel): boolean {
  return model !== "grok" && model !== "qwen";
}

/**
 * Provider generacji SYNC (tryb „teraz") — wybierany per model w UI. Ta sama cena,
 * inna DROGA/klucz:
 *  - gpt: OpenAI direct (Images API) ALBO OpenRouter (chat/completions modalities —
 *    size/quality dropowane, efektywnie high ~$0.21/obraz);
 *  - nano: OpenRouter (Images API) ALBO Google Gemini direct (generateContent).
 * Tryb BATCH ignoruje ten wybór (gpt→OpenAI Batch, nano→Gemini Batch — patrz workshopBatch).
 */
export type WorkshopSyncProvider = "openai" | "openrouter" | "gemini" | "xai" | "runware";

/** Domyślny provider sync per model (dzisiejsze drogi: gpt→OpenAI, nano/flash→OpenRouter;
 *  pro NIE ma OpenRoutera → Gemini direct; grok tylko xAI). */
export const WORKSHOP_SYNC_DEFAULT: Record<WorkshopModel, WorkshopSyncProvider> = {
  gpt: "openai",
  nano: "openrouter",
  flash: "openrouter",
  pro: "gemini",
  grok: "xai",
  qwen: "runware",
};

/** Dozwolone providery sync per model — reszta = błąd walidacji (trasa 400).
 *  pro istnieje TYLKO na Gemini direct (brak na OpenRouterze); grok TYLKO na xAI. */
export const WORKSHOP_SYNC_ALLOWED: Record<WorkshopModel, WorkshopSyncProvider[]> = {
  gpt: ["openai", "openrouter"],
  nano: ["openrouter", "gemini"],
  flash: ["openrouter", "gemini"],
  pro: ["gemini"],
  grok: ["xai"],
  qwen: ["runware"],
};

/** Walidacja providera dla modelu: brak/pusty → domyślny; nieprawidłowy → null (400). */
export function workshopSyncProviderOf(
  model: WorkshopModel,
  v: unknown,
): WorkshopSyncProvider | null {
  if (v == null || v === "") return WORKSHOP_SYNC_DEFAULT[model];
  return WORKSHOP_SYNC_ALLOWED[model].includes(v as WorkshopSyncProvider)
    ? (v as WorkshopSyncProvider)
    : null;
}

/** Slug GPT Image 2 na OpenRouterze (chat/completions modalities) — droga sync alternatywna. */
export const GPT_OPENROUTER_SLUG = "openai/gpt-5.4-image-2";

/**
 * Id modelu na Google Gemini API (generateContent / batchGenerateContent) per model
 * warsztatu — JEDNO ŹRÓDŁO dla drogi sync (generateWithGeminiDirect w workshop.ts) i
 * batcha (submitGemini w workshopBatch.ts). „gpt" nie ma id Gemini (nigdy tu nie trafia).
 */
export function geminiModelIdOf(model: WorkshopModel): string {
  switch (model) {
    case "nano":
      return "gemini-3.1-flash-lite-image";
    case "flash":
      return "gemini-3.1-flash-image";
    case "pro":
      return "gemini-3-pro-image";
    default:
      throw new Error(`Model ${model} nie ma id na Gemini API (droga Gemini niedostępna).`);
  }
}

/**
 * SZACUNKI kosztu per obraz do kalkulacji „przewidywany koszt operacji" w UI —
 * realny koszt ZAWSZE liczymy z usage/cennika odpowiedzi (memory: nigdy nie
 * podawaj szacunku jako zmierzonego). `expression` = SAM obraz (output, bez
 * referencji); `perReference` = KAŻDY obraz referencyjny w edycji.
 *
 * STAWKI gpt-image-2 (developers.openai.com/api/docs/pricing, sprawdzone
 * 2026-07-15): text input $5/M, image input $8/M, image output $30/M; batch
 * = ÷2 ($2.50/$4/$15). Te $30/M to NIE jest zanieczyszczenie cennikiem Gemini
 * — Flash Lite Image ma ten sam $30/M za obraz czysto przypadkiem. NIE
 * „poprawiać" na $32/M (patrz UWAGA niżej).
 *
 * Wyprowadzenie ZWERYFIKOWANE na zapisanych kosztach batcha „men"
 * (2026-07-14): 10/10 min rozkłada się co do grosza na 1536 image_tokens
 * referencji × $4/M (input zawsze high-fidelity) + 1372 tok obrazu × $15/M
 * + 81–87 tok promptu × $2.50/M. Po stawkach sync: referencja $0.0123, mina
 * medium 1024×1536 = 1372 × $30/M = $0.041; kotwica high 1024×1536 = 5500 ×
 * $30/M = $0.165. Oba zgodne z tabelą per-obraz OpenAI ($0.041 / $0.165).
 * Nano: referencja ~1032 tok × $0.25/M ≈ $0.0003 (rp_usage malarza
 * potwierdza), obraz $0.0336. Batch = −50% (oba providery).
 *
 * HISTORIA (2026-07-15): imageGen.ts liczył output po $32/M, a workshopBatch.ts
 * po $16/M — ~6,7% ZA DUŻO (kotwica „men" zaksięgowana $0.17684 zamiast
 * $0.1655). NAPRAWIONE tego samego dnia; stałe tam mają dziś $30/M i $15/M
 * z blokadą przy każdej. Koszty ZAPISANE przed poprawką zostają zawyżone —
 * nie przeliczaliśmy ich wstecz.
 */
export const WORKSHOP_COST_ESTIMATES = {
  // token = medium 1024×1024 (1056 tok × $30/M ≈ $0.032; tabela per-obraz OpenAI
  // mówi $0.053 — bierzemy tabelę, jak przy pozostałych rozmiarach);
  // strip = medium 1536×1024 ($0.041, jak mina). Nano ma jedną stawkę za obraz.
  gpt: {
    anchor: 0.165,
    anchorMedium: 0.041,
    expression: 0.041,
    token: 0.053,
    strip: 0.041,
    // Plansza stylu = medium 1536×1024 (jak pasek), txt2img bez referencji.
    board: 0.041,
    // Pełna sylwetka = medium 1024×1536 (jak mina), edycja z kotwicy.
    body: 0.041,
    perReference: 0.0123,
  },
  nano: {
    anchor: 0.034,
    expression: 0.0336,
    token: 0.0336,
    strip: 0.0336,
    board: 0.0345,
    // Pełna sylwetka = jedna stawka za obraz (jak mina).
    body: 0.0336,
    perReference: 0.0003,
  },
  // flash = Gemini 3.1 Flash Image: stawki ×2 względem Lite (input $0.50/M,
  // obraz $60/M) — szacunki wprost skalowane z nano.
  flash: {
    anchor: 0.067,
    expression: 0.067,
    token: 0.067,
    strip: 0.067,
    board: 0.069,
    body: 0.067,
    perReference: 0.0006,
  },
  // pro = Gemini 3 Pro Image: stawki ×4 względem Lite (input $2/M, obraz $120/M).
  pro: {
    anchor: 0.134,
    expression: 0.134,
    token: 0.134,
    strip: 0.134,
    board: 0.138,
    body: 0.134,
    perReference: 0.0011,
  },
  // grok = xAI Grok Imagine (quality): CENNIK PŁASKI za obraz, nie za tokeny — 1k
  // $0.05 (2k $0.07, nie używane w warsztacie) + $0.01 za KAŻDĄ referencję wejściową.
  // Wszystkie typy wyjścia mają tę samą stawkę; sekcja NSFW (img2img z sylwetki) = body.
  grok: {
    anchor: 0.05,
    expression: 0.05,
    token: 0.05,
    strip: 0.05,
    board: 0.05,
    body: 0.05,
    nsfw: 0.05,
    perReference: 0.01,
  },
  // qwen = Qwen-Image-Edit-2511 na Runware. Cennik NIE jest płaski: koszt rośnie z
  // KROKAMI i LICZBĄ REFERENCJI. ZMIERZONE 2026-08-04 (832×1216, CFG 4, realny klucz):
  //   1 ref × 20 kroków = $0.00812 · 1 ref × 30 kroków = $0.01162 · 2 refy × 30 kroków = $0.01974.
  // Preset warsztatu to 30 kroków, więc „obraz z jedną referencją" = $0.01162; drugi
  // ref kosztuje +$0.00812 (stąd perReference). Podajemy stawkę BEZ pierwszej
  // referencji ($0.0035), żeby wzór `per + perReference × liczba_refów` (ten sam, co
  // dla pozostałych modeli) trafiał w zmierzone sumy: 0.0035 + 0.00812 = $0.01162 ✓,
  // 0.0035 + 2 × 0.00812 = $0.01974 ✓. Bez batcha (Runware go nie ma).
  qwen: {
    anchor: 0.0035,
    expression: 0.0035,
    token: 0.0035,
    strip: 0.0035,
    board: 0.0035,
    body: 0.0035,
    nsfw: 0.0035,
    perReference: 0.00812,
  },
  batchFactor: 0.5,
};
