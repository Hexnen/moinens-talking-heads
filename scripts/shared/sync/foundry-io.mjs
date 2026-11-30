// The io adapter over Foundry v14 globals. The only file of the library (with index.mjs) that touches Foundry; test/sim.mjs
// builds the same shape for node. Call after Foundry's "init" started: game.socket and game.userId exist then (the socket
// connects before init, TH's old registerTabLeader relied on it), but game.users does NOT: client/game.mjs Game#initialize
// calls Hooks.callAll("init") and only later setupGame() -> initializeDocuments() creates the world collections [K v14 build
// 363, game.mjs:652 vs :730]. users()/user() therefore read game.users lazily (empty until "setup"; the sync pilot in TH
// found this live: sync() in init threw).
//
// io shape (every primitive takes it):
//   userId, now(), setTimer(fn, ms), clearTimer(t), randomID(n)
//   users() -> [User]          user-likes with id, role, isGM, active, viewedScene, hasPermission(p)
//   user(id) -> User | null
//   socket {emit(channel, msg, {recipients}?), on(channel, fn(msg, senderId))} | null
//   onConnect(fn)              socket.io "connect" (a REconnect: the first connect happened before init)
//   query(userId, name, data, {timeout}) -> Promise          User#query (F2)
//   registerQuery(name, fn)    CONFIG.queries[name] = fn
//   hooks {on(name, fn)}
//   session {get(k), set(k, v)} | null                       sessionStorage (per tab; copied by "duplicate tab", F13 [W])
//   broadcastChannel(name) -> {post(msg), on(fn), close()} | null   same browser only (F13 [W])
//   onPageHide(fn), onPageShow(fn(persisted)), ready(fn)
//   trace                      the page's event ring
export function foundryIO({ trace = null } = {}) {
  const g = globalThis;
  const game = g.game;
  if ( !game?.socket ) throw new Error("moinen-sync: Foundry is not initialised yet (call in init or later)");
  const store = (name) => {
    try {
      const s = g[name];
      if ( !s ) return null;
      return { get: (k) => s.getItem(k), set: (k, v) => s.setItem(k, v) };
    } catch { return null; }
  };
  return {
    userId: game.userId,
    now: () => Date.now(),
    setTimer: (fn, ms) => setTimeout(fn, ms),
    clearTimer: (t) => clearTimeout(t),
    randomID: (n = 16) => g.foundry.utils.randomID(n),
    users: () => game.users?.contents ?? [],
    user: (id) => game.users?.get(id) ?? null,
    socket: {
      emit: (channel, msg, opts) => (opts ? game.socket.emit(channel, msg, opts) : game.socket.emit(channel, msg)),
      on: (channel, fn) => game.socket.on(channel, fn)
    },
    onConnect: (fn) => game.socket.on("connect", fn),
    query: async (userId, name, data, opts) => {
      const u = game.users?.get(userId);
      if ( !u ) throw new Error(`User [${userId}] is not active`);
      return u.query(name, data, opts);
    },
    registerQuery: (name, fn) => { g.CONFIG.queries[name] = fn; },
    hooks: { on: (name, fn) => g.Hooks.on(name, fn) },
    session: store("sessionStorage"),
    broadcastChannel: (name) => {
      if ( typeof g.BroadcastChannel !== "function" ) return null;
      const ch = new g.BroadcastChannel(name);
      return { post: (m) => ch.postMessage(m), on: (fn) => ch.addEventListener("message", (e) => fn(e.data)), close: () => ch.close() };
    },
    onPageHide: (fn) => g.addEventListener?.("pagehide", (e) => fn(!!e.persisted)),
    onPageShow: (fn) => g.addEventListener?.("pageshow", (e) => fn(!!e.persisted)),
    ready: (fn) => { if ( game.ready ) fn(); else g.Hooks.once("ready", fn); },
    trace
  };
}
