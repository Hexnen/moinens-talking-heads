// THE DRAWN HIT (dev/impact-anime.md): the impact frames of the intros and the VS screen in the family of the game's other
// ones (LETR 1.9.43 on: an anime cut: a few full-view black-and-white brush drawings with the figures' silhouettes, a held
// breath, a deep blue negative, then the picture itself bends and settles). The owner 2026-12-21: the same drawings, with the big portrait
// instead of a token, and the distortion made separately here, because the show is a screen above the map.
//
//   the drawings   LETR's (I.play with `above`: the map under the show is never read; `detail`: the portrait's ink worked out
//                  finer than a token's). Four ticks (167 ms) from the clash, the length of the looks' own hit-stop: the cut
//                  covers the held picture, never the reveal that follows it.
//   the wave       bendShow: an SVG displacement filter on the show's own layers for the moment after the last drawing: a ring
//                  runs out from the blow and the picture gives, then the filter is gone.
//
// Only with an engine that says it can (I.can.above), whose card is ready, on a seat that plays full impacts. Everywhere else
// the looks call exactly what they called before (the old frames, or none).
import { bakeIdle } from "./bake-budget.mjs";
export const TICK = 1000 / 24;
export const DETAIL = 640;
/** Does the hand-drawn cut play on this seat now? */
export function drawnOn(I) {
  try { return I?.can?.above === true && I.card === "ready" && I.seatMode?.() === "full"; } catch { return false; }
}
/** Will it, once LETR's shaders are compiled (they are asked for when the scene is up)? */
export const drawnSoon = (I) => I?.can?.above === true && ["none", "booting", "compiling"].includes(I.card);

/** An intro's hit: black with one crack of light, the figure backlit with its thrown shadow (held), the blue negative. */
export const HIT_CUT = Object.freeze([{ type: "crack", ticks: 1 }, { type: "flare", ticks: 2 }, { type: "nega", ticks: 1 }]);
/** The clash of a VS: nobody strikes, the point between the sides is the lamp: a ball of light in the black, every figure
 *  inked with its shadow thrown away from it (held), the same in the negative. */
export const CLASH_CUT = Object.freeze([{ type: "core", ticks: 1 }, { type: "blaze", ticks: 2 }, { type: "nova", ticks: 1 }]);
export const cutMs = (frames) => frames.reduce((n, f) => n + f.ticks, 0) * TICK;
const base = { hitstop: false, punch: false, above: true, detail: DETAIL };
export const drawnHit = (seed, dir = null) => ({ kind: "hit", magnitude: 1.6, seed, frames: HIT_CUT.map((f) => ({ ...f })), ...(Number.isFinite(dir) ? { dir } : {}), ...base });
export const drawnClash = (seed) => ({ kind: "blast", magnitude: 1.6, seed, frames: CLASH_CUT.map((f) => ({ ...f })), ...base });
/** Is this handle's impact the drawn cut (also one the flash guard quieted: movement without light)? */
export const isDrawn = (h) => !!h?.plan?.frames?.some((f) => ["crack", "flare", "nega", "core", "blaze", "nova", "jolt"].includes(f.type));

/* ---------------- the wave ---------------- */
export const WAVE = Object.freeze({ ms: 460, at: 0.62, wide: 0.24, size: 256 });
/** How far the ring bends at distance q (0 = the middle, 1 = the map's edge), 0..1: strongest just outside its line. */
export function ringAt(q) {
  const x = (q - WAVE.at) / WAVE.wide, v = Math.exp(-x * x) * (x * 1.6 + 0.55), out = Math.min(1, Math.max(0, (1 - q) / 0.12)), mid = Math.min(1, q / 0.12);
  return Math.max(-1, Math.min(1, v * out * out * (3 - 2 * out) * mid / 1.05));
}
/** The wave t ms after its start in a window W x H: { r (the ring's radius px), a (its reach px), half (the map's half side) },
 *  null when it is over. It starts wide of the point, crosses the window and dies as it goes; a small
 *  ring bends less (steeper, it would fold a letter of the name over itself). */
