// VS LOOK "splash page" (phase 2 of dev/vs-screen-plan.md, §3.5): two full-bleed comic panels, heroes left and foes
// right, slammed together on a slanted torn gutter; the characters stand cut by the bottom edge with a thick baked ink
// outline and an accent duplicate (the lettering's duplicate block carried onto the figures), the back row smaller and
// darker; names on caption boxes; "VS" lettered by LETR with a non-scene impact frame (pop / lines / ring / dots) at the
// clash; at the end the panels fly apart to their own sides and nothing is left.
//
// Motion, one kind per layer, all WAAPI on the shared timeline (delay = beat - offsetMs, so a late joiner lands on the
// right frame): dim = opacity; panel = horizontal travel (in, wait apart, slam, out); figure = rise from below; drift =
// a slow push toward the gutter through the hold; caption = slap (scale); gutter = crack open (scaleY) and fade out;
// stage = the clash shake. Reduced motion / "static": the finished composition cuts in at 0 and out at the end, the
// LETR word as its one still.
//
// World setting "vsNames" (GM): false = pictures only (no name captions; a group keeps its ×N badge, the side its "+N").
// Sync probe: with localStorage "mth.spectacleProbe" = "1" a 12 px magenta square cuts in at the show's start, top-left
// (dev/spectacle-sync.mjs reads x 10, y 10). Off by default: it is a test mark, not part of the look.
import { MODULE_ID, EDGE } from "../constants.mjs";
import { bakeBudget } from "./bake-budget.mjs";
import { sideCast, sideSlots, tearPoints, tearX, vsBeats, nameSizes, safeAccent, settleBoxes, stripMode, stripCast, stripBands, faceBand, STRIP_MAX } from "./vs-layout.mjs";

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

/* ---------------- pictures: analysed and baked once per bitmap and size ---------------- */
const info = new WeakMap();   // bitmap -> { alpha, top }  (has transparency; first opaque row share)
const baked = new WeakMap();  // bitmap -> Map(key -> canvas)
const bakes = bakeBudget({ maxBytes: 128 * 1024 * 1024, perMap: 7 }); // all baked figures together stay under a byte budget (review S11)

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
  const c = new OffscreenCanvas(src.width, src.height), x = c.getContext("2d");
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

/**
 * The figure's canvas, drawn once: cut-out = duplicate in the accent + ink outline + the picture; full frame = the
 * picture cropped to a portrait window with soft sides and top (EDGE.frameSide / frameTop, like the busts); no picture
 * = the silhouette. back: darker toward the side's dark tone and faded at its lower edge (it stands behind).
 * Returns { canvas, w, h, padL, padT } in CSS px (the canvas is CSS-scaled; its pixels follow dpr, capped by the source).
 */
