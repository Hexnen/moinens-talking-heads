// Expressions (plan dev/expressions-plan.md, phase 1a, with the user's decisions of §14): pure data, no Foundry.
//
// An expression is a WHOLE image: a variation of the portrait at exactly the portrait's size, with its own cutout and
// its own depth map (no head patch). The set lives on the BASE actor (never matched by name), so five guards made
// from one actor share it while each stage entry shows its own expression.
//
// flags["moinens-talking-heads"].art (v2):
//   { v: 2, displayName?, heightMul?, offsetY?, flip?,             bust fields, unchanged from v1
//     sets: { base: {                                               the only set until poses (phase 5)
//       id, canvas: {w, h} | null, default: "neutral", order: [key...],
//       anchor: null | { img, depth, raw, keyed, keyColor, src, model, quality, cost, at },     phase 2 (generation)
//       items: { [key]: { label, img, depth, origin, at,
//                         raw?, keyed?, level?, model?, quality?, cost?, anchorAt?, history?: [{img, depth, raw, keyed, level, at}],
//                         depthPending?: {approved, at, tries} } },                 a batch depth map approved, not yet ordered (wave-2 L2)
//       unprocessed?: { [key]: {raw, kind, r, ...} } } } }        paid Now pictures whose processing failed (wave-2 L6)
//   anchor.thenFailed?: {keys, error, at}: the expressions this batch anchor was to send could not be sent (wave-2 L1)
//   vsStrip?: path of the VS eye strip (4 : 1 band), vsStripGen?: {raw, crop, model, quality, cost, at, error?, history?}
//   (how the workshop made it, strip.mjs: the raw picture is kept so the band can be cut again without a new call)
//   vsEyes?: {src, x, y, w, h}: the GM's manual eye frame on the VS picture `src` (shares 0..1, 4 : 1; eyes.mjs): the
//   character's band when it has no strip (generated strip > manual frame > the default mystery eyes)
//   introPose?: path of the character intro's POSE picture (a dramatic full-figure pose cut out on transparency;
//   dev/vs-screen-plan.md §4: the intro shows it instead of the portrait; none = the portrait / cutout)
//   introPoseGen?: {raw, keyColor, model, quality, cost, at, error?, history?} (how the workshop made it, pose.mjs: the raw
//   picture on the key colour is kept; history = the last POSE_HISTORY versions, the GM picks a good one)
//   refSheet?: path of the CHARACTER REFERENCE SHEET (a full-body sheet of the character, optional; nothing in the module
//   makes it yet). When set, the intro pose is generated with it as the second reference and takes the whole outfit from it.
//   introPoseRef?: path of the GM's POSE REFERENCE (optional, set in the workshop): when set, the intro pose copies only
//   the body pose from it (sent as the last reference); introPoseGen.poseRef / history[].poseRef = the one a version used.
// Phase 2: the anchor = one paid repaint of the portrait on a flat key colour at the portrait's exact size (user §14 Q1);
// it IS the neutral expression. Every other expression is a whole-image edit of the anchor's keyed picture (`keyed`,
// portrait size, lossless: WebP VP8L, older ones PNG), cut out by chroma (`img`, WebP with alpha; older ones PNG; expr/webp.mjs) with its own depth map (`depth`). `raw` = the
// provider's own bytes (lossless, as returned). `anchorAt` = the anchor it was made from (a newer anchor = "old anchor").
// v1 ({base, cutout, depth}) is read as a set "base" with one expression "neutral" (lazy migration: nothing is written
// until the GM changes something). Every read goes through normalizeArt(); entryFor() never looks at the v1 fields.
import { cleanPath, cleanText } from "../state.mjs";
import { LIMITS } from "../constants.mjs";
import { cleanCrop } from "./strip.mjs";
import { cleanEyes } from "./eyes.mjs";
import { POSE_HISTORY } from "./pose.mjs";

