import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { chromaCutout } from "./workshopChroma.js";
import {
  isAnchorViewTarget,
  isBodyTarget,
  isExtraTarget,
  isNsfwTarget,
  workshopKeyColorDef,
} from "./workshopCatalog.js";
import {
  HISTORY_CAP,
  deleteGenImages,
  deleteImage,
  imagesDir,
  readWorkshopProject,
  writeProject,
} from "./workshopStore.js";
import { WEBP_QUALITY, extraTransformOf, imageFileName } from "./workshopImages.js";
import { alignLineage } from "./workshopLineage.js";
import { recordWorkshopStyleSample } from "./workshopStyles.js";
import type { WorkshopModel } from "./workshopModels.js";
import type { WorkshopGen } from "./workshopTypes.js";

/**
 * Zapis WYNIKU generacji (sync i batch tą samą drogą): auto-wycięcie zielonego tła
 * (chroma, best-effort) → konwersja do WebP (lżejsze serwowanie matrycy ~10×) →
 * nowy plik → świeży odczyt projektu → wpis komórki → PODMIENIONY gen ląduje w
 * historii targetu (nie kasujemy go — strzałki ‹ › w UI wracają do starszych
 * wersji). Świeży odczyt przed wpisem jest kluczowy: równoległe joby/ingest batcha
 * tej samej postaci nie mogą sobie nadpisywać komórek starą kopią JSON-a
 * (read+write bez await po konwersji). Historia przycinana do HISTORY_CAP wpisów
 * na target — nadmiarowe pliki kasowane. Wynik ze STAREGO rodowodu idzie prosto
 * do historii, a nowa kotwica przestawia cały zestaw (alignLineage).
 */
