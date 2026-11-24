import fs from "node:fs";
import path from "node:path";
import { assetsDir, userRoleplayDir } from "./config.js";
import {
  WORKSHOP_DEFAULT_KEY_COLOR,
  workshopAnchorFromReferencePrompt,
  workshopAnchorPrompt,
  workshopKeyColorOf,
  workshopRefName,
  type WorkshopKeyColor,
  type WorkshopRefSpec,
} from "./workshopCatalog.js";
import type {
  WorkshopCustomPose,
  WorkshopGen,
  WorkshopProject,
  WorkshopReference,
} from "./workshopTypes.js";

/** Opcje promptu kotwicy z flag projektu — jedno źródło dla sync/batch/podglądu. */
export function anchorPromptOpts(p: WorkshopProject): {
  keyScreen: boolean;
  keyGuard: boolean;
  keyColor: WorkshopKeyColor;
} {
  return {
    keyScreen: Boolean(p.keyScreen),
    keyGuard: Boolean(p.keyGuard),
    keyColor: workshopProjectKeyColor(p),
  };
}

/**
 * KOLOR KLUCZA projektu — JEDNO ŹRÓDŁO PRAWDY (prompt i wycinanie MUSZĄ brać ten
 * sam). Projekty czytane przez readWorkshopProject mają `keyColor` ustawione
 * (leniwa migracja), więc fallback łapie tylko obiekty złożone ręcznie w testach.
 */
export function workshopProjectKeyColor(p: WorkshopProject): WorkshopKeyColor {
  return workshopKeyColorOf(p.keyColor) ?? WORKSHOP_DEFAULT_KEY_COLOR;
}

/**
 * PODGLĄD promptu kotwicy dla UI (GET projektu) — nazwy „refN" liczone z METADANYCH
 * referencji, nie z odczytanych plików: to tylko tekst do pokazania, nie generacja.
 * Realna generacja bierze listę z workshopRefsFor (obrazy faktycznie wysłane).
 */
export function workshopAnchorPromptFor(p: WorkshopProject): string {
  const character = p.character.trim();
  const style = p.style.trim();
  const opts = anchorPromptOpts(p);
  const refs: WorkshopRefSpec[] = workshopReferences(p).map((_, i) => ({
    name: workshopRefName(i),
    role: "charRef",
  }));
  return refs.length
    ? workshopAnchorFromReferencePrompt(character, style, opts, refs)
    : workshopAnchorPrompt(character, style, opts);
}

/**
 * JEDNO ŹRÓDŁO PRAWDY o referencjach projektu — normalizuje legacy `reference`
 * (skalar) do listy. Nigdy nie sięgaj po `p.reference`/`p.references` wprost.
 */
export function workshopReferences(p: WorkshopProject): WorkshopReference[] {
  if (p.references) return p.references;
  return p.reference ? [p.reference] : [];
}

/** Realny wydatek projektu: kotwica + ujęcia + miny + extras + WSZYSTKIE wersje
 *  w historii (rerolle też kosztowały — polerka #2: sumy pomijały ujęcia i historię). */
export function workshopProjectSpend(p: WorkshopProject): number {
  const gens: (WorkshopGen | null | undefined)[] = [
    p.anchor,
    ...Object.values(p.views || {}),
    ...Object.values(p.cells),
    ...Object.values(p.extras || {}),
    ...Object.values(p.bodies || {}),
    ...Object.values(p.nsfw || {}),
    ...Object.values(p.history || {}).flat(),
  ];
  // + WASTED: koszt pobrany przez providera mimo NIEPOWODZENIA (np. moderacja xAI
  //   kasuje za odrzucony obraz). Nie ma pliku obrazu, więc żyje w osobnym polu.
  return gens.reduce((s, g) => s + (g?.cost || 0), 0) + (p.wastedCost || 0);
}

/**
 * Zaksięguj koszt POBRANY mimo niepowodzenia generacji (np. xAI: obraz odrzucony
 * przez moderację, ale naliczony) — dolicza do `wastedCost` projektu, żeby spend
 * był uczciwy. Świeży odczyt → mutacja → zapis (bez await), jak inne mutatory.
 */
