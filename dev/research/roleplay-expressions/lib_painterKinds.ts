import { PAINTER_DEFAULTS, imageProviderOf, type ImageProvider } from "./config.js";

/**
 * RODZAJE generacji malarza — każdy rodzaj to osobny typ obrazu-referencji postaci
 * z własnym korzeniem w drzewie stanów, własnym domyślnym providerem/modelem,
 * wymiarami, scaffoldem promptu i siłą img2img:
 *  - face          — portret twarzy 1:1 (dotychczasowe zachowanie, korzeń "base"),
 *  - face_sheet    — reference sheet SAMEJ twarzy (siatka min na jednej planszy),
 *  - char_ref      — pełny character reference sheet (turnaround przód/profil/tył),
 *  - body          — pełna sylwetka (cała postać od stóp do głów, neutralnie),
 *  - body_candid   — candid sylwetka (naturalna, nieupozowana, nie patrzy w obiektyw),
 *  - body_explicit — explicit sylwetka (akt; wymaga painterNsfw, dziecko = odmowa twarda).
 *
 * Rodzaj NIE jest zapisywany w rejestrze — wynika z KORZENIA ścieżki stanu
 * (base* → face, sheet* → face_sheet, …), więc stare rejestry działają bez migracji.
 *
 * Domyślne providery wg sprawdzonego pipeline'u (memory malarz-pipeline-manual):
 * sheety trzymające tożsamość z referencji robi Nano (OpenRouter, kompozycja
 * z input_references); sylwetki na Runware (txt2img od zera / img2img z referencji;
 * explicit tylko Runware — brak bramki NSFW, strength 0.72 „rozbiera" trzymając layout).
 *
 * WNIOSKI Z RESEARCHU (sylwetki body / candid / explicit na checkpointach Illustrious/WAI):
 *  - Illustrious/WAI to modele TAGOWE (danbooru), nie prozaiczne — proza rozmywa się w CLIP
 *    i jest ucinana na 77 tokenach, więc zdaniowe scaffoldy sylwetek nie działały. Stąd
 *    style/framing sylwetek to teraz KRÓTKIE TAGI, nie zdania (patrz painter.ts składanie).
 *  - Nagością w WAI steruje się 4 tagami ratingu (general/sensitive/nsfw/explicit) + tagami
 *    nagości w POZYTYWIE — dlatego każdy rodzaj niesie pole `rating` prependowane na początek
 *    promptu, a explicit dokłada tagi nagości w style i tagi anty-cenzury w negatywie.
 *  - FLOW: sylwetka `body` powstaje txt2img OD ZERA z tagami tożsamości (NIE img2img z kwadratowej
 *    twarzy 1024² — Runware „recompose" rozciąga seed w pion 832×1216 i gubi tożsamość);
 *    `body_explicit` powstaje img2img str 0.72 z UBRANEJ sylwetki [body] (ten sam aspekt 2:3).
 *  - Tożsamość niosą POWTÓRZONE tagi (włosy/oczy/budowa), nie proza „same character, same face".
 *  - WAI v17 NSFW: sampler Euler a (nie DPM++ 2M Karras), CFG ≤6 (cfgMax) — >6 przepala skórę.
 *  - Ucięte stopy: negatywy croppingu (cropped legs / feet out of frame / …).
 */
export type PainterKind =
  | "face"
  | "face_sheet"
  | "char_ref"
  | "body"
  | "body_candid"
  | "body_explicit";

/** Per-rodzaj nadpisania usera (ustawienia czatu / panelu Malarza). */
export interface PainterKindSettings {
  /** Provider obrazkowy tego rodzaju (puste = domyślny rodzaju). */
  provider?: ImageProvider;
  /** Model providera (AIR Runware / slug OpenRouter) — interpretowany per provider. */
  model?: string;
  /** Nadpisanie scaffoldu stylu/kadru (EN). */
  style?: string;
}

export type PainterKindsConfig = Partial<Record<PainterKind, PainterKindSettings>>;

