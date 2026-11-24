import { randomUUID } from "node:crypto";
import {
  API_PROVIDERS,
  FAL_PROVIDER,
  GEMINI_PROVIDER,
  OPENAI_PROVIDER,
  RUNWARE_PROVIDER,
  type ImageProvider,
} from "./config.js";

/**
 * Generacja obrazka twarzy przez wybrany provider obrazkowy:
 *  - openrouter: Images API (Nano Banana 2 Lite i inne) — kompozycja z 0–3 referencji
 *    (input_references, data URL) + prompt. Filtr NSFW sztywny.
 *  - fal: fal.ai REST sync (FLUX.2 klein edit) — image_urls (referencje jako data URI,
 *    max 4), flaga enable_safety_checker (post-gen). UWAGA: model edit WYMAGA ≥1 referencji,
 *    a klein ma dodatkowo sztywną bramkę treści na prompt (422) niezależną od tej flagi.
 *  - runware: Runware imageInference (wgrane checkpointy Illustrious/SDXL) — txt2img
 *    (base OD ZERA, bez referencji) ORAZ img2img (edycja: seedImage = 1. referencja + strength).
 *    BEZ bramki NSFW; jakość i negatyw dobierane per model (RUNWARE_MODELS). Body = TABLICA tasków.
 * Zwraca gotowy Buffer PNG i koszt: openrouter z usage.cost, runware z pola cost (LoRA wliczone),
 * fal z nagłówka x-fal-billable-units × stawki za jednostkę (body kosztu nie zwraca).
 */

/** Timeouty fetch (ms): bez nich zawieszony provider trzymałby guard runu (runningChats/
 *  studioRunning) w nieskończoność — AbortSignal.timeout ujawnia błąd, guard się zwalnia
 *  (błąd abort łapią te same try/catch co inne błędy fetch). Generacja hojniej niż pobranie. */
const GEN_TIMEOUT_MS = 120_000;
const DOWNLOAD_TIMEOUT_MS = 60_000;

export interface ImageGenResult {
  buffer: Buffer;
  cost: number;
  raw: unknown;
}

/** MIME obrazu po magic bytes (warsztat trzyma WebP, malarz PNG) — do data URL/multipart. */
export function imageMimeOf(buf: Buffer): "image/webp" | "image/png" {
  return buf.length > 11 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
    ? "image/webp"
    : "image/png";
}

export interface ImageGenParams {
  provider: ImageProvider;
  apiKey: string;
  model: string;
  prompt: string;
  /** Obrazki-źródła do kompozycji (PNG). Puste = czysta generacja z promptu (tylko openrouter). */
  references?: Buffer[];
  /** fal.ai: gdy true, wyłącza post-genowy safety checker (enable_safety_checker=false). */
  nsfw?: boolean;
  /** LoRA Runware (AIR + waga) doklejane do taska imageInference — NIEZALEŻNE od checkpointu.
   *  Ignorowane przez fal/openrouter (nie mają tego mechanizmu). */
  loras?: { air: string; weight: number }[];
  /** Nadpisanie CFGScale (Runware) — profil podmiotu daje wyższy CFG (≈6–6.5) niż płaski preset 5,
   *  dla mocniejszego trzymania promptu (podmiot/mina). Puste = preset modelu. */
  cfgScale?: number;
  /** Dodatkowe tagi negatywu (Runware) — kategoryczne per profil podmiotu (np. male → 1girl,
   *  feminine features). Doklejane do negativePrompt. Ignorowane przez fal/openrouter. */
  negativeAdd?: string;
  /** Nadpisanie siły img2img (Runware, tylko przy referencjach). Domyślnie 0.5; malarz podbija
   *  do ~0.55 dla mocnych ekspresji (surprised/shock), a rodzaje sylwetek/sheetów dają 0.72–0.85
   *  (duża zmiana kompozycji przy trzymaniu tożsamości). Ignorowane przez fal/openrouter i txt2img. */
  strength?: number;
  /** Wymiary generacji (Runware; wielokrotność 64, ≤2048). Puste = 1024×1024 (portret twarzy). */
  width?: number;
  height?: number;
  /** Nadpisanie liczby kroków samplera (Runware; clamp 10–50). Puste = kroki z presetu modelu.
   *  Ignorowane przez openrouter/fal (nie mają tego pola). */
  steps?: number;
  /** Ziarno generacji (Runware) — deterministyczna powtarzalność (te same parametry → ten sam
   *  obraz). Puste = losowe (Runware losuje seed, gdy pole nieobecne). Ignorowane przez openrouter/fal. */
  seed?: number;
  /** Aspekt dla OpenRouter Images / fal (mapowany na image_size). Puste = "1:1". */
  aspectRatio?: "1:1" | "2:3" | "3:2";
}

