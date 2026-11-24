import type { WorkshopAnchorQuality, WorkshopModel, WorkshopSyncProvider } from "./workshopModels.js";

/**
 * REJESTR SPECYFIKACJI EDYCJI — prompt usera i bajty maski trzymane POZA jobem
 * kolejki. To nie jest ozdobna warstwa: `listWorkshopQueue` serializuje CAŁE joby
 * do odpowiedzi HTTP (toDTO zdejmuje tylko userId), więc maska w jobie oznaczałaby
 * megabajty base64 w każdym cyklu pollingu UI. Job niesie wyłącznie `editId`.
 *
 * Żywotność jak kolejki — pamięć procesu (restart/hot-reload czyści; wyniki i
 * koszty i tak są w projekcie). Specyfikacja jest ZUŻYWANA przy starcie wykonania
 * (`takeWorkshopEditSpec` usuwa wpis), a sweep sprząta te, których job anulowano
 * przed startem — `cancelWorkshopJob` wycina job ze splice'em, bez żadnego haka.
 */
export interface WorkshopEditSpec {
  slug: string;
  target: string;
  model: WorkshopModel;
  provider: WorkshopSyncProvider;
  /** Instrukcja zmiany od usera (już przycięta i zwalidowana przez trasę). */
  instruction: string;
  /** Maska PNG dopasowana do obrazu źródłowego; null = edycja całego obrazu. */
  mask: Buffer | null;
  /** Jakość GPT dla targetu "anchor" (jak w generacji); puste = high. */
  anchorQuality?: WorkshopAnchorQuality;
  createdAt: number;
}

/** Po ilu minutach porzucona specyfikacja (job anulowany przed startem) znika. */
const SPEC_TTL_MS = 30 * 60 * 1000;

let nextEditId = 1;
const specs = new Map<number, WorkshopEditSpec>();

function sweep(): void {
  const now = Date.now();
  for (const [id, spec] of specs) {
    if (now - spec.createdAt > SPEC_TTL_MS) specs.delete(id);
  }
}

/** Zapamiętaj specyfikację edycji; zwraca id do wpisania w job kolejki. */
export function registerWorkshopEdit(spec: Omit<WorkshopEditSpec, "createdAt">): number {
  sweep();
  const id = nextEditId++;
  specs.set(id, { ...spec, createdAt: Date.now() });
  return id;
}

/** Pobierz i USUŃ specyfikację (jednorazowa — job wykonuje się raz). */
export function takeWorkshopEditSpec(id: number): WorkshopEditSpec | null {
  const spec = specs.get(id) ?? null;
  if (spec) specs.delete(id);
  return spec;
}