function figure(pic, boxH, side, back, dpr) {
  const s = SIDE[side];
  const kind = !pic?.bitmap ? "sil" : analyse(pic.bitmap).alpha ? "cut" : "frame";
  // source rect: cut-outs lose their empty top, full frames are cropped to at most 0.78 : 1 around the middle
  let sx = 0, sy = 0, sw = pic?.w ?? 600, sh = pic?.h ?? 900;
  if (kind === "cut") { sy = Math.floor(analyse(pic.bitmap).top * sh); sh -= sy; }
  if (kind === "frame" && sw / sh > 0.78) { const nw = Math.round(sh * 0.78); sx = Math.round((sw - nw) / 2); sw = nw; }
  if (kind === "sil") { sw = 600; sh = 860; }
  const h = boxH, w = (boxH * sw) / sh;
  const t = kind === "cut" ? Math.max(3, h * 0.011) : 0;                // outline, CSS px
  const dup = kind === "cut" ? { x: (side === "heroes" ? -1 : 1) * h * 0.016, y: h * 0.012 } : { x: 0, y: 0 };
  const padX = t + Math.abs(dup.x) + 2, padT = t + Math.abs(dup.y) + 2;
  const k = Math.min(dpr, Math.max(0.25, sh / h));                       // canvas px per CSS px, no upscale past the source
  const key = `${kind}|${Math.round(h)}|${side}|${back ? 1 : 0}|${Math.round(k * 100)}`;
  let cache = pic?.bitmap ? baked.get(pic.bitmap) : null;
  const hit = cache ? bakes.get(cache, key) : null;
  const cw = Math.max(2, Math.round((w + padX * 2) * k)), ch = Math.max(2, Math.round((h + padT * 2) * k));
  const out = document.createElement("canvas");
  out.width = cw; out.height = ch;
  const ox = out.getContext("2d");
  if (hit) { ox.drawImage(hit, 0, 0); return { canvas: out, w: w + padX * 2, h: h + padT * 2, padL: padX, padT, kind }; }
  const pw = Math.round(w * k), ph = Math.round(h * k);
  const pc = new OffscreenCanvas(cw, ch), px2 = pc.getContext("2d");
  const X = Math.round(padX * k), Y = Math.round(padT * k);
  if (kind === "sil") px2.drawImage(silhouette(pw, ph, side), X, Y);
  else px2.drawImage(pic.bitmap, sx, sy, sw, sh, X, Y, pw, ph);
  const x = ox;
  if (kind === "cut") {
    const dupC = grown(pc, t * k, s.accent), inkC = grown(pc, t * k, INK);
    x.drawImage(grown(dupC, t * 0.55 * k, INK), dup.x * k, dup.y * k);   // the duplicate keeps its own thin keyline
    x.drawImage(dupC, dup.x * k, dup.y * k);
    x.drawImage(inkC, 0, 0);
    x.drawImage(pc, 0, 0);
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
    x.drawImage(grown(pc, Math.max(2, h * 0.008) * k, s.accent), 0, 0);
    x.drawImage(pc, 0, 0);
  }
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
    const keep = new OffscreenCanvas(cw, ch); keep.getContext("2d").drawImage(out, 0, 0); bakes.put(cache, key, keep);
  }
  return { canvas: out, w: w + padX * 2, h: h + padT * 2, padL: padX, padT, kind };
}

/* ---------------- eye strips: one band canvas per card ---------------- */
const profiles = new WeakMap(); // bitmap -> alpha profile for faceBand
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

/** The band's picture: the eye strip cover-fitted round its middle, else a band cut round the face of the picture
 *  (on the side's dark tone), else the silhouette's head. Drawn once onto a canvas of the band's size x dpr. */
function bandCanvas(strip, pic, w, h, side, dpr) {
  const s = SIDE[side];
  const c = document.createElement("canvas");
  const k = Math.min(dpr, 2);
  c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k));
  const x = c.getContext("2d");
  x.fillStyle = s.dark; x.fillRect(0, 0, c.width, c.height);
  const ratio = w / h;
  if (strip?.bitmap) {
    let sw = strip.w, sh = sw / ratio;
    if (sh > strip.h) { sh = strip.h; sw = sh * ratio; }
    x.drawImage(strip.bitmap, (strip.w - sw) / 2, (strip.h - sh) / 2, sw, sh, 0, 0, c.width, c.height);
    return { canvas: c, from: "strip" };
  }
  if (pic?.bitmap) {
    const b = faceBand(profile(pic), ratio);
    const dw = Math.min(c.width, (b.sw / b.sh) * c.height);
    x.drawImage(pic.bitmap, b.sx, b.sy, b.sw, b.sh, (c.width - dw) / 2, 0, dw, c.height);
    if (dw < c.width - 2) {                                  // a narrow picture: soft sides into the dark
      x.globalCompositeOperation = "destination-over";
      x.fillStyle = s.dark; x.fillRect(0, 0, c.width, c.height);
      x.globalCompositeOperation = "source-over";
      const l = (c.width - dw) / 2, f = Math.min(dw * 0.12, c.height * 0.5);
      for (const [x0, x1] of [[l, l + f], [l + dw, l + dw - f]]) {
        const g = x.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, s.dark); g.addColorStop(1, "rgba(0,0,0,0)");
        x.fillStyle = g; x.fillRect(Math.min(x0, x1), 0, f, c.height);
      }
    }
    return { canvas: c, from: "face" };
  }
  const sil = silhouette(c.height * 2.2, c.height * 3.2, side);
  x.drawImage(sil, (c.width - sil.width) / 2, -sil.height * 0.08);
  return { canvas: c, from: "sil" };
}

/* ---------------- shared pieces ---------------- */
// a vector icon (Foundry's mystery-man and friends) is a placeholder, not a picture: it gets the silhouette
const picOf = (ctx, url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : ctx.picture(url));
function showNames() { try { return game.settings.get(MODULE_ID, "vsNames") !== false; } catch { return true; } }
function probeOn() { try { return globalThis.localStorage?.getItem("mth.spectacleProbe") === "1"; } catch { return false; } }

