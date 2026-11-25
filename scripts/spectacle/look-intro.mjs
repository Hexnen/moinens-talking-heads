// CHARACTER INTRO LOOK "cut-in" (dev/vs-screen-plan.md §4.1; the VS look's sibling, look-vs.mjs): a slanted comic
// panel band crosses the screen with the scene still visible above and below it; the character cuts in from the left
// and stands in it, cut by its lower edge and breaking out over its upper edge (a full-frame portrait stays inside the
// band, soft toward the rays); a yellow ribbon with the title slams across at the clash (the "title hit", with a
// non-scene LETR impact frame); the catchphrase follows as a speech balloon, its tail at the head. The picture is the
// character's intro POSE (art.introPose, a cut-out) when there is one, else the portrait / cutout, else a silhouette.
// Same language as the VS: flat panel colour with sunburst rays and halftone dots, thick baked ink outline + an accent
// duplicate on cut-outs, paper-and-ink panel edges, Titles lettering, ink and Invincible yellow.
//
// Motion, one kind per layer, all WAAPI on the shared timeline (delay = beat - offsetMs, so a late joiner lands on the
// right frame): dim = opacity; band, figure layer and front edge = one horizontal travel (in from the left, out to the
// right); figure = its own cut-in inside the band (lands just before the clash) and a slow push through the hold;
// panel rays = a slow zoom; ribbon = a slam along its own axis at the clash and out the other way; title / name plate
// = a stamp (scale); balloon = a pop from its tail; stage = the clash shake. Reduced motion / "static": the finished
// composition cuts in at 0 and out at the end, no impact frame.
//
// Sync probe: with localStorage "mth.spectacleProbe" = "1" a 12 px magenta square (.mth-intro-probe) cuts in at the
// show's start, top-left (dev/spectacle-sync.mjs reads x 10, y 10).
import { MODULE_ID } from "../constants.mjs";
import { bakeBudget } from "./bake-budget.mjs";
import { analyse, grown, profile } from "./look-vs.mjs";
import { INTRO, bandGeom, ribbonGeom, introBeats, introPalette, fitTitle, fitQuote, placeBalloon, balloonBody, balloonTail, nameDiffers } from "./intro-layout.mjs";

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
const panels = new Map(); // key -> OffscreenCanvas (window-sized: only the last one, released when its show ends: review S11)
let lastPanel = null;     // the panel the latest mount drew from
const focusOf = (W, H, g) => ({ x: g.head.x, y: Math.max(bandGeom(W, H).top(g.head.x) + 0.1 * H, g.head.y) });
function panelBake(W, H, pal, g) {
  const f = focusOf(W, H, g), pitch = Math.max(7, Math.min(W, H) * 0.011);
  const key = `${W}x${H}|${pal.base}${pal.ray}${pal.dot}|${Math.round(f.x)},${Math.round(f.y)}`;
  let c = panels.get(key);
  if (c) return c;
  c = new OffscreenCanvas(Math.max(2, Math.round(W)), Math.max(2, Math.round(H)));
  const x = c.getContext("2d");
  x.fillStyle = pal.base; x.fillRect(0, 0, W, H);
  // sunburst: 30 rays of 5 deg every 12 deg (CSS conic angles: 0 = up, clockwise; canvas: 0 = right)
  const R = Math.hypot(W, H) * 1.2, d2r = Math.PI / 180;
  x.fillStyle = pal.ray; x.beginPath();
  for (let a = 2; a < 362; a += 12) {
    const a0 = (a - 90) * d2r, a1 = (a + 5 - 90) * d2r;
    x.moveTo(f.x, f.y); x.arc(f.x, f.y, R, a0, a1); x.closePath();
  }
  x.fill();
  // halftone: one dot per tile (radius 28 % of the tile's half diagonal), as a pattern
  const tile = new OffscreenCanvas(Math.max(2, Math.round(pitch * 4)), Math.max(2, Math.round(pitch * 4))), t = tile.getContext("2d");
  const tp = tile.width / 4, r = tp * Math.SQRT1_2 * 0.295;
  t.fillStyle = pal.dot;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { t.beginPath(); t.arc(tp * (i + 0.5), tp * (j + 0.5), r, 0, Math.PI * 2); t.fill(); }
  const pat = x.createPattern(tile, "repeat");
  pat.setTransform?.(new DOMMatrix().scale(pitch / tp));
  x.fillStyle = pat; x.fillRect(0, 0, W, H);
  // vignette toward the edges, clear round the head
  const far = Math.max(Math.hypot(f.x, f.y), Math.hypot(W - f.x, f.y), Math.hypot(f.x, H - f.y), Math.hypot(W - f.x, H - f.y));
  const v = x.createRadialGradient(f.x, f.y, 0, f.x, f.y, far);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.14, "rgba(0,0,0,0)"); v.addColorStop(0.82, "rgba(0,0,0,.45)"); v.addColorStop(1, "rgba(0,0,0,.45)");
  x.fillStyle = v; x.fillRect(0, 0, W, H);
  panels.set(key, c);
  while (panels.size > 1) { const k = panels.keys().next().value, old = panels.get(k); panels.delete(k); if (old !== lastPanel) { old.width = 0; old.height = 0; } }
  return c;
}
function panelCanvas(W, H, pal, g) {
  const src = panelBake(W, H, pal, g), out = document.createElement("canvas");
  lastPanel = src;
  out.width = src.width; out.height = src.height;
  out.getContext("2d").drawImage(src, 0, 0);
  return out;
}

