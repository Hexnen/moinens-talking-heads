// Stage state: pure reducer, no Foundry. The writer (writer.mjs) is the only caller that persists the result.
//
// State = { v, rev, order: entryId[], entries: { [id]: Entry }, pin: entryId|null, combatView }
// Entry = { id, actorUuid, tokenUuid, name, img, depth, emotion, flip, scale, offsetY }  (img + depth: the expression shown, emotion: its key)
//
// Every operation is ABSOLUTE ("set X to Y", never "toggle"), so replaying one twice gives the same result and two
// queued operations never undo each other. Unknown / malformed input is dropped, never thrown on: a bad caller can
// not corrupt the stored state. An entry is a CAST entry, not an actor: five guards made from one actor are five
// entries (each with its own tokenUuid); `name` and `img` are snapshots taken when the GM staged them, so a player
// without permission on the actor still sees them and a secret identity stays hidden.
import { STATE_VERSION, LIMITS, COMBAT_VIEWS } from "./constants.mjs";
import { cleanText, cleanPath } from "./text-pure.mjs";

const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
const own = (o, k) => (isObj(o) && Object.hasOwn(o, k) ? o[k] : undefined);

/** cleanText / cleanPath live in text-pure.mjs (standalone, vendored by other modules); re-exported here. */
export { cleanText, cleanPath };

/** Document UUID shape (Actor.x, Scene.a.Token.b.Actor.c, Compendium.p.q.Actor.x); "" otherwise. */
export function cleanUuid(v) {
  const s = cleanText(v, 200);
  return /^[A-Za-z][A-Za-z0-9-]*(\.[A-Za-z0-9_-]+)+$/.test(s) ? s : "";
}

const num = (v, lo, hi, d) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const RANGES = Object.freeze({ scale: [0.3, 2, 1], offsetY: [-0.5, 0.5, 0] });

/** A clean entry, or null when it has no actor and no image to show. */
export function cleanEntry(raw, id) {
  if (!isObj(raw)) return null;
  const e = {
    id: cleanText(id ?? raw.id, 40),
    actorUuid: cleanUuid(raw.actorUuid),
    tokenUuid: cleanUuid(raw.tokenUuid),
    name: cleanText(raw.name, LIMITS.name),
    img: cleanPath(raw.img),
    depth: cleanPath(raw.depth),
    emotion: cleanText(raw.emotion, LIMITS.emotion),
    flip: raw.flip === true,
    scale: num(raw.scale, ...RANGES.scale),
    offsetY: num(raw.offsetY, ...RANGES.offsetY)
  };
  if (!e.id || (!e.actorUuid && !e.img)) return null;
  return e;
}

export function emptyState() {
  return { v: STATE_VERSION, rev: 0, order: [], entries: {}, pin: null, combatView: "thumbs", slots: {} };
}

/** Any stored value -> a valid state (order and entries agree, pin points at an entry, limits applied). */
export function normalizeState(raw) {
  const s = emptyState();
  if (!isObj(raw)) return s;
  s.rev = Number.isSafeInteger(raw.rev) && raw.rev >= 0 ? raw.rev : 0;
  const entries = isObj(raw.entries) ? raw.entries : {};
  const order = Array.isArray(raw.order) ? raw.order : [];
  for (const id of order) {
    if (typeof id !== "string" || s.entries[id] || s.order.length >= LIMITS.entries) continue;
    const e = cleanEntry(own(entries, id), id);
    if (!e) continue;
    s.entries[id] = e;
    s.order.push(id);
  }
  s.pin = typeof raw.pin === "string" && s.entries[raw.pin] ? raw.pin : null;
  s.combatView = COMBAT_VIEWS.includes(raw.combatView) ? raw.combatView : "thumbs";
  const slots = isObj(raw.slots) ? Object.entries(raw.slots) : [];
  for (const [k, v] of slots.slice(-SLOT_MEMORY)) {
    if (!k || k.length > LIMITS.path + 2 || !isObj(v)) continue;
    s.slots[k] = { l: typeof v.l === "string" ? v.l : null, r: typeof v.r === "string" ? v.r : null };
    const emotion = cleanText(v.emotion, LIMITS.emotion);
    if (emotion) s.slots[k].emotion = emotion;
  }
  return s;
}

