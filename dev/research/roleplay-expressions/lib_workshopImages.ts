import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { WORKSHOP_STRIP_RATIO, isStripTarget, isVttTokenTarget } from "./workshopCatalog.js";
import type { WorkshopGen } from "./workshopTypes.js";

/** Nazwa pliku obrazu: slug-target-nonce.webp, wyłącznie [a-z0-9-] (regex trasy assetów). */
export function imageFileName(slug: string, target: string): string {
  const t = target.replace(/_/g, "-");
  // Losowy sufiks (polerka #2): sam Date.now() koliduje przy dwóch zapisach tego
  // samego targetu w tej samej milisekundzie (np. równoległy reroll gpt+nano —
  // dedupe kolejki jest per-model) → dwa wpisy wskazywałyby TEN SAM plik, a cap
  // historii kasowałby obraz spod aktywnej komórki.
  return `${slug}-${t}-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}.webp`;
}

/** Jakość WebP zapisu wyników — 85 tnie ~2 MB PNG do ~150–300 KB bez widocznej straty
 *  na cel-shaded portretach; providery (OpenAI/OpenRouter) przyjmują webp jako referencję. */
export const WEBP_QUALITY = 85;

/**
 * Sufit boku dłuższego dla WGRYWANYCH REFERENCJI (postać/sylwetka/poza). Zdjęcie z
 * telefonu to często 4000+ px — pełnowymiarowy webp (1–3 MB) serwowany do
 * miniaturki 80 px = apka „ciężko chodzi". 1536 px w zupełności starcza na
 * tożsamość/pozę (providery i tak downscalują wejście do ~1024–1536 px pod tokeny),
 * a plik spada wielokrotnie. NIE dotyczy WYNIKÓW modelu (te są już 1024×1536).
 */
const REFERENCE_MAX_DIM = 1536;

/**
 * Konwersja WGRANEJ REFERENCJI do webp: auto-orientacja z EXIF (zdjęcia z telefonu
 * bywają obrócone) + downscale do REFERENCE_MAX_DIM (bez powiększania) + webp q85.
 * Jedno źródło dla wszystkich referencji (postać/sylwetka/poza).
 */
export async function referenceToWebp(buffer: Buffer): Promise<Buffer> {
  return sharp(buffer)
    .rotate()
    .resize({
      width: REFERENCE_MAX_DIM,
      height: REFERENCE_MAX_DIM,
      fit: "inside",
      withoutEnlargement: true,
    })
    .webp({ quality: WEBP_QUALITY })
    .toBuffer();
}

/**
 * Przycięcie TOKENU VTT do okręgu (deterministyczne, przy zapisie): środkowy
 * kwadrat kadru + maska kołowa (SVG, dest-in) → PNG z przezroczystymi rogami.
 * Kadr nie-kwadratowy (model zignorował prośbę o 1:1) bierzemy od GÓRY — w
 * popiersiu twarz siedzi u góry, środkowy/dolny kwadrat obcinałby głowę.
 */
async function circleCropToken(buffer: Buffer): Promise<Buffer> {
  const meta = await sharp(buffer).metadata();
  const w = meta.width || 0;
  const h = meta.height || 0;
  if (!w || !h) throw new Error("token: obraz bez wymiarów");
  const side = Math.min(w, h);
  const mask = Buffer.from(
    `<svg width="${side}" height="${side}"><circle cx="${side / 2}" cy="${side / 2}" r="${side / 2}"/></svg>`,
  );
  return sharp(buffer)
    .extract({ left: Math.floor((w - side) / 2), top: 0, width: side, height: side })
    .composite([{ input: mask, blend: "dest-in" }])
    .png()
    .toBuffer();
}

/**
 * Przycięcie PASKA VS do proporcji WORKSHOP_STRIP_RATIO (4:1) — środkowy poziomy
 * pas kadru: prompt każe modelowi trzymać oczy DOKŁADNIE na poziomej osi, więc
 * symetryczne obcięcie góry/dołu zostawia pas wycentrowany na oczach.
 *
 * LETTERBOX (zaobserwowane na żywo 2026-07-16): model potrafi „narysować" pasek
 * szerokoekranowy WEWNĄTRZ kadru 3:2, dokładając czarne pasy u góry i u dołu —
 * ślepy środkowy pas 4:1 zatrzymuje wtedy krawędzie tych pasów. Dlatego przed
 * wycinką odcinamy JEDNOLICIE CZARNE wiersze z obu krawędzi (luminancja całego
 * wiersza < progu; limit 35% wysokości na krawędź, żeby ciemna scena nie
 * „zjadła" obrazu — tło paska ma smugi światła, więc realne tło progu nie
 * schodzi). Prompt równolegle zakazuje letterboxu; trim jest siatką ratunkową.
 * Kadr po trimie już dostatecznie niski (h ≤ w/ratio) przechodzi nietknięty.
 */
async function stripCrop(buffer: Buffer): Promise<Buffer> {
  const { data, info } = await sharp(buffer)
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  if (!w || !h) throw new Error("strip: obraz bez wymiarów");
  // Wiersz = pas letterboxu, gdy CAŁY jest niemal czarny (maks. luminancja < 20/255).
  const rowIsBar = (y: number): boolean => {
    const off = y * w;
    for (let x = 0; x < w; x++) if (data[off + x] >= 20) return false;
    return true;
  };
  const trimCap = Math.floor(h * 0.35);
  let top = 0;
  while (top < trimCap && rowIsBar(top)) top++;
  let bottom = h;
  while (bottom > h - trimCap && rowIsBar(bottom - 1)) bottom--;
  const contentH = bottom - top;
  const band = Math.round(w / WORKSHOP_STRIP_RATIO);
  if (contentH <= band) {
    // Treść (po zdjęciu pasów) już nie wyższa niż pas — zwróć samą treść.
    if (top === 0 && bottom === h) return buffer;
    return sharp(buffer).extract({ left: 0, top, width: w, height: contentH }).png().toBuffer();
  }
  return sharp(buffer)
    .extract({ left: 0, top: top + Math.floor((contentH - band) / 2), width: w, height: band })
    .png()
    .toBuffer();
}

/** Deterministyczne przekształcenie wyniku EXTRAS przy zapisie (inne targety: brak). */
export async function extraTransformOf(target: string, buffer: Buffer): Promise<Buffer | null> {
  if (isVttTokenTarget(target)) return circleCropToken(buffer);
  if (isStripTarget(target)) return stripCrop(buffer);
  return null;
}

/**
 * Plik generacji DO WYSŁANIA JAKO REFERENCJA — oryginał z tłem, gdy istnieje.
 *
 * TO JEST CAŁY SENS trzymania `rawImage` (patrz WorkshopGen.rawImage): referencja
 * musi nieść tło w KOLORZE KLUCZA, bo prompty edycji każą „trzymaj tło dokładnie
 * jak w portrecie bazowym". Wysłanie wycinka (tło przezroczyste) daje minę na
 * białym tle, której chroma nie ma po czym wykryć → 81 min z tłem przy wyciętej
 * kotwicy. UI i eksport biorą przeciwnie — zawsze `image` (wersję wyciętą).
 * Generacje sprzed oryginału (brak pola) schodzą do `image`: bez klucza w tle,
 * ale DOKŁADNIE tak, jak działały dotąd — nic im się nie psuje.
 */
export function referenceFileOf(gen: WorkshopGen): string {
  return gen.rawImage || gen.image;
}