const baked = new WeakMap(); // bitmap -> Map(key -> OffscreenCanvas)
const bakes = bakeBudget({ maxBytes: 48 * 1024 * 1024, perMap: 5 }); // all baked figures together stay under a byte budget (review S11)
/**
 * The figure's canvas: cut-out = accent duplicate (trailing left, the way it came in) + ink outline + the picture;
 * frame = the picture cover-fitted into the band's left part, fading out toward the rays on its right; sil = the
 * silhouette with an accent rim. Returns { canvas, x, y, w, h } in CSS px (outline pad included).
 */
function figureCanvas(pic, g, accent, dpr) {
  const t = g.kind === "cut" ? Math.max(3, g.h * 0.0085) : g.kind === "sil" ? Math.max(2, g.h * 0.006) : 0;
  const dup = g.kind === "cut" ? { x: -g.h * 0.017, y: g.h * 0.008 } : { x: 0, y: 0 };
  const padX = t + Math.abs(dup.x) + 2, padT = t + Math.abs(dup.y) + 2;
  const k = g.kind === "sil" ? Math.min(dpr, 1) : Math.min(dpr, Math.max(0.25, g.sh / g.h));
  const cw = Math.max(2, Math.round((g.w + padX * 2) * k)), ch = Math.max(2, Math.round((g.h + padT * 2) * k));
  const key = `${g.kind}|${Math.round(g.w)}x${Math.round(g.h)}|${accent}|${Math.round(k * 100)}|${Math.round(g.sx)},${Math.round(g.sy)}`;
  const out = document.createElement("canvas");
  out.width = cw; out.height = ch;
  const ox = out.getContext("2d");
  const box = { canvas: out, x: g.x - padX, y: g.y - padT, w: g.w + padX * 2, h: g.h + padT * 2 };
  let cache = pic?.bitmap ? baked.get(pic.bitmap) : null;
  const hit = cache ? bakes.get(cache, key) : null;
  if (hit) { ox.drawImage(hit, 0, 0); return box; }
  const pw = Math.round(g.w * k), ph = Math.round(g.h * k), X = Math.round(padX * k), Y = Math.round(padT * k);
  const pc = new OffscreenCanvas(cw, ch), p2 = pc.getContext("2d");
  if (g.kind === "sil") p2.drawImage(silhouette(pw, ph, accent), X, Y);
  else p2.drawImage(pic.bitmap, g.sx, g.sy, g.sw, g.sh, X, Y, pw, ph);
  if (g.kind === "cut") {
    const dupC = grown(pc, t * k, accent), inkC = tinted(dupC, INK);       // one grow, two colours
    ox.drawImage(grown(dupC, t * 0.55 * k, INK), dup.x * k, dup.y * k);
    ox.drawImage(dupC, dup.x * k, dup.y * k);
    ox.drawImage(inkC, 0, 0);
    ox.drawImage(pc, 0, 0);
  } else if (g.kind === "frame") {
    ox.drawImage(pc, 0, 0);
    ox.globalCompositeOperation = "destination-in";
    const gx = ox.createLinearGradient(X, 0, X + pw, 0);
    gx.addColorStop(0, "#000"); gx.addColorStop(0.62, "#000"); gx.addColorStop(1, "rgba(0,0,0,0)");
    ox.fillStyle = gx; ox.fillRect(0, 0, cw, ch);
    ox.globalCompositeOperation = "source-over";
  } else {
    ox.drawImage(grown(pc, Math.max(2, g.h * 0.006) * k, accent), 0, 0);
    ox.drawImage(pc, 0, 0);
  }
  if (pic?.bitmap) {
    if (!cache) { cache = new Map(); baked.set(pic.bitmap, cache); }
    const keep = new OffscreenCanvas(cw, ch); keep.getContext("2d").drawImage(out, 0, 0); bakes.put(cache, key, keep);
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

/** The impact frame at the title hit (LETR, non-scene frames only: plan §3.5 pt 3) round the title's rest box. */
function titleHit(ctx, fx, box, seed) {
  const { timeline: tl, reduced, offsetMs, startPage } = ctx;
  const I = ctx.letters?.impact;
  if (!I?.play || reduced || offsetMs > tl.clashMs + 200) return null;
  const anchor = el("div", "mth-in-anchor");
  Object.assign(anchor.style, { left: px(box.x), top: px(box.y), width: px(box.w), height: px(box.h) });
  fx.append(anchor);
  try {
    return I.play({ kind: "hit", magnitude: 1.0, subject: anchor, seed: `intro:${seed}`, parent: fx, tone: "hero",
      frames: [{ type: "lines", ticks: 2 }, { type: "pop", ticks: 2 }, { type: "ring", ticks: 3 }, { type: "dots", ticks: 2 }, { type: "fade", ticks: 3 }],
      hitstop: false, punch: false, figures: false, blowAt: startPage + tl.clashMs }) ?? null;
  } catch (e) { console.warn(`${MODULE_ID} | intro impact`, e); return null; }
}

/* ---------------- the look ---------------- */
function mountIntro(ctx, W, H, dpr, seed) {
  const { root, payload: p, timeline: tl, reduced, offsetMs } = ctx;
  const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
  const pal = introPalette(p.color);
  const title = p.title || p.name || "?";
  const kicker = nameDiffers(p.name, title) ? p.name : "";
  root.classList.add("mth-in");
  for (const [k, v] of Object.entries({ base: pal.base, ray: pal.ray, dot: pal.dot, dark: pal.dark, accent: pal.accent })) root.style.setProperty(`--in-${k}`, v);
  if (probeOn()) root.append(el("div", "mth-intro-probe"));

  const dim = el("div", "mth-in-dim"), stage = el("div", "mth-in-stage"), fx = el("div", "mth-in-fx"), letters = el("div", "mth-in-letters");
  root.append(dim, stage, fx, letters);
  void letters;

  const band = bandGeom(W, H, 40), rib = ribbonGeom(W, H);
  const pic = chosenPicture(ctx, p);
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
  const fig = figureCanvas(pic, g, pal.accent, dpr);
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
  const span = (2 * Math.max(rib.cx, W - rib.cx) + 0.3 * W) / rib.cos;
  const ribbon = el("div", "mth-in-ribbon"), slide = el("div", "mth-in-slide"), dupEl = el("div", "mth-in-dup"), face = el("div", "mth-in-face");
  const tbox = el("div", "mth-in-tbox"), titleEl = el("div", "mth-in-title", title);
  tbox.append(titleEl); face.append(tbox);
  let kick = null;
  if (kicker) { kick = el("div", "mth-in-kicker", kicker); face.append(kick); }
  slide.append(dupEl, face); ribbon.append(slide); stage.append(ribbon);

  // speech balloon (the catchphrase), only with a quote
  let balloon = null, pop = null, quoteEl = null, bsvg = null;
  if (p.quote) {
    balloon = el("div", "mth-in-balloon"); pop = el("div", "mth-in-pop");
    bsvg = svgEl("svg", { class: "mth-in-bsvg" });
    quoteEl = el("div", "mth-in-quote", p.quote);
    pop.append(bsvg, quoteEl); balloon.append(pop); stage.append(balloon);
  }

  // text layout (measured; again once the fonts have loaded if they had not)
  const bw = Math.max(3, H * 0.0055);
  const lay = {};
  function layoutText() {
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
    let kh = 0;
    if (kick) {
      kick.style.fontSize = px(Math.max(14, Math.min(fit.size * 0.3, H * 0.03)));
      kh = kick.offsetHeight;
      Object.assign(kick.style, { left: px(left - kick.offsetHeight * 0.2), top: px(-kh + bw * 0.5) });
    }
    // the title's rest box on screen (for the impact frame): the rotated text box's bounds
    const a = (rib.deg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a);
    const lx0 = left - span / 2, ly0 = -th / 2;
    const pts = [[lx0, ly0], [lx0 + tw, ly0], [lx0, ly0 + th], [lx0 + tw, ly0 + th]].map(([x, y]) => [rib.cx + x * ca - y * sa, rib.cy + x * sa + y * ca]);
    const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]);
    lay.titleBox = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
    lay.rh = rh;
    if (!quoteEl) return;
    // balloon: right of the head, above the ribbon (and its name plate)
    const gap = 0.025 * H + kh * 0.9;
    const ribTop = (x) => rib.y(x) - rh / 2 / rib.cos - gap;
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
    // the band group: in from the left, out to the right
    const land = Math.max(1, Math.min(tl.enterMs, C - 120));
    for (const n of [bandEl, cast, front].filter(Boolean)) {
      track(n, E, offsetMs, [
        { t: 0, transform: `translateX(${px(-1.08 * W)})`, easing: EASE_OUT },
        { t: land, transform: "translateX(0px)", easing: "linear" },
        { t: X, transform: "translateX(0px)", easing: EASE_IN },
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
    anim(drift, [{ transform: "none" }, { transform: `translate(${px(0.014 * W)}, ${px(-0.006 * H)}) scale(1.03)` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,0,.4,1)");
    // ribbon: waits off the right, slams in along its axis at the clash, leaves to the left
    track(slide, E, offsetMs, [
      { t: 0, transform: `translateX(${px(span)})` },
      { t: Math.max(1, C - 150), transform: `translateX(${px(span)})`, easing: EASE_IN },
      { t: C, transform: `translateX(${px(-0.018 * W)})`, easing: EASE_OUT },
      { t: C + 170, transform: "translateX(0px)" },
      { t: Math.min(E - 1, X + 40), transform: "translateX(0px)", easing: EASE_IN },
      { t: E, transform: `translateX(${px(-span)})` }
    ]);
    anim(titleEl, [{ transform: "scale(1.5)", opacity: 0 }, { transform: "scale(0.95)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 10, 240, offsetMs);
    if (kick) anim(kick, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 120, 220, offsetMs);
    if (pop) {
      anim(pop, [{ transform: "scale(0.25)", opacity: 0 }, { transform: "scale(1.06)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], C + 290, 280, offsetMs);
      anim(balloon, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.86)", opacity: 0 }], X + 60, Math.max(1, Math.min(220, E - X - 60)), offsetMs, EASE_IN);
      balloon.style.transformOrigin = pop.style.transformOrigin;
    }
    // the clash shake
    const s = Math.max(3, Math.min(W, H) * 0.007);
    anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.5)})` }, { transform: `translate(${px(s * 0.7)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(-s * 0.3)}, ${px(s * 0.2)})` }, { transform: "none" }], C, 240, offsetMs, "linear");
  }
  const hit = titleHit(ctx, fx, lay.titleBox, seed);
  return hit ? [hit] : [];
}

const idle = () => new Promise((r) => (globalThis.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 100 }) : setTimeout(r, 16)));
/** Bake ahead during the lead: fonts, the picture, the figure the mount will ask for (never into the start). */
async function prepare(payload, { warm, startPage = Infinity } = {}) {
  const late = () => performance.now() > startPage - 250;
  const W = document.documentElement.clientWidth || innerWidth, H = document.documentElement.clientHeight || innerHeight;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  try { for (const s of [`${Math.round(INTRO.title.size * H)}px Titles`, `${Math.round(INTRO.quote.size * H)}px Comic`, "bold 20px Comic"]) document.fonts.load(s).catch(() => {}); } catch { /* no font API */ }
  if (!payload) return;
  const load = async (url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : await warm(url));
  const pic = (await load(payload.pose)) ?? (await load(payload.img));
  await idle();
  if (late()) return;
  const g = figureGeom(pic, W, H), pal = introPalette(payload.color);
  panelBake(W, H, pal, g);
  if (!pic) return;
  await idle();
  if (late()) return;
  figureCanvas(pic, g, pal.accent, dpr);
}

export const comicIntro = {
  id: "comic-intro",
  prepare,
  timeline: (payload, { tableMs, reduced }) => introBeats(tableMs, reduced),
  mount(ctx) {
    const { root } = ctx;
    const W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const seed = String(root.dataset.show ?? "intro");
    const handles = mountIntro(ctx, W, H, dpr, seed);
    const panel = lastPanel;
    return { destroy() {
      for (const h of handles) { try { h.stop?.(); } catch { /* gone */ } }
      // the show is over: its window-sized panel goes (a panel another intro baked ahead in the meantime stays)
      for (const [k, c] of panels) if (c === panel) { panels.delete(k); c.width = 0; c.height = 0; }
      if (lastPanel === panel) lastPanel = null;
    } };
  }
};
