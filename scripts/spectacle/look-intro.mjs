// CHARACTER INTRO LOOK "cut-in" (dev/vs-screen-plan.md §4.1; the VS look's sibling, look-vs.mjs): a slanted comic
// panel band crosses the screen with the scene still visible above and below it; the character cuts in from the left
// and stands in it, cut by its lower edge and breaking out over its upper edge (a full-frame portrait stays inside the
// band, soft toward the rays); a yellow ribbon with the NAME slams across at the clash (the "title hit", with a
// non-scene LETR impact frame), the title (origin, epithet: "VILTRUMITE") on a small plate over its left end, read
// first (the user 2026-11-25, intro-layout introText); the catchphrase follows as a speech balloon, its tail at the head. The picture is the
// character's intro POSE (art.introPose, a cut-out) when there is one, else the portrait / cutout, else a silhouette.
// Same language as the VS: flat panel colour with sunburst rays and halftone dots, thick baked ink outline + an accent
// duplicate on cut-outs, paper-and-ink panel edges, Titles lettering, ink and Invincible yellow.
//
// Motion, one kind per layer, all WAAPI on the shared timeline (delay = beat - offsetMs, so a late joiner lands on the
// right frame): dim = opacity; band, figure layer and front edge = one horizontal travel (in from the left, out to the
// right); figure = its own cut-in inside the band (lands just before the clash) and a slow push through the hold;
// panel rays = a slow zoom; ribbon = a slam along its own axis at the clash and out the other way; name / title plate
// = a stamp (scale); balloon = a pop from its tail; stage = the clash shake. Reduced motion / "static": the finished
// composition cuts in at 0 and out at the end, no impact frame.
// The hold is alive at every length (the user 2026-11-25: the intro may be longer, so a longer show must not be a longer
// still; intro-layout introExtras): cam = a slow push toward the head with a kick at each beat; the catchphrase is
// lettered word by word; beats = the name re-stamps with a small shake; with the JoJo pose (art.introPose) rumble words
// (LETR "rumble", English on every seat) rise one by one beside the figure, the pose's menace; the exit winds up (the band
// pulls back, the ribbon leans in) before everything leaves.
//
// Sync probe: with localStorage "mth.spectacleProbe" = "1" a 12 px magenta square (.mth-intro-probe) cuts in at the
// show's start, top-left (dev/spectacle-sync.mjs reads x 10, y 10).
import { MODULE_ID } from "../constants.mjs";
import { bakeBudget, bakeOwners, bakeIdle, stripeRows, stripeStep } from "./bake-budget.mjs";
import { analyse, grown, profile } from "./look-vs.mjs";
import { impactAhead, adoptLayer, callBeforeStart } from "./impact-ahead.mjs";
import { normalizeTimeline } from "./timeline.mjs";
import { INTRO, bandGeom, ribbonGeom, introBeats, introExtras, INTRO_HOLD, introPalette, fitTitle, fitKicker, fitQuote, placeBalloon, balloonBody, balloonTail, introText } from "./intro-layout.mjs";
import { lengthShare } from "./vs-layout.mjs";

const INK = "#0b0d16", PAPER = "#fffdf3";
const EASE_OUT = "cubic-bezier(.16,1,.3,1)";
const EASE_IN = "cubic-bezier(.7,0,.84,0)";
const SVG = "http://www.w3.org/2000/svg";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // always text, never markup
  return e;
}
function svgEl(tag, attrs = {}) {
  const e = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}
const px = (v) => `${Math.round(v * 10) / 10}px`;

/** WAAPI on the shared timeline: starts at `from` ms of the show, lasts `ms`; offsetMs > from joins mid-way. */
function anim(node, keyframes, from, ms, offsetMs, easing = EASE_OUT) {
  return node.animate(keyframes, { duration: Math.max(1, ms), delay: from - offsetMs, fill: "both", easing });
}
/** Keyframes over the whole show [{ t: ms, ...props, easing? }] -> one animation of length endMs from the show's 0. */
function track(node, endMs, offsetMs, keys) {
  const E = Math.max(1, endMs);
  const frames = keys.map(({ t, ...k }) => ({ offset: Math.min(1, Math.max(0, t / E)), ...k }));
  for (let i = 1; i < frames.length; i++) frames[i].offset = Math.max(frames[i].offset, frames[i - 1].offset);
  return node.animate(frames, { duration: E, delay: -offsetMs, fill: "both" });
}

const picOf = (ctx, url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : ctx.picture(url));
function probeOn() { try { return globalThis.localStorage?.getItem("mth.spectacleProbe") === "1"; } catch { return false; } }

/* ---------------- the picture: which, where, baked once ---------------- */
/** The picture the intro shows: the pose when it loaded, else the portrait / cutout, else null (silhouette). */
function chosenPicture(ctx, p) { return picOf(ctx, p.pose) ?? picOf(ctx, p.img); }

/**
 * Where the character goes (CSS px) and which part of the source is drawn. kind: "cut" (transparent background: stands
 * in the band, breaks out over its top), "frame" (fills the band's left part), "sil" (no picture).
 * Returns { kind, sx, sy, sw, sh, x, y, w, h, head: {x, y} } (x, y, w, h = the drawn picture without the outline pad).
 */