export interface PainterKindSpec {
  kind: PainterKind;
  /** Etykieta UI (kontrakt z frontendem — lustro w types.ts). */
  label: string;
  /** Prefiks korzenia drzewa stanów: korzeń = `<prefix>` albo `<prefix>_<sufiks>`. */
  rootPrefix: string;
  /** Domyślny provider obrazkowy rodzaju. */
  provider: ImageProvider;
  /** Domyślny model przy domyślnym providerze (puste = ogólne fallbacki malarza,
   *  np. face dobiera checkpoint per subjectType przez resolveRunwareCheckpoint). */
  model?: string;
  /** Wymiary Runware (wielokrotność 64, ≤2048). */
  width: number;
  height: number;
  /** Aspekt dla OpenRouter Images API (fal mapuje z niego image_size). */
  aspectRatio: "1:1" | "2:3" | "3:2";
  /** Scaffold stylu/kadru (EN) doklejany do promptu — user może nadpisać per rodzaj.
   *  Pusty dla face (styl niesie profil podmiotu — SUBJECT_PROFILES).
   *  Dla body*: TAGI danbooru (tło / nagość), NIE proza (Illustrious/WAI to modele tagowe). */
  style: string;
  /** Tag(i) ratingu WAI/Illustrious prependowane NA POCZĄTEK promptu sylwetek (general |
   *  „explicit, nsfw"). Pusty dla face i sheetów (Nano — proza, nie potrzebuje ratingu). */
  rating: string;
  /** Tagi kadru doklejane ZAWSZE (nawet przy nadpisanym stylu). */
  framing: string;
  /** Dodatkowy negatyw kategoryczny rodzaju (Runware). */
  negativeAdd: string;
  /** Czy doklejać strukturalny negatyw JEDNEJ postaci (HUMAN_DEDUP_NEG) —
   *  sheety go NIE chcą (celowo mają wiele ujęć tej samej postaci). */
  dedupNegative: boolean;
  /** Siła img2img (Runware) przy generacji z referencji (face ma własną logikę 0.5/0.55). */
  strength?: number;
  /** Górny cap CFG rodzaju (Runware) — WAI przepala skórę przy CFG>6 na NSFW (body_explicit).
   *  Puste = bez capa (CFG z profilu podmiotu / nadpisania usera). */
  cfgMax?: number;
  /** Limity długości promptu: [od zera, z referencjami]. */
  promptMax: [number, number];
  /** Rodzaj dostępny tylko przy painterNsfw=true (i NIGDY dla dziecka). */
  requiresNsfw?: boolean;
}

/** Wspólny scaffold sheetów: jedna plansza, ta sama postać, białe tło, bez tekstu. */
const SHEET_COMMON =
  "identical face, hairstyle and outfit in every view, consistent style and scale across the sheet, plain solid white background, no text, no labels, no watermark, edge-to-edge composition";