export async function storeWorkshopResult(args: {
  slug: string;
  target: string;
  buffer: Buffer;
  model: WorkshopModel;
  cost: number;
  ms: number | null;
  /** Atrybucja providera: sync ("openai"/"openrouter"/"gemini") albo batch ("*-batch"). */
  provider?: string;
  /** Rodowód: plik kotwicy użytej jako referencja (miny/ujęcia); null dla kotwicy. */
  anchorImage?: string | null;
}): Promise<void> {
  // AUTO-WYCINANIE tła w kolorze klucza (chroma-key, workshopChroma.ts): wynik na
  // kluczu zapisuje się od razu z przezroczystym tłem — dotyczy kotwicy, ujęć
  // I MIN (miny dziedziczą klucz z kotwicy, bo referencją jest JEJ oryginał z
  // tłem — patrz referenceFileOf). Klucz bierzemy z projektu: prompt i wycinanie
  // muszą trzymać ten sam kolor, inaczej szukalibyśmy w tle nie tej barwy, co
  // model dostał w instrukcji. Wykrywanie jest i tak automatyczne (bramka w
  // workshopChroma), więc neutralne generacje przechodzą nietknięte. Best-effort:
  // błąd wycinania nie może zgubić opłaconego wyniku — zapisujemy wtedy oryginał.
  const key = workshopKeyColorDef(readWorkshopProject(args.slug)?.keyColor);
  let buffer = args.buffer;
  let cutApplied = false;
  try {
    const cut = await chromaCutout(args.buffer, { key: key.rgb });
    if (cut) {
      buffer = cut;
      cutApplied = true;
    }
  } catch (e) {
    console.warn(`[roleplay] workshop ${args.slug}/${args.target}: chroma-cutout padł:`, e);
  }
  // EXTRAS (tokeny VTT / pasek VS): deterministyczne przycięcie PO chromie —
  // okrąg wpisany w środkowy kwadrat kadru albo środkowy pas 4:1. Best-effort
  // jak chroma: błąd przycinania nie może zgubić opłaconego wyniku (zapisujemy
  // wtedy nieprzycięty obraz, a oryginał i tak leży w rawImage).
  let extraCropped = false;
  if (isExtraTarget(args.target)) {
    try {
      const cropped = await extraTransformOf(args.target, buffer);
      if (cropped) {
        buffer = cropped;
        extraCropped = true;
      }
    } catch (e) {
      console.warn(`[roleplay] workshop ${args.slug}/${args.target}: przycinanie padło:`, e);
    }
  }
  const webp = await sharp(buffer).webp({ quality: WEBP_QUALITY }).toBuffer();
  // ORYGINAŁ obok wyniku — tylko gdy zapis COKOLWIEK zmienił (wycięcie chroma
  // i/lub przycięcie extras); bez zmian `file` SAM jest oryginałem, druga kopia
  // byłaby czystym marnotrawstwem.
  // Po co: referencje min/ujęć muszą nieść klucz w tle ORAZ da się potem wyciąć/
  // przyciąć ponownie, lepszym algorytmem, bez płacenia za regenerację
  // (WorkshopGen.rawImage). Oba sharpy MUSZĄ zostać PRZED świeżym odczytem
  // projektu — sekcja read→write niżej nie znosi await (patrz jej komentarz).
  const rawWebp = cutApplied || extraCropped
    ? await sharp(args.buffer).webp({ quality: WEBP_QUALITY }).toBuffer()
    : null;
  fs.mkdirSync(imagesDir(), { recursive: true });
  const file = imageFileName(args.slug, args.target);
  fs.writeFileSync(path.join(imagesDir(), file), webp);
  let rawFile: string | null = null;
  if (rawWebp) {
    rawFile = imageFileName(args.slug, `${args.target}-raw`);
    fs.writeFileSync(path.join(imagesDir(), rawFile), rawWebp);
  }
  const fresh = readWorkshopProject(args.slug);
  if (!fresh) {
    // Projekt skasowany w międzyczasie — nie osieracaj ŻADNEGO z dwóch plików.
    deleteImage(file);
    deleteImage(rawFile);
    throw new Error(`Projekt ${args.slug} zniknął w trakcie generacji.`);
  }
  const gen: WorkshopGen = {
    image: file,
    model: args.model,
    cost: args.cost,
    provider: args.provider,
    ms: args.ms,
    createdAt: Date.now(),
    cut: cutApplied,
    rawImage: rawFile,
    anchorImage: args.anchorImage ?? null,
  };
  const overflow: WorkshopGen[] = [];
  // WYNIK ZE STAREGO RODOWODU (polerka #2, waga wysoka): kotwica zmieniła się
  // między zleceniem a wynikiem (typowo: batch złożony przy A wraca, gdy aktywna
  // jest B) → wynik idzie PROSTO do historii, nie nadpisuje aktywnej komórki
  // nowego rodowodu. Wróci jako aktywny, gdy user przełączy kotwicę z powrotem.
  const lineageMismatch =
    args.target !== "anchor" &&
    gen.anchorImage != null &&
    fresh.anchor?.image !== gen.anchorImage;
  if (lineageMismatch) {
    fresh.history = fresh.history || {};
    const list = [gen, ...(fresh.history[args.target] || [])];
    overflow.push(...list.slice(HISTORY_CAP));
    fresh.history[args.target] = list.slice(0, HISTORY_CAP);
    writeProject(fresh);
    for (const g of overflow) deleteGenImages(g);
    return;
  }
  // Front → pole anchor; dodatkowe ujęcia (3/4, profil) → views; tokeny VTT
  // i pasek VS → extras; pełne sylwetki (body_*) → bodies; reszta (miny) → cells.
  let old: WorkshopGen | null = null;
  if (args.target === "anchor") {
    old = fresh.anchor;
    fresh.anchor = gen;
  } else if (isAnchorViewTarget(args.target)) {
    fresh.views = fresh.views || {};
    old = fresh.views[args.target] ?? null;
    fresh.views[args.target] = gen;
  } else if (isExtraTarget(args.target)) {
    fresh.extras = fresh.extras || {};
    old = fresh.extras[args.target] ?? null;
    fresh.extras[args.target] = gen;
  } else if (isBodyTarget(args.target)) {
    fresh.bodies = fresh.bodies || {};
    old = fresh.bodies[args.target] ?? null;
    fresh.bodies[args.target] = gen;
  } else if (isNsfwTarget(args.target)) {
    fresh.nsfw = fresh.nsfw || {};
    old = fresh.nsfw[args.target] ?? null;
    fresh.nsfw[args.target] = gen;
  } else {
    old = fresh.cells[args.target] ?? null;
    fresh.cells[args.target] = gen;
  }
  // Podmieniony gen → historia (najnowszy pierwszy); przytnij do HISTORY_CAP,
  // nadmiar (najstarsze) — pliki do kasacji. Cała sekcja read→write bez await.
  if (old) {
    fresh.history = fresh.history || {};
    const list = [old, ...(fresh.history[args.target] || [])];
    overflow.push(...list.slice(HISTORY_CAP));
    fresh.history[args.target] = list.slice(0, HISTORY_CAP);
  }
  // Nowa kotwica = nowy rodowód → dopasuj miny/ujęcia (stare schowają się do
  // historii i wrócą po przełączeniu kotwicy strzałkami).
  if (args.target === "anchor") overflow.push(...alignLineage(fresh));
  writeProject(fresh);
  for (const g of overflow) deleteGenImages(g);

  // BIBLIOTEKA STYLÓW: kotwica (front) niesie {STYL} projektu — zapisz styl +
  // próbkę per model (pierwsza wygrywa). TYLKO dla "anchor" i tylko gdy styl
  // niepusty. Błąd zapisu nie może wywalić generacji (best-effort).
  if (args.target === "anchor" && fresh.style.trim()) {
    try {
      await recordWorkshopStyleSample({ style: fresh.style, model: args.model, imageFile: file });
    } catch (e) {
      console.warn(`[roleplay] workshop: nie zapisano próbki stylu (${args.slug}):`, e);
    }
  }
}
