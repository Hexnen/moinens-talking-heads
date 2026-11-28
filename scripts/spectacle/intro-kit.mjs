// The character intro's shared kit (look-intro.mjs and the variants intro-v-*.mjs, dev/intro-variants.md): the pieces
// every variant is built from, so they all speak the same language (the VS look's sibling, look-vs.mjs):
//   - the picture: which one (pose, else portrait / cutout, else a silhouette), where it goes in a composition
//     (intro-layout introComposition), baked once with the thick ink outline and the accent duplicate;
//   - surfaces: the panel (flat colour, sunburst rays from the head, halftone, vignette) and any other window-sized or
//     smaller picture a variant needs, baked ahead in stripes, one per idle slot of the lead (wave 2 perf);
//   - the ribbon (yellow, ink keylines, the accent duplicate under it) with the NAME, the title on the black plate over
//     its left end (the user 2026-11-25), fitted to its stretch;
//   - the speech balloon (the catchphrase, word by word), its tail at the head, on either side;
//   - the title hit's LETR impact frame (called ahead in the lead) and the pose's rumble words;
//   - WAAPI on the shared timeline (anim / track: delay = beat - offsetMs, so a late joiner lands on the right frame).
// No module state beyond the bake caches. Text is always set through textContent, never markup.
import { MODULE_ID } from "../constants.mjs";
import { bakeBudget, bakeOwners, bakeIdle, stripeRows, stripeStep } from "./bake-budget.mjs";
import { analyse, grown, profile } from "./look-vs.mjs";
import { impactAhead, adoptLayer } from "./impact-ahead.mjs";
import { suggestColors } from "./color-sample.mjs";
import { INTRO, fitTitle, fitKicker, kickLeft, fitQuote, placeBalloonSide, balloonShape, balloonTail, faceFromPixels, eyeLineFromPixels } from "./intro-layout.mjs";

export const INK = "#0b0d16", PAPER = "#fffdf3";
export const EASE_OUT = "cubic-bezier(.16,1,.3,1)";
export const EASE_IN = "cubic-bezier(.7,0,.84,0)";
const SVG = "http://www.w3.org/2000/svg";

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // always text, never markup
  return e;
}
export function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
export const px = (v) => `${Math.round(v * 10) / 10}px`;
export const poly = (pts) => `polygon(${pts.map(([x, y]) => `${px(x)} ${px(y)}`).join(", ")})`;

/* v7 perf (v6: the mount was one 13-16 ms task, ~85 % of it creating 150-400 WAAPI animations, the frame at the show's
   start): the show's clock is PINNED. Every animation gets the show's start on the page clock as its startTime and its
   beat as its delay, so it does not matter in which task it is created. With that, a mount made ahead of the start
   (player.mjs premount: the root invisible until its start) queues the animations (deferAnimations) and creates them a
   few per frame in the lead (drainAnimations), never more than ~2.5 ms a frame. Without a document timeline (the node
   tests' recording DOM) the delays are the old ones (beat - offsetMs, from the creation). */
let SHOW0 = null, QUEUE = null;
/** The show's start (performance.now() of its 0) for the animations made from now on; null = unpinned. */
export function showClock(startPage) { SHOW0 = Number.isFinite(startPage) && globalThis.document?.timeline ? startPage : null; }
const pinned = (a) => { if (a && SHOW0 != null) { try { a.startTime = SHOW0; } catch { /* a detached test node */ } } return a; };
/** Element.animate on the show's clock: delay = ms from the show's 0 (offsetMs: where this seat joined, for the unpinned case). */
export function waapi(node, keyframes, opts, offsetMs) {
  const make = () => pinned(node.animate(keyframes, { ...opts, delay: SHOW0 != null ? opts.delay ?? 0 : (opts.delay ?? 0) - offsetMs }));
  if (QUEUE) { QUEUE.push(make); return null; }
  return make();
}
/** From now on queue the animations instead of creating them (a premount); drainAnimations creates them. */
export function deferAnimations() { if (SHOW0 != null) QUEUE = []; }
/** Create the queued animations a few per frame (budget ms each, after the frame's paint) until done; all at once when
 *  `deadline` (performance.now()) has passed or `alive()` says the show is gone (then none). defer (lead v13,
 *  dev/intro-perf-lead-v13.md): the first few one frame on too, not in the caller's task (the premount's). -> queued count. */
export function drainAnimations({ deadline = Infinity, budget = 2.5, alive = () => true, defer = false } = {}) {
  const q = QUEUE ?? []; QUEUE = null;
  let i = 0;
  const step = () => {
    if (!alive()) return;
    const t0 = performance.now(), all = t0 >= deadline;
    while (i < q.length && (all || performance.now() - t0 < budget)) q[i++]();
    if (i < q.length) requestAnimationFrame(() => setTimeout(step, 0));
  };
  if (q.length) { if (defer && performance.now() < deadline) afterFrames(1, step); else step(); }
  return q.length;
}
/** Run `fn` in a task after `n` more display frames (rAF, then a task after that frame's paint). */
export function afterFrames(n, fn) {
  const raf = globalThis.requestAnimationFrame;
  if (typeof raf !== "function") { setTimeout(fn, 16 * n); return; }
  const go = (k) => raf(() => (k > 1 ? go(k - 1) : setTimeout(fn, 0)));
  go(Math.max(1, n));
}
/** WAAPI on the shared timeline: starts at `from` ms of the show, lasts `ms`; offsetMs > from joins mid-way. */
export function anim(node, keyframes, from, ms, offsetMs, easing = EASE_OUT) {
  return waapi(node, keyframes, { duration: Math.max(1, ms), delay: from, fill: "both", easing }, offsetMs);
}
/** Keyframes over the whole show [{ t: ms, ...props, easing? }] -> one animation of length endMs from the show's 0. */
export function track(node, endMs, offsetMs, keys) {
  const E = Math.max(1, endMs);
  const frames = keys.map(({ t, ...k }) => ({ offset: Math.min(1, Math.max(0, t / E)), ...k }));
  for (let i = 1; i < frames.length; i++) frames[i].offset = Math.max(frames[i].offset, frames[i - 1].offset);
  return waapi(node, frames, { duration: E, delay: 0, fill: "both" }, offsetMs);
}
/** A one-off accent (no fill: whatever stands before and after stays): a beat's kick. */
export const once = (node, keyframes, at, ms, offsetMs, easing = "cubic-bezier(.2,.7,.3,1)") =>
  waapi(node, keyframes, { duration: Math.max(1, ms), delay: at, easing }, offsetMs);
export const smooth = (u) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };

export const picOf = (ctx, url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : ctx.picture(url));
export function probeOn() { try { return globalThis.localStorage?.getItem("mth.spectacleProbe") === "1"; } catch { return false; } }

/* ---------------- the picture: which, where, baked once ---------------- */
const faces = new WeakMap();   // bitmap -> { u, v } | null
/** The face in a picture (shares of it; intro-layout faceFromPixels: its skin), from a <= 128 px copy; cached per bitmap
 *  (prepare() finds it in the lead, the mount reads the cache). null = no skin found (keep the head estimate). */
export function faceOf(pic, cut) {
  if (!pic?.bitmap) return null;
  if (faces.has(pic.bitmap)) return faces.get(pic.bitmap);
  let f = null;
  try {
    const k = 128 / Math.max(pic.w, pic.h), nw = Math.max(2, Math.round(pic.w * k)), nh = Math.max(2, Math.round(pic.h * k));
    const c = new OffscreenCanvas(nw, nh), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(pic.bitmap, 0, 0, nw, nh);
    const p = cut ? profile(pic) : null;
    const box = p ? { l: Math.floor(p.left * k), t: Math.floor(p.top * k), r: Math.min(nw - 1, Math.ceil(p.right * k)), b: Math.min(nh - 1, Math.ceil(p.bottom * k)) } : null;
    f = faceFromPixels(x.getImageData(0, 0, nw, nh).data, nw, nh, box);
  } catch { f = null; }
  faces.set(pic.bitmap, f);
  return f;
}
/* v12 (dev/intro-variants-v12.md, defect 1), opt-in: the eyes of a picture that fills its frame (intro-layout
   eyeLineFromPixels), from its own 192 px copy scaled at high quality (the 128 px copy above is scaled at the browser's
   default, close to nearest-pixel: its small features move from browser to browser). Cached per bitmap.
   -> { u, v } shares of the picture, or null (keep the face point). */
const eyesMemo = new WeakMap();
export function eyesOf(pic) {
  if (!pic?.bitmap) return null;
  if (eyesMemo.has(pic.bitmap)) return eyesMemo.get(pic.bitmap);
  let e = null;
  try {
    const k = 192 / Math.max(pic.w, pic.h), nw = Math.max(2, Math.round(pic.w * k)), nh = Math.max(2, Math.round(pic.h * k));
    const c = new OffscreenCanvas(nw, nh), x = c.getContext("2d", { willReadFrequently: true });
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";
    x.drawImage(pic.bitmap, 0, 0, nw, nh);
    const d = x.getImageData(0, 0, nw, nh).data, f = faceFromPixels(d, nw, nh), l = eyeLineFromPixels(d, nw, nh, f);
    e = l ? { u: l.u, v: l.v } : null;
    c.width = 0;
  } catch { e = null; }
  eyesMemo.set(pic.bitmap, e);
  return e;
}
/** The face point in CSS px for a figure geometry (its head estimate when no face is found or it falls outside the
 *  drawn part). */
function faceAt(pic, kind, sx, sy, sw, sh, x, y, w, h, head, below = Infinity, guess = head) {
  const f = kind === "sil" ? null : faceOf(pic, kind === "cut");
  if (!f) return { ...guess };
  const u = (f.u * pic.w - sx) / sw, v = (f.v * pic.h - sy) / sh;
  // v6 (judge v5 D1): a "face" far under the head estimate is a skin-coloured body (a golden costume's chest): not a face
  return u < 0.02 || u > 0.98 || v < 0.01 || v > 0.9 || y + h * v > head.y + below * h ? { ...guess } : { x: x + w * u, y: y + h * v };
}

/**
 * Where the character goes (CSS px) in a composition (intro-layout introComposition) and which part of the source is
 * drawn. kind: "cut" (transparent background: stands in the panel, breaks out of it), "frame" (fills the composition's
 * frame rect, faded toward the panel), "sil" (no picture). -> { kind, fade, sx, sy, sw, sh, x, y, w, h, head: {x, y}, face: {x, y} }
 * (x, y, w, h = the drawn picture without the outline pad; head = the top of the figure (the rays' centre), face = where
 * the eyes are (faceOf; the head when unknown): the close-ups and the balloon's tail aim there).
 */
