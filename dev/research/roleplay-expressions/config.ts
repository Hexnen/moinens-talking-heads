import fs from "node:fs";
import path from "node:path";
import type { streamText } from "ai";
import { currentUserId } from "../userContext.js";

/** Typ providerOptions z ai@7 — nieeksportowany wprost, więc wyprowadzony z streamText. */
type ProviderOptions = NonNullable<Parameters<typeof streamText>[0]["providerOptions"]>;

/**
 * Dane każdego użytkownika żyją osobno pod data/users/<userId>/roleplay/.
 * Ścieżki są rozwiązywane PER ŻĄDANIE z kontekstu (AsyncLocalStorage ustawiany
 * przez requireAuth) — funkcje bez argumentu biorą aktualnie zalogowanego
 * użytkownika; z argumentem `userId` można wskazać konkretne konto (rejestracja,
 * detached workery, import legacy). currentUserId() RZUCA bez kontekstu (fail-closed).
 */
const DATA_ROOT = process.env.ROLEPLAY_DATA_ROOT || path.resolve("./data");

/** Katalog `data/users` — nadrzędny nad katalogami per user. Do enumeracji userów
 *  BEZ kontekstu ALS (np. tło pollujące batche wszystkich userów). */
export function usersDataRoot(): string {
  return path.join(DATA_ROOT, "users");
}

/** Katalog danych roleplay danego użytkownika (domyślnie zalogowanego). */
export function userRoleplayDir(userId: number = currentUserId()): string {
  return path.join(DATA_ROOT, "users", String(userId), "roleplay");
}
/** Biblioteka: surowe karty postaci + ich lore. */
export function libraryDir(userId?: number): string {
  return path.join(userRoleplayDir(userId), "library");
}
/** Światy: worlds/<slug>/{characters,locations,lore}. */
export function worldsDir(userId?: number): string {
  return path.join(userRoleplayDir(userId), "worlds");
}
export function promptsDir(userId?: number): string {
  return path.join(userRoleplayDir(userId), "prompts");
}
/** Lokalne grafiki (avatary postaci) serwowane przez /api/roleplay/assets. */
export function assetsDir(userId?: number): string {
  return path.join(userRoleplayDir(userId), "assets");
}
function configPath(userId?: number): string {
  return path.join(userRoleplayDir(userId), "config.json");
}

/** Provider API czatu (nie mylić z providerami biblioteki postaci). */
export type ApiProvider = "openrouter" | "nanogpt";

export const API_PROVIDERS: Record<
  ApiProvider,
  { label: string; baseURL: string; keyFile: string; envKey: string }
> = {
  openrouter: {
    label: "OpenRouter",
    baseURL: "https://openrouter.ai/api/v1",
    keyFile: process.env.OPENROUTER_KEY_FILE || path.resolve("./api-or-roleplay"),
    envKey: "OPENROUTER_API_KEY",
  },
  nanogpt: {
    label: "NanoGPT",
    baseURL: "https://nano-gpt.com/api/v1",
    keyFile: process.env.NANOGPT_KEY_FILE || path.resolve("./api-nano-roleplay"),
    envKey: "NANOGPT_API_KEY",
  },
};

/** Nieznane/puste wartości traktujemy jako OpenRouter (ustawienia sprzed multi-providera). */
export function apiProviderOf(v: unknown): ApiProvider {
  return v === "nanogpt" ? "nanogpt" : "openrouter";
}

/**
 * Provider modelu OBRAZKOWEGO malarza (osobny od providera czatu/LLM).
 * - openrouter: Images API (Nano Banana i pokrewne) — komponuje z referencji, filtr NSFW sztywny.
 * - fal: fal.ai REST (FLUX.2 klein edit) — image_urls (edycja z referencji, max 4),
 *   ma flagę enable_safety_checker (post-gen), ale klein ma też SZTYWNĄ bramkę treści na
 *   sam prompt (422) niezależną od tej flagi. Wymaga ≥1 referencji (edit) → generacja
 *   base OD ZERA i tak idzie przez OpenRouter.
 * - runware: Runware imageInference (SDXL/Illustrious, wgrane checkpointy) — txt2img
 *   (base OD ZERA) ORAZ img2img (edycja: seedImage + strength). BEZ bramki NSFW.
 */
