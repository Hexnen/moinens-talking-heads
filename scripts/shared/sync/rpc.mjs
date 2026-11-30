// S3 `rpc`: a request to the role holder over CONFIG.queries (sync-primitives.md §4 S3). One shape for TH writer.mjs,
// show-writer.mjs, expr/expressions.mjs and the IPU relays.
//
//   rpc.handle(name, fn, {role, auth, queue = true})   register on EVERY client in init. fn(data, {sender, requestId, page, local})
//                                        => result. queue: false runs fn at once instead of in the role's queue (still once per
//                                        requestId, the role re-checked): for a handler that waits on its own (a per-user
//                                        throttle) and serialises its writes itself, so one caller's wait never holds up others
//                                        auth(sender: User, data) => boolean, run on the receiver; sender comes from the server
//   rpc.ask(name, data, {role, timeout = 8000, retries = 1, fallbackLocal = false}) => result
//
// Foundry facts (verified, v14 build 363):
//   F2 [K] client/documents/user.mjs:289-322 User#query: throws when the name is not in CONFIG.queries or the caller lacks
//          QUERY_USER, and when the target is not active; then emits "userQuery". dist/components/activity.mjs (#o): the server
//          checks QUERY_USER again, then sends to EVERY socket of the target user (`n.sockets.forEach`, with `timeout(d)` when a
//          timeout is given); the first answer (or the first socket's timeout) wins, later ones are dropped; the query is
//          rejected when the ASKER disconnects. With no socket of the target left the promise never settles: ask() therefore
//          keeps its own guard timer (timeout + GUARD_MS).
//   F2 [K] client/documents/collections/users.mjs:218-241 #handleUserQuery: handler(queryData, {timeout, user}) where `user` is
//          game.users.get(senderId) (server-stamped); a throw becomes {status:"rejected", reason: e.message}: only the MESSAGE
//          crosses the wire, so errors are plain codes.
//   QUERY_USER: common/constants.mjs:1405 defaultRole PLAYER [K] (doc said [W]): players may ask by default.
//
// Error codes (Error#message): notPermitted, notWriter, noWriter, timeout, otherTab, badRequest, notRegistered, or the handler's own.
// Delivery: at most once per requestId on one holder (the `seen` map answers a repeat with the first result). Across a hand-over
// a request may run on the old and on the new holder (no exactly-once in Foundry: F2, F4): handlers stay idempotent.

export const TIMEOUT_MS = 8000;
export const GUARD_MS = 3000;
export const HANDOVER_MS = 1000;
const SEEN_MAX = 500;

/** A rejection message -> one of our codes (socket.io's ack timeout says "operation has timed out"). */
export function codeOf(err) {
  const m = String(err?.message ?? err ?? "");
  if ( /time(d)? ?out/i.test(m) ) return "timeout";
  if ( /is not active|has disconnected/i.test(m) ) return "writerGone";
  return m;
}