export function figureGeom(pic, W, H, comp) {
  const kind = !pic?.bitmap ? "sil" : analyse(pic.bitmap).alpha ? "cut" : "frame";
  if (kind === "frame") {
    const F = comp.frame, w = F.w, h = F.h;
    let sw = pic.w, sh = pic.h, sx = 0, sy = 0;
    if (sw / sh > w / h) { const nw = sh * (w / h); sx = (sw - nw) / 2; sw = nw; }
    else { const nh = sw / (w / h); sy = (sh - nh) * 0.2; sh = nh; }                 // faces sit high: keep the top
    const head = { x: F.x + w * F.head[0], y: F.y + h * F.head[1] };
    return { kind, fade: F.fade, sx, sy, sw, sh, x: F.x, y: F.y, w, h, head, face: faceAt(pic, kind, sx, sy, sw, sh, F.x, F.y, w, h, head) };
  }
  let sx = 0, sy = 0, sw = 600, sh = 860, headU = 0.5, headV = 0.27, below = 0.2, down = 0;
  if (kind === "cut") {
    const p = profile(pic);
    const padX = (p.right - p.left) * 0.02, padY = (p.bottom - p.top) * 0.015;
    sx = Math.max(0, p.left - padX); sy = Math.max(0, p.top - padY);
    sw = Math.min(pic.w, p.right + padX) - sx; sh = Math.min(pic.h, p.bottom + padY) - sy;
    const bw = p.right - p.left, bh = p.bottom - p.top;
    const whole = p.footW < 0.3 && bh / Math.max(1, bw) > 1.1;
    const headY = p.top + (whole ? bh * 0.075 : Math.min(bh * 0.13, bw * 0.24));
    headU = ((Number.isFinite(p.headX) ? p.headX : p.left + bw / 2) - sx) / sw;
    headV = (headY - sy) / sh;
    // a standing figure: its face lies within a head's height of the crown estimate; with no face found the eyes are a
    // little under the crown (the close-ups aim there, not at the top of the hair)
    if (whole) { below = 0.075; down = 0.035; }
  }
  const f = comp.fig;
  let h = f.h * H, w = (h * sw) / sh;
  if (w > f.maxW * W) { w = f.maxW * W; h = (w * sh) / sw; }
  const cx = Math.min(Math.max(f.cx * W, w / 2 - 0.02 * W), Math.max(w / 2 - 0.02 * W, W - w / 2 + 0.02 * W));
  let y = f.top * H;
  const floor = f.floor(cx);                                                           // the lower edge always cuts it
  if (y + h < floor) y = floor - h;
  const x = cx - w / 2;
  const head = { x: x + w * headU, y: y + h * headV };
  return { kind, fade: "none", sx, sy, sw, sh, x, y, w, h, head, face: faceAt(pic, kind, sx, sy, sw, sh, x, y, w, h, head, below, { x: head.x, y: head.y + down * h }) };
}