export type ImageProvider = "openrouter" | "fal" | "runware";
export function imageProviderOf(v: unknown): ImageProvider {
  return v === "fal" ? "fal" : v === "runware" ? "runware" : "openrouter";
}

/**
 * Typ podmiotu portretu wybierany przez malarza per postać (nie jest ustawieniem usera).
 * Determinuje kotwice (anchors) płci/wieku/gatunku, kategoryczne negatywy, styl i CFG —
 * bez tego modele Illustrious/WAI ignorują zakopany podmiot i rysują domyślnie młodą
 * anime-dziewczynę. child = twardy guard SFW (nigdy treści jawnych dla dziecka).
 */
export type SubjectType = "male" | "female" | "child" | "animal";

/**
 * OpenAI DIRECT (Images API — GPT Image 2 w Warsztacie): OpenRouter nie wystawia
 * /images dla modeli OpenAI, a droga chat/completions dropuje size/quality, więc
 * warsztat bije prosto do api.openai.com. Klucz: config.openaiKey → env
 * OPENAI_API_KEY → plik api-openai-roleplay.
 */
export const OPENAI_PROVIDER = {
  label: "OpenAI",
  baseURL: "https://api.openai.com/v1",
  keyFile: process.env.OPENAI_KEY_FILE || path.resolve("./api-openai-roleplay"),
  envKey: "OPENAI_API_KEY",
};

