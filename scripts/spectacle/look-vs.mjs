// VS LOOK "splash page" (phase 2 of dev/vs-screen-plan.md, §3.5): two full-bleed comic panels, heroes left and foes
// right, slammed together on a slanted torn gutter; the characters stand cut by the bottom edge with a thick baked ink
// outline and an accent duplicate (the lettering's duplicate block carried onto the figures), the back row smaller and
// darker; names on caption boxes; "VS" lettered by LETR with a hand-drawn impact frame (anime-hit.mjs) at the
// clash; at the end the panels fly apart to their own sides and nothing is left.
//
// Motion, one kind per layer, all WAAPI on the shared timeline (delay = beat - offsetMs, so a late joiner lands on the
// right frame): dim = opacity; panel = horizontal travel (in, wait apart, slam, out); figure = rise from below; drift =
// a slow push toward the gutter through the hold; caption = slap (scale); gutter = crack open (scaleY) and fade out;
// stage = the clash shake. Reduced motion / "static": the finished composition cuts in at 0 and out at the end, the
// LETR word as its one still.
// The hold is alive at every length (the user 2026-11-25: VS may be longer, so a longer show must not be a longer still):
// cam = a slow camera push toward "VS" through the hold; panel rays = a slow zoom; front figures = breathing; surges
// (vs-layout vsSurges, more in a longer show) = a side lunges into the other's panel across the gutter, its figures punch
// forward, "VS" kicks and the stage gives a small shake; the exit winds up (a nudge in) before the panels fly apart.
//
// World setting "vsNames" (GM): false = pictures only (no name captions; a group keeps its ×N badge, the side its "+N").
// The writer freezes it into the payload (`names`); the look reads only the payload (wave 2 live QA F3).
// Sync probe: with localStorage "mth.spectacleProbe" = "1" a 12 px magenta square cuts in at the show's start, top-left
// (dev/spectacle-sync.mjs reads x 10, y 10). Off by default: it is a test mark, not part of the look.
import { MODULE_ID, EDGE } from "../constants.mjs";
import { normalizeTimeline } from "./timeline.mjs";
import { bakeBudget, bakeOwners, bakeIdle, stripeRows, stripeStep } from "./bake-budget.mjs";
import { impactAhead, adoptLayer, callBeforeStart } from "./impact-ahead.mjs";
import { drawnOn, drawnClash, bendShow, cutMs, CLASH_CUT, aheadWave } from "./anime-hit.mjs";
import { standIn, standKey, nameBitmap } from "./stand-in.mjs";
import { TEAR, sideCast, sideSlots, tearPoints, tearX, vsBeats, vsSurges, SURGE, lengthShare, nameSizes, safeAccent, settleBoxes, stripMode, stripCast, stripBands, STRIP_MAX, STRIP_EYES, bandSource, bandCut, mysteryEyes, EYE_GUIDE, rng, STRIP_BAND_MIN, isCrowd, cellFit, cellCaptionSize, crowdVsPlace, picChin, leadCapWidth } from "./vs-layout.mjs";

const SIDE = {
  heroes: { accent: "#ffe72a", dark: "#0b1a3a", base: "#1c4c9c", ray: "#2f6fd0", dot: "#6f9cf0", capBg: "#ffe72a", capInk: "#0b0d16", capEdge: "#0b0d16", tilt: -2.2 },
  foes:   { accent: "#ff7a2e", dark: "#1c0710", base: "#4e1020", ray: "#8a2230", dot: "#c0473a", capBg: "#0b0d16", capInk: "#fff3df", capEdge: "#ff7a2e", tilt: 2.2 }
};
const INK = "#0b0d16";
const EASE_OUT = "cubic-bezier(.16,1,.3,1)";
const EASE_IN = "cubic-bezier(.7,0,.84,0)";

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text; // always text, never markup
  return e;
}
const px = (v) => `${Math.round(v * 10) / 10}px`;

/** WAAPI on the shared timeline: starts at `from` ms of the show, lasts `ms`; offsetMs > from joins mid-way. */
function anim(node, keyframes, from, ms, offsetMs, easing = EASE_OUT) {
  return node.animate(keyframes, { duration: Math.max(1, ms), delay: from - offsetMs, fill: "both", easing });
}

/** A later anim() of the same property: held only from its own start on ("both" would cover the earlier one). */
const animAfter = (node, keyframes, from, ms, offsetMs, easing = EASE_OUT) =>
  node.animate(keyframes, { duration: Math.max(1, ms), delay: from - offsetMs, fill: "forwards", easing });

/* ---------------- pictures: analysed and baked once per bitmap and size ---------------- */
const info = new WeakMap();   // bitmap -> { alpha, top }  (has transparency; first opaque row share)
const baked = new WeakMap();  // bitmap -> Map(key -> canvas)
const bakes = bakeBudget({ maxBytes: 128 * 1024 * 1024, perMap: 7 }); // all baked figures together stay under a byte budget (review S11)
const kept = new WeakSet();   // canvases the budget keeps (destroy() leaves them alone; the next show shows them again)
/** Release scratch canvases now (their backing store goes at once, not at a later GC: wave 1 perf P5). */
export function drop(...cs) { for (const c of cs) { try { if (c && !kept.has(c)) { c.width = 0; c.height = 0; } } catch { /* a test double */ } } }

export function analyse(bm) {
  let a = info.get(bm);
  if (a) return a;
  a = { alpha: false, top: 0 };
  try {
    const n = 48, c = new OffscreenCanvas(n, n), x = c.getContext("2d", { willReadFrequently: true });
    x.drawImage(bm, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data;
    let clear = 0, top = n;
    for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) {
      const al = d[(y * n + i) * 4 + 3];
      if ((y === 0 || i === 0 || i === n - 1) && al < 200) clear++;
      if (al > 40 && y < top) top = y;
    }
    a.alpha = clear > 6;
    a.top = a.alpha ? Math.max(0, (top - 1) / n) : 0;
  } catch { /* keep defaults */ }
  info.set(bm, a);
  return a;
}

/** Fill the alpha of `src` with `color`, grown by `r` px (ring of copies), onto a new canvas of the same size. */
export function grown(src, r, color) {
  const c = new OffscreenCanvas(src.width, src.height), x = c.getContext("2d");   // the caller drops it after use
  const steps = Math.max(12, Math.min(20, Math.round(r * 1.4)));
  for (let k = 0; k < steps; k++) { const t = (k / steps) * Math.PI * 2; x.drawImage(src, Math.cos(t) * r, Math.sin(t) * r); }
  x.drawImage(src, 0, 0);
  x.globalCompositeOperation = "source-in";
  x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return c;
}

