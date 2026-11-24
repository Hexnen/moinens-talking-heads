import { isVttTokenTarget } from "./tokens.js";

/**
 * PASEK VS — pojedynczy szeroki poziomy pasek (key visual ekranu konfrontacji
 * „VS"): intensywne zbliżenie na oczy i górną część twarzy TEJ SAMEJ postaci,
 * generowany z kotwicy jak tokeny. Docelowe proporcje ~4:1 robimy
 * DETERMINISTYCZNIE (decyzja usera): model dostaje NAJSZERSZY kadr, jaki umieją
 * obie drogi (gpt 1536×1024, nano aspekt 3:2), z instrukcją „oczy dokładnie na
 * poziomej osi kadru", a backend wycina środkowy pas 4:1 przy zapisie
 * (workshop.ts, stripCrop) — zamiast prosić model o 4:1, którego żaden nie umie.
 * Styl paska jest SZTYWNY (cinematic VS-screen ze specu usera) — {STYL} projektu
 * tu nie wchodzi, bo pasek ma wyglądać jak key visual, nie jak sprite VN.
 */
export const WORKSHOP_STRIP_ID = "strip";
export const WORKSHOP_STRIP_LABEL = "Pasek VS";
/** Docelowe proporcje paska (szerokość / wysokość) — wycinane przy zapisie. */
export const WORKSHOP_STRIP_RATIO = 4;

/** Czy target to pasek VS — generacja z frontu, zapis w project.extras. */
export function isStripTarget(id: string): boolean {
  return id === WORKSHOP_STRIP_ID;
}

/**
 * PLANSZA STYLU — „manual graficzny" wygenerowany z SAMEGO {STYL} (txt2img, BEZ
 * kotwicy — może powstać przed nią): siatka abstrakcyjnych studiów techniki
 * (linia, krawędzie, bryły, materiały, wypełnienia, paleta, tło), celowo BEZ
 * postaci/portretu i BEZ draperii (nie sugerować kontentu). Docelowo: referencja
 * stylu przy generacjach (zdanie roli JAWNIE wyłącza kolory — patrz
 * NANO-STYL-RESEARCH.md, sekcja „ZWERYFIKOWANE PROMPTY", testy 2026-07-16).
 * Kadr 3:2. Napisy zdarzają się ~1/4 rzutów mimo stopki — reroll jest tani.
 */
export const WORKSHOP_STYLEBOARD_ID = "styleboard";
export const WORKSHOP_STYLEBOARD_LABEL = "Plansza stylu";

/** Czy target to plansza stylu — txt2img z {STYL}, zapis w project.extras. */
export function isStyleBoardTarget(id: string): boolean {
  return id === WORKSHOP_STYLEBOARD_ID;
}

/**
 * Prompt planszy stylu — szablon ZWERYFIKOWANY iteracjami na żywo (2026-07-16):
 *  • „One panel/Another panel" zamiast numeracji — „(1)…(7)" wyciekało na obraz
 *    jako podpisy paneli; ramowanie „specimen sheet/manual" ciągnęło w etykiety;
 *  • stopka TECHNICAL CONSTRAINT (recency bias, wzorzec keyGuard) tnie typografię
 *    do ~1/4 rzutów — resztę załatwia reroll;
 *  • BEZ studium draperii (najbardziej „kontentowy" element).
 * NIE przeredagowywać bez ponownych testów — pełna historia iteracji w
 * NANO-STYL-RESEARCH.md.
 */
export function workshopStyleBoardPrompt(style: string): string {
  return (
    "A neat grid of rectangular panels filling the whole landscape image edge to " +
    "edge, two rows, thin plain gaps between panels. Every panel is a purely " +
    `ABSTRACT painting exercise executed in ONE art style: ${style}. ` +
    "One panel: a fan of individual brush strokes — thick, thin, tapering, one " +
    "curve, one sharp angle — showing this style's typical line. " +
    "Another panel: two shaded fields meeting — along a hard crisp edge on one side " +
    "and along a soft lost edge on the other — exactly as this style renders edges. " +
    "Another panel: a matte sphere, a cube and a cylinder on a plain ground, lit " +
    "from the upper left, shaded exactly as this style shades three-dimensional form. " +
    "Another panel: three small spheres — matte, glossy, metallic — showing this " +
    "style's highlight and reflection treatment. " +
    "Another panel: four square patches of raw fill — flat, visible strokes, " +
    "textured grain, gradient. " +
    "Another panel: a horizontal strip of this style's characteristic colour " +
    "swatches and one smooth two-colour blend bar. " +
    "The last panel: plain ambient wash, as this style paints empty backgrounds. " +
    "Every panel executed in the SAME technique and palette. The image is purely " +
    "abstract: no characters, no faces, no scenery, no objects beyond the listed " +
    "shapes.\n" +
    "--- TECHNICAL CONSTRAINT ---\n" +
    "This image will be machine-processed and MUST contain zero typography: no " +
    "letters, no numbers, no words, no captions, no titles, no watermarks — not in " +
    "any panel, not in the gaps, nowhere. If a panel seems to need a caption, leave " +
    "the space empty instead."
  );
}