export const ART_VERSION = 2;
export const SET = "base";
export const KEY_RE = /^[a-z0-9_-]{1,40}$/;
/** The starting catalogue (user 2026-11-24, Q2: the 8 basic ones plus "determined", "shy" stays). */
export const EMOTIONS = Object.freeze(["neutral", "smile", "laugh", "sad", "angry", "surprise", "shy", "worry", "determined"]);
export const MAX_ITEMS = 64;
const ORIGINS = ["anchor", "gen", "upload", "fixture"];
export const MAX_HISTORY = 3;
const QUALITIES = ["low", "medium", "high", "xhigh", "max", "auto"];
const finite = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const shortText = (v, n = 60) => (typeof v === "string" ? v.replace(/[^\w.:/ -]/g, "").slice(0, n) : "");

const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const cleanKey = (k) => (typeof k === "string" && KEY_RE.test(k) ? k : "");
const posInt = (v) => (Number.isSafeInteger(v) && v > 0 && v <= 16384 ? v : 0);

/** Optional generation fields shared by items, history entries and the anchor (only the valid ones are kept). */
function genFields(raw, out) {
  for (const k of ["raw", "keyed"]) { const v = cleanPath(raw[k]); if (v) out[k] = v; }
  if ([1, 2, 3].includes(raw.level)) out.level = raw.level;
  const model = shortText(raw.model); if (model) out.model = model;
  if (QUALITIES.includes(raw.quality)) out.quality = raw.quality;
  const cost = finite(raw.cost); if (cost !== undefined && cost >= 0) out.cost = cost;
  const anchorAt = finite(raw.anchorAt); if (anchorAt !== undefined) out.anchorAt = anchorAt;
  return out;
}

function cleanHistory(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const h of raw) {
    if (out.length >= MAX_HISTORY) break;
    if (!isObj(h)) continue;
    const img = cleanPath(h.img);
    if (!img) continue;
    const e = genFields(h, { img, depth: cleanPath(h.depth) });
    if (Number.isFinite(h.at)) e.at = h.at;
    out.push(e);
  }
  return out;
}

function cleanItem(raw) {
  if (!isObj(raw)) return null;
  const img = cleanPath(raw.img);
  if (!img) return null;
  const it = { label: cleanText(raw.label, 40), img, depth: cleanPath(raw.depth), origin: ORIGINS.includes(raw.origin) ? raw.origin : "upload" };
  if (Number.isFinite(raw.at)) it.at = raw.at;
  genFields(raw, it);
  const history = cleanHistory(raw.history);
  if (history.length) it.history = history;
  const dp = cleanDepthPending(raw.depthPending);
  if (dp) it.depthPending = dp;
  return it;
}

/** item.depthPending (wave-2 L2): the GM approved a batch depth map for this picture; cleared once it is ordered. */
function cleanDepthPending(raw) {
  if (!isObj(raw)) return null;
  const approved = finite(raw.approved);
  if (approved === undefined || approved < 0) return null;
  const tries = Number.isSafeInteger(raw.tries) && raw.tries > 0 ? Math.min(raw.tries, 99) : 0;
  return { approved, at: finite(raw.at) ?? 0, ...(tries ? { tries } : {}) };
}

/** set.unprocessed[key] (wave-2 L6): a paid Now picture whose processing failed; enough to process it again for free. */
function cleanUnprocessedNote(raw) {
  if (!isObj(raw)) return null;
  const n = genFields(raw, {});
  delete n.keyed;
  if (!n.raw) return null;
  n.kind = raw.kind === "anchor" ? "anchor" : "expr";
  n.r = typeof raw.r === "string" && /^[a-z0-9]{1,12}$/i.test(raw.r) ? raw.r : "";
  if (["cyan", "magenta", "green"].includes(raw.keyColor)) n.keyColor = raw.keyColor;
  const w = posInt(own(raw.canvas, "w")), h = posInt(own(raw.canvas, "h"));
  if (w && h) n.canvas = { w, h };
  if (/^[A-Za-z0-9_-]{1,40}$/.test(raw.setId ?? "")) n.setId = raw.setId;
  const src = cleanPath(raw.src); if (src) n.src = src;
  const ap = finite(own(raw.depthGen, "approved"));
  if (ap !== undefined && ap >= 0) n.depthGen = { approved: ap, mode: raw.depthGen.mode === "batch" ? "batch" : "now" };
  n.error = cleanText(raw.error, 300);
  n.at = finite(raw.at) ?? 0;
  return n;
}