export function recordWorkshopWaste(slug: string, cost: number): void {
  if (!(cost > 0)) return;
  const p = readWorkshopProject(slug);
  if (!p) return;
  p.wastedCost = (p.wastedCost || 0) + cost;
  writeProject(p);
}

/** Wszystkie generacje projektu (aktywne + historia) — do statystyk czasu/spend. */
function allProjectGens(p: WorkshopProject): WorkshopGen[] {
  return [
    p.anchor,
    ...Object.values(p.views || {}),
    ...Object.values(p.cells),
    ...Object.values(p.extras || {}),
    ...Object.values(p.bodies || {}),
    ...Object.values(p.nsfw || {}),
    ...Object.values(p.history || {}).flat(),
  ].filter((g): g is WorkshopGen => Boolean(g));
}

/**
 * ESTYMATY CZASU z WŁASNEJ HISTORII (per provider) — do ETA w UI zamiast sztywnego
 * „do 24 h". Dwie miary:
 *  • live: średni czas generacji SYNC per provider (openai/openrouter/gemini) —
 *    z `gen.ms` (batch ma ms=null, więc naturalnie odpada), po ostatnich `LIVE_CAP`
 *    próbkach (świeże perf, nie zamierzchłe);
 *  • batch: średni CZAS TRWANIA paczki per provider (openai/gemini) — completedAt −
 *    createdAt gotowych batchy, po ostatnich `BATCH_CAP`.
 * Brak próbek dla providera = brak wpisu (UI spada wtedy na tekst domyślny).
 */
const LIVE_STAT_CAP = 40;
const BATCH_STAT_CAP = 12;

export interface WorkshopProviderStat {
  /** Średni czas w ms (live: per obraz; batch: całej paczki). */
  avgMs: number;
  /** Liczba próbek użytych do średniej. */
  count: number;
}
export interface WorkshopProviderStats {
  /** Sync per provider: "openai" | "openrouter" | "gemini". */
  live: Record<string, WorkshopProviderStat>;
  /** Batch per provider: "openai" | "gemini" (czas TRWANIA paczki). */
  batch: Record<string, WorkshopProviderStat>;
}

export function workshopProviderStats(): WorkshopProviderStats {
  // Zbieramy {ms, at} per provider, potem bierzemy najnowsze N i uśredniamy.
  const live = new Map<string, { ms: number; at: number }[]>();
  const batch = new Map<string, { ms: number; at: number }[]>();
  const push = (m: Map<string, { ms: number; at: number }[]>, key: string, ms: number, at: number) => {
    const arr = m.get(key) ?? [];
    arr.push({ ms, at });
    m.set(key, arr);
  };
  for (const p of listWorkshopProjects()) {
    for (const g of allProjectGens(p)) {
      if (g.ms == null || !g.provider) continue;
      if (g.provider.endsWith("-batch")) continue; // batch nie mierzy czasu per obraz
      push(live, g.provider, g.ms, g.createdAt);
    }
    for (const b of p.batches ?? []) {
      if (b.status !== "done" || !b.completedAt) continue;
      const dur = b.completedAt - b.createdAt;
      if (dur > 0) push(batch, b.provider, dur, b.completedAt);
    }
  }
  const summarize = (
    m: Map<string, { ms: number; at: number }[]>,
    cap: number,
  ): Record<string, WorkshopProviderStat> => {
    const out: Record<string, WorkshopProviderStat> = {};
    for (const [key, arr] of m) {
      const recent = arr.sort((a, b) => b.at - a.at).slice(0, cap);
      const sum = recent.reduce((s, x) => s + x.ms, 0);
      out[key] = { avgMs: Math.round(sum / recent.length), count: recent.length };
    }
    return out;
  };
  return { live: summarize(live, LIVE_STAT_CAP), batch: summarize(batch, BATCH_STAT_CAP) };
}
export function projectsDir(): string {
  return path.join(userRoleplayDir(), "workshop");
}

