import { generateText, stepCountIs, tool, type ToolSet } from "ai";
import { z } from "zod";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "../../db/index.js";
import {
  rpChats,
  rpMessageFaces,
  rpPainterRuns,
  type RpMessageFace,
  type RpPainterRun,
  type RpPainterRunDetail,
} from "../../db/schema.js";
import { loadActiveMessages } from "./messages.js";
import {
  API_PROVIDERS,
  PAINTER_DEFAULTS,
  apiProviderOf,
  buildProviderOptions,
  getApiKey,
  getFalKey,
  getRunwareKey,
  imageProviderOf,
  loadConfig,
  pinnedProviderOf,
  reasoningBudgetOf,
  type ApiProvider,
  type GenerationSettings,
  type ImageProvider,
  type PainterRunwareModels,
  type SubjectType,
} from "./config.js";
import { makeChatClient } from "./client.js";
import { logImageUsage, logUsage } from "./usage.js";
import { scopeOf, worldOfChat } from "./worlds.js";
import { readFile, type Scope } from "./store.js";
import {
  addFaceState,
  faceImageUrl,
  findState,
  readFaceImage,
  readFacesRegistry,
  resolveFacesScope,
  type FaceStateEntry,
  type FacesLocation,
  type FacesRegistry,
} from "./faces.js";
import { generateFaceImage } from "./imageGen.js";
import {
  PAINTER_KIND_ORDER,
  PAINTER_KINDS,
  isRootOfKind,
  kindOfStatePath,
  type PainterKind,
  type PainterKindSpec,
  type PainterKindsConfig,
} from "./painterKinds.js";
import { resolvePromptLanguage, type PromptLanguage } from "./i18n/language.js";
import { painterStrings } from "./i18n/painter.js";
import { currentUserId } from "../userContext.js";

/** Ustawienia potrzebne malarzowi (podzbiór ustawień czatu). */
export interface PainterSettings {
  /** Provider API czatu — nieużywany do obrazów. Agent-DECYDENT (tekst) ma WŁASNY provider
   *  (painterApiProvider), a GENERACJA OBRAZÓW idzie na painterImageProvider (domyślnie runware). */
  apiProvider?: ApiProvider;
  /** Model agenta czatu — fallback nieistotny (malarz ma własny domyślny model). */
  model?: string;
  /** Pełne, osobne ustawienia malarza (model tekstowy, temperatura, routing…). */
  painter?: GenerationSettings;
  /** Provider agenta-DECYDENTA (model tekstowy dobierający stany): openrouter | nanogpt.
   *  Domyślnie OpenRouter (apiProviderOf mapuje puste/nieznane na openrouter). Osobny od
   *  providera OBRAZÓW (painterImageProvider). */
  painterApiProvider?: ApiProvider;
  /** Płaski skrót z UI (panel sceny zapisuje painterModel obok painterImageModel). */
  painterModel?: string;
  painterEnabled?: boolean;
  /** Ile ostatnich wiadomości malarz widzi (domyślnie 15). */
  painterContext?: number;
  /** Model obrazkowy (OpenRouter) — generacja base OD ZERA i edycje przy providerze openrouter. */
  painterImageModel?: string;
  /** Provider obrazkowy dla EDYCJI stanów (z referencjami): openrouter | fal. */
  painterImageProvider?: ImageProvider;
  /** Model fal.ai dla edycji z referencji (FLUX.2 klein edit); wymaga image_urls. */
  painterFalModel?: string;
  /** Globalny/fallback model Runware (AIR, np. roleplay:1@8) — txt2img base + img2img przy providerze runware. */
  painterRunwareModel?: string;
  /** Per-kategoria checkpointy Runware: base wg podmiotu (male/female/child/animal), miny osobno (expression).
   *  Puste sloty spadają na painterRunwareModel. Tylko przy providerze runware. */
  painterRunwareModels?: PainterRunwareModels;
  /** LoRA Runware (AIR + waga) dobierane OSOBNO od checkpointu — tylko przy providerze runware. */
  painterRunwareLoras?: { air: string; weight: number }[];
  /** fal.ai / runware: pozwól na NSFW. fal: enable_safety_checker=false; runware: bez bramki. */
  painterNsfw?: boolean;
  /** Styl portretów od zera (EN; pusty = SCRATCH_STYLE). */
  painterStyle?: string;
  /** Per-rodzaj nadpisania (provider/model/styl) rodzajów generacji: sheety, sylwetki…
   *  (patrz painterKinds.ts). Rodzaj face korzysta ze starych pól powyżej. */
  painterKinds?: PainterKindsConfig;
  /** Ręczne nadpisania parametrów generacji „jak w ComfyUI" z panelu Malarza — puste pole = automatyka
   *  (logika rodzaju/profilu/presetu). Dotyczą TYLKO Runware; openrouter/fal ignorują steps/seed/CFG,
   *  a strength działa jedynie przy referencjach (img2img). */
  painterGenParams?: { strength?: number; cfgScale?: number; steps?: number; seed?: number };
  jailbreak?: string;
  promptLanguage?: string;
}

/** Czaty z trwającym przebiegiem malarza (blokada współbieżności). */
const runningChats = new Set<number>();
/** Rejestry twarzy z trwającą generacją studia. Klucz znamespace'owany userem — sam
 *  registryPath (np. „library/characters/alice.faces.md") NIE jest unikalny per-user, więc
 *  bez userId user B widziałby run usera A (cudze prompty/koszty) i dostawał 409 przy jego
 *  generacji. currentUserId() (ALS trasy auth) izoluje te wpisy per-user. */
const studioRunning = new Set<string>();
const studioRunByRegistry = new Map<string, number>();

/** Klucz mapy/setu studia: `${userId}:${registryPath}` (izolacja per-user). */
function studioKey(registryPath: string): string {
  return `${currentUserId()}:${registryPath}`;
}

export function isPainterRunning(chatId: number): boolean {
  return runningChats.has(chatId);
}

export function isStudioRunning(registryPath: string): boolean {
  return studioRunning.has(studioKey(registryPath));
}

/** Ostatni przebieg studia dla konkretnego rejestru twarzy (pamięć procesu, bez migracji DB). */
export function studioRunForRegistry(registryPath: string): RpPainterRun | null {
  const id = studioRunByRegistry.get(studioKey(registryPath));
  if (!id) return null;
  return db.select().from(rpPainterRuns).where(eq(rpPainterRuns.id, id)).get() || null;
}

/** Wszystkie przypisania twarzy czatu (od najstarszego — UI mapuje per wiadomość). */
export function listChatFaces(chatId: number): RpMessageFace[] {
  return db
    .select()
    .from(rpMessageFaces)
    .where(eq(rpMessageFaces.chatId, chatId))
    .orderBy(rpMessageFaces.id)
    .all();
}

/** Ostatnie N przebiegów malarza czatu (od najnowszego) — telemetria do panelu. */
export function listChatRuns(chatId: number, limit = 20): RpPainterRun[] {
  return db
    .select()
    .from(rpPainterRuns)
    .where(eq(rpPainterRuns.chatId, chatId))
    .orderBy(desc(rpPainterRuns.id))
    .limit(limit)
    .all();
}

/** Ostatnie N przypisań danej postaci w czacie (od najnowszego). */
function recentFacesFor(chatId: number, characterPath: string, limit: number): RpMessageFace[] {
  return db
    .select()
    .from(rpMessageFaces)
    .where(and(eq(rpMessageFaces.chatId, chatId), eq(rpMessageFaces.characterPath, characterPath)))
    .orderBy(desc(rpMessageFaces.id))
    .limit(limit)
    .all();
}

/** Model tekstowy malarza: własne pole → domyślny (nie dziedziczy po czacie —
 *  sluggi czatu bywają z przestrzeni NanoGPT). */
function painterModel(settings: PainterSettings): string {
  return settings.painterModel || settings.painter?.model || PAINTER_DEFAULTS.model;
}

/** Provider agenta-DECYDENTA (model tekstowy) — wybieralny w panelu Malarza, domyślnie OpenRouter. */
function painterAgentProvider(settings: PainterSettings): ApiProvider {
  return apiProviderOf(settings.painterApiProvider);
}

function painterImageModel(settings: PainterSettings): string {
  return settings.painterImageModel || PAINTER_DEFAULTS.imageModel;
}

/** Wybrany provider obrazkowy malarza. runware/openrouter robią też base OD ZERA (txt2img);
 *  fal umie tylko edycję z referencji, więc base przy fal spada na OpenRouter (patrz dispatch). */
function painterImageProvider(settings: PainterSettings): ImageProvider {
  return imageProviderOf(settings.painterImageProvider ?? PAINTER_DEFAULTS.imageProvider);
}

function painterFalModel(settings: PainterSettings): string {
  return settings.painterFalModel || PAINTER_DEFAULTS.falModel;
}

function painterRunwareModel(settings: PainterSettings): string {
  return settings.painterRunwareModel || PAINTER_DEFAULTS.runwareModel;
}

/**
 * Checkpoint Runware dobierany PER GENERACJĘ (tylko przy providerze runware).
 *  - Korzeń/base OD ZERA (empty sources) → wg subjectType: male/female/child/animal biorą swój slot
 *    z painterRunwareModels (animal domyślnie WAI v17 — v8 ubierał zwierzęta, WAI je renderuje gołe).
 *  - Edycja non-root (img2img z referencji: miny/stany emocji oraz warianty bazy) → slot expression.
 *  Fallback każdej ścieżki: slot kategorii → globalny painterRunwareModel → PAINTER_DEFAULTS.runwareModel.
 *
 * CROSS-MODEL REALITY: baza na v8 + jej stan-emocja na WAI v17 dla TEJ SAMEJ postaci jest OK —
 * img2img przy strength ~0.5 trzyma strukturę seeda (kadr/twarz/sylwetkę), a lekki delta stylu
 * między checkpointami jest oczekiwany i zamierzony (best-per-task: v8 do baz, WAI v17 do min).
 */
function resolveRunwareCheckpoint(
  settings: PainterSettings,
  target: { subjectType: SubjectType; isRootTarget: boolean },
): string {
  const cats = settings.painterRunwareModels ?? {};
  const global = painterRunwareModel(settings);
  // Klucz slotu per-kategoria: korzeń wg podmiotu (male/female/child/animal), non-root = expression.
  // `animal` ma WŁASNY slot (domyślnie WAI v17) — v8 ubierał zwierzęta, WAI renderuje czyste gołe.
  const slotKey: keyof PainterRunwareModels | undefined = target.isRootTarget
    ? target.subjectType
    : "expression";
  // Fallback slotu: ustawienie czatu → HARDCODE PAINTER_DEFAULTS.runwareModels (backend autorytatywny,
  // nie tylko seed frontu) → globalny painterRunwareModel → PAINTER_DEFAULTS.runwareModel. Dzięki temu
  // czat BEZ painterRunwareModels i tak routuje bazy male/female/child na v8, a miny na WAI v17.
  const slot = slotKey
    ? cats[slotKey]?.trim() || PAINTER_DEFAULTS.runwareModels[slotKey]?.trim()
    : undefined;
  return slot || global || PAINTER_DEFAULTS.runwareModel;
}

/** Ręczne nadpisania parametrów generacji („jak w ComfyUI") — znormalizowane pola liczbowe.
 *  Puste/undefined = automatyka; clampy właściwe (strength 0.2–0.9, CFG 1–12, steps 10–50)
 *  nakładamy dopiero w miejscu użycia (generate_face / imageGen). */
interface PainterGenParams {
  strength?: number;
  cfgScale?: number;
  steps?: number;
  seed?: number;
}

/** Znormalizuj ręczne nadpisania z ustawień: odfiltruj nie-liczby/NaN (puste pole panelu → undefined,
 *  czyli dotychczasowa automatyka). Zero nadpisań → wszystkie pola undefined (ścieżka bez zmian). */
