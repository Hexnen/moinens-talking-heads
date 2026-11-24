import {
  isAnchorViewTarget,
  isBodyTarget,
  isExtraTarget,
  isStripTarget,
  isStyleBoardTarget,
  isVttTokenTarget,
} from "./workshopCatalog.js";
import type { WorkshopGen, WorkshopProject } from "./workshopTypes.js";

/**
 * Sekcja NSFW rozpoznawana LOKALNIE po prefiksie — jedyny predykat targetu, którego
 * NIE importujemy z katalogu. Powód czysto praktyczny: sekcja NSFW jest świeża i w
 * trakcie refaktoru wędruje między modułami katalogu, a ten plik nie może się od
 * tego wysypywać. Definicja jest dosłowną kopią `isNsfwTarget` (workshopCatalog/
 * nsfw.ts): prefiks „nsfw_" jest wyłączny — żadna inna rodzina targetów go nie ma.
 */
function isNsfwTarget(id: string): boolean {
  return id.startsWith("nsfw_");
}

/**
 * ODCZYT aktywnej generacji DOWOLNEGO targetu — jedno miejsce zamiast drabinki
 * ifów rozsianej po module (workshopResult.ts, workshopVersions.ts,
 * workshopLineage.ts mają dziś własne kopie). ŚWIADOMIE tylko DO ODCZYTU i tylko
 * dla nowej ścieżki edycji: refaktor całej bazy leci równolegle, więc NIE
 * przepinamy tu istniejących call-site'ów — to byłby konflikt merge za darmo.
 * Kolejność testów MUSI odpowiadać zapisowi w storeWorkshopResult (extras przed
 * body, nsfw przed miny), inaczej edycja czytałaby z innego kubełka niż zapis.
 */
export function activeWorkshopGen(p: WorkshopProject, target: string): WorkshopGen | null {
  if (target === "anchor") return p.anchor ?? null;
  if (isAnchorViewTarget(target)) return p.views?.[target] ?? null;
  if (isExtraTarget(target)) return p.extras?.[target] ?? null;
  if (isBodyTarget(target)) return p.bodies?.[target] ?? null;
  if (isNsfwTarget(target)) return p.nsfw?.[target] ?? null;
  return p.cells?.[target] ?? null;
}

/**
 * RODZINA targetu — determinuje KADR wyjścia i STAWKĘ kosztu. To ta sama decyzja,
 * którą generateWorkshopImage podejmuje inline przy gptSize/nanoAspect; edycja
 * potrzebuje jej jako wartości (kadr MUSI zostać taki sam jak przy generacji,
 * inaczej wynik edycji nie pasowałby do reszty zestawu).
 */
export type WorkshopTargetKind =
  | "anchor"
  | "view"
  | "board"
  | "token"
  | "strip"
  | "body"
  | "nsfw"
  | "expression";

export function workshopTargetKind(target: string): WorkshopTargetKind {
  if (target === "anchor") return "anchor";
  if (isAnchorViewTarget(target)) return "view";
  if (isStyleBoardTarget(target)) return "board";
  if (isVttTokenTarget(target)) return "token";
  if (isStripTarget(target)) return "strip";
  if (isBodyTarget(target)) return "body";
  if (isNsfwTarget(target)) return "nsfw";
  return "expression";
}

/** Rozmiar dla OpenAI (gpt) per rodzina — token 1:1, pasek/plansza 3:2, reszta 2:3. */
export function workshopGptSizeOf(kind: WorkshopTargetKind): "1024x1024" | "1536x1024" | "1024x1536" {
  if (kind === "token") return "1024x1024";
  if (kind === "strip" || kind === "board") return "1536x1024";
  return "1024x1536";
}

/** Aspekt dla dróg Gemini/OpenRouter/xAI — odpowiednik workshopGptSizeOf. */
export function workshopAspectOf(kind: WorkshopTargetKind): "1:1" | "3:2" | "2:3" {
  if (kind === "token") return "1:1";
  if (kind === "strip" || kind === "board") return "3:2";
  return "2:3";
}

/**
 * Klucz stawki w WORKSHOP_COST_ESTIMATES per rodzina. „view" i „nsfw" nie mają
 * własnych stawek u wszystkich modeli (nsfw tylko grok), więc schodzą na
 * expression/body — dokładnie jak liczy to dziś UI.
 */
export function workshopEstimateKeyOf(kind: WorkshopTargetKind): string {
  switch (kind) {
    case "anchor":
      return "anchor";
    case "view":
      return "expression";
    case "board":
      return "board";
    case "token":
      return "token";
    case "strip":
      return "strip";
    case "body":
    case "nsfw":
      return "body";
    default:
      return "expression";
  }
}
