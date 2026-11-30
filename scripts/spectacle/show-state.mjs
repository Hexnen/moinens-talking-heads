// Spectacle (VS screen / character intro), phase 0: the shared show state. Pure, no Foundry.
// Plan: dev/vs-screen-plan.md §2.1, §2.4, §3.1, §5.
//
// One world setting `spectacle` holds the LAST show; only the writer (the stage writer: th-sync.mjs stageWriter) writes it:
//   { v, rev, id, kind: "vs" | "intro", combatId, sceneId, wrote, at, until, tableMs, payload, stop, skip, queue, stopped }
//   wrote / at / until: table time (server ms); every seat converts them to its own page clock and plays the same
//   instant. `wrote` = when the writer wrote it (measurements: lead needed per seat).
//   stop:  the GM skipped it for everyone (until is cut to the moment of the stop).
//   skip:  the writer decided this VS does not play (a side was empty): every seat that waits for it hears "end" at once.
//   queue: [{ id, at, until }] the earlier shows still running or waiting when this one was written (oldest first): the
//          setting holds only the last show's payload, so this is how a stop reaches the show on screen (review S3) and
//          how a skip write keeps the queue's end (review S4).
//   stopped: [id] the shows this write stopped for everyone (the GM's "skip for everyone").
// A new show never overlaps the earlier ones: it starts at max(now + lead, the end of every live show in the queue).
// Stale state (wave 2 live QA F1): table time is the SERVER's clock (its uptime), which starts again near 0 after a
// server restart while the setting keeps the old run's times. A show written "after now" (wrote > now + CLOCK_SKEW) or
// starting further ahead than FUTURE_MAX is from another clock: it and its whole queue count as finished everywhere
// (isLive, liveEntries, tailOf, joinPlan, busyMs, stopShow, startShow), so the next show is scheduled from now and
// expect() carries no stale tail. A queue entry further ahead than FUTURE_MAX is dropped on its own.
import { sanitizePayload } from "./cast-pure.mjs";

export const SHOW_VERSION = 1;
export const KINDS = Object.freeze(["vs", "intro", "logo"]);   // logo: the logo intro (logo-intro.mjs), a fixed 23 s film (its music + the logo's hold)
/** Show lengths (ms); world settings choose inside these. VS 3.5-10 s, default 6 s; intro 2.5-8 s, default 4.5 s (the
 *  user 2026-11-25: "i vs i intro mogą być dłuższe"; was 3.5-4.5 / 2.5-3.5, plan §3.5, §4.1). The looks scale their beats
 *  over the whole range (vs-layout vsBeats / vsSurges, intro-layout introBeats / introExtras), so a longer show gets more
 *  motion, not a longer still. plus-ultra's gate mirrors vs.max (spectacle-gate.mjs VS_MAX). */
export const LENGTH = Object.freeze({ vs: { min: 3500, max: 10000, def: 6000 }, intro: { min: 2500, max: 8000, def: 4500 }, logo: { min: 23000, max: 23000, def: 23000 } });
/** Lead: time between the write and the start, for every seat to receive the setting and decode the pictures. */
export const LEAD = Object.freeze({ min: 300, max: 5000, def: 1200 });
/** A start further ahead of this seat's clock than this is another clock's time (a broken clock): refused. */
export const FUTURE_MAX = 60000;
/** A show written more than this after a seat's `now` was written on another clock (the server restarted since: wave 2
 *  live QA F1). A seat's table clock is the server's, within a round trip; 15 s also lets a seat 10 s behind still wait. */
export const CLOCK_SKEW = 15000;
/** A seat joining with less than this left does not start the show any more (a flash of the last frames). */
export const LATE_TAIL = 250;
/** How long plus-ultra waits for "start" beyond the lead before it decides that no VS comes (plan §2.4). */
export const DEADLINE_PAD = 2000;
/** At most this many shows are live at once (on screen or waiting); `queue` holds the earlier ones, `stopped` at most twice
 *  this many ids. A new show while QUEUE_MAX are live is refused ("queueFull"): trimming the queue dropped its OLDEST
 *  entry, the show on screen, so "skip for everyone" stopped a show that had not started (wave 2 T2). */
export const QUEUE_MAX = 5;

const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const fin = (v, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
const idish = (v) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(v) ? v : null);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function emptyShow() {
  return { v: SHOW_VERSION, rev: 0, id: "", kind: null, combatId: null, sceneId: null, wrote: 0, at: 0, until: 0, tableMs: 0, payload: null, stop: false, skip: false, queue: [], stopped: [] };
}

export const clampLength = (kind, ms) => { const L = LENGTH[kind] ?? LENGTH.vs; return clamp(Math.round(fin(ms, L.def)), L.min, L.max); };
export const clampLead = (ms) => clamp(Math.round(fin(ms, LEAD.def)), LEAD.min, LEAD.max);