/** A styled stand-in for a missing picture: a bust silhouette with an accent rim light and a "?". */
export function silhouette(w, h, accent) {
  const c = new OffscreenCanvas(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))), x = c.getContext("2d", { willReadFrequently: true });   // v7 perf: drawn into software surfaces
  x.fillStyle = "#05060b";
  x.beginPath();
  x.ellipse(w * 0.5, h * 0.27, w * 0.2, h * 0.15, 0, 0, Math.PI * 2);
  x.moveTo(w * 0.41, h * 0.38); x.lineTo(w * 0.59, h * 0.38); x.lineTo(w * 0.62, h * 0.48);
  x.bezierCurveTo(w * 0.95, h * 0.5, w * 1.0, h * 0.62, w * 1.0, h * 1.0);
  x.lineTo(0, h); x.bezierCurveTo(0, h * 0.62, w * 0.05, h * 0.5, w * 0.38, h * 0.48);
  x.closePath(); x.fill();
  x.save(); x.globalCompositeOperation = "source-atop";
  x.strokeStyle = accent; x.lineWidth = Math.max(2, w * 0.035);
  x.beginPath(); x.ellipse(w * 0.525, h * 0.27, w * 0.2, h * 0.15, 0, -1.2, 1.2); x.stroke(); x.restore();
  x.fillStyle = accent; x.font = `${Math.round(h * 0.17)}px Titles, Comic, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("?", w * 0.5, h * 0.29);
  return c;
}

/** The same shape in another flat colour (cheaper than growing it again). */
export function tinted(src, color) {
  const c = new OffscreenCanvas(src.width, src.height), x = c.getContext("2d");
  x.drawImage(src, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return c;
}

/* ---------------- surfaces: the panel and other pictures, baked ahead in stripes ---------------- */
// A canvas, not CSS gradients: a full-window repeating conic + tiled radial-gradient halftone cost ~100 ms of raster on
// the first show of a page (measured at 165 Hz); the same picture drawn into a canvas during the lead costs a few ms.
// Wave 1 perf P2/P5: painted straight into the canvas the show displays (no window-sized copy per show), one stripe of
// one layer per idle slot of the lead and rastered there (a software canvas read back once per stripe), so neither the
// copy nor the raster lands in a frame of the show. The show owns its canvases: destroy() shrinks them.
const surfaces = new Map(); // key -> { canvas, ctx, step } baked ahead for the next show(s)
const surfaceOwners = bakeOwners(); // which shows baked which surface: release(showId) frees one its mount never took (wave 2 T7)
const SURFACE_MAX = 5;      // a show of the page variant bakes three (panel, close-up, balloon panel); the queue's next one too
const freeSurface = (key) => { const o = surfaces.get(key); if (!o) return; surfaces.delete(key); o.canvas.width = 0; o.canvas.height = 0; };
/** Stripes per layer (wave 2 perf: a whole window-size layer in one idle slot cost 12-15 ms at 165 Hz). */
export const PANEL_STRIPES = 8;
/** One stripe of one layer per call (prepare: one per idle slot), the first layer first: the same picture as whole passes.
 *  painters: [(ctx2d, w, h) => void], each a layer drawn whole (the stripe's clip is set around it). -> true when done. */
export function surfaceStep(key, w, h, painters, stripes = PANEL_STRIPES) {
  let b = surfaces.get(key);
  if (!b) {
    const c = document.createElement("canvas");
    c.width = Math.max(2, Math.round(w)); c.height = Math.max(2, Math.round(h));
    b = { canvas: c, ctx: c.getContext("2d", { willReadFrequently: true }), step: 0 };
    surfaces.set(key, b);
    while (surfaces.size > SURFACE_MAX) { const k0 = surfaces.keys().next().value; freeSurface(k0); surfaceOwners.forget(k0); }
  }
  const s = stripeStep(b.step, stripes, painters.length);
  if (s) {
    const ch = b.canvas.height, cw = b.canvas.width;
    const rows = [stripeRows(ch, 1, stripes, s.from)[0], stripeRows(ch, 1, stripes, s.to - 1)[1]];
    b.step = s.layer * stripes + s.to;
    b.ctx.save(); b.ctx.beginPath(); b.ctx.rect(0, rows[0], cw, rows[1] - rows[0]); b.ctx.clip();
    painters[s.layer](b.ctx, cw, ch);
    b.ctx.restore();
    // raster now, not in the show; a cross-origin picture without CORS taints the canvas and the read throws: it only
    // forced the raster, so the surface stands as painted (bughunt r4: the 'page' intro failed to mount)
    try { b.ctx.getImageData(0, Math.min(ch - 1, Math.round(rows[0])), 1, 1); } catch { /* tainted: drawn on use */ }
  }
  return b.step >= painters.length * stripes;
}
/** The surface for a mount (finished here if the lead ran out): the show owns it from here. */
export function surfaceCanvas(key, w, h, painters, stripes = PANEL_STRIPES) {
  while (!surfaceStep(key, w, h, painters, stripes)) { /* finish what the lead left */ }
  const b = surfaces.get(key);
  surfaces.delete(key); surfaceOwners.forget(key);
  return b.canvas;
}
export const claimSurface = (key, showId) => surfaceOwners.claim(key, showId);
export const releaseSurfaces = (showId) => { for (const k of surfaceOwners.release(showId)) freeSurface(k); };

/** Paint layer `layer` (0 = base + the variant's own pattern, 1 = halftone, 2 = vignette) of a panel of w x h px whose
 *  focus is f (in its own px); pitch = the halftone's dot pitch (the window's, so every panel of a show has the same dots).
 *  style (v5, judge v4 shared item 3: all four had the same rayed panel): "rays" = sunburst from the head (smash: the
 *  splash page); "speed" = bands along the flight path (cut-in, slope = its rise); "fall" = vertical falling bands, darker
 *  toward the top (drop); "print" = a flat print with the halftone graded from the corner (page: no rays at all). */
export function paintPanel(x, w, h, pal, f, layer, pitch, style = "rays", slope = 0.23) {
  if (layer === 0) {
    x.fillStyle = pal.base; x.fillRect(0, 0, w, h);
    if (style === "print") return;
    x.fillStyle = pal.ray; x.beginPath();
    if (style === "speed") {
      // parallel bands of varying width along the path (rising to the right), denser toward the figure
      let seed = 7;
      const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      const d = w * slope + h, n = 26;
      for (let i = 0; i < n; i++) {
        const y0 = -w * slope + d * (i + r() * 0.6) / n, bh = h * (0.006 + 0.03 * r() * r());
        x.moveTo(0, y0); x.lineTo(w, y0 - w * slope); x.lineTo(w, y0 - w * slope + bh); x.lineTo(0, y0 + bh); x.closePath();
      }
    } else if (style === "fall") {
      // vertical bands: long falling streaks of varying width, fading in from the top
      let seed = 11;
      const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
      for (let i = 0; i < 34; i++) {
        const cx = w * r(), bw = w * (0.002 + 0.012 * r() * r()), top = h * r() * 0.5, len = h * (0.3 + 0.7 * r());
        x.rect(cx, top, bw, len);
      }
      x.fill(); x.beginPath();
      const v = x.createLinearGradient(0, 0, 0, h);
      v.addColorStop(0, "rgba(0,0,0,.38)"); v.addColorStop(0.45, "rgba(0,0,0,.08)"); v.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = v; x.fillRect(0, 0, w, h);
      return;
    } else {
      // sunburst: 30 rays of 5 deg every 12 deg (CSS conic angles: 0 = up, clockwise; canvas: 0 = right)
      const R = Math.hypot(w, h) * 1.2, d2r = Math.PI / 180;
      for (let a = 2; a < 362; a += 12) {
        const a0 = (a - 90) * d2r, a1 = (a + 5 - 90) * d2r;
        x.moveTo(f.x, f.y); x.arc(f.x, f.y, R, a0, a1); x.closePath();
      }
    }
    x.fill();
  } else if (layer === 1) {
    if (style === "print") {
      // the print's dots graded: none round the focus, full in the far corner (bands of growing strength)
      for (let i = 0; i < 6; i++) {
        x.save(); x.globalAlpha = 0.25 + 0.15 * i;
        x.beginPath(); x.rect(0, 0, w, h);
        const r0 = Math.hypot(w, h) * (0.22 + 0.13 * i);
        x.arc(f.x, f.y, r0, 0, Math.PI * 2, true); x.clip("evenodd");
        if (i) { x.beginPath(); x.arc(f.x, f.y, Math.hypot(w, h) * (0.22 + 0.13 * (i + 1)), 0, Math.PI * 2); x.clip(); }
        halftone(x, w, h, pal.dot, pitch); x.restore();
      }
      return;
    }
    halftone(x, w, h, pal.dot, pitch);
  } else {
    // vignette toward the edges, clear round the head
    const far = Math.max(Math.hypot(f.x, f.y), Math.hypot(w - f.x, f.y), Math.hypot(f.x, h - f.y), Math.hypot(w - f.x, h - f.y));
    const v = x.createRadialGradient(f.x, f.y, 0, f.x, f.y, far);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.14, "rgba(0,0,0,0)"); v.addColorStop(0.82, "rgba(0,0,0,.45)"); v.addColorStop(1, "rgba(0,0,0,.45)");
    x.fillStyle = v; x.fillRect(0, 0, w, h);
  }
}
/** Halftone: one dot per tile (radius 28 % of the tile's half diagonal), as a pattern. gpu: the canvas it fills is a GPU
 *  canvas (not a software surface). */
export function halftone(x, w, h, color, pitch, { gpu = false } = {}) {
  // v7 perf: a SOFTWARE tile (the surfaces it fills are software canvases: a GPU tile made every stripe wait for a read-back
  // from a GPU busy compositing the map, 5-10 ms a stripe in the lead)
  const tile = new OffscreenCanvas(Math.max(2, Math.round(pitch * 4)), Math.max(2, Math.round(pitch * 4))), t = tile.getContext("2d", { willReadFrequently: true });
  const tp = tile.width / 4, r = tp * Math.SQRT1_2 * 0.295;
  t.fillStyle = color;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { t.beginPath(); t.arc(tp * (i + 0.5), tp * (j + 0.5), r, 0, Math.PI * 2); t.fill(); }
  // intro-perf v10 (dev/intro-perf-v10.md): the other way round too: a software tile on a GPU canvas made the browser read
  // that canvas back, waiting for the GPU to finish everything queued before it (page's P4 inset at the premount: the
  // figure's deferred bake, a 19 ms wait). There the dots go through a GPU copy of the tile (an upload, never a read-back)
  let src = tile;
  if (gpu) { src = new OffscreenCanvas(tile.width, tile.height); src.getContext("2d").drawImage(tile, 0, 0); }
  const pat = x.createPattern(src, "repeat");
  pat.setTransform?.(new DOMMatrix().scale(pitch / tp));
  x.fillStyle = pat; x.fillRect(0, 0, w, h);
  tile.width = 0; tile.height = 0;
}
export const dotPitch = (W, H) => Math.max(7, Math.min(W, H) * 0.011);
/** The window's panel (rays from the composition's focus): its key and painters. */
export function panelSpec(W, H, pal, comp, g) {
  const f = comp.focus(g.head), pitch = dotPitch(W, H);
  const style = comp.panel ?? "rays", slope = comp.slope ?? 0.23;
  return { key: `panel|${style}|${W}x${H}|${pal.base}${pal.ray}${pal.dot}|${Math.round(f.x)},${Math.round(f.y)}`, w: W, h: H,
    painters: [0, 1, 2].map((l) => (x, w, h) => paintPanel(x, w, h, pal, f, l, pitch, style, slope)) };
}

const baked = new WeakMap(); // bitmap -> Map(key -> canvas)
const bakes = bakeBudget({ maxBytes: 48 * 1024 * 1024, perMap: 5 }); // all baked figures together stay under a byte budget (review S11)
const kept = new WeakSet();   // canvases the budget keeps: shown again by the next show, never shrunk by destroy()
export const drop = (...cs) => { for (const c of cs) { try { if (c && !kept.has(c)) { c.width = 0; c.height = 0; } } catch { /* a test double */ } } };
/**
 * The figure's canvas. v10 (critique A2: «sticker figure»; the pink offset duplicate read as a permanent halo): a cut-out
 * = a SOFT CAST SHADOW on the panel (ink, offset away from the light: toward `dupDir`, -1 = left, blurred) + a THIN ink
 * keyline + the picture; the misregistered accent copy is no longer baked in (a variant shows it on the hit frames only:
 * figureFx). frame = the picture cover-fitted into the composition's frame, faded toward the panel (g.fade); sil = the
 * silhouette with an accent rim. Returns { canvas, x, y, w, h } in CSS px (outline and shadow pad included).
 */
export const FIGURE = Object.freeze({ line: 0.0042, lineMin: 2, shadow: [0.022, 0.014], blur: 0.011, shade: 0.5 });
export function figureCanvas(pic, g, accent, dpr, used = null, dupDir = -1) {
  const t = g.kind === "cut" ? Math.max(FIGURE.lineMin, g.h * FIGURE.line) : g.kind === "sil" ? Math.max(2, g.h * 0.006) : 0;
  const sh = g.kind === "cut" ? { x: dupDir * g.h * FIGURE.shadow[0], y: g.h * FIGURE.shadow[1], b: g.h * FIGURE.blur } : { x: 0, y: 0, b: 0 };
  const padX = t + Math.abs(sh.x) + sh.b * 2 + 2, padT = t + Math.abs(sh.y) + sh.b * 2 + 2;
  const k = g.kind === "sil" ? Math.min(dpr, 1) : Math.min(dpr, Math.max(0.25, g.sh / g.h));
  const cw = Math.max(2, Math.round((g.w + padX * 2) * k)), ch = Math.max(2, Math.round((g.h + padT * 2) * k));
  const key = `v10|${g.kind}|${g.fade}|${dupDir}|${Math.round(g.w)}x${Math.round(g.h)}|${accent}|${Math.round(k * 100)}|${Math.round(g.sx)},${Math.round(g.sy)}`;
  const boxOf = (canvas) => ({ canvas, shadow: canvas.shadowCanvas ?? null, x: g.x - padX, y: g.y - padT, w: g.w + padX * 2, h: g.h + padT * 2 });
  let cache = pic?.bitmap ? baked.get(pic.bitmap) : null;
  const hit = cache ? bakes.get(cache, key) : null;
  // wave 1 perf P5: the cached canvas is the one shown (no copy per show); a copy only when it is on screen already
  if (hit && used && !used.has(hit) && !hit.isConnected) { used.add(hit); return boxOf(hit); }
  if (hit && !used) return boxOf(hit);   // prepare only warms the cache: no throwaway copy of a baked figure (wave 2 T3)
  const out = document.createElement("canvas");
  out.width = cw; out.height = ch;
  const ox = out.getContext("2d");
  if (hit) { ox.drawImage(hit, 0, 0); if (hit.shadowCanvas) out.shadowCanvas = copyCanvas(hit.shadowCanvas); return boxOf(out); }
  const pw = Math.round(g.w * k), ph = Math.round(g.h * k), X = Math.round(padX * k), Y = Math.round(padT * k);
  const pc = new OffscreenCanvas(cw, ch), p2 = pc.getContext("2d");
  if (g.kind === "sil") { const sil = silhouette(pw, ph, accent); p2.drawImage(sil, X, Y); drop(sil); }
  else p2.drawImage(pic.bitmap, g.sx, g.sy, g.sw, g.sh, X, Y, pw, ph);
  if (g.kind === "cut") {
    const inkC = grown(pc, t * k, INK);
    ox.drawImage(inkC, 0, 0);
    ox.drawImage(pc, 0, 0);
    out.shadowCanvas = castShadow(inkC, sh, k, cw, ch);
    drop(inkC);
  } else if (g.kind === "frame") {
    ox.drawImage(pc, 0, 0);
    if (g.fade !== "none") {
      ox.globalCompositeOperation = "destination-in";
      const gr = g.fade === "bottom" ? ox.createLinearGradient(0, Y, 0, Y + ph) : ox.createLinearGradient(X, 0, X + pw, 0);
      if (g.fade === "sides") { gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.2, "#000"); gr.addColorStop(0.8, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)"); }
      else if (g.fade === "bottom") { gr.addColorStop(0, "#000"); gr.addColorStop(0.7, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)"); }
      else if (g.fade === "left") { gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(0.36, "#000"); gr.addColorStop(1, "#000"); }   // v4 cut-in: the portrait on the right
      else { gr.addColorStop(0, "#000"); gr.addColorStop(0.62, "#000"); gr.addColorStop(1, "rgba(0,0,0,0)"); }
      ox.fillStyle = gr; ox.fillRect(0, 0, cw, ch);
      ox.globalCompositeOperation = "source-over";
    }
  } else {
    const rim = grown(pc, Math.max(2, g.h * 0.006) * k, accent);
    ox.drawImage(rim, 0, 0);
    ox.drawImage(pc, 0, 0);
    drop(rim);
  }
  drop(pc);
  if (pic?.bitmap) {
    if (!cache) { cache = new Map(); baked.set(pic.bitmap, cache); }
    bakes.put(cache, key, out); kept.add(out);                          // kept as it is: no second canvas for the cache
    if (out.shadowCanvas) kept.add(out.shadowCanvas);
    used?.add(out);
  }
  return boxOf(out);
}
/** v10: the cut-out's soft cast shadow, its own canvas under the figure (same box): the outlined shape in ink, offset away
 *  from the light and blurred ONCE here at half resolution (a soft shape needs no detail; no live filter). */
function castShadow(shape, sh, k, cw, ch) {
  const q = 0.5, c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(cw * q)); c.height = Math.max(2, Math.round(ch * q));
  const x = c.getContext("2d");
  try { x.filter = `blur(${Math.max(1, sh.b * k * q).toFixed(1)}px)`; } catch { /* no canvas filters: a hard shadow */ }
  x.globalAlpha = FIGURE.shade;
  x.drawImage(shape, sh.x * k * q, sh.y * k * q, cw * q, ch * q);
  return c;
}
const copyCanvas = (src) => { const c = document.createElement("canvas"); c.width = src.width; c.height = src.height; c.getContext("2d").drawImage(src, 0, 0); return c; };
/** The figure's layers for its element, back to front: the cast shadow (a cut-out), the figure. */
export const figureLayers = (fig) => { fig.canvas.className = "mth-in-pic"; if (fig.shadow) fig.shadow.className = "mth-in-pic is-shadow"; return fig.shadow ? [fig.shadow, fig.canvas] : [fig.canvas]; };

/** Flat copies of a figure canvas: n copies in `color` (DOM canvases, one per copy: each is shown once per show; v10:
 *  color null = the figure itself, untinted), cached per source canvas, colour and count (prepare warms them; the cut-in's
 *  dash trails them, the hit's misregistration and light sweep show them). Never more than one set per source and key. */
const ghostSets = new WeakMap();   // source canvas -> Map(key -> [canvas])
export function ghostCanvases(src, color, n = 2) {
  if (!src?.width) return [];
  const key = `${color ?? "self"}|${n}|${src.width}x${src.height}`;
  let sets = ghostSets.get(src);
  if (!sets) { sets = new Map(); ghostSets.set(src, sets); }
  const got = sets.get(key);
  if (got && got.every((c) => !c.isConnected)) return got;
  const list = Array.from({ length: n }, () => {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const x = c.getContext("2d");
    x.drawImage(src, 0, 0);
    if (color) { x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height); }
    kept.add(c);                                                         // shown again by the next show: destroy() never shrinks it
    return c;
  });
  if (!got) sets.set(key, list);
  return list;
}
/** A function `at` for LETR (called each frame): the resting spot moved by off(u) where u = ms since `startAt` on the page
 *  clock; x / y = the resting spot (logs and checks read a place as a point). */
export function driftAt(rest, startAt, off) {
  const f = () => { const o = off(performance.now() - startAt); return { x: rest.x + o.dx, y: rest.y + o.dy }; };
  f.x = rest.x; f.y = rest.y;
  return f;
}

/* ---------------- pieces ---------------- */
/** Paper strips with ink edges along the lines [[x0, y0], [x1, y1]]: panel edges and gutters (g = the paper's width).
 *  v8 (owner on v7 page: the row gutter «ugly runs out onto the right picture instead of joining it»): a line may carry a
 *  third point, where its INK ends (a gutter that meets another one in a T: its paper runs into the other's paper, its ink
 *  stops at the other's paper edge, so the joint is one clean T, nothing crossing). */
export function edgeSvg(W, H, lines, g) {
  const svg = svgEl("svg", { class: "mth-in-edge", viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  for (const [w, c, ink] of [[g + Math.max(5, g * 0.6), INK, true], [g, PAPER, false]]) {
    for (const [a, b0, inkB] of lines) {
      const b = ink && inkB ? inkB : b0;
      svg.append(svgEl("path", { d: `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} L ${b[0].toFixed(1)} ${b[1].toFixed(1)}`, fill: "none", stroke: c, "stroke-width": w, "stroke-linecap": "butt" }));
    }
  }
  return svg;
}
export const edgeWidth = (W, H) => Math.max(7, Math.min(W, H) * 0.012);

/* ---------------- v10: live edges (critique A1, option 1: a smear of the edge itself) ----------------
   The owner on v7: «the edges of the backgrounds and the bars/strips. They are simply cut off, there is nothing there»
   and «It doesn't have to be explosive. It's enough that something is happening.» v8 answered with TEETH (a row of tapered
   units in the panel's colour, each inked): they read as objects (an awning, a mouth, scales). v10: the moving edge is
   SMEARED, nothing new is drawn: the edge's own strip is dragged along the motion as a falloff (the edge colour fading out
   over the reach, the way a long exposure or an axis blur drags a hard edge) and three copies of its keyline at falling
   opacity. No repeating unit, no tips, no outline per piece; only while the edge moves (the window's own keys), gone at rest.
   One svg per edge (1 x 1 px box, overflow visible: its coordinates are the parent's px), one track. */
let smearSeq = 0;
/** The smear's geometry along the segment a -> b, dragged toward unit vector d (pure: parent px). reach = how far the drag
 *  reaches; inset = how far it starts back inside the panel (covers the cut). -> { band (the falloff quad), lines (the
 *  keyline copies [[p, q], opacity, width share]), from / to (the falloff's gradient ends), mid, deg } */
export function smearGeom(a, b, d, { reach, inset = 6 } = {}) {
  const P = (p, v) => [p[0] + d[0] * v, p[1] + d[1] * v];
  const band = [P(a, -inset), P(b, -inset), P(b, reach), P(a, reach)];
  const lines = [[0.22, 0.55, 1], [0.5, 0.32, 0.8], [0.84, 0.15, 0.6]].map(([f, op, w]) => [[P(a, reach * f), P(b, reach * f)], op, w]);
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  return { band, lines, from: P(m, -inset), to: P(m, reach), mid: m, deg: (Math.atan2(d[1], d[0]) * 180) / Math.PI };
}
/** The smear's svg (hidden until played): the falloff in `fill` (the edge's colour), the keyline copies in `ink`
 *  (`dash` = a second colour for the far copy, e.g. the paper of a paper keyline; default the ink). */
export function smearEdge(a, b, d, { reach, inset, fill, ink = INK, dash = null, line = 4 } = {}) {
  const geo = smearGeom(a, b, d, { reach, inset });
  const svg = svgEl("svg", { class: "mth-in-smear", viewBox: "0 0 1 1", width: "1", height: "1" });
  const id = `mth-sm-${++smearSeq}`, pts = (p) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const grad = svgEl("linearGradient", { id, gradientUnits: "userSpaceOnUse", x1: geo.from[0].toFixed(1), y1: geo.from[1].toFixed(1), x2: geo.to[0].toFixed(1), y2: geo.to[1].toFixed(1) });
  for (const [o, op] of [[0, 0.85], [0.18, 0.6], [0.55, 0.22], [1, 0]]) grad.append(svgEl("stop", { offset: String(o), "stop-color": fill, "stop-opacity": String(op) }));
  const defs = svgEl("defs"); defs.append(grad);
  svg.append(defs, svgEl("polygon", { points: pts(geo.band), fill: `url(#${id})` }));
  geo.lines.forEach(([[p, q], op, w], i) => svg.append(svgEl("line", { x1: p[0].toFixed(1), y1: p[1].toFixed(1), x2: q[0].toFixed(1), y2: q[1].toFixed(1),
    stroke: i === 2 && dash ? dash : ink, "stroke-opacity": String(op), "stroke-width": String(Math.max(1.5, line * w)), "stroke-linecap": "butt" })));
  svg.style.transformOrigin = `${geo.mid[0].toFixed(1)}px ${geo.mid[1].toFixed(1)}px`;
  svg.dataset.deg = geo.deg.toFixed(2);
  return svg;
}
/** Play a smear over the move [t0, t1]: a leading edge ("lead") is stretched while it travels and pulls back into the
 *  edge by t1 (a little after the move's own ease: it trails the landing); a trailing edge ("trail") grows out of it as
 *  it is dragged away. The stretch is along the teeth only (rotate, scaleX, rotate back). */