function figureGeom(pic, W, H) {
  const band = bandGeom(W, H);
  const kind = !pic?.bitmap ? "sil" : analyse(pic.bitmap).alpha ? "cut" : "frame";
  if (kind === "frame") {
    const w = INTRO.frame.w * W, y = band.top(w) - 4, h = band.bottom(0) + 4 - y;
    let sw = pic.w, sh = pic.h, sx = 0, sy = 0;
    if (sw / sh > w / h) { const nw = sh * (w / h); sx = (sw - nw) / 2; sw = nw; }
    else { const nh = sw / (w / h); sy = (sh - nh) * 0.2; sh = nh; }                 // faces sit high: keep the top
    return { kind, sx, sy, sw, sh, x: 0, y, w, h, head: { x: w * 0.46, y: y + h * 0.3 } };
  }
  let sx = 0, sy = 0, sw = 600, sh = 860, headU = 0.5, headV = 0.27;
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
  }
  let h = INTRO.fig.h * H, w = (h * sw) / sh;
  if (w > INTRO.fig.maxW * W) { w = INTRO.fig.maxW * W; h = (w * sh) / sw; }
  const cx = Math.max(INTRO.fig.cx * W, w / 2 - 0.02 * W);
  let y = INTRO.fig.top * H;
  const floor = band.bottom(cx) + 0.03 * H;                                           // the lower edge always cuts it
  if (y + h < floor) y = floor - h;
  const x = cx - w / 2;
  return { kind, sx, sy, sw, sh, x, y, w, h, head: { x: x + w * headU, y: y + h * headV } };
}

/** A styled stand-in for a missing picture: a bust silhouette with an accent rim light and a "?". */
function silhouette(w, h, accent) {
  const c = new OffscreenCanvas(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))), x = c.getContext("2d");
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
function tinted(src, color) {
  const c = new OffscreenCanvas(src.width, src.height), x = c.getContext("2d");
  x.drawImage(src, 0, 0); x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return c;
}

/* ---------------- the panel: rays from the head, halftone, vignette, baked once ---------------- */
// A canvas, not CSS gradients: a full-window repeating conic + tiled radial-gradient halftone cost ~100 ms of raster on
// the first show of a page (measured at 165 Hz); the same picture drawn into a canvas during the lead costs a few ms.
// Wave 1 perf P2/P5: painted straight into the canvas the show displays (no window-sized copy per show), one layer per
// idle slot of the lead and rastered there (a software canvas read back once per layer), so neither the copy nor the raster
// lands in a frame of the show. The show owns its canvas: destroy() shrinks it.
const panels = new Map(); // key -> { canvas, ctx, step } baked ahead for the next show (window-sized: at most two)
const panelOwners = bakeOwners(); // which shows baked which panel: release(showId) frees one its mount never took (wave 2 T7)
const freePanel = (key) => { const o = panels.get(key); if (!o) return; panels.delete(key); o.canvas.width = 0; o.canvas.height = 0; };
const focusOf = (W, H, g) => ({ x: g.head.x, y: Math.max(bandGeom(W, H).top(g.head.x) + 0.1 * H, g.head.y) });
const panelKey = (W, H, pal, g) => { const f = focusOf(W, H, g); return `${W}x${H}|${pal.base}${pal.ray}${pal.dot}|${Math.round(f.x)},${Math.round(f.y)}`; };
/** Paint layer `layer` (0 = base + rays, 1 = halftone, 2 = vignette) of the intro panel. */
function paintPanel(x, W, H, pal, g, layer, rows = null) {
  const f = focusOf(W, H, g), pitch = Math.max(7, Math.min(W, H) * 0.011);
  if (rows) { x.save(); x.beginPath(); x.rect(0, rows[0], W, rows[1] - rows[0]); x.clip(); }
  if (layer === 0) {
    x.fillStyle = pal.base; x.fillRect(0, 0, W, H);
    // sunburst: 30 rays of 5 deg every 12 deg (CSS conic angles: 0 = up, clockwise; canvas: 0 = right)
    const R = Math.hypot(W, H) * 1.2, d2r = Math.PI / 180;
    x.fillStyle = pal.ray; x.beginPath();
    for (let a = 2; a < 362; a += 12) {
      const a0 = (a - 90) * d2r, a1 = (a + 5 - 90) * d2r;
      x.moveTo(f.x, f.y); x.arc(f.x, f.y, R, a0, a1); x.closePath();
    }
    x.fill();
  } else if (layer === 1) {
    // halftone: one dot per tile (radius 28 % of the tile's half diagonal), as a pattern
    const tile = new OffscreenCanvas(Math.max(2, Math.round(pitch * 4)), Math.max(2, Math.round(pitch * 4))), t = tile.getContext("2d");
    const tp = tile.width / 4, r = tp * Math.SQRT1_2 * 0.295;
    t.fillStyle = pal.dot;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { t.beginPath(); t.arc(tp * (i + 0.5), tp * (j + 0.5), r, 0, Math.PI * 2); t.fill(); }
    const pat = x.createPattern(tile, "repeat");
    pat.setTransform?.(new DOMMatrix().scale(pitch / tp));
    x.fillStyle = pat; x.fillRect(0, 0, W, H);
    tile.width = 0; tile.height = 0;
  } else {
    // vignette toward the edges, clear round the head
    const far = Math.max(Math.hypot(f.x, f.y), Math.hypot(W - f.x, f.y), Math.hypot(f.x, H - f.y), Math.hypot(W - f.x, H - f.y));
    const v = x.createRadialGradient(f.x, f.y, 0, f.x, f.y, far);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.14, "rgba(0,0,0,0)"); v.addColorStop(0.82, "rgba(0,0,0,.45)"); v.addColorStop(1, "rgba(0,0,0,.45)");
    x.fillStyle = v; x.fillRect(0, 0, W, H);
  }
  if (rows) x.restore();
}
/** Stripes per layer in the bake (wave 2 perf: a whole window-size layer in one idle slot cost 12-15 ms at 165 Hz). */
const PANEL_STRIPES = 8;
/** One stripe of one layer per call (prepare: one per idle slot), bottom layer first: the same picture as three whole
 *  passes. -> true when the panel is complete. */
