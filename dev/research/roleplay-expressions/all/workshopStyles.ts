import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { deleteImage, imagesDir, projectsDir } from "./workshopStore.js";
import type { WorkshopModel } from "./workshopModels.js";
import type { WorkshopStyleEntry } from "./workshopTypes.js";

// =============================== BIBLIOTEKA STYLÓW ===============================
// Globalna per user (między projektami). Zapis atomowy w workshop/styles.json;
// próbki (kopie webp) w assets/workshop jako style-<id>-<model>-<nonce>.webp.
// Wpis powstaje sam, gdy generacja KOTWICY użyje nowego stylu (recordWorkshopStyleSample).

function stylesPath(): string {
  return path.join(projectsDir(), "styles.json");
}

/** Normalizacja do deduplikacji: trim + zwinięcie białych znaków (case zostaje). */
function normalizeStyle(style: string): string {
  return style.trim().replace(/\s+/g, " ");
}

/** Baza sluga z treści (bez diakrytyków, [a-z0-9-], max 32 zn.) — id wpisu stylu. */
function slugifyStyle(style: string): string {
  return (
    style
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/ł/g, "l")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 32) || "styl"
  );
}

export function readWorkshopStyles(): WorkshopStyleEntry[] {
  let raw: string;
  try {
    raw = fs.readFileSync(stylesPath(), "utf8");
  } catch {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as WorkshopStyleEntry[]) : [];
  } catch {
    return [];
  }
}

/** Zapis atomowy biblioteki stylów (tmp + rename) — jak writeProject. */
function writeWorkshopStyles(list: WorkshopStyleEntry[]): void {
  fs.mkdirSync(projectsDir(), { recursive: true });
  const target = stylesPath();
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2));
  fs.renameSync(tmp, target);
}

/**
 * Serializacja operacji na styles.json (polerka #3, potwierdzone na żywo):
 * await copyFile MIĘDZY odczytem a zapisem listy powodował lost-update przy
 * równoległych jobach (CONCURRENCY=3) — zostawał 1 wpis z 3, a pliki próbek
 * zgubionych wpisów sierociły się na dysku. Łańcuch obietnic per proces
 * wystarcza (jeden proces backendu; pliki per user, więc blokada globalna
 * jest tania i bezpieczna).
 */
let stylesChain: Promise<unknown> = Promise.resolve();
function withStylesLock<T>(fn: () => Promise<T>): Promise<T> {
  const run = stylesChain.then(fn);
  stylesChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

/**
 * Zapis stylu + próbki po udanej generacji KOTWICY (best-effort — woła się w
 * try/catch, nie blokuje generacji). Logika: brak wpisu dla znormalizowanego stylu
 * → utwórz; wpis bez próbki tego MODELU → skopiuj świeży webp jako próbkę; wpis i
 * próbka modelu istnieją → nic (pierwsza próbka wygrywa). Plik próbki jest KOPIĄ
 * (fs.copyFile) — nie współdzielimy z projektem, bo projekt może skasować swój obraz.
 * Całość pod withStylesLock (await copyFile w środku = lost-update, patrz wyżej).
 */
export function recordWorkshopStyleSample(args: {
  style: string;
  model: WorkshopModel;
  /** Świeży plik kotwicy w assets/workshop, którego kopię zapiszemy jako próbkę. */
  imageFile: string;
}): Promise<void> {
  return withStylesLock(async () => {
  const norm = normalizeStyle(args.style);
  if (!norm) return;
  const list = readWorkshopStyles();
  const entry = list.find((e) => normalizeStyle(e.style) === norm);
  if (entry && entry.samples[args.model]) return; // wpis + próbka modelu istnieją → nic

  // Id wpisu: istniejący albo świeży slug z unikalnym sufiksem wśród id-ów biblioteki.
  let id: string;
  if (entry) {
    id = entry.id;
  } else {
    const ids = new Set(list.map((e) => e.id));
    const base = slugifyStyle(norm);
    id = base;
    for (let i = 2; ids.has(id); i++) id = `${base}-${i}`;
  }

  // Kopia świeżego pliku jako próbka (nazwa wyłącznie [a-z0-9-] — regex trasy assetów).
  const sampleFile = `style-${id}-${args.model}-${randomUUID().slice(0, 6)}.webp`;
  fs.mkdirSync(imagesDir(), { recursive: true });
  await fs.promises.copyFile(
    path.join(imagesDir(), args.imageFile),
    path.join(imagesDir(), sampleFile),
  );

  const now = Date.now();
  if (entry) {
    entry.samples[args.model] = { image: sampleFile, createdAt: now };
  } else {
    list.push({ id, style: args.style.trim(), createdAt: now, samples: { [args.model]: { image: sampleFile, createdAt: now } } });
  }
  writeWorkshopStyles(list);
  });
}

/** Kasacja wpisu stylu (wpis + pliki obu próbek). Nieznane id → no-op. */
export function deleteWorkshopStyle(id: string): Promise<void> {
  return withStylesLock(async () => {
    const list = readWorkshopStyles();
    const idx = list.findIndex((e) => e.id === id);
    if (idx < 0) return;
    const [entry] = list.splice(idx, 1);
    // Wszystkie próbki (gpt/nano/flash/pro) — iterujemy, nie wymieniamy kluczy.
    for (const s of Object.values(entry.samples)) deleteImage(s?.image);
    writeWorkshopStyles(list);
  });
}

/**
 * Ustaw/zdejmij ulubiony styl (gwiazdka działa jak radio: zapala nową, gasi starą).
 * Nieznane id → false. Cała operacja pod blokadą — inaczej równoległy job zapisujący
 * próbkę zgubiłby flagę.
 */
export function setWorkshopStyleFavorite(id: string, favorite: boolean): Promise<boolean> {
  return withStylesLock(async () => {
    const list = readWorkshopStyles();
    const entry = list.find((e) => e.id === id);
    if (!entry) return false;
    for (const e of list) delete e.favorite;
    if (favorite) entry.favorite = true;
    writeWorkshopStyles(list);
    return true;
  });
}

/** Tekst ulubionego stylu albo null. Tolerancyjny: gdyby ręczna edycja pliku
 *  zostawiła kilka flag, wygrywa pierwszy. */
export function favoriteWorkshopStyle(): string | null {
  return readWorkshopStyles().find((e) => e.favorite)?.style.trim() || null;
}
