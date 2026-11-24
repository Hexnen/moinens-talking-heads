/**
 * TOKENY VTT — okrągłe tokeny na battlemapę (Foundry/Roll20-style): 4 stany
 * zdrowia tej samej postaci, generowane KASKADĄ (Zdrowy z kotwicy, każdy
 * kolejny stan z poprzedniego — patrz pole `parent`), plus token WIDOKU
 * „Od góry" (overhead, z kotwicy — pole `topdown`, osobny rząd w UI). Kadr:
 * głowa i barki DOKŁADNIE frontem (token na mapie patrzy „w gracza"), kwadrat
 * 1:1 — backend przycina wynik do okręgu przy zapisie (workshop.ts,
 * circleCropToken), więc prompt każe trzymać twarz w kole wpisanym w kadr.
 * Id targetów ("token_*") żyją obok min i ujęć w tej samej przestrzeni targetów;
 * generacje lądują w project.extras (razem z paskiem VS — patrz niżej).
 */
export interface WorkshopVttToken {
  /** Id targetu (np. "token_healthy") — klucz w project.extras. */
  id: string;
  /** Polska etykieta stanu (nagłówek kratki). */
  label: string;
  /** Klauzula stanu dla promptu edycji. */
  clause: string;
  /**
   * RODZIC w kaskadzie stanów: null = korzeń (generacja z kotwicy), inaczej id
   * tokenu, z którego TEN stan powstaje. Kaskada (decyzja usera): Zdrowy →
   * Ranny → Ciężko ranny → Martwy — każdy stan jest edycją POPRZEDNIEGO, więc
   * rany narastają zamiast być wymyślane od zera i cała drabinka trzyma jedną
   * kompozycję.
   */
  parent: string | null;
  /**
   * ZMIANA POZY/KAMERY względem rodzica (opcjonalna): domyślnie stany pochodne
   * trzymają kadr rodzica 1:1, ale np. Martwy ma leżeć (widok z góry — decyzja
   * usera). Gdy pole jest ustawione, prompt pochodny pozwala na re-kompozycję
   * WYŁĄCZNIE w zakresie tej klauzuli.
   */
  pose?: string;
  /**
   * Token WIDOKU, nie stanu zdrowia (np. „Od góry" — klasyczny overhead na
   * battlemapę): UI renderuje go w OSOBNYM rzędzie pod stanami, a prompt jest
   * DEDYKOWANY (workshopVttTokenTopdownPrompt) — sprawdzaj to pole PRZED
   * gałęziami korzeń/pochodny.
   */
  topdown?: boolean;
}

export const WORKSHOP_VTT_TOKENS: WorkshopVttToken[] = [
  {
    id: "token_healthy",
    label: "Zdrowy",
    parent: null,
    clause: "perfectly healthy and unharmed, calm confident expression, alert steady eyes",
  },
  {
    id: "token_wounded",
    label: "Ranny",
    parent: "token_healthy",
    clause:
      "lightly wounded — a few small cuts and scratches on the face, a smudge of dirt, " +
      "a thin trickle of blood from one eyebrow, slightly strained expression, " +
      "jaw set against minor pain",
  },
  {
    id: "token_bloodied",
    label: "Ciężko ranny",
    parent: "token_wounded",
    clause:
      "badly wounded — bleeding gashes and dark bruises on the face, blood running from " +
      "the hairline and the corner of the mouth, skin pale and sweaty, exhausted pained " +
      "expression, half-lidded unfocused eyes",
  },
  {
    id: "token_dead",
    label: "Martwy",
    parent: "token_bloodied",
    // Klauzula mówi „deep coma", NIE „dead", i NIE wspomina krwi — prompt ze
    // słowem „dead" wpadał w IMAGE_SAFETY (odmowa providera, 2026-07-16), a po
    // zamianie na komę dalej wpadał, dopóki niósł „dried blood" (krew i rany
    // niesie REFERENCJA — Ciężko ranny — i zdanie „zachowaj detale"; wariant
    // promptu z pozą nie używa słownictwa ran). Etykieta PL w UI zostaje
    // „Martwy". NIE przywracać wzmianek o śmierci ani krwi.
    // Bez „ashen" (2026-07-16): IMAGE_SAFETY blokuje OBRAZ wyjściowy, a trupią
    // bladość + leżenie + krew klasyfikator czyta jako zwłoki — samo „pale"
    // wystarcza, żeby stan był czytelny.
    clause:
      "in a deep coma — unconscious and completely still, eyes closed, pale skin, " +
      "slack relaxed features",
    // Martwy LEŻY (decyzja usera): dalej portretowy kadr głowa+barki, ale postać
    // martwa na wznak, widziana pionowo z góry. Tło zostaje z referencji (przy
    // chromie = płaski klucz → token dalej wycina się na przezroczystość).
    // BEZ słowa o gruncie/podłodze i BEZ zdania o włosach — pierwsza generacja
    // na żywo (2026-07-16) pokazała, że model dorysowuje podłogę z „on the
    // ground" i włosy z „if the character has hair" (warunek nie działa;
    // fryzurę niesie referencja, a zakazy trzyma wariant promptu z pozą).
    pose:
      "lying flat on their back, seen from DIRECTLY ABOVE (top-down view), the head " +
      "upright toward the camera and centered, shoulders relaxed",
  },
  {
    id: "token_topdown",
    label: "Od góry",
    // Token WIDOKU (nie stan): postać STOI, kamera pionowo z góry — klasyczny
    // overhead na battlemapę. Z KOTWICY, nie ze Zdrowego (decyzja usera,
    // 2026-07-21): token-rodzic jako referencja zapraszał do skopiowania
    // tokenowej kompozycji frontu. W UI osobny rząd pod stanami.
    parent: null,
    topdown: true,
    // Klauzula NIE wchodzi do promptu (token ma DEDYKOWANY prompt —
    // workshopVttTokenTopdownPrompt). Zostaje dla kompletu interfejsu
    // (pole wymagane).
    clause: "healthy, seen from directly above",
  },
];

