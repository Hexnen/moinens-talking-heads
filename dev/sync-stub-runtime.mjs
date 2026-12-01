// Stand-in for scripts/shared/sync/index.mjs in node tests (loaded through dev/sync-stub.mjs). Real role + rpc + bus from the
// vendored copy (core.mjs createModule); a node io over the test's mocked globals (the bus over the mocked game.socket); a fake
// page election.
import { createModule } from "../scripts/shared/sync/core.mjs";
import { VERSION } from "../scripts/shared/sync/version.mjs";

export { VERSION };

const g = globalThis;
const handles = new Map();
let rid = 0;

/** The test's users: game.users.contents when the mock has it (the real designation rule then applies), else the user its
 *  getDesignatedUser mock returns, as an active user allowed everything (old mocks steer the writer that way). */
const synthetic = new Map();
function users() {
  const U = g.game?.users;
  if (Array.isArray(U?.contents)) return U.contents;
  const w = typeof U?.getDesignatedUser === "function" ? U.getDesignatedUser(() => true) : null;
  if (!w) return [];
  synthetic.set(w.id, w);
  return [{ id: w.id, role: 4, isGM: w.isGM !== false, active: true, hasPermission: () => true }];
}
function user(id) {
  const U = g.game?.users;
  if (g.game?.user?.id === id && !Array.isArray(U?.contents)) return g.game.user;   // the mocked self (with isGM) first
  return (Array.isArray(U?.contents) ? U.contents.find((u) => u.id === id) : null) ?? U?.get?.(id) ?? synthetic.get(id)
    ?? (g.game?.user?.id === id ? g.game.user : null);
}

export function nodeIO() {
  return {
    get userId() { return g.game?.user?.id ?? g.game?.userId ?? null; },
    now: () => Date.now(),
    // unref: the role's 2 s re-evaluation must not keep a finished test process alive (tests that fake setTimeout get theirs)
    setTimer: (fn, ms) => { const t = setTimeout(fn, ms); t?.unref?.(); return t; },
    clearTimer: (t) => clearTimeout(t),
    randomID: () => `r${++rid}`,
    users, user,
    // the S4 bus (TH's one socket listener, cleanup TH-5) goes through the test's mocked game.socket when it has one; it is
    // read when sync() first runs (the bus attaches its listener then). The page election stays fake (fakePage, no socket).
    socket: g.game?.socket ? { emit: (ch, msg, opts) => g.game.socket.emit(ch, msg, opts), on: (ch, fn) => g.game.socket.on(ch, fn) } : null,
    ready: () => {},   // no Foundry "ready" in node: the bus never sends its late-joiner hello in tests
    query: async (userId, name, data, opts) => {
      const u = user(userId);
      if (!u?.query) throw new Error(`User [${userId}] is not active`);
      return u.query(name, data, opts);
    },
    registerQuery: (name, fn) => { g.CONFIG ??= {}; g.CONFIG.queries ??= {}; g.CONFIG.queries[name] = fn; },
    hooks: null, session: null, broadcastChannel: () => null, trace: null
  };
}

export function fakePage() {
  const listeners = new Set();
  const acting = () => {
    const yes = () => g.__acting ?? true;
    const ms = g.__actingDelay?.();
    return ms === undefined || ms === null ? Promise.resolve(yes()) : new Promise((r) => setTimeout(() => r(yes()), ms));
  };
  const page = {
    id: "page-stub", prevId: null, born: 0, channel: null, election: null,
    acting, actingNow: () => g.__acting ?? true, peers: () => g.__peers ?? [], stale: () => false, epoch: () => 0,
    // the fence before work that must not run twice (S1 D20): the same answer as acting(), unless the test sets __confirm
    // (a thawed page that still believes it acts, while its siblings already declared it gone)
    confirm: () => (g.__confirm !== undefined ? Promise.resolve(g.__confirm) : acting()),
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    mark: (o = {}) => ({ ...o, msPage: page.id }), isOwn: (o) => o?.msPage === page.id,
    async silentUnlessActing() { if (!(await acting())) throw new Error("otherTab"); },
    stop() {}
  };
  g.__tabsChanged = () => { for (const fn of [...listeners]) fn({ acting: g.__acting ?? true, peers: [] }); };
  return page;
}

export function sync(moduleId) {
  if (handles.has(moduleId)) return handles.get(moduleId);
  const io = nodeIO();
  const h = createModule({ io, page: fakePage(), ns: moduleId, tickMs: 0 });
  handles.set(moduleId, h);
  return h;
}