function normalizeGenParams(settings: PainterSettings): PainterGenParams {
  const g = settings.painterGenParams;
  if (!g || typeof g !== "object") return {};
  const num = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;
  return {
    strength: num(g.strength),
    cfgScale: num(g.cfgScale),
    steps: num(g.steps),
    seed: num(g.seed),
  };
}

/** LoRA Runware z ustawień (walidacja kształtu) — puste dla nie-runware / braku wyboru. */
function painterRunwareLoras(settings: PainterSettings): { air: string; weight: number }[] {
  const arr = settings.painterRunwareLoras;
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((l) => l && typeof l.air === "string" && l.air.trim())
    .map((l) => ({ air: l.air, weight: Number(l.weight) || 1 }));
}

/** Model obrazkowy REALNIE użyty przy danym providerze — do wiernego stemplowania telemetrii
 *  (rp_painter_runs.imageModel), zamiast zawsze domyślnego modelu OpenRoutera (gemini).
 *  Runware: to STEMPEL RUNU (globalny/fallback checkpoint) — jeden run może dobrać różne
 *  checkpointy per postać/stan (v8 base + WAI v17 mina). REALNY per-kategoria checkpoint każdej
 *  wygenerowanej twarzy zapisuje rp_message_faces.imageModel (genModel z resolveRunwareCheckpoint). */
function resolvedImageModel(settings: PainterSettings): string {
  const provider = painterImageProvider(settings);
  if (provider === "runware") return painterRunwareModel(settings);
  if (provider === "fal") return painterFalModel(settings);
  return painterImageModel(settings);
}

/** Doklej AIR-y LoRA do stringa modelu (atrybucja: checkpoint + LoRA) — tylko dla runware. */
function modelWithLoras(model: string, loras: { air: string; weight: number }[]): string {
  return loras.length
    ? `${model} +lora ${loras.map((l) => `${l.air}×${l.weight}`).join(", ")}`
    : model;
}

function painterRunError(
  telemetry: { detail: RpPainterRunDetail[]; imageError: string; lastError: string },
  text?: string,
  // finishReason generacji — pusty przebieg bez tekstu jest inaczej leczony przy "length"
  // (reasoning zjadł limit tokenów) niż przy "stop" (model po cichu odmówił w reasoningu).
  finishReason?: string,
): string | null {
  if (telemetry.imageError) return telemetry.imageError;
  if (telemetry.detail.some((d) => d.action !== "skip")) return null;
  if (telemetry.lastError) return telemetry.lastError;
  const reply = text?.trim();
  if (reply) return `Malarz nie wywołał generate_face. Odpowiedź modelu: ${reply.slice(0, 500)}`;
  const fin = finishReason ? ` (finishReason: ${finishReason})` : "";
  return telemetry.detail.length
    ? "Malarz pominął postać i nie wygenerował żadnego obrazu."
    : `Malarz zakończył przebieg bez wywołania narzędzia generate_face${fin}.`;
}

interface PresentCharacter {
  path: string; // world-rel karta, np. "characters/alice.md"
  name: string;
  loc: FacesLocation;
  states: FaceStateEntry[];
  card?: string; // fragment karty (wygląd) — tylko dla postaci bez bazy (bootstrap od zera)
}

// Domowy styl portretów generowanych OD ZERA (bez referencji): baza anime pchnięta w
// malarski semi-realizm — miękko malowana skóra, realistyczne proporcje, widoczna praca
// pędzla. TRIM: usunięto młodzieżowo-kobiece sygnały („large luminous expressive eyes,
// bright catchlights, warm subsurface glow, golden highlights") — feminizowały i odmładzały
// każdą postać na czele promptu. Zostaje NEUTRALNY płciowo/wiekowo styl. Kadr: JEDNA osoba,
// popiersie 1:1 wypełniające kadr. FIX DUPLIKACJI: dawne „torso fills the FULL WIDTH of the
// bottom edge" przy 1:1 zmuszało model do kafelkowania (tryptyk/2–3 postacie obok siebie, żeby
// „wypełnić całą szerokość"). Zamiast tego: jawnie JEDEN podmiot + head-and-shoulders wypełnia
// kadr (ramiona mogą sięgać boków), bez mandatu pełnej szerokości — anty-pływające-popiersie
// zostaje BEZ prowokowania kafelków.
const SCRATCH_STYLE =
  "Clean anime digital illustration pushed toward painterly semi-realism: crisp thin lineart softened into painterly rendering with visible brushwork, softly blended skin shading, realistic grounded facial proportions, hair painted in soft flowing strands, muted natural palette, plain solid white background with no scenery or props, exactly ONE person in frame (no duplicate or side-by-side figures, not a triptych, not a split panel, not a character reference sheet), a single subject centered in bust / head-and-shoulders portrait framing, head-and-shoulders filling the frame with the shoulders able to reach the sides, background visible only above and beside the shoulders, no empty vignette or fade-out below the body (no floating bust, no cut-out silhouette), square 1:1 edge-to-edge composition (no border, no frame, no margin around the artwork), no text, no watermark.";

// Styl portretu ZWIERZĘCIA — BEZ ludzkiego popiersia („torso fills the bottom edge" /
// „head-and-shoulders"): kadr popiersia PROWOKOWAŁ ludzki tors (pies/koń wychodził jako
// antropomorf w kurtce). Kadrujemy CAŁE zwierzę w naturalnej zwierzęcej postawie, wyłącznie
// czworonożna anatomia, żadnego ludzkiego torsu/ramion/rąk, żadnych ubrań ani akcesoriów.
const ANIMAL_STYLE =
  "Semi-realistic painterly animal portrait of the WHOLE animal in a natural animal posture: full animal head and body, quadruped anatomy only, standing or resting on all fours in a natural stance, NO human torso, NO human shoulders, arms or hands, NO upright bipedal pose, ABSOLUTELY NO clothing, accessories, straps or worn devices of any kind (no collar, no leash, no harness, no coat, no jacket, no shirt, and NO muzzle restraint / basket muzzle strapped over the face), the animal's snout completely BARE and unobstructed, soft detailed fur or feather rendering with visible brushwork, expressive natural animal eyes, muted natural palette, plain solid pure-white background only, absolutely no scenery, no room, no environment and no props, the animal centered and filling the frame, square 1:1 edge-to-edge composition (no border, no frame, no margin), no text, no watermark.";

/** Profil podmiotu portretu (kotwice + kategoryczny negatyw + CFG + styl) dobierany przez malarza. */
interface SubjectProfile {
  /** Kotwice płci/wieku/gatunku wstawiane NA POCZĄTKU promptu (subject-first, dominują w Illustrious). */
  anchors: string;
  /** Kategoryczny negatyw PŁCIOWY/GATUNKOWY (np. male → 1girl, feminine features).
   *  NIE zawiera strukturalnego negatywu duplikacji (HUMAN_DEDUP_NEG) — ten dokleja się
   *  osobno per rodzaj generacji (spec.dedupNegative), bo sheety go NIE chcą (wiele ujęć). */
  negativeAdd: string;
  /** Czy podmiot w ogóle podlega negatywowi duplikacji JEDNEJ postaci (ludzie tak, zwierzę
   *  ma własny anty-antropomorf i NIE dostaje HUMAN_DEDUP_NEG). */
  dedup: boolean;
  /** CFG bazy (wyższy = mocniejsze trzymanie promptu) nadpisujący płaski preset 5. */
  cfg: number;
  /** Wariant stylu (animal bez ludzkiego popiersia; male grounded; child wholesome). */
  style: string;
}

// 4 profile: male / female / child / animal. Malarz wybiera je per postać (subjectType).
// male: męskie kotwice + negatyw feminizujący + wyższy CFG; child: TWARDY SFW (nsfw wymuszony
// na false w kodzie) + osłonowe negatywy + wholesome; animal: „no humans" + gatunek z promptu.
// Strukturalny negatyw DUPLIKACJI dla ludzi (nie animal): base bywał z drugą głową / bliźniakiem /
// dodatkową osobą — te tagi tną kadr do JEDNEJ postaci. (Content „solo/jedna postać" niesie guidance.)
const HUMAN_DEDUP_NEG =
  "2boys, 2girls, multiple people, (multiple people:1.3), multiple views, duplicate, twins, extra person, clone, group, triptych, split panel, reference sheet, another person, other people, background character, background people, crowd, 2people, bystander, chibi, extra head, scenery, indoors, room interior, window, disembodied hand, extra hand, extra arm, floating hand, another person's hand, second person's arm, hand on face, hand on cheek, hand on chin, hand under chin, hand to mouth, hand on head, hand on forehead, hand near face, hands touching face, fingers on face, headpat, being touched, groping";
const SUBJECT_PROFILES: Record<SubjectType, SubjectProfile> = {
  male: {
    anchors: "solo, solo focus, 1 person, 1boy, male, adult man",
    negativeAdd: "1girl, feminine features, breasts, makeup, lipstick",
    dedup: true,
    cfg: 6.5,
    style: `${SCRATCH_STYLE} Grounded, rugged, weathered masculine rendering.`,
  },
  female: {
    anchors: "solo, solo focus, 1 person, 1girl, woman",
    negativeAdd: "",
    dedup: true,
    cfg: 6,
    style: SCRATCH_STYLE,
  },
  child: {
    anchors: "solo, solo focus, 1 person, child, young kid",
    // + strukturalny negatyw nienaturalnych oczu (WAI ciągnie ku bursztynowo-czerwonym u dzieci).
    negativeAdd:
      "nsfw, sexual, suggestive, revealing clothing, cleavage, large breasts, mature body, adult, lingerie, red eyes, glowing eyes, unnatural eye color, sclera",
    dedup: true,
    cfg: 6,
    style: `${SCRATCH_STYLE} Soft, wholesome, innocent children's-book warmth.`,
  },
  animal: {
    anchors: "no humans",
    // TWARDY anty-antropomorf: większe ssaki (pies/koń) wychodziły jako furry/antro z ludzkim
    // torsem w rozpiętej kurtce. Blokujemy anthro/humanoida, ludzką anatomię (tors/klata/ramiona/
    // ręce), postawę dwunożną ORAZ ubrania (kurtka, obroża, kaganiec, uprząż, koszula, płaszcz).
    // dedup=false: zwierzę ma WŁASNY anty-antropomorf i NIE dostaje HUMAN_DEDUP_NEG.
    negativeAdd:
      "anthro, anthropomorphic, furry, humanoid, human, 1girl, 1boy, person, human torso, human body, human anatomy, muscular chest, pecs, abs, human arms, human hands, holding, standing upright, bipedal, clothing, jacket, collar, harness, shirt, coat, muzzle, muzzle (device), basket muzzle, muzzle restraint, dog muzzle, leash, strap, frame, border, scenery, background people, another animal",
    dedup: false,
    cfg: 6.5,
    style: ANIMAL_STYLE,
  },
};

// Tagi jakości twarzy doklejane do KAŻDEGO portretu (od zera i edycji z referencji),
// provider-agnostycznie (openrouter / fal / runware dostają je w polu prompt). Cel:
// ładniejsze, ciekawsze, adekwatne twarze — bez wymuszania konkretnych rysów (te
// niesie opis postaci / referencja). MUSZĄ być NEUTRALNE PŁCIOWO: słowa typu
// „beautiful/delicate/alluring" feminizowały mężczyzn (modele Illustrious bez jawnej
// płci i tak ciążą ku 1girl). Płeć/charakterystykę niesie opis postaci + guidance i18n.
const PORTRAIT_QUALITY =
  "detailed face, detailed eyes, expressive eyes, well-defined features, high detail, sharp focus";
// Portrety/twarze/miny malarza są zawsze na czystym, prostym tle (postać bez
// scenografii) — malarz nie ma narzędzia „scena", więc dotyczy to wszystkich generacji.
const WHITE_BG = "white background, simple background";
// Tylko KORZEŃ (base / base_wariant = kanoniczny portret referencyjny) patrzy w
// obiektyw i jest frontalny; stany-emocje mogą odwracać wzrok / kadr (three-quarter,
// looking away, over-the-shoulder) — dlatego NIE doklejamy im „looking at viewer".
const BASE_FRAMING = "looking at viewer, front-facing, facing the viewer";

