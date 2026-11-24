import { runWithUser } from "../userContext.js";
import {
  directGenerateFaceState,
  isStudioRunning,
  rerollFaceState,
  runPainterStudio,
  type PainterSettings,
} from "./painter.js";
import type { SubjectType } from "./config.js";
import type { PainterKind } from "./painterKinds.js";
import type { Scope } from "./store.js";

/**
 * KOLEJKA generacji malarza (zakładka Malarz): zamiast 409 „studio już generuje"
 * zadania (przebiegi agenta i rerolle) ustawiają się w kolejkę FIFO PER USER i
 * wykonują sekwencyjnie. Kolejka żyje w pamięci procesu (restart/hot-reload ją
 * czyści — akceptowalne dla apki 1–3 userów; telemetria przebiegów i tak jest w DB).
 *
 * Wykonanie NIE refaktoruje painter.ts: pompa odpala istniejące fire-and-forget
 * (runPainterStudio / rerollFaceState) i czeka na zwolnienie guardu studia
 * (isStudioRunning per registryPath) — to ten sam sygnał, którym żyje polling UI.
 * Pompa działa poza żądaniem HTTP, więc kontekst usera ustawiamy JAWNIE
 * (runWithUser) — ALS z żądania enqueue NIE może przeciekać na cudze joby.
 */

export interface PainterQueueJob {
  id: number;
  userId: number;
  type: "studio" | "reroll" | "direct";
  /** Klucz serializacji/oczekiwania (guard studia w painter.ts). */
  registryPath: string;
  characterRel: string;
  /** Nazwa postaci do UI (fallback: slug ze ścieżki). */
  characterName: string;
  /** Studio: wybrany rodzaj (null = agent decyduje). Direct: rodzaj docelowy. Reroll: nie dotyczy. */
  kind: PainterKind | null;
  /** Reroll: rerollowany stan. Direct: docelowa ścieżka stanu. */
  state: string | null;
  /** Studio: instrukcja; direct: prompt (przycięte do UI). */
  instruction: string | null;
  status: "pending" | "running" | "done" | "error";
  error: string | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  /** Argumenty wykonania (trzymane w domknięciu joba, nie serializowane do UI). */
  run: () => { started: boolean; reason?: string };
}

let nextId = 1;
/** Wszystkie joby (wszyscy userzy) — filtrowane per user przy odczycie. */
const jobs: PainterQueueJob[] = [];
/** Userzy z działającą pompą (jedna pompa = jeden job na raz per user). */
const pumping = new Set<number>();

/** Ile ukończonych jobów trzymać w liście (na UI) i jak długo. */
const KEEP_FINISHED = 12;
const FINISHED_TTL_MS = 15 * 60 * 1000;
/** Twardy limit czekania na zakończenie jednego joba (zawieszony provider itp.). */
const JOB_TIMEOUT_MS = 15 * 60 * 1000;
const POLL_MS = 500;

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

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

/** Pompa: sekwencyjnie wykonuje pending-joby usera. Startowana przy enqueue. */
async function pump(userId: number): Promise<void> {
  if (pumping.has(userId)) return;
  pumping.add(userId);
  try {
    for (;;) {
      const job = jobs.find((j) => j.userId === userId && j.status === "pending");
      if (!job) return;
      job.status = "running";
      job.startedAt = Date.now();
      try {
        await runWithUser({ userId }, async () => {
          // Poczekaj, aż rejestr będzie wolny (np. przebieg czatowego malarza / poprzedni job
          // tuż po zwolnieniu — guard studia bywa zwalniany o tick później niż nasza kolej).
          const deadline = Date.now() + JOB_TIMEOUT_MS;
          while (isStudioRunning(job.registryPath)) {
            if (Date.now() > deadline) throw new Error("timeout oczekiwania na wolne studio");
            await sleep(POLL_MS);
          }
          const res = job.run();
          if (!res.started) throw new Error(res.reason || "nie wystartowało");
          // Czekaj na zakończenie przebiegu (guard studia w painter.ts).
          while (isStudioRunning(job.registryPath)) {
            if (Date.now() > deadline) throw new Error("timeout przebiegu (guard nie zwolniony)");
            await sleep(POLL_MS);
          }
        });
        job.status = "done";
      } catch (e: any) {
        job.status = "error";
        job.error = String(e?.message ?? e);
        console.warn(`[roleplay] kolejka malarza: job #${job.id} padł:`, job.error);
      } finally {
        job.finishedAt = Date.now();
      }
    }
  } finally {
    pumping.delete(userId);
  }
}

export interface EnqueueStudioArgs {
  userId: number;
  registryPath: string;
  characterName: string;
  scope: Scope;
  characterRel: string;
  instruction: string;
  settings?: PainterSettings;
  kind?: PainterKind | null;
  sources?: string[];
}