export async function generateFaceImage(p: ImageGenParams): Promise<ImageGenResult> {
  if (p.provider === "runware") return generateWithRunware(p);
  return p.provider === "fal" ? generateWithFal(p) : generateWithOpenRouter(p);
}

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

/**
 * Presety per model Runware (AIR → jakość/negatyw/CFG/kroki/sampler). Wszystkie z rodziny
 * Illustrious (patrz skill runware). Prefix jakości idzie na początek positivePrompt,
 * negatyw do osobnego pola. NSFW=false → dokładamy do negatywu „nsfw, censored" (Illustrious
 * leakuje NSFW); NSFW=true → bez blokad (Runware nie ma bramki treści).
 */
interface RunwarePreset {
  label: string;
  positivePrefix: string;
  negative: string;
  CFGScale: number;
  steps: number;
  scheduler: string;
}

const RUNWARE_MODELS: Record<string, RunwarePreset> = {
  // Prefect Illustrious XL v8
  "roleplay:1@8": {
    label: "Prefect Illustrious XL v8",
    positivePrefix: "masterpiece, best quality, very aesthetic, absurdres, newest",
    negative: "worst quality, worst detail, bad quality, censored, sketch, jpeg artifacts",
    CFGScale: 5,
    steps: 26,
    scheduler: "Euler a",
  },
  // WAI NSFW Illustrious v17
  "roleplay:2@17": {
    label: "WAI NSFW Illustrious v17",
    positivePrefix: "masterpiece, best quality, amazing quality, very aesthetic, absurdres, newest",
    negative: "bad quality, worst quality, worst detail, censored, sketch, jpeg artifacts",
    CFGScale: 5,
    steps: 24,
    // Euler a — karta modelu WAI v17 i recenzje rekomendują Euler a (nie DPM++ 2M Karras);
    // DPM++ 2M Karras rozmywał sylwetki/akt na tym checkpoincie (research sylwetek).
    scheduler: "Euler a",
  },
  // RIN SoftSketch Illustrious v4 Niji
  "roleplay:3@4": {
    label: "RIN SoftSketch Illustrious v4 Niji",
    positivePrefix: "masterpiece, best quality, very aesthetic, absurdres, newest",
    negative: "worst quality, worst detail, bad quality, censored, sketch, jpeg artifacts",
    CFGScale: 5,
    steps: 24,
    scheduler: "Euler a",
  },
};

/** Fallback dla nieznanego AIR (gdyby ktoś wpisał własny model) — bezpieczne Illustrious. */
const RUNWARE_FALLBACK: RunwarePreset = RUNWARE_MODELS["roleplay:2@17"];