function panelStep(W, H, pal, g) {
  const key = panelKey(W, H, pal, g);
  let b = panels.get(key);
  if (!b) {
    const c = document.createElement("canvas");
    c.width = Math.max(2, Math.round(W)); c.height = Math.max(2, Math.round(H));
    b = { canvas: c, ctx: c.getContext("2d", { willReadFrequently: true }), step: 0 };
    panels.set(key, b);
    while (panels.size > 2) { const k0 = panels.keys().next().value; freePanel(k0); panelOwners.forget(k0); }
  }
  const s = stripeStep(b.step, PANEL_STRIPES, 3);
  if (s) {
    const h = b.canvas.height;
    const rows = [stripeRows(h, 1, PANEL_STRIPES, s.from)[0], stripeRows(h, 1, PANEL_STRIPES, s.to - 1)[1]];
    b.step = s.layer * PANEL_STRIPES + s.to;
    paintPanel(b.ctx, W, H, pal, g, s.layer, rows);
    b.ctx.getImageData(0, Math.min(h - 1, Math.round(rows[0])), 1, 1);   // raster now, not in the show
  }
  return b.step >= 3 * PANEL_STRIPES;
}
/** The panel canvas for a mount (finished here if the lead ran out): the show owns it from here. */
function panelCanvas(W, H, pal, g) {
  while (!panelStep(W, H, pal, g)) { /* finish what the lead left */ }
  const key = panelKey(W, H, pal, g), b = panels.get(key);
  panels.delete(key); panelOwners.forget(key);
  return b.canvas;
}

const baked = new WeakMap(); // bitmap -> Map(key -> OffscreenCanvas)
const bakes = bakeBudget({ maxBytes: 48 * 1024 * 1024, perMap: 5 }); // all baked figures together stay under a byte budget (review S11)
const kept = new WeakSet();   // canvases the budget keeps: shown again by the next show, never shrunk by destroy()
const drop = (...cs) => { for (const c of cs) { try { if (c && !kept.has(c)) { c.width = 0; c.height = 0; } } catch { /* a test double */ } } };
/**
 * The figure's canvas: cut-out = accent duplicate (trailing left, the way it came in) + ink outline + the picture;
 * frame = the picture cover-fitted into the band's left part, fading out toward the rays on its right; sil = the
 * silhouette with an accent rim. Returns { canvas, x, y, w, h } in CSS px (outline pad included).
 */
function figureCanvas(pic, g, accent, dpr, used = null) {
  const t = g.kind === "cut" ? Math.max(3, g.h * 0.0085) : g.kind === "sil" ? Math.max(2, g.h * 0.006) : 0;
  const dup = g.kind === "cut" ? { x: -g.h * 0.017, y: g.h * 0.008 } : { x: 0, y: 0 };
  const padX = t + Math.abs(dup.x) + 2, padT = t + Math.abs(dup.y) + 2;
  const k = g.kind === "sil" ? Math.min(dpr, 1) : Math.min(dpr, Math.max(0.25, g.sh / g.h));
  const cw = Math.max(2, Math.round((g.w + padX * 2) * k)), ch = Math.max(2, Math.round((g.h + padT * 2) * k));
  const key = `${g.kind}|${Math.round(g.w)}x${Math.round(g.h)}|${accent}|${Math.round(k * 100)}|${Math.round(g.sx)},${Math.round(g.sy)}`;
  const boxOf = (canvas) => ({ canvas, x: g.x - padX, y: g.y - padT, w: g.w + padX * 2, h: g.h + padT * 2 });
  let cache = pic?.bitmap ? baked.get(pic.bitmap) : null;
  const hit = cache ? bakes.get(cache, key) : null;
  // wave 1 perf P5: the cached canvas is the one shown (no copy per show); a copy only when it is on screen already
  if (hit && used && !used.has(hit) && !hit.isConnected) { used.add(hit); return boxOf(hit); }
  if (hit && !used) return boxOf(hit);   // prepare only warms the cache: no throwaway copy of a baked figure (wave 2 T3)
  const out = document.createElement("canvas");
  out.width = cw; out.height = ch;
  const ox = out.getContext("2d");
  const box = boxOf(out);
  if (hit) { ox.drawImage(hit, 0, 0); return box; }
  const pw = Math.round(g.w * k), ph = Math.round(g.h * k), X = Math.round(padX * k), Y = Math.round(padT * k);
  const pc = new OffscreenCanvas(cw, ch), p2 = pc.getContext("2d");
  if (g.kind === "sil") { const sil = silhouette(pw, ph, accent); p2.drawImage(sil, X, Y); drop(sil); }
  else p2.drawImage(pic.bitmap, g.sx, g.sy, g.sw, g.sh, X, Y, pw, ph);
  if (g.kind === "cut") {
    const dupC = grown(pc, t * k, accent), inkC = tinted(dupC, INK), dupInk = grown(dupC, t * 0.55 * k, INK);   // one grow, two colours
    ox.drawImage(dupInk, dup.x * k, dup.y * k);
    ox.drawImage(dupC, dup.x * k, dup.y * k);
    ox.drawImage(inkC, 0, 0);
    ox.drawImage(pc, 0, 0);
    drop(dupC, inkC, dupInk);
  } else if (g.kind === "frame") {
    ox.drawImage(pc, 0, 0);
    ox.globalCompositeOperation = "destination-in";
    const gx = ox.createLinearGradient(X, 0, X + pw, 0);
    gx.addColorStop(0, "#000"); gx.addColorStop(0.62, "#000"); gx.addColorStop(1, "rgba(0,0,0,0)");
    ox.fillStyle = gx; ox.fillRect(0, 0, cw, ch);
    ox.globalCompositeOperation = "source-over";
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
    used?.add(out);
  }
  return box;
}

