// S1 `page`: the identity of this page load and the one acting page of this user (sync-primitives.md §4 S1).
//
//   page.id                  random id of this load
//   page.prevId              id of the previous load of this browser tab (sessionStorage), or null; a duplicated tab gets the
//                            original's id here while the original is still alive (F13 [W]), so never treat prevId as "dead"
//   page.born                load time (ms)
//   page.acting()            Promise<boolean>: the one acting page of this user (waits for the settle window)
//   page.actingNow()         the last decision, no waiting (false during the settle window: in doubt, do nothing)
//   page.peers()             [{id, born}] known sibling pages of the same user
//   page.onChange(fn)        fn({acting, peers}) when the acting state or the page set changed; returns off()
//   page.silentUnlessActing(timeout)  for CONFIG.queries handlers (S3): a sibling never answers before the asker's timeout
//   page.mark(options)       {...options, msPage: page.id}: tag a document operation (F7) so this page knows its own echo
//   page.isOwn(options)      the echo of this page's own operation? (by page, never by user id: bughunt R3-62, R5-16)
//
// io: see foundry-io.mjs (Foundry) and test/sim.mjs (node). Without a socket (io.socket null) this page always acts.
import { PageElection } from "./election.mjs";

export const SESSION_KEY = "moinen-sync.page";
export const OPTION_KEY = "msPage";

export function createPage(io, { channel, settleMs, pingMs, watchMs } = {}) {
  const id = io.randomID(16);
  const born = io.now();
  let prevId = null;
  try { prevId = io.session?.get(SESSION_KEY) ?? null; io.session?.set(SESSION_KEY, id); } catch {}
  const listeners = new Set();
  const notify = (state) => {
    for ( const fn of [...listeners] ) { try { fn(state); } catch ( e ) { console.warn("moinen-sync | page listener", e); } }
  };

  const page = {
    id, prevId, born, channel: channel ?? null,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    mark(options = {}) { return { ...options, [OPTION_KEY]: id }; },
    isOwn(options) { return !!options && options[OPTION_KEY] === id; },
    async silentUnlessActing(timeout) {
      if ( await page.acting() ) return;
      const ms = (Number(timeout) > 0 ? Number(timeout) : 8000) + 2000;
      await new Promise((r) => io.setTimer(r, ms));
      throw new Error("otherTab");
    }
  };

  if ( !io.socket || !channel ) {
    // node, tests without a socket, or a page with no carrier module: alone by definition
    Object.assign(page, {
      acting: () => Promise.resolve(true), actingNow: () => true, peers: () => [], election: null, stop() {}
    });
    return page;
  }

  const bc = io.broadcastChannel?.(`${SESSION_KEY}.${io.userId}`) ?? null;   // faster bye between tabs of one browser (F13 [W])
  const el = new PageElection({
    id, prevId, born, user: io.userId,
    emit: (m) => {
      io.socket.emit(channel, m, { recipients: [io.userId] });   // F3 [K]: every socket of this user, own echo dropped by id
      if ( m.t === "bye" ) { try { bc?.post(m); } catch {} }
    },
    now: io.now, setTimer: io.setTimer, clearTimer: io.clearTimer, settleMs, pingMs, watchMs, trace: io.trace,
    onChange: notify
  });
  io.socket.on(channel, (m, senderId) => { if ( m?.ms === "page" ) el.receive(m, senderId); });
  bc?.on((m) => { if ( m?.ms === "page" && m.t === "bye" ) el.receive(m, m.user); });   // same browser = same origin, local only
  io.onConnect?.(() => el.reconnected());
  io.onPageHide?.(() => el.bye());   // also when the page may go to the page cache: frozen pages answer nothing

  io.onPageShow?.((persisted) => { if ( persisted ) el.shown(); });
  // F12 [K]: another user (dis)connected. Not a sibling signal (none exists), but a cheap moment to re-check.
  io.hooks?.on("userConnected", () => { if ( el.decided ) el.resolve(); });

  Object.assign(page, {
    election: el,
    acting: () => el.acting(),
    actingNow: () => el.actingNow(),
    peers: () => el.list(),
    stop: () => { el.stop(); try { bc?.close?.(); } catch {} }
  });
  el.start();
  return page;
}
