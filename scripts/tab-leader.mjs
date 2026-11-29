// One page ("tab") of a user acts (bughunt r4). Foundry lets one user be logged in on several pages at once (two
// browser tabs, two browsers, an agent's browser), and the server delivers a user query to EVERY socket of the
// recipient user, so a writer check that compares users (stageWriter()?.id === game.user.id) passes on every page of
// that user: each page would write its own show / stage change / order the same paid depth maps. The writer's pages
// therefore elect one of themselves over the module socket (works across browsers, not only tabs of one browser):
//   - every page sends "hello" once its listener is up (and again after a socket reconnect); the user's other pages
//     answer "here", so each page knows its siblings and their page-load time; "bye" on pagehide (best effort);
//   - the acting page is the OLDEST one (load time, then id): a page opened or reloaded later never takes over;
//   - a page asks itself only after a short settle window after its hello (the siblings' answers have arrived);
//   - a page that sees an older sibling pings it first: no answer within PING_MS = the sibling is gone (closed
//     without "bye", crashed, disconnected) and is dropped, so the role never sticks to a dead page.
// Socket messages, not timers, carry the protocol: a hidden (throttled) page still answers pings at once.
// The election core (TabElection) has no Foundry globals and is tested in dev/test-tab-leader.mjs.
import { SOCKET } from "./constants.mjs";

export const SETTLE_MS = 1500;
export const PING_MS = 2000;

/** The acting page among [{tab, born}]: the oldest, ties by id. */
export function leaderOf(tabs) {
  let best = null;
  for (const t of tabs) if (!best || t.born < best.born || (t.born === best.born && t.tab < best.tab)) best = t;
  return best;
}

export class TabElection {
  /**
   * @param {object} o
   * @param {string} o.tab    this page's random id
   * @param {number} o.born   this page's load time (ms)
   * @param {string} o.user   this page's user id
   * @param {Function} o.emit (message) => void, to every other page
   */
  constructor({ tab, born, user, emit, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout, settleMs = SETTLE_MS, pingMs = PING_MS, onChange = () => {} }) {
    Object.assign(this, { tab, born, user, emit, now, setTimer, clearTimer, settleMs, pingMs, onChange });
    this.peers = new Map(); // sibling page id -> born
    this.pings = new Map(); // nonce -> resolve(alive)
    this.helloAt = null;
    this.waiters = [];
    this.nonce = 0;
  }

  #say(t, extra = {}) { this.emit({ t, user: this.user, tab: this.tab, born: this.born, ...extra }); }

  hello() {
    this.helloAt = this.now();
    this.#say("tab:hello");
    const waiters = this.waiters.splice(0);
    for (const w of waiters) this.#wait(w);
  }

  bye() { this.#say("tab:bye"); }

  /** A module-socket message; `senderId` is the user id the server stamped on it. */
  receive(msg, senderId) {
    if (!msg || typeof msg !== "object" || typeof msg.t !== "string" || !msg.t.startsWith("tab:")) return;
    if (senderId !== this.user || msg.user !== this.user || typeof msg.tab !== "string" || msg.tab === this.tab) return;
    const born = Number(msg.born);
    if (msg.t === "tab:bye") { if (this.peers.delete(msg.tab)) this.onChange(); return; }
    if (!Number.isFinite(born)) return;
    if (msg.to !== undefined && msg.to !== this.tab) return; // addressed to a sibling
    const known = this.peers.get(msg.tab) === born;
    this.peers.set(msg.tab, born);
    if (!known) this.onChange(); // a new (or reloaded) sibling page: the acting page may have changed (bughunt r5)
    if (msg.t === "tab:hello") this.#say("tab:here", { to: msg.tab });
    else if (msg.t === "tab:ping") this.#say("tab:pong", { to: msg.tab, nonce: msg.nonce });
    else if (msg.t === "tab:pong") { const r = this.pings.get(msg.nonce); if (r) r(true); }
  }

  #wait(resolve) {
    const left = this.helloAt + this.settleMs - this.now();
    if (left <= 0) resolve(); else this.setTimer(resolve, left);
  }

  /** Resolves once this page's siblings have had time to answer its hello. */
  settled() {
    return new Promise((resolve) => { if (this.helloAt === null) this.waiters.push(resolve); else this.#wait(resolve); });
  }

  /** Is the sibling page alive? (answers within pingMs) */
  ping(to) {
    const nonce = `${this.tab}:${++this.nonce}`;
    return new Promise((resolve) => {
      const done = (alive) => { if (!this.pings.has(nonce)) return; this.pings.delete(nonce); this.clearTimer(timer); resolve(alive); };
      const timer = this.setTimer(() => done(false), this.pingMs);
      this.pings.set(nonce, done);
      this.#say("tab:ping", { to, nonce });
    });
  }

  /** True on exactly one live page of this user (after the settle window). */
  async acting() {
    await this.settled();
    for (;;) {
      const lead = leaderOf([{ tab: this.tab, born: this.born }, ...[...this.peers].map(([tab, born]) => ({ tab, born }))]);
      if (lead.tab === this.tab) return true;
      if (await this.ping(lead.tab)) return false;
      if (this.peers.get(lead.tab) === lead.born) { this.peers.delete(lead.tab); this.onChange(); } // gone (it would have answered)
    }
  }
}

let election = null;
const tabListeners = new Set();

/** Call `fn` when this user's set of pages changes (a sibling page came, left or was found gone): whoever caches
 *  actingTab() asks again then (bughunt r5: the voice bridge). */
export function onTabsChanged(fn) { tabListeners.add(fn); }
const tabsChanged = () => { for (const fn of tabListeners) { try { fn(); } catch (e) { console.warn("tab-leader listener", e); } } };

/** Called once in init (game.socket and game.userId exist then; the page's other modules are not needed). */
export function registerTabLeader() {
  if (election || !game.socket) return;
  election = new TabElection({
    tab: foundry.utils.randomID(16), born: Date.now(), user: game.userId,
    emit: (m) => game.socket.emit(SOCKET, m), onChange: tabsChanged
  });
  game.socket.on(SOCKET, (m, senderId) => election.receive(m, senderId));
  game.socket.on("connect", () => election.hello()); // a reconnect: the siblings may have dropped this page
  window.addEventListener("pagehide", () => election.bye());
  window.addEventListener("pageshow", (e) => { if (e.persisted) election.hello(); }); // back from the page cache
  election.hello();
}

/** Is this the one page of its user that acts? (true when the election is not running, e.g. in node tests) */
export function actingTab() { return election ? election.acting() : Promise.resolve(true); }

/**
 * Query handlers that only the writer's acting page answers: a sibling page never answers (nor errors) before the
 * caller's timeout has passed, so the first answer the server forwards is the acting page's. Throws "otherTab" late.
 */
export async function siblingStaysSilent(timeout) {
  if (await actingTab()) return false;
  await new Promise((r) => setTimeout(r, (Number(timeout) > 0 ? Number(timeout) : 8000) + 2000));
  throw new Error("otherTab");
}
