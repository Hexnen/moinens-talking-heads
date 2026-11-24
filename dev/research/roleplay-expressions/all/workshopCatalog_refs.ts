import { workshopKeyColorDef, type WorkshopKeyColor } from "./keyColors.js";

/**
 * Opcje promptu kotwicy.
 *  - keyScreen: jednolite tło chroma-key w KOLORZE KLUCZA projektu (`keyColor`)
 *    zamiast neutralnego studia — backend wycina je potem automatycznie na
 *    przezroczystość (workshopChroma.ts). Ujęcia i miny dziedziczą tło z
 *    referencji, więc flaga dotyka tylko kotwicy.
 *  - keyGuard: TWARDY zakaz KOLORU KLUCZA na postaci — stopka „TECHNICAL
 *    CONSTRAINT" na SAMYM KOŃCU promptu (recency bias, wzorzec
 *    rpg-helper/iconPrompt.ts). Osobny toggle, bo bywa zbyt inwazyjny (przebarwia
 *    legalne barwy postaci) — user testuje wycinanie także bez niego.
 *  - keyColor: id z palety WORKSHOP_KEY_COLORS; brak → domyślny (cyjan).
 */
export interface WorkshopAnchorPromptOpts {
  keyScreen?: boolean;
  keyGuard?: boolean;
  keyColor?: WorkshopKeyColor;
}

/** Zdanie sceny/tła kotwicy wg flagi chroma-key (wspólne dla obu wariantów). */
export function anchorSceneClause(opts?: WorkshopAnchorPromptOpts): string {
  if (!opts?.keyScreen) {
    return "Plain soft neutral studio backdrop, clean even lighting with a soft key from the left. ";
  }
  const key = workshopKeyColorDef(opts.keyColor);
  return (
    `BACKGROUND: a single completely uniform flat pure ${key.name} (${key.hex}) filling the ` +
    "entire background behind the character edge-to-edge, no gradients, no texture, " +
    "no shading, no vignettes; clean even lighting with a soft key from the left. "
  );
}

/**
 * Klauzula tła dla promptów, które ZAWSZE mają referencję (sekcja NSFW): tło bierze
 * się z obrazu bazowego, więc opisywanie „plain soft neutral studio backdrop" tylko
 * konkurowało z referencją. Zostaje WYŁĄCZNIE żądanie chroma-key — tego z obrazu
 * wziąć się nie da, bo baza ma zwykłe tło, a pipeline wycinania wymaga płaskiego
 * koloru klucza. Bez chromy: pusty string (tło = jak w referencji).
 */
export function refSceneClause(opts?: WorkshopAnchorPromptOpts): string {
  return opts?.keyScreen ? anchorSceneClause(opts) : "";
}

/** Stopka zakazu koloru klucza (keyGuard) — MUSI iść na końcu promptu (recency bias). */
export function anchorKeyFooter(opts?: WorkshopAnchorPromptOpts): string {
  if (!opts?.keyScreen || !opts?.keyGuard) return "";
  const key = workshopKeyColorDef(opts.keyColor);
  return (
    "\n--- TECHNICAL CONSTRAINT ---\n" +
    "This image will be processed by a chroma-key pipeline that REMOVES every pixel " +
    `close to ${key.hex}. The character must not contain that color or anything close to ` +
    `it — no ${key.name} clothing, eyes, jewelry, highlights or reflections; shift any ${key.name} ` +
    `element ${key.shift}. Pure ${key.name} is RESERVED ` +
    `for the background only. No ${key.name} light spill on the character, hair or outfit.`
  );
}

