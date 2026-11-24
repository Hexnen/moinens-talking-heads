import fs from "node:fs";
import path from "node:path";
import { assetsDir } from "./config.js";
import {
  LIBRARY,
  normalizeRel,
  readFile,
  rootRelOf,
  writeFile,
  deleteFile,
  type Scope,
} from "./store.js";
import { kindOfStatePath, type PainterKind } from "./painterKinds.js";

/**
 * Rejestr twarzy postaci — plik `characters/<slug>.faces.md` PRZY KARCIE:
 *   • karta z linkiem do biblioteki (frontmatter `base:`) → rejestr w scope library
 *     (współdzielony przez wszystkie światy, w których żyje instancja tej karty),
 *   • karta stworzona w świecie (bez `base:`) → rejestr w scope tego świata.
 *
 * Rejestr żyje WYŁĄCZNIE przez store.readFile/writeFile (wersjonowanie + izolacja
 * per-user). Format jest tolerancyjny (patrz parseFaces): nagłówek `## ścieżka/stanu`
 * koduje drzewo stanów (base = poziom 0, base/neutral = 1, base/neutral/x = 2…),
 * mogą istnieć alternatywne korzenie `base_<wariant>`. KAŻDY stan przechowuje pełny
 * prompt użyty przy generacji — to zarazem „opis obrazka" dla przyszłych kompozycji.
 */

/** Pojedynczy stan twarzy w rejestrze. */
export interface FaceStateEntry {
  path: string; // "base/neutral"
  name: string; // ostatni segment: "neutral" (dla korzenia == cała ścieżka)
  level: number; // liczba segmentów - 1 (base = 0)
  image: string; // nazwa pliku w assets/faces (bez ścieżki)
  sources: string[]; // ścieżki stanów-źródeł kompozycji
  createdAt: string | null;
  prompt: string; // pełny prompt generacji (albo "(skadrowane przez użytkownika)")
  provider: string | null; // provider obrazkowy generacji (null dla starych/wgranych wpisów)
  model: string | null; // model obrazkowy generacji (AIR runware / OR model id; null jw.)
  subjectType: string | null; // podmiot generacji (male/female/child/animal) — do rerollu bez agenta; null dla starych wpisów
}

export interface FacesRegistry {
  name: string; // nazwa wyświetlana postaci (nagłówek "# Twarze: …")
  states: FaceStateEntry[];
}

/** Segment ścieżki stanu: małe litery/cyfry/podkreślenie. */
const STATE_SEGMENT = /^[a-z0-9_]+$/;

/** Waliduj ścieżkę stanu (segmenty rozdzielone "/"). Zwraca liczbę poziomów. */
export function validateStatePath(statePath: string): number {
  const segs = String(statePath).split("/").filter(Boolean);
  if (!segs.length) throw new Error("Pusta ścieżka stanu.");
  for (const s of segs) {
    if (!STATE_SEGMENT.test(s)) {
      throw new Error(`Niepoprawny segment ścieżki stanu "${s}" (dozwolone: a-z 0-9 _).`);
    }
  }
  return segs.length - 1;
}

/** Czy string jest poprawną ścieżką stanu (segmenty a-z0-9_ rozdzielone "/")? Bez rzucania —
 *  używane przy parsowaniu, by odróżnić realny nagłówek `## <stan>` od linii treści promptu. */
function isStatePath(s: string): boolean {
  const segs = String(s).split("/").filter(Boolean);
  return segs.length > 0 && segs.every((seg) => STATE_SEGMENT.test(seg));
}

function levelOf(statePath: string): number {
  return String(statePath).split("/").filter(Boolean).length - 1;
}

function nameOf(statePath: string): string {
  const segs = String(statePath).split("/").filter(Boolean);
  return segs[segs.length - 1] || statePath;
}

// --- Parse / serialize -------------------------------------------------------