/**
 * Where a bust stood is remembered per character (user 2026-11-24: a re-shown character returns to its place).
 * Key: the token, else the actor, else the image. A slot is the pair of neighbour keys it had when taken down, plus
 * the expression key it showed (phase 1a: an expression survives leaving the stage and coming back; the API resolves
 * the key to files again on the next show, so a regenerated expression comes back with its new files).
 */
const SLOT_MEMORY = 48;
export const slotKey = (e) => (e.tokenUuid ? `t:${e.tokenUuid}` : e.actorUuid ? `a:${e.actorUuid}` : `i:${e.img}`);

function rememberSlots(s, ids) {
  const keys = s.order.map((id) => slotKey(s.entries[id]));
  for (const id of ids) {
    const i = s.order.indexOf(id); if (i < 0) continue;
    const k = keys[i];
    delete s.slots[k]; // re-insert so the newest memory is last (oldest are dropped first)
    s.slots[k] = { l: keys[i - 1] ?? null, r: keys[i + 1] ?? null };
    const emotion = s.entries[id].emotion;
    if (emotion) s.slots[k].emotion = emotion;
  }
  const all = Object.keys(s.slots);
  for (const k of all.slice(0, Math.max(0, all.length - SLOT_MEMORY))) delete s.slots[k];
}

/**
 * Index to insert a re-shown entry at: right of the nearest remembered left neighbour still on stage (following the
 * chain of left neighbours when the direct one is gone), else left of the nearest right one, else at the end.
 * So a cleared row comes back in its old order whatever order the busts are re-shown in.
 */
function slotIndex(s, key) {
  if (!s.slots[key]) return s.order.length;
  const keys = s.order.map((id) => slotKey(s.entries[id]));
  for (const [side, shift] of [["l", 1], ["r", 0]]) {
    const seen = new Set([key]);
    for (let k = s.slots[key][side]; k && !seen.has(k); k = s.slots[k]?.[side]) {
      seen.add(k);
      const i = keys.indexOf(k);
      if (i >= 0) return i + shift;
    }
  }
  return s.order.length;
}

/** The expression key remembered for a character taken down earlier (slot memory), or "". */
export const rememberedEmotion = (state, e) => state?.slots?.[slotKey(e)]?.emotion ?? "";

/** The entry already standing for the same token (or, without a token, the same actor), or null. */
export function findSame(state, { actorUuid, tokenUuid }) {
  for (const id of state.order) {
    const e = state.entries[id];
    if (tokenUuid ? e.tokenUuid === tokenUuid : !e.tokenUuid && e.actorUuid && e.actorUuid === actorUuid) return e;
  }
  return null;
}

/**
 * The entry standing for a CHARACTER on a token (api.stage.has / highlight, apiVersion 3; Moinen's Hover Portraits skips
 * its hover then): that token's own entry; for a linked token also any entry of the same actor (it is the same
 * character, staged from the sidebar or from another scene's token). An unlinked token matches only its own entry: one
 * goblin on stage is not every goblin. null when none.
 */
export function stagedFor(state, { actorUuid, tokenUuid, linked = false }) {
  if (!state?.order) return null;
  for (const id of state.order) {
    const e = state.entries[id];
    if (!e) continue;
    if (tokenUuid && e.tokenUuid === tokenUuid) return e;
    if (linked && actorUuid && e.actorUuid === actorUuid) return e;
  }
  return null;
}

const PATCH_KEYS = ["name", "img", "depth", "emotion", "flip", "scale", "offsetY"];
/** What a bust shows (its expression). A re-show of a standing entry keeps them unless the caller lists them in
 *  `op.explicit` (plan §3.3: staging the selection again must not reset the expressions of those already up). */
const LOOK_KEYS = ["img", "depth", "emotion"];