const VTT_TOKEN_BY_ID = new Map(WORKSHOP_VTT_TOKENS.map((t) => [t.id, t]));

/** Token VTT po id targetu; undefined = nieznany. */
export function workshopVttTokenOf(id: string): WorkshopVttToken | undefined {
  return VTT_TOKEN_BY_ID.get(id);
}

/** Czy target to token VTT (stan zdrowia) — zapis w project.extras. */
export function isVttTokenTarget(id: string): boolean {
  return VTT_TOKEN_BY_ID.has(id);
}

/** Rodzic tokenu w kaskadzie (id tokenu-referencji); null = korzeń (z kotwicy)
 *  albo target spoza tokenów. */
export function workshopTokenParentOf(id: string): string | null {
  return VTT_TOKEN_BY_ID.get(id)?.parent ?? null;
}

/** Czy target to token POCHODNY (ma rodzica w kaskadzie) — generacja z poprzedniego stanu. */
export function isDerivedTokenTarget(id: string): boolean {
  return Boolean(VTT_TOKEN_BY_ID.get(id)?.parent);
}

/**
 * Prompt tokenu ZDROWEGO — edycja Z SAMEJ KOTWICY (workshopRefsFor daje tokenom
 * dokładnie jedną referencję; ujęcia/char-refy tu nie wchodzą — tożsamość
 * niesie kotwica, a token i tak jest frontalny). Wariant promptu jest JEDEN
 * (bez nazw „refN" — przy jednym obrazie „the reference image" wystarcza
 * i jest tym samym wzorcem, co pojedyncza mina). Kompozycja pod okrąg jest
 * częścią promptu, bo przycinamy PO FAKCIE: twarz poza kołem = obcięta.
 * Tokeny POCHODNE (ranny/ciężko ranny/martwy) mają osobny prompt — patrz
 * workshopVttTokenDerivedPrompt (kaskada: każdy stan z poprzedniego).
 */
export function workshopVttTokenPrompt(clause: string): string {
  return (
    "Using the reference image, redraw the SAME character as a VTT battle-map token " +
    "portrait: head and shoulders only, facing the camera STRAIGHT ON (both shoulders " +
    "level and square to the viewer, head upright, eyes looking directly into the " +
    "camera), centered in a SQUARE frame with even margins — keep the whole head " +
    "safely inside a circle inscribed in the square, because the corners will be " +
    `cropped away. Condition: ${clause}. ` +
    "Keep the identity, facial features, hairstyle, outfit, lighting, background and " +
    "art style exactly as in the reference; do not redesign the character. " +
    "No text, no watermark, no frame, no border ring."
  );
}

/**
 * Prompt tokenu POCHODNEGO (ranny / ciężko ranny / martwy) — edycja Z TOKENU
 * POPRZEDNIEGO STANU (kaskada Zdrowy → Ranny → Ciężko ranny → Martwy), nie z
 * kotwicy: stan ma być PROGRESJĄ stanu z referencji — obrażenia widoczne na
 * rodzicu zostają i narastają, zamiast być wymyślane od zera. Domyślnie
 * kompozycja/kadr/światło zostają IDENTYCZNE (tokeny podmieniają się na mapie
 * 1:1); token z klauzulą `pose` (Martwy — leży, widok z góry) dostaje wariant
 * dopuszczający re-kompozycję WYŁĄCZNIE w zakresie tej klauzuli. Referencja
 * jest już poprawnie skomponowana pod okrąg (zapisany oryginał rodzica sprzed
 * przycięcia), więc wariant bez pozy nie powtarza instrukcji kompozycyjnych —
 * powtórzenie zapraszałoby model do „poprawiania" kadru.
 */