export function waveAt(t, W, H, amp = 1) {
  if (!(t >= 0) || t >= WAVE.ms) return null;
  const U = Math.min(W, H) / 900, q = t / WAVE.ms, far = Math.hypot(W, H), r = 190 * U + (far * 0.8 - 190 * U) * (1 - (1 - q) ** 2.4), s = q * q * (3 - 2 * q);
  return { r, a: Math.min(104 * U * amp * (1 - s), r * WAVE.wide / WAVE.at * 0.36), half: r / WAVE.at };
}
let map = null;   // the ring as a picture: red = to the right, green = down, 128 = nothing (made once per page)
let ring = null;  // the ring half made: { im, j (rows done) }
const RING_ROWS = 64;
/** A few more rows of the ring (about 1 ms), the last call makes its picture. -> is there more to do? */
function ringStep() {
  if (map) return false;
  const n = WAVE.size, im = (ring ??= { im: new ImageData(n, n), j: 0 }).im, to = Math.min(n, ring.j + RING_ROWS);
  if (ring.j >= n) {
    const c = document.createElement("canvas"); c.width = c.height = n;
    c.getContext("2d", { willReadFrequently: true }).putImageData(im, 0, 0); map = c.toDataURL("image/png"); c.width = 0; ring = null;
    return false;
  }
  for (let j = ring.j, k = j * n * 4; j < to; j++) for (let i = 0; i < n; i++, k += 4) {
    const u = (i + 0.5) / n * 2 - 1, v = (j + 0.5) / n * 2 - 1, q = Math.hypot(u, v), a = q < 1 ? ringAt(q) / Math.max(q, 1e-3) : 0;
    im.data[k] = Math.round(127.5 + 127 * u * a); im.data[k + 1] = Math.round(127.5 + 127 * v * a); im.data[k + 2] = 128; im.data[k + 3] = 255;
  }
  ring.j = to;
  return true;
}
function ringMap() { while (ringStep()); return map; }
let rim = null;   // the window's edges held still (grey = nothing, over the ring): a bent edge would show the map behind the show
function rimMap() {
  if (rim) return rim;
  const n = 64, c = document.createElement("canvas"); c.width = c.height = n;
  const x = c.getContext("2d", { willReadFrequently: true }), im = x.createImageData(n, n), ease = (v) => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k += 4) {
    const d = Math.min(i, j, n - 1 - i, n - 1 - j) / n;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = 128; im.data[k + 3] = Math.round(255 * (1 - ease((d - 0.015) / 0.17)));
  }
  x.putImageData(im, 0, 0); rim = c.toDataURL("image/png"); c.width = 0;
  return rim;
}
const idle = bakeIdle();
/** The wave's two pictures made ahead, one short step per idle slot, until `stop()` (stand-warm after the page loads; for a show
 *  right after the load, the looks' prepare, last): made by the first show's mount they were 5 of its 10-15 ms, a dropped frame. */
export async function aheadWave(I, stop = () => false) {
  if (!drawnOn(I)) return;
  for (let more = true; more;) {
    await idle();
    if (stop()) return;
    try { more = ringStep(); if (!more) rimMap(); } catch { return; /* the mount tries again */ }
  }
}
const SVG = "http://www.w3.org/2000/svg";
let seq = 0;
/** Bend the show's layers `els` (the window's size) from `from` (performance.now() of the last drawing's end) on, round the
 *  point `at`. The filter stands ready in the root from the call and is on the layers only while the wave runs. `hit`: the
 *  impact it belongs to; when that is not the drawn cut nothing bends. -> { stop() } */
export function bendShow(root, els, { at, W, H, from, hit, amp = 1 }) {
  let svg = null, raf = 0, timer = 0, on = false;
  const stop = () => { clearTimeout(timer); cancelAnimationFrame(raf); if (on) { on = false; for (const e of els) e.style.filter = ""; } svg?.remove(); svg = null; };
  const wait = from - performance.now();
  if (wait < -WAVE.ms * 0.5 || !isDrawn(hit)) return { stop };
  try {
    const mk = (tag, at0, up) => { const e = document.createElementNS(SVG, tag); for (const k in at0) e.setAttribute(k, String(at0[k])); up?.append(e); return e; };
    const id = `mth-bend-${++seq}`, mx = Math.round(W * 0.06), my = Math.round(H * 0.06);
    svg = mk("svg", { width: 0, height: 0, "aria-hidden": "true", class: "mth-bend" });
    Object.assign(svg.style, { position: "absolute", left: "0", top: "0", pointerEvents: "none" });
    const f = mk("filter", { id, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", x: -mx, y: -my, width: W + 2 * mx, height: H + 2 * my, "color-interpolation-filters": "sRGB" }, svg);
    mk("feFlood", { "flood-color": "rgb(128,128,128)", result: "flat" }, f);
    const im = mk("feImage", { href: ringMap(), preserveAspectRatio: "none", x: 0, y: 0, width: 8, height: 8, result: "ring" }, f);
    mk("feImage", { href: rimMap(), preserveAspectRatio: "none", x: 0, y: 0, width: W, height: H, result: "rim" }, f);
    const m = mk("feMerge", { result: "map" }, f); mk("feMergeNode", { in: "flat" }, m); mk("feMergeNode", { in: "ring" }, m); mk("feMergeNode", { in: "rim" }, m);
    const d = mk("feDisplacementMap", { in: "SourceGraphic", in2: "map", scale: 0, xChannelSelector: "R", yChannelSelector: "G" }, f);
    root.append(svg);
    const step = () => {
      const w = root.isConnected ? waveAt(performance.now() - from, W, H, amp) : null;
      if (!w) return stop();
      im.setAttribute("x", (at.x - w.half).toFixed(1)); im.setAttribute("y", (at.y - w.half).toFixed(1)); im.setAttribute("width", (2 * w.half).toFixed(1)); im.setAttribute("height", (2 * w.half).toFixed(1));
      d.setAttribute("scale", (2 * w.a).toFixed(1));
      if (!on) { on = true; for (const e of els) e.style.filter = `url(#${id})`; }
      raf = requestAnimationFrame(step);
    };
    timer = setTimeout(() => { const go = () => (performance.now() < from ? (raf = requestAnimationFrame(go)) : step()); go(); }, Math.max(0, wait - 40));
  } catch (e) { console.warn("moinens-talking-heads | impact wave", e); stop(); }
  return { stop };
}
