/**
 * KOLOR KLUCZA (chroma-key) — POLE PROJEKTU, nie stała. Dobierany POD POSTAĆ, bo
 * żaden stały klucz nie jest bezpieczny: user używa zieleni jako koloru postaci
 * („zielony to ładny kolor"), a różowe/magentowe włosy to w anime norma — klucz
 * zawsze koliduje z JAKĄŚ postacią, więc wybór musi zostać przy userze.
 *
 * PALETA JEST ZAMKNIĘTA (cyjan/magenta/zieleń) — ŚWIADOMIE, nie z lenistwa:
 *  • model musi utrzymać PŁASKI, W PEŁNI NASYCONY kolor przez cały kadr, a tego
 *    nie gwarantuje dowolny hex (pastele i barwy przygaszone dostają gradienty i
 *    cieniowanie, po których chroma nie ma czego zaczepić);
 *  • zmierzyliśmy DOKŁADNIE te trzy (nano, 7 obrazów, 2 rundy, rozrzut <10%) —
 *    każdy kolejny kolor to nowy pomiar, nie ekstrapolacja;
 *  • stopka guard wymaga SENSOWNYCH SĄSIADÓW per kolor (patrz `shift` niżej),
 *    a tych nie da się wyliczyć z hexa.
 * Dokładanie koloru = dopisanie wpisu TUTAJ (+ pomiar + przemyślani sąsiedzi).
 *
 * POMIAR (2026-07-15, nano, realny koszt $0.239 z usageMetadata) — std
 * chromatyczności tła / wierność RGB wobec zadanego klucza:
 *   cyjan #00FFFF → 0.0076 / 13.4   (NAJLEPSZY → domyślny)
 *   magenta #FF00FF → 0.0088 / 16.0
 *   zieleń #00FF00 → 0.0327 / 34.7  (4,3× gorsza chromatycznie od cyjanu)
 * Hipoteza dla zieleni: „green screen" siedzi w danych treningowych i ciągnie
 * model w FOTOGRAFICZNY blue-box z tkaniny (fałdy, cienie, winieta), podczas gdy
 * „cyan background" jest dla niego zwykłym wypełnieniem kolorem. Kontrola BEZ
 * instrukcji tła daje szarość rgb(214,214,210) — blisko skóry, więc chroma
 * wycięłaby twarz: jawny kolor jest ZAWSZE lepszy niż brak instrukcji.
 */
export type WorkshopKeyColor = "cyan" | "magenta" | "green";

export interface WorkshopKeyColorDef {
  id: WorkshopKeyColor;
  /** Etykieta PL (picker w UI). */
  label: string;
  /** Hex UPPERCASE — dosłownie ten literał ląduje w prompcie. */
  hex: string;
  /** Klucz dla chromaCutout (workshopChroma.ts) — ten sam kolor co `hex`. */
  rgb: { r: number; g: number; b: number };
  /** Nazwa koloru W PROMPCIE (angielska) — model dostaje ją obok hexa. */
  name: string;
  /**
   * SĄSIEDZI w stopce guard: dokąd model ma przesunąć element, który wyszedłby w
   * kolorze klucza. Dobrane PER KOLOR i przemyślane — „shift toward cyan" przy
   * kluczu cyjanowym byłoby absurdem, więc tego zdania NIE DA SIĘ wygenerować
   * podmianą jednego słowa. Zasada: sąsiad musi być (a) wiarygodnym zamiennikiem
   * dla postaci anime i (b) dostatecznie daleko w RGB od klucza (tolerancja
   * wycinania to dystans ~60, więc celujemy ≫ 100).
   */
  shift: string;
}

/**
 * Paleta kluczy — kolejność = kolejność w pickerze (najlepszy zmierzony pierwszy).
 *
 * TABELA SĄSIADÓW (pole `shift`, dystans RGB od klucza w nawiasie):
 *   cyjan #00FFFF  → deep blue #0040FF (~191) / pure green #00FF00 (~255)
 *   magenta #FF00FF→ violet-purple #8000FF (~127) / warm rose-red #FF0040 (~191)
 *   zieleń #00FF00 → cyan #00FFFF (~255) / olive #808000 (~180)
 * Zieleń trzyma DOKŁADNIE dzisiejsze brzmienie — stare projekty (kotwice już
 * wygenerowane na zieleni) nie mogą dostać innego promptu niż ten, na którym
 * powstały.
 */
export const WORKSHOP_KEY_COLORS: WorkshopKeyColorDef[] = [
  {
    id: "cyan",
    label: "Cyjan",
    hex: "#00FFFF",
    rgb: { r: 0, g: 255, b: 255 },
    name: "cyan",
    shift: "toward deep blue (more violet, darker) or toward pure green (more yellow)",
  },
  {
    id: "magenta",
    label: "Magenta",
    hex: "#FF00FF",
    rgb: { r: 255, g: 0, b: 255 },
    name: "magenta",
    shift: "toward violet-purple (more blue, less red) or toward warm rose-red (more red, less blue)",
  },
  {
    id: "green",
    label: "Zieleń",
    hex: "#00FF00",
    rgb: { r: 0, g: 255, b: 0 },
    name: "green",
    shift: "toward cyan (more blue) or olive (more yellow)",
  },
];

/**
 * Domyślny klucz NOWYCH projektów — cyjan (najlepszy zmierzony, patrz tabela
 * wyżej). Stare projekty NIE dostają go pod ręką: readWorkshopProject migruje je
 * na zieleń, bo ich kotwice są już na zieleni wygenerowane.
 */
export const WORKSHOP_DEFAULT_KEY_COLOR: WorkshopKeyColor = "cyan";

const KEY_COLOR_BY_ID = new Map<string, WorkshopKeyColorDef>(
  WORKSHOP_KEY_COLORS.map((k) => [k.id, k]),
);

/** Walidacja id koloru: spoza palety/brak → null (trasa robi z tego 400). */
export function workshopKeyColorOf(v: unknown): WorkshopKeyColor | null {
  return typeof v === "string" && KEY_COLOR_BY_ID.has(v) ? (v as WorkshopKeyColor) : null;
}

/** Definicja koloru po id; nieznane/brak → domyślny (prompt musi mieć JAKIŚ klucz). */
export function workshopKeyColorDef(id: string | undefined | null): WorkshopKeyColorDef {
  return KEY_COLOR_BY_ID.get(id ?? "") ?? KEY_COLOR_BY_ID.get(WORKSHOP_DEFAULT_KEY_COLOR)!;
}