/** Wejście do złożenia planu generacji obrazu (czysta funkcja, bez efektów ubocznych). */
interface GenerationPlanArgs {
  kind: PainterKind;
  spec: PainterKindSpec;
  subjectType: SubjectType;
  isRootTarget: boolean;
  /** Czy generacja ma referencje (img2img) — steruje gałęziami promptu i siły. */
  hasRefs: boolean;
  /** Ścieżka stanu (do detekcji mocnej ekspresji strongExpr dla face). */
  state: string;
  /** Rdzeń treści promptu (opis stanu/miny/sylwetki). */
  prompt: string;
  // --- pochodne z ustawień (dokładnie te, których używa generate_face) ---
  imageProvider: ImageProvider;
  imageModel: string;
  falModel: string;
  resolveRunware: (target: { subjectType: SubjectType; isRootTarget: boolean }) => string;
  kindsCfg: PainterKindsConfig;
  nsfw: boolean;
  genParams: PainterGenParams;
  style?: string;
  runwareLoras: { air: string; weight: number }[];
}

/** Plan generacji — wszystko, co trafia do generateFaceImage (bez refs/steps/seed, które
 *  wołający trzyma lokalnie). Provider/model/loras są nadpisywalne (reroll z atrybucji stanu). */
interface GenerationPlan {
  provider: ImageProvider;
  model: string;
  loras: { air: string; weight: number }[];
  finalPrompt: string;
  negativeAdd: string;
  cfgScale: number;
  strength: number | undefined;
  width: number;
  height: number;
  aspectRatio: "1:1" | "2:3" | "3:2";
  effNsfw: boolean;
}

/**
 * Składa PLAN generacji obrazu z rodzaju/podmiotu/promptu i pochodnych ustawień — bez żadnych
 * efektów (bez sieci, DB, plików). Wyodrębnione z execute generate_face 1:1: identyczne
 * składanie promptu (gałąź tagowa body*@runware vs proza, SUBJECT_PROFILES, keepTags,
 * PORTRAIT_QUALITY/WHITE_BG/BASE_FRAMING dla face), rozwiązanie providera/modelu per kind,
 * negatyw (płciowy + dedup + rodzajowy), CFG (profil→cfgMax) i siła (strongExpr 0.55 / spec.strength).
 * Używane przez generate_face ORAZ reroll (ten sam obraz-plan bez agenta-decydenta).
 */
function composeGenerationPlan(a: GenerationPlanArgs): GenerationPlan {
  const { kind, spec, subjectType, isRootTarget, hasRefs, state, prompt } = a;
  // Profil podmiotu (kotwice/negatyw płciowy/CFG/styl) — subject-first składanie promptu.
  const profile = SUBJECT_PROFILES[subjectType];
  // Per-rodzaj nadpisania (provider/model/styl). face NIE MA nadpisań rodzajowych — trzyma
  // dokładnie stare pola (imageProvider/imageModel/style) dla zerowej regresji face.
  const kindCfg = kind === "face" ? {} : a.kindsCfg[kind] || {};
  // TWARDY GUARD: dziecko ZAWSZE SFW — nigdy nie wysyłamy treści jawnych dla dziecka.
  const effNsfw = subjectType === "child" ? false : a.nsfw;
  // Tagi jakości + kadr. face: PORTRAIT_QUALITY + białe tło + „looking at viewer" TYLKO dla
  // korzenia. Inne rodzaje: lekki zestaw jakości + framing rodzaju, BEZ WHITE_BG.
  const qualityTags =
    kind === "face"
      ? [PORTRAIT_QUALITY, WHITE_BG, isRootTarget ? BASE_FRAMING : ""].filter(Boolean).join(", ")
      : ["detailed face, high detail, sharp focus", spec.framing].filter(Boolean).join(", ");
  // Styl/kadr: face bierze styl profilu (albo nadpisanie usera); inne rodzaje — kindCfg.style albo spec.style.
  const styleBlock =
    kind === "face" ? a.style?.trim() || profile.style : kindCfg.style?.trim() || spec.style;
  // Klauzula „zachowaj tożsamość" (face img2img) zależna od podmiotu (animal ≠ ludzie).
  const keepClause =
    subjectType === "animal"
      ? "same animal, same species, same fur pattern and markings, same build, only the body language and expression change"
      : "same character, same face, same hairstyle and outfit, expression and pose changed";
  // Provider chciany: face → dzisiejszy imageProvider; inne rodzaje → kindCfg.provider albo spec.provider.
  const wantProvider: ImageProvider =
    kind === "face" ? a.imageProvider : imageProviderOf(kindCfg.provider ?? spec.provider);
  const useRunware = wantProvider === "runware";
  const useFal = wantProvider === "fal" && hasRefs;
  const genProvider: ImageProvider = useRunware ? "runware" : useFal ? "fal" : "openrouter";
  // Rodzaje sylwetek (body/candid/explicit) — mają WŁASNE składanie promptu na Runware.
  const bodyKind = kind === "body" || kind === "body_candid" || kind === "body_explicit";
  // Tożsamość sylwetki niosą POWTÓRZONE tagi danbooru (nie proza) — explicit bez „same outfit".
  const bodyKeepTags =
    kind === "body_explicit"
      ? "same face, same hair color, same hairstyle, same eye color, same build, same pose"
      : "same face, same hair color, same hairstyle, same eye color, same outfit, same build";
  const finalPrompt =
    kind === "face"
      ? !hasRefs
        ? `${profile.anchors}, ${prompt}\n\n${styleBlock}\n\n${qualityTags}`
        : isRootTarget
          ? `${prompt}, ${profile.anchors}, same character and face, apply the described look change\n\n${qualityTags}`
          : `${prompt}, ${profile.anchors}, ${keepClause}`
      : bodyKind && genProvider === "runware"
        ? [spec.rating, profile.anchors, prompt, hasRefs ? bodyKeepTags : "", spec.framing, styleBlock]
            .map((s) => (s || "").trim())
            .filter(Boolean)
            .join(", ")
        : !hasRefs
          ? `${profile.anchors}, ${prompt}\n\n${styleBlock}\n\n${qualityTags}`
          : // Nano/fal (język naturalny) z referencją: prymat REFERENCJI wprost i NA POCZĄTKU —
            // tekst wygrywa z obrazkiem, więc bez tej klauzuli sprzeczne tagi tożsamości od
            // agenta (albo brak stylu) dawały INNĄ osobę w INNYM stylu (candid Rivera: foto
            // brunet z sheeta blond-anime). Styl artystyczny też ma iść z referencji.
            `Depict EXACTLY the same person as in the reference image: same face, same hair colour and hairstyle, same eye colour, same distinctive features, and keep the SAME art style and rendering as the reference. ${prompt}, ${profile.anchors}\n\n${styleBlock}\n\n${qualityTags}`;
  // Model per provider i rodzaj (patrz komentarze przy resolveRunwareCheckpoint).
  const genModel = useRunware
    ? kind === "face"
      ? a.resolveRunware({ subjectType, isRootTarget })
      : kindCfg.model?.trim() ||
        (spec.provider === "runware" ? spec.model || "" : "") ||
        a.resolveRunware({ subjectType, isRootTarget: true })
    : useFal
      ? a.falModel
      : kind === "face"
        ? a.imageModel
        : kindCfg.model?.trim() ||
          (spec.provider === "openrouter" ? spec.model || "" : "") ||
          a.imageModel;
  // LoRA dotyczą TYLKO Runware; fal/openrouter je ignorują.
  const genLoras = useRunware ? a.runwareLoras : [];
  // Mocne ekspresje słabo przebijają przy img2img 0.5 — podbij do 0.55 (tylko edycja z referencją).
  const strongExpr =
    hasRefs &&
    /\b(surprise|surprised|shock|shocked|startl|gasp|aghast|astonish|scream|terror|horror)/i.test(
      `${state} ${prompt}`,
    );
  const editStrength = strongExpr ? 0.55 : undefined;
  // Ręczne nadpisanie siły (clamp 0.2–0.9) ma PIERWSZEŃSTWO; działa tylko przy referencjach.
  const manualStrength =
    hasRefs && a.genParams.strength != null
      ? Math.min(0.9, Math.max(0.2, a.genParams.strength))
      : undefined;
  const strength = manualStrength ?? (kind === "face" ? editStrength : spec.strength);
  // Ręczne nadpisanie CFG (clamp 1–12) ma pierwszeństwo przed CFG profilu; potem cap rodzaju (cfgMax).
  const genCfgBase =
    a.genParams.cfgScale != null ? Math.min(12, Math.max(1, a.genParams.cfgScale)) : profile.cfg;
  const cfgScale = spec.cfgMax != null ? Math.min(genCfgBase, spec.cfgMax) : genCfgBase;
  // Negatyw: płciowy z profilu + strukturalna duplikacja (gdy rodzaj i podmiot jej chcą) + rodzajowy.
  const negativeAdd = [
    profile.negativeAdd,
    spec.dedupNegative && profile.dedup ? HUMAN_DEDUP_NEG : "",
    spec.negativeAdd,
  ]
    .filter((s) => s && s.trim())
    .join(", ");
  return {
    provider: genProvider,
    model: genModel,
    loras: genLoras,
    finalPrompt,
    negativeAdd,
    cfgScale,
    strength,
    width: spec.width,
    height: spec.height,
    aspectRatio: spec.aspectRatio,
    effNsfw,
  };
}

/** Obecne w scenie postacie (nie-pending); bez rejestru → kandydatki na bootstrap od zera. */
function collectPresentCharacters(chatId: number): { scope: Scope; chars: PresentCharacter[] } | null {
  const chat = db.select().from(rpChats).where(eq(rpChats.id, chatId)).get();
  if (!chat) return null;
  let scope: Scope;
  try {
    scope = scopeOf(worldOfChat(chat));
  } catch {
    return null;
  }
  const s = (chat.settings || {}) as {
    activeCharacterPaths?: string[];
    pendingIntros?: { path: string }[];
  };
  const pending = new Set((s.pendingIntros || []).map((p) => p.path));
  const chars: PresentCharacter[] = [];
  for (const p of s.activeCharacterPaths || []) {
    if (!p.startsWith("characters/") || pending.has(p)) continue;
    let f;
    try {
      f = readFile(scope, p);
    } catch {
      f = null;
    }
    if (!f) continue;
    const loc = resolveFacesScope(scope, p);
    const reg = readFacesRegistry(loc.scope, loc.charRel);
    const states = reg?.states || [];
    // Bez korzenia base: postać zostaje — agent wygeneruje base OD ZERA z opisu
    // wyglądu z karty (fragment ciała karty jako materiał do promptu).
    const card = states.some((st) => st.level === 0) ? undefined : appearanceExcerpt(f.body || "");
    chars.push({ path: p, name: f.name, loc, states, card });
  }
  return { scope, chars };
}

/**
 * Uruchamia malarza po odpowiedzi agenta (w tle). Dla każdej obecnej postaci
 * przypisuje stan twarzy do najnowszej wiadomości asystenta (lub generuje nowy).
 */