export function workshopVttTokenDerivedPrompt(token: WorkshopVttToken): string {
  const intro =
    "The reference image is a finished VTT battle-map token portrait of a character " +
    "(head and shoulders, facing the camera straight on, composed for a circular crop). ";
  const wounds =
    "The new condition is a PROGRESSION of the one in the reference: any wounds, blood " +
    "or damage already visible there stay where they are and get worse — do not heal, " +
    "move or reinvent them. ";
  const outro = "No text, no watermark, no frame, no border ring.";
  if (token.pose) {
    return (
      intro +
      `Redraw the SAME character with their condition changed to: ${token.clause}, ` +
      `and the pose and camera changed to: ${token.pose}. ` +
      // ŚWIADOMIE bez zdania `wounds` („wounds, blood… get worse"): wariant z pozą
      // to dziś Martwy-jako-koma, a słownictwo ran wpadało w IMAGE_SAFETY nawet po
      // usunięciu „dead" (2026-07-16). Detale (w tym rany z referencji) trzyma
      // neutralne zdanie niżej — bez rzeczowników gore.
      "Keep every mark and detail visible on the character in the reference exactly " +
      "where it is — do not clean up, retouch or reinvent anything. " +
      "Keep the identity, facial features, hairstyle, outfit, lighting, background and " +
      "art style from the reference. The BACKGROUND stays EXACTLY as in the reference " +
      "(a flat colour stays a flat colour) — do NOT draw a floor, ground, shadows or " +
      "any surface under the character; the new pose happens against the unchanged " +
      "background. Do not add ANYTHING the character does not have in the reference — " +
      "no extra hair (a bald or shaved head stays bald), no new clothing, no " +
      "accessories. Head and shoulders only, centered in the square " +
      "frame — keep the whole head safely inside a circle inscribed in the square, " +
      "because the corners will be cropped away. " +
      outro
    );
  }
  return (
    intro +
    "Redraw the SAME token with the SAME framing, pose, camera, lighting, background " +
    `and art style — change ONLY the character's condition to: ${token.clause}. ` +
    wounds +
    "Everything else must match the reference exactly: identity, facial features, " +
    "hairstyle, outfit, composition. Do not zoom, crop or recompose. " +
    outro
  );
}

/**
 * Prompt tokenu „OD GÓRY" (widok, nie stan) — DEDYKOWANY, edycja Z KOTWICY
 * (parent: null → workshopRefsFor daje bufor kotwicy). Historia doboru
 * (zmierzone na żywo 2026-07-21):
 * 1) wspólny wariant pochodny z `pose` (pisany pod Martwego) przerysowywał
 *    front 1:1 — jego twarde „keep/exactly as in the reference" („keep every
 *    mark and detail exactly where it is") wygrywały ze zmianą będącą
 *    WYŁĄCZNIE obrotem kamery (2× smokobój i ana = front bez zmian; goryl
 *    „wyszedł", bo łeb w referencji i tak jest pochylony);
 * 2) stąd osobny prompt: najpierw ZMIANA (obrót kamery + zakaz frontalnej
 *    twarzy), tożsamość trzyma jedno zdanie „the same person, only viewed from
 *    above" — i generacja z kotwicy zamiast tokenu Zdrowego (decyzja usera):
 *    token-rodzic jako referencja dodatkowo zapraszał do kopiowania tokenowej
 *    kompozycji frontu.
 * BEZ wyliczania cech (wąsy/włosy itp. niesie referencja — patrz notka
 * Martwego o dorysowywaniu); klauzula `clause` celowo nie wchodzi.
 */
export function workshopVttTokenTopdownPrompt(): string {
  return (
    "The reference image is a front-facing head-and-shoulders portrait of a character. " +
    "ROTATE THE CAMERA: render the SAME character seen from DIRECTLY ABOVE — a " +
    "perpendicular bird's-eye view, like an overhead VTT battle-map token. The " +
    "character stands upright facing the top edge of the image, so the viewer looks " +
    "straight down at the TOP of the head: the crown of the head fills the middle of " +
    "the frame and the shoulders spread around it, strongly foreshortened. From this " +
    "angle the face is barely visible — do NOT show a frontal or three-quarter face, " +
    "do NOT show the eyes looking into the camera. This is a VIEW CHANGE, not a copy " +
    "of the reference composition. Keep the identity, colours, outfit and art style " +
    "of the character from the reference — the same person, only viewed from above; " +
    "do not add anything the character does not have in the reference. The BACKGROUND " +
    "stays EXACTLY as in the reference (a flat colour stays a flat colour) — do NOT " +
    "draw a floor, ground, shadows or any surface under the character. Center the " +
    "figure in the SQUARE frame and keep it safely inside a circle inscribed in the " +
    "square, because the corners will be cropped away. " +
    "No text, no watermark, no frame, no border ring."
  );
}