/* ---------------- pieces ---------------- */
/** A paper strip with ink edges along the line (x0, y0) - (x1, y1): the panel's edge. */
function edgeSvg(W, H, lines, g) {
  const svg = svgEl("svg", { class: "mth-in-edge", viewBox: `0 0 ${W} ${H}`, width: W, height: H });
  for (const [w, c] of [[g + Math.max(5, g * 0.6), INK], [g, PAPER]]) {
    for (const [a, b] of lines) svg.append(svgEl("path", { d: `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} L ${b[0].toFixed(1)} ${b[1].toFixed(1)}`, fill: "none", stroke: c, "stroke-width": w, "stroke-linecap": "butt" }));
  }
  return svg;
}

const hitSpec = (seed) => ({ kind: "hit", magnitude: 1.0, seed: `intro:${seed}`, tone: "hero",
  frames: [{ type: "lines", ticks: 2 }, { type: "pop", ticks: 2 }, { type: "ring", ticks: 3 }, { type: "dots", ticks: 2 }, { type: "fade", ticks: 3 }],
  hitstop: false, punch: false, figures: false });
/** The early call's key: the window and the title's rest box rounded to 2 px (fonts that came late move it: no match). */
const hitKey = (W, H, box) => `${W}x${H}|${[box.x, box.y, box.w, box.h].map((v) => Math.round(v / 2)).join(",")}`;
const ahead = impactAhead();
/** The impact frame at the title hit (LETR, non-scene frames only: plan §3.5 pt 3) round the title's rest box; the one
 *  prepare() called in the lead when it matches (wave 1 perf P4, impact-ahead.mjs), else a fresh one. */
function titleHit(ctx, fx, box, seed, W, H) {
  const { timeline: tl, reduced, offsetMs, startPage } = ctx;
  const I = ctx.letters?.impact;
  const pre = ahead.take(ctx.root?.dataset?.show, hitKey(W, H, box), startPage + tl.clashMs);
  if (!I?.play || reduced || offsetMs > tl.clashMs + 200) { if (pre) { try { pre.handle.stop?.(); } catch { /* gone */ } } return null; }
  if (pre) { adoptLayer(pre.layer, fx); return pre.handle; }
  const anchor = el("div", "mth-in-anchor");
  Object.assign(anchor.style, { left: px(box.x), top: px(box.y), width: px(box.w), height: px(box.h) });
  fx.append(anchor);
  try {
    return I.play({ ...hitSpec(seed), subject: anchor, parent: fx, blowAt: startPage + tl.clashMs }) ?? null;
  } catch (e) { console.warn(`${MODULE_ID} | intro impact`, e); return null; }
}

/** The ribbon's text, laid out on its elements (mount, and prepare on a hidden copy): titleEl = the name (the big text,
 *  fitTitle down to its floor, then two lines), kick = the title plate over its left end (read before the name), shrunk
 *  to the same stretch. -> { titleBox (the name's rest box), kickBox (the plate's, null without one), rh, kh } */
function layTitle(els, W, H, g, rib, span, bw) {
  const { ribbon, dupEl, tbox, titleEl, kick } = els;
  const base = INTRO.title.size * H, floor = INTRO.title.floor * H;
  const xFrom = Math.max(INTRO.text.from * W, Math.min(g.x + g.w * 0.82, 0.55 * W));
  const avail = ((INTRO.text.to * W) - xFrom) / rib.cos;
  titleEl.style.whiteSpace = "nowrap"; titleEl.style.maxWidth = "none"; titleEl.style.width = "max-content"; titleEl.style.fontSize = px(base);
  const fit = fitTitle(titleEl.offsetWidth, avail, base, floor);
  titleEl.style.fontSize = px(fit.size);
  if (fit.wrap) { titleEl.style.whiteSpace = "normal"; titleEl.style.maxWidth = px(avail); }
  const tw = Math.min(avail, titleEl.offsetWidth), th = titleEl.offsetHeight;
  const rh = th + fit.size * 0.42 + bw * 2;
  const left = span / 2 + (xFrom - rib.cx) / rib.cos;                        // local x of the text start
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
    const kBase = Math.max(14, Math.min(fit.size * 0.3, H * 0.03));
    kick.style.whiteSpace = "nowrap"; kick.style.maxWidth = "none"; kick.style.fontSize = px(kBase);
    const kf = fitKicker(kick.offsetWidth, avail, kBase, 12);
    kick.style.fontSize = px(kf.size);
    if (kf.wrap) { kick.style.whiteSpace = "normal"; kick.style.maxWidth = px(avail); }
    kh = kick.offsetHeight;
    const kl = left - kh * 0.2, kt = -kh + bw * 0.5;
    Object.assign(kick.style, { left: px(kl), top: px(kt) });
    kickBox = onScreen(kl, kt - rh / 2, Math.min(avail, kick.offsetWidth), kh);
  }
  // the name's rest box on screen (for the impact frame)
  return { titleBox: onScreen(left, -th / 2, tw, th), kickBox, rh, kh };
}
/** The ribbon's elements (the same classes as the mount's, so the same styles measure the same). */
function ribbonEls(main, kicker) {
  const ribbon = el("div", "mth-in-ribbon"), slide = el("div", "mth-in-slide"), dupEl = el("div", "mth-in-dup"), face = el("div", "mth-in-face");
  const tbox = el("div", "mth-in-tbox"), titleEl = el("div", "mth-in-title", main);
  tbox.append(titleEl); face.append(tbox);
  let kick = null;
  if (kicker) { kick = el("div", "mth-in-kicker", kicker); face.append(kick); }
  slide.append(dupEl, face); ribbon.append(slide);
  return { ribbon, slide, dupEl, face, tbox, titleEl, kick };
}
const ribbonSpan = (W, rib) => (2 * Math.max(rib.cx, W - rib.cx) + 0.3 * W) / rib.cos;
const ribbonBw = (H) => Math.max(3, H * 0.0055);
/** prepare(): the name's rest box, laid out on a hidden copy of the ribbon (one style + layout in an idle slot); the
 *  same text as the mount's (introText), else the early impact's key misses. */
