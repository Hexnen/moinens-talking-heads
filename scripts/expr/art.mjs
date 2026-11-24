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
//       items: { [key]: { label, img, depth, origin, at } } } } }
// v1 ({base, cutout, depth}) is read as a set "base" with one expression "neutral" (lazy migration: nothing is written
// until the GM changes something). Every read goes through normalizeArt(); entryFor() never looks at the v1 fields.
import { cleanPath, cleanText } from "../state.mjs";
import { LIMITS } from "../constants.mjs";

export const ART_VERSION = 2;
export const SET = "base";
export const KEY_RE = /^[a-z0-9_-]{1,40}$/;
/** The starting catalogue (user 2026-11-24, Q2: the 8 basic ones plus "determined", "shy" stays). */
export const EMOTIONS = Object.freeze(["neutral", "smile", "laugh", "sad", "angry", "surprise", "shy", "worry", "determined"]);
export const MAX_ITEMS = 64;
const ORIGINS = ["anchor", "gen", "upload", "fixture"];

const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);
const cleanKey = (k) => (typeof k === "string" && KEY_RE.test(k) ? k : "");
const posInt = (v) => (Number.isSafeInteger(v) && v > 0 && v <= 16384 ? v : 0);

function cleanItem(raw) {
  if (!isObj(raw)) return null;
  const img = cleanPath(raw.img);
  if (!img) return null;
  const it = { label: cleanText(raw.label, 40), img, depth: cleanPath(raw.depth), origin: ORIGINS.includes(raw.origin) ? raw.origin : "upload" };
  if (Number.isFinite(raw.at)) it.at = raw.at;
  return it;
}

function cleanSet(raw) {
  const set = { id: "", canvas: null, default: "", order: [], items: {} };
  if (!isObj(raw)) return set;
  set.id = /^[A-Za-z0-9_-]{1,40}$/.test(raw.id ?? "") ? raw.id : "";
  const w = posInt(own(raw.canvas, "w")), h = posInt(own(raw.canvas, "h"));
  if (w && h) set.canvas = { w, h };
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
  return set;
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
