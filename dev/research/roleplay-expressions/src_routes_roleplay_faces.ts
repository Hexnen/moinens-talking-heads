import { Hono } from "hono";
import { and, desc, eq, isNotNull, sum } from "drizzle-orm";
import { db } from "../../db/index.js";
import { rpMessageFaces, rpMessages, rpUsage, rpWorlds, type RpPainterRun } from "../../db/schema.js";
import { currentUserId } from "../../lib/userContext.js";
import { LIBRARY, listFiles, readFile, type Scope } from "../../lib/roleplay/store.js";
import { getWorld, scopeOf, worldOfChat } from "../../lib/roleplay/worlds.js";
import { getOwnedChat } from "../../lib/roleplay/ownership.js";
import {
  addFaceState,
  deleteFaceState,
  faceImageUrl,
  findState,
  readFacesRegistry,
  registryToStates,
  resolveFacesScope,
} from "../../lib/roleplay/faces.js";
import {
  PAINTER_KIND_ORDER,
  kindOfStatePath,
  painterKindOf,
  type PainterKind,
} from "../../lib/roleplay/painterKinds.js";
import {
  isPainterRunning,
  isStudioRunning,
  listChatFaces,
  listChatRuns,
  maybeRunPainter,
  studioRunForRegistry,
} from "../../lib/roleplay/painter.js";
import {
  cancelJob,
  enqueueDirect,
  enqueueReroll,
  enqueueStudio,
  listQueue,
} from "../../lib/roleplay/painterQueue.js";
import type { SubjectType } from "../../lib/roleplay/config.js";

const routes = new Hono();

// =================== TWARZE (malarz) ===================
// scope = "library", id świata (idiom files API, np. "77") albo "world:<slug>".
// path = ścieżka karty postaci.