function cleanAnchor(raw) {
  if (!isObj(raw)) return null;
  const img = cleanPath(raw.img), keyed = cleanPath(raw.keyed);
  if (!img || !keyed) return null;   // an anchor is usable only with its cutout AND its keyed picture (the edit source)
  const a = genFields(raw, { img, depth: cleanPath(raw.depth), keyed });
  a.keyColor = ["cyan", "magenta", "green"].includes(raw.keyColor) ? raw.keyColor : "cyan";
  const src = cleanPath(raw.src); if (src) a.src = src;
  a.at = Number.isFinite(raw.at) ? raw.at : 0;
  // when the expressions this anchor was to send (a batch's `then`) went out: a replayed batch result sends them once
  if (Number.isFinite(raw.thenAt)) a.thenAt = raw.thenAt;
  // ... and when that could not be done (wave-2 L1): the keys stay missing and the workshop says why
  if (isObj(raw.thenFailed) && Array.isArray(raw.thenFailed.keys)) {
    const keys = [...new Set(raw.thenFailed.keys.map(cleanKey).filter(Boolean))].slice(0, MAX_ITEMS);
    if (keys.length) a.thenFailed = { keys, error: cleanText(raw.thenFailed.error, 300), at: finite(raw.thenFailed.at) ?? 0 };
  }
  return a;
}

function cleanSet(raw) {
  const set = { id: "", canvas: null, default: "", order: [], items: {}, anchor: null };
  if (!isObj(raw)) return set;
  set.id = /^[A-Za-z0-9_-]{1,40}$/.test(raw.id ?? "") ? raw.id : "";
  const w = posInt(own(raw.canvas, "w")), h = posInt(own(raw.canvas, "h"));
  if (w && h) set.canvas = { w, h };
  set.anchor = cleanAnchor(raw.anchor);
  const items = isObj(raw.items) ? raw.items : {};
  // order first (the GM's order), then any item the order forgot, in key order of the object
  const keys = [...(Array.isArray(raw.order) ? raw.order : []), ...Object.keys(items)];
  for (const k of keys) {
    const key = cleanKey(k);
    if (!key || set.items[key] || set.order.length >= MAX_ITEMS) continue;
    const it = cleanItem(own(items, key));
    if (!it) continue;
    set.items[key] = it; set.order.push(key);
  }
  const d = cleanKey(raw.default);
  set.default = set.items[d] ? d : set.items.neutral ? "neutral" : (set.order[0] ?? "");
  if (isObj(raw.unprocessed)) {
    const un = {};
    for (const k of Object.keys(raw.unprocessed).slice(0, MAX_ITEMS)) {
      const key = cleanKey(k), n = key ? cleanUnprocessedNote(own(raw.unprocessed, k)) : null;
      if (n) un[key] = n;
    }
    if (Object.keys(un).length) set.unprocessed = un;
  }
  return set;
}

function cleanStripEntry(raw) {
  const e = genFields(raw, {});
  delete e.keyed; delete e.level; delete e.anchorAt;
  if (e.raw) e.crop = cleanCrop(raw.crop);
  if (Number.isFinite(raw.at)) e.at = raw.at;
  return e;
}
/** art.vsStripGen: {raw?, crop?, model?, quality?, cost?, at?, error?: {code, text, at}, history?: [{img, raw, crop, ...}]}. */
function cleanStripGen(raw) {
  if (!isObj(raw)) return null;
  const g = cleanStripEntry(raw);
  if (isObj(raw.error) && ["moderation", "failed"].includes(raw.error.code)) {
    g.error = { code: raw.error.code, text: cleanText(raw.error.text, 300), at: Number.isFinite(raw.error.at) ? raw.error.at : 0 };
  }
  const history = [];
  for (const h of Array.isArray(raw.history) ? raw.history : []) {
    if (history.length >= MAX_HISTORY) break;
    const img = isObj(h) ? cleanPath(h.img) : "";
    if (img) history.push({ img, ...cleanStripEntry(h) });
  }
  if (history.length) g.history = history;
  return Object.keys(g).length ? g : null;
}

