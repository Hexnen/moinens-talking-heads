import { and, eq } from "drizzle-orm";
import { db } from "../../db/index.js";
import { rpWorlds, type RpPainterRun } from "../../db/schema.js";
import { currentUserId } from "../../lib/userContext.js";
import { LIBRARY, readFile, type Scope } from "../../lib/roleplay/store.js";
import { getWorld, scopeOf, worldOfChat } from "../../lib/roleplay/worlds.js";
import { getOwnedChat } from "../../lib/roleplay/ownership.js";
import {
  readFacesRegistry,
  registryToStates,
  resolveFacesScope,
} from "../../lib/roleplay/faces.js";
import {
  PAINTER_KIND_ORDER,
  kindOfStatePath,
  type PainterKind,
} from "../../lib/roleplay/painterKinds.js";
import { isStudioRunning, studioRunForRegistry } from "../../lib/roleplay/painter.js";

// =================== TWARZE (malarz) — helpery ===================
// scope = "library", id świata (idiom files API, np. "77") albo "world:<slug>".
// path = ścieżka karty postaci.

/** Zakres z parametru scope malarza — akceptuje wszystkie idiomy powyżej (filtr po userze). */
export function resolveScope(raw: string | undefined): { scope: Scope } | { error: string } {
  if (raw === "library") return { scope: LIBRARY };
  if (/^\d+$/.test(raw || "")) {
    const world = getWorld(Number(raw));
    if (!world) return { error: `Nie znaleziono świata: ${raw}` };
    return { scope: scopeOf(world) };
  }
  const m = /^world:(.+)$/.exec(raw || "");
  if (m) {
    const world = db
      .select()
      .from(rpWorlds)
      .where(and(eq(rpWorlds.slug, m[1]), eq(rpWorlds.userId, currentUserId())))
      .get();
    if (!world) return { error: `Nie znaleziono świata: ${m[1]}` };
    return { scope: scopeOf(world) };
  }
  return { error: `Niepoprawny scope: ${raw ?? "(brak)"}` };
}

/** Nazwa postaci do UI kolejki — z karty (try/catch), fallback: slug ze ścieżki. */
export function characterNameOf(scope: Scope, path: string): string {
  try {
    const name = readFile(scope, path)?.name;
    if (name) return name;
  } catch {
    /* uszkodzona/nieistniejąca karta → fallback */
  }
  return path.split("/").pop()?.replace(/\.md$/, "") || path;
}

/** Odpowiedź rejestru (GET-shape): registryPath + stan studia + lista stanów. */
export function registryPayload(scope: Scope, characterRel: string) {
  const loc = resolveFacesScope(scope, characterRel);
  const reg = readFacesRegistry(loc.scope, loc.charRel);
  const run = studioRunForRegistry(loc.registryPath);
  return {
    registryPath: loc.registryPath,
    running: isStudioRunning(loc.registryPath),
    states: reg ? registryToStates(reg) : [],
    runs: run ? [runPayload(run)] : [],
  };
}

// --- Agregacja postaci do zakładki Malarz ---

/** Postać w spisie Malarza: ścieżka karty + liczba stanów + rodzaje obecne w rejestrze. */
export interface PainterChar {
  path: string;
  name: string;
  avatar: string | null;
  statesCount: number;
  kinds: PainterKind[];
}

/** Liczba stanów + unikalne rodzaje (posortowane wg PAINTER_KIND_ORDER) z rejestru twarzy.
 *  try/catch: uszkodzony rejestr NIE wywala całej listy — postać zostaje z 0 stanami. */
export function facesSummary(scope: Scope, charPath: string): { statesCount: number; kinds: PainterKind[] } {
  try {
    const loc = resolveFacesScope(scope, charPath);
    const states = readFacesRegistry(loc.scope, loc.charRel)?.states || [];
    const present = new Set<PainterKind>(states.map((s) => kindOfStatePath(s.path)));
    return { statesCount: states.length, kinds: PAINTER_KIND_ORDER.filter((k) => present.has(k)) };
  } catch {
    return { statesCount: 0, kinds: [] };
  }
}

export function painterCharOf(
  scope: Scope,
  meta: { path: string; name: string; avatar?: string },
): PainterChar {
  const { statesCount, kinds } = facesSummary(scope, meta.path);
  return { path: meta.path, name: meta.name, avatar: meta.avatar ?? null, statesCount, kinds };
}

// --- Przypisania + telemetria per czat ---

/** Rzut przebiegu malarza na kształt kontraktu (totalMs = finishedAt - startedAt). */
export function runPayload(r: RpPainterRun) {
  return {
    id: r.id,
    messageId: r.messageId,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
    agentModel: r.agentModel,
    imageModel: r.imageModel,
    status: r.status,
    error: r.error,
    totalMs: r.finishedAt != null ? r.finishedAt - r.startedAt : null,
    agentCost: r.agentCost,
    imageCost: r.imageCost,
    detail: r.detail || [],
  };
}

// --- Ręczne nadpisanie stanu twarzy dla wiadomości (własność przez chatId) ---

/** Rejestr twarzy postaci w kontekście czatu (scope = świat czatu → provenance biblioteki). */
export function facesLocForChatCharacter(
  chat: NonNullable<ReturnType<typeof getOwnedChat>>,
  characterPath: string,
) {
  const scope = scopeOf(worldOfChat(chat));
  return resolveFacesScope(scope, characterPath);
}