/**
 * Escape linii CIAŁA promptu, by przy serializacji NIGDY nie zaczynała się od „## ".
 * Markdownowy nagłówek w treści promptu (np. „## notes") mylił się z granicą stanu
 * (`## <ścieżka>`) i rozcinał rejestr na fałszywy stan. Doklejamy jeden wiodący „\" przed
 * sekwencją `(\*)##`; unescapePromptLine zdejmuje dokładnie jeden „\" → round-trip 1:1
 * (także dla treści, która NAPRAWDĘ zaczyna się od „\##"). Linie bez „##" na początku
 * są nietknięte, więc istniejące (poprawne) prompty serializują się bez zmian.
 */
function escapePromptLine(line: string): string {
  return /^\\*##/.test(line) ? "\\" + line : line;
}
function unescapePromptLine(line: string): string {
  return /^\\+##/.test(line) ? line.slice(1) : line;
}

/** Parser tolerancyjny: sekcje `## ścieżka`, pola `- klucz: wartość`, prompt = od
 *  linii `prompt:` do końca sekcji (może być wielowierszowy). */
export function parseFaces(content: string): FacesRegistry {
  const lines = String(content).split(/\r?\n/);
  let name = "";
  const states: FaceStateEntry[] = [];
  let cur: (FaceStateEntry & { _promptLines: string[] }) | null = null;
  let inPrompt = false;

  const finalize = () => {
    if (!cur) return;
    const { _promptLines, ...rest } = cur;
    rest.prompt = _promptLines.map(unescapePromptLine).join("\n").trim();
    states.push(rest);
    cur = null;
    inPrompt = false;
  };

  for (const raw of lines) {
    const line = raw;
    const h2 = /^##\s+(.+?)\s*$/.exec(line);
    // Ciało promptu czytamy DOSŁOWNIE aż do REALNEJ granicy stanu — zanim potraktujemy
    // linię jako nagłówek. Realną granicą jest tylko `## <ścieżka-stanu>` (segmenty a-z0-9_
    // rozdzielone „/"). Linia promptu zaczynająca się od „## " (markdownowy nagłówek w
    // treści promptu) NIE jest ścieżką stanu → zostaje treścią promptu, zamiast błędnie
    // otwierać nowy stan (korupcja rejestru).
    if (cur && inPrompt && !(h2 && isStatePath(h2[1].trim()))) {
      cur._promptLines.push(line);
      continue;
    }
    const h1 = /^#\s+Twarze:\s*(.+?)\s*$/i.exec(line);
    if (h1 && !cur) {
      name = h1[1].trim();
      continue;
    }
    if (h2) {
      finalize();
      const p = h2[1].trim();
      cur = {
        path: p,
        name: nameOf(p),
        level: levelOf(p),
        image: "",
        sources: [],
        createdAt: null,
        prompt: "",
        provider: null,
        model: null,
        subjectType: null,
        _promptLines: [],
      };
      continue;
    }
    if (!cur) continue;
    const field =
      /^\s*-?\s*(obraz|źródła|zrodla|źródło|zrodlo|utworzono|prompt|provider|model|podmiot)\s*:\s*(.*)$/i.exec(
        line,
      );
    if (!field) continue;
    const key = field[1].toLowerCase();
    const val = field[2].trim();
    if (key === "obraz") cur.image = val;
    else if (key === "utworzono") cur.createdAt = val || null;
    else if (key === "provider") cur.provider = val || null;
    else if (key === "model") cur.model = val || null;
    else if (key === "podmiot") cur.subjectType = val || null;
    else if (key.startsWith("źród") || key.startsWith("zrod")) {
      cur.sources = val
        .split(/[,\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (key === "prompt") {
      inPrompt = true;
      if (val) cur._promptLines.push(val);
    }
  }
  finalize();
  return { name, states };
}

export function serializeFaces(reg: FacesRegistry): string {
  // Sortuj po ścieżce: korzeń przed potomkami, spójny, deterministyczny plik.
  const states = [...reg.states].sort((a, b) => a.path.localeCompare(b.path));
  const parts: string[] = [`# Twarze: ${reg.name || "postać"}`, ""];
  for (const s of states) {
    parts.push(`## ${s.path}`);
    parts.push(`- obraz: ${s.image}`);
    if (s.sources.length) parts.push(`- źródła: ${s.sources.join(", ")}`);
    if (s.createdAt) parts.push(`- utworzono: ${s.createdAt}`);
    // Atrybucja generacji — TYLKO gdy niepusta (stare wpisy serializują się bez zmian).
    // Emitowane PRZED promptem: po `- prompt:` parser czyta wszystko dosłownie jako ciało promptu.
    if (s.provider) parts.push(`- provider: ${s.provider}`);
    if (s.model) parts.push(`- model: ${s.model}`);
    // Podmiot generacji (male/female/child/animal) — do rerollu bez agenta. TYLKO gdy niepusty
    // (stare wpisy bez zmian) i PRZED `- prompt:` (po prompt: parser czyta wszystko dosłownie).
    if (s.subjectType) parts.push(`- podmiot: ${s.subjectType}`);
    // Escape per linia — wieloliniowy prompt nie może wyemitować surowego „## " (granica stanu).
    const promptOut = (s.prompt || "").split("\n").map(escapePromptLine).join("\n");
    parts.push(`- prompt: ${promptOut}`);
    parts.push("");
  }
  return parts.join("\n").trimEnd() + "\n";
}

// --- Rozwiązanie zakresu / odczyt --------------------------------------------

function slugOfCharRel(characterRel: string): string {
  return normalizeRel(characterRel)
    .replace(/^characters\//, "")
    .replace(/\.faces\.md$/, "")
    .replace(/\.md$/, "");
}

function facesRelForSlug(slug: string): string {
  return `characters/${slug}.faces.md`;
}

export interface FacesLocation {
  scope: Scope;
  charRel: string; // "characters/<slug>.faces.md"
  registryPath: string; // pełna ścieżka (rp_file_versions), np. "library/characters/alice.faces.md"
}

/**
 * Rejestr twarzy dla karty postaci: podąża za frontmatter `base:` do biblioteki
 * (provenance). Karta biblioteczna → rejestr w library. Karta świata z `base:` →
 * rejestr przy karcie bibliotecznej. Karta świata bez `base:` → rejestr w świecie.
 */
export function resolveFacesScope(scope: Scope, characterRel: string): FacesLocation {
  const rel = normalizeRel(characterRel);
  const build = (regScope: Scope, slug: string): FacesLocation => {
    const charRel = facesRelForSlug(slug);
    return { scope: regScope, charRel, registryPath: `${rootRelOf(regScope)}/${charRel}` };
  };
  if (scope.type === "library") return build(LIBRARY, slugOfCharRel(rel));
  let base: unknown;
  try {
    base = readFile(scope, rel)?.frontmatter?.base;
  } catch {
    base = undefined;
  }
  if (typeof base === "string" && /^library\/characters\/.+\.md$/.test(base)) {
    const slug = base.replace(/^library\/characters\//, "").replace(/\.md$/, "");
    return build(LIBRARY, slug);
  }
  return build(scope, slugOfCharRel(rel));
}

export function readFacesRegistry(scope: Scope, charRel: string): FacesRegistry | null {
  let f;
  try {
    f = readFile(scope, charRel);
  } catch {
    f = null;
  }
  if (!f) return null;
  return parseFaces(f.content);
}

/** Stan po ścieżce (lub undefined). */
export function findState(reg: FacesRegistry, statePath: string): FaceStateEntry | undefined {
  return reg.states.find((s) => s.path === statePath);
}

// --- Obrazki -----------------------------------------------------------------

export function faceImageUrl(file: string): string {
  return `/api/roleplay/assets/faces/${file}`;
}

/** Płaska nazwa pliku obrazka (slug.ext) — spójna z trasą serwującą /assets/:folder/:file
 *  (src/routes/roleplay/config.ts). Broni faceImageAbs/readFaceImage przed path traversal:
 *  st.image pochodzi z user-zapisywalnego rejestru .faces.md, więc „../../../etc/passwd"
 *  wskazywałby poza assets/faces (cudze dane, DB, klucze). */
const FACE_FILE_RE = /^[a-z0-9-]+\.(png|webp|jpg|gif)$/i;

function faceImageAbs(file: string): string {
  if (!FACE_FILE_RE.test(file)) {
    throw new Error(`Niepoprawna nazwa pliku obrazka twarzy: "${file}".`);
  }
  return path.join(assetsDir(), "faces", file);
}

export function readFaceImage(file: string): Buffer {
  return fs.readFileSync(faceImageAbs(file));
}

/** Slugifikacja stanu na nazwę pliku: "/" → "--", "_" → "-" (regex serwowania to [a-z0-9-]+). */
function stateFileSlug(statePath: string): string {
  return statePath.replace(/\//g, "--").replace(/_/g, "-");
}

/** Wolna nazwa pliku obrazka (kolizja → sufiks -2, -3…). */
function uniqueFaceFile(charSlug: string, statePath: string): string {
  // Slug postaci normalizujemy TAK SAMO jak segment stanu ("_" → "-"), by nazwa pliku NIGDY
  // nie zawierała podkreślenia. Slug postaci z „_" (GM/legacy, np. „old_holt" — patrz
  // store.ts nameFromSlug) inaczej dawał „old_holt--…", co wywalało FACE_FILE_RE oraz trasę
  // serwowania assetów ([a-z0-9-] w config.ts) → trwała awaria generacji twarzy i podwójne
  // naliczanie kosztu obrazka (koszt liczony przed addFaceState w painter.ts).
  const charPart = charSlug.replace(/_/g, "-");
  const base = `${charPart}--${stateFileSlug(statePath)}`;
  let file = `${base}.png`;
  let i = 2;
  while (fs.existsSync(faceImageAbs(file))) file = `${base}-${i++}.png`;
  return file;
}

// --- Mutacje rejestru --------------------------------------------------------

export interface AddFaceStateParams {
  scope: Scope;
  charRel: string; // "characters/<slug>.faces.md"
  statePath: string; // "base" | "base/angry" | "base_ponytail/surprised"
  imageBuffer: Buffer;
  prompt: string;
  sources?: string[]; // ścieżki stanów-źródeł (istniejące, poziom ≤ 2, maks 3)
  /** Nazwa wyświetlana (nagłówek), gdy rejestr powstaje od zera. */
  characterName?: string;
  author?: "agent" | "user" | "system";
  /** Atrybucja generacji — provider obrazkowy (pomiń dla wgrań/kadrów usera). */
  provider?: string;
  /** Atrybucja generacji — model obrazkowy (AIR runware / OR model id). */
  model?: string;
  /** Podmiot generacji (male/female/child/animal) — zapisywany do rerollu bez agenta. */
  subjectType?: string;
}

/**
 * Dopisuje/aktualizuje stan: zapisuje obrazek do assets/faces i wpis w rejestrze
 * (z PEŁNYM promptem). Waliduje ścieżkę stanu i źródła (istnieją, poziom ≤ 2, maks 3).
 */
export function addFaceState(p: AddFaceStateParams): { statePath: string; image: string; url: string } {
  validateStatePath(p.statePath);
  const sources = p.sources || [];
  if (sources.length > 3) throw new Error("Za dużo źródeł — maksymalnie 3.");
  const reg = readFacesRegistry(p.scope, p.charRel) || {
    name: p.characterName || slugOfCharRel(p.charRel),
    states: [],
  };
  if (p.characterName && !reg.name) reg.name = p.characterName;
  // Źródła muszą istnieć w rejestrze i pochodzić z poziomów 0–2 (głębsze są zbyt
  // zniekształcone przy kompozycji obrazka).
  for (const src of sources) {
    const st = findState(reg, src);
    if (!st) throw new Error(`Źródło "${src}" nie istnieje w rejestrze twarzy.`);
    if (st.level > 2) throw new Error(`Źródło "${src}" jest za głębokie (poziom ${st.level} > 2).`);
  }
  const charSlug = slugOfCharRel(p.charRel);
  const file = uniqueFaceFile(charSlug, p.statePath);
  const dir = path.join(assetsDir(), "faces");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(faceImageAbs(file), p.imageBuffer);

  const entry: FaceStateEntry = {
    path: p.statePath,
    name: nameOf(p.statePath),
    level: levelOf(p.statePath),
    image: file,
    sources,
    createdAt: new Date().toISOString(),
    prompt: p.prompt,
    provider: p.provider || null,
    model: p.model || null,
    subjectType: p.subjectType || null,
  };
  const idx = reg.states.findIndex((s) => s.path === p.statePath);
  if (idx >= 0) reg.states[idx] = entry;
  else reg.states.push(entry);

  writeFile(p.scope, p.charRel, serializeFaces(reg), {
    summary: `twarz: ${p.statePath}`,
    author: p.author || "agent",
  });
  return { statePath: p.statePath, image: file, url: faceImageUrl(file) };
}

/**
 * Usuwa stan wraz ze zstępnymi (obrazków z dysku NIE kasuje — tylko wpisy).
 * Broni przed osieroceniem rejestru: nie pozwala zostawić stanów bez żadnego
 * korzenia (poziom 0). Gdy po usunięciu nic nie zostaje — kasuje cały plik.
 */
export function deleteFaceState(p: {
  scope: Scope;
  charRel: string;
  statePath: string;
  author?: "agent" | "user" | "system";
}): FacesRegistry {
  const reg = readFacesRegistry(p.scope, p.charRel);
  if (!reg) throw new Error("Rejestr twarzy nie istnieje.");
  const prefix = `${p.statePath}/`;
  const toDelete = reg.states.filter((s) => s.path === p.statePath || s.path.startsWith(prefix));
  if (!toDelete.length) throw new Error(`Nie ma stanu "${p.statePath}" w rejestrze.`);
  const remaining = reg.states.filter((s) => !toDelete.includes(s));
  if (remaining.length && !remaining.some((s) => s.level === 0)) {
    throw new Error("Nie można usunąć ostatniego korzenia base, gdy istnieją inne stany.");
  }
  if (!remaining.length) {
    deleteFile(p.scope, p.charRel, { summary: `usunięcie rejestru twarzy`, author: p.author || "user" });
    return { name: reg.name, states: [] };
  }
  const next: FacesRegistry = { name: reg.name, states: remaining };
  writeFile(p.scope, p.charRel, serializeFaces(next), {
    summary: `usunięcie twarzy: ${p.statePath}`,
    author: p.author || "user",
  });
  return next;
}

/** Kształt stanu dla API (image jako URL; kind wynika z korzenia ścieżki). */
export interface FaceStateDTO {
  path: string;
  name: string;
  level: number;
  /** Rodzaj generacji (painterKinds) — pochodna korzenia ścieżki (base→face, body→body…). */
  kind: PainterKind;
  image: string;
  prompt: string;
  sources: string[];
  createdAt: string | null;
  /** Atrybucja generacji — provider obrazkowy (null dla starych/wgranych wpisów). */
  provider: string | null;
  /** Atrybucja generacji — model obrazkowy (AIR runware / OR model id; null jw.). */
  model: string | null;
  /** Podmiot generacji (male/female/child/animal; null dla starych/wgranych wpisów). */
  subjectType: string | null;
}

export function registryToStates(reg: FacesRegistry): FaceStateDTO[] {
  return [...reg.states]
    .sort((a, b) => a.path.localeCompare(b.path))
    .map((s) => ({
      path: s.path,
      name: s.name,
      level: s.level,
      kind: kindOfStatePath(s.path),
      image: faceImageUrl(s.image),
      prompt: s.prompt,
      sources: s.sources,
      createdAt: s.createdAt,
      provider: s.provider,
      model: s.model,
      subjectType: s.subjectType,
    }));
}