const KEY_IDS = ["cyan", "magenta", "green"];
function cleanPoseEntry(raw) {
  const e = genFields(raw, {});
  delete e.keyed; delete e.level; delete e.anchorAt;
  if (e.raw && KEY_IDS.includes(raw.keyColor)) e.keyColor = raw.keyColor;
  const poseRef = e.raw ? cleanPath(raw.poseRef) : "";
  if (poseRef) e.poseRef = poseRef;
  if (Number.isFinite(raw.at)) e.at = raw.at;
  return e;
}
/** art.introPoseGen: {raw?, keyColor?, poseRef?, model?, quality?, cost?, at?, error?: {code, text, at}, history?: [{img, raw, ...}]}. */
function cleanPoseGen(raw) {
  if (!isObj(raw)) return null;
  const g = cleanPoseEntry(raw);
  if (isObj(raw.error) && ["moderation", "failed"].includes(raw.error.code)) {
    g.error = { code: raw.error.code, text: cleanText(raw.error.text, 300), at: Number.isFinite(raw.error.at) ? raw.error.at : 0 };
  }
  const history = [];
  for (const h of Array.isArray(raw.history) ? raw.history : []) {
    if (history.length >= POSE_HISTORY) break;
    const img = isObj(h) ? cleanPath(h.img) : "";
    if (img) history.push({ img, ...cleanPoseEntry(h) });
  }
  if (history.length) g.history = history;
  return Object.keys(g).length ? g : null;
}

/**
 * Any stored flag value (v1, v2, garbage) -> a clean v2 art. Never throws. The bust fields are kept as they are read
 * by entryFor (displayName text; numbers / flip passed through when valid).
 */
export function normalizeArt(raw) {
  const art = { v: ART_VERSION, sets: { [SET]: cleanSet(null) } };
  if (!isObj(raw)) return art;
  const name = cleanText(raw.displayName, LIMITS.name);
  if (name) art.displayName = name;
  for (const k of ["heightMul", "offsetY"]) if (typeof raw[k] === "number" && Number.isFinite(raw[k])) art[k] = raw[k];
  if (typeof raw.flip === "boolean") art.flip = raw.flip;
  // VS eye strip (the no-names VS screen): a wide band of the eyes, about 4 : 1 (dev/vs-screen-plan.md, phase 2)
  const strip = cleanPath(raw.vsStrip);
  if (strip) art.vsStrip = strip;
  // how the workshop made it (strip.mjs): the raw picture (re-crop without a new call), the band centre, the last error
  const sg = cleanStripGen(raw.vsStripGen);
  if (sg) art.vsStripGen = sg;
  // the GM's manual eye frame on the VS picture (eyes.mjs)
  const eyes = cleanEyes(raw.vsEyes);
  if (eyes) art.vsEyes = eyes;
  // the character intro's pose (a cut-out picture; without it the intro shows the portrait / cutout)
  const pose = cleanPath(raw.introPose);
  if (pose) art.introPose = pose;
  const pg = cleanPoseGen(raw.introPoseGen);
  if (pg) art.introPoseGen = pg;
  // the character reference sheet (full body; made elsewhere later): the pose takes the whole outfit from it
  const sheet = cleanPath(raw.refSheet);
  if (sheet) art.refSheet = sheet;
  // the GM's pose reference (the pose copies only the body pose from it)
  const poseRef = cleanPath(raw.introPoseRef);
  if (poseRef) art.introPoseRef = poseRef;
  if (raw.v === ART_VERSION && isObj(raw.sets)) {
    art.sets[SET] = cleanSet(own(raw.sets, SET));
    return art;
  }
  // v1: one picture (cutout, else the original) and its map become the neutral expression
  const img = cleanPath(raw.cutout) || cleanPath(raw.base);
  if (img) art.sets[SET] = cleanSet({ default: "neutral", order: ["neutral"], items: { neutral: { img, depth: raw.depth, origin: "anchor" } } });
  return art;
}

