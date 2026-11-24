import { imageProviderOf, type ImageProvider, type SubjectType } from "../config.js";
import type {
  PainterKind,
  PainterKindSpec,
  PainterKindsConfig,
} from "../painterKinds.js";
import type { PainterGenParams } from "./types.js";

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
export interface GenerationPlanArgs {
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
export interface GenerationPlan {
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
export function composeGenerationPlan(a: GenerationPlanArgs): GenerationPlan {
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