/** Klucz OpenAI (jak getFalKey): config → env → plik. */
export function getOpenaiKey(cfg: RoleplayConfig = loadConfig()): string | undefined {
  const inline = cfg.openaiKey?.trim() || process.env[OPENAI_PROVIDER.envKey]?.trim();
  if (inline) return inline;
  try {
    const fromFile = fs.readFileSync(OPENAI_PROVIDER.keyFile, "utf8").trim();
    return fromFile || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Google Gemini API DIRECT (Batch Mode Nano Banana 2 Lite w Warsztacie): OpenRouter
 * nie ma żadnego batch API, a batch Gemini daje −50% na obrazach. Auth nagłówkiem
 * x-goog-api-key. Klucz: config.geminiKey → env GEMINI_API_KEY → plik
 * api-google-gemini-roleplay (taka nazwa pliku wgranego przez usera).
 */
export const GEMINI_PROVIDER = {
  label: "Google Gemini",
  baseURL: "https://generativelanguage.googleapis.com",
  keyFile: process.env.GEMINI_KEY_FILE || path.resolve("./api-google-gemini-roleplay"),
  envKey: "GEMINI_API_KEY",
};

/** Klucz Gemini (jak getOpenaiKey): config → env → plik. */
export function getGeminiKey(cfg: RoleplayConfig = loadConfig()): string | undefined {
  const inline = cfg.geminiKey?.trim() || process.env[GEMINI_PROVIDER.envKey]?.trim();
  if (inline) return inline;
  try {
    const fromFile = fs.readFileSync(GEMINI_PROVIDER.keyFile, "utf8").trim();
    return fromFile || undefined;
  } catch {
    return undefined;
  }
}

/** fal.ai (REST, sync): klucz z config.falaiKey → env FALAI_API_KEY → plik api-falai-roleplay. */
export const FAL_PROVIDER = {
  label: "fal.ai",
  baseURL: "https://fal.run",
  keyFile: process.env.FALAI_KEY_FILE || path.resolve("./api-falai-roleplay"),
  envKey: "FALAI_API_KEY",
};

/** Klucz fal.ai (jak getApiKey, ale dla providera obrazkowego): config → env → plik. */
export function getFalKey(cfg: RoleplayConfig = loadConfig()): string | undefined {
  const inline = cfg.falaiKey?.trim() || process.env[FAL_PROVIDER.envKey]?.trim();
  if (inline) return inline;
  try {
    const fromFile = fs.readFileSync(FAL_PROVIDER.keyFile, "utf8").trim();
    return fromFile || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Runware (imageInference — wgrane checkpointy Illustrious): klucz z config.runwareKey →
 * env RUNWARE_KEY → plik api-runway-roleplay (uwaga: pisownia „runway" jak w skillu).
 * AIR source konta = „roleplay" (prefix modeli roleplay:<id>).
 */
export const RUNWARE_PROVIDER = {
  label: "Runware",
  baseURL: "https://api.runware.ai/v1",
  // UWAGA: plik nazywa się api-runway-roleplay (pisownia „runway", zgodnie ze skillem/kluczem).
  keyFile: process.env.RUNWARE_KEY_FILE || path.resolve("./api-runway-roleplay"),
  envKey: "RUNWARE_KEY",
};

/** Klucz Runware (jak getFalKey): config → env → plik. */
export function getRunwareKey(cfg: RoleplayConfig = loadConfig()): string | undefined {
  const inline = cfg.runwareKey?.trim() || process.env[RUNWARE_PROVIDER.envKey]?.trim();
  if (inline) return inline;
  try {
    const fromFile = fs.readFileSync(RUNWARE_PROVIDER.keyFile, "utf8").trim();
    return fromFile || undefined;
  } catch {
    return undefined;
  }
}

/**
 * xAI Grok Imagine (Warsztat: model „grok" + silnik sekcji NSFW): API zgodne z OpenAI
 * dla auth i txt2img (base /v1, /images/generations), ale i2i idzie JSON-em `image_url`
 * (data-URI/tablica, NIE multipart). xAI NIE ma sztywnej bramki treści (tryb „spicy"),
 * więc to jedyny provider dopuszczony w sekcji NSFW. Klucz: config.xaiKey → env XAI_API_KEY
 * → plik api-xai-roleplay.
 */
export const XAI_PROVIDER = {
  label: "xAI Grok Imagine",
  baseURL: "https://api.x.ai/v1",
  keyFile: process.env.XAI_KEY_FILE || path.resolve("./api-xai-roleplay"),
  envKey: "XAI_API_KEY",
};

/** Klucz xAI (jak getOpenaiKey): config → env → plik. */
export function getXaiKey(cfg: RoleplayConfig = loadConfig()): string | undefined {
  const inline = cfg.xaiKey?.trim() || process.env[XAI_PROVIDER.envKey]?.trim();
  if (inline) return inline;
  try {
    const fromFile = fs.readFileSync(XAI_PROVIDER.keyFile, "utf8").trim();
    return fromFile || undefined;
  } catch {
    return undefined;
  }
}

/** Domyślny model per provider (sluggi potwierdzone z list modeli obu API). */
export const DEFAULT_MODELS: Record<ApiProvider, string> = {
  openrouter: "deepseek/deepseek-v4-flash",
  nanogpt: "deepseek/deepseek-v4-pro:thinking",
};

export function defaultModelFor(provider: ApiProvider): string {
  return DEFAULT_MODELS[provider];
}

/** Preferencje routingu providerów OpenRouter (per model). */
export interface ProviderRouting {
  /** Sortowanie wyboru providera: najniższa cena / najwyższa przepustowość / najniższa latencja. */
  sort?: "price" | "throughput" | "latency";
  /** Ogranicz do konkretnych providerów (slug OpenRouter, np. "deepinfra"). */
  only?: string[];
  /** Pozwól na fallback do innych providerów (domyślnie true). */
  allowFallbacks?: boolean;
}

/** Poziomy rozumowania możliwe do wymuszenia (puste = auto, decyduje model). */
export type ReasoningEffort = "none" | "low" | "medium" | "high";

/** Domyślny budżet tokenów myślenia (ponad limit odpowiedzi), gdy nieustawiony. */
export const DEFAULT_REASONING_BUDGET = 2048;

/**
 * Maks. liczba kroków (wywołań narzędzi) na turę — bezpiecznik pętli w streamText
 * (stopWhen: stepCountIs). Komunikowany też modelowi w prompcie (stepBudgetNote),
 * żeby narrował ZANIM wyczerpie budżet — inaczej tura kończy się bez odpowiedzi.
 */
export const MAX_TOOL_STEPS = 8;

/** Czy generacja może myśleć: wymuszone effort albo model thinking w trybie auto. */
export function thinkingActive(model: string, effort?: ReasoningEffort): boolean {
  if (effort === "none") return false;
  if (effort) return true;
  // hy3-preview (decydent malarza) to hybrydowy model MYŚLĄCY, choć slug tego nie zdradza —
  // bez budżetu reasoning zjadał cały maxOutputTokens na myślenie (finishReason=length,
  // 60 s i zero tool-calli w studiu malarza).
  return /thinking|reasoner|deepseek-r1|hy3/i.test(model);
}

/**
 * Budżet tokenów myślenia generacji (0 = model nie myśli albo zapas wyłączony).
 * Tokeny thinking wliczają się u dostawców do completion_tokens, więc żądany
 * max_tokens musi być SUMĄ budżetu odpowiedzi i myślenia — bez zapasu myślenie
 * zjada tekst odpowiedzi (finish "length" w pół zdania albo pusta tura).
 */
export function reasoningBudgetOf(
  model: string,
  own?: number,
  effort?: ReasoningEffort,
): number {
  if (!thinkingActive(model, effort)) return 0;
  return own ?? DEFAULT_REASONING_BUDGET;
}

/** providerOptions per provider API (routing, rozliczanie kosztów, reasoning).
 *  Klucze providerOptions[nazwa klienta] provider openai-compatible przepuszcza
 *  wprost do body żądania — tak trafia do NanoGPT/OpenRoutera obiekt `reasoning`. */
export function buildProviderOptions(
  routing?: ProviderRouting,
  api: ApiProvider = "openrouter",
  reasoningEffort?: ReasoningEffort,
  reasoningBudget?: number,
): ProviderOptions {
  // Wymuszenie rozumowania: `reasoning.effort` rozumieją oba API (OpenRouter i NanoGPT);
  // `exclude: false` gwarantuje, że treść rozumowania wraca w streamie (panel „Praca agenta").
  // Wyłączenie: OpenRouter przyjmuje `enabled: false`, NanoGPT `effort: "none"`.
  // Budżet myślenia: `reasoning.max_tokens` ogranicza tokeny rozumowania. NanoGPT
  // przyjmuje effort i max_tokens naraz (zweryfikowane); OpenRouter dokładnie jeden
  // z nich — przy wymuszonym effort budżet zostaje samym zapasem w max_tokens.
  const budget = reasoningBudget || 0;
  const reasoning: Record<string, string | number | boolean> | null =
    reasoningEffort === "none"
      ? api === "openrouter"
        ? { enabled: false }
        : { effort: "none" }
      : reasoningEffort
        ? api === "nanogpt" && budget
          ? { effort: reasoningEffort, max_tokens: budget, exclude: false }
          : { effort: reasoningEffort, exclude: false }
        : budget
          ? { max_tokens: budget, exclude: false }
          : null;
  if (api !== "openrouter") {
    return reasoning ? { [api]: { reasoning } } : {};
  }
  const r = routing || {};
  const provider: Record<string, string | boolean | string[]> = {};
  if (r.sort) provider.sort = r.sort;
  if (Array.isArray(r.only) && r.only.length) provider.only = r.only;
  if (r.allowFallbacks === false) provider.allow_fallbacks = false;
  const openrouter: {
    usage: { include: boolean };
    provider?: Record<string, string | boolean | string[]>;
    reasoning?: Record<string, string | number | boolean>;
  } = { usage: { include: true } };
  if (Object.keys(provider).length > 0) openrouter.provider = provider;
  if (reasoning) openrouter.reasoning = reasoning;
  return { openrouter };
}

/** Przypięty provider (pierwszy z routing.only) lub null. */
export function pinnedProviderOf(routing?: ProviderRouting): string | null {
  const only = routing?.only;
  return Array.isArray(only) && only.length ? only[0] : null;
}

/** Pełny zestaw ustawień generacji (agent i kronikarz mają własny). */
export interface GenerationSettings {
  /** Źródło API tego agenta; puste = dziedziczy po agencie czatu. */
  apiProvider?: ApiProvider;
  model?: string;
  temperature?: number;
  topP?: number;
  maxOutputTokens?: number;
  providerRouting?: ProviderRouting;
  /** Wymuszony poziom rozumowania (thinking); puste = auto (decyduje model). */
  reasoningEffort?: ReasoningEffort;
  /** Budżet tokenów myślenia PONAD limit odpowiedzi (0 = bez zapasu); puste = domyślny. */
  reasoningMaxTokens?: number;
}

/**
 * Provider i model agenta pomocniczego (kronikarz/nadzorca): własne pole → dziedziczenie
 * po agencie czatu → domyślne. Model agenta dziedziczymy tylko przy zgodnym providerze —
 * sluggi należą do przestrzeni nazw providera.
 */
export function resolveGeneration(
  chat: { apiProvider?: ApiProvider; model?: string },
  own: GenerationSettings,
): { apiProvider: ApiProvider; model: string } {
  const chatProvider = apiProviderOf(chat.apiProvider);
  const provider = own.apiProvider ? apiProviderOf(own.apiProvider) : chatProvider;
  const model =
    own.model ||
    (provider === chatProvider ? chat.model : undefined) ||
    defaultModelFor(provider);
  return { apiProvider: provider, model };
}

/** Domyślne parametry kronikarza (gdy pole nieustawione). */
export const CHRONICLER_DEFAULTS = { temperature: 0.3, topP: 1, maxOutputTokens: 2000 };

/** Domyślne parametry nadzorcy (gdy pole nieustawione). */
export const SUPERVISOR_DEFAULTS = { temperature: 0.5, topP: 1, maxOutputTokens: 1500 };

/**
 * Katalog LoRA Runware (AIR + etykieta) dostępnych w panelu malarza — dobierane
 * NIEZALEŻNIE od checkpointu Runware (osobne pole ustawień painterRunwareLoras).
 * KONTRAKT ze frontendem: identyczna lista (air/label) po obu stronach.
 */
export const RUNWARE_LORAS: { air: string; label: string }[] = [
  { air: "roleplay:10@1", label: "Lhata4564_illu" },
  { air: "roleplay:11@1", label: "Semi-Realism Illustrious" },
];

/**
 * Per-kategoria checkpointy Runware (AIR) — base generowany OD ZERA dobiera model wg podmiotu
 * (male/female/child/animal), a miny (stany emocji, img2img) dostają osobny model (expression).
 * Zwierzę ma WŁASNY slot (animal → WAI v17): Prefect v8 ubierał psy/konie, WAI renderuje czyste
 * gołe zwierzę. Każdy niewypełniony slot spada na globalny painterRunwareModel (patrz
 * resolveRunwareCheckpoint w painter.ts).
 */
export interface PainterRunwareModels {
  male?: string;
  female?: string;
  child?: string;
  animal?: string;
  expression?: string;
}

/**
 * Domyślne parametry malarza: model TEKSTOWY (agent-decydent) działa na OpenRouterze,
 * a GENERACJA OBRAZÓW idzie na wybrany provider obrazkowy (domyślnie Runware — WAI NSFW
 * Illustrious v17; opcjonalnie fal.ai/OpenRouter). Reszta: okno kontekstu i włączenie.
 */
export const PAINTER_DEFAULTS = {
  model: "tencent/hy3-preview",
  /** Model OpenRouter Images — używany tylko przy providerze openrouter (base od zera + edycje). */
  imageModel: "google/gemini-3.1-flash-lite-image",
  /** Domyślny provider obrazków (base od zera + edycje stanów): Runware (WAI NSFW Illustrious v17). */
  imageProvider: "runware" as ImageProvider,
  /** Model fal.ai dla edycji stanów z referencji (wymaga image_urls). */
  falModel: "fal-ai/flux-2/klein/4b/edit",
  /** Domyślny (globalny/fallback) model Runware (AIR) — Prefect Illustrious XL v8. */
  runwareModel: "roleplay:1@8",
  /** Per-kategoria checkpointy Runware: base ludzi wg płci/wieku (v8), zwierzę i miny na WAI v17. */
  runwareModels: {
    male: "roleplay:1@8",
    female: "roleplay:1@8",
    child: "roleplay:1@8",
    animal: "roleplay:2@17",
    expression: "roleplay:2@17",
  } as PainterRunwareModels,
  /** LoRA Runware dobierane osobno od checkpointu (puste = bez LoRA). */
  runwareLoras: [] as { air: string; weight: number }[],
  context: 15,
  enabled: true,
  temperature: 0.7,
  topP: 1,
  maxOutputTokens: 1500,
};

/** Persona gracza — postać użytkownika ({{user}}) wstawiana do promptu. */
export interface Persona {
  id: string;
  name: string;
  description: string;
  /** Zdjęcie (lokalny asset /api/roleplay/assets/personas/…). */
  avatar?: string;
}

export interface RoleplayConfig {
  openrouterKey?: string;
  nanogptKey?: string;
  /** Własny klucz fal.ai usera (nadpisuje wspólny plik/env hosta) — provider obrazkowy malarza. */
  falaiKey?: string;
  /** Własny klucz Runware usera (nadpisuje wspólny plik/env hosta) — provider obrazkowy malarza. */
  runwareKey?: string;
  /** Własny klucz OpenAI usera (nadpisuje wspólny plik/env hosta) — GPT Image 2 w Warsztacie. */
  openaiKey?: string;
  /** Własny klucz Google Gemini usera — batch Nano Banana 2 Lite w Warsztacie. */
  geminiKey?: string;
  /** Własny klucz xAI usera — Grok Imagine (model „grok" + sekcja NSFW) w Warsztacie. */
  xaiKey?: string;
  /** Język promptów LLM ("pl" | "en", domyślnie en); czat może nadpisać w settings. */
  promptLanguage?: "pl" | "en";
  /** Aktywny provider API czatu (openrouter | nanogpt). */
  apiProvider: ApiProvider;
  model: string;
  temperature: number;
  topP: number;
  maxOutputTokens: number;
  /** Budżet tokenów myślenia agenta czatu (ponad maxOutputTokens). */
  reasoningMaxTokens?: number;
  activeSystemPromptId?: string;
  activeFormattingId?: string;
  activeJailbreakId?: string;
  providerRouting?: ProviderRouting;
  /** Persony gracza + domyślna (używana we wszystkich rozmowach). */
  personas: Persona[];
  defaultPersonaId?: string | null;
  /** Sekrety providerów biblioteki postaci (apiKey / tokeny). */
  providers: Record<string, { apiKey?: string; [k: string]: unknown }>;
}

function defaults(): RoleplayConfig {
  return {
    apiProvider: "nanogpt",
    model: DEFAULT_MODELS.nanogpt,
    temperature: 0.9,
    topP: 1,
    maxOutputTokens: 1200,
    personas: [],
    providers: {},
  };
}

/** Tworzy pełne drzewo katalogów danych dla wskazanego użytkownika. */
export function ensureDirsFor(userId: number): void {
  const base = userRoleplayDir(userId);
  const lib = path.join(base, "library");
  const prm = path.join(base, "prompts");
  const ast = path.join(base, "assets");
  const dirs = [
    base,
    path.join(base, "worlds"),
    path.join(lib, "characters"),
    path.join(lib, "lore"),
    prm,
    path.join(prm, "system"),
    path.join(prm, "formatting"),
    path.join(prm, "jailbreaks"),
    path.join(ast, "characters"),
    path.join(ast, "personas"),
    path.join(ast, "faces"),
  ];
  for (const d of dirs) fs.mkdirSync(d, { recursive: true });
}

/** Jak ensureDirsFor, ale dla ZALOGOWANEGO użytkownika (kontekst ALS). */
export function ensureDirs(): void {
  ensureDirsFor(currentUserId());
}

/** Inicjalizacja konta: katalogi danych nowego użytkownika (wołane przy rejestracji). */
export function ensureUserRoot(userId: number): void {
  ensureDirsFor(userId);
}

/**
 * Odczyt STRICT: brak pliku (ENOENT) → prawidłowo defaults(); uszkodzony JSON → RZUCA.
 * Rozróżnienie jest kluczowe: „nie ma pliku" to nowy user (defaults OK), a „nie da się
 * sparsować" to realny config, którego NIE wolno po cichu potraktować jak pustego —
 * inaczej kolejny saveConfig utrwaliłby defaults i skasował klucze/persony/ustawienia.
 */
function readConfig(): RoleplayConfig {
  let raw: string;
  try {
    raw = fs.readFileSync(configPath(), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return defaults();
    throw e; // inny błąd I/O (uprawnienia itp.) — nie maskuj, niech się ujawni
  }
  return { ...defaults(), ...(JSON.parse(raw) as Partial<RoleplayConfig>) };
}

/**
 * Odczyt tolerancyjny — do WYŚWIETLANIA i odczytu kluczy/person. Uszkodzony/nieczytelny
 * config daje defaults, żeby nie wywracać całej apki (ścieżki read-only). Zapis NIE idzie tą
 * drogą (patrz saveConfig), więc defaults z odczytu nigdy nie zostaną utrwalone.
 */
export function loadConfig(): RoleplayConfig {
  try {
    return readConfig();
  } catch {
    return defaults();
  }
}

export function saveConfig(patch: Partial<RoleplayConfig>): RoleplayConfig {
  ensureDirs();
  let current: RoleplayConfig;
  try {
    current = readConfig();
  } catch (e) {
    // Realny config istnieje, ale jest uszkodzony. NIE nadpisujemy go defaults+patch —
    // odkładamy kopię i rzucamy, żeby uszkodzenie się UJAWNIŁO (400/500), a nie zamiotło.
    const corrupt = `${configPath()}.corrupt-${Date.now()}`;
    try {
      fs.copyFileSync(configPath(), corrupt);
    } catch {
      /* kopia best-effort — jeśli się nie uda, i tak przerywamy zapis */
    }
    throw new Error(
      `config.json uszkodzony (${(e as Error).message}); kopia: ${corrupt}. ` +
        "Zapis wstrzymany, by nie nadpisać ustawień/kluczy usera.",
    );
  }
  const next = { ...current, ...patch };
  // Zapis atomowy: tmp w TYM SAMYM katalogu (rename atomowy na jednym filesystemie),
  // potem rename — crash/dysk-full/współbieżny zapis nie zostawi niepełnego JSON-a.
  const target = configPath();
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2));
  fs.renameSync(tmp, target);
  return next;
}

/** Domyślna persona gracza lub null (brak person / nieustawiona). */
export function defaultPersona(cfg: RoleplayConfig = loadConfig()): Persona | null {
  return (cfg.personas || []).find((p) => p.id === cfg.defaultPersonaId) || null;
}

/** Klucz danego providera: config → env → plik (api-or-roleplay / api-nano-roleplay). */
export function getApiKey(
  provider: ApiProvider = "openrouter",
  cfg: RoleplayConfig = loadConfig(),
): string | undefined {
  const meta = API_PROVIDERS[provider];
  const fromCfg = provider === "nanogpt" ? cfg.nanogptKey : cfg.openrouterKey;
  const inline = fromCfg?.trim() || process.env[meta.envKey]?.trim();
  if (inline) return inline;
  try {
    const fromFile = fs.readFileSync(meta.keyFile, "utf8").trim();
    return fromFile || undefined;
  } catch {
    return undefined;
  }
}

/** Wersja configu dla frontendu — bez sekretów. */
export function publicConfig(cfg: RoleplayConfig = loadConfig()) {
  const { openrouterKey: _k, nanogptKey: _n, falaiKey: _f, runwareKey: _r, openaiKey: _o, geminiKey: _g, xaiKey: _x, providers, ...rest } = cfg;
  return {
    ...rest,
    hasKey: Boolean(getApiKey(apiProviderOf(cfg.apiProvider), cfg)),
    // keys = klucz DOSTĘPNY (własny użytkownika LUB wspólny domyślny hosta).
    keys: {
      openrouter: Boolean(getApiKey("openrouter", cfg)),
      nanogpt: Boolean(getApiKey("nanogpt", cfg)),
    },
    // Klucz fal.ai (provider obrazkowy malarza) — dostępny i czy własny usera.
    hasFalKey: Boolean(getFalKey(cfg)),
    ownFalKey: Boolean(cfg.falaiKey?.trim()),
    // Klucz Runware (provider obrazkowy malarza) — dostępny i czy własny usera.
    hasRunwareKey: Boolean(getRunwareKey(cfg)),
    ownRunwareKey: Boolean(cfg.runwareKey?.trim()),
    // Klucz OpenAI (GPT Image 2 w Warsztacie) — dostępny i czy własny usera.
    hasOpenaiKey: Boolean(getOpenaiKey(cfg)),
    ownOpenaiKey: Boolean(cfg.openaiKey?.trim()),
    // Klucz Gemini (batch Nano w Warsztacie) — dostępny i czy własny usera.
    hasGeminiKey: Boolean(getGeminiKey(cfg)),
    ownGeminiKey: Boolean(cfg.geminiKey?.trim()),
    // Klucz xAI (Grok Imagine — model „grok" + sekcja NSFW) — dostępny i czy własny usera.
    hasXaiKey: Boolean(getXaiKey(cfg)),
    ownXaiKey: Boolean(cfg.xaiKey?.trim()),
    // ownKeys = czy użytkownik ustawił WŁASNY klucz (nadpisuje wspólny domyślny).
    ownKeys: {
      openrouter: Boolean(cfg.openrouterKey?.trim()),
      nanogpt: Boolean(cfg.nanogptKey?.trim()),
    },
    providers: Object.fromEntries(
      Object.entries(providers || {}).map(([k, v]) => [
        k,
        { configured: Boolean(v?.apiKey) },
      ]),
    ),
  };
}
