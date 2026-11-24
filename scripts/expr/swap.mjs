// Expression swap on stage (plan §6): pure timing + weights, shared by the DOM crossfade (stage.mjs) and both depth
// renderers (depth-aigen.mjs, depth-view.mjs), so all three paths fade the same way.
//
// A "look" is what a bust draws: {img, depth}. The old look stays fully drawn until the new one is decoded (and, on
// the depth path, on the GPU), then the two crossfade in the SAME box with the SAME motion: the new one fades in over
// the first 70% while the old one stays fully opaque under it; only then does the old one fade out (where the new
// silhouette does not cover it: a moved head, hair, soft edges). So the summed alpha never dips: an opaque body stays
// opaque every frame (a plain old-out + new-in crossfade, or fading the old before the new is full, shows the map
// through the bust mid-way; dev/test-expr-swap.mjs checks it).

export const XF_MS = 300;
/** The new layer is fully in, and the old one starts to fade out, at this fraction of the crossfade. */
export const XF_HOLD = 0.7;

export const lookOf = (e) => ({ img: e?.img ?? "", depth: e?.depth ?? "" });
export const sameLook = (a, b) => !!a && !!b && a.img === b.img && (a.depth ?? "") === (b.depth ?? "");

const smooth = (t) => t * t * (3 - 2 * t);

/**
 * Opacity weights at progress t (0..1): {next, prev}. `hold` = when the new layer is full and the old one starts to
 * fade. At every t one of the two is full, so the summed alpha of an opaque pixel stays 1 whichever is on top
 * (dev/test-expr-swap.mjs). Where both cover a pixel, only the TOP layer's change is seen, so the top one gets the
 * long part of the fade:
 *  - new on top (the usual case, all-DOM or all-GL): hold XF_HOLD (.7), the new one fades in over the old one;
 *  - old on top (a mixed swap from a depth bust to a flat one: the GL canvas lies over the DOM <img>): hold 1 - XF_HOLD
 *    (.3), the new one is full under the old one early, then the old one fades away from over it (with .7 the face
 *    would change in the last 90 ms only).
 */
export function xfWeights(t, hold = XF_HOLD) {
  const u = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 1));
  const h = Math.min(0.95, Math.max(0.05, Number.isFinite(hold) ? hold : XF_HOLD));
  const next = smooth(Math.min(1, u / h));
  const prev = u < h ? 1 : smooth(Math.max(0, (1 - u) / (1 - h)));
  return { next, prev };
}

/**
 * How a swap from the shown `look` to `want` is drawn, given which looks have their depth textures on the GPU
 * (`onGpu(look)`; false without a depth renderer):
 *  "gl"   both have depth: the GL canvas draws both layers (the <img> is hidden and swapped silently);
 *  "mix"  only one of them has depth: the GL canvas draws that one, a DOM <img> the flat one; the canvas lies over
 *         the row, so with the OLD look in GL the old layer is on top (hold 1 - XF_HOLD, see xfWeights);
 *  "dom"  neither is drawn in GL: two <img> layers.
 */
export function xfMode(look, want, onGpu = () => false) {
  const a = !!look?.depth && !!onGpu(look), b = !!want?.depth && !!onGpu(want);
  return a && b ? "gl" : a || b ? "mix" : "dom";
}

/** The hold of a crossfade: see xfWeights. */
export const xfHold = (mode, look) => (mode === "mix" && look?.depth ? 1 - XF_HOLD : XF_HOLD);

/**
 * What the GL canvas draws for one bust, bottom first: [[look, weight], ...]. `n` = {look, entry, xf} where xf =
 * {mode, to, hold, progress()}; the DOM draws the rest (mode "dom" and the flat side of "mix").
 */
export function glLayers(n) {
  const look = n?.look ?? (n?.entry ? lookOf(n.entry) : null);
  const x = n?.xf;
  if (!x) return look?.depth ? [[look, 1]] : [];
  if (x.mode === "dom") return [];
  const w = xfWeights(x.progress?.() ?? 0, x.hold ?? XF_HOLD);
  if (x.mode === "gl") return [[look, w.prev], [x.to, w.next]];
  if (x.mode === "mix") return look?.depth ? [[look, w.prev]] : x.to?.depth ? [[x.to, w.next]] : [];
  return [];
}

/** Every look a bust needs kept loaded now: the shown one, the one it fades to, the one it loads, its entry's while it
 *  waits to enter. The memory caches never evict these. */
export function looksInUse(n) {
  const out = [];
  const add = (l) => { if (l?.img) out.push(l); };
  add(n?.look); add(n?.xf?.to); add(n?.pending);
  if (!n?.look || n?.waiting) add(n?.entry ? lookOf(n.entry) : null);
  return out;
}

/** Composite alpha of next over prev for a pixel of alpha a in both (what the viewer sees at a soft edge). */
export const xfAlpha = (a, t, hold = XF_HOLD) => { const { next, prev } = xfWeights(t, hold); return a * next + a * prev * (1 - a * next); };
/** The same with the OLD layer on top (a mixed swap from depth to flat). */
export const xfAlphaOldOnTop = (a, t, hold) => { const { next, prev } = xfWeights(t, hold); return a * prev + a * next * (1 - a * prev); };

/**
 * What to do when a bust is asked to show `want` (plan §6.1.4: a newer swap cancels an older one; going back to the
 * look already shown drops the pending one / the top layer). State: {look, pending, xf} where pending = the look being
 * loaded, xf = the crossfade running ({to}). Returns one of:
 *  "none"    already showing / loading exactly this
 *  "revert"  want = the shown look while something else is loading or fading in: drop that, keep the shown look
 *  "load"    start loading want (replaces any pending load; a running crossfade is completed first)
 */
export function planSwap({ look, pending, xf }, want) {
  if (sameLook(want, pending) || sameLook(want, xf?.to)) return "none";
  if (sameLook(want, look)) return pending || xf ? "revert" : "none";
  return "load";
}
