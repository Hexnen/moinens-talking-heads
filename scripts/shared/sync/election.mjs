// S1 core: one acting page per user (sync-primitives.md §4 S1). Generalised from moinens-talking-heads/scripts/tab-leader.mjs
// (TabElection), changed as little as possible. No Foundry globals: page.mjs wires it to a socket.
//
// Foundry facts it rests on (verified in v14 build 363):
//   F3 [K] dist/server/sockets.mjs handleCustomSocket: with `recipients: [userId]` the server sends to EVERY socket of that user,
//          the sender's own socket included; the third argument is the sender's user id, stamped by the server (trustworthy).
//          page.mjs sends with recipients = [own user], so only this user's pages hear the protocol; the own echo is dropped by id.
//   F12 [K] client/documents/collections/users.mjs #handleUserActivity: presence is per USER and a page never gets
//          `userConnected` for its own user ("if ( user.isSelf ) return" before the active check). Closing one of two pages gives
//          no event at all: liveness of sibling pages comes only from this protocol.
//
// Protocol (all messages { ms: "page", t, user, id, born, ... } between pages of ONE user):
//   hello {prev?, again?}  on start, after a socket reconnect, back from the page cache, and every WATCH_MS ("again": a lost
//                          message must not leave a page alone forever). `prev`: the id of the previous load of this browser tab
//                          (sessionStorage), sent so the siblings ping that page at once (a reload: it is gone; a duplicated
//                          tab: it is alive and answers). Never dropped on the hint alone (soundpads' duplicate-tab lesson).
//   here {to}              the answer to hello: the sender learns its siblings and their load times.
//   ping {to, nonce} / pong {to, nonce}   liveness; no pong within PING_MS (ping sent twice) = gone (crash, freeze, cut network).
//   bye                    pagehide (best effort; F13 [W]: not guaranteed on a crash).
//   gone {to, of}          "I declared your load `of` dead": a page that was frozen or cut off and speaks again with the same load time
//                          is told so and rejoins as a NEW page (load time = now). The role never flips back to it, so a stale
//                          leader cannot resume a duty that its sibling took over (bughunt R5-01/R5-04: a lease without liveness).
// The acting page is the OLDEST live page (born, then id); a page opened or reloaded later never takes over.
// Hidden pages answer at once: messages, not their (throttled) timers, carry liveness [W: browsers do not throttle socket events].

export const SETTLE_MS = 1500;
export const PING_MS = 2000;
export const WATCH_MS = 5000;

/** The acting page among [{id, born}]: the oldest, ties by id. */
export function leaderOf(pages) {
  let best = null;
  for ( const p of pages ) if ( !best || p.born < best.born || (p.born === best.born && p.id < best.id) ) best = p;
  return best;
}

export class PageElection {
  /**
   * @param {object} o
   * @param {string} o.id         this page's random id (one per load)
   * @param {string|null} o.prevId the id of the previous load of this tab, if any
   * @param {number} o.born       this page's load time (ms)
   * @param {string} o.user       this page's user id
   * @param {Function} o.emit     (message) => void, to every page of this user (own echo is ignored)
   * @param {Function} [o.onChange] ({acting, peers}) after a decision that changed the acting state or the set of pages
   */
  constructor({ id, prevId = null, born, user, emit, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout,
    settleMs = SETTLE_MS, pingMs = PING_MS, watchMs = WATCH_MS, trace = null, onChange = () => {} }) {
    Object.assign(this, { id, prevId, born, user, emit, now, setTimer, clearTimer, settleMs, pingMs, watchMs, trace, onChange });
    this.peers = new Map();    // sibling id -> { born, seen }
    this.dropped = new Map();  // sibling id declared dead -> { born, at }
    this.pings = new Map();    // nonce -> done(alive)
    this.helloAt = null;
    this.waiters = [];
    this.nonce = 0;
    this.current = false;      // the last decision
    this.decided = false;      // false until the first decision after the settle window
    this.ver = 0;              // bumped on every change of the page set
    this.dirty = true;         // the page set changed since the last onChange
    this.resolving = null;
    this.watch = null;
    this.stopped = false;
  }

