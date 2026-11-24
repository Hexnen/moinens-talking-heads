import sharp from "sharp";

/**
 * MASKA INPAINTINGU (tylko droga gpt + OpenAI direct — patrz WORKSHOP_EDIT_CAPS).
 *
 * KONTRAKT OpenAI /images/edits, pole `mask`: PNG z kanałem alfa, o DOKŁADNIE tych
 * samych wymiarach I FORMACIE co obraz wejściowy (dokumentacja: „must be of the
 * same format and size", <50 MB), a **przezroczyste piksele wyznaczają obszar do
 * regeneracji**. Maska wiąże się z PIERWSZYM obrazem `image[]`, dlatego edycja
 * wysyła zawsze dokładnie jedną referencję.
 *
 * ⚠️ To jest kontrakt TRANSPORTU, nie gwarancja wyniku: OpenAI pisze, że maskowanie
 * w GPT Image jest „entirely prompt-based" i model traktuje maskę jako wskazówkę.
 * Nasz pomiar (2026-08-04) pokazał zmianę wprowadzoną CAŁKOWICIE poza maską, a
 * obraz i tak wraca przerysowany w całości — nie zakładaj, że piksele spoza
 * zaznaczenia wrócą nietknięte (szczegóły przy WORKSHOP_EDIT_CAPS).
 *
 * Front rysuje maskę na PODGLĄDZIE ORYGINAŁU (rawImage — ten sam plik, który idzie
 * do modelu), więc geometria zgadza się 1:1. `normalizeMask` i tak wymusza wymiary
 * źródła: DPR, zaokrąglenia canvasu i ewentualna zmiana pliku pod spodem nie mogą
 * skończyć się błędem 400 z API po opłaceniu requestu.
 */

/** Sufit rozmiaru maski w bajtach (jak referencje: data URL do 10 MB). */
export const WORKSHOP_MASK_MAX_BYTES = 10 * 1024 * 1024;

/** Maska musi być PNG — tylko on niesie alfę bezstratnie (webp q85 rozmyłby krawędź). */
const MASK_DATA_URL = /^data:image\/png;base64,(.+)$/;

/** Błąd walidacji maski — trasa mapuje na 400 z tym samym tekstem. */
export class WorkshopMaskError extends Error {}

/**
 * Data URL → bajty. Rzuca WorkshopMaskError z polskim komunikatem (zły format,
 * pusta, za duża) — trasa nie musi znać szczegółów formatu.
 */
export function decodeMaskDataUrl(value: unknown): Buffer {
  const m = MASK_DATA_URL.exec(String(value ?? ""));
  if (!m) {
    throw new WorkshopMaskError(
      "Wymagane: mask jako data URL image/png (zaznaczenie zapisujemy z kanałem alfa).",
    );
  }
  const buf = Buffer.from(m[1], "base64");
  if (!buf.length) throw new WorkshopMaskError("Maska jest pusta (brak danych obrazu).");
  if (buf.length > WORKSHOP_MASK_MAX_BYTES) {
    throw new WorkshopMaskError("Maska większa niż 10 MB — zmniejsz zaznaczenie albo obraz.");
  }
  return buf;
}

/**
 * Dopasowanie maski do obrazu źródłowego: wymuszone wymiary (`fit: "fill"` — nie
 * „inside", bo tam sharp zachowałby proporcje i oddał inny rozmiar niż obraz) oraz
 * PNG z alfą. `kernel: "nearest"` ŚWIADOMIE: interpolacja dwuliniowa robi z ostrej
 * krawędzi maski gradient półprzezroczystych pikseli, a te są dla API obszarem
 * „częściowo do zmiany" — wolimy twardą krawędź niż rozmytą obwódkę artefaktów.
 */
export async function normalizeMask(mask: Buffer, source: Buffer): Promise<Buffer> {
  const meta = await sharp(source).metadata();
  const width = meta.width || 0;
  const height = meta.height || 0;
  if (!width || !height) throw new WorkshopMaskError("Obraz źródłowy nie ma wymiarów.");
  return sharp(mask)
    .ensureAlpha()
    .resize({ width, height, fit: "fill", kernel: "nearest" })
    .png()
    .toBuffer();
}

/**
 * Ile maska faktycznie zaznacza: `painted` = czy jest JAKIKOLWIEK piksel
 * przezroczysty (inaczej instrukcja „zmieniaj tylko zaznaczenie" nie ma o czym
 * mówić → 400), `full` = czy zaznaczono WSZYSTKO (to legalne — znaczy „przerysuj
 * całość" — ale UI to sygnalizuje, żeby nie było niespodzianki w rachunku).
 * Liczone ze statystyk kanału alfa, bez przechodzenia po pikselach w JS.
 */
export async function maskCoverage(mask: Buffer): Promise<{ painted: boolean; full: boolean }> {
  const stats = await sharp(mask).ensureAlpha().extractChannel(3).stats();
  const ch = stats.channels[0];
  return { painted: ch.min < 255, full: ch.max === 0 };
}

/**
 * Obraz źródłowy do PNG. Warsztat trzyma wyniki w WebP (WEBP_QUALITY), a
 * /images/edits z maską chce pary o zgodnym kanale alfa — PNG po obu stronach
 * usuwa całą klasę błędów 400 „mask and image do not match". Bez maski nie
 * konwertujemy: WebP jest tam przyjmowany i o połowę lżejszy w uploadzie.
 */
export async function sourceToPng(source: Buffer): Promise<Buffer> {
  return sharp(source).png().toBuffer();
}