/**
 * KONTRAKT REFERENCJI (wspólny dla wszystkich promptów warsztatu).
 *
 * Obrazy referencyjne mają NAZWY: „ref1", „ref2", … w kolejności WYSYŁKI do
 * modelu (ref1 = pierwszy obraz w tablicy). Prompty odwołują się WYŁĄCZNIE do
 * nazw — nigdy „the FIRST image" / „the remaining images". Powód (user, audyt):
 * opis pozycyjny cicho kłamie, gdy ktoś przestawi kolejność w którymkolwiek z
 * trzech miejsc składających bufory (sync generateWorkshopImage, submitOpenAI,
 * submitGemini) — nic nie wybucha, tylko wyniki się rozjeżdżają. Nazwa jest
 * przypisana do obrazu, nie do miejsca w tablicy.
 *
 * JEDNO ŹRÓDŁO LISTY: `workshopRefsFor(project, target)` w workshop.ts zwraca
 * `{ name, buffer, role }[]` — i bufory, i prompt biorą kolejność WYŁĄCZNIE z
 * niej. Nie składaj tablicy referencji ręcznie obok promptu.
 *
 * ROLE per typ targetu (dzisiejszy, świadomy dobór — patrz workshopRefsFor):
 *   • kotwica („anchor")   → [charRef…]        — wszystkie to zdjęcia TEJ SAMEJ osoby;
 *   • ujęcia (3/4, profil) → [anchor, charRef…] — tożsamość przy obrocie głowy;
 *   • miny (81)            → [anchor] + view…   — ujęcia TYLKO na nano (na gpt referencja
 *     kosztuje $0.0123 ×81 — patrz expressionUsesViews); NIGDY char-refy (koszt input ×81).
 *
 * WIĄZANIE NAZWA↔OBRAZ per provider:
 *   • Gemini (nano) — parts przyjmują przeplot, więc etykiety idą DOSŁOWNIE:
 *     {text:"ref1:"}, {file_data/inline_data}, {text:"ref2:"}, … , {text: prompt};
 *   • OpenAI images/edits (gpt) — płaska tablica image[] BEZ etykiet, oraz
 *     OpenRouter Images (nano sync) — `input_references` bez etykiet: wiązanie
 *     zostaje pozycyjne, więc prompt DEKLARUJE kolejność zdaniem
 *     „The reference images are given in this exact order: ref1, ref2, …".
 * Deklaracja kolejności jest w prompcie ZAWSZE (jest nieszkodliwa tam, gdzie
 * etykiety i tak lecą przy obrazach — obie warstwy mówią to samo).
 */

/** Rola obrazu referencyjnego — determinuje zdanie, którym prompt go opisuje.
 *  „bodyRef" = referencja CAŁEJ sylwetki/stroju (osobna lista od zdjęć twarzy) —
 *  wchodzi tylko do promptów pełnej sylwetki (patrz WORKSHOP_BODY_POSES).
 *  „bodyBase" = gotowa sylwetka „Stojąca" jako baza póz pochodnych (kaskada).
 *  „poseRef" = obrazek-referencja POZY (poza custom) — bierzemy z niego wyłącznie
 *  układ ciała, nie postać/strój/tło. */
export type WorkshopRefRole =
  | "anchor"
  | "view"
  | "charRef"
  | "bodyRef"
  | "bodyBase"
  | "poseRef";

/** Referencja WIDZIANA PRZEZ PROMPT (bez bajtów): nazwa „refN" + rola. */
export interface WorkshopRefSpec {
  /** „ref1", „ref2", … — nazwa użyta w prompcie i jako etykieta partu (Gemini). */
  name: string;
  role: WorkshopRefRole;
}

/** Nazwa referencji na pozycji `index` (0-based) — JEDYNE miejsce, gdzie powstaje „refN". */
export function workshopRefName(index: number): string {
  return `ref${index + 1}`;
}

/** Nazwy referencji danej roli, w kolejności wysyłki. */
export function namesOf(refs: WorkshopRefSpec[], role: WorkshopRefRole): string[] {
  return refs.filter((r) => r.role === role).map((r) => r.name);
}

/** „ref1" / „ref1 and ref2" / „ref1, ref2 and ref3" — wyliczenie nazw w zdaniu. */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Deklaracja kolejności wysyłki — dla providerów bez etykiet przy obrazach. */
export function refOrderClause(refs: WorkshopRefSpec[]): string {
  return `The reference images are given in this exact order: ${refs
    .map((r) => r.name)
    .join(", ")}. `;
}