function dimIn(dim, tl, offsetMs, reduced) {
  if (reduced) return;
  anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 220, offsetMs, "linear");
  anim(dim, [{ opacity: 1 }, { opacity: 0 }], tl.exitMs + 120, Math.max(1, tl.endMs - tl.exitMs - 120), offsetMs, "linear");
}

/** Horizontal travel over the whole show: in from its side, wait a little apart, slam at the clash, stand, fly out.
 *  sg = -1 for the left / heroes, +1 for the right / foes. */
function travel(node, sg, W, tl, offsetMs, { land = tl.enterMs, out = tl.exitMs, gap = Math.max(10, W * 0.016), dist = W } = {}) {
  const E = Math.max(1, tl.endMs), C = tl.clashMs, X = tl.exitMs;
  const o = (v) => Math.min(1, Math.max(0, v / E));
  const L1 = Math.max(1, Math.min(land, C - 100)), O1 = Math.max(X, Math.min(out, E - 200));
  node.animate([
    { offset: 0, transform: `translateX(${px(sg * dist)})`, easing: EASE_OUT },
    { offset: o(L1), transform: `translateX(${px(sg * gap)})`, easing: "linear" },
    { offset: o(Math.max(L1, C - 90)), transform: `translateX(${px(sg * gap * 0.7)})`, easing: EASE_IN },
    { offset: o(C), transform: `translateX(${px(-sg * W * 0.006)})`, easing: EASE_OUT },
    { offset: o(Math.min(X, C + 160)), transform: "translateX(0px)", easing: "linear" },
    { offset: o(O1), transform: "translateX(0px)", easing: EASE_IN },
    { offset: 1, transform: `translateX(${px(sg * dist * 1.05)})` }
  ], { duration: E, delay: -offsetMs, fill: "both" });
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
    anim(svg, [{ opacity: 1 }, { opacity: 0 }], tl.exitMs, 140, offsetMs, "linear");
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

/** "VS": LETR lettering + a non-scene impact frame at the clash, or CSS lettering without LETR. Returns handles. */
function clashVs(ctx, fx, letters, midX, midY, vsSize, seed) {
  const { timeline: tl, reduced, offsetMs, startPage } = ctx;
  const L = ctx.letters, C = tl.clashMs, X = tl.exitMs;
  const handles = [];
  const anchor = el("div", "mth-vs-anchor");
  Object.assign(anchor.style, { left: px(midX - vsSize * 0.75), top: px(midY - vsSize * 0.55), width: px(vsSize * 1.5), height: px(vsSize * 1.1) });
  fx.append(anchor);
  let word = null;
  if (L?.play) {
    try {
      const opts = { space: "screen", at: { x: midX, y: midY }, parent: letters, size: vsSize, fit: "exact", mood: "impact", seed: `vs:${seed}`,
        flash: false, keepInView: false, alt: "VS", hold: reduced ? Math.max(400, tl.endMs - 350) : Math.max(400, X - C - 200), ...(reduced ? { reduced: true } : {}) };
      let contact = 0;
      try { contact = Number(L.measure?.("VS", opts)?.plan?.contactMs) || 0; } catch { contact = 0; }
      word = L.play("VS", { ...opts, startAt: reduced ? startPage : startPage + C - contact });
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
      anim(css, [{ opacity: 1 }, { opacity: 0 }], X, 160, offsetMs, "linear");
    }
  }
  const I = L?.impact;
  if (I?.play && !reduced && offsetMs < C + 200) {
    try {
      const h = I.play({ kind: "hit", magnitude: 1.2, subject: anchor, seed: `vs:${seed}`, parent: fx, tone: "hero",
        frames: [{ type: "lines", ticks: 2 }, { type: "pop", ticks: 2 }, { type: "ring", ticks: 3 }, { type: "dots", ticks: 2 }, { type: "fade", ticks: 3 }],
        hitstop: false, punch: false, figures: false, blowAt: startPage + C });
      if (h) handles.push(h);
    } catch (e) { console.warn(`${MODULE_ID} | VS impact`, e); }
  }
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
  const dim = el("div", "mth-vs-dim"), stage = el("div", "mth-vs-stage"), fx = el("div", "mth-vs-fx"), letters = el("div", "mth-vs-letters");
  root.append(dim, stage, fx, letters);
  return { dim, stage, fx, letters };
}
function panelPoly(tear, side, W, H) {
  const pts = tear.map((p) => `${px(p.x)} ${px(p.y)}`).join(", ");
  return side === "heroes" ? `polygon(0px 0px, ${pts}, 0px ${px(H)})` : `polygon(${px(W)} 0px, ${pts}, ${px(W)} ${px(H)})`;
}
function sidePanel(side, lead, tear, W, H, focusX) {
  const s = SIDE[side];
  const panel = el("div", `mth-vs-panel mth-vs-${side}`);
  panel.style.clipPath = panelPoly(tear, side, W, H);
  panel.style.setProperty("--vs-accent", safeAccent(lead?.color) || s.accent);
  panel.style.setProperty("--vs-base", s.base);
  panel.style.setProperty("--vs-ray", s.ray);
  panel.style.setProperty("--vs-dot", s.dot);
  panel.style.setProperty("--vs-dark", s.dark);
  const bg = el("div", "mth-vs-bg");
  bg.style.setProperty("--vs-fx", px(focusX));
  bg.style.setProperty("--vs-fy", px(H * 0.3));
  bg.style.setProperty("--vs-pitch", px(Math.max(7, Math.min(W, H) * 0.011)));
  panel.append(bg);
  return panel;
}

/** Full figures with names (vsNames on). */
function mountFigures(ctx, W, H, dpr, seed) {
  const { payload, timeline: tl, reduced, offsetMs } = ctx;
  const C = tl.clashMs, X = tl.exitMs;
  const sizes = nameSizes(H);
  const { dim, stage, fx, letters } = frame(ctx);
  const tear = tearPoints(W, H, seed);
  const caps = [];
  const badges = [];
  for (const side of ["heroes", "foes"]) {
    const s = SIDE[side];
    const cast = sideCast(payload.sides[side], payload.more[side]);
    const slots = sideSlots(cast.front.length, cast.back.length, side, W, H);
    const leadSlot = slots.find((q) => q.row === "front" && q.i === 0);
    const panel = sidePanel(side, cast.front[0], tear, W, H, leadSlot ? leadSlot.cx : side === "heroes" ? W * 0.25 : W * 0.75);
    const drift = el("div", "mth-vs-drift"), capLayer = el("div", "mth-vs-caps");
    panel.append(drift, capLayer);
    const rankOf = (q) => (q.row === "back" ? q.i : cast.back.length + (cast.front.length - 1 - q.i));
    for (const q of slots.slice().sort((a, b) => a.z - b.z)) {
      const card = q.row === "front" ? cast.front[q.i] : cast.back[q.i];
      if (!card) continue;
      const f = figure(picOf(ctx, card.img), q.h, side, q.row === "back", dpr);
      const wrap = el("div", `mth-vs-fig is-${q.row} is-${f.kind}`);
      wrap.style.zIndex = String(q.z);
      Object.assign(wrap.style, { left: px(q.cx - f.w / 2), top: px(q.bottom - q.h - f.padT), width: px(f.w), height: px(f.h) });
      if (card.count > 1) {                                  // a group: two darker echoes behind it, toward the outer side
        for (const e of [2, 1]) {
          const echo = document.createElement("canvas");
          echo.className = "mth-vs-echo";
          echo.width = f.canvas.width; echo.height = f.canvas.height;
          const ex = echo.getContext("2d"); ex.drawImage(f.canvas, 0, 0);
          ex.globalCompositeOperation = "source-atop"; ex.globalAlpha = 0.38 + e * 0.12; ex.fillStyle = s.dark; ex.fillRect(0, 0, echo.width, echo.height);
          echo.style.transform = `translate(${px((side === "heroes" ? -1 : 1) * f.w * 0.2 * e)}, ${px(-q.h * 0.05 * e)}) scale(${1 - 0.1 * e})`;
          wrap.append(echo);
        }
      }
      f.canvas.className = "mth-vs-pic";
      wrap.append(f.canvas);
      drift.append(wrap);
      if (!reduced) {                                        // rise: back row first, the lead last, landing before the clash
        const from = 90 + rankOf(q) * Math.min(70, 420 / Math.max(1, slots.length));
        const land = Math.max(from + 240, C - (q.row === "front" && q.i === 0 ? 70 : 130));
        anim(wrap, [{ transform: `translateY(${px(q.h * 0.55)})` }, { transform: "translateY(0px)" }], from, land - from, offsetMs);
      }
      const lead = q.row === "front" && q.i === 0;
      const cap = el("div", `mth-vs-cap mth-vs-${side} is-${q.row}${lead ? " is-lead" : ""}`);
      cap.style.fontSize = px(q.row === "back" ? sizes.back : lead ? sizes.lead : sizes.front);
      cap.style.setProperty("--vs-tilt", `${s.tilt}deg`);
      cap.append(el("span", "mth-vs-name", card.name));
      if (card.count > 1) cap.append(el("span", "mth-vs-count", `×${card.count}`));
      cap.style.maxWidth = px(q.row === "back" ? Math.max(130, W * 0.15) : Math.max(180, W * (cast.front.length === 1 ? 0.36 : 0.22)));
      capLayer.append(cap);
      caps.push({ cap, side, q });
    }
    if (cast.more > 0) { const m = moreBadge(side, cast.more, W, H, sizes); capLayer.append(m); badges.push(m); }
    if (!reduced) {
      travel(panel, side === "heroes" ? -1 : 1, W, tl, offsetMs, { dist: W * 0.62 });
      anim(drift, [{ transform: "none" }, { transform: `translateX(${px((side === "heroes" ? 1 : -1) * W * 0.012)}) scale(1.03)` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,0,.4,1)");
    }
    stage.append(panel);
  }
  const midY = H * 0.5, midX = tearX(W, H, midY);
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
    const order = want.map((v) => v.b.cap);
    [...order, ...badges].forEach((n, i) => slap(n, C + 110 + i * 55, offsetMs));
  }
  return clashVs(ctx, fx, letters, midX, midY, Math.max(90, Math.min(W * 0.2, H * 0.24)), seed);
}

/** Pictures only (vsNames off): eye strips, heroes vs foes. */
function mountStrips(ctx, W, H, dpr, seed) {
  const { payload, timeline: tl, reduced, offsetMs } = ctx;
  const C = tl.clashMs, X = tl.exitMs;
  const sizes = nameSizes(H);
  const { dim, stage, fx, letters } = frame(ctx);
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
    if (mode === "cols") holders[side] = sidePanel(side, lead, tear, W, H, side === "heroes" ? W * 0.12 : W * 0.88);
    else {
      holders[side] = el("div", `mth-vs-rowset mth-vs-${side}`);
      holders[side].style.setProperty("--vs-accent", safeAccent(lead?.color) || SIDE[side].accent);
    }
    stage.append(holders[side]);
  }
  const badges = [];
  const bw = Math.max(3, Math.min(W, H) * 0.0055);
  const over = mode === "cols" ? W * 0.06 : 0;              // cols: a band runs on under the gutter; the panel's tear cuts it
  for (const b of bands) {
    const card = cast[b.side].shown[b.i];
    const sg = b.side === "heroes" ? -1 : 1;
    const band = el("div", `mth-vs-band mth-vs-${b.side}`);
    const w = b.w + over, x = b.side === "foes" ? b.x - over : b.x;
    Object.assign(band.style, { left: px(x), top: px(b.y), width: px(w), height: px(b.h) });
    band.style.setProperty("--vs-bw", px(bw));
    band.style.setProperty("--vs-accent", safeAccent(card.color) || SIDE[b.side].accent);
    const { canvas } = bandCanvas(picOf(ctx, card.strip), picOf(ctx, card.img), w, b.h, b.side, dpr);
    canvas.className = "mth-vs-eyes";
    const push = el("div", "mth-vs-push");
    push.append(canvas);
    band.append(push, el("div", "mth-vs-tint"));
    if (card.count > 1) {
      const c = el("div", `mth-vs-count is-badge mth-vs-${b.side}`, `×${card.count}`);
      c.style.fontSize = px(Math.max(sizes.front, Math.min(sizes.lead * 1.1, b.h * 0.28)));
      c.style.setProperty("--vs-tilt", `${SIDE[b.side].tilt}deg`);
      c.style[b.side === "heroes" ? "left" : "right"] = px(Math.max(8, W * 0.018));
      c.style.bottom = px(b.h * 0.1);
      band.append(c); badges.push(c);
    }
    holders[b.side].append(band);
    if (!reduced) {
      const stagger = b.i * 70 + (b.side === "foes" ? 35 : 0);
      travel(band, sg, W, tl, offsetMs, { land: Math.min(C - 100, Math.max(tl.enterMs - 120, 1) + stagger), out: X + b.i * 45, dist: W * 1.02 });
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.075)" }], 0, tl.endMs, offsetMs, "cubic-bezier(.25,.1,.25,1)");
    }
  }
  let midX = W / 2, midY = H / 2;
  if (mode === "rows") {
    const lastH = bands.filter((b) => b.side === "heroes").at(-1), firstF = bands.find((b) => b.side === "foes");
    if (lastH && firstF) midY = (lastH.y + lastH.h + firstF.y) / 2;
    if (lastH && firstF) {                                   // the clash line between them: ink with speed streaks, struck open at the clash
      const zone = el("div", "mth-vs-clashband");
      const top = lastH.y + lastH.h, hh = Math.max(4, firstF.y - top);
      Object.assign(zone.style, { top: px(top + hh * 0.12), height: px(hh * 0.76) });
      stage.prepend(zone);
      if (!reduced) anim(zone, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], C - 30, 160, offsetMs);
    }
  } else {
    midY = H * 0.5; midX = tearX(W, H, midY);
    gutter(stage, tear, W, H, tl, offsetMs, reduced, midX, midY);
    if (!reduced) for (const side of ["heroes", "foes"]) anim(holders[side], [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
  }
  for (const side of ["heroes", "foes"]) {
    if (cast[side].more <= 0) continue;
    const m = moreBadge(side, cast[side].more, W, H, sizes);
    if (mode === "rows") { m.style.top = side === "heroes" ? px(H * 0.03) : ""; if (side === "foes") m.style.bottom = px(H * 0.03); }
    stage.append(m); badges.push(m);
  }
  dimIn(dim, tl, offsetMs, reduced);
  if (!reduced) { shake(stage, W, H, tl, offsetMs); badges.forEach((n, i) => slap(n, C + 110 + i * 55, offsetMs)); }
  const vsSize = mode === "rows" ? Math.max(80, Math.min(W * 0.15, H * 0.2)) : Math.max(90, Math.min(W * 0.18, H * 0.22));
  return clashVs(ctx, fx, letters, midX, midY, vsSize, seed);
}

const idle = () => new Promise((r) => (globalThis.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 100 }) : setTimeout(r, 16)));
/** Bake ahead (the lead between the GM's start and the first frame): the same figures / face profiles the mount will
 *  ask for, one per idle slot, so the first frame does not pay for them (cold: ~7 ms a figure). */