function titleBoxAhead(W, H, g, main, kicker) {
  const host = el("div", "mth-spectacle mth-in");
  Object.assign(host.style, { visibility: "hidden", pointerEvents: "none" });
  host.setAttribute("aria-hidden", "true");
  const rib = ribbonGeom(W, H), els = ribbonEls(main, kicker);
  host.append(els.ribbon);
  document.body.append(host);
  try { return layTitle(els, W, H, g, rib, ribbonSpan(W, rib), ribbonBw(H)).titleBox; }
  finally { host.remove(); }
}

/* ---------------- the pose's menace: rumble words beside the figure ---------------- */
/** The LETR options of the i-th rumble word (without parent / startAt / at): prepare and mount ask the same. */
function menaceOpts(H, seed, i, t, X) {
  return { lang: "en", seed: `menace:${seed}:${i}`, magnitude: 0.55 + 0.12 * i, space: "screen", size: H * (0.062 + 0.008 * i), fit: "exact",
    keepInView: false, flash: false, alt: " ", rotation: i % 2 ? 7 : -6, hold: Math.max(300, X - t - 120) };
}
/** Where the rumble words stand (window px): a rising zigzag beside the figure, on the side with room, clear of the
 *  balloon and the title ribbon (rects { x, y, w, h }); a spot that cannot be cleared is left out. */
function menaceSpots(n, g, W, H, wordW, wordH, keepOff) {
  const hit = (r) => keepOff.some((o) => o && r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
  const out = [];
  // one side only, the one with room (live check: a word sent round to the other side sat on the face, cut by the window)
  const right = W * 0.68, roomR = right - (g.x + g.w), roomL = g.x;
  const sides = roomR >= roomL ? [1] : [-1];
  for (let i = 0; i < n; i++) {
    let got = null;
    for (const sd of sides) {
      const x0 = sd > 0 ? Math.min(right - wordW / 2, g.x + g.w * 0.9 + wordW * 0.55) : Math.max(wordW / 2 + 8, g.x + g.w * 0.1 - wordW * 0.55);
      for (const dy of [0, -0.5, 0.5, -1, -1.5, -2, -2.5, -3, -3.5, -4]) {
        const cx = x0 + sd * (i % 2 ? wordW * 0.32 : 0), cy = g.y + g.h * (0.6 - 0.17 * i) + dy * wordH;
        const r = { x: cx - wordW / 2, y: cy - wordH / 2, w: wordW, h: wordH };
        if (r.y < 4 || r.y + r.h > H - 4 || r.x < 4 || r.x + r.w > W - 4 || hit(r)) continue;
        if (out.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h)) continue;
        got = r; break;
      }
      if (got) break;
    }
    if (got) out.push({ ...got, i });
  }
  return out;
}
/** The rumble words of a posed intro: LETR words started on the shared clock (a late joiner joins them mid-life), none in
 *  the static version or without LETR. Returns handles. */
function menace(ctx, letters, g, W, H, seed, ex, keepOff) {
  const { timeline: tl, reduced, offsetMs, startPage } = ctx;
  const L = ctx.letters;
  if (reduced || !L?.word || !L?.play || !ex.menace.length) return [];
  const handles = [];
  const words = ex.menace.map((t, i) => { try { return { t, i, w: L.word("rumble", { lang: "en", seed: `menace:${seed}:${i}`, loud: 0.55 + 0.12 * i, long: 0.35 }) }; } catch { return null; } }).filter(Boolean);
  if (!words.length) return [];
  const size = H * 0.078, wordW = Math.max(...words.map((v) => v.w.text.length)) * size * 0.62, wordH = size * 1.35;
  const spots = menaceSpots(words.length, g, W, H, wordW, wordH, keepOff);
  for (const sp of spots) {
    const v = words[sp.i];
    const o = menaceOpts(H, seed, v.i, v.t, tl.exitMs);
    if (offsetMs > v.t + o.hold) continue;                                    // a late joiner past its life
    try {
      const h = L.play(v.w.text, { ...v.w.play, ...o, at: { x: sp.x + sp.w / 2, y: sp.y + sp.h / 2 }, parent: letters, startAt: startPage + v.t });
      if (h) handles.push(h);
    } catch (e) { console.warn(`${MODULE_ID} | intro menace`, e); }
  }
  return handles;
}