const cleanQueue = (q) => (Array.isArray(q) ? q : []).map((e) => {
  if (!isObj(e) || !idish(e.id)) return null;
  const at = fin(e.at), until = fin(e.until, at);
  return { id: e.id, at, until: Math.max(at, until) };
}).filter(Boolean).slice(-QUEUE_MAX);
const cleanIds = (l) => [...new Set((Array.isArray(l) ? l : []).map(idish).filter(Boolean))].slice(-QUEUE_MAX * 2);

/** Any stored value -> a valid show (an unknown kind or a bad payload = no show). */
export function normalizeShow(raw) {
  const s = emptyShow();
  if (!isObj(raw) || !KINDS.includes(raw.kind)) return s;
  const payload = raw.skip === true ? null : sanitizePayload(raw.kind, raw.payload);
  if (raw.skip !== true && !payload) return s;
  s.rev = Number.isSafeInteger(raw.rev) && raw.rev >= 0 ? raw.rev : 0;
  s.id = idish(raw.id) ?? "";
  if (!s.id) return emptyShow();
  s.kind = raw.kind;
  s.combatId = idish(raw.combatId);
  s.sceneId = idish(raw.sceneId);
  s.at = fin(raw.at);
  s.wrote = Math.min(s.at, fin(raw.wrote, s.at));
  s.tableMs = raw.skip === true ? 0 : clampLength(raw.kind, raw.tableMs);
  s.until = raw.skip === true ? s.at : s.at + s.tableMs;
  if (fin(raw.until, s.until) < s.until) s.until = Math.max(s.at, fin(raw.until)); // a stop cut it short
  s.payload = payload;
  s.stop = raw.stop === true;
  s.skip = raw.skip === true;
  s.queue = cleanQueue(raw.queue).filter((e) => e.id !== s.id);
  s.stopped = cleanIds(raw.stopped);
  return s;
}

/** Is `show` from another run of the server's clock (wave 2 live QA F1)? Written after `now` (beyond CLOCK_SKEW: the clock
 *  went back, a server restart), or starting more than FUTURE_MAX ahead (nonsense, or the same). Not a finite `now`:
 *  nothing can be judged, so stale too. A stale show and its queue are finished. */
export function isStale(show, now) {
  if (!show?.kind) return false;
  if (!Number.isFinite(now)) return true;
  return fin(show.wrote) - now > CLOCK_SKEW || fin(show.at) - now > FUTURE_MAX || fin(show.until) - now > FUTURE_MAX + LENGTH.vs.max;
}
const entryLive = (e, now) => now < e.until && e.at - now <= FUTURE_MAX && e.until - now <= FUTURE_MAX + LENGTH.vs.max;

/** Is `show` still running (or waiting for its start) at table time `now`? */
export const isLive = (show, now) => !!show?.kind && !show.stop && !show.skip && now < show.until && !isStale(show, now);

/** The shows still running or waiting at `now`: the queue's live entries, then `show` itself when live. [{ id, at, until }]
 *  A stale show (isStale) leaves nothing live, its queue neither. */
export function liveEntries(show, now) {
  const s = normalizeShow(show);
  if (isStale(s, now)) return [];
  const out = s.queue.filter((e) => entryLive(e, now));
  if (isLive(s, now)) out.push({ id: s.id, at: s.at, until: s.until });
  return out;
}
/** When the last live show ends (table ms), -Infinity when nothing is live. */
export const tailOf = (show, now) => liveEntries(show, now).reduce((m, e) => Math.max(m, e.until), -Infinity);

/**
 * A new show after `prev`: { v, rev, id, kind, combatId, sceneId, at, until, tableMs, payload, stop, skip }.
 * req = { kind, combatId?, sceneId?, payload, tableMs?, skip? }; ctx = { now (table ms), lead (ms), newId() }.
 * at = max(now + lead, the end of every live show); a skip is written at `now` with no length, and it carries the live
 * shows on in `queue`, so the next show still waits for them (review S4). error "queueFull": QUEUE_MAX shows are live
 * already (`show` is then `prev` unchanged; wave 2 T2), "badKind".
 */
export function startShow(prev, req, ctx) {
  const p = normalizeShow(prev);
  const now = fin(ctx?.now);
  const kind = KINDS.includes(req?.kind) ? req.kind : null;
  if (!kind) return { show: p, error: "badKind" };
  const skip = req.skip === true;
  const payload = skip ? null : sanitizePayload(kind, req.payload);
  const lead = clampLead(ctx?.lead);
  const live = liveEntries(p, now);
  if (!skip && live.length >= QUEUE_MAX) return { show: p, error: "queueFull" };   // a skip adds no live show
  const at = skip ? now : Math.max(now + lead, live.reduce((m, e) => Math.max(m, e.until), -Infinity));
  const tableMs = skip ? 0 : clampLength(kind, req.tableMs);
  let id = idish(ctx?.newId?.()) ?? "";
  if (!id || id === p.id) id = `s${p.rev + 1}x${Math.floor(Math.abs(now)) % 1e6}`;
  return {
    show: { v: SHOW_VERSION, rev: p.rev + 1, id, kind, combatId: idish(req.combatId), sceneId: idish(req.sceneId), wrote: now, at, until: at + tableMs, tableMs, payload, stop: false, skip,
      queue: live.filter((e) => e.id !== id).slice(-QUEUE_MAX), stopped: [] },
    error: null
  };
}