/**
 * The files to show for `key` (null / "" = the set's default). Returns {key, img, depth} or {error}:
 * "noSet" (the actor has no expressions at all) or "noKey" (no such expression). Each expression has its own depth
 * map; "" = shown flat.
 */
export function resolveExpression(art, key = null) {
  const set = art?.sets?.[SET];
  if (!set?.order?.length) return { error: "noSet" };
  const k = key === null || key === undefined || key === "" ? set.default : cleanKey(key);
  const it = k ? set.items[k] : null;
  if (!it) return { error: "noKey" };
  return { key: k, img: it.img, depth: it.depth };
}

/** The expressions of an art in the GM's order: [{key, label, img, depth, isDefault}]. */
export function listExpressions(art) {
  const set = art?.sets?.[SET];
  if (!set) return [];
  return set.order.map((key) => ({ key, label: set.items[key].label || key, img: set.items[key].img, depth: set.items[key].depth, isDefault: key === set.default }));
}

/** The stage `set` patch for an expression: {emotion, img, depth}, or {error} (see resolveExpression). */
export function expressionPatch(art, key) {
  const r = resolveExpression(art, key);
  return r.error ? r : { emotion: r.key, img: r.img, depth: r.depth };
}

/**
 * May this user change this stage entry's expression? (user 2026-11-24, Q3: a player only for their own character,
 * and only when the GM's world setting allows it.) Plain inputs so it is testable:
 * {isGM, allowed (world setting), entry, ownsBase (owner of the entry's base actor), ownsToken (owner of the token's
 * actor; true when the entry has no token)}. Returns "" when permitted, else the error code.
 */
export function expressionDenied({ isGM, allowed, entry, ownsBase, ownsToken }) {
  if (isGM) return "";
  if (!allowed) return "notPermitted";
  if (!entry?.actorUuid) return "noActor";
  if (!ownsBase || !ownsToken) return "notOwner";
  return "";
}

/**
 * Trailing per-user rate limit (a player at most one change per `ms`; a burst ends on its LAST request, the ones in
 * between resolve {superseded: true} without a write). `now` / `timer` are injectable for tests.
 */
export function makeThrottle(ms = 1000, { now = () => Date.now(), timer = (f, t) => setTimeout(f, t) } = {}) {
  const last = new Map(), waiting = new Map();
  return function throttle(userId, run) {
    const wait = (last.get(userId) ?? -Infinity) + ms - now();
    if (wait <= 0 && !waiting.has(userId)) { last.set(userId, now()); return Promise.resolve().then(run); }
    waiting.get(userId)?.resolve({ superseded: true });
    return new Promise((resolve, reject) => {
      const slot = { resolve };
      waiting.set(userId, slot);
      timer(() => {
        if (waiting.get(userId) !== slot) return;
        waiting.delete(userId); last.set(userId, now());
        Promise.resolve().then(run).then(resolve, reject);
      }, Math.max(0, wait));
    });
  };
}

// ------------------------------------------------------------------------------------------------ phase 2: writes
// Pure: each takes a normalized art and returns a NEW normalized art (the caller saves the whole flag with _replace, so
// removed keys and trimmed history really go away). Nothing here touches Foundry.