/* ---------------- the look ---------------- */
function mountIntro(ctx, W, H, dpr, seed) {
  const { root, payload: p, timeline: tl, reduced, offsetMs } = ctx;
  const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
  const pal = introPalette(p.color);
  const { main, kicker } = introText(p);                                     // the name big, the title on the plate
  root.classList.add("mth-in");
  for (const [k, v] of Object.entries({ base: pal.base, ray: pal.ray, dot: pal.dot, dark: pal.dark, accent: pal.accent })) root.style.setProperty(`--in-${k}`, v);
  if (probeOn()) root.append(el("div", "mth-intro-probe"));

  const dim = el("div", "mth-in-dim"), cam = el("div", "mth-in-cam"), stage = el("div", "mth-in-stage"), fx = el("div", "mth-in-fx"), letters = el("div", "mth-in-letters");
  cam.append(stage);
  root.append(dim, cam, fx, letters);

  const band = bandGeom(W, H, 40), rib = ribbonGeom(W, H);
  const posePic = picOf(ctx, p.pose), pic = posePic ?? picOf(ctx, p.img);       // = chosenPicture (ctx.picture may wrap anew per call)
  const posed = !!posePic;
  const quoteWords = p.quote ? p.quote.split(/\s+/).filter(Boolean) : [];
  const ex = introExtras(tl, { words: quoteWords.length, pose: posed });
  const g = figureGeom(pic, W, H);
  const gEdge = Math.max(7, Math.min(W, H) * 0.012);

  // band: panel colour, rays from the head, halftone; the portrait (frame) inside it; the upper edge
  const bandEl = el("div", "mth-in-band");
  const clip = el("div", "mth-in-clip");
  clip.style.clipPath = `polygon(${band.poly.map(([x, y]) => `${px(x)} ${px(y)}`).join(", ")})`;
  const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
  push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
  bg.append(panelCanvas(W, H, pal, g));
  push.append(bg); clip.append(push); bandEl.append(clip);
  const fig = figureCanvas(pic, g, pal.accent, dpr, new Set());
  const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
  Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
  fig.canvas.className = "mth-in-pic";
  figEl.append(fig.canvas); drift.append(figEl); figIn.append(drift);
  drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(H)}`;
  const topLine = [[-40, band.top(-40)], [W + 40, band.top(W + 40)]], botLine = [[-40, band.bottom(-40)], [W + 40, band.bottom(W + 40)]];
  let cast = null;
  if (g.kind === "frame") { clip.append(figIn); bandEl.append(edgeSvg(W, H, [topLine], gEdge)); }
  else {
    bandEl.append(edgeSvg(W, H, [topLine], gEdge));
    cast = el("div", "mth-in-cast");                                           // above the lower edge only: it breaks out at the top
    const b = bandGeom(W, H, 40);
    cast.style.clipPath = `polygon(${px(-40)} ${px(-H)}, ${px(W + 40)} ${px(-H)}, ${px(W + 40)} ${px(b.bottom(W + 40))}, ${px(-40)} ${px(b.bottom(-40))})`;
    cast.append(figIn);
  }
  const front = el("div", "mth-in-front");
  front.append(edgeSvg(W, H, [botLine], gEdge));
  stage.append(bandEl);
  if (cast) stage.append(cast);
  stage.append(front);

  // ribbon: yellow strip with the accent duplicate under it, steeper than the band, off both window sides
  const span = ribbonSpan(W, rib);
  const els = ribbonEls(main, kicker), { ribbon, slide, titleEl, kick } = els;
  stage.append(ribbon);

  // speech balloon (the catchphrase), only with a quote
  let balloon = null, pop = null, quoteEl = null, bsvg = null;
  if (p.quote) {
    balloon = el("div", "mth-in-balloon"); pop = el("div", "mth-in-pop");
    bsvg = svgEl("svg", { class: "mth-in-bsvg" });
    quoteEl = el("div", "mth-in-quote");
    // word by word (text only, never markup): spans joined by plain spaces, so it wraps exactly like the whole text
    quoteWords.forEach((w, i) => { if (i) quoteEl.append(" "); quoteEl.append(el("span", "mth-in-word", w)); });
    pop.append(bsvg, quoteEl); balloon.append(pop); stage.append(balloon);
  }

  // text layout (measured; again once the fonts have loaded if they had not)
  const bw = ribbonBw(H);
  const lay = {};
  function layoutText() {
    const t = layTitle(els, W, H, g, rib, span, bw), kh = t.kh;
    lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
    lay.rh = t.rh;
    if (!quoteEl) return;
    // balloon: right of the head, above the ribbon (and its title plate)
    const gap = 0.025 * H + kh * 0.9;
    const ribTop = (x) => rib.y(x) - t.rh / 2 / rib.cos - gap;
    const room = { left: Math.max(g.head.x + 0.04 * W, 0.4 * W), right: 0.965 * W, top: 0.035 * H, bottom: ribTop };
    const qBase = Math.max(INTRO.quote.px, INTRO.quote.size * H), qFloor = Math.max(INTRO.quote.px, INTRO.quote.floor * H);
    const padK = { x: 0.95, y: 0.62 };
    const measure = (s) => {
      quoteEl.style.fontSize = px(s);
      const maxText = Math.min(INTRO.quote.maxW * W, room.right - room.left - 2 * padK.x * s);
      quoteEl.style.maxWidth = px(maxText); quoteEl.style.width = "max-content";
      return { w: quoteEl.offsetWidth + 2 * padK.x * s, h: quoteEl.offsetHeight + 2 * padK.y * s };
    };
    const q = fitQuote(measure, { w: room.right - room.left, h: room.bottom(room.right) - room.top }, qBase, qFloor);
    measure(q.size);
    const tw2 = quoteEl.offsetWidth, th2 = quoteEl.offsetHeight;
    const w = tw2 + 2 * padK.x * q.size, h = th2 + 2 * padK.y * q.size;
    const bl = placeBalloon(w, h, { x: g.head.x + 0.03 * H, y: g.head.y }, room);
    Object.assign(balloon.style, { left: px(bl.x), top: px(bl.y), width: px(w), height: px(h) });
    Object.assign(quoteEl.style, { left: px(padK.x * q.size), top: px(padK.y * q.size) });
    const tx = bl.tail.x - bl.x, ty = bl.tail.y - bl.y;
    const sw = Math.max(3, H * 0.0042);
    bsvg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
    bsvg.setAttribute("width", w.toFixed(1)); bsvg.setAttribute("height", h.toFixed(1));
    const body = balloonBody(w, h), tail = balloonTail(w, h, tx, ty, 0.6);
    bsvg.replaceChildren(
      svgEl("path", { d: tail, fill: INK, stroke: INK, "stroke-width": sw * 2, "stroke-linejoin": "round", transform: `translate(${(sw * 1.4).toFixed(1)} ${(sw * 1.4).toFixed(1)})` }),
      svgEl("path", { d: body, fill: INK, stroke: INK, "stroke-width": sw * 2, transform: `translate(${(sw * 1.4).toFixed(1)} ${(sw * 1.4).toFixed(1)})` }),
      svgEl("path", { d: tail, fill: "none", stroke: INK, "stroke-width": sw * 2, "stroke-linejoin": "round" }),
      svgEl("path", { d: body, fill: "none", stroke: INK, "stroke-width": sw * 2 }),
      svgEl("path", { d: tail, fill: PAPER }),
      svgEl("path", { d: body, fill: PAPER })
    );
    pop.style.transformOrigin = `${px(Math.min(w * 0.3, Math.max(0, tx)))} ${px(h * 0.62)}`;
    lay.balloon = bl;
  }
  layoutText();
  let fontsLate = false;
  try {
    const spec = [`${Math.round(INTRO.title.size * H)}px Titles`, `${Math.round(INTRO.quote.size * H)}px Comic`];
    if (!spec.every((s) => document.fonts.check(s))) {
      fontsLate = true;
      Promise.all(spec.map((s) => document.fonts.load(s))).then(() => { if (root.isConnected) layoutText(); }).catch(() => {});
    }
  } catch { /* no font API */ }
  void fontsLate;

  if (!reduced) {
    // dim
    anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 220, offsetMs, "linear");
    anim(dim, [{ opacity: 1 }, { opacity: 0 }], X + 120, Math.max(1, E - X - 120), offsetMs, "linear");
    // the band group: in from the left, out to the right after a short pull back (the exit winds up)
    const land = Math.max(1, Math.min(tl.enterMs, C - 120));
    const wind = X + Math.min(150, (E - X) * 0.28);
    for (const n of [bandEl, cast, front].filter(Boolean)) {
      track(n, E, offsetMs, [
        { t: 0, transform: `translateX(${px(-1.08 * W)})`, easing: EASE_OUT },
        { t: land, transform: "translateX(0px)", easing: "linear" },
        { t: X, transform: "translateX(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: wind, transform: `translateX(${px(-0.014 * W)})`, easing: EASE_IN },
        { t: E, transform: `translateX(${px(1.12 * W)})` }
      ]);
    }
    anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.08)" }], 0, E, offsetMs, "cubic-bezier(.25,.1,.25,1)");
    // the figure's own cut-in (lands just before the hit) and the push through the hold
    track(figIn, E, offsetMs, [
      { t: 0, transform: `translateX(${px(-0.36 * W)})`, easing: EASE_OUT },
      { t: Math.max(land + 60, C - 70), transform: `translateX(${px(0.008 * W)})`, easing: "ease-out" },
      { t: C + 110, transform: "translateX(0px)" },
      { t: E, transform: "translateX(0px)" }
    ]);
    anim(drift, [{ transform: "none" }, { transform: `translate(${px(0.014 * W)}, ${px(-0.006 * H)}) scale(1.03)` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,.05,.6,1)");
    // ribbon: waits off the right, slams in along its axis at the clash, leaves to the left
    track(slide, E, offsetMs, [
      { t: 0, transform: `translateX(${px(span)})` },
      { t: Math.max(1, C - 150), transform: `translateX(${px(span)})`, easing: EASE_IN },
      { t: C, transform: `translateX(${px(-0.018 * W)})`, easing: EASE_OUT },
      { t: C + 170, transform: "translateX(0px)" },
      { t: Math.min(E - 1, X + 20), transform: "translateX(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
      { t: Math.min(E - 1, X + 20 + Math.min(140, (E - X) * 0.26)), transform: `translateX(${px(0.012 * W)})`, easing: EASE_IN },
      { t: E, transform: `translateX(${px(-span)})` }
    ]);
    anim(titleEl, [{ transform: "scale(1.5)", opacity: 0 }, { transform: "scale(0.95)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 10, 240, offsetMs);
    if (kick) anim(kick, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 120, 220, offsetMs);
    if (pop) {
      anim(pop, [{ transform: "scale(0.25)", opacity: 0 }, { transform: "scale(1.06)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], ex.balloonAt, 280, offsetMs);
      if (ex.wordMs) [...quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], ex.balloonAt + 110 + i * ex.wordMs, 130, offsetMs, "linear"));
      anim(balloon, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.86)", opacity: 0 }], X + 60, Math.max(1, Math.min(220, E - X - 60)), offsetMs, EASE_IN);
      balloon.style.transformOrigin = pop.style.transformOrigin;
    }
    // the clash shake
    const s = Math.max(3, Math.min(W, H) * 0.007);
    anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.5)})` }, { transform: `translate(${px(s * 0.7)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(-s * 0.3)}, ${px(s * 0.2)})` }, { transform: "none" }], C, 240, offsetMs, "linear");
    // the camera: a slow push toward the head from the hit to the exit, a kick at each beat (one track: no two animations
    // on one node), held through the exit
    const k = lengthShare("intro", E), cs = 1.03 + 0.035 * k, smooth = (u) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
    // mostly linear (a smoothstep alone stalls through the last part of a long hold)
    const camAt = (t) => { const v = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))), u = 0.6 * v + 0.4 * smooth(v); return { x: -0.012 * W * u, y: 0.008 * H * u, s: 1 + (cs - 1) * u }; };
    const ct = (v) => `translate(${px(v.x)}, ${px(v.y)}) scale(${v.s.toFixed(4)})`;
    cam.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    const ck = [{ t: 0, transform: "none" }, { t: C, transform: ct(camAt(C)), easing: "linear" }];
    for (const b of ex.beats) {
      const a = camAt(b), pk = camAt(b + 80), z = camAt(b + INTRO_HOLD.beatMs);
      ck.push({ t: b, transform: ct(a), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: b + 80, transform: ct({ ...pk, s: pk.s * 1.022 }), easing: "cubic-bezier(.3,0,.2,1)" }, { t: b + INTRO_HOLD.beatMs, transform: ct(z), easing: "linear" });
    }
    ck.push({ t: X, transform: ct(camAt(X)) }, { t: E, transform: ct(camAt(X)) });
    track(cam, E, offsetMs, ck);
    // the beats: the name re-stamps (and the title plate after it), a small shake (one-off, no fill: the stamp and the
    // clash shake stand as they were outside it)
    for (const b of ex.beats) {
      titleEl.animate([{ transform: "scale(1)" }, { transform: "scale(1.07)", offset: 0.3 }, { transform: "scale(1)" }], { duration: 360, delay: b + 30 - offsetMs, easing: "cubic-bezier(.2,.7,.3,1)" });
      if (kick) kick.animate([{ transform: "scale(1)" }, { transform: "scale(1.1)", offset: 0.35 }, { transform: "scale(1)" }], { duration: 300, delay: b + 110 - offsetMs, easing: "cubic-bezier(.2,.7,.3,1)" });
      stage.animate([{ transform: "none" }, { transform: `translate(${px(s * 0.6)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(-s * 0.4)}, ${px(s * 0.3)})` }, { transform: "none" }], { duration: 200, delay: b + 60 - offsetMs, easing: "linear" });
    }
  }
  const hit = titleHit(ctx, fx, lay.titleBox, seed, W, H);
  const keepOff = [lay.titleBox, lay.kickBox, lay.balloon, lay.titleBox && { x: lay.titleBox.x - W * 0.04, y: lay.titleBox.y - H * 0.08, w: lay.titleBox.w + W * 0.08, h: lay.titleBox.h + H * 0.1 }];
  return [...(hit ? [hit] : []), ...menace(ctx, letters, g, W, H, seed, ex, keepOff)];
}