export const PAINTER_KINDS: Record<PainterKind, PainterKindSpec> = {
  face: {
    kind: "face",
    label: "Twarz (portret)",
    rootPrefix: "base",
    provider: imageProviderOf(PAINTER_DEFAULTS.imageProvider),
    width: 1024,
    height: 1024,
    aspectRatio: "1:1",
    style: "", // styl niesie profil podmiotu (SUBJECT_PROFILES) — jak dotychczas
    rating: "", // face: proza (Nano/Runware portret) — bez tagu ratingu WAI
    framing: "",
    negativeAdd: "",
    dedupNegative: true,
    promptMax: [700, 200],
  },
  face_sheet: {
    kind: "face_sheet",
    label: "Sheet twarzy (miny)",
    rootPrefix: "sheet",
    provider: "openrouter",
    model: PAINTER_DEFAULTS.imageModel,
    width: 1280,
    height: 832,
    aspectRatio: "3:2",
    style:
      "Face expression reference sheet: a clean grid of six head-and-shoulders portraits of the SAME character on one canvas, each panel showing a different expression (neutral, happy, angry, sad, surprised, smug — unless the prompt says otherwise), " +
      SHEET_COMMON,
    rating: "", // sheet u Nano (openrouter) — proza, bez tagu ratingu WAI
    framing: "expression sheet, multiple views of the same face",
    negativeAdd: "scenery, detailed background, text, watermark",
    dedupNegative: false,
    strength: 0.75,
    promptMax: [700, 400],
  },
  char_ref: {
    kind: "char_ref",
    label: "Character reference (turnaround)",
    rootPrefix: "charref",
    provider: "openrouter",
    model: PAINTER_DEFAULTS.imageModel,
    width: 1280,
    height: 832,
    aspectRatio: "3:2",
    style:
      "Full character reference sheet (model turnaround) on a single canvas: full-body FRONT view, SIDE profile view and BACK view of the SAME character standing in a neutral relaxed A-pose, full figure head to toe with feet visible in each view, plus one larger head close-up detail panel, " +
      SHEET_COMMON,
    rating: "", // char_ref u Nano (openrouter) — proza, bez tagu ratingu WAI
    framing: "character reference sheet, turnaround, multiple consistent views",
    negativeAdd: "scenery, detailed background, text, watermark",
    dedupNegative: false,
    strength: 0.8,
    promptMax: [700, 400],
  },
  body: {
    kind: "body",
    label: "Sylwetka (cała postać)",
    rootPrefix: "body",
    provider: "runware",
    width: 832,
    height: 1216,
    aspectRatio: "2:3",
    // TAGI danbooru (nie proza) — Illustrious/WAI to modele tagowe. Tło białe jako tagi.
    style: "simple background, white background",
    rating: "general", // sylwetka ubrana → rating general
    framing: "full body, standing, full-length shot, feet",
    // Negatywy croppingu (fix uciętych stóp/nóg) + anty-portret/kadr + anatomia.
    negativeAdd:
      "cropped legs, cropped, cut off, out of frame, feet out of frame, lower body out of frame, portrait, close-up, upper body, cowboy shot, bad anatomy, bad proportions, long body, bad feet, missing limb, extra legs, extra arms",
    dedupNegative: true,
    strength: 0.8, // img2img świadomej sylwetka→sylwetka (ten sam aspekt 2:3)
    promptMax: [700, 400],
  },
  body_candid: {
    kind: "body_candid",
    label: "Sylwetka candid",
    rootPrefix: "candid",
    provider: "runware",
    width: 832,
    height: 1216,
    aspectRatio: "2:3",
    style: "simple background", // TAGI, nie proza
    rating: "general",
    framing: "full body, standing, feet, looking away, looking to the side",
    // jak body + anty-upozowanie (candid nie patrzy w obiektyw, nie pozuje).
    negativeAdd:
      "cropped legs, cropped, cut off, out of frame, feet out of frame, lower body out of frame, portrait, close-up, upper body, cowboy shot, bad anatomy, bad proportions, long body, bad feet, missing limb, extra legs, extra arms, looking at viewer, posing, symmetrical pose",
    dedupNegative: true,
    strength: 0.8,
    promptMax: [700, 400],
  },
  body_explicit: {
    kind: "body_explicit",
    label: "Sylwetka explicit",
    rootPrefix: "explicit",
    provider: "runware",
    model: "roleplay:2@17", // WAI NSFW Illustrious v17 — renderuje akt czysto (memory)
    width: 832,
    height: 1216,
    aspectRatio: "2:3",
    // TAGI nagości NEUTRALNE PŁCIOWO (WAI steruje nagością tagami w pozytywie, nie prozą).
    style: "completely nude, nude, uncensored, barefoot",
    rating: "explicit, nsfw", // rating-tagi WAI dla aktu (prepend na początek promptu)
    framing: "full body, standing, feet",
    // anty-cenzura (WAI leakuje cenzurę) + anty-ubranie + cropping + anatomia.
    negativeAdd:
      "censored, mosaic censoring, bar censor, convenient censoring, steam censor, light censor, clothes, clothing, underwear, bikini, panties, cropped legs, cropped, cut off, out of frame, feet out of frame, bad anatomy, extra nipples, deformed, bad hands, bad feet, missing limb, multiple people, duplicate",
    dedupNegative: true,
    strength: 0.72, // img2img „rozbiera" z ubranej sylwetki trzymając pozę
    cfgMax: 6, // WAI przepala skórę przy CFG>6 na NSFW
    promptMax: [700, 400],
    // Bramka NSFW rodzaju — bez tego pola spec.requiresNsfw nigdzie nie odpalało
    // (generate_face/reroll/direct sprawdzają je, ale flaga nie była ustawiona).
    requiresNsfw: true,
  },
};

/** Kolejność rodzajów w UI/promptach. */
export const PAINTER_KIND_ORDER: PainterKind[] = [
  "face",
  "face_sheet",
  "char_ref",
  "body",
  "body_candid",
  "body_explicit",
];

/** Waliduj/normalizuj rodzaj (nieznany → null). */
export function painterKindOf(v: unknown): PainterKind | null {
  return typeof v === "string" && v in PAINTER_KINDS ? (v as PainterKind) : null;
}

/** Czy segment jest korzeniem danego rodzaju (`<prefix>` albo `<prefix>_<sufiks>`). */
function segmentIsRootOf(segment: string, spec: PainterKindSpec): boolean {
  return segment === spec.rootPrefix || segment.startsWith(`${spec.rootPrefix}_`);
}

/**
 * Rodzaj stanu wynikający z KORZENIA jego ścieżki. Nieznany korzeń → "face"
 * (legacy: wszystkie stare rejestry mają wyłącznie base*).
 */
export function kindOfStatePath(statePath: string): PainterKind {
  const root = String(statePath).split("/")[0] || "";
  for (const kind of PAINTER_KIND_ORDER) {
    if (segmentIsRootOf(root, PAINTER_KINDS[kind])) return kind;
  }
  return "face";
}

/** Czy ścieżka stanu to KORZEŃ danego rodzaju (bez segmentów potomnych). */
export function isRootOfKind(statePath: string, kind: PainterKind): boolean {
  const segs = String(statePath).split("/").filter(Boolean);
  return segs.length === 1 && segmentIsRootOf(segs[0], PAINTER_KINDS[kind]);
}