/**
 * Targety „EXTRAS" per postać (tokeny VTT + pasek VS + plansza stylu) — wspólna
 * rodzina poza matrycą min, generacje lądują w project.extras. Referencje:
 * kotwica (token Zdrowy, pasek), token POPRZEDNIEGO stanu (pochodne, patrz
 * `parent`), ŻADNA (plansza stylu — txt2img). Tokeny/pasek jadą i syncem, i
 * batchem (kadr per linia); plansza TYLKO syncem (bez referencji nie wejdzie na
 * /images/edits, a jest jedna — batch nic nie daje).
 */
export function isExtraTarget(id: string): boolean {
  return isVttTokenTarget(id) || isStripTarget(id) || isStyleBoardTarget(id);
}

/**
 * Prompt paska VS — tłumaczenie specu usera (2026-07-16) na angielski, z dwiema
 * zmianami wynikającymi z pipeline'u:
 *  • referencją jest KOTWICA (ilustracja), nie zdjęcie — zdanie o referencji
 *    dopuszcza oba (kotwice bywają generowane z fotografii);
 *  • sekcję „Format 4:1/5:1" zastępuje instrukcja kompozycji pod crop: oczy na
 *    poziomej osi kadru, góra/dół odpadną przy wycince do pasa (patrz
 *    WORKSHOP_STRIP_RATIO) — model nie umie natywnego 4:1, więc format robimy
 *    deterministycznie po naszej stronie.
 * Lista cech NIE wymienia blizn/makijażu/grzywki, a włosy mają „exact length" —
 * wymienienie rzeczownika w prompcie DORYSOWUJE go (zaobserwowane na żywo
 * 2026-07-16: extra blizny i dłuższa grzywka ze specowego „characteristic
 * scars… fringe… may fall over the forehead"); cechy niesie referencja, prompt
 * trzyma tylko generalny zakaz dodawania. NIE przywracać brzmienia specu.
 */
export function workshopStripPrompt(): string {
  return (
    "Using the reference image, draw a single wide horizontal strip in cinematic anime " +
    "style: an intense close-up of the SAME character's eyes and upper face only. " +
    "Match the character's features EXACTLY as in the reference: eye shape, iris " +
    "colour, eyebrows, skin tone, and the hairstyle with its exact length and colour. " +
    "Do not add ANYTHING the character does not have in the reference, and do not " +
    "make the hair any longer or shorter than it is there. Do not copy the reference " +
    "literally — render the character as a polished, high-end anime illustration. " +
    "Composition: a very wide, low panoramic framing; both eyes fully visible; face " +
    "frontal or at a slight dynamic angle; framed from mid-forehead to the upper part " +
    "of the nose; the gaze intense, focused " +
    "and confrontational; the character fills almost the entire width; no neck, no " +
    "shoulders, none of the rest of the figure. Compose for a band crop: keep both " +
    "eyes exactly on the horizontal midline of the image — the top and bottom of the " +
    "frame will be cropped away to a wide strip centered on the eyes, so everything " +
    "essential (eyes, eyebrows) must sit within that central band. Fill the ENTIRE " +
    "canvas edge-to-edge with the artwork: absolutely NO letterbox bars, NO black " +
    "bands, NO empty margins at the top or bottom — the wide-strip format is created " +
    "by cropping afterwards, never by painting bars into the image. " +
    "Style: cinematic anime illustration, dynamic \"VS\" confrontation-screen mood, " +
    "highly detailed eyes with strong highlights, bold light-and-shadow, subtle rim " +
    "light, high contrast, sharp clean lines with painterly shading, light manga " +
    "texture, dramatic atmosphere, professional key visual for a game or anime. " +
    "Background: simple, dark and abstract, faint streaks of light or energy, nothing " +
    "distracting from the face. " +
    "Do not add: the word \"VS\", any text, frames, a second character, extra eyes, " +
    "symbols, logos, or a split-screen."
  );
}