const clone = (o) => JSON.parse(JSON.stringify(o));
/** Catalogue order first (neutral, smile, ...), then the GM's own keys in their old order. */
function sortOrder(order) {
  const rank = (k) => { const i = EMOTIONS.indexOf(k); return i < 0 ? EMOTIONS.length : i; };
  return order.map((k, i) => [k, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([k]) => k);
}
function pushHistory(prev) {
  if (!prev) return [];
  const { history = [], label, origin, ...cur } = prev;
  return [cur, ...history].slice(0, MAX_HISTORY);
}

/**
 * The anchor arrived: it becomes the set's anchor AND the neutral expression (user §14 Q1). The set gets its id (folder
 * of the files) and canvas (= the portrait's size, every file of the set has it) when it has none yet. The previous
 * neutral goes to its history.
 */
export function putAnchor(art, { setId, canvas, anchor }) {
  const a = clone(normalizeArt(art));
  const set = a.sets[SET];
  if (setId && (!set.id || !set.anchor)) set.id = setId; // the first anchor of a fixture / upload set opens its own folder
  if (canvas?.w && canvas?.h) set.canvas = { w: canvas.w, h: canvas.h };
  set.anchor = anchor;
  const prev = set.items.neutral;
  set.items.neutral = { label: prev?.label ?? "", img: anchor.img, depth: anchor.depth ?? "", origin: "anchor", at: anchor.at,
    raw: anchor.raw, keyed: anchor.keyed, model: anchor.model, quality: anchor.quality, cost: anchor.cost, anchorAt: anchor.at,
    history: pushHistory(prev) };
  if (!set.order.includes("neutral")) set.order.unshift("neutral");
  set.order = sortOrder(set.order);
  if (!set.default || !set.items[set.default]) set.default = "neutral";
  if (set.unprocessed) delete set.unprocessed.neutral;   // a new anchor replaces a paid one that was never processed
  return normalizeArt(a);
}

/** A generated (or regenerated) expression: the old files go to its history (MAX_HISTORY), the key joins the order. */
export function putExpression(art, key, item) {
  if (!KEY_RE.test(key ?? "")) throw new Error("badKey");
  const a = clone(normalizeArt(art));
  const set = a.sets[SET];
  const prev = set.items[key];
  set.items[key] = { label: prev?.label ?? item.label ?? "", origin: "gen", ...item, history: pushHistory(prev) };
  if (!set.order.includes(key)) set.order.push(key);
  set.order = sortOrder(set.order);
  if (!set.default || !set.items[set.default]) set.default = set.items.neutral ? "neutral" : key;
  if (set.unprocessed) delete set.unprocessed[key];
  const tf = set.anchor?.thenFailed;
  if (tf) { tf.keys = tf.keys.filter((k) => k !== key); if (!tf.keys.length) delete set.anchor.thenFailed; }
  return normalizeArt(a);
}

/**
 * Mark (pending = {approved, at, tries?}) or clear (null) the approved batch depth map of `keys` (wave-2 L2). Only items
 * that exist; null when nothing changes (so the caller writes nothing).
 */
export function setDepthPending(art, keys, pending) {
  const a = clone(normalizeArt(art));
  const items = a.sets[SET].items;
  let changed = false;
  for (const k of keys ?? []) {
    const it = items[k];
    if (!it) continue;
    if (pending) { it.depthPending = { approved: Number(pending.approved) || 0, at: Number(pending.at) || 0, ...(pending.tries ? { tries: pending.tries } : {}) }; changed = true; }
    else if (it.depthPending) { delete it.depthPending; changed = true; }
  }
  return changed ? normalizeArt(a) : null;
}

/** Keys of a set whose approved batch depth map was not ordered yet: [[key, depthPending]]. */
export function depthPendingOf(art) {
  const items = normalizeArt(art).sets[SET].items;
  return Object.entries(items).filter(([, it]) => it.depthPending).map(([k, it]) => [k, it.depthPending]);
}

/** The expressions batch anchor `raw` was to send could not be sent (wave-2 L1). null = not this anchor. */
export function setAnchorThenFailed(art, raw, { keys, error, at }) {
  const a = clone(normalizeArt(art));
  const an = a.sets[SET].anchor;
  if (!an || !raw || an.raw !== raw) return null;
  an.thenFailed = { keys: [...(keys ?? [])], error: String(error ?? ""), at: Number(at) || 0 };
  return normalizeArt(a);
}

/** Remember (note = {raw, kind, r, ...}) or forget (null) a paid Now picture whose processing failed (wave-2 L6). */
export function setUnprocessed(art, key, note) {
  if (!KEY_RE.test(key ?? "")) return null;
  const a = clone(normalizeArt(art));
  const set = a.sets[SET];
  if (note) set.unprocessed = { ...(set.unprocessed ?? {}), [key]: note };
  else if (set.unprocessed?.[key]) delete set.unprocessed[key];
  else return null;
  return normalizeArt(a);
}

/** Back to the previous version of an expression (free: the files are still on disk). null when there is none. */
export function revertExpression(art, key) {
  const a = clone(normalizeArt(art));
  const it = a.sets[SET].items[key];
  if (!it?.history?.length) return null;
  const [prev, ...rest] = it.history;
  const { history, ...cur } = it;
  a.sets[SET].items[key] = { label: it.label, origin: key === "neutral" && it.origin === "anchor" ? "anchor" : it.origin, ...prev, history: [...rest, cur].slice(0, MAX_HISTORY) };
  return normalizeArt(a);
}

/**
 * Mark that the expressions a batch anchor brought along (`then`) were sent, once (wave-1 L4: ai-gen may run a handler
 * again when its marker could not be written). null = not this anchor (`raw` = its raw picture) or already marked.
 */
export function markAnchorThen(art, raw, at) {
  const a = clone(normalizeArt(art));
  const an = a.sets[SET].anchor;
  if (!an || !raw || an.raw !== raw || Number.isFinite(an.thenAt)) return null;
  an.thenAt = Number.isFinite(at) ? at : 0;
  return normalizeArt(a);
}

/** Set (or clear with "") the depth map of one expression. */
export function setExpressionDepth(art, key, depth) {
  const a = clone(normalizeArt(art));
  const it = a.sets[SET].items[key];
  if (!it) return null;
  it.depth = depth || "";
  if (it.depth) delete it.depthPending;
  if (key === "neutral" && a.sets[SET].anchor && it.img === a.sets[SET].anchor.img) a.sets[SET].anchor.depth = it.depth;
  return normalizeArt(a);
}

/**
 * Workshop status of one key: "missing" (no file), "ok", "flat" (no depth map), "oldAnchor" (made from an earlier
 * anchor; still usable), "noAnchor" (made before / without any anchor: uploads, fixtures, v1).
 */
export function expressionStatus(art, key) {
  const set = art?.sets?.[SET];
  const it = set?.items?.[key];
  if (!it) return "missing";
  const anchorAt = set.anchor?.at;
  if (key !== "neutral" || it.origin !== "anchor") {
    if (anchorAt === undefined) return it.origin === "gen" ? "noAnchor" : (it.depth ? "ok" : "flat");
    if (it.origin === "gen" && it.anchorAt !== anchorAt) return "oldAnchor";
  }
  return it.depth ? "ok" : "flat";
}

// ------------------------------------------------------------------------------------------------ VS eye strip writes

/** A generated strip arrived: art.vsStrip = the band, the previous strip (if any) goes to the history. */
export function putStrip(art, { img, raw, crop, model, quality, cost, at }) {
  const a = clone(normalizeArt(art));
  const prev = a.vsStrip ? { img: a.vsStrip, ...(a.vsStripGen ?? {}) } : null;
  const history = [...(prev ? [stripHistoryEntry(prev)] : []), ...(a.vsStripGen?.history ?? [])].slice(0, MAX_HISTORY);
  a.vsStrip = img;
  a.vsStripGen = { raw, crop, model, quality, cost, at, ...(history.length ? { history } : {}) };
  return normalizeArt(a);
}
function stripHistoryEntry(e) {
  const { history, error, ...rest } = e;
  return rest;
}

/** The band cut again from the same raw picture (free). null when the strip has no raw picture. */
export function recropStrip(art, { img, crop }) {
  const a = clone(normalizeArt(art));
  if (!a.vsStripGen?.raw || !img) return null;
  a.vsStrip = img;
  a.vsStripGen.crop = crop;
  return normalizeArt(a);
}

/** Back to the previous strip (free). null when there is none. */
export function revertStrip(art) {
  const a = clone(normalizeArt(art));
  const hist = a.vsStripGen?.history ?? [];
  if (!hist.length) return null;
  const [prev, ...rest] = hist;
  const cur = a.vsStrip ? stripHistoryEntry({ img: a.vsStrip, ...a.vsStripGen }) : null;
  const { img, ...gen } = prev;
  a.vsStrip = img;
  const history = [...rest, ...(cur ? [cur] : [])].slice(0, MAX_HISTORY);
  a.vsStripGen = { ...gen, ...(history.length ? { history } : {}) };
  return normalizeArt(a);
}

/** Remember (or clear with null) why the last strip try failed; the current strip, if any, stays. */
export function setStripError(art, error) {
  const a = clone(normalizeArt(art));
  const g = a.vsStripGen ?? {};
  if (error) g.error = { code: error.code === "moderation" ? "moderation" : "failed", text: String(error.text ?? ""), at: error.at ?? 0 };
  else delete g.error;
  a.vsStripGen = g;
  return normalizeArt(a);
}

/** The manual eye frame set ({src, x, y, w, h}) or cleared (null). null when a frame to set is not valid. */
export function setEyes(art, frame) {
  const a = clone(normalizeArt(art));
  if (frame == null) { delete a.vsEyes; return normalizeArt(a); }
  const e = cleanEyes(frame);
  if (!e) return null;
  a.vsEyes = e;
  return normalizeArt(a);
}

// ------------------------------------------------------------------------------------------------ intro pose writes

const poseEntry = ({ history, error, ...rest }) => rest;
const currentPose = (a) => (a.introPose ? poseEntry({ img: a.introPose, ...(a.introPoseGen ?? {}) }) : null);

/** A generated pose arrived: art.introPose = its cutout, the previous pose (if any) goes to the front of the history. */
export function putPose(art, { img, raw, keyColor, poseRef, model, quality, cost, at }) {
  const a = clone(normalizeArt(art));
  const prev = currentPose(a);
  const history = [...(prev ? [prev] : []), ...(a.introPoseGen?.history ?? [])].slice(0, POSE_HISTORY);
  a.introPose = img;
  a.introPoseGen = { raw, keyColor, poseRef, model, quality, cost, at, ...(history.length ? { history } : {}) };
  return normalizeArt(a);
}

/**
 * Use history version `index` (free): it becomes the pose, the current one goes to the front of the history (so "back"
 * = pickPose(art, 0) swaps the two newest). null when there is no such version.
 */
export function pickPose(art, index = 0) {
  const a = clone(normalizeArt(art));
  const hist = a.introPoseGen?.history ?? [];
  if (!Number.isInteger(index) || index < 0 || index >= hist.length) return null;
  const { img, ...gen } = hist[index];
  const cur = currentPose(a);
  const history = [...(cur ? [cur] : []), ...hist.filter((_, i) => i !== index)].slice(0, POSE_HISTORY);
  a.introPose = img;
  a.introPoseGen = { ...gen, ...(history.length ? { history } : {}) };
  return normalizeArt(a);
}

/** Stop using the pose (the intro shows the portrait again); it stays first in the history. null when there is none. */
export function clearPose(art) {
  const a = clone(normalizeArt(art));
  const cur = currentPose(a);
  if (!cur) return null;
  const history = [cur, ...(a.introPoseGen?.history ?? [])].slice(0, POSE_HISTORY);
  delete a.introPose;
  a.introPoseGen = { history };
  return normalizeArt(a);
}

/** Remember (or clear with null) why the last pose try failed; the current pose, if any, stays. */
export function setPoseError(art, error) {
  const a = clone(normalizeArt(art));
  const g = a.introPoseGen ?? {};
  if (error) g.error = { code: error.code === "moderation" ? "moderation" : "failed", text: String(error.text ?? ""), at: error.at ?? 0 };
  else delete g.error;
  a.introPoseGen = g;
  return normalizeArt(a);
}

/** Set (a path) or clear ("" / null) the GM's pose reference; the poses made so far keep theirs. null when a path is not valid. */
export function setPoseRef(art, path) {
  const a = clone(normalizeArt(art));
  if (path == null || path === "") { delete a.introPoseRef; return normalizeArt(a); }
  const p = cleanPath(path);
  if (!p) return null;
  a.introPoseRef = p;
  return normalizeArt(a);
}