/**
 * The GM stops the show for everyone at table time `now`: the show ON SCREEN (at <= now), which may be an earlier show
 * of the queue and not the last one written (review S3); a show queued behind it keeps its start. Nothing on screen yet
 * (the lead): the next show to start. Unchanged (null) when nothing is live. `stopped` names what to finish.
 */
export function stopShow(prev, now) {
  const p = normalizeShow(prev);
  const t = fin(now);
  const live = liveEntries(p, t);
  if (!live.length) return null;
  let hit = live.filter((e) => e.at <= t);
  if (!hit.length) hit = [live.reduce((a, b) => (b.at < a.at ? b : a))];
  const ids = new Set(hit.map((e) => e.id));
  const next = { ...p, rev: p.rev + 1, queue: p.queue.filter((e) => !ids.has(e.id)), stopped: [...ids] };
  if (ids.has(p.id)) { next.stop = true; next.until = Math.max(p.at, Math.min(p.until, t)); }
  return next;
}

/** "none" | "stale" (another clock's show: isStale) | "pending" (before at) | "playing" | "over" | "stopped" | "skipped"
 *  at table time `now`. */
export function phaseOf(show, now) {
  if (!show?.kind) return "none";
  if (isStale(show, now)) return "stale";
  if (show.skip) return "skipped";
  if (show.stop) return "stopped";
  if (now >= show.until) return "over";
  return now < show.at ? "pending" : "playing";
}

/**
 * Should THIS seat play `show` now, and from where? null when not (none, stopped, skipped, over, too little left, or
 * stale: a start further ahead than FUTURE_MAX or written after now, a clock that cannot be right, isStale). Else { offset, remaining }: offset = ms into
 * the timeline (negative = wait that long; a late joiner starts in the middle), remaining = ms until the end.
 */
export function joinPlan(show, now) {
  if (!show?.kind || show.stop || show.skip) return null;
  if (isStale(show, now)) return null;
  const remaining = show.until - now;
  if (remaining <= LATE_TAIL) return null;
  return { offset: now - show.at, remaining };
}

/** ms until the end of the show this seat plays (0 = nothing). `relevant` = the show is for this seat (scene filter). */
export const busyMs = (show, now, relevant = true) => (relevant && isLive(show, now) ? Math.max(0, Math.round(show.until - now)) : 0);

/**
 * Will a VS play for this combat on this seat? The same conditions on the writer and on every seat (plan §3.1):
 *   c = { enabled (world "VS at combat start"), off (the combat's own switch), playedAt (the combat's flag),
 *         writer (an active writer exists), relevant (the combat is this seat's: scene / game.combat),
 *         breakActive (technical break), mode (this seat's "spectacles": full | static | off), lead (ms) }
 * Returns { deadlineMs } (how long to wait for the "start" hook before deciding that no VS comes), else null.
 * expectWhy() names the first condition that failed ("" when all hold).
 */
export function expectWhy(c) {
  if (!isObj(c)) return "input";
  if (c.enabled !== true) return "disabled";
  if (c.off === true) return "off";
  if (fin(c.playedAt, 0) > 0) return "played";
  if (c.writer !== true) return "noWriter";
  if (c.relevant !== true) return "notMine";
  if (c.breakActive === true) return "break";
  if (c.mode === "off") return "mode";
  return "";
}
/** deadlineMs = lead + pad + c.busy (ms until the shows already running or queued end: the VS is queued behind them,
 *  review S5). */
export const expectVs = (c) => (expectWhy(c) ? null : { deadlineMs: clampLead(c.lead) + DEADLINE_PAD + Math.max(0, Math.round(fin(c.busy, 0))) });

/** The volume of the show's sound from core's interface volume: a muted 0 stays 0 (no sound), only a missing / bad value
 *  falls back to 0.5 (review S6). */
export function uiVolume(raw) {
  const v = typeof raw === "string" && raw.trim() === "" ? NaN : Number(raw ?? NaN);
  return Number.isFinite(v) ? clamp(v, 0, 1) : 0.5;
}

/** Does a show belong on this seat? sceneId set: the seat views that scene. No scene: the seat's combat is the show's
 *  combat, or the show has no combat either (an intro from the actor directory plays for everyone). */
export function showIsMine(show, { sceneId = null, combatId = null } = {}) {
  if (!show?.kind) return false;
  if (show.sceneId) return show.sceneId === sceneId;
  if (show.combatId) return show.combatId === combatId;
  return true;
}