/**
 * Apply one operation. Returns { state, changed, result }. `state` is a NEW object when changed (the input is never
 * mutated); `rev` grows by one per change. `ctx.newId()` makes entry ids (randomID in Foundry, a counter in tests).
 * Operations:
 *  - show    {entry, at?, explicit?}  stage an entry; the same token/actor already on stage is updated in place
 *                              instead, but keeps its img / depth / emotion unless they are named in `explicit`
 *  - hide    {id}              remove one entry
 *  - clear   {}                remove everything (pin too)
 *  - reorder {order}           new order; unknown ids dropped, missing ones keep their relative order at the end
 *  - set     {id, patch}       absolute values for name / img / emotion / flip / scale / offsetY
 *  - pin     {id|null}         GM focus that beats chat and voice; null releases it
 *  - combatView {view}         "thumbs" | "full" | "hidden"
 */
export function applyOp(prev, op, ctx = {}) {
  const base = normalizeState(prev);
  const s = structuredClone(base);
  const type = own(op, "type");
  let result = null;
  switch (type) {
    case "show": {
      const raw = own(op, "entry");
      const probe = cleanEntry(raw, "probe");
      if (!probe) return { state: base, changed: false, result: { error: "badEntry" } };
      const same = findSame(s, probe);
      if (same) {
        const explicit = Array.isArray(own(op, "explicit")) ? op.explicit : [];
        for (const k of PATCH_KEYS) if (raw[k] !== undefined && (!LOOK_KEYS.includes(k) || explicit.includes(k))) same[k] = probe[k];
        result = { id: same.id, updated: true };
        break;
      }
      if (s.order.length >= LIMITS.entries) return { state: base, changed: false, result: { error: "full" } };
      let id = cleanText(ctx.newId?.() ?? "", 40);
      while (!id || s.entries[id]) id = `e${s.rev}-${Math.random().toString(36).slice(2, 8)}`;
      s.entries[id] = { ...probe, id };
      const at = own(op, "at");
      if (Number.isInteger(at) && at >= 0 && at < s.order.length) s.order.splice(at, 0, id);
      else s.order.splice(slotIndex(s, slotKey(probe)), 0, id);
      result = { id, updated: false };
      break;
    }
    case "hide": {
      const id = own(op, "id");
      if (!s.entries[id]) return { state: base, changed: false, result: { error: "noEntry" } };
      rememberSlots(s, [id]);
      delete s.entries[id];
      s.order = s.order.filter((x) => x !== id);
      if (s.pin === id) s.pin = null;
      break;
    }
    case "clear":
      if (!s.order.length && s.pin === null) return { state: base, changed: false, result: null };
      rememberSlots(s, s.order);
      s.order = []; s.entries = {}; s.pin = null;
      break;
    case "reorder": {
      const want = Array.isArray(op.order) ? op.order.filter((id, i, a) => s.entries[id] && a.indexOf(id) === i) : [];
      s.order = [...want, ...s.order.filter((id) => !want.includes(id))];
      break;
    }
    case "set": {
      const e = s.entries[own(op, "id")];
      const patch = own(op, "patch");
      if (!e || !isObj(patch)) return { state: base, changed: false, result: { error: "noEntry" } };
      const clean = cleanEntry({ ...e, ...patch }, e.id);
      if (!clean) return { state: base, changed: false, result: { error: "badEntry" } };
      for (const k of PATCH_KEYS) if (patch[k] !== undefined) e[k] = clean[k];
      break;
    }
    case "pin": {
      const id = own(op, "id");
      if (id !== null && !s.entries[id]) return { state: base, changed: false, result: { error: "noEntry" } };
      s.pin = id;
      break;
    }
    case "combatView": {
      const view = own(op, "view");
      if (!COMBAT_VIEWS.includes(view)) return { state: base, changed: false, result: { error: "badView" } };
      s.combatView = view;
      break;
    }
    default:
      return { state: base, changed: false, result: { error: "badOp" } };
  }
  const changed = JSON.stringify({ ...s, rev: 0 }) !== JSON.stringify({ ...base, rev: 0 });
  if (!changed) return { state: base, changed: false, result };
  s.rev = base.rev + 1;
  return { state: s, changed: true, result };
}
