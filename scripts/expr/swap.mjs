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

/** Opacity weights at progress t (0..1): {next, prev}; prev is drawn UNDER next. */
export function xfWeights(t) {
  const u = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 1));
  const next = smooth(Math.min(1, u / XF_HOLD));
  const prev = u < XF_HOLD ? 1 : smooth(Math.max(0, (1 - u) / (1 - XF_HOLD)));
  return { next, prev };
}

/** Composite alpha of next over prev for a pixel of alpha a in both (what the viewer sees at a soft edge). */
export const xfAlpha = (a, t) => { const { next, prev } = xfWeights(t); return a * next + a * prev * (1 - a * next); };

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