  #say(t, extra = {}) {
    if ( this.stopped && t !== "bye" ) return;
    this.emit({ ms: "page", t, user: this.user, id: this.id, born: this.born, ...extra });
  }
  #log(kind, extra = {}) { this.trace?.push({ page: this.id, kind: `page.${kind}`, ...extra }); }

  /** Start: hello, the settle window, the watch loop. */
  start() {
    if ( this.helloAt !== null ) return;
    this.helloAt = this.now();
    this.#say("hello", this.prevId ? { prev: this.prevId } : {});
    this.setTimer(() => { if ( !this.stopped ) this.resolve(); }, this.settleMs);
    const waiters = this.waiters.splice(0);
    for ( const w of waiters ) this.#wait(w);
    this.#arm();
  }

  #arm() {
    if ( this.watchMs > 0 && !this.stopped ) this.watch = this.setTimer(() => this.#tick(), this.watchMs);
  }

  #tick() {
    if ( this.stopped ) return;
    const now = this.now();
    this.#say("hello", { again: true });
    // a sibling that answered nothing for three watch periods is gone (its "here" answers refresh `seen`)
    for ( const [id, p] of this.peers ) if ( now - p.seen > 3 * this.watchMs ) this.#drop(id, p.born, "silent");
    for ( const [id, d] of this.dropped ) if ( now - d.at > 6 * this.watchMs ) this.dropped.delete(id);
    if ( this.decided ) this.resolve();   // a non-acting page pings the acting one: a dead leader is found without a caller
    this.#arm();
  }

  /** A socket reconnect (F14 [W]: messages sent while cut off are lost): verdicts made while cut off are worthless. */
  reconnected() {
    if ( this.stopped ) return;
    this.dropped.clear();
    if ( this.helloAt === null ) return this.start();
    this.#say("hello");
  }

  /** Back from the browser's page cache: it said bye on pagehide, so it rejoins as the youngest page. */
  shown() {
    if ( !this.stopped ) return this.reconnected();
    this.stopped = false;
    this.dropped.clear();
    this.born = Math.max(this.now(), this.born + 1);
    this.#say("hello");
    this.#arm();
    this.#changed("shown");
  }

  /** pagehide: tell the siblings, stop answering. */
  bye() {
    if ( this.stopped ) return;
    this.#say("bye");
    this.stop();
  }

  stop() {
    this.stopped = true;
    if ( this.watch ) this.clearTimer(this.watch);
    for ( const done of [...this.pings.values()] ) done(false);
  }

  /** A protocol message; `senderId` is the user id the server stamped on it (F3). */
  receive(msg, senderId) {
    if ( this.stopped || !msg || typeof msg !== "object" || msg.ms !== "page" || typeof msg.t !== "string" ) return;
    if ( senderId !== this.user || msg.user !== this.user || typeof msg.id !== "string" || msg.id === this.id ) return;
    if ( msg.to !== undefined && msg.to !== this.id ) return;   // addressed to a sibling
    if ( msg.t === "bye" ) {
      if ( this.peers.delete(msg.id) ) this.#changed("bye", { from: msg.id });
      return;
    }
    if ( msg.t === "gone" ) { if ( Number(msg.of) === this.born ) this.#reborn(msg.id); return; }   // stale verdicts on an older load time are ignored
    const born = Number(msg.born);
    if ( !Number.isFinite(born) ) return;
    const d = this.dropped.get(msg.id);
    if ( d && d.born === born ) {   // a page declared dead speaks again with the same load time: it must rejoin as a new page
      this.#say("gone", { to: msg.id, of: born });
      return;
    }
    if ( d ) this.dropped.delete(msg.id);
    const p = this.peers.get(msg.id);
    this.peers.set(msg.id, { born, seen: this.now() });
    if ( !p || p.born !== born ) this.#changed("peer", { from: msg.id, born });
    if ( msg.t === "hello" ) {
      this.#say("here", { to: msg.id });
      if ( typeof msg.prev === "string" && msg.prev !== this.id && this.peers.has(msg.prev) ) this.#probe(msg.prev);
    } else if ( msg.t === "ping" ) this.#say("pong", { to: msg.id, nonce: msg.nonce });
    else if ( msg.t === "pong" ) this.pings.get(msg.nonce)?.(true);
  }

  /** A sibling declared this page dead (it was frozen or cut off): rejoin as the youngest page. */
  #reborn(by) {
    this.born = Math.max(this.now(), this.born + 1);
    this.#log("reborn", { by, born: this.born });
    this.#say("hello");
    this.#changed("reborn");
  }

  #probe(id) {
    const born = this.peers.get(id)?.born;
    this.ping(id).then((alive) => { if ( !alive && this.peers.get(id)?.born === born ) this.#drop(id, born, "prev"); });
  }

  #drop(id, born, why) {
    this.peers.delete(id);
    this.dropped.set(id, { born, at: this.now() });
    this.#log("drop", { peer: id, why });
    this.#say("gone", { to: id, of: born });
    this.#changed("drop", { peer: id });
  }

  #changed(why, extra = {}) {
    this.ver++;
    this.dirty = true;
    this.#log("change", { why, ...extra });
    if ( this.decided ) this.resolve();
  }

  #wait(resolve) {
    const left = this.helloAt + this.settleMs - this.now();
    if ( left <= 0 ) resolve(); else this.setTimer(resolve, left);
  }

  /** Resolves once this page's siblings have had time to answer its hello. */
  settled() {
    return new Promise((resolve) => { if ( this.helloAt === null ) this.waiters.push(resolve); else this.#wait(resolve); });
  }

  /** Is the sibling page alive? (answers within pingMs; the ping is sent twice, at 0 and pingMs/2, so one lost message
   *  is not a death sentence) */
  ping(to) {
    if ( this.stopped ) return Promise.resolve(false);
    const nonce = `${this.id}:${++this.nonce}`;
    return new Promise((resolve) => {
      const done = (alive) => {
        if ( !this.pings.has(nonce) ) return;
        this.pings.delete(nonce); this.clearTimer(timer); this.clearTimer(again); resolve(alive);
      };
      const timer = this.setTimer(() => done(false), this.pingMs);
      const again = this.setTimer(() => { if ( this.pings.has(nonce) ) this.#say("ping", { to, nonce }); }, this.pingMs / 2);
      this.pings.set(nonce, done);
      this.#say("ping", { to, nonce });
    });
  }

  /** Decide now (coalesced): true on exactly one live page of this user. */
  resolve() {
    if ( !this.resolving ) this.resolving = this.#decide().finally(() => { this.resolving = null; });
    return this.resolving;
  }

  async #decide() {
    for ( ;; ) {
      if ( this.stopped ) return this.#set(false);
      const ver = this.ver;
      const lead = leaderOf([{ id: this.id, born: this.born }, ...[...this.peers].map(([id, p]) => ({ id, born: p.born }))]);
      let acting;
      if ( lead.id === this.id ) acting = true;
      else if ( await this.ping(lead.id) ) acting = false;
      else {
        if ( this.peers.get(lead.id)?.born === lead.born ) this.#drop(lead.id, lead.born, "ping");
        continue;
      }
      if ( ver !== this.ver ) continue;   // the page set changed while we waited: decide again
      return this.#set(acting);
    }
  }

  #set(acting) {
    const changed = !this.decided || acting !== this.current;
    this.current = acting;
    this.decided = true;
    if ( changed ) this.#log("acting", { acting });
    if ( changed || this.dirty ) {
      this.dirty = false;
      try { this.onChange({ acting, peers: this.list() }); } catch ( e ) { console.warn("moinen-sync | page onChange", e); }
    }
    return acting;
  }

  /** True on exactly one live page of this user (waits for the settle window). */
  async acting() {
    await this.settled();
    return this.resolve();
  }

  /** The last decision without waiting; false until the first decision (in doubt, do nothing: catchUp makes up for it). */
  actingNow() { return this.decided && this.current && !this.stopped; }

  /** Known sibling pages [{id, born}]. */
  list() { return [...this.peers].map(([id, p]) => ({ id, born: p.born })); }
}