async function prepare(payload, { warm, startPage = Infinity } = {}) {
  const late = () => performance.now() > startPage - 250;  // a cold bake can take ~100 ms on a slow seat: never bake into the start, the mount bakes what is left
  const W = document.documentElement.clientWidth || innerWidth, H = document.documentElement.clientHeight || innerHeight;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const load = async (url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : await warm(url));
  if (!payload?.sides) return;
  try { globalThis.MoinenLetters?.measure?.("VS", { space: "screen", size: Math.max(90, Math.min(W * 0.2, H * 0.24)), fit: "exact", mood: "impact" }); } catch { /* warm only */ }
  for (const side of ["heroes", "foes"]) {
    if (showNames()) {
      const cast = sideCast(payload.sides[side], payload.more?.[side]);
      for (const q of sideSlots(cast.front.length, cast.back.length, side, W, H)) {
        const card = q.row === "front" ? cast.front[q.i] : cast.back[q.i];
        const pic = await load(card?.img);
        if (!pic) continue;
        await idle();
        if (late()) return;
        figure(pic, q.h, side, q.row === "back", dpr);
      }
    } else {
      for (const card of payload.sides[side].slice(0, STRIP_MAX.cols)) {
        if (card.strip) { await load(card.strip); continue; }
        const pic = await load(card.img);
        if (pic) { await idle(); if (late()) return; profile(pic); }
      }
    }
  }
}

export const comicVs = {
  id: "comic-vs",
  prepare,
  timeline: (payload, { tableMs, reduced }) => vsBeats(tableMs, reduced),
  mount(ctx) {
    const { root } = ctx;
    const W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const seed = String(ctx.payload?.id ?? root.dataset.show ?? "vs");
    const handles = showNames() ? mountFigures(ctx, W, H, dpr, seed) : mountStrips(ctx, W, H, dpr, seed);
    return { destroy() { for (const h of handles) { try { h.stop?.(); } catch { /* gone */ } } } };
  }
};
