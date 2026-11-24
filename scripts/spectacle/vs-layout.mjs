// VS look, the pure part (plan dev/vs-screen-plan.md §3.5, §7 phase 2): who is drawn and where, the "+N" count, the
// torn gutter between the two panels and the beats. No DOM, no Foundry: dev/test-spectacle.mjs runs it in node.
//
// Composition: two full-bleed comic panels, heroes left and foes right, cut by a slanted torn gutter. Each side shows
// up to FRONT figures standing at the bottom edge (cropped by it, the lead the biggest and nearest the gutter) and up to
// BACK smaller figures behind them; every card past that goes into the side's "+N" (counting each card's ×N), so the
// headcount on screen plus "+N" is always the side's whole headcount.
import { headcount } from "./cast-pure.mjs";

export const VS_ROWS = Object.freeze({ front: 3, back: 5 });
/** Gutter: x share of the width at the top and at the bottom (a "/" slash: the foes get the wider bottom). */
export const TEAR = Object.freeze({ top: 0.535, bottom: 0.465, teeth: 11, jag: 0.013 });

/** Seeded 0..1 numbers (mulberry32) from a string: the same seed gives the same gutter on every seat. */
export function rng(seed) {
  let h = 1779033703;
  for (const ch of String(seed ?? "")) h = Math.imul(h ^ ch.charCodeAt(0), 3432918353), h = (h << 13) | (h >>> 19);
  let a = h >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** The gutter's centre line in px, top to bottom: [{x, y}], zig-zag teeth around the straight slash. */
export function tearPoints(W, H, seed = "") {
  const r = rng(`tear:${seed}`), n = TEAR.teeth, pts = [];
  for (let i = 0; i <= n; i++) {
    const v = i / n, base = (TEAR.top + (TEAR.bottom - TEAR.top) * v) * W;
    const j = i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * (0.55 + 0.45 * r()) * TEAR.jag * W;
    pts.push({ x: base + j, y: v * H });
  }
  return pts;
}
/** x of the straight slash at height y (the teeth stay within TEAR.jag of it). */
export const tearX = (W, H, y) => (TEAR.top + (TEAR.bottom - TEAR.top) * Math.min(1, Math.max(0, y / H))) * W;

/** Split one side: the cards drawn in the front and back rows, and "+N" = every character left out. */
export function sideCast(cards, more = 0) {
  const list = Array.isArray(cards) ? cards : [];
  const max = VS_ROWS.front + VS_ROWS.back;
  const shown = list.slice(0, max);
  return {
    front: shown.slice(0, Math.min(VS_ROWS.front, shown.length)),
    back: shown.slice(VS_ROWS.front),
    more: Math.max(0, Math.round(Number(more) || 0)) + headcount(list.slice(max))
  };
}

const FRONT_H = { 1: [1.08], 2: [0.9, 0.77], 3: [0.88, 0.74, 0.7] };
const FRONT_U = { 1: [0.57], 2: [0.67, 0.27], 3: [0.72, 0.43, 0.16] };

/**
 * Figure slots of one side in px: [{ row, i, cx, bottom, h, z, solo }] (cx = the figure's centre; bottom = where the
 * picture's lower edge sits, below the screen for the front row so the edge crops it). `u` runs from the side's outer
 * edge (0) to the gutter (1); the right side is the mirror image. The lead (i 0 of the front row) is the biggest, the
 * nearest the gutter and on top.
 */
export function sideSlots(nFront, nBack, side, W, H) {
  const out = [];
  const wSide = side === "heroes" ? tearX(W, H, H) : W - tearX(W, H, H);
  const xOf = (u) => (side === "heroes" ? u * wSide : W - u * wSide);
  const solo = nFront === 1 && nBack === 0;
  const fh = FRONT_H[nFront] ?? [], fu = FRONT_U[nFront] ?? [];
  for (let i = 0; i < nFront; i++) {
    const h = (solo ? 1.08 : fh[i]) * H;
    out.push({ row: "front", i, cx: xOf(fu[i]), bottom: H + h * (solo ? 0.12 : 0.07), h, z: 20 - i, solo });
  }
  if (nBack > 0) {
    const h = (nBack <= 2 ? 0.56 : nBack <= 3 ? 0.5 : 0.44) * H;
    for (let i = 0; i < nBack; i++) {
      const u = nBack === 1 ? 0.42 : 0.08 + (0.84 * i) / (nBack - 1);
      // back row stands higher (further away) and alternates a little up / down so heads do not form one line
      out.push({ row: "back", i, cx: xOf(u), bottom: H * (0.77 - (i % 2) * 0.035), h, z: 1 + i, solo: false });
    }
  }
  return out;
}

/** The look's beats on the shared clock (normalised by the framework afterwards). */
export function vsBeats(tableMs, reduced = false) {
  const T = Math.max(0, Number(tableMs) || 0);
  const clashMs = Math.min(950, T * 0.3);
  const exitMs = reduced ? T : Math.max(clashMs, T - 460);
  return { enterMs: reduced ? 0 : Math.min(430, clashMs), clashMs, exitMs, endMs: T };
}

/** Name sizes in CSS px from the window height: lead, other front, back, "+N" (DoD: >= 26 / 20 px at 768 high). */
export function nameSizes(H) {
  const k = Math.max(0, Number(H) || 0);
  return { lead: Math.max(30, Math.min(104, k * 0.05)), front: Math.max(26, Math.min(80, k * 0.038)), back: Math.max(20, Math.min(58, k * 0.028)), more: Math.max(24, Math.min(110, k * 0.052)) };
}

/** Saturated red (the LETR guard's measure: R / (R + G + B) >= 0.7) is not allowed to fill a panel: mix it toward
 *  paper until it is under. Returns "#rrggbb" or "" for no colour. */
export function safeAccent(hex) {
  if (typeof hex !== "string" || !/^#[0-9a-f]{6}$/i.test(hex)) return "";
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let k = 0; k < 12 && r / Math.max(1, r + g + b) >= 0.66; k++) { r += (255 - r) * 0.18; g += (255 - g) * 0.18; b += (255 - b) * 0.18; }
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
}

/** Captions: shift each box up until it overlaps no box placed before it, then keep it inside the window.
 *  boxes [{ x, y, w, h }] (x, y = top-left, wanted place) -> same boxes, moved. Order = priority (lead first). */
export function settleBoxes(boxes, W, H, pad = 4) {
  const placed = [];
  for (const b of boxes) {
    let { x, y } = b;
    x = Math.min(W - b.w - pad, Math.max(pad, x));
    y = Math.min(H - b.h - pad, Math.max(pad, y));
    for (let k = 0; k < 40; k++) {
      const hit = placed.find((p) => x < p.x + p.w + pad && p.x < x + b.w + pad && y < p.y + p.h + pad && p.y < y + b.h + pad);
      if (!hit) break;
      y = hit.y - b.h - pad;
      if (y < pad) { y = Math.min(H - b.h - pad, hit.y + hit.h + pad); x = Math.min(W - b.w - pad, x + 6); }
    }
    placed.push({ ...b, x, y });
  }
  return placed;
}

/* ---------------- the no-names VS: eye strips ---------------- */
// Pictures only (world setting vsNames off): every character is a wide band of its eyes (art.vsStrip, else a band cut
// round the face from its picture). A small fight (at most two a side) stacks full-width bands, heroes above and foes
// below the clash line; a bigger one puts two columns of bands either side of the torn gutter.
export const STRIP_MAX = Object.freeze({ rows: 2, cols: 5 });
export const stripMode = (nHeroes, nFoes) => (nHeroes <= 2 && nFoes <= 2 ? "rows" : "cols");

/** Split one side for strips: the bands drawn and "+N" (every character left out, ×N counted). */
export function stripCast(cards, more = 0, mode = "cols") {
  const list = Array.isArray(cards) ? cards : [];
  const max = STRIP_MAX[mode] ?? STRIP_MAX.cols;
  return { shown: list.slice(0, max), more: Math.max(0, Math.round(Number(more) || 0)) + headcount(list.slice(max)) };
}

/**
 * Band rectangles in px: [{ side, i, x, y, w, h, inner }] (inner = the x of the band's edge on the gutter side at its
 * top and bottom, for the slanted cut in "cols"). rows: full width, heroes stacked above the clash band, foes below;
 * cols: heroes left of the gutter, foes right, centred vertically.
 */
export function stripBands(nH, nF, mode, W, H) {
  const out = [];
  const gap = Math.max(6, Math.min(W, H) * 0.011);
  if (mode === "rows") {
    const clash = H * 0.13;
    const n = Math.max(1, nH + nF);
    const bh = Math.min(W / 4.2, (H - clash - gap * (n + 1)) / n);
    const stackH = bh * n + gap * Math.max(0, n - 1) + clash;
    let y = (H - stackH) / 2;
    for (let i = 0; i < nH; i++) { out.push({ side: "heroes", i, x: 0, y, w: W, h: bh, inner: null }); y += bh + gap; }
    y += clash - gap;
    for (let i = 0; i < nF; i++) { out.push({ side: "foes", i, x: 0, y, w: W, h: bh, inner: null }); y += bh + gap; }
    return out;
  }
  for (const [side, n] of [["heroes", nH], ["foes", nF]]) {
    if (!n) continue;
    const colW = side === "heroes" ? tearX(W, H, H / 2) - gap * 1.6 : W - tearX(W, H, H / 2) - gap * 1.6;
    const bh = Math.min((H - gap * (n + 1)) / n, colW / 2.6);
    let y = (H - (bh * n + gap * (n - 1))) / 2;
    for (let i = 0; i < n; i++) {
      const top = tearX(W, H, y), bot = tearX(W, H, y + bh);
      const x = side === "heroes" ? 0 : W - colW;
      out.push({ side, i, x, y, w: colW, h: bh, inner: side === "heroes" ? { top: top - gap * 1.6, bottom: bot - gap * 1.6 } : { top: top + gap * 1.6, bottom: bot + gap * 1.6 } });
      y += bh + gap;
    }
  }
  return out;
}

/**
 * Where to cut a band round the face from a picture without a strip, from its alpha profile (pure: the look measures
 * the picture). p = { w, h, alpha, top, bottom, left, right, footW } in source px (bounding box of the opaque part,
 * footW = the opaque share of its lowest row). Returns { sx, sy, sw, sh } with sw : sh = ratio (or the widest the
 * picture allows). headX (optional) = the middle of the topmost opaque rows (the head of a leaning figure).
 * A whole standing figure (feet, no straight cut): the eyes about a twelfth down, the band three heads wide; a cut-out
 * bust: about an eighth down (never past 0.24 of its width); a full frame (no alpha): about a fifth down.
 */
export function faceBand(p, ratio = 4) {
  const bw = Math.max(1, p.right - p.left), bh = Math.max(1, p.bottom - p.top);
  const whole = p.alpha && p.footW < 0.3 && bh / bw > 1.1;
  let cy, sw;
  if (whole) { const head = bh / 7.5; cy = p.top + head * 0.62; sw = Math.min(bw, head * 3.4); }
  else if (p.alpha) { cy = p.top + Math.min(bh * 0.125, bw * 0.24); sw = bw * 0.85; }
  else { cy = p.top + bh * 0.21; sw = bw; }
  const sh = sw / ratio;
  const cx = Number.isFinite(p.headX) ? p.headX : p.left + bw / 2;
  let sx = cx - sw / 2, sy = cy - sh / 2;
  sx = Math.max(0, Math.min(p.w - sw, sx)); sy = Math.max(0, Math.min(p.h - sh, sy));
  return { sx, sy, sw: Math.min(sw, p.w), sh: Math.min(sh, p.h) };
}