export function createRpc({ io, page, roles, ns }) {
  const handlers = new Map();   // name -> { fn, role, auth, qname }
  const queues = new Map();     // role -> Promise chain (one queue per role: the holder serialises its work)
  const seen = new Map();       // `${senderId}:${requestId}` -> Promise of the first run
  const log = (kind, extra) => io.trace?.push({ page: page.id, kind: `rpc.${kind}`, ...extra });
  const qnameOf = (name) => `${ns}.${name}`;
  const fail = (code) => new Error(code);

  function enqueue(role, fn) {
    const prev = queues.get(role) ?? Promise.resolve();
    const run = prev.then(fn);
    queues.set(role, run.catch(() => {}));
    return run;
  }

  /** Run once per (sender, requestId) on this page, in the role's queue, re-checking the role at the head of the queue. */
  function exec(name, entry, data, ctx) {
    const key = `${ctx.sender?.id ?? "?"}:${ctx.requestId}`;
    if ( seen.has(key) ) { log("repeat", { name, requestId: ctx.requestId }); return seen.get(key); }
    const body = async () => {
      // the holder may have changed while this waited (a higher-ranked GM connected): writing now would race the new holder
      if ( roles.holderId(entry.role) !== io.userId ) throw fail("notWriter");
      log("exec", { name, requestId: ctx.requestId, sender: ctx.sender?.id ?? null, local: !!ctx.local });
      return entry.fn(data, ctx);
    };
    const run = entry.queue === false ? Promise.resolve().then(body) : enqueue(entry.role, body);
    seen.set(key, run);
    run.catch((e) => { if ( e?.message === "notWriter" ) seen.delete(key); });   // not run: a retry may run it elsewhere
    while ( seen.size > SEEN_MAX ) seen.delete(seen.keys().next().value);
    return run;
  }

  async function onQuery(name, payload, { user, timeout } = {}) {
    const entry = handlers.get(name);
    if ( !entry ) throw fail("notRegistered");
    if ( !payload || typeof payload !== "object" || typeof payload.requestId !== "string" || !payload.requestId ) throw fail("badRequest");
    if ( !user ) throw fail("notPermitted");
    if ( entry.auth && !entry.auth(user, payload.data) ) throw fail("notPermitted");
    if ( roles.holderId(entry.role) !== io.userId ) throw fail("notWriter");
    // every page of the holder user gets the query (F2): the siblings stay silent past the asker's timeout
    await page.silentUnlessActing(timeout);
    return exec(name, entry, payload.data, { sender: user, requestId: payload.requestId, page: typeof payload.page === "string" ? payload.page : null, local: false });
  }

  function withGuard(promise, ms) {
    let timer;
    const guard = new Promise((_, reject) => { timer = io.setTimer(() => reject(fail("timeout")), ms); });
    return Promise.race([promise, guard]).finally(() => io.clearTimer(timer));
  }
  const pause = (ms) => new Promise((r) => io.setTimer(r, ms));
  // asks of this page reach the holder's queue in CALL order: page.acting() answers asynchronously and unevenly (a ping, the
  // settle window), so two asks of the holder's own page could otherwise overtake each other on the way to the local queue
  // (TH writer.mjs kept this order by hand: bughunt r5). Each acting check starts only after the previous one answered.
  let turns = Promise.resolve();
  const actingInOrder = () => {
    const turn = turns.then(() => page.acting());
    turns = turn.catch(() => false);
    return turn;
  };

  return {
    handle(name, fn, { role = "activeGM", auth = null, queue = true } = {}) {
      if ( typeof fn !== "function" ) throw new Error("moinen-sync: rpc.handle needs a function");
      const qname = qnameOf(name);
      handlers.set(name, { fn, role, auth, qname, queue });
      io.registerQuery(qname, (payload, ctx) => onQuery(name, payload, ctx));
    },

    async ask(name, data, { role, timeout = TIMEOUT_MS, retries = 1, fallbackLocal = false } = {}) {
      const entry = handlers.get(name);
      if ( !entry ) throw fail("notRegistered");
      role ??= entry.role;
      const requestId = io.randomID(16);
      const self = io.user(io.userId);
      const local = (fallback) => {
        if ( entry.auth && !entry.auth(self, data) ) throw fail("notPermitted");
        return exec(name, { ...entry, role }, data, { sender: self, requestId, page: page.id, local: true, fallback });
      };
      const runFallback = () => {
        log("fallback", { name, requestId });
        return Promise.resolve(entry.fn(data, { sender: self, requestId, page: page.id, local: true, fallback: true }));
      };
      let tries = 0, waited = false;
      for ( ;; ) {
        const holder = roles.holderId(role);
        if ( !holder ) {
          if ( fallbackLocal ) return runFallback();
          throw fail("noWriter");
        }
        try {
          if ( holder === io.userId && (await actingInOrder()) && roles.holderId(role) === io.userId ) return await local(false);
          // another user, or another page of mine: a query to myself reaches all my pages, only the acting one answers
          log("ask", { name, requestId, holder });
          return await withGuard(io.query(holder, entry.qname, { data, requestId, page: page.id }, { timeout }), timeout + GUARD_MS);
        } catch ( e ) {
          const code = codeOf(e);
          if ( (code === "notWriter" || code === "writerGone") && tries < retries ) {
            // our view of the holder was a moment behind (a hand-over): ask the current one, same requestId
            if ( roles.holderId(role) === holder && !waited ) { waited = true; await pause(HANDOVER_MS); }
            if ( roles.holderId(role) !== holder ) { tries++; continue; }
          }
          if ( code === "timeout" && tries < retries && roles.holderId(role) !== holder ) { tries++; continue; }   // holder left mid-request
          if ( code === "timeout" && fallbackLocal ) return runFallback();
          throw fail(code === "writerGone" ? "notWriter" : code);
        }
      }
    },

    /** handlers registered here (tests) */
    names() { return [...handlers.keys()]; }
  };
}