export function imagesDir(): string {
  return path.join(assetsDir(), "workshop");
}

const SLUG_RE = /^[a-z0-9-]+$/;

function projectPath(slug: string): string {
  if (!SLUG_RE.test(slug)) throw new Error(`Niepoprawny slug projektu: ${slug}`);
  return path.join(projectsDir(), `${slug}.json`);
}

export function workshopImageUrl(file: string): string {
  return `/api/roleplay/assets/workshop/${file}`;
}

export function readWorkshopProject(slug: string): WorkshopProject | null {
  // Niepoprawny slug = „nie znaleziono" (404 w trasach), nie wyjątek (500) —
  // projectPath rzuca tylko dla ścieżek generowanych wewnętrznie.
  if (!SLUG_RE.test(slug)) return null;
  let raw: string;
  try {
    raw = fs.readFileSync(projectPath(slug), "utf8");
  } catch {
    return null;
  }
  const p = JSON.parse(raw) as WorkshopProject;
  // Migracja LENIWA legacy `reference` (skalar) → `references` (lista): tylko w
  // pamięci, BEZ zapisu przy odczycie — plik na dysku dostanie listę przy
  // najbliższej mutacji projektu (żadnego skryptu migracyjnego).
  if (!p.references && p.reference) {
    p.references = [p.reference];
    delete p.reference;
  }
  // Migracja LENIWA nazw sprzed palety kluczy: `greenScreen`/`greenGuard` →
  // `keyScreen`/`keyGuard` (klucz był wtedy zawsze zielony — dziś niesie go
  // `keyColor`, więc „green" w nazwie flagi już nic nie znaczyło). Ta sama zasada:
  // tylko w pamięci, plik dostanie nowe nazwy przy najbliższej mutacji. MUSI iść
  // PRZED migracją `keyColor` niżej — tamta czyta już znormalizowane `keyScreen`.
  if (p.greenScreen !== undefined) {
    if (p.keyScreen === undefined) p.keyScreen = p.greenScreen;
    delete p.greenScreen;
  }
  if (p.greenGuard !== undefined) {
    if (p.keyGuard === undefined) p.keyGuard = p.greenGuard;
    delete p.greenGuard;
  }
  // Migracja LENIWA koloru klucza (brak pola = projekt sprzed palety) — też tylko
  // w pamięci, plik dostanie pole przy najbliższej mutacji. ZIELEŃ dla projektów
  // z włączoną chromą: ich kotwice SĄ wygenerowane na zieleni, a miny dziedziczą
  // jej tło — cichy przeskok na cyjan rozstroiłby wycinanie całego rodowodu
  // (prompt mówiłby „cyjan", a piksele byłyby zielone). Projekty bez chromy nie
  // mają czego chronić → domyślny cyjan, jak nowe.
  if (!workshopKeyColorOf(p.keyColor)) {
    p.keyColor = p.keyScreen ? "green" : WORKSHOP_DEFAULT_KEY_COLOR;
  }
  return p;
}

/** Zapis atomowy (tmp + rename w tym samym katalogu) — jak saveConfig. */
export function writeProject(p: WorkshopProject): void {
  fs.mkdirSync(projectsDir(), { recursive: true });
  const target = projectPath(p.slug);
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ ...p, updatedAt: Date.now() }, null, 2));
  fs.renameSync(tmp, target);
}