// one bake step per idle slot; while another show is on screen only a slot it leaves free, never forced (wave 2 T8)
const idle = bakeIdle();
/** Bake ahead during the lead (never into the start): fonts, the picture, the panel (one layer per idle slot), the figure,
 *  then the title hit's impact frame called with the blow at the clash (wave 1 perf P4). opts (index.mjs prepareLook): warm,
 *  startPage, letters, showId, tableMs, reduced. */
async function prepare(payload, { warm, startPage = Infinity, letters: L = null, showId = null, tableMs = 0, reduced = false } = {}) {
  const late = () => performance.now() > startPage - 250;
  const W = document.documentElement.clientWidth || innerWidth, H = document.documentElement.clientHeight || innerHeight;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const fonts = [];
  try { for (const s of [`${Math.round(INTRO.title.size * H)}px Titles`, `${Math.round(INTRO.quote.size * H)}px Comic`, "bold 20px Comic"]) fonts.push(document.fonts.load(s).catch(() => {})); } catch { /* no font API */ }
  if (!payload) return;
  const load = async (url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : await warm(url));
  const posePic = await load(payload.pose);
  const pic = posePic ?? (await load(payload.img));
  const g = figureGeom(pic, W, H), pal = introPalette(payload.color);
  for (let done = false; !done;) { await idle(); if (late()) return; done = panelStep(W, H, pal, g); panelOwners.claim(panelKey(W, H, pal, g), showId); }
  if (pic) {
    await idle();
    if (late()) return;
    figureCanvas(pic, g, pal.accent, dpr);
  }
  // the pose's rumble words: planned once here (the engine's settle memo serves the mount's play), one per idle slot
  if (posePic && !reduced && L?.word && L?.measure && showId != null) {
    const tl = normalizeTimeline(introBeats(tableMs, reduced), tableMs, reduced);
    const ex = introExtras(tl, { words: payload.quote ? payload.quote.split(/\s+/).filter(Boolean).length : 0, pose: true });
    for (const [i, t] of ex.menace.entries()) {
      await idle();
      if (late()) return;
      try { const w = L.word("rumble", { lang: "en", seed: `menace:${showId}:${i}`, loud: 0.55 + 0.12 * i, long: 0.35 }); L.measure(w.text, { ...w.play, ...menaceOpts(H, showId, i, t, tl.exitMs) }); } catch { /* the mount plans it */ }
    }
  }
  const I = L?.impact;
  if (!I?.play || reduced || showId == null || !Number.isFinite(startPage)) return;
  await Promise.all(fonts);
  callBeforeStart(startPage, () => {
    const { main, kicker } = introText(payload);
    const box = titleBoxAhead(W, H, g, main, kicker);
    const tl = normalizeTimeline(introBeats(tableMs, reduced), tableMs, reduced);
    ahead.call(showId, I, { ...hitSpec(String(showId)), subject: box }, { key: hitKey(W, H, box), blowAt: startPage + tl.clashMs });
  });
}

export const comicIntro = {
  id: "comic-intro",
  prepare,
  /** The show ended or was dropped before its mount: the impact called ahead for it goes (player.mjs finish). */
  release: (showId) => { ahead.drop(showId); for (const k of panelOwners.release(showId)) freePanel(k); },
  timeline: (payload, { tableMs, reduced }) => introBeats(tableMs, reduced),
  mount(ctx) {
    const { root } = ctx;
    const W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const seed = String(root.dataset.show ?? "intro");
    const handles = mountIntro(ctx, W, H, dpr, seed);
    return { destroy() {
      for (const h of handles) { try { h.stop?.(); } catch { /* gone */ } }
      // the show is over: its window-sized panel and other own canvases release their pixels now (wave 1 perf P5); the
      // cached figure stays for the next show; LETR's canvases (fx layer) are the engine's
      for (const c of root.querySelectorAll?.(".mth-in-stage canvas") ?? []) drop(c);
    } };
  }
};