async function generateWithRunware(p: ImageGenParams): Promise<ImageGenResult> {
  const preset = RUNWARE_MODELS[p.model] ?? RUNWARE_FALLBACK;
  const positivePrompt = `${preset.positivePrefix}, ${p.prompt}`.trim();
  // Portrety/twarze/miny na białym tle → busy tło do negatywu (malarz nie generuje scen).
  // Białe tło + tagi jakości twarzy jadą w polu prompt (painter.ts), spójnie z fal/openrouter.
  const baseNegative = `${preset.negative}, detailed background, scenery, cluttered background`;
  // NSFW dozwolone (brak bramki). SFW → dorzuć nsfw do negatywu (Illustrious leakuje).
  // Kategoryczny negatyw profilu (negativeAdd) na końcu: male → 1girl/feminine…, animal → human…
  const negParts = [baseNegative];
  if (!p.nsfw) negParts.push("nsfw");
  if (p.negativeAdd?.trim()) negParts.push(p.negativeAdd.trim());
  const negativePrompt = negParts.join(", ");
  const refs = p.references || [];
  // CFG: profil podmiotu (≈6–6.5) nadpisuje płaski preset (5) — mocniejsze trzymanie promptu.
  const cfgScale = typeof p.cfgScale === "number" && p.cfgScale > 0 ? p.cfgScale : preset.CFGScale;
  // img2img strength: baza 0.5 — sprawdzona wartość z testów on-model min (artefakt): dość, by
  // MINA/POZA realnie się zmieniła, wciąż trzymając tożsamość i look bazy (skill: ~0.45–0.5).
  // Malarz może podbić do ~0.55 dla mocnych ekspresji (surprised/shock) — na twardych twarzach
  // 0.5 słabo je przebijał, a 0.55 nadal trzyma tożsamość (potwierdzone artefaktem). Rodzaje
  // sylwetek/sheetów (painterKinds) dają 0.72–0.85 (str0.72 „rozbiera" trzymając layout,
  // str0.85 duża zmiana kompozycji z zachowaniem tożsamości) — stąd cap 0.9, nie 0.6.
  const strength =
    typeof p.strength === "number" && p.strength > 0 ? Math.min(p.strength, 0.9) : 0.5;
  // Kroki: ręczne nadpisanie z panelu Malarza (clamp 10–50) nadpisuje kroki presetu modelu.
  const steps =
    typeof p.steps === "number" && p.steps > 0
      ? Math.min(50, Math.max(10, Math.round(p.steps)))
      : preset.steps;
  // Seed: gdy podany → deterministyczna powtarzalność; gdy brak → Runware losuje (pole nieobecne).
  const seedGiven = typeof p.seed === "number" && Number.isFinite(p.seed);

  // Wymiary per rodzaj generacji (painterKinds): twarz 1024×1024, sheety 1280×832, sylwetki
  // 832×1216 — wszystkie wielokrotności 64 (wymóg Runware), poniżej capa 2048 imageInference.
  const task: Record<string, unknown> = {
    taskType: "imageInference",
    taskUUID: randomUUID(),
    model: p.model,
    positivePrompt,
    negativePrompt,
    width: p.width ?? 1024,
    height: p.height ?? 1024,
    steps,
    CFGScale: cfgScale,
    scheduler: preset.scheduler,
    numberResults: 1,
    outputType: "URL",
    outputFormat: "PNG",
    includeCost: true,
  };
  // Seed tylko gdy podany (Runware przyjmuje pole `seed` w imageInference) — inaczej losowy.
  if (seedGiven) task.seed = p.seed;
  // Z referencją → img2img: pierwsza referencja jako seedImage (base64 data URI) + strength.
  if (refs.length) {
    task.seedImage = `data:image/png;base64,${refs[0].toString("base64")}`;
    task.strength = strength;
  }
  // LoRA (osobne od checkpointu) — Runware przyjmuje tablicę {model: AIR, weight}. Koszt
  // zwrócony przez Runware (includeCost) uwzględnia już LoRA, więc telemetria pozostaje wierna.
  const loras = (p.loras || []).filter((l) => l && typeof l.air === "string" && l.air);
  if (loras.length) {
    task.lora = loras.map((l) => ({ model: l.air, weight: Number(l.weight) || 1 }));
  }

  // Log realnie wysłanego promptu (positive+negative+CFG+strength) — podgląd kolejności
  // subject-first i kategorycznych negatywów per profil; diagnostyka różnorodności portretów.
  // Nadpisania (kroki/seed) dopisujemy do logu tylko gdy podane — zwykły przebieg loguje jak dotąd.
  const overrides = `${typeof p.steps === "number" && p.steps > 0 ? ` steps=${steps}` : ""}${seedGiven ? ` seed=${p.seed}` : ""}`;
  console.log(
    `[roleplay] Runware ${p.model} CFG=${cfgScale}${refs.length ? ` img2img strength=${strength}` : " txt2img"}${overrides}\n  (+) ${positivePrompt}\n  (-) ${negativePrompt}`,
  );

  const res = await fetch(RUNWARE_PROVIDER.baseURL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${p.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([task]),
    signal: AbortSignal.timeout(GEN_TIMEOUT_MS),
  });

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    throw new Error(`Runware ${p.model} ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const item =
    json?.data?.find?.((d: any) => d?.taskType === "imageInference") ?? json?.data?.[0];
  const url: unknown = item?.imageURL;
  if (typeof url !== "string" || !url) {
    const err = json?.errors?.[0];
    const reason = err ? `${err.code}: ${err.message}` : JSON.stringify(json).slice(0, 300);
    throw new Error(`Runware: brak imageURL w odpowiedzi (${reason})`);
  }
  const buffer = await fetchImageBuffer(url);
  const cost = Number(item?.cost) || 0;
  return { buffer, cost, raw: json };
}

async function generateWithOpenRouter(p: ImageGenParams): Promise<ImageGenResult> {
  const input_references = (p.references || []).map((buf) => ({
    type: "image_url" as const,
    image_url: { url: `data:${imageMimeOf(buf)};base64,${buf.toString("base64")}` },
  }));
  const body = {
    model: p.model,
    prompt: p.prompt,
    n: 1,
    output_format: "png",
    aspect_ratio: p.aspectRatio ?? "1:1",
    ...(input_references.length ? { input_references } : {}),
  };

  const res = await fetch(`${API_PROVIDERS.openrouter.baseURL}/images`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${p.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://page.local/roleplay",
      "X-Title": "Page Roleplay Painter",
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
    throw new Error(`OpenRouter images ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const b64 = json?.data?.[0]?.b64_json;
  if (!b64 || typeof b64 !== "string") {
    throw new Error(
      `OpenRouter images: brak b64_json w odpowiedzi (${JSON.stringify(json).slice(0, 300)})`,
    );
  }
  const cost = Number(json?.usage?.cost) || 0;
  return { buffer: Buffer.from(b64, "base64"), cost, raw: json };
}

/** GPT Image 2 potrafi mielić grubo ponad minutę na quality=high — hojniejszy timeout. */
const GPT_IMAGE_TIMEOUT_MS = 180_000;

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
   * MASKA INPAINTINGU (opcjonalna, działa tylko z referencjami → /images/edits).
   * Kontrakt OpenAI: PNG z kanałem alfa, DOKŁADNIE te same wymiary co obraz, a
   * PRZEZROCZYSTE piksele wyznaczają obszar DO REGENERACJI (reszta wraca
   * nietknięta). Maska odnosi się do PIERWSZEGO obrazu `image[]`, więc wysyłający
   * podaje dokładnie jedną referencję (patrz runWorkshopEdit). Przygotowanie
   * bajtów (wymiary, PNG, alfa) robi workshopEditMask.normalizeMask.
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

/**
 * GPT Image 2 przez OPENROUTER (alternatywna droga sync do OpenAI-direct): OpenRouter
 * NIE wystawia /images dla modeli OpenAI, więc obraz idzie WYŁĄCZNIE przez
 * /chat/completions z modalities:["image","text"] (slug openai/gpt-5.4-image-2).
 * Referencje jako bloki image_url (data URI) w treści wiadomości. UWAGA: size/quality
 * są tu DROPOWANE — output ~1024², efektywnie quality high (~$0.21/obraz). Koszt z
 * usage.cost (realny, zaksięgowany na OpenRouterze). Brak obrazu w odpowiedzi (odmowa
 * moderacji) → czytelny błąd z tekstem modelu (wzorzec był historycznie w tym pliku).
 */
export async function generateGptImageViaOpenRouter(p: {
  apiKey: string;
  model: string;
  prompt: string;
  references?: Buffer[];
  /** Nazwy referencji („ref1"…) — bloki chat/completions przyjmują przeplot, więc
   *  etykietujemy każdy obraz tekstem tuż przed nim (wiązanie nazwa↔obraz wprost).
   *  Puste/niedopasowane długością = same obrazy, jak dotąd (nazwy niesie prompt). */
  referenceNames?: string[];
}): Promise<ImageGenResult> {
  const refs = p.references || [];
  const labels = p.referenceNames?.length === refs.length ? p.referenceNames : null;
  const content: unknown[] = [{ type: "text", text: p.prompt }];
  for (const [i, buf] of refs.entries()) {
    if (labels) content.push({ type: "text", text: `${labels[i]}:` });
    content.push({
      type: "image_url",
      image_url: { url: `data:${imageMimeOf(buf)};base64,${buf.toString("base64")}` },
    });
  }
  const body = {
    model: p.model,
    // Obraz na wyjściu wraca TYLKO przy modalities image+text (inaczej sam tekst).
    modalities: ["image", "text"],
    messages: [{ role: "user", content }],
  };

  const res = await fetch(`${API_PROVIDERS.openrouter.baseURL}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${p.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://page.local/roleplay",
      "X-Title": "Page Roleplay Workshop",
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
    throw new Error(`OpenRouter GPT Image ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const cost = Number(json?.usage?.cost) || 0;
  const msg = json?.choices?.[0]?.message ?? {};
  // Konwencja OpenRoutera: obraz w message.images[].image_url.url (data URI); fallback —
  // bloki image_url w message.content (gdyby provider zwrócił obraz tą drogą).
  let dataUri = "";
  for (const img of Array.isArray(msg.images) ? msg.images : []) {
    const u = img?.image_url?.url;
    if (typeof u === "string" && u.startsWith("data:")) {
      dataUri = u;
      break;
    }
  }
  if (!dataUri && Array.isArray(msg.content)) {
    for (const block of msg.content) {
      const u = block?.type === "image_url" ? block?.image_url?.url : undefined;
      if (typeof u === "string" && u.startsWith("data:")) {
        dataUri = u;
        break;
      }
    }
  }
  if (!dataUri) {
    // Brak obrazu = zwykle odmowa moderacji — pokaż tekst modelu, żeby user wiedział dlaczego.
    const refusal =
      typeof msg.content === "string"
        ? msg.content
        : Array.isArray(msg.content)
          ? msg.content
              .map((b: any) => (typeof b?.text === "string" ? b.text : ""))
              .filter(Boolean)
              .join(" ")
          : "";
    throw new Error(
      `OpenRouter GPT Image: brak obrazu w odpowiedzi${refusal ? ` — ${refusal.slice(0, 300)}` : ` (${JSON.stringify(json).slice(0, 300)})`}`,
    );
  }
  const b64 = dataUri.slice(dataUri.indexOf(",") + 1);
  return { buffer: Buffer.from(b64, "base64"), cost, raw: json };
}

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

async function generateWithFal(p: ImageGenParams): Promise<ImageGenResult> {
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

/** Obraz z odpowiedzi providera: data URI (sync_mode) → dekoduj base64; http URL → pobierz bajty. */
async function fetchImageBuffer(url: string): Promise<Buffer> {
  if (url.startsWith("data:")) {
    const b64 = url.slice(url.indexOf(",") + 1);
    return Buffer.from(b64, "base64");
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Pobranie obrazu ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

// xAI Grok Imagine (model „grok" + sekcja NSFW) — implementacja w module imageGen/xai.ts
// (i2i JSON `image_url[]` + realny koszt z usage.cost_in_usd_ticks). Re-eksport, żeby
// importerzy trybu „from ./imageGen.js" (workshopGenerate) dostali ją tą samą drogą co
// pozostałe generatory.
export { generateWithXai, XaiError, type XaiResolution } from "./imageGen/xai.js";