export async function maybeRunPainter(
  chatId: number,
  settings: PainterSettings,
  opts: { force?: boolean; messageId?: number } = {},
): Promise<{ started: boolean; reason?: string }> {
  // startedAt = „od kiedy mamy najnowszą wiadomość" (moment startu maybeRunPainter).
  const startedAt = Date.now();
  if (!opts.force && settings.painterEnabled === false) {
    return { started: false, reason: "malarz wyłączony" };
  }
  if (runningChats.has(chatId)) return { started: false, reason: "malarz już pracuje" };

  // Agent-decydent malarza (model tekstowy hy3) działa na WYBRANYM providerze (domyślnie
  // OpenRouter) — stąd wymóg jego klucza do startu. Sama GENERACJA OBRAZÓW idzie na osobny
  // provider (runware/fal/openrouter), z własnym kluczem (patrz buildTools / generateFaceImage).
  const cfg = loadConfig();
  const provider = painterAgentProvider(settings);
  const apiKey = getApiKey(provider, cfg);
  if (!apiKey) {
    return { started: false, reason: `brak klucza ${API_PROVIDERS[provider].label}` };
  }

  // Cel: przekazana wiadomość albo najnowsza aktywna odpowiedź asystenta.
  let targetId = opts.messageId;
  if (targetId == null) {
    const msgs = loadActiveMessages(chatId);
    const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
    if (!lastAssistant) return { started: false, reason: "brak odpowiedzi narratora" };
    targetId = lastAssistant.id;
  }

  const collected = collectPresentCharacters(chatId);
  if (!collected || !collected.chars.length) {
    return { started: false, reason: "brak obecnych postaci" };
  }

  const lang = resolvePromptLanguage(settings.promptLanguage);
  const context = Math.max(2, settings.painterContext ?? PAINTER_DEFAULTS.context);

  runningChats.add(chatId);
  void (async () => {
    try {
      await runPainter(chatId, targetId!, settings, apiKey, collected.chars, context, lang, startedAt);
    } catch (e) {
      console.error("[roleplay] painter error", e);
    } finally {
      runningChats.delete(chatId);
    }
  })();
  return { started: true };
}