/** A styled stand-in for a missing picture: a bust silhouette with a rim light and a "?". */
function silhouette(w, h, side) {
  const c = new OffscreenCanvas(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))), x = c.getContext("2d");
  const s = SIDE[side];
  x.fillStyle = "#05060b";
  x.beginPath();
  x.ellipse(w * 0.5, h * 0.27, w * 0.2, h * 0.15, 0, 0, Math.PI * 2);          // head
  x.moveTo(w * 0.41, h * 0.38); x.lineTo(w * 0.59, h * 0.38); x.lineTo(w * 0.62, h * 0.48);   // neck
  x.bezierCurveTo(w * 0.95, h * 0.5, w * 1.0, h * 0.62, w * 1.0, h * 1.0);    // shoulder
  x.lineTo(0, h); x.bezierCurveTo(0, h * 0.62, w * 0.05, h * 0.5, w * 0.38, h * 0.48);
  x.closePath(); x.fill();
  // rim light on the gutter side
  x.save(); x.globalCompositeOperation = "source-atop";
  x.strokeStyle = s.accent; x.lineWidth = Math.max(2, w * 0.035);
  x.beginPath(); const sx = side === "heroes" ? 1 : -1;
  x.ellipse(w * 0.5 + sx * w * 0.025, h * 0.27, w * 0.2, h * 0.15, 0, sx > 0 ? -1.2 : 1.9, sx > 0 ? 1.2 : 4.3);
  x.stroke(); x.restore();
  x.fillStyle = s.accent; x.font = `${Math.round(h * 0.17)}px Titles, Comic, sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText("?", w * 0.5, h * 0.29);
  return c;
}

/** What of a picture a figure of height boxH shows, and how wide it stands: { kind, sx, sy, sw, sh, w, h }. */
function figureCut(pic, boxH) {
  const kind = !pic?.bitmap ? "sil" : analyse(pic.bitmap).alpha ? "cut" : "frame";
  // source rect: cut-outs lose their empty top, full frames are cropped to at most 0.78 : 1 around the middle
  let sx = 0, sy = 0, sw = pic?.w ?? 600, sh = pic?.h ?? 900;
  if (kind === "cut") { sy = Math.floor(analyse(pic.bitmap).top * sh); sh -= sy; }
  if (kind === "frame" && sw / sh > 0.78) { const nw = Math.round(sh * 0.78); sx = Math.round((sw - nw) / 2); sw = nw; }
  if (kind === "sil") { sw = 600; sh = 860; }
  return { kind, sx, sy, sw, sh, w: (boxH * sw) / sh, h: boxH };
}

/**
 * The figure's canvas, drawn once: cut-out = duplicate in the accent + ink outline + the picture; full frame = the
 * picture cropped to a portrait window with soft sides and top (EDGE.frameSide / frameTop, like the busts); no picture
 * = the silhouette. back: darker toward the side's dark tone and faded at its lower edge (it stands behind).
 * Returns { canvas, w, h, padL, padT } in CSS px (the canvas is CSS-scaled; its pixels follow dpr, capped by the source).
 */
function figure(pic, boxH, side, back, dpr, used = null) {
  const s = SIDE[side];
  const { kind, sx, sy, sw, sh, w, h } = figureCut(pic, boxH);
  const t = kind === "cut" ? Math.max(3, h * 0.011) : 0;                // outline, CSS px
  const dup = kind === "cut" ? { x: (side === "heroes" ? -1 : 1) * h * 0.016, y: h * 0.012 } : { x: 0, y: 0 };
  const padX = t + Math.abs(dup.x) + 2, padT = t + Math.abs(dup.y) + 2;
  const k = Math.min(dpr, Math.max(0.25, sh / h));                       // canvas px per CSS px, no upscale past the source
  const key = `${kind}|${Math.round(h)}|${side}|${back ? 1 : 0}|${Math.round(k * 100)}`;
  let cache = pic?.bitmap ? baked.get(pic.bitmap) : null;
  const hit = cache ? bakes.get(cache, key) : null;
  const cw = Math.max(2, Math.round((w + padX * 2) * k)), ch = Math.max(2, Math.round((h + padT * 2) * k));
  const box = (canvas) => ({ canvas, w: w + padX * 2, h: h + padT * 2, padL: padX, padT, kind });
  // wave 1 perf P5: the cached canvas is the one shown (no copy per show); a copy only when this mount shows it already
  if (hit && used && !used.has(hit) && !hit.isConnected) { used.add(hit); return box(hit); }
  if (hit && !used) return box(hit);   // prepare only warms the cache: no throwaway copy of a baked figure (wave 2 T3)
  const out = document.createElement("canvas");
  out.width = cw; out.height = ch;
  const ox = out.getContext("2d");
  if (hit) { ox.drawImage(hit, 0, 0); return box(out); }
  const pw = Math.round(w * k), ph = Math.round(h * k);
  const pc = new OffscreenCanvas(cw, ch), px2 = pc.getContext("2d");
  const X = Math.round(padX * k), Y = Math.round(padT * k);
  if (kind === "sil") { const sil = silhouette(pw, ph, side); px2.drawImage(sil, X, Y); drop(sil); }
  else px2.drawImage(pic.bitmap, sx, sy, sw, sh, X, Y, pw, ph);
  const x = ox;
  if (kind === "cut") {
    const dupC = grown(pc, t * k, s.accent), inkC = grown(pc, t * k, INK), dupInk = grown(dupC, t * 0.55 * k, INK);
    x.drawImage(dupInk, dup.x * k, dup.y * k);   // the duplicate keeps its own thin keyline
    x.drawImage(dupC, dup.x * k, dup.y * k);
    x.drawImage(inkC, 0, 0);
    x.drawImage(pc, 0, 0);
    drop(dupC, inkC, dupInk);
  } else if (kind === "frame") {
    x.drawImage(pc, 0, 0);
    // soft sides + top (the bust edge rule for full frames), hard bottom (the panel edge crops it)
    x.globalCompositeOperation = "destination-in";
    const gx = x.createLinearGradient(X, 0, X + pw, 0);
    gx.addColorStop(0, "rgba(0,0,0,0)"); gx.addColorStop(EDGE.frameSide, "#000"); gx.addColorStop(1 - EDGE.frameSide, "#000"); gx.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = gx; x.fillRect(0, 0, cw, ch);
    const gy = x.createLinearGradient(0, Y, 0, Y + ph);
    gy.addColorStop(0, "rgba(0,0,0,0)"); gy.addColorStop(EDGE.frameTop, "#000"); gy.addColorStop(1, "#000");
    x.fillStyle = gy; x.fillRect(0, 0, cw, ch);
    x.globalCompositeOperation = "source-over";
  } else {
    const rim = grown(pc, Math.max(2, h * 0.008) * k, s.accent);
    x.drawImage(rim, 0, 0);
    x.drawImage(pc, 0, 0);
    drop(rim);
  }
  drop(pc);
  if (back) {
    x.globalCompositeOperation = "source-atop";
    x.globalAlpha = 0.42; x.fillStyle = s.dark; x.fillRect(0, 0, cw, ch);
    x.globalAlpha = 1;
    x.globalCompositeOperation = "destination-out";
    const g = x.createLinearGradient(0, Y + ph * 0.7, 0, Y + ph);
    g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "#000");
    x.fillStyle = g; x.fillRect(0, 0, cw, ch);
    x.globalCompositeOperation = "source-over";
  }
  if (pic?.bitmap) {
    if (!cache) { cache = new Map(); baked.set(pic.bitmap, cache); }
    bakes.put(cache, key, out); kept.add(out);                          // kept as it is: no second canvas for the cache
    used?.add(out);
  }
  return box(out);
}

/* ---------------- eye strips: one band canvas per card ---------------- */
const profiles = new WeakMap(); // bitmap -> alpha profile (the intro, the roster panels, the workshop frame's suggestion)
export function profile(pic) {
  let p = profiles.get(pic.bitmap);
  if (p) return p;
  const a = analyse(pic.bitmap);
  p = { w: pic.w, h: pic.h, alpha: a.alpha, top: 0, bottom: pic.h, left: 0, right: pic.w, footW: 1 };
  if (a.alpha) {
    try {
      const n = 96, c = new OffscreenCanvas(n, n), x = c.getContext("2d", { willReadFrequently: true });
      x.drawImage(pic.bitmap, 0, 0, n, n);
      const d = x.getImageData(0, 0, n, n).data;
      let t = n, b = -1, l = n, r = -1;
      for (let y = 0; y < n; y++) for (let i = 0; i < n; i++) if (d[(y * n + i) * 4 + 3] > 160) { t = Math.min(t, y); b = Math.max(b, y); l = Math.min(l, i); r = Math.max(r, i); }
      if (b >= 0) {
        let foot = 0; for (let i = l; i <= r; i++) if (d[(b * n + i) * 4 + 3] > 160) foot++;
        let hx = 0, hn = 0; const rows = Math.max(2, Math.round((b - t) * 0.1));
        for (let y = t; y <= t + rows; y++) for (let i = l; i <= r; i++) if (d[(y * n + i) * 4 + 3] > 160) { hx += i + 0.5; hn++; }
        if (hn) p.headX = (hx / hn / n) * pic.w;
        Object.assign(p, { top: (t / n) * pic.h, bottom: ((b + 1) / n) * pic.h, left: (l / n) * pic.w, right: ((r + 1) / n) * pic.w, footW: foot / Math.max(1, r - l + 1) });
      }
    } catch { /* full box */ }
  }
  profiles.set(pic.bitmap, p);
  return p;
}

/** The band's picture, one consistent set (user 2026-11-25): the generated strip, else the GM's manual eye frame cut
 *  from the card's picture, else the default mystery eyes (vs-layout bandSource; no guess from the outline any more).
 *  Each is drawn the same way: its width fills the band, it is cut round its middle to the band's ratio (bandCut), so
 *  the eye line is the band's middle and the eyes keep one scale. Drawn once onto a canvas of the band's size x dpr.
 *  Eyes only: what is drawn is never taller than its width / STRIP_EYES.ratio (stripBands keeps every band so).
 *  seed = the band's place in the show (the default's variation), accent = the band's colour (the default's rim). */
export function bandCanvas(strip, pic, eyes, w, h, side, dpr, seed = "", accent = "") {
  const s = SIDE[side];
  const c = document.createElement("canvas");
  const k = Math.min(dpr, 2);
  c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k));
  const x = c.getContext("2d");
  x.fillStyle = s.dark; x.fillRect(0, 0, c.width, c.height);
  const ratio = Math.max(STRIP_EYES.ratio, w / h);
  const dh = Math.min(c.height, c.width / ratio), dy = (c.height - dh) / 2;
  const src = bandSource({ strip: strip?.bitmap ? strip : null, pic: pic?.bitmap ? pic : null, eyes });
  x.imageSmoothingEnabled = true; x.imageSmoothingQuality = "high";   // a frame on a whole figure is enlarged a lot
  if (src.from === "strip") {
    const b = bandCut({ x: 0, y: 0, w: strip.w, h: strip.h }, ratio, strip.w, strip.h);
    x.drawImage(strip.bitmap, b.sx, b.sy, b.sw, b.sh, 0, dy, c.width, dh);
    return { canvas: c, from: "strip", cut: b };
  }
  if (src.from === "frame") {
    const [fx, fy, fw, fh] = eyes;
    const b = bandCut({ x: fx * pic.w, y: fy * pic.h, w: fw * pic.w, h: fh * pic.h }, ratio, pic.w, pic.h);
    x.drawImage(pic.bitmap, b.sx, b.sy, b.sw, b.sh, 0, dy, c.width, dh);
    return { canvas: c, from: "frame", cut: b };
  }
  paintMystery(x, c.width, c.height, seed, accent || s.accent);
  return { canvas: c, from: "default", cut: null };
}

/** "#rrggbb" + alpha -> rgba(). */
const rgba = (hex, a) => { const n = parseInt(String(hex).slice(1), 16) || 0; return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

/**
 * The default band (user 2026-11-25 "generyczne zacienione oczy bez źrenic i tęczówek, białe. czarna twarz"): a comic
 * "mystery eyes" panel. A head in black shadow against the side's dark, lit from behind by a rim in the band's colour,
 * halftone shading on the face, two plain white eyes (no iris, no pupil) with a soft glow, cut by a scowling brow.
 * Laid out on a virtual 4 : 1 strip as wide as the band and centred like a strip, so the eyes sit on EYE_GUIDE's line
 * and scale and match the generated strips next to it; mysteryEyes(seed) varies the shape a little.
 */
function paintMystery(x, W, H, seed, accent) {
  const m = mysteryEyes(seed);
  const SW = W, SH = W / STRIP_EYES.ratio, oy = H / 2 - SH / 2;   // the virtual strip (cut by a wider band)
  const ey = oy + SH * (EYE_GUIDE.y + m.dy);
  // behind the head: a glow of the band's colour on the rim side, ink speed lines on the dark
  const gx = SW * (0.5 + m.rim * 0.4);
  const g = x.createRadialGradient(gx, ey, 0, gx, ey, SW * 0.24);
  g.addColorStop(0, rgba(accent, 0.3)); g.addColorStop(0.55, rgba(accent, 0.08)); g.addColorStop(1, rgba(accent, 0));
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.save();
  x.strokeStyle = "rgba(0,0,0,0.5)"; x.lineCap = "round";
  const r = rng(`streak:${seed}`);
  for (let i = 0; i < 14; i++) {
    const y0 = oy + SH * (r() * 1.2 - 0.1), len = SW * (0.08 + 0.14 * r());
    const sd = i % 2 ? 1 : -1, x0 = SW * (0.5 + sd * (0.4 + 0.12 * r()));
    x.lineWidth = Math.max(1, SH * (0.006 + 0.012 * r()));
    x.beginPath(); x.moveTo(x0, y0); x.lineTo(x0 + sd * len, y0 - len * 0.08); x.stroke();
  }
  x.restore();
  // the head: one black shape, wider than the eyes, its cheeks narrowing a little under the eye line
  const hw = SW * 0.37, top = oy - SH * 0.6, bot = oy + SH * 1.6, mid = SW * 0.5;
  const head = () => {                                       // the path (no Path2D: one path, traced again where used)
    x.beginPath();
    x.moveTo(mid - hw * 0.94, top);
    x.bezierCurveTo(mid - hw * 1.04, ey - SH * 0.2, mid - hw * 1.0, ey + SH * 0.35, mid - hw * 0.84, bot);
    x.lineTo(mid + hw * 0.84, bot);
    x.bezierCurveTo(mid + hw * 1.0, ey + SH * 0.35, mid + hw * 1.04, ey - SH * 0.2, mid + hw * 0.94, top);
    x.closePath();
  };
  // rim light: the head's outline in the band's colour, blurred, on one side (the other side only a thin edge)
  x.save();
  x.lineJoin = "round";
  x.shadowColor = accent; x.shadowBlur = SH * 0.22;
  x.strokeStyle = rgba(accent, 0.95); x.lineWidth = SH * 0.05;
  x.beginPath(); x.rect(m.rim < 0 ? 0 : mid, 0, mid, H); x.clip();
  head(); x.stroke();
  x.restore();
  x.save();
  x.strokeStyle = rgba(accent, 0.35); x.lineWidth = SH * 0.014;
  x.beginPath(); x.rect(m.rim < 0 ? mid : 0, 0, mid, H); x.clip();
  head(); x.stroke();
  x.restore();
  x.fillStyle = "#050507"; head(); x.fill();
  // halftone shading on the face: dots of the band's colour, bigger toward the rim, none in the middle
  x.save();
  head(); x.clip();
  x.fillStyle = rgba(accent, 0.2);
  const step = Math.max(4, SH * 0.07);
  for (let yy = 0, row = 0; yy < H + step; yy += step * 0.866, row++) {
    for (let xx = (row % 2) * step / 2; xx < SW + step; xx += step) {
      const u = ((xx - mid) / hw) * m.rim;                  // -1..1 across the face, 1 = the rim side
      const d = Math.max(0, u - 0.35) / 0.65;
      if (d <= 0.02) continue;
      x.beginPath(); x.arc(xx, yy, step * 0.42 * Math.min(1, d), 0, Math.PI * 2); x.fill();
    }
  }
  // the brow's shadow: a darker plane over the dots above the eyes, so the eyes sit in a deep socket
  x.fillStyle = "rgba(0,0,0,0.85)";
  x.fillRect(0, 0, SW, Math.max(0, ey - SH * 0.18));
  // form in the dark: the rim light catching the brow ridge and the cheekbone on its side, a faint nose bridge
  x.lineCap = "round";
  x.shadowColor = accent; x.shadowBlur = SH * 0.08;
  x.strokeStyle = rgba(accent, 0.55); x.lineWidth = Math.max(1, SH * 0.018);
  const ox = SW * (0.5 + (m.rim * m.sep) / 2), ow = SW * m.w;
  x.beginPath();
  x.moveTo(ox - m.rim * ow * 0.55, ey - SH * 0.3);
  x.quadraticCurveTo(ox + m.rim * ow * 0.2, ey - SH * 0.42, ox + m.rim * ow * 0.95, ey - SH * 0.2);
  x.stroke();
  x.strokeStyle = rgba(accent, 0.3);
  x.beginPath();
  x.moveTo(ox - m.rim * ow * 0.2, ey + SH * 0.36);
  x.quadraticCurveTo(ox + m.rim * ow * 0.5, ey + SH * 0.3, ox + m.rim * ow * 1.05, ey + SH * 0.05);
  x.stroke();
  x.shadowBlur = 0;
  x.strokeStyle = "rgba(255,255,255,0.06)"; x.lineWidth = Math.max(1, SH * 0.012);
  x.beginPath(); x.moveTo(mid + m.rim * SW * 0.006, ey - SH * 0.08); x.lineTo(mid + m.rim * SW * 0.018, oy + SH * 1.05); x.stroke();
  x.restore();
  // the eyes: plain white, no iris or pupil, glowing a little; each eye's inner corner is the lower one
  for (const sg of [-1, 1]) {
    const ex = SW * (0.5 + (sg * m.sep) / 2), ew = SW * m.w, eh = SH * m.h * (sg > 0 ? m.squint : 1);
    x.save();
    x.translate(ex, ey);
    x.rotate(-sg * m.tilt);
    if (sg > 0) x.scale(-1, 1);                              // the right eye is the left one mirrored
    eyePath(x, m.shape, ew, eh);
    x.shadowColor = "rgba(255,255,255,0.75)"; x.shadowBlur = eh * 1.1;
    const wg = x.createLinearGradient(0, -eh / 2, 0, eh / 2);
    wg.addColorStop(0, "#dfe4ee"); wg.addColorStop(0.35, "#ffffff"); wg.addColorStop(1, "#ffffff");
    x.fillStyle = wg; x.fill();
    x.shadowBlur = 0;
    // the scowl: a black brow wedge over the eye's top, deeper at the inner corner
    x.fillStyle = "#050507";
    x.beginPath();
    x.moveTo(-ew * 0.75, -eh * 2);
    x.lineTo(-ew * 0.75, -eh * (0.62 - 0.12 * m.brow));
    x.lineTo(ew * 0.75, -eh * (0.62 - 0.55 * m.brow));
    x.lineTo(ew * 0.75, -eh * 2);
    x.closePath(); x.fill();
    x.restore();
  }
}

/** An eye's outline round (0, 0), w x h, its inner corner on the right (+x). */
function eyePath(p, shape, w, h) {
  const a = w / 2, b = h / 2;
  p.beginPath();
  if (shape === "lens") {                                    // a rounded lens with a flatter top
    p.moveTo(-a, -b * 0.1);
    p.bezierCurveTo(-a, -b * 1.1, a * 0.9, -b * 1.2, a, -b * 0.2);
    p.bezierCurveTo(a, b * 1.1, -a * 0.9, b * 1.2, -a, -b * 0.1);
  } else if (shape === "hawk") {                             // a straight top, a curved lower lid, a sharp inner point
    p.moveTo(-a, -b * 0.55);
    p.lineTo(a, -b * 0.05);
    p.quadraticCurveTo(a * 0.1, b * 1.5, -a * 0.85, b * 0.35);
    p.closePath();
  } else {                                                   // almond (a slit is a thin almond)
    p.moveTo(-a, b * 0.05);
    p.quadraticCurveTo(-a * 0.1, -b * 1.9, a, -b * 0.1);
    p.quadraticCurveTo(a * 0.05, b * 1.7, -a, b * 0.05);
  }
}

/* ---------------- shared pieces ---------------- */
// a vector icon (Foundry's mystery-man and friends) is a placeholder, not a picture: it gets the silhouette
const picOf = (ctx, url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : ctx.picture(url));
/** Figures with names, or eye strips: the show's own choice, frozen into its payload when it was written (wave 2 live QA
 *  F3), never the live "vsNames" setting (a GM who switches it during the lead, a late joiner after a change). */
const showNames = (payload) => payload?.names !== false;
function probeOn() { try { return globalThis.localStorage?.getItem("mth.spectacleProbe") === "1"; } catch { return false; } }

function dimIn(dim, tl, offsetMs, reduced) {
  if (reduced) return;
  anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 220, offsetMs, "linear");
  animAfter(dim, [{ opacity: 1 }, { opacity: 0 }], tl.exitMs + 120, Math.max(1, tl.endMs - tl.exitMs - 120), offsetMs, "linear");
}

/** Horizontal travel over the whole show: in from its side, wait a little apart, slam at the clash, stand, fly out.
 *  sg = -1 for the left / heroes, +1 for the right / foes. */
function travel(node, sg, W, tl, offsetMs, { land = tl.enterMs, out = tl.exitMs, gap = Math.max(10, W * 0.016), dist = W, surges = [] } = {}) {
  const E = Math.max(1, tl.endMs), C = tl.clashMs, X = tl.exitMs;
  const o = (v) => Math.min(1, Math.max(0, v / E));
  const L1 = Math.max(1, Math.min(land, C - 100)), O1 = Math.max(X, Math.min(out, E - 200));
  const tx = (v) => `translateX(${px(v)})`;
  const keys = [
    { offset: 0, transform: tx(sg * dist), easing: EASE_OUT },
    { offset: o(L1), transform: tx(sg * gap), easing: "linear" },
    { offset: o(Math.max(L1, C - 90)), transform: tx(sg * gap * 0.7), easing: EASE_IN },
    { offset: o(C), transform: tx(-sg * W * 0.006), easing: EASE_OUT },
    { offset: o(Math.min(X, C + 160)), transform: tx(0), easing: "linear" }
  ];
  // surges: a lunge toward the other side (amp px), then back, inside the hold
  for (const q of surges) {
    if (!q.amp || q.at < C + 160 || q.at + SURGE.ms > O1) continue;
    keys.push({ offset: o(q.at), transform: tx(0), easing: "cubic-bezier(.2,.7,.3,1)" },
      { offset: o(q.at + SURGE.peak), transform: tx(-sg * q.amp), easing: "cubic-bezier(.3,0,.2,1)" },
      { offset: o(q.at + SURGE.ms), transform: tx(0), easing: "linear" });
  }
  // the exit winds up: a short nudge in toward the gutter, then the panel flies out to its own side
  const wind = O1 + Math.min(160, (E - O1) * 0.28);
  keys.push({ offset: o(O1), transform: tx(0), easing: "cubic-bezier(.3,0,.5,1)" },
    { offset: o(wind), transform: tx(-sg * W * 0.007), easing: EASE_IN },
    { offset: 1, transform: tx(sg * dist * 1.05) });
  for (let i = 1; i < keys.length; i++) keys[i].offset = Math.max(keys[i].offset, keys[i - 1].offset);
  node.animate(keys, { duration: E, delay: -offsetMs, fill: "both" });
}

/** Keyframes over the whole show [{ t: ms, ...props, easing? }] -> one animation of length endMs from the show's 0. */
function track(node, endMs, offsetMs, keys) {
  const E = Math.max(1, endMs);
  const frames = keys.map(({ t, ...k }) => ({ offset: Math.min(1, Math.max(0, t / E)), ...k }));
  for (let i = 1; i < frames.length; i++) frames[i].offset = Math.max(frames[i].offset, frames[i - 1].offset);
  return node.animate(frames, { duration: E, delay: -offsetMs, fill: "both" });
}
const smooth = (u) => { const v = Math.min(1, Math.max(0, u)); return v * v * (3 - 2 * v); };
/** A layer that drifts through the hold (the clash to the exit: x px, s scale at its end, smoothstep) and punches at
 *  its surges (each { at, x, s } added at the surge's peak and gone by its end), as one track (no two animations on one
 *  property of one node: the later would hide the earlier). */
function holdTrack(node, tl, offsetMs, end, punches = []) {
  const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
  const at = (t) => { const u = smooth((t - C) / Math.max(1, X - C)); return { x: end.x * u, s: 1 + (end.s - 1) * u }; };
  const tf = (v) => `translateX(${px(v.x)}) scale(${v.s.toFixed(4)})`;
  const keys = [{ t: 0, transform: tf(at(0)) }, { t: C, transform: tf(at(C)), easing: "linear" }];
  for (const q of punches) {
    if (q.at < C || q.at + SURGE.ms > X) continue;
    const a = at(q.at), p = at(q.at + SURGE.peak), b = at(q.at + SURGE.ms);
    keys.push({ t: q.at, transform: tf(a), easing: "cubic-bezier(.2,.7,.3,1)" },
      { t: q.at + SURGE.peak, transform: tf({ x: p.x + q.x, s: p.s * q.s }), easing: "cubic-bezier(.3,0,.2,1)" },
      { t: q.at + SURGE.ms, transform: tf(b), easing: "linear" });
  }
  keys.push({ t: X, transform: tf(at(X)) }, { t: E, transform: tf(at(X)) });
  return track(node, E, offsetMs, keys);
}
/** The surges this side takes part in (vsSurges: its own and the "both" ones). */
const surgesOf = (surges, side) => surges.filter((q) => q.side === side || q.side === "both");
/** The camera: a slow push toward "VS" from the clash to the exit (a little more in a longer hold), held through the exit. */
function camPush(cam, W, H, place, tl, offsetMs) {
  cam.style.transformOrigin = `${px(place.midX)} ${px(place.midY)}`;
  const k = lengthShare("vs", tl.endMs), s = 1.03 + 0.035 * k;
  const dx = (W / 2 - place.midX) * 0.05;
  anim(cam, [{ transform: "none" }, { transform: `translate(${px(dx)}, ${px(-H * (0.006 + 0.006 * k))}) scale(${s.toFixed(4)})` }], tl.clashMs, Math.max(1, tl.exitMs - tl.clashMs), offsetMs, "cubic-bezier(.3,.05,.6,1)");
}
/** The panel's rays: a slow zoom from their focus over the whole show (the canvas only grows, its edges stay out). */
function raysZoom(panel, fx, fy, tl, offsetMs) {
  const bg = panel.querySelector?.(".mth-vs-bg");
  if (!bg) return;
  bg.style.transformOrigin = `${px(fx)} ${px(fy)}`;
  anim(bg, [{ transform: "scale(1)" }, { transform: `scale(${(1.04 + 0.03 * lengthShare("vs", tl.endMs)).toFixed(3)})` }], 0, tl.endMs, offsetMs, "cubic-bezier(.25,.1,.25,1)");
}
/** Each surge also kicks "VS" (the letters layer, about the word) and gives the stage a small shake. One-off animations
 *  with no fill: outside their time the clash shake and the word stand as they were. */
function surgeKicks(stage, letters, place, W, H, surges, offsetMs) {
  letters.style.transformOrigin = `${px(place.midX)} ${px(place.midY)}`;
  const a = Math.max(2, Math.min(W, H) * 0.0045);
  for (const q of surges) {
    const k = q.side === "both" ? 1.09 : 1.06;
    letters.animate([{ transform: "none" }, { transform: `scale(${k})`, offset: 0.3 }, { transform: "none" }], { duration: 360, delay: q.at + 40 - offsetMs, easing: "cubic-bezier(.2,.7,.3,1)" });
    const dir = q.side === "foes" ? -1 : 1;
    stage.animate([{ transform: "none" }, { transform: `translate(${px(dir * a)}, ${px(-a * 0.5)})` }, { transform: `translate(${px(-dir * a * 0.6)}, ${px(a * 0.35)})` }, { transform: "none" }],
      { duration: 220, delay: q.at + SURGE.peak - 30 - offsetMs, easing: "linear" });
  }
}

function shake(stage, W, H, tl, offsetMs) {
  const a = Math.max(4, Math.min(W, H) * 0.011);
  anim(stage, [
    { transform: "none" }, { transform: `translate(${px(a)}, ${px(-a * 0.6)})` }, { transform: `translate(${px(-a * 0.8)}, ${px(a * 0.5)})` },
    { transform: `translate(${px(a * 0.45)}, ${px(a * 0.3)})` }, { transform: `translate(${px(-a * 0.2)}, ${px(-a * 0.15)})` }, { transform: "none" }
  ], tl.clashMs, 300, offsetMs, "linear");
}

/** The torn gutter (paper strip with ink edges) along `pts`, cracking open from (ox, oy) at the clash. */
function gutter(stage, pts, W, H, tl, offsetMs, reduced, ox, oy) {
  const svgNS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNS, "svg");
  svg.setAttribute("class", "mth-vs-tear");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("width", String(W)); svg.setAttribute("height", String(H));
  const d = `M ${pts.map((p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" L ")}`;
  const g = Math.max(8, Math.min(W, H) * 0.014);
  for (const [w, c] of [[g + Math.max(5, g * 0.55), INK], [g, "#fffdf3"]]) {
    const p = document.createElementNS(svgNS, "path");
    p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", c); p.setAttribute("stroke-width", String(w));
    p.setAttribute("stroke-linejoin", "miter"); p.setAttribute("stroke-miterlimit", "6");
    svg.append(p);
  }
  stage.append(svg);
  svg.style.transformOrigin = `${px(ox)} ${px(oy)}`;
  if (!reduced) {
    anim(svg, [{ transform: "scaleY(0.04)", opacity: 0 }, { transform: "scaleY(1)", opacity: 1 }], tl.clashMs - 20, 110, offsetMs);
    animAfter(svg, [{ opacity: 1 }, { opacity: 0 }], tl.exitMs, 140, offsetMs, "linear");
  }
  return g;
}

function slap(node, from, offsetMs) {
  anim(node, [
    { transform: "rotate(var(--vs-tilt)) scale(1.7)", opacity: 0 },
    { transform: "rotate(var(--vs-tilt)) scale(0.94)", opacity: 1, offset: 0.55 },
    { transform: "rotate(var(--vs-tilt)) scale(1)", opacity: 1 }
  ], from, 260, offsetMs);
}

/** Where "VS" goes and how big (DOM-free: prepare and mount ask the same). names = figures with names, else eye strips.
 *  picture(url) = a warm picture or null (the leads' chins, crowd tier only; without it the slot's share stands in). */
export function vsPlace(payload, W, H, names, picture = null) {
  if (names) {
    // a crowd side has its roster up top and its heads lower: "VS" moves down with them, clear of the roster
    // and, room allowing, below the front leads' chins (crowdVsY; measured on their pictures when warm)
    const crowd = isCrowd(payload.sides.heroes.length) || isCrowd(payload.sides.foes.length);
    const size = crowd ? Math.max(90, Math.min(W * 0.17, H * 0.21)) : Math.max(90, Math.min(W * 0.2, H * 0.24));
    const chinOf = (side, q, card) => {
      const pic = picture && card?.img && !/\.svg([?#]|$)/i.test(card.img) ? picture(card.img) : null;
      if (!pic?.bitmap || !analyse(pic.bitmap).alpha) return null;
      const p = profile(pic), c = picChin(p);
      return c == null ? null : q.bottom - q.h + (c / Math.max(1, p.h - p.top)) * q.h;
    };
    if (!crowd) return { midX: tearX(W, H, H * 0.5), midY: H * 0.5, size };
    const c = crowdVsPlace(payload.sides, payload.more, W, H, size, chinOf);
    return { midX: tearX(W, H, c.y), midY: c.y, size: c.size };
  }
  const mode = stripMode(payload.sides.heroes.length, payload.sides.foes.length);
  let midX = W / 2, midY = H / 2;
  if (mode === "rows") {
    const nH = stripCast(payload.sides.heroes, payload.more?.heroes, mode).shown.length, nF = stripCast(payload.sides.foes, payload.more?.foes, mode).shown.length;
    const bands = stripBands(nH, nF, mode, W, H);
    const lastH = bands.filter((v) => v.side === "heroes").at(-1), firstF = bands.find((v) => v.side === "foes");
    if (lastH && firstF) midY = (lastH.y + lastH.h + firstF.y) / 2;
  } else { midY = H * 0.5; midX = tearX(W, H, midY); }
  const size = mode === "rows" ? Math.max(80, Math.min(W * 0.15, H * 0.2)) : Math.max(90, Math.min(W * 0.18, H * 0.22));
  return { midX, midY, size };
}
/** The LETR options of the "VS" word (without its parent element). */
function vsWordOpts(place, seed, tl, reduced) {
  return { space: "screen", at: { x: place.midX, y: place.midY }, size: place.size, fit: "exact", mood: "impact", seed: `vs:${seed}`,
    flash: false, keepInView: false, alt: "VS", hold: reduced ? Math.max(400, tl.endMs - 350) : Math.max(400, tl.exitMs - tl.clashMs - 200), ...(reduced ? { reduced: true } : {}) };
}
/** The impact frame's subject box round "VS" (window px) and its spec (without parent / blowAt). */
const vsAnchor = (place) => ({ x: place.midX - place.size * 0.75, y: place.midY - place.size * 0.55, w: place.size * 1.5, h: place.size * 1.1 });
const oldImpact = (seed) => ({ kind: "hit", magnitude: 1.2, seed: `vs:${seed}`, tone: "hero",
  frames: [{ type: "lines", ticks: 2 }, { type: "pop", ticks: 2 }, { type: "ring", ticks: 3 }, { type: "dots", ticks: 2 }, { type: "fade", ticks: 3 }],
  hitstop: false, punch: false, figures: false });

/** The clash's call: the drawn cut where LETR can (anime-hit.mjs), the figures of both sides in it; else the frames above. */
const vsImpact = (seed, I, payload, W, H, picture) => (drawnOn(I) ? { ...drawnClash(`vs:${seed}`), also: vsFigures(payload, W, H, picture) } : oldImpact(seed));
/** The pictures the drawn clash shows: the front rows', or the eye strips' (their own strip, else the eye frame's picture). */
const clashPictures = (payload, names) => ["heroes", "foes"].flatMap((side) => (names ? sideCast(payload.sides[side], payload.more?.[side]).front.map((c) => c?.img)
  : payload.sides[side].slice(0, STRIP_MAX.cols).flatMap((c) => [c?.strip, c?.eyes ? c?.img : null]))).filter(Boolean);
export const CLASH_FIGS = 8;   // LETR draws at most as many
/** The figures of the clash as LETR stand-ins (window px), the leads first, then side by side: the front rows as they stand
 *  (names on), else the eye strips. picture(url) = a warm picture or null; one still loading is left out (a missing one is
 *  the silhouette the show has too). */
export function clashFigures(payload, W, H, picture) {
  const out = { heroes: [], foes: [] };
  const names = showNames(payload);
  const mode = names ? null : stripMode(payload.sides.heroes.length, payload.sides.foes.length);
  const cast = names ? null : { heroes: stripCast(payload.sides.heroes, payload.more?.heroes, mode), foes: stripCast(payload.sides.foes, payload.more?.foes, mode) };
  for (const side of ["heroes", "foes"]) {
    if (names) {
      const c = sideCast(payload.sides[side], payload.more?.[side]);
      for (const q of sideSlots(c.front.length, c.back.length, side, W, H, { plus: c.plus })) {
        const card = q.row === "front" && !q.cell ? c.front[q.i] : null;
        if (!card) continue;
        const pic = wantsPicture(card.img) ? picture(card.img) : null;
        if (!pic?.bitmap && wantsPicture(card.img)) continue;
        nameBitmap(pic, card.img);
        const g = figureCut(pic, q.h);
        out[side][q.i] = { pic, g: { ...g, x: q.cx - g.w / 2, y: q.bottom - q.h, ...(pic ? {} : { paint: (w, h) => silhouette(w, h, side), paintKey: `vs:${side}:${q.i}` }) } };
      }
    } else {
      for (const b of stripBands(cast.heroes.shown.length, cast.foes.shown.length, mode, W, H)) {
        if (b.side !== side) continue;
        const card = cast[side].shown[b.i], accent = safeAccent(card.color) || SIDE[side].accent;
        const strip = wantsPicture(card.strip) ? picture(card.strip) : null, own = card.eyes && wantsPicture(card.img) ? picture(card.img) : null;
        out[side][b.i] = { pic: null, g: { kind: "band", x: b.x, y: b.y, w: b.w, h: b.h, paintKey: `band:${side}:${b.i}:${card.strip ?? ""}:${card.img ?? ""}:${JSON.stringify(card.eyes ?? null)}:${accent}:${strip ? 1 : 0}${own ? 1 : 0}`,
          paint: (w) => bandCanvas(strip, own, card.eyes, b.w, b.h, side, w / b.w, `${side}:${b.i}`, accent).canvas } };
      }
    }
  }
  const all = [], n = Math.max(out.heroes.length, out.foes.length);
  for (let i = 0; i < n; i++) for (const side of ["heroes", "foes"]) if (out[side][i]) all.push(out[side][i]);
  const seen = new Set();                                                   // the same picture twice in one clash: two stand-ins
  for (const [i, f] of all.entries()) { const k = f.pic?.bitmap; if (k && seen.has(k)) f.g.slot = i; seen.add(k); }
  return all.slice(0, CLASH_FIGS);
}
const vsFigures = (payload, W, H, picture) => clashFigures(payload, W, H, picture).map(({ pic, g }) => standIn("vs", pic, g, { big: true })).filter(Boolean);
/** The same stand-ins made one per idle slot before the clash is called (all of them in the call's own task, with their pictures'
 *  first draw, were a 30-47 ms frame a second before a VS). They are kept, the call finds them; `stop()` = it was made. */
export async function aheadFigures(payload, W, H, picture, stop) {
  const made = new Set();
  for (;;) {
    await idle();
    if (stop()) return;
    const f = clashFigures(payload, W, H, picture).find((q) => !made.has(standKey(q.pic, q.g, true)));
    if (!f) return;
    made.add(standKey(f.pic, f.g, true));
    standIn("vs", f.pic, f.g, { big: true });
  }
}

/* LETR work done in the lead (wave 1 perf P4): the mount paid L.measure (1.7 ms) and L.impact.play (7.9 ms, 5 of them
   the raster read-back of its first drawing) in its one task, then the impact's drawings were painted and rastered in the
   show's first frames (3-4 frames of 9-13 ms at every start). prepare() now measures the word (the contact instant is kept
   by its options; the engine's settle memo then serves the play) and CALLS the impact there, with the same spec, its blow
   at the clash and a box subject equal to the mount's anchor, into an fx layer the mount adopts: the engine paints its
   drawings ahead between frames, long before the show starts. Anything that differs at the mount (window size, place,
   start instant) stops that handle and plays a fresh one exactly as before. */
const contacts = new Map(); // JSON of the word's options -> contactMs (a few entries)
function contactOf(L, opts) {
  const key = JSON.stringify(opts);
  if (contacts.has(key)) return contacts.get(key);
  let c = 0;
  try { c = Number(L.measure?.("VS", opts)?.plan?.contactMs) || 0; } catch { c = 0; }
  contacts.set(key, c);
  while (contacts.size > 8) contacts.delete(contacts.keys().next().value);
  return c;
}
const ahead = impactAhead();
const aheadKey = (W, H, place) => `${W}x${H}|${Math.round(place.midX)},${Math.round(place.midY)}|${Math.round(place.size)}`;

/** "VS": LETR lettering + a non-scene impact frame at the clash, or CSS lettering without LETR. Returns handles. */
function clashVs(ctx, cam, fx, letters, place, seed) {
  const { timeline: tl, reduced, offsetMs, startPage } = ctx;
  const L = ctx.letters, C = tl.clashMs, X = tl.exitMs;
  const { midX, midY, size: vsSize } = place;
  const handles = [];
  const box = vsAnchor(place);
  const anchor = el("div", "mth-vs-anchor");
  Object.assign(anchor.style, { left: px(box.x), top: px(box.y), width: px(box.w), height: px(box.h) });
  fx.append(anchor);
  let word = null;
  if (L?.play) {
    try {
      const opts = vsWordOpts(place, seed, tl, reduced);
      const contact = contactOf(L, opts);
      word = L.play("VS", { ...opts, parent: letters, startAt: reduced ? startPage : startPage + C - contact });
      if (word) handles.push(word);
    } catch (e) { console.warn(`${MODULE_ID} | VS lettering`, e); word = null; }
  }
  if (!word) {
    const css = el("div", "mth-vs-word", "VS");
    css.style.fontSize = px(vsSize * 1.35);
    Object.assign(css.style, { left: px(midX), top: px(midY) });
    letters.append(css);
    if (!reduced) {
      anim(css, [{ transform: "translate(-50%,-50%) scale(2.6) rotate(-8deg)", opacity: 0 }, { transform: "translate(-50%,-50%) scale(0.9) rotate(-3deg)", opacity: 1, offset: 0.5 }, { transform: "translate(-50%,-50%) scale(1) rotate(-4deg)", opacity: 1 }], C - 120, 300, offsetMs);
      animAfter(css, [{ opacity: 1 }, { opacity: 0 }], X, 160, offsetMs, "linear");
    }
  }
  const I = L?.impact;
  const W = ctx.root.clientWidth || innerWidth, H = ctx.root.clientHeight || innerHeight;
  const pre = ahead.take(ctx.root?.dataset?.show, aheadKey(W, H, place), startPage + C);
  let hit = null;
  if (pre && !reduced && offsetMs < C + 200) {
    handles.push(hit = pre.handle);
    adoptLayer(pre.layer, fx);                                  // the impact's own layer moves into this show's fx
  } else {
    if (pre) { try { pre.handle.stop?.(); } catch { /* gone */ } }
    if (I?.play && !reduced && offsetMs < C + 200) {
      try {
        const h = I.play({ ...vsImpact(seed, I, ctx.payload, W, H, (u) => picOf(ctx, u)), subject: anchor, parent: fx, blowAt: startPage + C });
        if (h) handles.push(hit = h);
      } catch (e) { console.warn(`${MODULE_ID} | VS impact`, e); }
    }
  }
  // the drawn cut's wave: both sides give round the clash once the last drawing has gone ("VS" itself stands)
  if (hit && cam) handles.push(bendShow(ctx.root, [cam], { at: { x: midX, y: midY }, W, H, from: startPage + C + cutMs(CLASH_CUT), hit }));
  return handles;
}

function moreBadge(side, n, W, H, sizes) {
  const more = el("div", "mth-vs-more", `+${n}`);
  more.style.fontSize = px(sizes.more);
  more.style.setProperty("--vs-tilt", `${-SIDE[side].tilt * 2}deg`);
  more.style[side === "heroes" ? "left" : "right"] = px(W * 0.035);
  more.style.top = px(H * 0.055);
  return more;
}

/* ---------------- the look ---------------- */
function frame(ctx) {
  const { root } = ctx;
  root.classList.add("mth-vs");
  if (probeOn()) root.append(el("div", "mth-vs-probe"));
  const dim = el("div", "mth-vs-dim"), cam = el("div", "mth-vs-cam"), stage = el("div", "mth-vs-stage"), fx = el("div", "mth-vs-fx"), letters = el("div", "mth-vs-letters");
  cam.append(stage);
  root.append(dim, cam, fx, letters);
  return { dim, cam, stage, fx, letters };
}
function panelPoly(tear, side, W, H) {
  const pts = tear.map((p) => `${px(p.x)} ${px(p.y)}`).join(", ");
  return side === "heroes" ? `polygon(0px 0px, ${pts}, 0px ${px(H)})` : `polygon(${px(W)} 0px, ${pts}, ${px(W)} ${px(H)})`;
}
/** The rays' focus x of a side's panel with figures: the lead's slot (prepare and mount ask the same). */
function leadFocus(side, cast, W, H) {
  const q = sideSlots(cast.front.length, cast.back.length, side, W, H, { plus: cast.plus }).find((v) => v.row === "front" && v.i === 0);
  return q ? q.cx : side === "heroes" ? W * 0.25 : W * 0.75;
}
function sidePanel(side, lead, tear, W, H, focusX, dpr) {
  const s = SIDE[side];
  const panel = el("div", `mth-vs-panel mth-vs-${side}`);
  panel.style.clipPath = panelPoly(tear, side, W, H);
  panel.style.setProperty("--vs-accent", safeAccent(lead?.color) || s.accent);
  panel.style.setProperty("--vs-base", s.base);
  panel.style.setProperty("--vs-ray", s.ray);
  panel.style.setProperty("--vs-dot", s.dot);
  panel.style.setProperty("--vs-dark", s.dark);
  const bg = el("div", "mth-vs-bg");
  const spec = panelSpec(side, W, H, focusX, dpr);
  try {
    const c = takePanel(spec);
    Object.assign(c.style, { left: px(spec.x0), width: px(spec.x1 - spec.x0) });
    bg.append(c);
  } catch (e) { console.warn(`${MODULE_ID} | VS panel`, e); }  // the panel's flat base colour stays
  panel.append(bg);
  return panel;
}

/* ---------------- the panel picture: sunburst rays from the lead, halftone dots, vignette ---------------- */
// Baked into a canvas during the lead, not CSS gradients (wave 1 perf P2): the window-size repeating-conic-gradient with
// a tiled radial-gradient halftone and a vignette cost a 66 ms raster task in the GPU process on the first VS of a fresh
// browser (the intro already bakes its panel for the same reason, look-intro.mjs panelBake). The canvas paints the same
// picture as the old CSS: the rays of the CSS repeating conic (0 = up, clockwise: one ray of `ray` deg every `period` deg
// from `from`), one dot per pitch x pitch tile (radius = the CSS stop share of the tile's half diagonal), the vignette
// (transparent to 18 %, `vig` black from 78 % of the distance to the farthest corner). Software canvas (read back once
// per layer while baking, so the raster happens in the bake's idle slots, never in a frame of the show).
export const PANEL = Object.freeze({
  heroes: Object.freeze({ from: 3, ray: 5, period: 12, dot: 0.315, vig: 0.42 }),   // CSS: dots 0 30 % -> 33 %
  foes: Object.freeze({ from: -4, ray: 4, period: 13, dot: 0.275, vig: 0.5 })      // CSS: dots 0 26 % -> 29 %
});
/** What a side's panel picture is (pure). The canvas covers only the part of the window the side's torn clip can show
 *  (every seed: TEAR's slash +- its teeth), x0..x1 in window px; k = canvas px per CSS px. */
export function panelSpec(side, W, H, focusX, dpr = 1) {
  const s = SIDE[side], P = PANEL[side];
  const reach = (TEAR.jag + 0.002) * W;
  const x0 = side === "heroes" ? 0 : Math.max(0, Math.floor(Math.min(TEAR.top, TEAR.bottom) * W - reach) - 2);
  const x1 = side === "heroes" ? Math.min(W, Math.ceil(Math.max(TEAR.top, TEAR.bottom) * W + reach) + 2) : W;
  const k = Math.max(1, Math.min(2, Number(dpr) || 1));
  return { side, W, H, x0, x1, k, fx: focusX, fy: H * 0.3, pitch: Math.max(7, Math.min(W, H) * 0.011), base: s.base, rayC: s.ray, dotC: s.dot, ...P,
    key: `${side}|${W}x${H}|${Math.round(focusX * 10)}|${k}` };
}
/** The ray wedges in canvas angles (radians, 0 = right, clockwise): [[a0, a1], ...] (pure). */
export function panelRays(spec) {
  const out = [], d2r = Math.PI / 180;
  for (let a = 0; a < 360; a += spec.period) out.push([(spec.from + a - 90) * d2r, (spec.from + Math.min(a + spec.ray, 360) - 90) * d2r]);
  return out;
}
/** Paint layer `layer` (0 = base + rays, 1 = halftone, 2 = vignette) of the panel onto a 2D context of the canvas; `rows`
 *  = [y0, y1] (CSS px) paints only that stripe of it (the bake: stripeRows). */
export function paintPanel(x, spec, layer, makeCanvas = (w, h) => new OffscreenCanvas(w, h), rows = null) {
  const { W, H, fx, fy, k } = spec;
  x.setTransform(k, 0, 0, k, -spec.x0 * k, 0);
  if (rows) { x.save(); x.beginPath(); x.rect(spec.x0, rows[0], spec.x1 - spec.x0, rows[1] - rows[0]); x.clip(); }
  if (layer === 0) {
    x.fillStyle = spec.base; x.fillRect(spec.x0, 0, spec.x1 - spec.x0, H);
    const R = Math.hypot(W, H) * 1.2;
    x.fillStyle = spec.rayC; x.beginPath();
    for (const [a0, a1] of panelRays(spec)) { x.moveTo(fx, fy); x.arc(fx, fy, R, a0, a1); x.closePath(); }
    x.fill();
  } else if (layer === 1) {
    // a tile of 4 x 4 dots at an integer size, scaled to the exact pitch (the CSS tiles start at the box's 0 0)
    const n = Math.max(2, Math.round(spec.pitch * k * 4)), tile = makeCanvas(n, n), t = tile.getContext("2d");
    const tp = n / 4, r = tp * Math.SQRT1_2 * spec.dot;
    t.fillStyle = spec.dotC;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { t.beginPath(); t.arc(tp * (i + 0.5), tp * (j + 0.5), r, 0, Math.PI * 2); t.fill(); }
    const pat = x.createPattern(tile, "repeat");
    pat.setTransform?.(new DOMMatrix().scale(spec.pitch / tp));
    x.fillStyle = pat; x.fillRect(spec.x0, 0, spec.x1 - spec.x0, H);
    try { tile.width = 0; tile.height = 0; } catch { /* a test double */ }
  } else {
    const far = Math.max(Math.hypot(fx, fy), Math.hypot(W - fx, fy), Math.hypot(fx, H - fy), Math.hypot(W - fx, H - fy));
    const v = x.createRadialGradient(fx, fy, 0, fx, fy, far);
    v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(0.18, "rgba(0,0,0,0)"); v.addColorStop(0.78, `rgba(0,0,0,${spec.vig})`); v.addColorStop(1, `rgba(0,0,0,${spec.vig})`);
    x.fillStyle = v; x.fillRect(spec.x0, 0, spec.x1 - spec.x0, H);
  }
  if (rows) x.restore();
  x.setTransform(1, 0, 0, 1, 0, 0);
}
const PANEL_LAYERS = 3;
/** Stripes per layer in the bake (wave 2 perf: a whole layer rastered in one idle slot cost 8.5-15 ms at 165 Hz). */
export const PANEL_STRIPES = 6;
const panelBakes = new Map(); // key -> { canvas, layers } baked ahead for the next show (taken by its mount; at most 4)
const panelOwners = bakeOwners(); // which shows baked which panel key: release(showId) frees one its mount never took (wave 2 T7)
const freePanel = (key) => { const o = panelBakes.get(key); if (!o) return; panelBakes.delete(key); o.canvas.width = 0; o.canvas.height = 0; };
function newPanel(spec) {
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round((spec.x1 - spec.x0) * spec.k)); c.height = Math.max(2, Math.round(spec.H * spec.k));
  c.className = "mth-vs-bgc";
  return { canvas: c, ctx: c.getContext("2d", { willReadFrequently: true }), step: 0 };
}
/** Bake ahead, one stripe of one layer per call (prepare: one per idle slot): every layer stripe by stripe, bottom layer
 *  first, so the finished canvas is the same picture as three whole passes. -> true when the panel is complete. */
function bakePanelStep(spec) {
  let b = panelBakes.get(spec.key);
  if (!b) {
    b = newPanel(spec); panelBakes.set(spec.key, b);
    while (panelBakes.size > 4) { const k0 = panelBakes.keys().next().value; freePanel(k0); panelOwners.forget(k0); }
  }
  const s = stripeStep(b.step, PANEL_STRIPES, PANEL_LAYERS);
  if (s) {
    const h = b.canvas.height;
    const rows = [stripeRows(h, spec.k, PANEL_STRIPES, s.from)[0], stripeRows(h, spec.k, PANEL_STRIPES, s.to - 1)[1]];
    b.step = s.layer * PANEL_STRIPES + s.to;
    paintPanel(b.ctx, spec, s.layer, undefined, rows);
    b.ctx.getImageData(0, Math.min(h - 1, Math.round(rows[0] * spec.k)), 1, 1);   // raster it now, not in the show's frame
  }
  return b.step >= PANEL_LAYERS * PANEL_STRIPES;
}
/** The panel's canvas for a mount: the one baked ahead (finished here if the lead ran out), else baked now. The show owns
 *  it from here (destroy() shrinks it). */
function takePanel(spec) {
  while (!bakePanelStep(spec)) { /* finish what the lead left */ }
  const b = panelBakes.get(spec.key);
  panelBakes.delete(spec.key); panelOwners.forget(spec.key);
  return b.canvas;
}

/** A roster panel's figure (crowd tier): which picture kind, how it fills the panel, and its baked height (prepare and
 *  mount ask the same, so the bake is the one shown). */
function cellFigure(pic, cell) {
  const kind = !pic?.bitmap ? "sil" : analyse(pic.bitmap).alpha ? "cut" : "frame";
  const fit = cellFit(kind, kind === "cut" ? profile(pic) : null, cell.w, cell.h);
  return { kind, fit, h: cell.h * fit.h };
}

/** One roster panel (crowd tier): an inset comic panel with the character cropped to head and chest and its name on a
 *  caption inside the panel's lower edge. Returns { cell, cap }. */
function rosterCell(ctx, card, q, side, dpr, used, sizes) {
  const s = SIDE[side], c = q.cell;
  const cell = el("div", `mth-vs-cell mth-vs-${side}`);
  Object.assign(cell.style, { left: px(c.x), top: px(c.y), width: px(c.w), height: px(c.h) });
  cell.style.setProperty("--vs-accent", safeAccent(card.color) || s.accent);
  const win = el("div", "mth-vs-cellwin");
  const pic = picOf(ctx, card.img);
  const fig = el("div", "mth-vs-cellfig");
  const place = (p) => {                                    // the figure's box in the panel for picture p (null = the silhouette)
    const cf = cellFigure(p, c);
    const f = figure(p, cf.h, side, false, dpr, used);
    const head = cf.fit.headU == null ? f.w / 2 : f.padL + cf.fit.headU * (f.w - f.padL * 2);
    Object.assign(fig.style, { left: px(c.w / 2 - head), top: px(c.h * cf.fit.top - f.padT), width: px(f.w), height: px(f.h) });
    return f;
  };
  const f = place(pic);
  f.canvas.className = "mth-vs-pic";
  fig.append(f.canvas);
  win.append(fig);
  const late = !pic && wantsPicture(card.img) ? { node: fig, url: card.img, swap: (p, reduced) => swapIn(fig, f, () => place(p), reduced) } : null;
  const cap = el("div", `mth-vs-cap mth-vs-${side} is-cell`);
  cap.style.fontSize = px(cellCaptionSize(card.name, card.count, c, sizes.H));
  cap.style.setProperty("--vs-tilt", `${s.tilt * 0.6}deg`);
  cap.append(el("span", "mth-vs-name", card.name));
  if (card.count > 1) cap.append(el("span", "mth-vs-count", `×${card.count}`));
  cap.style.maxWidth = px(c.w * 0.9);
  cap.style[side === "heroes" ? "left" : "right"] = px(c.w * 0.045);
  cap.style.bottom = px(Math.max(5, c.h * 0.06));
  cell.append(win, cap);
  return { cell, cap, late };
}
/** The roster's last panel when the side has more than fits: the "+N" on torn paper. */
function plusCell(q, side, n, sizes) {
  const c = q.cell;
  const cell = el("div", `mth-vs-cell mth-vs-${side} is-more`);
  Object.assign(cell.style, { left: px(c.x), top: px(c.y), width: px(c.w), height: px(c.h) });
  const m = el("div", "mth-vs-more is-cell", `+${n}`);
  m.style.fontSize = px(Math.max(sizes.back, Math.min(c.h * 0.42, sizes.more * 1.25)));
  m.style.setProperty("--vs-tilt", `${-SIDE[side].tilt * 2}deg`);
  cell.append(m);
  return { cell, badge: m };
}

/** Full figures with names (vsNames on). */
function mountFigures(ctx, W, H, dpr, seed, used) {
  const { payload, timeline: tl, reduced, offsetMs } = ctx;
  const C = tl.clashMs, X = tl.exitMs;
  const sizes = { ...nameSizes(H), H };
  const { dim, cam, stage, fx, letters } = frame(ctx);
  const tear = tearPoints(W, H, seed);
  const k = lengthShare("vs", tl.endMs);
  const surges = vsSurges(tl);
  const caps = [];
  const cellCaps = [];
  const badges = [];
  const waiting = [];                                       // figures drawn as the silhouette while their picture loads (lateFigures)
  for (const side of ["heroes", "foes"]) {
    const s = SIDE[side];
    const cast = sideCast(payload.sides[side], payload.more[side]);
    const slots = sideSlots(cast.front.length, cast.back.length, side, W, H, { plus: cast.plus });
    const panel = sidePanel(side, cast.front[0], tear, W, H, leadFocus(side, cast, W, H), dpr);
    const drift = el("div", "mth-vs-drift"), capLayer = el("div", "mth-vs-caps");
    const roster = cast.crowd ? el("div", "mth-vs-roster") : null;
    if (roster) panel.append(roster);
    panel.append(drift, capLayer);
    const rankOf = (q) => (q.row === "back" ? q.i : cast.back.length + (cast.front.length - 1 - q.i));
    for (const q of slots.slice().sort((a, b) => a.z - b.z)) {
      if (q.cell) {                                          // crowd: a roster panel pops in, outer edge first, before the clash
        const made = q.row === "more" ? plusCell(q, side, cast.more, sizes) : cast.back[q.i] ? rosterCell(ctx, cast.back[q.i], q, side, dpr, used, sizes) : null;
        if (!made) continue;
        roster.append(made.cell);
        if (made.cap) cellCaps.push(made.cap);
        if (made.late) waiting.push(made.late);
        const pop = 80 + q.cell.i * Math.min(50 + 30 * k, (C - 360) / 6);
        if (!reduced) anim(made.cell, [{ transform: "scale(0.55)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], pop, 260, offsetMs);
        // the "+N" lands with its own panel (live 2026-11-25: slapped after the clash it left an empty black panel for a second)
        if (made.badge && !reduced) slap(made.badge, pop + 170, offsetMs);
        continue;
      }
      const card = q.row === "front" ? cast.front[q.i] : cast.back[q.i];
      if (!card) continue;
      const pic = picOf(ctx, card.img);
      const wrap = el("div", "mth-vs-fig");
      wrap.style.zIndex = String(q.z);
      const place = (p) => {                                 // the figure for picture p (null = the silhouette), its box and echoes
        const f = figure(p, q.h, side, q.row === "back", dpr, used);
        wrap.className = `mth-vs-fig is-${q.row} is-${f.kind}`;
        Object.assign(wrap.style, { left: px(q.cx - f.w / 2), top: px(q.bottom - q.h - f.padT), width: px(f.w), height: px(f.h) });
        if (card.count > 1) groupEchoes(wrap, f, q, side);  // a group: two darker echoes behind it, toward the outer side
        return f;
      };
      const f = place(pic);
      f.canvas.className = "mth-vs-pic";
      wrap.append(f.canvas);
      drift.append(wrap);
      if (!pic && wantsPicture(card.img)) waiting.push({ node: wrap, url: card.img, swap: (p, red) => swapIn(wrap, f, () => place(p), red) });
      if (!reduced) {                                        // rise: back row first, the lead last, landing before the clash
        const from = 90 + rankOf(q) * Math.min(70 + 40 * k, (C - 420) / Math.max(1, slots.length));
        const land = Math.max(from + 240, C - (q.row === "front" && q.i === 0 ? 70 : 130));
        anim(wrap, [{ transform: `translateY(${px(q.h * 0.55)})` }, { transform: "translateY(0px)" }], from, land - from, offsetMs);
        if (q.row === "front") {                             // breathing through the hold (the picture only: the rise owns the wrap)
          const period = 2300 + q.i * 260 + (side === "foes" ? 170 : 0), from2 = C + 200 + q.i * 140;
          f.canvas.style.transformOrigin = "50% 100%";
          const halves = Math.floor((tl.exitMs - from2) / (period / 2)), even = halves - (halves % 2);
          if (even >= 2) f.canvas.animate([{ transform: "scale(1, 1)" }, { transform: "scale(1.01, 1.026)" }],
            { duration: period / 2, delay: from2 - offsetMs, iterations: even, direction: "alternate", easing: "ease-in-out" });
        }
      }
      const lead = q.row === "front" && q.i === 0;
      const cap = el("div", `mth-vs-cap mth-vs-${side} is-${q.row}${lead ? " is-lead" : ""}`);
      cap.style.fontSize = px(q.row === "back" ? sizes.back : lead ? sizes.lead : sizes.front);
      cap.style.setProperty("--vs-tilt", `${s.tilt}deg`);
      cap.append(el("span", "mth-vs-name", card.name));
      if (card.count > 1) cap.append(el("span", "mth-vs-count", `×${card.count}`));
      cap.style.maxWidth = px(q.row === "back" ? Math.max(130, W * 0.15) : leadCapWidth(W, cast.front.length, cast.crowd && lead));
      capLayer.append(cap);
      caps.push({ cap, side, q });
    }
    if (cast.more > 0 && !cast.plus) { const m = moreBadge(side, cast.more, W, H, sizes); capLayer.append(m); badges.push(m); }
    if (!reduced) {
      const toward = side === "heroes" ? 1 : -1, mine = surgesOf(surges, side);
      // a surge: the side's panel lunges across the gutter (less when both sides clash again), its figures punch forward
      travel(panel, -toward, W, tl, offsetMs, { dist: W * 0.62, surges: mine.map((q) => ({ at: q.at, amp: W * (q.side === "both" ? 0.009 : 0.016) })) });
      holdTrack(drift, tl, offsetMs, { x: toward * W * 0.012, s: 1.03 }, mine.map((q) => ({ at: q.at, x: toward * W * 0.008, s: q.side === "both" ? 1.02 : 1.035 })));
      if (roster) holdTrack(roster, tl, offsetMs, { x: toward * W * 0.006, s: 1 }, mine.map((q) => ({ at: q.at, x: toward * W * 0.006, s: 1.012 })));
      raysZoom(panel, leadFocus(side, cast, W, H), H * 0.3, tl, offsetMs);
    }
    stage.append(panel);
  }
  const place = vsPlace(payload, W, H, true, ctx.picture), { midX, midY } = place;
  const g = gutter(stage, tear, W, H, tl, offsetMs, reduced, midX, midY);
  // captions: measured, lead first, kept off each other, off the gutter and inside the window
  const want = [];
  for (const b of caps) {
    const w = b.cap.offsetWidth, h = b.cap.offsetHeight;
    const y = b.q.row === "front" ? H - h - H * 0.04 - b.q.i * h * 0.3 : b.q.bottom - b.q.h - h * 0.2;
    let x = b.q.cx - w / 2;
    const gx = Math.min(tearX(W, H, y), tearX(W, H, y + h)), gx2 = Math.max(tearX(W, H, y), tearX(W, H, y + h)), gap = g * 1.6 + W * 0.013;
    x = b.side === "heroes" ? Math.min(x, gx - gap - w) : Math.max(x, gx2 + gap);
    want.push({ b, x, y, w, h, prio: (b.q.row === "front" ? 0 : 10) + b.q.i });
  }
  want.sort((a, c) => a.prio - c.prio);
  for (const side of ["heroes", "foes"]) {
    const mine = want.filter((v) => v.b.side === side);
    const pad = Math.max(4, H * 0.006);
    settleBoxes(mine, W, H, pad).forEach((p, i) => Object.assign(mine[i].b.cap.style, { left: px(p.x), top: px(p.y) }));
  }
  dimIn(dim, tl, offsetMs, reduced);
  if (!reduced) {
    shake(stage, W, H, tl, offsetMs);
    const order = [...want.map((v) => v.b.cap), ...cellCaps, ...badges];
    order.forEach((n, i) => slap(n, C + 110 + i * Math.min(55 + 35 * k, (700 + 200 * k) / order.length), offsetMs));
    camPush(cam, W, H, place, tl, offsetMs);
    surgeKicks(stage, letters, place, W, H, surges, offsetMs);
  }
  const handles = clashVs(ctx, cam, fx, letters, place, seed);
  if (waiting.length) handles.push(lateFigures(ctx, waiting, reduced, Math.max(0, tl.exitMs - offsetMs)));
  return handles;
}

/** A group's two darker echoes behind its figure, toward the outer side (replaced when the figure is). */
function groupEchoes(wrap, f, q, side) {
  for (const old of wrap.querySelectorAll(":scope > .mth-vs-echo")) { old.remove(); drop(old); }
  const first = wrap.firstChild;
  for (const e of [2, 1]) {
    const echo = document.createElement("canvas");
    echo.className = "mth-vs-echo";
    echo.width = f.canvas.width; echo.height = f.canvas.height;
    const ex = echo.getContext("2d"); ex.drawImage(f.canvas, 0, 0);
    ex.globalCompositeOperation = "source-atop"; ex.globalAlpha = 0.38 + e * 0.12; ex.fillStyle = SIDE[side].dark; ex.fillRect(0, 0, echo.width, echo.height);
    echo.style.transform = `translate(${px((side === "heroes" ? -1 : 1) * f.w * 0.2 * e)}, ${px(-q.h * 0.05 * e)}) scale(${1 - 0.1 * e})`;
    wrap.insertBefore(echo, first);
  }
}
/** A picture worth waiting for (a vector icon is the silhouette anyway). */
const wantsPicture = (url) => !!url && !/\.svg([?#]|$)/i.test(url);
/** The silhouette stand-in gives way to the real figure: place() re-boxes the holder for the new figure and returns it;
 *  the old canvas stays where it was (pinned in px) under the new one while that fades in, then goes; the stand-in's own
 *  animations (the breathing) carry over at their current time. */
function swapIn(holder, old, place, reduced = false) {
  const oc = old.canvas;
  const l0 = parseFloat(holder.style.left) || 0, t0 = parseFloat(holder.style.top) || 0;
  const nf = place();
  Object.assign(oc.style, { inset: "auto", left: px(l0 - (parseFloat(holder.style.left) || 0)), top: px(t0 - (parseFloat(holder.style.top) || 0)), width: px(old.w), height: px(old.h) });
  nf.canvas.className = oc.className;
  nf.canvas.style.transformOrigin = oc.style.transformOrigin;
  for (const a of oc.getAnimations?.() ?? []) {
    try { const e = a.effect, b = nf.canvas.animate(e.getKeyframes(), e.getTiming()); b.currentTime = a.currentTime; } catch { /* a finished one */ }
  }
  oc.after(nf.canvas);
  const gone = () => { oc.remove(); drop(oc); };
  if (reduced) return gone();
  nf.canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "linear" }).finished.then(gone, gone);
}
/** Figures drawn as the silhouette while their picture was still loading (a cold first show, a slow seat, a late joiner;
 *  live 2026-11-25: a fresh player seat showed the whole 6v8 as silhouettes): look every 80 ms until the exit and swap in
 *  ONE figure per look (a cold figure bake is several ms: never all in one frame). Returns a handle (stop). */
export function lateFigures(ctx, waiting, reduced, forMs) {
  const t0 = performance.now();
  const tick = () => {
    for (let i = waiting.length - 1; i >= 0; i--) if (!waiting[i].node.isConnected) waiting.splice(i, 1);
    const k = waiting.findIndex((q) => ctx.picture(q.url));
    if (k >= 0) {
      const q = waiting.splice(k, 1)[0];
      try { q.swap(ctx.picture(q.url), reduced); } catch (e) { console.warn("moinens-talking-heads | VS late picture", e); }
    }
    if (!waiting.length || performance.now() - t0 > forMs) stop();
  };
  const id = setInterval(tick, 80);
  const stop = () => clearInterval(id);
  return { stop };
}

/** Pictures only (vsNames off): eye strips, heroes vs foes. */
function mountStrips(ctx, W, H, dpr, seed) {
  const { payload, timeline: tl, reduced, offsetMs } = ctx;
  const C = tl.clashMs, X = tl.exitMs;
  const sizes = nameSizes(H);
  const { dim, cam, stage, fx, letters } = frame(ctx);
  const surges = vsSurges(tl);
  stage.classList.add("is-strips");
  const nH = payload.sides.heroes.length, nF = payload.sides.foes.length;
  const mode = stripMode(nH, nF);
  stage.classList.add(`is-${mode}`);
  const cast = { heroes: stripCast(payload.sides.heroes, payload.more.heroes, mode), foes: stripCast(payload.sides.foes, payload.more.foes, mode) };
  const bands = stripBands(cast.heroes.shown.length, cast.foes.shown.length, mode, W, H);
  const tear = mode === "cols" ? tearPoints(W, H, seed) : null;
  const holders = {};
  for (const side of ["heroes", "foes"]) {
    const lead = cast[side].shown[0];
    if (mode === "cols") holders[side] = sidePanel(side, lead, tear, W, H, side === "heroes" ? W * 0.12 : W * 0.88, dpr);
    else {
      holders[side] = el("div", `mth-vs-rowset mth-vs-${side}`);
      holders[side].style.setProperty("--vs-accent", safeAccent(lead?.color) || SIDE[side].accent);
    }
    stage.append(holders[side]);
  }
  const badges = [];
  const bw = Math.max(3, Math.min(W, H) * 0.0055);
  const over = mode === "cols" ? W * 0.06 : 0;              // cols: a band runs on under the gutter; the panel's tear cuts it
  // the outer end runs on past the window edge too: the clash overshoot, the surges and the exit's wind-up move a band
  // toward the other side and never show its outer end (the eyes stay the band's middle; still eyes only)
  const ext = reduced ? 0 : W * 0.03;
  const waiting = [];
  for (const b of bands) {
    const card = cast[b.side].shown[b.i];
    const sg = b.side === "heroes" ? -1 : 1;
    const band = el("div", `mth-vs-band mth-vs-${b.side}`);
    const w = b.w + over + ext, x = b.side === "foes" ? b.x - over : b.x - ext;
    Object.assign(band.style, { left: px(x), top: px(b.y), width: px(w), height: px(b.h) });
    band.style.setProperty("--vs-bw", px(bw));
    const accent = safeAccent(card.color) || SIDE[b.side].accent;
    band.style.setProperty("--vs-accent", accent);
    const draw = () => bandCanvas(picOf(ctx, card.strip), card.eyes ? picOf(ctx, card.img) : null, card.eyes, w, b.h, b.side, dpr, `${b.side}:${b.i}`, accent);
    const { canvas, from } = draw();
    band.dataset.from = from;
    canvas.className = "mth-vs-eyes";
    const push = el("div", "mth-vs-push");
    push.append(canvas);
    band.append(push, el("div", "mth-vs-tint"));
    // a strip / frame picture not warm yet on this seat (a cold first show, a late joiner): the default stands in and the
    // picture takes its place the moment it arrives (lateFill), so every seat ends on the same band
    // ready(): true = a picture now makes it a strip / frame (draw), false = still loading (look again, draw nothing),
    // null = loaded and still the default (a narrow strip, a bad frame): stop looking (bughunt r3: no repaint per tick)
    const ready = () => {
      const s = picOf(ctx, card.strip), p = card.eyes ? picOf(ctx, card.img) : null;
      if (bandSource({ strip: s?.bitmap ? s : null, pic: p?.bitmap ? p : null, eyes: card.eyes }).from !== "default") return true;
      return (wantsPicture(card.strip) && !s?.bitmap) || (card.eyes && wantsPicture(card.img) && !p?.bitmap) ? false : null;
    };
    if (from === "default" && (wantsPicture(card.strip) || (card.eyes && wantsPicture(card.img)))) waiting.push({ band, push, canvas, draw, ready });
    if (card.count > 1) {
      const c = el("div", `mth-vs-count is-badge mth-vs-${b.side}`, `×${card.count}`);
      c.style.fontSize = px(Math.max(sizes.front, Math.min(sizes.lead * 1.1, b.h * 0.28)));
      c.style.setProperty("--vs-tilt", `${SIDE[b.side].tilt}deg`);
      c.style[b.side === "heroes" ? "left" : "right"] = px(Math.max(8, W * 0.018) + ext);
      c.style.bottom = px(b.h * 0.1);
      band.append(c); badges.push(c);
    }
    holders[b.side].append(band);
    if (!reduced) {
      const stagger = b.i * 70 + (b.side === "foes" ? 35 : 0);
      const mine = surgesOf(surges, b.side).map((q) => ({ at: q.at + b.i * 45, amp: W * (q.side === "both" ? 0.01 : 0.017) }));
      travel(band, sg, W, tl, offsetMs, { land: Math.min(C - 100, Math.max(tl.enterMs - 120, 1) + stagger), out: X + b.i * 45, dist: W * 1.02, surges: mine });
      const zs = 1.045 + 0.05 * lengthShare("vs", tl.endMs), pan = (b.i % 2 ? 1 : -1) * sg * w * (zs - 1) * 0.36;
      const pz = (u, x) => `translateX(${px(x)}) scale(${(1 + (zs - 1) * u).toFixed(4)})`;
      track(push, tl.endMs, offsetMs, [{ t: 0, transform: pz(0, 0), easing: "cubic-bezier(.2,.6,.4,1)" }, { t: C, transform: pz(0.3, 0), easing: "linear" },
        { t: X, transform: pz(1, pan), easing: "linear" }, { t: tl.endMs, transform: pz(1.02, pan) }]);
    }
  }
  const place = vsPlace(payload, W, H, false), { midX, midY } = place;
  if (mode === "rows") {
    const lastH = bands.filter((b) => b.side === "heroes").at(-1), firstF = bands.find((b) => b.side === "foes");
    if (lastH && firstF) {                                   // the clash line between them: ink with speed streaks, struck open at the clash
      const zone = el("div", "mth-vs-clashband");
      const top = lastH.y + lastH.h, hh = Math.max(4, firstF.y - top);
      Object.assign(zone.style, { top: px(top + hh * 0.12), height: px(hh * 0.76) });
      stage.prepend(zone);
      if (!reduced) anim(zone, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], C - 30, 160, offsetMs);
    }
  } else {
    gutter(stage, tear, W, H, tl, offsetMs, reduced, midX, midY);
    if (!reduced) for (const side of ["heroes", "foes"]) {
      anim(holders[side], [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      raysZoom(holders[side], side === "heroes" ? W * 0.12 : W * 0.88, H * 0.3, tl, offsetMs);
    }
  }
  for (const side of ["heroes", "foes"]) {
    if (cast[side].more <= 0) continue;
    const m = moreBadge(side, cast[side].more, W, H, sizes);
    if (mode === "rows") { m.style.top = side === "heroes" ? px(H * 0.03) : ""; if (side === "foes") m.style.bottom = px(H * 0.03); }
    stage.append(m); badges.push(m);
  }
  dimIn(dim, tl, offsetMs, reduced);
  if (!reduced) {
    shake(stage, W, H, tl, offsetMs);
    badges.forEach((n, i) => slap(n, C + 110 + i * 55, offsetMs));
    camPush(cam, W, H, place, tl, offsetMs);
    surgeKicks(stage, letters, place, W, H, surges, offsetMs);
  }
  const handles = clashVs(ctx, cam, fx, letters, place, seed);
  if (waiting.length) handles.push(lateFill(waiting, reduced, Math.max(0, tl.exitMs - offsetMs)));
  return handles;
}

/** Bands drawn as the default while their picture was still loading: look again every 120 ms until the exit, swap each
 *  in (a quick fade; none in the static version) the moment its picture is warm. Returns a handle (stop). */
function lateFill(waiting, reduced, forMs) {
  const t0 = performance.now();
  const tick = () => {
    for (let i = waiting.length - 1; i >= 0; i--) {
      const q = waiting[i];
      if (!q.band.isConnected) { waiting.splice(i, 1); continue; }
      const can = q.ready();
      if (can === null) { waiting.splice(i, 1); continue; }
      if (!can) continue;
      const next = q.draw();
      if (next.from === "default") { drop(next.canvas); continue; }
      next.canvas.className = "mth-vs-eyes";
      q.push.append(next.canvas);
      q.band.dataset.from = next.from;
      waiting.splice(i, 1);
      const old = q.canvas;
      if (reduced) { old.remove(); drop(old); continue; }
      next.canvas.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "linear" }).finished.then(() => { old.remove(); drop(old); }, () => {});
    }
    if (!waiting.length || performance.now() - t0 > forMs) stop();
  };
  const id = setInterval(tick, 120);
  const stop = () => clearInterval(id);
  return { stop };
}

// one bake step per idle slot; while another show is on screen only a slot it leaves free, never forced (wave 2 T8)
const idle = bakeIdle();
/** Bake ahead (the lead between the GM's start and the first frame), one piece per idle slot, so the first frame does not
 *  pay for it: the "VS" word's measure, the impact frame (called here, painted ahead by the engine: wave 1 perf P4), the
 *  panel pictures (perf P2), the figures / face profiles (cold: ~7 ms a figure). opts (index.mjs prepareLook): warm,
 *  startPage, letters (the LETR engine), showId, tableMs, reduced. */
async function prepare(payload, { warm, startPage = Infinity, letters: L = null, showId = null, tableMs = 0, reduced = false } = {}) {
  const late = () => performance.now() > startPage - 250;  // a cold bake can take ~100 ms on a slow seat: never bake into the start, the mount bakes what is left
  const W = document.documentElement.clientWidth || innerWidth, H = document.documentElement.clientHeight || innerHeight;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const got = new Map();                                                   // the pictures loaded so far (the clash's figures)
  const load = async (url) => { if (!url || /\.svg([?#]|$)/i.test(url)) return null; const pic = await warm(url); if (pic) got.set(url, pic); return pic; };
  if (!payload?.sides) return;
  const names = showNames(payload);
  const seed = String(payload.id ?? showId ?? "vs");
  // the front leads' pictures first: "VS" sits under their chins in the crowd tier (vsPlace), as the mount will measure
  const leadPics = new Map();
  if (names) for (const side of ["heroes", "foes"]) {
    const url = sideCast(payload.sides[side], payload.more?.[side]).front[0]?.img;
    const pic = await load(url);
    if (pic) leadPics.set(url, pic);
  }
  const place = vsPlace(payload, W, H, names, (url) => leadPics.get(url) ?? null);
  const tl = normalizeTimeline(vsBeats(tableMs, reduced), tableMs, reduced);
  // the drawn clash shows everybody: their pictures are asked for now (the bakes below ask for the same ones), not waited for
  let called = false;
  if (!reduced && drawnOn(L?.impact)) {
    Promise.allSettled(clashPictures(payload, names).map(load)).then(() => aheadFigures(payload, W, H, (u) => got.get(u) ?? null, () => called || late())).catch(() => {});
  }
  if (L?.play) {
    await idle();
    if (late()) return;
    contactOf(L, vsWordOpts(place, seed, tl, reduced));
    const I = L.impact;
    if (I?.play && !reduced) callBeforeStart(startPage, () => {
      called = true;
      ahead.call(showId, I, { ...vsImpact(seed, I, payload, W, H, (u) => got.get(u) ?? null), subject: vsAnchor(place) }, { key: aheadKey(W, H, place), blowAt: startPage + tl.clashMs });
    });
  }
  const panelSpecs = [];
  for (const side of ["heroes", "foes"]) {
    if (names) panelSpecs.push(panelSpec(side, W, H, leadFocus(side, sideCast(payload.sides[side], payload.more?.[side]), W, H), dpr));
    else if (stripMode(payload.sides.heroes.length, payload.sides.foes.length) === "cols") panelSpecs.push(panelSpec(side, W, H, side === "heroes" ? W * 0.12 : W * 0.88, dpr));
  }
  for (const spec of panelSpecs) {
    for (let done = false; !done;) { await idle(); if (late()) return; done = bakePanelStep(spec); panelOwners.claim(spec.key, showId); }
  }
  for (const side of ["heroes", "foes"]) {
    if (names) {
      const cast = sideCast(payload.sides[side], payload.more?.[side]);
      for (const q of sideSlots(cast.front.length, cast.back.length, side, W, H, { plus: cast.plus })) {
        if (q.row === "more") continue;
        const card = q.row === "front" ? cast.front[q.i] : cast.back[q.i];
        const pic = await load(card?.img);
        if (!pic) continue;
        await idle();
        if (late()) return;
        if (q.cell) figure(pic, cellFigure(pic, q.cell).h, side, false, dpr);   // the roster panel's own size (mount: rosterCell)
        else figure(pic, q.h, side, q.row === "back", dpr);
      }
    } else {
      // the band's pictures: the strip, else the picture of a manual eye frame (the default needs none)
      for (const card of payload.sides[side].slice(0, STRIP_MAX.cols)) {
        const strip = card.strip ? await load(card.strip) : null;
        if (card.eyes && !(strip?.w / strip?.h >= STRIP_BAND_MIN)) await load(card.img);
        if (late()) return;
      }
    }
  }
  if (!reduced) await aheadWave(L?.impact, late);
}

export const comicVs = {
  id: "comic-vs",
  prepare,
  /** The show ended or was dropped before its mount: the impact called ahead for it goes (player.mjs finish). */
  release: (showId) => { ahead.drop(showId); for (const k of panelOwners.release(showId)) freePanel(k); },
  timeline: (payload, { tableMs, reduced }) => vsBeats(tableMs, reduced),
  mount(ctx) {
    const { root } = ctx;
    const W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const seed = String(ctx.payload?.id ?? root.dataset.show ?? "vs");
    const used = new Set();
    const handles = showNames(ctx.payload) ? mountFigures(ctx, W, H, dpr, seed, used) : mountStrips(ctx, W, H, dpr, seed);
    return { destroy() {
      for (const h of handles) { try { h.stop?.(); } catch { /* gone */ } }
      // this show's own canvases (panels, bands, echoes, copies) release their pixels now; the cached figures stay for the
      // next show; LETR's canvases (fx / letters layers) are the engine's (wave 1 perf P5)
      for (const c of root.querySelectorAll?.(".mth-vs-stage canvas") ?? []) drop(c);
    } };
  }
};