export function smearPlay(svg, t0, t1, offsetMs, mode = "lead", peak = null) {
  if (!svg || !(t1 > t0)) return;
  smearTrack(svg, [{ t0, t1, mode, peak }], t1 + 1, offsetMs);
}
/** The keys of one smear window (see smearPlay); `k` = the stretch transform. */
function smearKeys(k, { t0, t1, mode = "lead", peak = null }) {
  t0 = Math.max(1, t0);                                                          // (after the track's own first key at 0)
  const ms = t1 - t0, pk = Number.isFinite(peak) ? Math.min(t1 - 40, Math.max(t0 + 2, peak)) : null;
  const start = { t: t0, transform: k(0.02), opacity: 0, easing: "steps(1, end)" };
  if (mode === "lead") return [start,
    // (an accelerating move, `peak` = its fastest instant: the teeth grow into it, then pull back)
    ...(pk != null ? [{ t: t0 + 1, transform: k(0.25), opacity: 1, easing: "cubic-bezier(.5,0,.9,.5)" }, { t: pk, transform: k(1), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }]
      : [{ t: t0 + 1, transform: k(1), opacity: 1, easing: "linear" }, { t: t0 + ms * 0.55, transform: k(0.85), opacity: 1, easing: "cubic-bezier(.3,0,.3,1)" }]),
    { t: t1, transform: k(0.02), opacity: 0 }];
  if (mode === "flick") return [start,                  // dragged out of the edge and snapping back (a move away and stop)
    { t: t0 + 1, transform: k(0.1), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t0 + ms * 0.4, transform: k(1), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
    { t: t1, transform: k(0.02), opacity: 0 }];
  return [start, { t: t0 + 1, transform: k(0.05), opacity: 1, easing: "cubic-bezier(.5,0,.8,.5)" }, { t: t1, transform: k(1.1), opacity: 1 }];
}
/** Several smear windows on one edge as ONE track (windows in time order, not overlapping; the last one ends by endMs). */
export function smearTrack(svg, windows, endMs, offsetMs) {
  if (!svg) return;
  const d = Number(svg.dataset.deg) || 0, k = (s) => `rotate(${d}deg) scaleX(${s}) rotate(${-d}deg)`;
  const keys = [{ t: 0, transform: k(0.02), opacity: 0 }];
  let last = -Infinity;
  for (const w of windows) {
    if (!(w.t1 > w.t0) || w.t0 < last + 2 || w.t1 > endMs) continue;
    keys.push(...smearKeys(k, w)); last = w.t1;
  }
  if (keys.length < 2) return;
  const tail = keys.at(-1);
  keys.push({ t: endMs, transform: tail.transform, opacity: tail.opacity });
  track(svg, endMs, offsetMs, keys);
}

/* ---------------- the title hit: ONE impact grammar (v10) ----------------
   v2-v8 gave every variant its own impact language and banned any frame type another variant used: each was left with a
   weaker drawing (lines + a rip, a shock ring, a chroma split, a `rest` and a home-made blob). The owner 2026-11-27 (item 4):
   the variants MAY share the strongest grammar and differ by camera and layout. v10 (critique A3): every intro hits with
   LETR's full-force frames: the scene slammed to its black-and-white NEGATIVE, then the SHADOW frame (black, the struck figure
   inked on a paper silhouette, enlarged, on a two-colour star), then speed / focus lines held a beat longer. No residue frame: LETR's `fade` throws puffs and specks of dust (white
   blobs that read as pebbles on the panel; owner: no pebbles), so the lines are the last drawing. Two flash drawings:
   exactly LETR's ration per impact. The subject is the FIGURE (a hidden stand-in of the pose at its rest box: standIn), so
   the shadow frame draws him, not a star; a show without a cut-out keeps the anchor box (the frames draw a star there). The
   intro's own motion holds still under the frames (HITSTOP: the variants' contact keys), and the name lands on the hit. */
export const IMPACT = Object.freeze({ kind: "hit", tone: "hero", magnitude: 1.3,
  frames: Object.freeze([{ type: "slam", ticks: 1 }, { type: "shadow", ticks: 2 }, { type: "lines", ticks: 4 }]) });
/** The grammar along a variant's own blow direction (deg; null = radial). */
export const impactAlong = (dir = null) => Object.freeze({ ...IMPACT, ...(Number.isFinite(dir) ? { dir } : {}) });
export const HIT_HOUSE = IMPACT;
/** How long the intro's own motion stands still at the contact (ms): under the two full-field drawings (3 ticks of 41.7 ms)
 *  and one more frame of the scene, so the held picture is SEEN before the release (anime hit-stop: 3-6 frames). */
export const HITSTOP = 150;
export const hitSpec = (seed, impact = IMPACT, colors = null) => ({ kind: impact.kind ?? "hit", magnitude: impact.magnitude ?? 1.0, seed: `intro:${seed}`, tone: impact.tone ?? "hero",
  frames: impact.frames.map((f) => ({ ...f })), ...(Number.isFinite(impact.dir) ? { dir: impact.dir } : {}), ...(Array.isArray(colors) && colors.length === 2 ? { colors: [...colors] } : {}),
  hitstop: false, punch: false, figures: false, ...(letrPaint() ? { paint: letrPaint() } : {}) });
/** Lead v15 (dev/intro-perf-lead-v15.md): the intro's impact drawings go to the graphics card (LETR 1.9.31 `paint: "gpu"`): no
 *  software raster or read-back in a lead frame (the owner accepted slightly different pixels, 2026-11-28). A/B switch for the
 *  measurements: localStorage "mth.letrPaint" = "cpu" gives LETR's old software path. */
export function letrPaint() {
  try { if (globalThis.localStorage?.getItem("mth.letrPaint") === "cpu") return null; } catch { /* no storage: the default */ }
  return "gpu";
}
const tonesMemo = new WeakMap();   // bitmap -> the figure's telling colours (#rrggbb, up to 3) on a <= 48 px copy
/** v7: the picture's own telling colours (color-sample suggestColors on a small copy), for impact colours that never melt
 *  into the figure (v10: and the panel's separation, intro-layout separatePanel); [] without a picture or when it cannot be read. */
export function figureTones(pic) {
  if (!pic?.bitmap) return [];
  if (tonesMemo.has(pic.bitmap)) return tonesMemo.get(pic.bitmap);
  let out = [];
  try {
    const k = 48 / Math.max(pic.w, pic.h), nw = Math.max(2, Math.round(pic.w * k)), nh = Math.max(2, Math.round(pic.h * k));
    const c = new OffscreenCanvas(nw, nh), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(pic.bitmap, 0, 0, nw, nh);
    out = suggestColors(x.getImageData(0, 0, nw, nh).data, nw, nh, { count: 3 });
  } catch { out = []; }
  tonesMemo.set(pic.bitmap, out);
  return out;
}
/** The impact's anchor: a square of side `side` x H round (x, y), its middle held inside [mx, 1 - mx] x [my, 1 - my] of the window. */
export function hitPoint(x, y, W, H, { side = 0.11, mx = 0.2, my = 0.24 } = {}) {
  const s = side * H, cx = Math.min(W * (1 - mx), Math.max(W * mx, x)), cy = Math.min(H * (1 - my), Math.max(H * my, y));
  return { x: cx - s / 2, y: cy - s / 2, w: s, h: s };
}
/** The early call's key: the window and the anchor box rounded to 2 px (fonts that came late move it: no match). */
export const hitKey = (W, H, box) => `${W}x${H}|${[box.x, box.y, box.w, box.h].map((v) => Math.round(v / 2)).join(",")}`;
export const ahead = impactAhead();
/* The struck figure for LETR: a hidden canvas of the pose (at most 256 px: LETR reads no more) at the figure's rest box in
   window px, in a hidden fixed host on the body. LETR reads its picture for the silhouette and its box for the place.
   intro-perf v10 (dev/intro-perf-v10.md): it stays a plain (GPU) canvas, drawn as before: LETR's drawings that copy it
   (the shadow frame's 24 enlarged outlines) then stay on the GPU too. A SOFTWARE stand-in was tried: no read-back waits,
   but it moved LETR's shadow drawing to the CPU (a steady 16-17 ms raster in the lead). The read-backs of it happen in
   the prepare's idle slots instead (look-intro: I.warmFor, I.warm), early and once per kept stand-in.
   It is KEPT per picture and rest box (standKey), not per show: LETR keeps the art it works out per picture element, so
   the next show of the same figure in the same window reads nothing again. At most STAND_MAX are kept (oldest out).
   Lead LETR (dev/intro-perf-lead-letr.md): the stand-in's PIXELS depend only on the picture, its crop and the canvas size
   (the long side is always 256, the box keeps the crop's aspect), never on the box's place: the key holds only those, and
   a kept stand-in is moved to the box asked for (standAt). So one stand-in (and LETR's art of it, 25-45 ms of pixel work
   on a real pose) serves every variant and window size, and stand-warm.mjs can make it at world load. A picture named
   with nameBitmap(pic, url) is keyed by its url, so the same file decoded again (cache trimmed) still finds it. */
const STAND_MAX = 12;
const stands = new Map();   // standKey -> host (insertion order = age)
const bitmapIds = new WeakMap();
const bitmapUrls = new WeakMap();
let bitmapSeq = 0;
/** The picture `pic` was decoded from `url` (decoding is deterministic: the same file gives the same pixels). */
export const nameBitmap = (pic, url) => { if (pic?.bitmap && typeof url === "string" && url) bitmapUrls.set(pic.bitmap, url); };
const standSize = (g) => { const k = Math.min(1, 256 / Math.max(1, g.w, g.h)); return [Math.max(2, Math.round(g.w * k)), Math.max(2, Math.round(g.h * k))]; };
export const standKey = (pic, g) => {
  let id = bitmapUrls.has(pic.bitmap) ? `u:${bitmapUrls.get(pic.bitmap)}` : bitmapIds.get(pic.bitmap);
  if (!id) { id = ++bitmapSeq; bitmapIds.set(pic.bitmap, id); }
  return `${id}|${[g.sx, g.sy, g.sw, g.sh].map((v) => Math.round(v * 4) / 4).join(",")}|${standSize(g).join("x")}`;
};
/** Put a stand-in canvas at the box g (window px). */
export function standAt(c, g) {
  if (!c?.style || !g) return;
  Object.assign(c.style, { position: "absolute", left: px(g.x), top: px(g.y), width: px(g.w), height: px(g.h) });
}
/** Is a stand-in for this picture and crop kept already? */
export const hasStand = (pic, g) => { const h = pic?.bitmap && g ? stands.get(standKey(pic, g)) : null; return !!(h?.isConnected && h.firstChild?.width); };
export function standIn(showId, pic, g) {
  if (showId == null || g?.kind !== "cut" || !pic?.bitmap || !globalThis.document?.body) return null;
  const key = standKey(pic, g), had = stands.get(key);
  if (had?.isConnected && had.firstChild?.width) { stands.delete(key); stands.set(key, had); standAt(had.firstChild, g); return had.firstChild; }
  if (had) dropStand(key);
  try {
    const [cw, ch] = standSize(g), c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    c.getContext("2d").drawImage(pic.bitmap, g.sx, g.sy, g.sw, g.sh, 0, 0, c.width, c.height);
    standAt(c, g);
    const host = el("div", "mth-in-standin");
    host.setAttribute("aria-hidden", "true");
    Object.assign(host.style, { position: "fixed", left: "0px", top: "0px", width: "0px", height: "0px", visibility: "hidden", pointerEvents: "none" });
    host.append(c); document.body.append(host);
    stands.set(key, host);
    while (stands.size > STAND_MAX) dropStand(stands.keys().next().value);
    return c;
  } catch { return null; }
}
function dropStand(key) { const h = stands.get(key); if (!h) return; stands.delete(key); try { h.firstChild.width = 0; h.remove(); } catch { /* gone */ } }
/** The impact frame at the title hit (LETR, non-scene frames only: plan §3.5 pt 3) on the struck figure (`subject`, a
 *  stand-in canvas) or round the variant's anchor box; the one prepare() called in the lead when it matches (wave 1 perf
 *  P4, impact-ahead.mjs), else a fresh one. */
export function titleHit(ctx, fx, box, seed, W, H, impact = IMPACT, colors = null, subject = null) {
  const { timeline: tl, reduced, offsetMs, startPage } = ctx;
  const I = ctx.letters?.impact;
  const pre = ahead.take(ctx.root?.dataset?.show, hitKey(W, H, box), startPage + tl.clashMs);
  if (!I?.play || reduced || offsetMs > tl.clashMs + 200) { if (pre) { try { pre.handle.stop?.(); } catch { /* gone */ } } return null; }
  if (pre) { adoptLayer(pre.layer, fx); return pre.handle; }
  const anchor = el("div", "mth-in-anchor");                                     // the blow's point (the figure is the subject when there is one)
  Object.assign(anchor.style, { left: px(box.x), top: px(box.y), width: px(box.w), height: px(box.h) });
  fx.append(anchor);
  try {
    return I.play({ ...hitSpec(seed, impact, colors), subject: subject ?? anchor, parent: fx, blowAt: startPage + tl.clashMs }) ?? null;
  } catch (e) { console.warn(`${MODULE_ID} | intro impact`, e); return null; }
}

/* ---------------- v10: the figure's contact, light and print (critique A2) ---------------- */
/** The figure element's own keys round the contact C (on top of whatever carries it there): it lands squashed, HOLDS
 *  through the hit-stop, springs past its shape and settles (1.06 -> 0.98 -> 1, exponential ease-out). `pre` = a transform
 *  in front of the scale (e.g. its lean). -> keys for track() (from C to the settle). */
export function contactKeys(C, { squash = [1.08, 0.9], over = [0.96, 1.05], hold = HITSTOP, settle = 300, pre = "" } = {}) {
  const sc = ([x, y]) => `${pre} scale(${x}, ${y})`.trim();
  return [
    { t: C, transform: sc(squash), easing: "steps(1, end)" },
    { t: C + hold, transform: sc(squash), easing: "cubic-bezier(.2,.9,.3,1)" },
    { t: C + hold + settle * 0.35, transform: sc(over), easing: EASE_OUT },
    { t: C + hold + settle, transform: sc([1, 1]) }
  ];
}
/* v11 (dev/intro-variants-v11.md, critique A7): the MOVING HOLD, opt-in for a variant's own planes. One continuous camera
   travel from the release of the hit to the exit (out of the hit a little faster, never stopping), each plane at its own
   rate (far slow, near fast: parallax), and the figure breathing. Pure keys for track(). */
/** The hold's travel 0..1 at t between a (the release) and b (the exit): a steady glide blended with an ease-out, so its
 *  speed falls from the hit but never reaches zero before b. */
export function holdU(t, a, b) {
  if (!(b > a)) return t >= b ? 1 : 0;
  const u = Math.min(1, Math.max(0, (t - a) / (b - a)));
  return 0.6 * u + 0.4 * (1 - (1 - u) ** 2);
}
/** Keys sampling f(u) (a transform string) from a to b every `step` ms (linear between: the glide's curve), u = holdU. */
export function glideKeys(a, b, f, step = 240) {
  if (!(b > a)) return [];
  const n = Math.max(1, Math.ceil((b - a) / step)), out = [];
  for (let i = 0; i <= n; i++) { const t = a + ((b - a) * i) / n; out.push({ t, transform: f(holdU(t, a, b), t), easing: "linear" }); }
  return out;
}
/** Breathing keys from a to b: rest at a, then in / out every period / 2 (sine-like ease), back to rest by b; f(u, p, t)
 *  makes the transform at glide share u and breath p (0 rest .. 1 full in) at t. */
export function breathKeys(a, b, f, period = 2200) {
  if (!(b > a)) return [];
  const half = Math.max(200, period / 2), out = [{ t: a, transform: f(0, 0, a), easing: "cubic-bezier(.45,0,.55,1)" }];
  let t = a + half, i = 1;
  for (; t + half <= b; t += half, i++) out.push({ t, transform: f(holdU(t, a, b), i % 2, t), easing: "cubic-bezier(.45,0,.55,1)" });
  out.push({ t: b, transform: f(1, 0, b), easing: "linear" });
  return out;
}
/** The hit's print and light on the figure (a cut-out only), inside its element: a MISREGISTERED accent copy behind it for
 *  the release frames (the print slipping on the blow), and one SPECULAR SWEEP clipped to his own alpha (a paper-white
 *  copy seen through a moving slanted window that counter-moves it, so the light travels over a still figure; transforms
 *  only). play(C, E, offsetMs, dir) schedules both. -> { play } */
export function figureFx(figEl, fig, pal, g) {
  if (g.kind !== "cut" || !fig?.canvas?.width) return { play() {} };
  const [mis] = ghostCanvases(fig.canvas, pal.accent, 1), [lit] = ghostCanvases(fig.canvas, "#fffaf0", 1);
  if (!mis || !lit) return { play() {} };
  const misEl = el("div", "mth-in-misreg");
  mis.className = "mth-in-pic"; misEl.append(mis);
  const front = figEl.children ? [...figEl.children].indexOf(fig.canvas) : -1;
  if (front >= 0 && figEl.insertBefore) figEl.insertBefore(misEl, fig.canvas); else figEl.prepend(misEl);
  const ww = fig.w * 0.34, skew = -17;
  const win = el("div", "mth-in-sheen"), inner = el("div", "mth-in-sheenpic");
  Object.assign(win.style, { left: "0px", top: "0px", width: px(ww), height: px(fig.h) });
  Object.assign(inner.style, { left: "0px", top: "0px", width: px(fig.w), height: px(fig.h) });
  lit.className = "mth-in-pic"; inner.append(lit); win.append(inner); figEl.append(win);
  return {
    play(C, E, offsetMs, dir = -1) {
      const t0 = C + HITSTOP - 20, ox = -dir * g.h * 0.011, oy = g.h * 0.006;
      const sh = (k) => `translate(${px(ox * k)}, ${px(oy * k)})`;
      track(misEl, E, offsetMs, [{ t: 0, opacity: 0, transform: sh(1.6) }, { t: t0, opacity: 0, transform: sh(1.6), easing: "steps(1, end)" },
        { t: t0 + 1, opacity: 0.9, transform: sh(1.6), easing: "steps(2, end)" }, { t: t0 + 84, opacity: 0.9, transform: sh(0.6), easing: "linear" },
        { t: t0 + 170, opacity: 0, transform: sh(0) }, { t: E, opacity: 0, transform: sh(0) }]);
      const x0 = -ww * 1.3, x1 = fig.w + ww * 0.3, s0 = t0 + 40, s1 = s0 + 380;
      const w = (x) => `translateX(${px(x)}) skewX(${skew}deg)`, i = (x) => `skewX(${-skew}deg) translateX(${px(-x)})`;
      track(win, E, offsetMs, [{ t: 0, transform: w(x0), opacity: 0 }, { t: s0, transform: w(x0), opacity: 0.5, easing: "cubic-bezier(.3,.1,.3,1)" },
        { t: s1, transform: w(x1), opacity: 0.5, easing: "steps(1, end)" }, { t: s1 + 1, transform: w(x1), opacity: 0 }, { t: E, transform: w(x1), opacity: 0 }]);
      track(inner, E, offsetMs, [{ t: 0, transform: i(x0) }, { t: s0, transform: i(x0), easing: "cubic-bezier(.3,.1,.3,1)" }, { t: s1, transform: i(x1) }, { t: E, transform: i(x1) }]);
    }
  };
}

/* ---------------- lead v16 (dev/intro-perf-lead-v16.md): text fitted outside the mount's tree ---------------- */
// A premount's V.mount builds the whole intro and THEN fits its text (layRibbon / layBalloon / layCaption read offsetWidth):
// the first read made Chrome style and lay out the entire new tree inside the mount's one task (1-1.8 ms cold, of a 3.5-5 ms
// task: with Foundry's ~3 ms frame that dropped a frame ~300 ms before the start). While a mount builds, look-intro keeps
// its root out of style and layout (display: none, liftMount) and each fit runs with ITS block lifted into a hidden mirror
// of the block's own ancestors (the same elements: the root's and every ancestor's classes and inline styles, cloned
// without children), so a read lays out only that block; the block goes back to its place right after. The tree's own
// style and layout then come once, in the next frame. Same elements, same rules, same fonts: the same sizes.
let LIFT = null;                                                                  // the root of the mount being built (display: none), or null
/** The mount of `root` begins: its tree is kept out of style and layout until landMount. */
export function liftMount(root) { if (!root?.style) return; LIFT = root; root.style.display = "none"; }
/** The mount of `root` is built: its tree is styled and laid out again (in the next frame). */
export function landMount(root) { if (LIFT === root) LIFT = null; root?.style?.removeProperty?.("display"); }
/** Run fn (it reads the layout of `reads`, elements inside `block`) with `block` lifted out of the hidden root being
 *  built into a hidden mirror of its ancestors, then put back where it was. Not lifting (fn as is): no mount being built,
 *  the block not inside it, or a read element outside the block. -> fn's result */
export function lifted(block, reads, fn) {
  const root = LIFT;
  if (!root || !block?.parentNode || block === root || !root.contains(block) || reads.some((r) => r && !block.contains(r)) || !globalThis.document?.body) return fn();
  const parent = block.parentNode, next = block.nextSibling, chain = [];
  for (let a = parent; a; a = a === root ? null : a.parentNode) chain.unshift(a);
  let top = null, at = null;
  for (const a of chain) {
    const m = a.cloneNode(false);
    if (a === root) { m.style.removeProperty("display"); m.style.visibility = "hidden"; m.style.pointerEvents = "none"; m.setAttribute("aria-hidden", "true"); }
    if (at) at.append(m); else top = m;
    at = m;
  }
  document.body.append(top);
  at.append(block);
  try { return fn(); } finally { parent.insertBefore(block, next); top.remove(); }
}

/* ---------------- the ribbon: the NAME on yellow, the title on the black plate ---------------- */
/** The ribbon's elements (the same classes for every variant and for prepare's hidden copy, so the same styles measure
 *  the same). letters: the name as one span per letter (.mth-in-ch, inside a no-wrap span per word, .mth-in-wd) for a
 *  letter-by-letter entrance; the text and its wrapping stay the same. */
export function ribbonEls(main, kicker, { letters = false } = {}) {
  const ribbon = el("div", "mth-in-ribbon"), slide = el("div", "mth-in-slide"), dupEl = el("div", "mth-in-dup"), face = el("div", "mth-in-face");
  const tbox = el("div", "mth-in-tbox"), titleEl = el("div", "mth-in-title");
  if (letters) {
    main.split(/\s+/).filter(Boolean).forEach((w, i) => {
      if (i) titleEl.append(" ");
      const wd = el("span", "mth-in-wd");
      for (const ch of w) wd.append(el("span", "mth-in-ch", ch));
      titleEl.append(wd);
    });
  } else titleEl.textContent = main;
  tbox.append(titleEl); face.append(tbox);
  let kick = null;
  if (kicker) { kick = el("div", "mth-in-kicker", kicker); face.append(kick); }
  slide.append(dupEl, face); ribbon.append(slide);
  return { ribbon, slide, dupEl, face, tbox, titleEl, kick };
}
export const ribbonSpan = (W, rib) => rib.span ?? (2 * Math.max(rib.cx, W - rib.cx) + 0.3 * W) / rib.cos;
export const ribbonBw = (H) => Math.max(3, H * 0.0055);
/** The ribbon's text, laid out on its elements (mount, and prepare on a hidden copy): titleEl = the name (the big text,
 *  fitTitle down to its floor, then two lines) placed on `stretch` { from, to, align } (screen x), kick = the title plate
 *  over its left end (read before the name), shrunk to the same stretch.
 *  -> { titleBox (the name's rest box on screen), kickBox (the plate's, null without one), rh, kh, avail, left } */
export function layRibbon(els, W, H, rib, stretch, span, bw) {
  return lifted(els.ribbon, [els.titleEl, els.kick], () => layRibbonHere(els, W, H, rib, stretch, span, bw));
}
function layRibbonHere(els, W, H, rib, stretch, span, bw) {
  const { ribbon, dupEl, tbox, titleEl, kick } = els;
  const base = INTRO.title.size * H * (stretch.scale ?? 1), floor = INTRO.title.floor * H;   // scale: a variant's bigger name (drop's sign)
  const avail = Math.max(40, (stretch.to - stretch.from) / rib.cos);
  titleEl.style.whiteSpace = "nowrap"; titleEl.style.maxWidth = "none"; titleEl.style.width = "max-content"; titleEl.style.fontSize = px(base);
  const fit = fitTitle(titleEl.offsetWidth, avail, base, floor);
  titleEl.style.fontSize = px(fit.size);
  if (fit.wrap) { titleEl.style.whiteSpace = "normal"; titleEl.style.maxWidth = px(avail); }
  const tw = Math.min(avail, titleEl.offsetWidth), th = titleEl.offsetHeight;
  const rh = th + fit.size * 0.42 + bw * 2;
  let left = span / 2 + (stretch.from - rib.cx) / rib.cos;                  // local x of the text start
  if (stretch.align === "center") left += (avail - tw) / 2;
  else if (stretch.align === "right") left += avail - tw;                     // v4 cut-in: the name ends at the figure
  Object.assign(ribbon.style, { left: px(rib.cx - span / 2), top: px(rib.cy - rh / 2), width: px(span), height: px(rh), transform: `rotate(${rib.deg.toFixed(3)}deg)` });
  ribbon.style.setProperty("--in-bw", px(bw));
  Object.assign(dupEl.style, { top: px(rh * 0.2), height: px(rh) });
  Object.assign(tbox.style, { left: px(left), top: px((rh - th) / 2 - bw), width: px(tw), height: px(th) });
  // the rest boxes on screen (local box: x from the ribbon's left end, y from its middle line): the rotated bounds
  const a = (rib.deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
  const onScreen = (lx0, ly0, w, h) => {
    const pts = [[lx0, ly0], [lx0 + w, ly0], [lx0, ly0 + h], [lx0 + w, ly0 + h]].map(([x, y]) => [rib.cx + (x - span / 2) * ca - y * sa, rib.cy + (x - span / 2) * sa + y * ca]);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  let kh = 0, kickBox = null;
  if (kick) {
    // the plate: a share of the name's size, shrunk (then wrapped upward) to the name's stretch, so a long title stays on screen
    // v5 (judge v4 D13: a long title was 10-14 px on a 1600 px frame): a bigger share and a floor of 2.1 % of the height
    // (19 px at 900): a title too long at the floor wraps upward instead of shrinking further
    const kFloor = Math.max(14, H * 0.021), kBase = Math.max(kFloor, Math.min(fit.size * 0.36, H * 0.034));
    kick.style.whiteSpace = "nowrap"; kick.style.maxWidth = "none"; kick.style.fontSize = px(kBase);
    const kf = fitKicker(kick.offsetWidth, avail, kBase, kFloor);
    kick.style.fontSize = px(kf.size);
    if (kf.wrap) { kick.style.whiteSpace = "normal"; kick.style.maxWidth = px(avail); }
    kh = kick.offsetHeight;
    // v10b (long epithet over a right-aligned name ran past the name's end into the figure): the plate starts at the
    // name's start but never ends past the stretch's end (then it shifts left, never before the stretch's start)
    const s0 = span / 2 + (stretch.from - rib.cx) / rib.cos, kw = Math.min(avail, kick.offsetWidth);
    const kl = kickLeft(left - kh * 0.2, kw, s0 - kh * 0.2, s0 + avail), kt = -kh + bw * 0.5;
    Object.assign(kick.style, { left: px(kl), top: px(kt) });
    kickBox = onScreen(kl, kt - rh / 2, Math.min(avail, kick.offsetWidth), kh);
  }
  return { titleBox: onScreen(left, -th / 2, tw, th), kickBox, rh, kh, avail, left, size: fit.size };
}
/** prepare(): the name's rest box, laid out on a hidden copy of the ribbon (one style + layout in an idle slot); the same
 *  text and elements as the mount's, else the early impact's key misses. */
export function titleBoxAhead(W, H, rib, stretch, main, kicker, opts = {}) {
  const host = el("div", "mth-spectacle mth-in");
  Object.assign(host.style, { visibility: "hidden", pointerEvents: "none" });
  host.setAttribute("aria-hidden", "true");
  const els = ribbonEls(main, kicker, opts);
  host.append(els.ribbon);
  document.body.append(host);
  try { return layRibbon(els, W, H, rib, stretch, ribbonSpan(W, rib), ribbonBw(H)).titleBox; }
  finally { host.remove(); }
}

/* ---------------- the catchphrase: a speech balloon ---------------- */
/** The balloon's elements, the quote one span per word (text only: joined by plain spaces, so it wraps like the whole). */
export function balloonEls(words) {
  const balloon = el("div", "mth-in-balloon"), pop = el("div", "mth-in-pop");
  const bsvg = svgEl("svg", { class: "mth-in-bsvg" });
  const quoteEl = el("div", "mth-in-quote");
  words.forEach((w, i) => { if (i) quoteEl.append(" "); quoteEl.append(el("span", "mth-in-word", w)); });
  pop.append(bsvg, quoteEl); balloon.append(pop);
  return { balloon, pop, bsvg, quoteEl };
}
/** Fit and place the balloon in `room` { left, right, top, bottom(x), h?, slide? } on `side` of the head, its tail at
 *  `tailAt` (default the head); h = the height it is fitted to (default bottom at its far side - top), slide = a slanted
 *  floor: slid away from the head until it stands above it (placeBalloonSide). -> the placed box { x, y, w, h, tail } */
/*  style (v6, judge v5 shared item 1): { shape: "round" | "slant" | "plate" (intro-layout balloonShape), fill, ink (its
 *  keyline and drop block), text (the quote's colour), streaks: true = three air streaks trailing behind it (cut-in) }. */
export function layBalloon(b, W, H, head, room, side = "right", tailAt = null, style = {}) {
  return lifted(b.balloon, [b.quoteEl], () => layBalloonHere(b, W, H, head, room, side, tailAt, style));
}
function layBalloonHere(b, W, H, head, room, side, tailAt, style) {
  const fill = style.fill ?? PAPER, ink = style.ink ?? INK;
  if (style.text) b.quoteEl.style.color = style.text;
  const { balloon, pop, bsvg, quoteEl } = b;
  const qBase = Math.max(INTRO.quote.px, INTRO.quote.size * H), qFloor = Math.max(INTRO.quote.px, INTRO.quote.floor * H);
  const padK = { x: 0.95, y: 0.62 };
  const measure = (s) => {
    quoteEl.style.fontSize = px(s);
    const maxText = Math.max(60, Math.min(INTRO.quote.maxW * W, room.right - room.left - 2 * padK.x * s));
    quoteEl.style.maxWidth = px(maxText); quoteEl.style.width = "max-content";
    return { w: quoteEl.offsetWidth + 2 * padK.x * s, h: quoteEl.offsetHeight + 2 * padK.y * s };
  };
  const q = fitQuote(measure, { w: room.right - room.left, h: room.h ?? room.bottom(side === "left" ? room.left : room.right) - room.top }, qBase, qFloor);
  measure(q.size);
  const tw2 = quoteEl.offsetWidth, th2 = quoteEl.offsetHeight;
  const w = tw2 + 2 * padK.x * q.size, h = th2 + 2 * padK.y * q.size;
  // placed beside the head (the face), its tail aimed at tailAt (the mouth) when given
  const bl = placeBalloonSide(w, h, { x: head.x + (side === "left" ? -0.03 : 0.03) * H, y: head.y }, room, side);
  if (tailAt) bl.tail = { x: tailAt.x, y: tailAt.y };
  Object.assign(balloon.style, { left: px(bl.x), top: px(bl.y), width: px(w), height: px(h) });
  Object.assign(quoteEl.style, { left: px(padK.x * q.size), top: px(padK.y * q.size) });
  const tx = bl.tail.x - bl.x, ty = bl.tail.y - bl.y;
  const sw = Math.max(3, H * 0.0042);
  bsvg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  bsvg.setAttribute("width", w.toFixed(1)); bsvg.setAttribute("height", h.toFixed(1));
  const body = balloonShape(style.shape ?? "round", w, h), tail = balloonTail(w, h, tx, ty, 0.6);
  const deep = style.shape === "plate" ? 2.6 : 1.4;                                  // the sign is a thick slab
  const streaks = style.streaks ? [0.25, 0.5, 0.75].map((k, i) => {
    // v8 (judge v7 C6: the streaks ran into the head): they trail on the side AWAY from the head (the balloon is blown
    // off him, its air streams behind it)
    const y = h * k, x0 = side === "left" ? -sw * 3 : w + sw * 3, len = (0.16 + 0.07 * (i % 2)) * w * (side === "left" ? -1 : 1);
    return svgEl("path", { d: `M ${x0.toFixed(1)} ${y.toFixed(1)} h ${len.toFixed(1)}`, stroke: ink, "stroke-width": (sw * (1.6 - 0.3 * i)).toFixed(1), "stroke-linecap": "round", fill: "none" });
  }) : [];
  bsvg.replaceChildren(
    ...streaks,
    svgEl("path", { d: tail, fill: ink, stroke: ink, "stroke-width": sw * 2, "stroke-linejoin": "round", transform: `translate(${(sw * deep).toFixed(1)} ${(sw * deep).toFixed(1)})` }),
    svgEl("path", { d: body, fill: ink, stroke: ink, "stroke-width": sw * 2, "stroke-linejoin": "round", transform: `translate(${(sw * deep).toFixed(1)} ${(sw * deep).toFixed(1)})` }),
    svgEl("path", { d: tail, fill: "none", stroke: ink, "stroke-width": sw * 2, "stroke-linejoin": "round" }),
    svgEl("path", { d: body, fill: "none", stroke: ink, "stroke-width": sw * 2, "stroke-linejoin": "round" }),
    svgEl("path", { d: tail, fill }),
    svgEl("path", { d: body, fill })
  );
  const ox = tx > w / 2 ? Math.max(w * 0.7, Math.min(w, tx)) : Math.min(w * 0.3, Math.max(0, tx));
  pop.style.transformOrigin = `${px(ox)} ${px(h * 0.62)}`;
  balloon.style.transformOrigin = pop.style.transformOrigin;
  return bl;
}
/** The fonts a mount measures with: relayout once they have loaded if they had not (late fonts move the text). */
export function onFonts(H, root, relayout) {
  try {
    const spec = [`${Math.round(INTRO.title.size * H)}px Titles`, `${Math.round(INTRO.quote.size * H)}px Comic`];
    if (!spec.every((s) => document.fonts.check(s))) Promise.all(spec.map((s) => document.fonts.load(s))).then(() => { if (root.isConnected) relayout(); }).catch(() => {});
  } catch { /* no font API */ }
}
export const fontSpecs = (H) => [`${Math.round(INTRO.title.size * H)}px Titles`, `${Math.round(INTRO.quote.size * H)}px Comic`, "bold 20px Comic"];

/* ---------------- lead v16 (dev/intro-perf-lead-v16.md): the quote's font sizes laid out ahead ---------------- */
// On a fresh page the FIRST layout of the quote's face at a new size costs ~0.6-0.9 ms (the page's per-size font caches),
// the same text at a size used before ~0.1 ms, whatever the element or the words. The balloon and the caption are fitted
// in the mount (fitQuote: up to 8 sizes, each a forced layout), so a cold page's caption fit was ~4-5 ms of the mount's one
// task (page: V.mount 7.1 ms, 6 of it in reads). The sizes fitQuote tries depend only on the window's height and the fit's
// scale, so they are laid out here once, on a hidden copy, one size per idle slot at an unwatched moment (stand-warm at
// load; the show's prepare for sizes still missing). The mount itself is unchanged: same code, same sizes, same layout.
/** The fit scales the variants' quotes use: layBalloon 1 (every balloon), layCaption 1.3 (page's caption). */
export const FIT_SCALES = Object.freeze([1, 1.3]);
export const fitScalesOf = (id) => (id === "page" ? [1.3] : [1]);
/** The font sizes fitQuote tries for a quote fitted at `scale` in a window H tall (layBalloon / layCaption's base and
 *  floor), as the px() strings the mount sets: base first, floor last. */
export function quoteLadder(H, scale = 1) {
  const base = Math.max(INTRO.quote.px, INTRO.quote.size * H * scale), floor = Math.max(INTRO.quote.px, INTRO.quote.floor * H);
  const out = [];
  for (let i = 0; i <= 7; i++) { const s = px(base - ((base - floor) * i) / 7); if (!out.includes(s)) out.push(s); }
  return out;
}
const fitDone = new Set();                                                        // px strings laid out on this page (the quote's face)
/** The ladder sizes for these scales not yet laid out on this page. */
export const fitWarmSizes = (H, scales = FIT_SCALES) => [...new Set(scales.flatMap((k) => quoteLadder(H, k)))].filter((s) => !fitDone.has(s));
/** Every capital the quote's face draws (text-transform: uppercase) with Polish ones, digits and punctuation, so the warm
 *  covers a quote not known yet; the show's own words go in front when they are. */
export const FIT_GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ ĄĆĘŁŃÓŚŹŻ 0123456789 .,!?;:'\"-–—…()";
/** Lay the quote out at `size` (a px string) on a hidden balloon copy: one forced layout of a tiny tree. -> true when done. */
export function fitWarmStep(size, text = "") {
  if (fitDone.has(size) || !globalThis.document?.body) return false;
  const host = el("div", "mth-spectacle mth-in");
  Object.assign(host.style, { visibility: "hidden", pointerEvents: "none" });
  host.setAttribute("aria-hidden", "true");
  const b = balloonEls(`${text} ${FIT_GLYPHS}`.split(/\s+/).filter(Boolean));
  b.quoteEl.style.whiteSpace = "normal"; b.quoteEl.style.width = "max-content"; b.quoteEl.style.maxWidth = "640px"; b.quoteEl.style.fontSize = size;
  host.append(b.balloon);
  document.body.append(host);
  try { void b.quoteEl.offsetWidth; fitDone.add(size); return true; } catch { return false; } finally { host.remove(); }
}

/* ---------------- the speaker's mouth, the figure's own pixels ---------------- */
/** Where the balloon's tail aims: the mouth, a little under the face the face finder found (the eyes' height); a full-frame
 *  portrait's face is bigger in its frame. */
export function mouthOf(g) {
  const f = g.face ?? g.head;
  return { x: f.x, y: f.y + (g.kind === "frame" ? 0.07 : g.kind === "sil" ? 0.06 : 0.034) * g.h };
}
const alphas = new WeakMap();   // bitmap -> { nw, nh, a } | null: the cut-out's opaque pixels on a <= 96 px copy
export function alphaOf(pic) {
  if (!pic?.bitmap) return null;
  if (alphas.has(pic.bitmap)) return alphas.get(pic.bitmap);
  let m = null;
  try {
    const k = 96 / Math.max(pic.w, pic.h), nw = Math.max(2, Math.round(pic.w * k)), nh = Math.max(2, Math.round(pic.h * k));
    const c = new OffscreenCanvas(nw, nh), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(pic.bitmap, 0, 0, nw, nh);
    const d = x.getImageData(0, 0, nw, nh).data, a = new Uint8Array(nw * nh);
    for (let i = 0; i < nw * nh; i++) a[i] = d[i * 4 + 3] > 90 ? 1 : 0;
    m = { nw, nh, a };
  } catch { m = null; }
  alphas.set(pic.bitmap, m);
  return m;
}
export const overlapArea = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
/** The share of rect r (window px) the figure covers, its outline and accent duplicate included (pad px around it):
 *  a cut-out by its own pixels, a portrait or a silhouette by its box. */
export function figureCover(pic, g, r, pad = 0) {
  const box = { x: g.x - pad, y: g.y - pad, w: g.w + 2 * pad, h: g.h + 2 * pad };
  const m = g.kind === "cut" ? alphaOf(pic) : null;
  if (!m) return overlapArea(r, box) / Math.max(1, r.w * r.h);
  const at = (x, y) => {
    const u = (g.sx + ((x - g.x) / g.w) * g.sw) / pic.w, v = (g.sy + ((y - g.y) / g.h) * g.sh) / pic.h;
    return u >= 0 && u < 1 && v >= 0 && v < 1 && m.a[Math.floor(v * m.nh) * m.nw + Math.floor(u * m.nw)] === 1;
  };
  const step = Math.max(6, Math.min(r.w, r.h) / 7);
  let n = 0, hit = 0;
  for (let y = r.y + step / 2; y < r.y + r.h; y += step) for (let x = r.x + step / 2; x < r.x + r.w; x += step) {
    n++;
    if (at(x, y) || at(x + pad, y) || at(x - pad, y) || at(x, y + pad) || at(x, y - pad)) hit++;
  }
  return hit / Math.max(1, n);
}
/** The face and everything under it to the neck (rumble words never stand there, judge: a word on the jaw). */
export const faceZone = (g, H) => { const f = g.face ?? g.head; return { x: f.x - H * 0.1, y: f.y - H * 0.11, w: H * 0.2, h: H * 0.27 }; };

/* ---------------- the pose's menace: rumble words ---------------- */
// Judge 2026-11-26: the same word twice (an echo), words on words, words on the cape / the arm / the jaw, words left over the
// map after the exit. Now: different words (a repeat of the same sound is re-seeded), each word REPLACES the one before
// (they alternate between two spots: the old one leaves while the new one lands, never more than two up), the spots are
// looked for in free space (off the figure's own pixels, its face and neck, the balloon, the name and the plate), every
// word grows a little over the one before (escalation), and the words live in a layer of the variant's composition (they
// leave with it; the variant hides the layer the moment its composition has gone).
const norm = (t) => String(t ?? "").toUpperCase().replace(/[^A-Z]/g, "").replace(/(.)\1+/g, "$1");
/** The sound words of a show: n different sounds (deterministic for the seed, so prepare and the mount ask the same);
 *  kinds[i] = the vocabulary kind of the i-th (v5: the score's `menaceKinds`: a cut-in boost's sonic boom, drop's debris,
 *  smash's heartbeat; default the pose's rumble). */
export function rumbleWords(L, seed, n, kinds = []) {
  const out = [], seen = new Set();
  for (let i = 0; i < n; i++) {
    let got = null;
    const kind = kinds[i] ?? "rumble";
    for (let k = 0; k < 6 && !got; k++) {
      const key = `menace:${seed}:${i}:${k}${kind === "rumble" ? "" : `:${kind}`}`;
      try { const w = L.word(kind, { lang: "en", seed: key, loud: 0.5 + 0.12 * i, long: 0.35 }); if (!seen.has(norm(w.text)) || k === 5) got = { key, w }; } catch { /* next seed */ }
    }
    if (got) { seen.add(norm(got.w.text)); out.push(got); }
  }
  return out;
}
export const rumbleSize = (H, i) => H * (0.056 + 0.008 * Math.min(i, 3));
/** The LETR options of the i-th rumble word (without parent / startAt / at): prepare and mount ask the same.
 *  look = the variant's own word look (v5, judge v4 shared item 4: one cream look in all four): { colors, in, holdKind,
 *  out, rotation(i), size (a factor) }, the caller's pins winning over the sound's motion row. */
export function menaceOpts(H, key, i, t, end, look = null) {
  const o = { lang: "en", seed: key, magnitude: 0.55 + 0.12 * i, space: "screen", size: rumbleSize(H, i) * (look?.size ?? 1), fit: "exact",
    keepInView: false, flash: false, alt: " ", rotation: look?.rotation ? look.rotation(i) : i % 2 ? 6 : -5, hold: Math.max(300, end - t - 260) };
  if (look?.colors) o.colors = look.colors;
  if (look?.in) o.in = look.in;
  if (look?.holdKind) o.holdKind = look.holdKind;
  if (look?.out) o.out = look.out;
  return o;
}
/** Two spots for the words in `zone` { left, right, top, bottom } (window px), word boxes wordW x wordH: inside the
 *  window, clear of keepOff rects, the figure covering at most 4 % of the word (cover(rect) -> share), the first as near
 *  `near` as it can be, the second the next nearest that does not touch the first. -> [rect, rect?] */
export function wordSpots({ W, H, zone, wordW, wordH, keepOff = [], cover = () => 0, near, mx = 6, my = 6 }) {
  const bad = (r) => r.x < mx || r.y < my || r.x + r.w > W - mx || r.y + r.h > H - my || keepOff.some((o) => o && overlapArea(r, { x: o.x - 6, y: o.y - 6, w: o.w + 12, h: o.h + 12 }) > 0);
  const cands = [];
  const sx = Math.max(8, wordW * 0.2), sy = Math.max(8, wordH * 0.3);
  for (let cy = zone.top + wordH / 2; cy <= zone.bottom - wordH / 2 + 0.1; cy += sy) for (let cx = zone.left + wordW / 2; cx <= zone.right - wordW / 2 + 0.1; cx += sx) {
    const r = { x: cx - wordW / 2, y: cy - wordH / 2, w: wordW, h: wordH };
    if (!bad(r)) cands.push({ r, d: Math.hypot(cx - near.x, (cy - near.y) * 1.3) });
  }
  cands.sort((a, b) => a.d - b.d);
  const pick = (lim, not) => cands.find((c) => cover(c.r) <= lim && (!not || overlapArea({ x: c.r.x, y: c.r.y - wordH * 0.15, w: c.r.w, h: c.r.h * 1.3 }, not) === 0))?.r ?? null;
  const a = pick(0.04) ?? pick(0.12);
  if (!a) return [];
  const b = pick(0.04, a) ?? pick(0.12, a);
  return b ? [a, b] : [a];
}
/** The rumble words of a posed intro: LETR words started on the shared clock (a late joiner joins them mid-life), none in
 *  the static version or without LETR. spots: [rect, rect?] (the words alternate between them); parents: the layer each
 *  spot's word goes into (one per spot, or one for both). Returns handles. */
export function menace(ctx, H, seed, ex, spots, parents, motion = null, look = null) {
  const { reduced, offsetMs, startPage } = ctx;
  const L = ctx.letters;
  if (reduced || !L?.word || !L?.play || !ex.menace.length || !spots.length) return [];
  const handles = [];
  const words = rumbleWords(L, seed, ex.menace.length, ex.menaceKinds);
  words.forEach((v, i) => {
    const k = spots.length === words.length ? i : i % spots.length;             // a spot per word (null: no room), else alternating
    const t = ex.menace[i], end = ex.menaceEnd[i] ?? t + 1000, sp = spots[k], parent = parents[k] ?? parents[0];
    if (!sp) return;
    const o = menaceOpts(H, v.key, i, t, end, look);
    if (sp.k) o.size *= sp.k;                                                    // a spot found only for a smaller word (look-intro rumble)
    if (offsetMs > t + o.hold) return;                                          // a late joiner past its life
    try {
      // the variant's own motion of its words (a function `at` on the word's own clock, with x / y = its resting spot)
      const rest = { x: sp.x + sp.w / 2, y: sp.y + sp.h / 2 };
      const at = motion ? motion(i, rest, startPage + t, sp) ?? rest : rest;                // v8: + the spot (its box: room to the edges)
      const h = L.play(v.w.text, { ...v.w.play, ...o, at, parent, startAt: startPage + t });
      if (h) handles.push(h);
    } catch (e) { console.warn(`${MODULE_ID} | intro menace`, e); }
  });
  return handles;
}
/** The words' box for the spot search: the biggest standing ink of the show's words, as LETR itself measures it (the hold
 *  poses, the life of the held word, keyline, duplicate block: L.measure's standBox, unturned so the box holds the word at
 *  either tilt), else an estimate (LETR draws a word wider and taller than its size). */
const WORD_BOX = new Map();                                                      // seed:H:n:menace -> boxes (prepare measures, the mount reuses)
export function wordBoxes(L, seed, ex, H, look = null) {
  const n = ex.menace.length;
  if (!n || !L?.word) return [];
  const memo = `${seed}:${Math.round(H)}:${n}:${ex.menace.map(Math.round).join(",")}:${(ex.menaceKinds ?? []).join(",")}:${look?.id ?? ""}`;
  if (WORD_BOX.has(memo)) return WORD_BOX.get(memo);
  const words = rumbleWords(L, seed, n, ex.menaceKinds);
  const out = words.map((v, i) => {
    const size = rumbleSize(H, i) * (look?.size ?? 1);
    let w = Math.max(v.w.text.length, 4) * size * 0.75, h = size * 2.2;               // the estimate (LETR draws past its size)
    if (L.measure) try {
      const o = menaceOpts(H, v.key, i, ex.menace[i], ex.menaceEnd[i] ?? ex.menace[i] + 1000, look);
      const m = L.measure(v.w.text, { ...v.w.play, ...o }), b = m?.standBox ?? m?.box;
      if (b && Number.isFinite(b.x1 - b.x0) && b.x1 > b.x0) { w = b.x1 - b.x0; h = b.y1 - b.y0; }
    } catch { /* the estimate */ }
    return { w, h };
  });
  if (WORD_BOX.size > 24) WORD_BOX.clear();
  WORD_BOX.set(memo, out);
  return out;
}
export function wordBox(L, seed, ex, H, look = null) {
  const b = wordBoxes(L, seed, ex, H, look);
  return b.length ? { w: Math.max(...b.map((x) => x.w)), h: Math.max(...b.map((x) => x.h)) } : null;
}
/** A layer for words (and anything else that must ride a composition and leave with it). */
export const layerEl = (cls = "") => el("div", `mth-in-wlayer ${cls}`.trim());

/* ---------------- the ghost name: the NAME huge and hollow, scrolling behind (a designed field, motion in the hold) ---------------- */
/** n rows of the name repeated, hollow (an outline in `color`), each row a long strip the look moves. -> [row el] */
export function ghostRows(main, n, size, color, reps = 6) {
  const rows = [];
  const text = Array(Math.max(2, reps)).fill(main).join("  •  ");
  for (let i = 0; i < n; i++) {
    const row = el("div", "mth-in-ghost", text);
    row.style.fontSize = px(size);
    row.style.setProperty("--in-ghost", color);
    rows.push(row);
  }
  return rows;
}

/* ---------------- the caption box (the page's narration: the catchphrase in a box, no tail) ---------------- */
export function captionEls(words) {
  const caption = el("div", "mth-in-caption"), card = el("div", "mth-in-card"), quoteEl = el("div", "mth-in-cquote"), cover = el("div", "mth-in-ccover");
  words.forEach((w, i) => { if (i) quoteEl.append(" "); quoteEl.append(el("span", "mth-in-word", w)); });
  card.append(quoteEl, cover); caption.append(card);
  return { caption, card, quoteEl, cover };
}
/** Fit the caption in room { left, right, top, bottom } (window px), at its top-left. -> { x, y, w, h } */
export function layCaption(c, W, H, room, scale = 1) {
  return lifted(c.caption, [c.quoteEl], () => layCaptionHere(c, W, H, room, scale));
}
function layCaptionHere(c, W, H, room, scale) {
  const qBase = Math.max(INTRO.quote.px, INTRO.quote.size * H * scale), qFloor = Math.max(INTRO.quote.px, INTRO.quote.floor * H);
  const pad = { x: 0.75, y: 0.55 };
  const measure = (s) => {
    c.quoteEl.style.fontSize = px(s);
    c.quoteEl.style.maxWidth = px(Math.max(60, room.right - room.left - 2 * pad.x * s)); c.quoteEl.style.width = "max-content";
    return { w: c.quoteEl.offsetWidth + 2 * pad.x * s, h: c.quoteEl.offsetHeight + 2 * pad.y * s };
  };
  const q = fitQuote(measure, { w: room.right - room.left, h: room.bottom - room.top }, qBase, qFloor);
  const m = measure(q.size);
  const x = room.left, y = room.top;
  Object.assign(c.caption.style, { left: px(x), top: px(y), width: px(m.w), height: px(m.h) });
  Object.assign(c.quoteEl.style, { left: px(pad.x * q.size), top: px(pad.y * q.size) });
  c.caption.style.setProperty("--in-cbw", px(Math.max(3, H * 0.004)));
  return { x, y, w: m.w, h: m.h };
}

// one bake step per idle slot; while another show is on screen only a slot it leaves free, never forced (wave 2 T8)
export const idle = bakeIdle();