export interface EnqueueRerollArgs {
  userId: number;
  registryPath: string;
  characterName: string;
  scope: Scope;
  characterRel: string;
  state: string;
  settings?: PainterSettings;
}

function positionOf(job: PainterQueueJob): number {
  return (
    jobs.filter(
      (j) =>
        j.userId === job.userId &&
        (j.status === "pending" || j.status === "running") &&
        j.id <= job.id,
    ).length
  );
}

function push(job: PainterQueueJob): { id: number; position: number } {
  gc(job.userId);
  jobs.push(job);
  void pump(job.userId);
  return { id: job.id, position: positionOf(job) };
}

export function enqueueStudio(a: EnqueueStudioArgs): { id: number; position: number } {
  return push({
    id: nextId++,
    userId: a.userId,
    type: "studio",
    registryPath: a.registryPath,
    characterRel: a.characterRel,
    characterName: a.characterName,
    kind: a.kind ?? null,
    state: null,
    instruction: a.instruction.slice(0, 160),
    status: "pending",
    error: null,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
    run: () =>
      runPainterStudio({
        scope: a.scope,
        characterRel: a.characterRel,
        instruction: a.instruction,
        settings: a.settings,
        kind: a.kind ?? null,
        sources: a.sources ?? [],
      }),
  });
}

export interface EnqueueDirectArgs {
  userId: number;
  registryPath: string;
  characterName: string;
  scope: Scope;
  characterRel: string;
  state: string;
  kind: PainterKind;
  subjectType: SubjectType;
  prompt: string;
  sources?: string[];
  settings?: PainterSettings;
}

/** Tryb bezpośredni (bez agenta-decydenta): prompt usera wprost do modelu obrazkowego. */
export function enqueueDirect(a: EnqueueDirectArgs): { id: number; position: number } {
  return push({
    id: nextId++,
    userId: a.userId,
    type: "direct",
    registryPath: a.registryPath,
    characterRel: a.characterRel,
    characterName: a.characterName,
    kind: a.kind,
    state: a.state,
    instruction: a.prompt.slice(0, 160),
    status: "pending",
    error: null,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
    run: () =>
      directGenerateFaceState({
        scope: a.scope,
        characterRel: a.characterRel,
        state: a.state,
        kind: a.kind,
        subjectType: a.subjectType,
        prompt: a.prompt,
        sources: a.sources ?? [],
        settings: a.settings,
        characterName: a.characterName,
      }),
  });
}

export function enqueueReroll(a: EnqueueRerollArgs): { id: number; position: number } {
  return push({
    id: nextId++,
    userId: a.userId,
    type: "reroll",
    registryPath: a.registryPath,
    characterRel: a.characterRel,
    characterName: a.characterName,
    kind: null,
    state: a.state,
    instruction: null,
    status: "pending",
    error: null,
    createdAt: Date.now(),
    startedAt: null,
    finishedAt: null,
    run: () =>
      rerollFaceState({
        scope: a.scope,
        characterRel: a.characterRel,
        state: a.state,
        settings: a.settings,
      }),
  });
}

/** Kształt joba dla API (bez domknięcia run i bez userId). */
export interface PainterQueueJobDTO {
  id: number;
  type: "studio" | "reroll" | "direct";
  characterRel: string;
  characterName: string;
  kind: PainterKind | null;
  state: string | null;
  instruction: string | null;
  status: PainterQueueJob["status"];
  error: string | null;
  createdAt: number;
  startedAt: number | null;
  finishedAt: number | null;
  /** Pozycja w kolejce (1 = wykonywany/następny); null dla ukończonych. */
  position: number | null;
}

export function listQueue(userId: number): PainterQueueJobDTO[] {
  gc(userId);
  return jobs
    .filter((j) => j.userId === userId)
    .map((j) => ({
      id: j.id,
      type: j.type,
      characterRel: j.characterRel,
      characterName: j.characterName,
      kind: j.kind,
      state: j.state,
      instruction: j.instruction,
      status: j.status,
      error: j.error,
      createdAt: j.createdAt,
      startedAt: j.startedAt,
      finishedAt: j.finishedAt,
      position: j.status === "pending" || j.status === "running" ? positionOf(j) : null,
    }))
    .sort((x, y) => y.createdAt - x.createdAt);
}

/** Anuluj job OCZEKUJĄCY (running nie jest przerywany — przebieg agenta nie ma cancel). */
export function cancelJob(userId: number, id: number): boolean {
  const idx = jobs.findIndex((j) => j.userId === userId && j.id === id && j.status === "pending");
  if (idx < 0) return false;
  jobs.splice(idx, 1);
  return true;
}
