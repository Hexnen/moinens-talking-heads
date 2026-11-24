import { runWithUser } from "../userContext.js";
import {
  generateWorkshopImage,
  recordWorkshopWaste,
  type WorkshopAnchorQuality,
  type WorkshopModel,
  type WorkshopSyncProvider,
} from "./workshop.js";
import { runWorkshopEdit } from "./workshopEdit.js";

/**
 * KOLEJKA warsztatu portretów — FIFO per user, jak kolejka malarza
 * (painterQueue), ale prostsza: joby to zwykłe async-funkcje (bez guardu
 * studia/agenta), więc pompa może trzymać kilka generacji NARAZ (batch 81 min
 * sekwencyjnie trwałby kilkanaście minut). Kolejka żyje w pamięci procesu
 * (restart/hot-reload czyści — akceptowalne, wyniki i koszty są w projekcie).
 * Pompa działa poza żądaniem HTTP → kontekst usera ustawiany JAWNIE (runWithUser).
 */

/** Ile generacji jednego usera naraz (ostrożnie wobec limitów OpenRoutera). */
const CONCURRENCY = 3;

export interface WorkshopJob {
  id: number;
  userId: number;
  slug: string;
  /** "anchor" albo id miny (np. "smile_2"). */
  target: string;
  model: WorkshopModel;
  /** Wybrany provider sync (tryb „teraz") — część klucza dedupe (zmiana → nowy job). */
  provider: WorkshopSyncProvider;
  /** Jakość przodu GPT (tylko target "anchor") — też w kluczu dedupe. */
  anchorQuality?: WorkshopAnchorQuality;
  /**
   * EDYCJA OBRAZU: id specyfikacji (instrukcja usera + maska) w workshopEditQueue.
   * Sama liczba, NIGDY treść — `toDTO` oddaje cały job do odpowiedzi HTTP przy
   * każdym cyklu pollingu, więc base64 maski wracałby do przeglądarki bez końca.
   * Brak pola = zwykła generacja z katalogu.
   */
  editId?: number;
  status: "pending" | "running" | "done" | "error";
  error: string | null;
  cost: number | null;
  ms: number | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
}

let nextId = 1;
/** Wszystkie joby (wszyscy userzy) — filtrowane per user przy odczycie. */
const jobs: WorkshopJob[] = [];
/** Liczba działających jobów per user (sloty pompy). */
const running = new Map<number, number>();

const KEEP_FINISHED = 80;
const FINISHED_TTL_MS = 15 * 60 * 1000;

/** Sprzątanie starych ukończonych jobów usera (przy odczycie i enqueue). */
function gc(userId: number): void {
  const now = Date.now();
  const finished = jobs.filter(
    (j) => j.userId === userId && (j.status === "done" || j.status === "error"),
  );
  const drop = new Set(
    finished
      .filter((j) => now - (j.finishedAt || j.createdAt) > FINISHED_TTL_MS)
      .concat(finished.slice(0, Math.max(0, finished.length - KEEP_FINISHED))),
  );
  if (drop.size) {
    for (let i = jobs.length - 1; i >= 0; i--) if (drop.has(jobs[i])) jobs.splice(i, 1);
  }
}

/** Pompa: dopełnia sloty usera pending-jobami; każdy ukończony job woła ją znowu. */
function pump(userId: number): void {
  for (;;) {
    if ((running.get(userId) || 0) >= CONCURRENCY) return;
    const job = jobs.find((j) => j.userId === userId && j.status === "pending");
    if (!job) return;
    job.status = "running";
    job.startedAt = Date.now();
    running.set(userId, (running.get(userId) || 0) + 1);
    void runWithUser({ userId }, () =>
      // Job edycji (editId) idzie do runWorkshopEdit — inny prompt i jedna
      // referencja (aktualny obraz komórki), reszta mechaniki (zapis, historia,
      // koszt) jest wspólna.
      job.editId != null
        ? runWorkshopEdit(job.editId)
        : generateWorkshopImage({
            slug: job.slug,
            target: job.target,
            model: job.model,
            provider: job.provider,
            anchorQuality: job.anchorQuality,
          }),
    )
      .then((r) => {
        job.status = "done";
        job.cost = r.cost;
        job.ms = r.ms;
      })
      .catch((e: any) => {
        job.status = "error";
        job.error = String(e?.message ?? e);
        // Koszt POBRANY mimo błędu (np. xAI moderacja): pokaż na jobie i zaksięguj
        // w spend projektu (wastedCost) — płacone, więc nie może zniknąć z ewidencji.
        const charged = Number(e?.chargedCost);
        if (isFinite(charged) && charged > 0) {
          job.cost = charged;
          try {
            recordWorkshopWaste(job.slug, charged);
          } catch {
            /* best-effort: brak zapisu nie może zablokować kolejki */
          }
        }
        console.warn(`[roleplay] kolejka warsztatu: job #${job.id} padł:`, job.error);
      })
      .finally(() => {
        job.finishedAt = Date.now();
        running.set(userId, Math.max(0, (running.get(userId) || 1) - 1));
        pump(userId);
      });
  }
}