/** Przycięcie długiej wiadomości do promptu malarza. */
function clip(text: string, max = 600): string {
  const t = (text || "").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/**
 * Fragment karty z opisem WYGLĄDU (do generacji base od zera): karty bywają długie,
 * a sekcja wyglądu siedzi w środku — celuj w nagłówek/etykietę appearance/wygląd,
 * z małym kontekstem przed i większym za; bez trafienia — początek karty.
 */
function appearanceExcerpt(body: string, max = 1500): string {
  const m = /appearance|wygląd|looks\s*:/i.exec(body);
  if (!m) return clip(body, max);
  const start = Math.max(0, m.index - 100);
  const cut = body.slice(start, start + max).trim();
  const section = `${start > 0 ? "…" : ""}${cut}${start + max < body.length ? "…" : ""}`;
  // Początek karty zwykle niesie wiek/kim jest („Helena (63) po trzydziestu latach…")
  // — bez niego agent generuje bazę bez wieku i postać wychodzi domyślnie młoda.
  const intro = start > 0 ? clip(body, 300) : "";
  return intro ? `${intro}\n${section}` : section;
}

// Prompt stanu w drzewie = inwentarz tego, co jest na obrazku — agent wybiera
// stan na jego podstawie, więc tnij oszczędnie (telegraficzne prompty ≤200 znaków
// wchodzą w całości; ucinamy tylko stare, gadatliwe i opisy baz od zera).
function clipPrompt(text: string, max = 400): string {
  const t = (text || "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

/** Wspólny zestaw narzędzi malarza (kontekst czatu + wpisy przypisań). */
function buildTools(args: {
  chatId: number;
  messageId: number;
  imageModel: string;
  /** Klucz providera DECYDENTA (LLM) — od wyboru painterApiProvider bywa NanoGPT,
   *  więc NIE nadaje się do ścieżki obrazkowej OpenRouter Images (401). */
  apiKey: string;
  /** Klucz OpenRouter do GENERACJI OBRAZÓW (Nano) — rozwiązywany niezależnie od decydenta. */
  openrouterImageKey: string;
  /** Provider obrazkowy edycji stanów (z referencjami): openrouter | fal. */
  imageProvider: ImageProvider;
  /** Model fal.ai (edit) + klucz fal — używane tylko dla edycji z referencji przy imageProvider=fal. */
  falModel: string;
  falKey: string;
  /** Checkpoint Runware PER GENERACJĘ (base wg płci/wieku, miny osobnym modelem) — resolveRunwareCheckpoint. */
  resolveRunware: (target: { subjectType: SubjectType; isRootTarget: boolean }) => string;
  runwareKey: string;
  /** LoRA Runware (AIR + waga) — doklejane do generacji TYLKO przy imageProvider=runware. */
  runwareLoras: { air: string; weight: number }[];
  /** fal.ai / runware: pozwól na NSFW. */
  nsfw: boolean;
  charByPath: Map<string, PresentCharacter>;
  lang: PromptLanguage;
  /** Rodzaje generacji dozwolone w tym przebiegu (czat = tylko "face"; studio = wybrany albo wszystkie). */
  allowedKinds: PainterKind[];
  /** Per-rodzaj nadpisania usera (provider/model/styl) rodzajów innych niż face. */
  kindsCfg: PainterKindsConfig;
  /** Ręczne nadpisania parametrów generacji („jak w ComfyUI"): strength/CFG/steps/seed z panelu Malarza.
   *  Puste pola = automatyka (logika rodzaju/profilu/presetu). Dotyczą Runware (patrz normalizeGenParams). */
  genParams: PainterGenParams;
  /** Studio: bez use_face i bez wpisu przypisania (jedno-shot generacja). */
  studio?: boolean;
  /** Styl portretów od zera (nadpisuje domowy SCRATCH_STYLE). */
  style?: string;
  /** Rejestrator telemetrii przebiegu (detail per postać + offsety czasu + koszt obrazków). */
  telemetry: { startedAt: number; detail: RpPainterRunDetail[]; imageCost: number; lastError: string; imageError: string };
}): ToolSet {
  const { chatId, messageId, imageModel, openrouterImageKey, imageProvider, falModel, falKey, resolveRunware, runwareKey, runwareLoras, nsfw, charByPath, lang, allowedKinds, kindsCfg, genParams, studio, telemetry } = args;
  const t = painterStrings(lang);

  // „Dokładnie jedna akcja na postać": po przypisaniu use_face jest blokowany
  // (generate zostaje dozwolony — bootstrap to łańcuch base → emocja, a kolejne
  // przypisanie nadpisuje poprzednie w UI). Bez tego agent potrafi po trafnym
  // stanie dorzucić jeszcze use_face i zepsuć finalny wybór.
  const assignedChars = new Set<string>();
  // Postaci, dla których generacja obrazu padła (błąd API obrazków, np. 402).
  // NIE przypisujemy im nic w tym przebiegu — poprzedni portret zostaje (frontend
  // niesie ostatni użyty stan dalej), a downgrade do gorszego stanu jest blokowany.
  const imageFailed = new Set<string>();
  const insertAssignment = (
    ch: PresentCharacter,
    state: string,
    imageUrl: string,
    // Atrybucja obrazka (provider + model). Przy generacji znamy je wprost; przy use_face
    // (reużycie istniejącego stanu) doczytujemy z ostatniego przypisania tego stanu (niżej).
    attribution?: { provider?: string | null; imageModel?: string | null },
  ) => {
    if (studio) return;
    assignedChars.add(ch.path);
    db.insert(rpMessageFaces)
      .values({
        chatId,
        messageId,
        characterPath: ch.path,
        facesPath: ch.loc.registryPath,
        state,
        image: imageUrl,
        provider: attribution?.provider ?? null,
        imageModel: attribution?.imageModel ?? null,
      })
      .run();
  };

  // Atrybucja stanu reużywanego przez use_face: ostatnie przypisanie tego stanu (w rejestrze
  // twarzy tej postaci), które miało zapisany provider — przenosimy „kto namalował ten portret"
  // dalej. Stan wgrany/skadrowany przez usera (bez wcześniejszej generacji) → brak → null.
  const attributionOfState = (facesPath: string, state: string): { provider: string | null; imageModel: string | null } => {
    const row = db
      .select({ provider: rpMessageFaces.provider, imageModel: rpMessageFaces.imageModel })
      .from(rpMessageFaces)
      .where(
        and(
          // Zawężenie do bieżącego czatu (jak recentFacesFor) — inaczej reużycie stanu
          // przenosiłoby atrybucję (provider/imageModel) z CUDZEGO czatu/usera.
          eq(rpMessageFaces.chatId, chatId),
          eq(rpMessageFaces.facesPath, facesPath),
          eq(rpMessageFaces.state, state),
          isNotNull(rpMessageFaces.provider),
        ),
      )
      .orderBy(desc(rpMessageFaces.id))
      .limit(1)
      .get();
    return { provider: row?.provider ?? null, imageModel: row?.imageModel ?? null };
  };

  const generate_face = tool({
    description: t.generateFaceDesc,
    inputSchema: z.object({
      characterPath: z.string().describe(t.genCharParam),
      state: z.string().describe(t.genStateParam),
      kind: z
        .enum(PAINTER_KIND_ORDER as [PainterKind, ...PainterKind[]])
        .default("face")
        .describe(t.genKindParam),
      subjectType: z.enum(["male", "female", "child", "animal"]).describe(t.genSubjectParam),
      sources: z.array(z.string()).max(3).default([]).describe(t.genSourcesParam),
      prompt: z.string().describe(t.genPromptParam),
    }),
    execute: async ({ characterPath, state: stateRaw, kind, subjectType, sources: sourcesRaw, prompt }) => {
      const ch = charByPath.get(characterPath);
      if (!ch) return { ok: false, error: t.errUnknownCharacter(characterPath) };
      // NORMALIZACJA ścieżek stanów: LLM potrafi skleić ścieżkę rejestru/postaci ze ścieżką
      // stanu ("characters/river.faces.md/body/mischievous") — zdejmij znane prefiksy,
      // zamiast odbijać poprawną intencję błędem errStateMissing.
      const stripStatePrefix = (p: string): string => {
        let s = String(p).replace(/^\/+|\/+$/g, "");
        for (const pre of [ch.loc.charRel, ch.loc.registryPath, ch.path]) {
          if (pre && s.startsWith(`${pre}/`)) {
            s = s.slice(pre.length + 1);
            break;
          }
        }
        return s;
      };
      const state = stripStatePrefix(stateRaw);
      const sources = sourcesRaw.map(stripStatePrefix);
      // Obrazki tej postaci już padły w tym przebiegu — nie próbuj ponownie (i tak
      // padnie), zostaw jej poprzedni portret.
      if (imageFailed.has(ch.path)) return { ok: false, error: t.errImageUnavailable };
      // Świeży odczyt rejestru — mógł się zmienić w trakcie przebiegu (poprzednie
      // generate). Brak rejestru jest OK tylko przy generacji od zera (puste źródła).
      const reg = readFacesRegistry(ch.loc.scope, ch.loc.charRel);
      const spec = PAINTER_KINDS[kind];
      // Rodzaj musi być dozwolony w tym przebiegu (czat = tylko "face"; studio = wybrany/wszystkie).
      if (!allowedKinds.includes(kind)) {
        return { ok: false, error: t.errKindNotAllowed({ kind, allowed: allowedKinds.join(", ") }) };
      }
      // Korzeń ścieżki stanu MUSI należeć do rodzaju (base*→face, sheet*→face_sheet, body*→body…),
      // inaczej rejestr zmieszałby rodzaje w jednym drzewie i kindOfStatePath dałby zły rodzaj.
      if (kindOfStatePath(state) !== kind) {
        return { ok: false, error: t.errKindRoot({ state, kind, root: spec.rootPrefix }) };
      }
      // Korzeń rodzaju (jeden segment prefiksu) — generacja OD ZERA i (dla face) kadr frontalny tylko tu.
      const isRootTarget = isRootOfKind(state, kind);
      // Puste źródła = generacja OD ZERA — wyłącznie dla korzenia rodzaju.
      if (!sources.length && !isRootTarget) {
        return { ok: false, error: t.errScratchRootOnly(state) };
      }
      if (sources.length && !reg) return { ok: false, error: t.errStateMissing("base") };
      // Drzewo maks 2 poziomy pod bazą (głębsze twarze są zbyt zniekształcone, a look
      // zakopany w emocjach przestaje być reużywalny — od looków są bazy-warianty).
      if (state.split("/").length > 3) return { ok: false, error: t.errStateTooDeep(state) };
      // Istniejącego stanu nie nadpisujemy — od reużycia jest use_face, od odświeżenia
      // wariant pod nową nazwą (bez tego agent potrafi w kółko regenerować base).
      if (reg && findState(reg, state)) return { ok: false, error: t.errStateExists(state) };
      // Wczytaj obrazki-źródła (walidacja istnienia + poziomu ≤ 2 robi też addFaceState).
      const refs: Buffer[] = [];
      for (const src of sources) {
        const st = findState(reg!, src);
        if (!st) return { ok: false, error: t.errStateMissing(src) };
        if (st.level > 2) return { ok: false, error: `Źródło "${src}" jest za głębokie (poziom ${st.level}).` };
        try {
          refs.push(readFaceImage(st.image));
        } catch {
          return { ok: false, error: `Nie udało się wczytać obrazka źródła "${src}".` };
        }
      }
      // NSFW-gate rodzaju: body_explicit tylko przy włączonym NSFW i NIGDY dla dziecka
      // (twardy zakaz — patrz effNsfw, ale tu odrzucamy generację explicit dla dziecka wprost).
      if (spec.requiresNsfw) {
        if (subjectType === "child") return { ok: false, error: t.errChildExplicit };
        if (!nsfw) return { ok: false, error: t.errNsfwRequired };
      }
      // Prompt telegraficzny: face jak dotąd (od zera 700 / baza 300 / stan 200); rodzaje sylwetek
      // i sheetów niosą opis stroju/budowy z karty, więc mają własne limity ze spec.promptMax.
      const promptMax = !sources.length
        ? spec.promptMax[0]
        : kind === "face"
          ? isRootTarget
            ? 300
            : 200
          : spec.promptMax[1];
      if (prompt.length > promptMax) return { ok: false, error: t.errPromptTooLong(promptMax) };
      // Jeden zamrożony moment: sekwencje („then", „shifting to") dają komiks/kadr w kadrze.
      const seqHit = /\b(then|shifting (?:to|into)|turning into|becoming|followed by|changing (?:to|into)|transition(?:s|ing)? (?:to|into))\b/i.exec(
        prompt,
      );
      if (seqHit) return { ok: false, error: t.errPromptSequence(seqHit[0]) };
      // Bez imion: imię w promptcie = zapieczona scena/druga postać, stan traci reużywalność.
      const nameHit = [...charByPath.values()]
        .map((c) => c.name)
        .filter((n) => n && n.length > 1)
        .find((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(prompt));
      if (nameHit) return { ok: false, error: t.errPromptHasName(nameHit) };
      // Plan generacji (prompt/provider/model/negatyw/CFG/siła/wymiary) — wyodrębniony do
      // composeGenerationPlan (współdzielony z rerollem). Zachowanie bajt-w-bajt jak dawniej.
      const plan = composeGenerationPlan({
        kind,
        spec,
        subjectType,
        isRootTarget,
        hasRefs: refs.length > 0,
        state,
        prompt,
        imageProvider,
        imageModel,
        falModel,
        resolveRunware,
        kindsCfg,
        nsfw,
        genParams,
        style: args.style,
        runwareLoras,
      });
      // effNsfw: dziecko zawsze false (twardy guard SFW w planie).
      const effNsfw = plan.effNsfw;
      console.log(
        `[roleplay] malarz generate_face ${ch.name}: kind=${kind} subjectType=${subjectType} nsfw=${nsfw}→effNsfw=${effNsfw} state=${state} sources=[${sources.join(", ")}]`,
      );
      // Klucz providera obrazów: brak → oznacz „obraz padł", zostaw poprzedni portret (bez cofania do base).
      //  - runware: base OD ZERA (txt2img) i edycje (img2img), bez bramki NSFW.
      //  - fal: edycja WYMAGA referencji; base OD ZERA i tak idzie na OpenRouter (plan degraduje na openrouter).
      //  - openrouter (Nano): base i edycje, filtr NSFW sztywny.
      if (plan.provider === "runware" && !runwareKey) {
        telemetry.imageError = "brak klucza Runware";
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        return { ok: false, error: t.errImageUnavailable };
      }
      if (plan.provider === "fal" && !falKey) {
        telemetry.imageError = "brak klucza fal.ai";
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        return { ok: false, error: t.errImageUnavailable };
      }
      if (plan.provider === "openrouter" && !openrouterImageKey) {
        telemetry.imageError = "brak klucza OpenRouter (obrazy)";
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        return { ok: false, error: t.errImageUnavailable };
      }
      const genProvider = plan.provider;
      const genModel = plan.model;
      const genLoras = plan.loras;
      // NIGDY klucz decydenta (args.apiKey — bywa NanoGPT): OpenRouter Images 401.
      const genKey = genProvider === "runware" ? runwareKey : genProvider === "fal" ? falKey : openrouterImageKey;
      // Do logu/atrybucji doklejamy AIR-y LoRA do stringa modelu (checkpoint + LoRA).
      const logModel = modelWithLoras(genModel, genLoras);
      // Sama generacja obrazu w osobnym try — jej błąd (402/HTTP/sieć) NIE jest czymś, co agent
      // naprawi promptem: oznacz postać jako „obraz padł" i zostaw poprzedni portret.
      const imgStart = Date.now();
      let img;
      try {
        img = await generateFaceImage({
          provider: genProvider,
          apiKey: genKey,
          model: genModel,
          prompt: plan.finalPrompt,
          references: refs,
          // Runware/fal honorują NSFW; OpenRouter (Nano) ma sztywny filtr → nie ma po co.
          nsfw: genProvider === "openrouter" ? false : effNsfw,
          loras: genLoras,
          cfgScale: plan.cfgScale,
          negativeAdd: plan.negativeAdd,
          // Podbita siła edycji dla mocnych ekspresji (undefined → domyślne 0.5 w imageGen).
          strength: plan.strength,
          // Ręczne nadpisania „jak w ComfyUI" (Runware; openrouter/fal ignorują): kroki + seed.
          steps: genParams.steps,
          seed: genParams.seed,
          // Wymiary/aspekt per rodzaj (Runware width/height; OpenRouter/fal aspectRatio).
          width: plan.width,
          height: plan.height,
          aspectRatio: plan.aspectRatio,
        });
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        telemetry.imageError = msg;
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        console.warn(`[roleplay] malarz: generacja obrazu padła (${ch.name}) — zostawiam poprzedni portret:`, msg);
        return { ok: false, error: t.errImageUnavailable };
      }
      try {
        const imageMs = Date.now() - imgStart;
        telemetry.imageCost += Number(img.cost) || 0;
        // Loguj REALNY provider + model (z LoRA), zawsze — także studio (chatId=null,
        // atrybucja przez userId; rp_usage.chatId jest już nullable).
        logImageUsage({
          chatId: studio ? null : chatId,
          model: logModel,
          cost: img.cost,
          provider: genProvider,
        });
        const added = addFaceState({
          scope: ch.loc.scope,
          charRel: ch.loc.charRel,
          statePath: state,
          imageBuffer: img.buffer,
          prompt,
          sources,
          characterName: ch.name,
          // Atrybucja W REJESTRZE (nod „czym generowany"): realny provider + model z LoRA —
          // spójna z logImageUsage/rp_message_faces (chat pokazuje to samo co kanwa Malarza).
          provider: genProvider,
          model: logModel,
          // Podmiot generacji — zapisywany do rerollu bez agenta (odtworzenie planu z rejestru).
          subjectType,
        });
        // Odśwież lokalne drzewo stanów (kolejne wywołania widzą nowy stan).
        ch.states = readFacesRegistry(ch.loc.scope, ch.loc.charRel)?.states || ch.states;
        // Atrybucja: realny provider + model (z LoRA), którym POWSTAŁ ten portret (nie hardcode Gemini).
        insertAssignment(ch, added.statePath, added.url, { provider: genProvider, imageModel: logModel });
        telemetry.detail.push({
          characterPath: ch.path,
          state: added.statePath,
          action: "generate",
          imageMs,
          swapMs: Date.now() - telemetry.startedAt,
        });
        return { ok: true, state: added.statePath, message: t.generateOk({ character: ch.name, state: added.statePath }) };
      } catch (e: any) {
        return { ok: false, error: String(e?.message ?? e) };
      }
    },
  });

  const skip_character = tool({
    description: t.skipDesc,
    inputSchema: z.object({
      characterPath: z.string().describe(t.skipCharParam),
      reason: z.string().optional().describe(t.skipReasonParam),
    }),
    execute: async ({ characterPath }) => {
      const ch = charByPath.get(characterPath);
      telemetry.detail.push({ characterPath: ch?.path ?? characterPath, action: "skip" });
      return { ok: true, message: t.skipOk };
    },
  });

  // Diagnostyka: każdy odrzut toola do logu + telemetrii — pusty przebieg pokaże
  // w panelu OSTATNI powód odmowy zamiast cichego „nic się nie stało".
  const wrap = <T extends { execute?: any }>(name: string, tl: T): T => {
    const orig = tl.execute;
    tl.execute = async (args: unknown, opts: unknown) => {
      const res = await orig(args, opts);
      if (res && res.ok === false && res.error) {
        telemetry.lastError = `${name}: ${res.error}`;
        console.warn(`[roleplay] malarz odrzut ${name}:`, res.error);
      }
      return res;
    };
    return tl;
  };
  wrap("generate_face", generate_face);

  if (studio) return { generate_face, skip_character };

  const use_face = tool({
    description: t.useFaceDesc,
    inputSchema: z.object({
      characterPath: z.string().describe(t.useFaceCharParam),
      state: z.string().describe(t.useFaceStateParam),
    }),
    execute: async ({ characterPath, state: stateRaw }) => {
      const ch = charByPath.get(characterPath);
      if (!ch) return { ok: false, error: t.errUnknownCharacter(characterPath) };
      // Jak w generate_face: zdejmij sklejony prefiks rejestru/postaci ze ścieżki stanu.
      const state = [ch.loc.charRel, ch.loc.registryPath, ch.path].reduce(
        (s, pre) => (pre && s.startsWith(`${pre}/`) ? s.slice(pre.length + 1) : s),
        String(stateRaw).replace(/^\/+|\/+$/g, ""),
      );
      if (assignedChars.has(ch.path)) return { ok: false, error: t.errAlreadyAssigned(ch.name) };
      // Po awarii obrazu blokujemy też use_face — inaczej agent zdegradowałby portret
      // do byle istniejącego stanu (np. base). Ma zostać poprzedni.
      if (imageFailed.has(ch.path)) return { ok: false, error: t.errImageUnavailable };
      const reg = readFacesRegistry(ch.loc.scope, ch.loc.charRel);
      const st = reg ? findState(reg, state) : undefined;
      if (!st) return { ok: false, error: t.errStateMissing(state) };
      // ANTY-MONOTONIA: dwa ostatnie przypisania tej postaci to ten sam stan → wymuś wariant.
      const last2 = recentFacesFor(chatId, ch.path, 2);
      if (last2.length === 2 && last2.every((r) => r.state === state)) {
        return { ok: false, error: t.errMonotony(state) };
      }
      // Reużycie: przenieś atrybucję (provider+model) z pierwotnej generacji tego stanu.
      insertAssignment(ch, state, faceImageUrl(st.image), attributionOfState(ch.loc.registryPath, state));
      telemetry.detail.push({
        characterPath: ch.path,
        state,
        action: "use",
        swapMs: Date.now() - telemetry.startedAt,
      });
      return { ok: true, state, message: t.useFaceOk({ character: ch.name, state }) };
    },
  });
  wrap("use_face", use_face);

  return { use_face, generate_face, skip_character };
}

async function runPainter(
  chatId: number,
  messageId: number,
  settings: PainterSettings,
  apiKey: string,
  chars: PresentCharacter[],
  context: number,
  lang: PromptLanguage,
  startedAt: number,
): Promise<void> {
  const t = painterStrings(lang);
  const cfg: GenerationSettings = settings.painter || {};
  const model = painterModel(settings);
  // Provider agenta-decydenta (klucz przekazany z maybeRunPainter należy do tego providera).
  const provider = painterAgentProvider(settings);
  const imageModel = painterImageModel(settings);
  const imageProvider = painterImageProvider(settings);
  const falModel = painterFalModel(settings);
  const cfgForKeys = loadConfig();
  const falKey = getFalKey(cfgForKeys) || "";
  const runwareKey = getRunwareKey(cfgForKeys) || "";
  // Klucz OpenRouter do OBRAZOW (Nano) - niezalezny od providera decydenta (bywa NanoGPT).
  const openrouterImageKey = getApiKey("openrouter", cfgForKeys) || "";
  const runwareLoras = imageProvider === "runware" ? painterRunwareLoras(settings) : [];
  const charByPath = new Map(chars.map((c) => [c.path, c]));

  // Telemetria przebiegu: wiersz status=running na starcie, detail rośnie w toolach.
  const telemetry = { startedAt, detail: [] as RpPainterRunDetail[], imageCost: 0, lastError: "", imageError: "" };
  // Stempluj REALNIE rozwiązany model obrazkowy providera (nie zawsze gemini) + LoRA (runware).
  const runImageModel = modelWithLoras(resolvedImageModel(settings), runwareLoras);
  const run = db
    .insert(rpPainterRuns)
    .values({ chatId, messageId, startedAt, agentModel: model, imageModel: runImageModel, status: "running" })
    .returning({ id: rpPainterRuns.id })
    .get();

  // Blok postaci: pełne drzewo stanów (ścieżka + zapisany prompt) + ostatnie 2 przypisania.
  const charBlocks = chars.map((ch) => {
    const tree = ch.states.length
      ? ch.states
          .slice()
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((s) => t.stateLine({ path: s.path, level: s.level, prompt: clipPrompt(s.prompt) }))
          .join("\n")
      : t.noStates;
    const recent = recentFacesFor(chatId, ch.path, 2)
      .reverse()
      .map((r) => r.state)
      .join(", ");
    const recentLine = recent ? t.recentAssignments(recent) : t.noAssignments;
    // Postać bez bazy: fragment karty (wygląd) + jawna instrukcja bootstrapu.
    const cardBlock = ch.card ? `\n${t.bootstrapNote}\n${t.cardExcerpt(ch.card)}` : "";
    return `${t.characterHeader({ name: ch.name, path: ch.path })}\n${t.stateTreeHeader}\n${tree}\n${recentLine}${cardBlock}`;
  });

  const msgs = loadActiveMessages(chatId).slice(-context);
  const transcript = msgs
    .map((m) => `${m.role === "user" ? t.player : t.narrator}: ${clip(m.content || "") || t.noText}`)
    .join("\n\n");

  // Jawny status NSFW także w przebiegu czatowym (twarze) — bez niego decydent bywa
  // nadgorliwy przy stanach sugestywnych („no indication NSFW is enabled" → cicha odmowa).
  const nsfwNote = settings.painterNsfw === true ? t.nsfwEnabledNote : t.nsfwDisabledNote;
  const prompt = `${t.charactersHeader}\n\n${charBlocks.join("\n\n")}\n\n${nsfwNote}\n\n${t.transcriptHeader(
    msgs.length,
  )} ${t.latestNote}\n\n${transcript}`;

  const jailbreak = (settings.jailbreak || "").trim();
  const system = jailbreak ? `${t.system}\n\n${jailbreak}` : t.system;

  const tools = buildTools({
    chatId,
    messageId,
    imageModel,
    apiKey,
    openrouterImageKey,
    imageProvider,
    falModel,
    falKey,
    resolveRunware: (target) => resolveRunwareCheckpoint(settings, target),
    runwareKey,
    runwareLoras,
    nsfw: settings.painterNsfw === true,
    charByPath,
    lang,
    // Czatowy malarz NIE generuje sylwetek/sheetów — tylko portrety twarzy (rodzaj face).
    allowedKinds: ["face"],
    kindsCfg: settings.painterKinds || {},
    genParams: normalizeGenParams(settings),
    style: settings.painterStyle,
    telemetry,
  });
  const chatClient = makeChatClient(provider, apiKey, "Page Roleplay Painter");
  const reasoningBudget = reasoningBudgetOf(model, cfg.reasoningMaxTokens, cfg.reasoningEffort);

  try {
    const genParams = {
      model: chatClient.chatModel(model),
      system,
      prompt,
      tools,
      // ~2 kroki na postać (use_face/generate_face + zapas na poprawkę) + bufor.
      stopWhen: [stepCountIs(2 * chars.length + 2)],
      temperature: cfg.temperature ?? PAINTER_DEFAULTS.temperature,
      topP: cfg.topP ?? PAINTER_DEFAULTS.topP,
      maxOutputTokens: (cfg.maxOutputTokens ?? PAINTER_DEFAULTS.maxOutputTokens) + reasoningBudget,
      providerOptions: buildProviderOptions(
        cfg.providerRouting,
        provider,
        cfg.reasoningEffort,
        reasoningBudget,
      ),
    };
    let result = await generateText(genParams);
    // hy3 potrafi (rzadko) skończyć bez ANI JEDNEGO tool-calla — jedna tania powtórka
    // zamiast cichego braku portretu.
    if (!telemetry.detail.length) {
      console.log(`[roleplay] malarz: zero akcji w przebiegu #${run.id} — ponawiam raz`);
      result = await generateText(genParams);
    }

    // Koszt agenta spływa z opóźnieniem (generation stats) — douzupełniamy wiersz
    // przebiegu po fakcie; panel malarza polluje, więc koszt „doskoczy".
    void logUsage({
      chatId,
      source: "painter",
      apiProvider: provider,
      model,
      fallbackProvider: pinnedProviderOf(cfg.providerRouting),
      apiKey,
      event: result,
    }).then((cost) => {
      if (cost != null) {
        db.update(rpPainterRuns).set({ agentCost: cost }).where(eq(rpPainterRuns.id, run.id)).run();
      }
    });
    db.update(rpPainterRuns)
      .set({
        finishedAt: Date.now(),
        status: "done",
        detail: telemetry.detail,
        imageCost: telemetry.imageCost,
        // Awaria obrazu (402/HTTP) ma priorytet — „obrazek nie przyszedł"; inaczej
        // pusty przebieg pokazuje ostatni powód odmowy tooli (diagnostyka; finishReason
        // odróżnia cichą odmowę w reasoningu od ucięcia limitem tokenów).
        error: painterRunError(telemetry, result.text, result.finishReason),
      })
      .where(eq(rpPainterRuns.id, run.id))
      .run();
  } catch (e: any) {
    db.update(rpPainterRuns)
      .set({
        finishedAt: Date.now(),
        status: "error",
        error: String(e?.message ?? e),
        detail: telemetry.detail,
      })
      .where(eq(rpPainterRuns.id, run.id))
      .run();
    throw e;
  }
}

/**
 * Tryb studia: jednorazowa generacja stanu twarzy z panelu Twarzy (bez kontekstu
 * czatu i bez wpisów przypisań). Guard per rejestr (studioRunning). Fire-and-forget.
 */
export function runPainterStudio(args: {
  scope: Scope;
  characterRel: string;
  instruction: string;
  settings?: PainterSettings;
  /** Rodzaj generacji wybrany w panelu Malarza (pusty = agent wybiera z dozwolonych rodzajów). */
  kind?: PainterKind | null;
  /** Stany-źródła wskazane przez usera (references; pierwszy niesie tożsamość/look). */
  sources?: string[];
}): { started: boolean; reason?: string } {
  const loc = resolveFacesScope(args.scope, args.characterRel);
  // Klucz znamespace'owany userem — liczony RAZ (start i finally muszą użyć tego samego).
  const key = studioKey(loc.registryPath);
  if (studioRunning.has(key)) {
    return { started: false, reason: "studio już generuje" };
  }
  const settings = args.settings || {};
  const cfg = loadConfig();
  const provider = painterAgentProvider(settings);
  const apiKey = getApiKey(provider, cfg);
  if (!apiKey) return { started: false, reason: `brak klucza ${API_PROVIDERS[provider].label}` };

  const lang = resolvePromptLanguage(settings.promptLanguage);
  const startedAt = Date.now();
  studioRunning.add(key);
  const kind = args.kind ?? null;
  const sources = Array.isArray(args.sources) ? args.sources : [];
  void (async () => {
    try {
      await runStudio(loc, key, args.instruction, settings, apiKey, lang, startedAt, kind, sources);
    } catch (e) {
      console.error("[roleplay] painter studio error", e);
    } finally {
      studioRunning.delete(key);
    }
  })();
  return { started: true };
}

async function runStudio(
  loc: FacesLocation,
  /** Znamespace'owany userem klucz mapy studia (`${userId}:${registryPath}`). */
  key: string,
  instruction: string,
  settings: PainterSettings,
  apiKey: string,
  lang: PromptLanguage,
  startedAt: number,
  /** Rodzaj wybrany w panelu (null = agent wybiera z dozwolonych). */
  kind: PainterKind | null,
  /** Stany-źródła wskazane przez usera (references). */
  sources: string[],
): Promise<void> {
  const t = painterStrings(lang);
  const cfg: GenerationSettings = settings.painter || {};
  const model = painterModel(settings);
  // Provider agenta-decydenta (klucz przekazany z runPainterStudio należy do tego providera).
  const provider = painterAgentProvider(settings);
  const imageModel = painterImageModel(settings);
  const imageProvider = painterImageProvider(settings);
  const falModel = painterFalModel(settings);
  const cfgForKeys = loadConfig();
  const falKey = getFalKey(cfgForKeys) || "";
  const runwareKey = getRunwareKey(cfgForKeys) || "";
  // Klucz OpenRouter do OBRAZOW (Nano) - niezalezny od providera decydenta (bywa NanoGPT).
  const openrouterImageKey = getApiKey("openrouter", cfgForKeys) || "";
  const runwareLoras = imageProvider === "runware" ? painterRunwareLoras(settings) : [];
  const telemetry = { startedAt, detail: [] as RpPainterRunDetail[], imageCost: 0, lastError: "", imageError: "" };
  // Stempluj REALNIE rozwiązany model obrazkowy providera (nie zawsze gemini) + LoRA (runware).
  const runImageModel = modelWithLoras(resolvedImageModel(settings), runwareLoras);
  const run = db
    .insert(rpPainterRuns)
    .values({ chatId: null, messageId: null, startedAt, agentModel: model, imageModel: runImageModel, status: "running" })
    .returning({ id: rpPainterRuns.id })
    .get();
  studioRunByRegistry.set(key, run.id);

  // Nazwa + drzewo stanów istniejącej postaci (materiał do kompozycji).
  const reg = readFacesRegistry(loc.scope, loc.charRel);
  const name = reg?.name || loc.charRel.replace(/^characters\//, "").replace(/\.faces\.md$/, "");
  const ch: PresentCharacter = { path: loc.charRel, name, loc, states: reg?.states || [] };
  const charByPath = new Map([[loc.charRel, ch]]);

  const tree = ch.states.length
    ? ch.states
        .slice()
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((s) => t.stateLine({ path: s.path, level: s.level, prompt: clipPrompt(s.prompt) }))
        .join("\n")
    : t.noStates;
  // Zadanie + (opcjonalnie) notka o wybranym rodzaju i wskazanych źródłach — doklejane w nowych
  // liniach, żeby agent wywołał generate_face z DOKŁADNIE tym kind/źródłami. Nota niesie też
  // ROZWIĄZANY provider rodzaju: od niego zależy reguła tożsamości (Nano/fal = referencja niesie
  // tożsamość, zero tagów wyglądu; Runware = model tagowy, tagi z promptu źródła).
  const kindProvider = (k: PainterKind): string => {
    const spec = PAINTER_KINDS[k];
    const cfgK = (settings.painterKinds || {})[k] || {};
    return k === "face"
      ? painterImageProvider(settings)
      : imageProviderOf(cfgK.provider ?? spec.provider);
  };
  const kindNote = kind
    ? `\n${t.studioKindNote({ label: PAINTER_KINDS[kind].label, kind, root: PAINTER_KINDS[kind].rootPrefix, provider: kindProvider(kind) })}`
    : "";
  const sourcesNote = sources.length ? `\n${t.studioSourcesNote(sources.join(", "))}` : "";
  // Jawny status NSFW: bramka i tak siedzi w narzędziu (errNsfwRequired), ale decydent (hy3)
  // bez tej informacji ZAKŁADAŁ „NSFW niewłączone" i odmawiał body_explicit zanim dotknął
  // narzędzia (runy #240/242/243 — odmowa wprost albo cicho w reasoningu, pusty przebieg).
  const nsfwNote = settings.painterNsfw === true ? t.nsfwEnabledNote : t.nsfwDisabledNote;
  const prompt = `${t.characterHeader({ name: ch.name, path: ch.path })}\n${t.stateTreeHeader}\n${tree}\n\n${nsfwNote}\n\n${t.studioTask(
    instruction,
  )}${kindNote}${sourcesNote}`;

  const jailbreak = (settings.jailbreak || "").trim();
  // Przewodnik po rodzajach (kindsGuide) w systemie studia — studio umie wszystkie rodzaje.
  const baseSystem = `${t.studioSystem}\n\n${t.kindsGuide}`;
  const system = jailbreak ? `${baseSystem}\n\n${jailbreak}` : baseSystem;

  // Studio nie ma wiadomości czatu — chatId/messageId nieistotne (studio: bez wpisów).
  const tools = buildTools({
    chatId: 0,
    messageId: 0,
    imageModel,
    apiKey,
    openrouterImageKey,
    imageProvider,
    falModel,
    falKey,
    resolveRunware: (target) => resolveRunwareCheckpoint(settings, target),
    runwareKey,
    runwareLoras,
    nsfw: settings.painterNsfw === true,
    charByPath,
    lang,
    // Wybrany rodzaj → tylko on; brak wyboru → agent może użyć każdego rodzaju.
    allowedKinds: kind ? [kind] : [...PAINTER_KIND_ORDER],
    kindsCfg: settings.painterKinds || {},
    genParams: normalizeGenParams(settings),
    studio: true,
    style: settings.painterStyle,
    telemetry,
  });
  const chatClient = makeChatClient(provider, apiKey, "Page Roleplay Painter");
  const reasoningBudget = reasoningBudgetOf(model, cfg.reasoningMaxTokens, cfg.reasoningEffort);

  try {
    const genParamsCall = {
      model: chatClient.chatModel(model),
      system,
      prompt,
      tools,
      stopWhen: [stepCountIs(4)],
      temperature: cfg.temperature ?? PAINTER_DEFAULTS.temperature,
      topP: cfg.topP ?? PAINTER_DEFAULTS.topP,
      maxOutputTokens: (cfg.maxOutputTokens ?? PAINTER_DEFAULTS.maxOutputTokens) + reasoningBudget,
      providerOptions: buildProviderOptions(
        cfg.providerRouting,
        provider,
        cfg.reasoningEffort,
        reasoningBudget,
      ),
    };
    let result = await generateText(genParamsCall);
    // hy3 potrafi skończyć bez ANI JEDNEGO tool-calla i bez tekstu (odmowa/deliberacja
    // zjedzona w reasoningu albo ucięta limitem) — jedna tania powtórka jak w przebiegu
    // czatowym, zamiast cichego pustego runu (runy #242/243).
    if (!telemetry.detail.length && !result.text?.trim()) {
      console.log(`[roleplay] malarz studio: zero akcji w przebiegu #${run.id} (finishReason=${result.finishReason}) — ponawiam raz`);
      result = await generateText(genParamsCall);
    }
    // Koszt agenta-decydenta studia (LLM) — wcześniej NIE był logowany. chatId=null,
    // atrybucja przez userId; koszt spływa z opóźnieniem i douzupełnia agentCost przebiegu.
    void logUsage({
      chatId: null,
      source: "painter",
      apiProvider: provider,
      model,
      fallbackProvider: pinnedProviderOf(cfg.providerRouting),
      apiKey,
      event: result,
    }).then((cost) => {
      if (cost != null) {
        db.update(rpPainterRuns).set({ agentCost: cost }).where(eq(rpPainterRuns.id, run.id)).run();
      }
    });
    db.update(rpPainterRuns)
      .set({
        finishedAt: Date.now(),
        status: "done",
        detail: telemetry.detail,
        imageCost: telemetry.imageCost,
        // Awaria obrazu (402/HTTP) ma priorytet — „obrazek nie przyszedł"; inaczej
        // pusty przebieg pokazuje ostatni powód odmowy tooli (diagnostyka; finishReason
        // odróżnia cichą odmowę w reasoningu od ucięcia limitem tokenów).
        error: painterRunError(telemetry, result.text, result.finishReason),
      })
      .where(eq(rpPainterRuns.id, run.id))
      .run();
  } catch (e: any) {
    db.update(rpPainterRuns)
      .set({
        finishedAt: Date.now(),
        status: "error",
        error: String(e?.message ?? e),
        detail: telemetry.detail,
      })
      .where(eq(rpPainterRuns.id, run.id))
      .run();
    throw e;
  }
}

// =================== REROLL (wariant bez agenta-decydenta) ===================

/** Powód „zajęte" dla rerollu/trybu bezpośredniego — dzieli guard studioRunning ze studiem. */
export const REROLL_BUSY = "studio już generuje lub trwa reroll";

/** Znormalizuj zapisany podmiot do SubjectType (nieznany → null). */
function subjectTypeOf(v: string | null | undefined): SubjectType | null {
  return v === "male" || v === "female" || v === "child" || v === "animal" ? v : null;
}

/**
 * Podmiot do rerollu: zapisany w stanie → dowolny inny stan rejestru z podmiotem → "female"
 * (fallback: stare rejestry bez pola `podmiot` — bezpieczny domyślny podmiot ludzki żeński).
 */
function rerollSubjectType(st: FaceStateEntry, reg: FacesRegistry): SubjectType {
  const own = subjectTypeOf(st.subjectType);
  if (own) return own;
  for (const s of reg.states) {
    const other = subjectTypeOf(s.subjectType);
    if (other) return other;
  }
  return "female";
}

/**
 * Parsuje atrybucję modelu z rejestru: string modelu może mieć sufiks LoRA doklejony przez
 * modelWithLoras („<base> +lora air×w, air×w"). Zwraca czysty checkpoint + listę LoRA.
 */
function parseModelAttribution(model: string): { base: string; loras: { air: string; weight: number }[] } {
  const marker = " +lora ";
  const idx = model.indexOf(marker);
  if (idx < 0) return { base: model.trim(), loras: [] };
  const base = model.slice(0, idx).trim();
  const loras = model
    .slice(idx + marker.length)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [air, w] = part.split("×");
      return { air: (air || "").trim(), weight: Number(w) || 1 };
    })
    .filter((l) => l.air);
  return { base, loras };
}

/**
 * Wolna nazwa wariantu-rodzeństwa: ostatni segment ścieżki + sufiks `_v2`,`_v3`… Korzeń
 * `body`→`body_v2` (nadal przechodzi kindOfStatePath jako ten sam rodzaj — sufiks po `_`),
 * stan potomny `base/angry`→`base/angry_v2`. Istniejący sufiks `_vN` zdejmujemy, by warianty
 * były rodzeństwem tego samego rdzenia (`body_v2` reroll → `body_v3`). Iteruj aż wolna ścieżka.
 */
function nextVariantPath(reg: FacesRegistry, statePath: string): string {
  const segs = statePath.split("/");
  const baseSeg = segs[segs.length - 1].replace(/_v\d+$/, "");
  const build = (n: number) => [...segs.slice(0, -1), `${baseSeg}_v${n}`].join("/");
  for (let v = 2; v < 1000; v++) {
    if (!findState(reg, build(v))) return build(v);
  }
  return [...segs.slice(0, -1), `${baseSeg}_v${Date.now()}`].join("/");
}

/**
 * REROLL stanu — „wygeneruj jeszcze raz z tymi samymi parametrami", BEZ agenta-decydenta
 * (zero kosztu LLM). Odtwarza generację ze stanu rejestru (prompt, źródła, kind, subjectType,
 * provider/model z atrybucji) i zapisuje wynik jako NOWY stan-rodzeństwo (wariant) z NOWYM
 * (losowym) seedem. Fire-and-forget jak runPainterStudio, ten sam guard studioRunning.
 */
export function rerollFaceState(args: {
  scope: Scope;
  characterRel: string;
  state: string;
  settings?: PainterSettings;
}): { started: boolean; reason?: string } {
  const loc = resolveFacesScope(args.scope, args.characterRel);
  // Klucz znamespace'owany userem — liczony RAZ (start i finally muszą użyć tego samego).
  const key = studioKey(loc.registryPath);
  if (studioRunning.has(key)) return { started: false, reason: REROLL_BUSY };

  const reg = readFacesRegistry(loc.scope, loc.charRel);
  const st = reg ? findState(reg, args.state) : undefined;
  if (!reg || !st) return { started: false, reason: "nie znaleziono stanu do rerollu" };
  // Baza wgrana ręcznie (bez promptu generacji) — nie da się odtworzyć.
  if (st.prompt === "(skadrowane przez użytkownika)") {
    return { started: false, reason: "bazy wgranej ręcznie nie da się rerollować" };
  }

  const kind = kindOfStatePath(st.path);
  const spec = PAINTER_KINDS[kind];
  const isRootTarget = isRootOfKind(st.path, kind);
  const subjectType = rerollSubjectType(st, reg);

  const settings = args.settings || {};
  const nsfw = settings.painterNsfw === true;
  // NSFW-gate rodzaju: explicit tylko przy włączonym NSFW i NIGDY dla dziecka.
  if (spec.requiresNsfw) {
    if (subjectType === "child") return { started: false, reason: "akt (explicit) dla dziecka jest zablokowany" };
    if (!nsfw) return { started: false, reason: "ten rodzaj wymaga włączonego NSFW" };
  }

  // Wczytaj obrazki-źródła (brak źródła → czytelny reason, bez startu).
  const refs: Buffer[] = [];
  for (const src of st.sources) {
    const s2 = findState(reg, src);
    if (!s2) return { started: false, reason: `źródło „${src}" nie istnieje w rejestrze` };
    try {
      refs.push(readFaceImage(s2.image));
    } catch {
      return { started: false, reason: `nie udało się wczytać obrazka źródła „${src}"` };
    }
  }
  const hasRefs = refs.length > 0;

  // Plan generacji z BIEŻĄCYCH ustawień (prompt/negatyw/wymiary/CFG per kind+subjectType).
  // Seed ZAWSZE losowy — reroll z tym samym seedem dałby identyczny obraz (bez sensu).
  const imageProvider = painterImageProvider(settings);
  const genParams = { ...normalizeGenParams(settings), seed: undefined };
  const plan = composeGenerationPlan({
    kind,
    spec,
    subjectType,
    isRootTarget,
    hasRefs,
    state: st.path,
    prompt: st.prompt,
    imageProvider,
    imageModel: painterImageModel(settings),
    falModel: painterFalModel(settings),
    resolveRunware: (target) => resolveRunwareCheckpoint(settings, target),
    kindsCfg: settings.painterKinds || {},
    nsfw,
    genParams,
    style: settings.painterStyle,
    runwareLoras: imageProvider === "runware" ? painterRunwareLoras(settings) : [],
  });

  // Provider/model/loras: ze STAREJ atrybucji stanu gdy jest (odtworzenie „czym generowano"),
  // inaczej z planu (rozwiązanie jak generate_face z bieżących ustawień).
  let genProvider = plan.provider;
  let genModel = plan.model;
  let genLoras = plan.loras;
  if (st.provider && st.model) {
    const parsed = parseModelAttribution(st.model);
    genProvider = imageProviderOf(st.provider);
    genModel = parsed.base;
    genLoras = parsed.loras;
  }
  // fal edytuje wyłącznie z referencji — bez nich zejdź komunikatem (imageGen i tak by rzucił).
  if (genProvider === "fal" && !hasRefs) {
    return { started: false, reason: "fal.ai wymaga referencji — reroll bez źródeł niemożliwy" };
  }

  // Klucz API providera obrazów (jak w studio) — brak → reason.
  const cfg = loadConfig();
  const genKey =
    genProvider === "runware"
      ? getRunwareKey(cfg)
      : genProvider === "fal"
        ? getFalKey(cfg)
        : getApiKey("openrouter", cfg);
  if (!genKey) return { started: false, reason: `brak klucza providera obrazów (${genProvider})` };

  const variant = nextVariantPath(reg, st.path);
  const logModel = modelWithLoras(genModel, genLoras);
  const effNsfw = plan.effNsfw;
  const characterName = reg.name;

  const startedAt = Date.now();
  studioRunning.add(key);
  void (async () => {
    // Wiersz telemetrii przebiegu (agentModel „(reroll)", chatId/messageId null — atrybucja userId).
    const run = db
      .insert(rpPainterRuns)
      .values({ chatId: null, messageId: null, startedAt, agentModel: "(reroll)", imageModel: logModel, status: "running" })
      .returning({ id: rpPainterRuns.id })
      .get();
    studioRunByRegistry.set(key, run.id);
    try {
      const imgStart = Date.now();
      const img = await generateFaceImage({
        provider: genProvider,
        apiKey: genKey,
        model: genModel,
        prompt: plan.finalPrompt,
        references: refs,
        nsfw: genProvider === "openrouter" ? false : effNsfw,
        loras: genLoras,
        cfgScale: plan.cfgScale,
        negativeAdd: plan.negativeAdd,
        strength: plan.strength,
        steps: genParams.steps,
        // Seed NIEUSTAWIONY — Runware losuje (reroll ma dać INNY obraz).
        seed: undefined,
        width: plan.width,
        height: plan.height,
        aspectRatio: plan.aspectRatio,
      });
      const imageMs = Date.now() - imgStart;
      // Loguj REALNY provider + model (z LoRA) — chatId=null (studio/reroll), atrybucja przez userId.
      logImageUsage({ chatId: null, model: logModel, cost: img.cost, provider: genProvider });
      const added = addFaceState({
        scope: loc.scope,
        charRel: loc.charRel,
        statePath: variant,
        imageBuffer: img.buffer,
        prompt: st.prompt,
        sources: st.sources,
        characterName,
        provider: genProvider,
        model: logModel,
        subjectType,
      });
      const detail: RpPainterRunDetail[] = [
        { characterPath: loc.charRel, state: added.statePath, action: "generate", imageMs, swapMs: Date.now() - startedAt },
      ];
      db.update(rpPainterRuns)
        .set({ finishedAt: Date.now(), status: "done", detail, imageCost: Number(img.cost) || 0 })
        .where(eq(rpPainterRuns.id, run.id))
        .run();
    } catch (e: any) {
      db.update(rpPainterRuns)
        .set({ finishedAt: Date.now(), status: "error", error: String(e?.message ?? e) })
        .where(eq(rpPainterRuns.id, run.id))
        .run();
      console.error("[roleplay] painter reroll error", e);
    } finally {
      studioRunning.delete(key);
    }
  })();
  return { started: true };
}

// =================== TRYB BEZPOŚREDNI (bez agenta-decydenta) ===================

/**
 * Generacja stanu WPROST z parametrów usera — bez agenta-decydenta (zero kosztu LLM
 * i zero jego odmów: hy3 potrafi odmówić instrukcji NSFW zanim dotknie narzędzia,
 * runy #259–261). User podaje stan/rodzaj/podmiot/prompt/źródła sam; backend składa
 * plan przez composeGenerationPlan (te same scaffoldy stylu/negatywy/CFG co agent)
 * i woła generateFaceImage. Bramki STRUKTURALNE i BEZPIECZEŃSTWA (rodzaj↔korzeń,
 * głębokość, istniejący stan, NSFW-gate, twardy SFW dziecka) zostają; miękkie guardy
 * dyscyplinujące agenta (limity długości promptu, zakaz sekwencji/imion) NIE obowiązują
 * — w tym trybie prompt jest świadomą decyzją usera. Fire-and-forget, guard studioRunning.
 */
export function directGenerateFaceState(args: {
  scope: Scope;
  characterRel: string;
  /** Docelowa ścieżka stanu (korzeń rodzaju albo potomek istniejącego drzewa). */
  state: string;
  kind: PainterKind;
  subjectType: SubjectType;
  /** Rdzeń treści promptu (EN; dla Runware tagi danbooru) — scaffold dokłada plan. */
  prompt: string;
  /** Stany-źródła (referencje img2img); puste = generacja od zera (tylko korzeń). */
  sources?: string[];
  settings?: PainterSettings;
  /** Nazwa postaci do nagłówka rejestru (gdy powstaje od zera). */
  characterName?: string;
}): { started: boolean; reason?: string } {
  const loc = resolveFacesScope(args.scope, args.characterRel);
  // Klucz znamespace'owany userem — liczony RAZ (start i finally muszą użyć tego samego).
  const key = studioKey(loc.registryPath);
  if (studioRunning.has(key)) return { started: false, reason: REROLL_BUSY };

  const state = String(args.state).replace(/^\/+|\/+$/g, "");
  const prompt = args.prompt.trim();
  if (!state || !prompt) return { started: false, reason: "wymagane: stan i prompt" };
  const kind = args.kind;
  const spec = PAINTER_KINDS[kind];
  // Korzeń ścieżki stanu MUSI należeć do rodzaju (base*→face, body*→body…) — jak w generate_face.
  if (kindOfStatePath(state) !== kind) {
    return {
      started: false,
      reason: `stan „${state}" nie należy do rodzaju ${kind} (korzeń: ${spec.rootPrefix})`,
    };
  }
  const isRootTarget = isRootOfKind(state, kind);
  if (state.split("/").length > 3) {
    return { started: false, reason: "drzewo stanów ma maks. 3 poziomy" };
  }

  const reg = readFacesRegistry(loc.scope, loc.charRel);
  // Zajęta nazwa → wolny wariant-rodzeństwo (_v2/_v3…), jak w rerollu. Kolejne „Maluj"
  // w to samo pole ma dawać NOWY nod, nie błąd (user klikał 4× w „explicit" — joby #3–6).
  const targetState = reg && findState(reg, state) ? nextVariantPath(reg, state) : state;

  const sources = (args.sources ?? [])
    .map((s) => String(s).replace(/^\/+|\/+$/g, ""))
    .filter(Boolean)
    .slice(0, 3);
  // Puste źródła = generacja OD ZERA — wyłącznie dla korzenia rodzaju (jak w generate_face).
  if (!sources.length && !isRootTarget) {
    return { started: false, reason: `stan potomny „${state}" wymaga źródeł (referencji)` };
  }
  if (sources.length && !reg) {
    return { started: false, reason: "brak rejestru twarzy — najpierw wygeneruj korzeń" };
  }
  const refs: Buffer[] = [];
  for (const src of sources) {
    const st = findState(reg!, src);
    if (!st) return { started: false, reason: `źródło „${src}" nie istnieje w rejestrze` };
    if (st.level > 2) {
      return { started: false, reason: `źródło „${src}" jest za głębokie (poziom ${st.level})` };
    }
    try {
      refs.push(readFaceImage(st.image));
    } catch {
      return { started: false, reason: `nie udało się wczytać obrazka źródła „${src}"` };
    }
  }
  const hasRefs = refs.length > 0;

  const settings = args.settings || {};
  const subjectType = args.subjectType;
  const nsfw = settings.painterNsfw === true;
  // NSFW-gate rodzaju: explicit tylko przy włączonym NSFW i NIGDY dla dziecka (twardy SFW).
  if (spec.requiresNsfw) {
    if (subjectType === "child") return { started: false, reason: "akt (explicit) dla dziecka jest zablokowany" };
    if (!nsfw) return { started: false, reason: "ten rodzaj wymaga włączonego NSFW" };
  }

  // Plan generacji jak w generate_face — ale seed usera HONOROWANY (w rerollu losowy).
  const imageProvider = painterImageProvider(settings);
  const genParams = normalizeGenParams(settings);
  const plan = composeGenerationPlan({
    kind,
    spec,
    subjectType,
    isRootTarget,
    hasRefs,
    state: targetState,
    prompt,
    imageProvider,
    imageModel: painterImageModel(settings),
    falModel: painterFalModel(settings),
    resolveRunware: (target) => resolveRunwareCheckpoint(settings, target),
    kindsCfg: settings.painterKinds || {},
    nsfw,
    genParams,
    style: settings.painterStyle,
    runwareLoras: imageProvider === "runware" ? painterRunwareLoras(settings) : [],
  });

  // Klucz API providera obrazów (fal bez referencji plan degraduje na openrouter sam).
  const cfg = loadConfig();
  const genKey =
    plan.provider === "runware"
      ? getRunwareKey(cfg)
      : plan.provider === "fal"
        ? getFalKey(cfg)
        : getApiKey("openrouter", cfg);
  if (!genKey) return { started: false, reason: `brak klucza providera obrazów (${plan.provider})` };

  const logModel = modelWithLoras(plan.model, plan.loras);
  const effNsfw = plan.effNsfw;
  const characterName =
    args.characterName ||
    reg?.name ||
    loc.charRel.replace(/^characters\//, "").replace(/\.faces\.md$/, "");

  console.log(
    `[roleplay] malarz direct ${characterName}: kind=${kind} subjectType=${subjectType} nsfw=${nsfw}→effNsfw=${effNsfw} state=${targetState}${targetState !== state ? ` (wariant zajętego „${state}")` : ""} sources=[${sources.join(", ")}] provider=${plan.provider} model=${logModel}`,
  );

  const startedAt = Date.now();
  studioRunning.add(key);
  void (async () => {
    // Wiersz telemetrii przebiegu (agentModel „(direct)", chatId/messageId null — atrybucja userId).
    const run = db
      .insert(rpPainterRuns)
      .values({ chatId: null, messageId: null, startedAt, agentModel: "(direct)", imageModel: logModel, status: "running" })
      .returning({ id: rpPainterRuns.id })
      .get();
    studioRunByRegistry.set(key, run.id);
    try {
      const imgStart = Date.now();
      const img = await generateFaceImage({
        provider: plan.provider,
        apiKey: genKey,
        model: plan.model,
        prompt: plan.finalPrompt,
        references: refs,
        nsfw: plan.provider === "openrouter" ? false : effNsfw,
        loras: plan.loras,
        cfgScale: plan.cfgScale,
        negativeAdd: plan.negativeAdd,
        strength: plan.strength,
        steps: genParams.steps,
        // Seed z panelu (jeśli ustawiony) — tryb bezpośredni ma być w pełni sterowalny.
        seed: genParams.seed,
        width: plan.width,
        height: plan.height,
        aspectRatio: plan.aspectRatio,
      });
      const imageMs = Date.now() - imgStart;
      // Loguj REALNY provider + model (z LoRA) — chatId=null (studio/direct), atrybucja przez userId.
      logImageUsage({ chatId: null, model: logModel, cost: img.cost, provider: plan.provider });
      const added = addFaceState({
        scope: loc.scope,
        charRel: loc.charRel,
        statePath: targetState,
        imageBuffer: img.buffer,
        prompt,
        sources,
        characterName,
        provider: plan.provider,
        model: logModel,
        subjectType,
      });
      const detail: RpPainterRunDetail[] = [
        { characterPath: loc.charRel, state: added.statePath, action: "generate", imageMs, swapMs: Date.now() - startedAt },
      ];
      db.update(rpPainterRuns)
        .set({ finishedAt: Date.now(), status: "done", detail, imageCost: Number(img.cost) || 0 })
        .where(eq(rpPainterRuns.id, run.id))
        .run();
    } catch (e: any) {
      db.update(rpPainterRuns)
        .set({ finishedAt: Date.now(), status: "error", error: String(e?.message ?? e) })
        .where(eq(rpPainterRuns.id, run.id))
        .run();
      console.error("[roleplay] painter direct error", e);
    } finally {
      studioRunning.delete(key);
    }
  })();
  return { started: true };
}
