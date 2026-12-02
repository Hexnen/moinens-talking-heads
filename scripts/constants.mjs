import { PATH_MAX } from "./text-pure.mjs";

export const MODULE_ID = "moinens-talking-heads";
export const STAGE_SETTING = "stage";
export const QUERY_OP = `${MODULE_ID}.op`;
export const STATE_VERSION = 1;
/** Limits that keep one setting write small and a bad caller harmless. */
export const LIMITS = Object.freeze({ entries: 24, name: 80, path: PATH_MAX, emotion: 40 });
export const COMBAT_VIEWS = Object.freeze(["thumbs", "full", "hidden"]);
/** Where a bust's name tag stands (client setting "namePlace", user 2026-12-02): just above the head; on the bust's very
 *  bottom edge (the default); or there only while the pointer is over that bust. */
export const NAME_PLACES = Object.freeze(["top", "bottom", "hover"]);
export const NAME_PLACE_DEFAULT = "bottom";
/** The name tag place of a stored setting value (anything unknown = the default). Pure. */
export const namePlace = (v) => (NAME_PLACES.includes(v) ? v : NAME_PLACE_DEFAULT);
/**
 * The one way the module reads a setting it may read before it is registered (cleanup TH-8; the place moinen-sync S9
 * `settings.get` will take over): game.settings.get(ns, key) as it is, or `fallback` when the read throws (not registered
 * yet, no game). No `??` here: a caller that also wants a fallback for a stored null / undefined keeps its own.
 */
export function setting(key, fallback, ns = MODULE_ID) {
  try { return game.settings.get(ns, key); } catch { return fallback; }
}
/** Reduced motion (proposal §5): the OS / browser preference or this device's module setting. */
export function reducedMotion() {
  const own = !!setting("reducedMotion", false);
  return own || !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
}

/** A GPU texture (or picture probe) whose load failed is tried again after this long (wave-1 review L3): a network
 *  blip must not keep a look flat for the session, and a broken file is not refetched every frame. */
export const RETRY_MS = 30000;
/** Is this cache record a failed load whose back-off is over? ({status: "error", failedAt} in performance.now() ms) */
export const retryDue = (rec, now, wait = RETRY_MS) => rec?.status === "error" && now - (Number(rec.failedAt) || 0) >= wait;

/**
 * Soft edges of a bust, the same in all three draw paths (CSS mask on .mth-img in module.css, depth-aigen.mjs and
 * depth-view.mjs shaders) and in the GM hit test. l = 0..1 inside the image (x right, y down).
 *  - cutout (real transparency): only the straight side cuts below the shoulders are softened, so the silhouette
 *    above them (hair, arms) stays crisp;
 *  - full frame (opaque picture, no cutout): both sides over the whole height and the top edge fade out, so
 *    neighbouring portraits blend into each other instead of meeting at hard vertical cuts.
 * Keep the numbers in sync with the .mth-img masks in module.css.
 */
export const EDGE = Object.freeze({ side: 0.07, frameSide: 0.15, frameTop: 0.1 });
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export function edgeFade(x, y, frame) {
  const s = frame ? EDGE.frameSide : EDGE.side;
  const side = sstep(0, s, x) * sstep(0, s, 1 - x);
  return frame ? side * sstep(0, EDGE.frameTop, y) : 1 + (side - 1) * sstep(0.3, 0.65, y);
}
export const EDGE_GLSL = `
float edgeFade(vec2 l, float frame){
  float s = frame > .5 ? ${EDGE.frameSide.toFixed(3)} : ${EDGE.side.toFixed(3)};
  float side = smoothstep(0., s, l.x) * smoothstep(0., s, 1. - l.x);
  return frame > .5 ? side * smoothstep(0., ${EDGE.frameTop.toFixed(3)}, l.y) : mix(1., side, smoothstep(.3, .65, l.y));
}`;