/**
 * Dodaje zadanie generacji. Duplikat (ten sam projekt+target+MODEL+PROVIDER już
 * pending/running) NIE jest dokładany drugi raz — podwójny klik i nachodzące batche
 * zwracają istniejący job. Model ORAZ provider są częścią klucza dedupe: user, który
 * zmienił model albo providera i klika ponownie, ma dostać nową generację, nie stary
 * job po cichu (audyt: dedupe bez modelu przypisywał wynik/koszt złemu modelowi;
 * analogicznie provider). Oczekujący job na starym wariancie zostaje w kolejce —
 * nadpisanie robi frontowe „nadpisz" (anuluj + nowy).
 */
export function enqueueWorkshop(args: {
  userId: number;
  slug: string;
  target: string;
  model: WorkshopModel;
  provider: WorkshopSyncProvider;
  anchorQuality?: WorkshopAnchorQuality;
  /** Edycja obrazu — id specyfikacji z workshopEditQueue (patrz WorkshopJob.editId). */
  editId?: number;
}): WorkshopJob {
  gc(args.userId);
  // EDYCJA NIE PODLEGA DEDUPE: klucz (target+model+provider) jest identyczny dla
  // dwóch RÓŻNYCH edycji tej samej komórki, więc druga instrukcja zostałaby cicho
  // zjedzona i user dostałby wynik pierwszej. Podwójny klik blokuje 409 na trasie
  // (komórka z aktywnym jobem) i `busy` w modalu.
  const dup = args.editId != null ? undefined : jobs.find(
    (j) =>
      j.userId === args.userId &&
      j.slug === args.slug &&
      j.target === args.target &&
      j.model === args.model &&
      j.provider === args.provider &&
      j.anchorQuality === args.anchorQuality &&
      (j.status === "pending" || j.status === "running"),
  );
  if (dup) return dup;
  const job: WorkshopJob = {
    id: nextId++,
    userId: args.userId,
    slug: args.slug,
    target: args.target,
    model: args.model,
    provider: args.provider,
    anchorQuality: args.anchorQuality,
    editId: args.editId,
    status: "pending",
    error: null,
    cost: null,
    ms: null,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
  };
  jobs.push(job);
  pump(args.userId);
  return job;
}

/** Kształt joba dla API (bez userId). */
export type WorkshopJobDTO = Omit<WorkshopJob, "userId">;

function toDTO(j: WorkshopJob): WorkshopJobDTO {
  const { userId: _u, ...dto } = j;
  return dto;
}

export function listWorkshopQueue(userId: number, slug?: string): WorkshopJobDTO[] {
  gc(userId);
  return jobs
    .filter((j) => j.userId === userId && (!slug || j.slug === slug))
    .map(toDTO)
    .sort((x, y) => y.createdAt - x.createdAt);
}

/** Anuluj job OCZEKUJĄCY (running dokończy się sam — fetch nie jest przerywany). */
export function cancelWorkshopJob(userId: number, id: number): boolean {
  const idx = jobs.findIndex((j) => j.userId === userId && j.id === id && j.status === "pending");
  if (idx < 0) return false;
  jobs.splice(idx, 1);
  return true;
}

/** Anuluj wszystkie oczekujące joby usera (opcjonalnie tylko jednego projektu). */
export function cancelPendingWorkshopJobs(userId: number, slug?: string): number {
  let n = 0;
  for (let i = jobs.length - 1; i >= 0; i--) {
    const j = jobs[i];
    if (j.userId === userId && j.status === "pending" && (!slug || j.slug === slug)) {
      jobs.splice(i, 1);
      n++;
    }
  }
  return n;
}