export function listWorkshopProjects(): WorkshopProject[] {
  let files: string[];
  try {
    files = fs.readdirSync(projectsDir());
  } catch {
    return [];
  }
  const out: WorkshopProject[] = [];
  for (const f of files) {
    if (!f.endsWith(".json")) continue;
    // Biblioteka stylów mieszka w tym samym katalogu — to NIE projekt (bez
    // wykluczenia pseudo-projekt „styles" wywalał listę 500-tką; polerka #3).
    if (f === "styles.json") continue;
    try {
      const p = readWorkshopProject(f.slice(0, -5));
      if (p) out.push(p);
    } catch {
      /* uszkodzony plik projektu nie wywala listy */
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}

/** Slug z nazwy: bez diakrytyków, [a-z0-9-]; kolizja → sufiks -2, -3… */
function slugify(name: string): string {
  const base =
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/ł/g, "l")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "postac";
  let slug = base;
  for (let i = 2; fs.existsSync(projectPath(slug)); i++) slug = `${base}-${i}`;
  return slug;
}

export function createWorkshopProject(args: {
  name: string;
  character: string;
  style: string;
}): WorkshopProject {
  const p: WorkshopProject = {
    slug: slugify(args.name),
    name: args.name,
    character: args.character,
    style: args.style,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    anchor: null,
    cells: {},
    // Klucz zapisujemy JAWNIE od pierwszej chwili: obecność pola odróżnia projekt
    // „z paletą" (cyjan) od sprzed niej (leniwa migracja → zieleń przy chromie).
    keyColor: WORKSHOP_DEFAULT_KEY_COLOR,
  };
  writeProject(p);
  return p;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function updateWorkshopProject(
  slug: string,
  patch: Partial<
    Pick<
      WorkshopProject,
      | "name"
      | "character"
      | "style"
      | "bodyDescription"
      | "keyScreen"
      | "keyGuard"
      | "keyColor"
      | "previewBg"
    >
  >,
): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  if (typeof patch.name === "string" && patch.name.trim()) p.name = patch.name.trim();
  if (typeof patch.character === "string") p.character = patch.character;
  if (typeof patch.style === "string") p.style = patch.style;
  // Opis sylwetki (strój/obuwie/budowa spoza popiersia) — edytowalny zawsze, NIE
  // część blokady chroma (dotyczy tylko dolnej części, nie tła kotwicy).
  if (typeof patch.bodyDescription === "string") p.bodyDescription = patch.bodyDescription;
  // Kolor spoza palety odrzucamy GŁOŚNO (trasa → 400): cicha podmiana na domyślny
  // dałaby prompt na innym kluczu, niż user wybrał, i wycinanie „bez powodu" by
  // siadło. `undefined` = brak zmiany (patch jest częściowy) — nie błąd.
  if (patch.keyColor !== undefined && !workshopKeyColorOf(patch.keyColor)) {
    throw new Error(`Nieznany kolor klucza: ${patch.keyColor}`);
  }
  // Ustawienia chroma (włącznik + zakaz koloru klucza + sam KOLOR) są USTALONE dla
  // wygenerowanego przodu — miny/ujęcia dziedziczą jego tło, więc przełączenie po
  // fakcie rozjechałoby ustawienie ze stanem faktycznym bazy (kotwica na starym
  // kluczu, prompt na nowym). Zmiana wymaga usunięcia przodu.
  const chromaChange =
    (typeof patch.keyScreen === "boolean" && patch.keyScreen !== Boolean(p.keyScreen)) ||
    (typeof patch.keyGuard === "boolean" && patch.keyGuard !== Boolean(p.keyGuard)) ||
    (patch.keyColor !== undefined && patch.keyColor !== workshopProjectKeyColor(p));
  if (chromaChange && p.anchor) {
    throw new Error(
      "Tło chroma-key, kolor klucza i zakaz tego koloru są ustalone dla wygenerowanego " +
        "przodu — usuń przód (×), żeby je zmienić, a potem wygeneruj bazę od nowa.",
    );
  }
  if (typeof patch.keyScreen === "boolean") p.keyScreen = patch.keyScreen;
  if (typeof patch.keyGuard === "boolean") p.keyGuard = patch.keyGuard;
  if (patch.keyColor !== undefined) p.keyColor = patch.keyColor;
  // Kolor podglądu: poprawny hex ustawia, null/niepoprawny czyści (szachownica).
  if ("previewBg" in patch) {
    p.previewBg =
      typeof patch.previewBg === "string" && HEX_COLOR_RE.test(patch.previewBg)
        ? patch.previewBg.toLowerCase()
        : null;
  }
  writeProject(p);
  return p;
}

/**
 * Ile starszych wersji trzymamy w historii per target (nadmiar: pliki kasowane).
 * UWAGA na rachunek dyskowy: wersja wycięta ciągnie ze sobą oryginał z tłem
 * (WorkshopGen.rawImage), więc jeden wpis historii = DWA pliki webp. Cap został
 * przy 8 świadomie — 81 min × 8 wersji × 2 × ~200 KB to i tak górne oszacowanie
 * dla postaci rerollowanej do oporu, a oryginały są jedyną drogą do ponownego
 * wycięcia bez płacenia za regenerację. Zbijasz cap → zbijasz też tę zdolność.
 */
export const HISTORY_CAP = 8;

export function deleteImage(file: string | null | undefined): void {
  if (!file) return;
  try {
    fs.unlinkSync(path.join(imagesDir(), file));
  } catch {
    /* brak pliku — nieistotne */
  }
}

/**
 * Kasacja OBU plików generacji: wycinka i oryginału z tłem (`rawImage`). Każde
 * miejsce, które sprząta gen, musi iść TĘDY — inaczej oryginały zostają sierotami
 * (nic ich potem nie zbierze, bo jedyny wskaźnik szedł z kasowanym wpisem).
 * Generacje sprzed trzymania oryginału mają samo `image` i przechodzą tak samo.
 */
export function deleteGenImages(g: WorkshopGen | null | undefined): void {
  if (!g) return;
  deleteImage(g.image);
  deleteImage(g.rawImage);
}

export function deleteWorkshopProject(slug: string): void {
  const p = readWorkshopProject(slug);
  if (!p) return;
  deleteGenImages(p.anchor);
  for (const ref of workshopReferences(p)) deleteImage(ref.image);
  for (const r of p.bodyReferences || []) deleteImage(r.image);
  // Obrazki-referencje póz custom (renderów w p.bodies/p.nsfw i historii sprzątają
  // pętle niżej) — obie listy: sylwetkowe i NSFW.
  for (const cp of workshopCustomPoses(p)) deleteImage(cp.reference);
  for (const cp of workshopNsfwCustomPoses(p)) deleteImage(cp.reference);
  for (const view of Object.values(p.views || {})) deleteGenImages(view);
  for (const cell of Object.values(p.cells)) deleteGenImages(cell);
  for (const extra of Object.values(p.extras || {})) deleteGenImages(extra);
  for (const b of Object.values(p.bodies || {})) deleteGenImages(b);
  for (const n of Object.values(p.nsfw || {})) deleteGenImages(n);
  // Historia wszystkich targetów — pliki starszych wersji też sprzątamy.
  for (const list of Object.values(p.history || {})) {
    for (const g of list) deleteGenImages(g);
  }
  try {
    fs.unlinkSync(projectPath(slug));
  } catch {
    /* już nie istnieje */
  }
}
/**
 * JEDNO ŹRÓDŁO PRAWDY o referencjach sylwetki — prosta lista (pole nowe, brak legacy
 * skalara do normalizacji). Pusto/brak = sylwetka z samej kotwicy + opisu.
 */
export function workshopBodyReferences(p: WorkshopProject): WorkshopReference[] {
  return p.bodyReferences ?? [];
}
/** JEDNO ŹRÓDŁO PRAWDY o pozach custom projektu — prosta lista (pole nowe, brak
 *  legacy do normalizacji). Pusto/brak = projekt bez póz custom. */
export function workshopCustomPoses(p: WorkshopProject): WorkshopCustomPose[] {
  return p.customPoses ?? [];
}
/** JEDNO ŹRÓDŁO PRAWDY o własnych pozach SEKCJI NSFW (id „nsfw_pose_custom_*").
 *  Osobna lista od `customPoses` — inny bucket renderu i inna bramka modeli. */
export function workshopNsfwCustomPoses(p: WorkshopProject): WorkshopCustomPose[] {
  return p.nsfwCustomPoses ?? [];
}