/** Zakres z parametru scope malarza — akceptuje wszystkie idiomy powyżej (filtr po userze). */
function resolveScope(raw: string | undefined): { scope: Scope } | { error: string } {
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
function characterNameOf(scope: Scope, path: string): string {
  try {
    const name = readFile(scope, path)?.name;
    if (name) return name;
  } catch {
    /* uszkodzona/nieistniejąca karta → fallback */
  }
  return path.split("/").pop()?.replace(/\.md$/, "") || path;
}

/** Odpowiedź rejestru (GET-shape): registryPath + stan studia + lista stanów. */
function registryPayload(scope: Scope, characterRel: string) {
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

routes.get("/faces", (c) => {
  const r = resolveScope(c.req.query("scope"));
  if ("error" in r) return c.json({ error: r.error }, 404);
  const path = c.req.query("path");
  if (!path) return c.json({ error: "Wymagane: path" }, 400);
  try {
    return c.json(registryPayload(r.scope, path));
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

routes.post("/faces/base", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = resolveScope(body.scope);
  if ("error" in r) return c.json({ error: r.error }, 404);
  const path = String(body.path || "");
  if (!path) return c.json({ error: "Wymagane: path" }, 400);
  const state = String(body.state || "base");
  if (!/^base(_[a-z0-9_]+)?$/.test(state)) {
    return c.json({ error: 'Niepoprawny stan bazowy (dozwolone: "base" lub "base_<sufiks>").' }, 400);
  }
  const m = /^data:image\/png;base64,(.+)$/.exec(String(body.image || ""));
  if (!m) return c.json({ error: "Wymagane: image (data URL image/png)" }, 400);
  const buf = Buffer.from(m[1], "base64");
  if (!buf.length || buf.length > 10 * 1024 * 1024) {
    return c.json({ error: "Obrazek pusty albo większy niż 10 MB" }, 400);
  }
  try {
    const loc = resolveFacesScope(r.scope, path);
    // Nazwa postaci do nagłówka rejestru (gdy powstaje od zera).
    let characterName: string | undefined;
    try {
      characterName = readFile(r.scope, path)?.name;
    } catch {
      characterName = undefined;
    }
    addFaceState({
      scope: loc.scope,
      charRel: loc.charRel,
      statePath: state,
      imageBuffer: buf,
      prompt: "(skadrowane przez użytkownika)",
      sources: [],
      characterName,
      author: "user",
    });
    return c.json(registryPayload(r.scope, path));
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

routes.post("/faces/generate", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = resolveScope(body.scope);
  if ("error" in r) return c.json({ error: r.error }, 404);
  const path = String(body.path || "");
  const instruction = String(body.instruction || "").trim();
  if (!path || !instruction) return c.json({ error: "Wymagane: path, instruction" }, 400);
  // Rodzaj generacji (opcjonalny): pusty → agent wybiera; podany-a-nieznany → 400 (czytelny błąd).
  let kind: PainterKind | null = null;
  if (body.kind != null && body.kind !== "") {
    kind = painterKindOf(body.kind);
    if (!kind) {
      return c.json({ error: `Nieznany rodzaj generacji: ${String(body.kind)}` }, 400);
    }
  }
  // Stany-źródła (references) — przytnij do 3, odfiltruj nie-stringi.
  const sources = Array.isArray(body.sources)
    ? body.sources.filter((s: unknown): s is string => typeof s === "string").slice(0, 3)
    : [];
  try {
    let settings: Record<string, any> | undefined;
    const chatId = Number(body.chatId || 0);
    if (chatId) {
      const chat = getOwnedChat(chatId);
      if (!chat) return c.json({ error: "Nie znaleziono czatu dla ustawień malarza" }, 404);
      const bodySettings = body.settings && typeof body.settings === "object" ? (body.settings as Record<string, any>) : {};
      settings = { ...((chat.settings || {}) as Record<string, any>), ...bodySettings };
    } else if (body.settings && typeof body.settings === "object") {
      settings = body.settings as Record<string, any>;
    }
    console.log(`[roleplay] faces/generate path=${path} chatId=${chatId || "-"} kind=${kind || "auto"} sources=[${sources.join(", ")}] jailbreak=${Boolean(settings?.jailbreak && String(settings.jailbreak).trim())} painterProvider=${settings?.painterImageProvider || "default"}`);
    // Kolejka FIFO per user — zamiast synchronicznego startu (drugi start = 409).
    const { registryPath } = resolveFacesScope(r.scope, path);
    const { id: jobId, position } = enqueueStudio({
      userId: currentUserId(),
      registryPath,
      characterName: characterNameOf(r.scope, path),
      scope: r.scope,
      characterRel: path,
      instruction,
      settings,
      kind,
      sources,
    });
    // started:true — zgodność z FacesPanel (traktuje odpowiedź jak „ruszyło").
    return c.json({ started: true, queued: true, jobId, position });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

/** Tryb bezpośredni (bez agenta-decydenta): user podaje stan/rodzaj/podmiot/prompt/źródła,
 *  backend składa plan i generuje wprost — zero LLM (i zero jego odmów, patrz runy #259–261). */
routes.post("/faces/direct", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = resolveScope(body.scope);
  if ("error" in r) return c.json({ error: r.error }, 404);
  const path = String(body.path || "");
  const state = String(body.state || "").trim();
  const prompt = String(body.prompt || "").trim();
  if (!path || !state || !prompt) return c.json({ error: "Wymagane: path, state, prompt" }, 400);
  // Rodzaj: jawny z body albo wyprowadzony z korzenia ścieżki stanu (spójność i tak walidowana niżej).
  const kind = body.kind != null && body.kind !== "" ? painterKindOf(body.kind) : kindOfStatePath(state);
  if (!kind) return c.json({ error: `Nieznany rodzaj generacji: ${String(body.kind)}` }, 400);
  const subjectType = String(body.subjectType || "");
  if (!["male", "female", "child", "animal"].includes(subjectType)) {
    return c.json({ error: "Wymagane: subjectType (male | female | child | animal)" }, 400);
  }
  const sources = Array.isArray(body.sources)
    ? body.sources.filter((s: unknown): s is string => typeof s === "string").slice(0, 3)
    : [];
  const settings =
    body.settings && typeof body.settings === "object" ? (body.settings as Record<string, any>) : undefined;
  try {
    console.log(`[roleplay] faces/direct path=${path} state=${state} kind=${kind} subjectType=${subjectType} sources=[${sources.join(", ")}]`);
    const { registryPath } = resolveFacesScope(r.scope, path);
    const { id: jobId, position } = enqueueDirect({
      userId: currentUserId(),
      registryPath,
      characterName: characterNameOf(r.scope, path),
      scope: r.scope,
      characterRel: path,
      state,
      kind,
      subjectType: subjectType as SubjectType,
      prompt,
      sources,
      settings,
    });
    return c.json({ started: true, queued: true, jobId, position });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

routes.post("/faces/reroll", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = resolveScope(body.scope);
  if ("error" in r) return c.json({ error: r.error }, 404);
  const path = String(body.path || "");
  const state = String(body.state || "");
  if (!path || !state) return c.json({ error: "Wymagane: path, state" }, 400);
  const settings =
    body.settings && typeof body.settings === "object" ? (body.settings as Record<string, any>) : undefined;
  try {
    console.log(`[roleplay] faces/reroll path=${path} state=${state}`);
    // Kolejka FIFO per user — reroll ustawia się obok generacji agenta.
    const { registryPath } = resolveFacesScope(r.scope, path);
    const { id: jobId, position } = enqueueReroll({
      userId: currentUserId(),
      registryPath,
      characterName: characterNameOf(r.scope, path),
      scope: r.scope,
      characterRel: path,
      state,
      settings,
    });
    return c.json({ started: true, queued: true, jobId, position });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

// --- Kolejka malarza (zakładka Malarz) — FIFO per user ---

routes.get("/painter/queue", (c) => c.json({ jobs: listQueue(currentUserId()) }));

routes.post("/painter/queue/:id/cancel", (c) => {
  const id = Number(c.req.param("id"));
  const cancelled = cancelJob(currentUserId(), id);
  if (!cancelled) return c.json({ error: "Nie znaleziono zadania w kolejce" }, 404);
  return c.json({ cancelled });
});

routes.post("/faces/delete", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const r = resolveScope(body.scope);
  if ("error" in r) return c.json({ error: r.error }, 404);
  const path = String(body.path || "");
  const state = String(body.state || "");
  if (!path || !state) return c.json({ error: "Wymagane: path, state" }, 400);
  try {
    const loc = resolveFacesScope(r.scope, path);
    deleteFaceState({ scope: loc.scope, charRel: loc.charRel, statePath: state, author: "user" });
    return c.json(registryPayload(r.scope, path));
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

// --- Agregacja postaci do zakładki Malarz ---

/** Postać w spisie Malarza: ścieżka karty + liczba stanów + rodzaje obecne w rejestrze. */
interface PainterChar {
  path: string;
  name: string;
  avatar: string | null;
  statesCount: number;
  kinds: PainterKind[];
}

/** Liczba stanów + unikalne rodzaje (posortowane wg PAINTER_KIND_ORDER) z rejestru twarzy.
 *  try/catch: uszkodzony rejestr NIE wywala całej listy — postać zostaje z 0 stanami. */
function facesSummary(scope: Scope, charPath: string): { statesCount: number; kinds: PainterKind[] } {
  try {
    const loc = resolveFacesScope(scope, charPath);
    const states = readFacesRegistry(loc.scope, loc.charRel)?.states || [];
    const present = new Set<PainterKind>(states.map((s) => kindOfStatePath(s.path)));
    return { statesCount: states.length, kinds: PAINTER_KIND_ORDER.filter((k) => present.has(k)) };
  } catch {
    return { statesCount: 0, kinds: [] };
  }
}

function painterCharOf(
  scope: Scope,
  meta: { path: string; name: string; avatar?: string },
): PainterChar {
  const { statesCount, kinds } = facesSummary(scope, meta.path);
  return { path: meta.path, name: meta.name, avatar: meta.avatar ?? null, statesCount, kinds };
}

/** Spis postaci (biblioteka + światy usera) dla zakładki Malarz — z liczbą stanów i rodzajami. */
routes.get("/painter/characters", (c) => {
  const groups: { scope: string | number; label: string; characters: PainterChar[] }[] = [];

  // Biblioteka — wszystkie karty postaci (rejestr twarzy wisi przy karcie bibliotecznej).
  const libChars = listFiles(LIBRARY, "characters").map((m) => painterCharOf(LIBRARY, m));
  groups.push({ scope: "library", label: "Biblioteka", characters: libChars });

  // Światy usera — instancje z base: pomijamy (mają rejestr przy karcie bibliotecznej, bez duplikatów).
  const worlds = db.select().from(rpWorlds).where(eq(rpWorlds.userId, currentUserId())).all();
  for (const world of worlds) {
    const scope = scopeOf(world);
    const chars = listFiles(scope, "characters")
      .filter((m) => !m.base)
      .map((m) => painterCharOf(scope, m));
    if (!chars.length) continue; // świat bez postaci pomijamy
    groups.push({ scope: world.id, label: `Świat: ${world.name}`, characters: chars });
  }

  return c.json({ groups });
});

// --- Przypisania + telemetria per czat ---

/** Rzut przebiegu malarza na kształt kontraktu (totalMs = finishedAt - startedAt). */
function runPayload(r: RpPainterRun) {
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

routes.get("/chats/:id/painter", (c) => {
  const chatId = Number(c.req.param("id"));
  const chat = getOwnedChat(chatId);
  if (!chat) return c.json({ error: "Nie znaleziono czatu" }, 404);
  const painterEnabled = (chat.settings as { painterEnabled?: boolean } | null)?.painterEnabled !== false;
  const assignments = listChatFaces(chatId).map((a) => ({
    messageId: a.messageId,
    characterPath: a.characterPath,
    state: a.state,
    image: a.image,
    // Atrybucja obrazka — realny provider + model (null dla starych/wgranych baz).
    provider: a.provider,
    imageModel: a.imageModel,
    createdAt: a.createdAt,
  }));
  // Łączny koszt malarza w czacie (agent + obrazki) — z rp_usage, więc obejmuje
  // też przebiegi starsze niż 20 zwracanych w `runs`.
  const totalCost =
    Number(
      db
        .select({ v: sum(rpUsage.cost) })
        .from(rpUsage)
        .where(and(eq(rpUsage.chatId, chatId), eq(rpUsage.source, "painter")))
        .get()?.v,
    ) || 0;
  return c.json({
    running: isPainterRunning(chatId),
    painterEnabled,
    totalCost,
    assignments,
    runs: listChatRuns(chatId, 20).map(runPayload),
  });
});

routes.post("/chats/:id/painter/run", async (c) => {
  const chatId = Number(c.req.param("id"));
  const chat = getOwnedChat(chatId);
  if (!chat) return c.json({ error: "Nie znaleziono czatu" }, 404);
  const settings = (chat.settings || {}) as Record<string, any>;
  const r = await maybeRunPainter(chatId, settings, { force: true });
  return c.json(r);
});

// --- Ręczne nadpisanie stanu twarzy dla wiadomości (własność przez chatId) ---

/** Rejestr twarzy postaci w kontekście czatu (scope = świat czatu → provenance biblioteki). */
function facesLocForChatCharacter(chat: NonNullable<ReturnType<typeof getOwnedChat>>, characterPath: string) {
  const scope = scopeOf(worldOfChat(chat));
  return resolveFacesScope(scope, characterPath);
}

/** Lista dostępnych stanów twarzy postaci — do pickera ręcznego nadpisania w panelu malarza. */
routes.get("/chats/:id/faces/states", (c) => {
  const chatId = Number(c.req.param("id"));
  const chat = getOwnedChat(chatId);
  if (!chat) return c.json({ error: "Nie znaleziono czatu" }, 404);
  const characterPath = c.req.query("characterPath");
  if (!characterPath) return c.json({ error: "Wymagane: characterPath" }, 400);
  try {
    const loc = facesLocForChatCharacter(chat, characterPath);
    const reg = readFacesRegistry(loc.scope, loc.charRel);
    return c.json({ states: reg ? registryToStates(reg) : [] });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

/** Ręczne przypisanie istniejącego stanu twarzy do wiadomości (nadpisuje dobór agenta). */
routes.post("/chats/:id/faces/assign", async (c) => {
  const chatId = Number(c.req.param("id"));
  const chat = getOwnedChat(chatId);
  if (!chat) return c.json({ error: "Nie znaleziono czatu" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const messageId = Number(body.messageId || 0);
  const characterPath = String(body.characterPath || "");
  const state = String(body.state || "");
  if (!messageId || !characterPath || !state) {
    return c.json({ error: "Wymagane: messageId, characterPath, state" }, 400);
  }
  // Wiadomość MUSI należeć do tego czatu (granica własności — chatId owned wyżej).
  const msg = db
    .select({ id: rpMessages.id })
    .from(rpMessages)
    .where(and(eq(rpMessages.id, messageId), eq(rpMessages.chatId, chatId)))
    .get();
  if (!msg) return c.json({ error: "Nie znaleziono wiadomości w tym czacie" }, 404);
  try {
    const loc = facesLocForChatCharacter(chat, characterPath);
    const reg = readFacesRegistry(loc.scope, loc.charRel);
    const st = reg ? findState(reg, state) : undefined;
    if (!st) return c.json({ error: `Nie znaleziono stanu „${state}" w rejestrze twarzy.` }, 404);
    // Przenieś atrybucję (provider+model) z pierwotnej generacji tego stanu w tym czacie.
    const attrib = db
      .select({ provider: rpMessageFaces.provider, imageModel: rpMessageFaces.imageModel })
      .from(rpMessageFaces)
      .where(
        and(
          eq(rpMessageFaces.chatId, chatId),
          eq(rpMessageFaces.facesPath, loc.registryPath),
          eq(rpMessageFaces.state, state),
          isNotNull(rpMessageFaces.provider),
        ),
      )
      .orderBy(desc(rpMessageFaces.id))
      .limit(1)
      .get();
    const image = faceImageUrl(st.image);
    db.insert(rpMessageFaces)
      .values({
        chatId,
        messageId,
        characterPath,
        facesPath: loc.registryPath,
        state,
        image,
        provider: attrib?.provider ?? null,
        imageModel: attrib?.imageModel ?? null,
      })
      .run();
    return c.json({
      assignment: {
        messageId,
        characterPath,
        state,
        image,
        provider: attrib?.provider ?? null,
        imageModel: attrib?.imageModel ?? null,
      },
    });
  } catch (e: any) {
    return c.json({ error: e.message }, 400);
  }
});

export default routes;
