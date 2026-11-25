// VS look, the pure part (plan dev/vs-screen-plan.md §3.5, §7 phase 2): who is drawn and where, the "+N" count, the
// torn gutter between the two panels and the beats. No DOM, no Foundry: dev/test-spectacle.mjs runs it in node.
//
// Composition: two full-bleed comic panels, heroes left and foes right, cut by a slanted torn gutter. Each side shows
// up to FRONT figures standing at the bottom edge (cropped by it, the lead the biggest and nearest the gutter) and up to
// BACK smaller figures behind them; every card past that goes into the side's "+N" (counting each card's ×N), so the
// headcount on screen plus "+N" is always the side's whole headcount.
import { headcount, cleanEyeRect } from "./cast-pure.mjs";
import { LENGTH } from "./show-state.mjs";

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

/* Crowd tier (a side with CROWD.from cards or more; user feedback 2026-11-25 "with many characters it's crowded, use
   the space higher up"): the side keeps its front row of up to three standing figures, smaller, at the bottom, and
   everyone else moves into a ROSTER of inset comic panels across the top of the side (rows x cols, filled from the
   outer edge), one character per panel with its name on a caption inside it. When the side has more than fits, the
   roster's last panel is the "+N" (no corner badge on a crowd side). A side with at most three cards is drawn exactly
   as before (the approved 1v1 / 2v3 look). */
export const CROWD = Object.freeze({ from: 4, front: 3, cols: 3, rows: 2 });
/** Does a side of n cards use the crowd tier? */
export const isCrowd = (n) => n >= CROWD.from;

/** Split one side: the cards drawn in the front row and in the back row (the stage) / the roster (a crowd), and "+N" =
 *  every character left out. crowd: true when the side uses the roster; plus: true when its last panel is the "+N". */
export function sideCast(cards, more = 0) {
  const list = Array.isArray(cards) ? cards : [];
  const extra = Math.max(0, Math.round(Number(more) || 0));
  if (isCrowd(list.length)) {
    const rest = list.slice(CROWD.front), cells = CROWD.cols * CROWD.rows;
    const over = extra > 0 || rest.length > cells;
    const back = rest.slice(0, over ? cells - 1 : cells);
    const n = extra + headcount(rest.slice(back.length));
    return { front: list.slice(0, CROWD.front), back, more: n, crowd: true, plus: n > 0 };
  }
  const max = VS_ROWS.front + VS_ROWS.back;
  const shown = list.slice(0, max);
  return {
    front: shown.slice(0, Math.min(VS_ROWS.front, shown.length)),
    back: shown.slice(VS_ROWS.front),
    more: extra + headcount(list.slice(max)),
    crowd: false, plus: false
  };
}

const FRONT_H = { 1: [1.08], 2: [0.9, 0.77], 3: [0.88, 0.74, 0.7] };
const FRONT_U = { 1: [0.57], 2: [0.67, 0.27], 3: [0.72, 0.43, 0.16] };
/** Crowd front row: heights relative to the lead, spread a little wider than the stage so the smaller figures part. */
const CROWD_H = { 1: [1], 2: [1, 0.88], 3: [1, 0.88, 0.84] };
const CROWD_U = { 1: [0.6], 2: [0.66, 0.26], 3: [0.68, 0.41, 0.14] };

/** The roster's frame: top margin, gap between panels, rows, panel height (at most: rosterCells may make it lower in a
 *  narrow window) and its lowest edge (all px). m = panels on the side (cards + the "+N" panel). */
export function rosterFrame(m, H) {
  const rows = m > CROWD.cols ? 2 : 1;
  const top = Math.max(8, H * 0.035), gap = Math.max(8, H * 0.016);
  const band = H * (rows === 1 ? 0.235 : 0.4);
  const cellH = (band - gap * (rows - 1)) / rows;
  return { rows, top, gap, cellH, bottom: top + band };
}

/**
 * The roster's panels of one side in px: [{ i, r, c, x, y, w, h }] (x, y = top-left), m panels in up to CROWD.rows rows
 * of CROWD.cols columns, the first row holding the odd one, filled from the side's outer edge; every panel stays clear of
 * the torn gutter (its slash, its teeth and a margin).
 */
export function rosterCells(m, side, W, H) {
  if (m <= 0) return [];
  const f = rosterFrame(m, H);
  const pad = Math.max(10, W * 0.012), clear = TEAR.jag * W + Math.max(14, Math.min(W, H) * 0.03);
  const perRow = f.rows === 1 ? [m] : [Math.ceil(m / 2), Math.floor(m / 2)];
  let avail = Infinity;
  for (let r = 0; r < f.rows; r++) {
    const y0 = f.top + r * (f.cellH + f.gap), y1 = y0 + f.cellH;
    const a = side === "heroes" ? Math.min(tearX(W, H, y0), tearX(W, H, y1)) - clear - pad : W - Math.max(tearX(W, H, y0), tearX(W, H, y1)) - clear - pad;
    avail = Math.min(avail, a);
  }
  const cellW = (avail - f.gap * (CROWD.cols - 1)) / CROWD.cols;
  const cellH = Math.min(f.cellH, cellW / 0.8);     // a narrow window: no panel taller than wide-ish
  const out = [];
  let i = 0;
  perRow.forEach((n, r) => {
    for (let c = 0; c < n; c++, i++) {
      const y = f.top + r * (cellH + f.gap);
      const x = side === "heroes" ? pad + c * (cellW + f.gap) : W - pad - (c + 1) * cellW - c * f.gap;
      out.push({ i, r, c, x, y, w: cellW, h: cellH });
    }
  });
  return out;
}

/**
 * Figure slots of one side in px: [{ row, i, cx, bottom, h, z, solo }] (cx = the figure's centre; bottom = where the
 * picture's lower edge sits, below the screen for the front row so the edge crops it). `u` runs from the side's outer
 * edge (0) to the gutter (1); the right side is the mirror image. The lead (i 0 of the front row) is the biggest, the
 * nearest the gutter and on top.
 * nBack > 0 = the crowd tier: the front row shrinks so its heads start under the roster, and each back slot is a roster
 * panel ({ row: "back", cell: { x, y, w, h }, h = the panel's height, bottom = its lower edge }). plus = one more panel
 * for the "+N" ({ row: "more" }; not counted in nBack).
 */
export function sideSlots(nFront, nBack, side, W, H, { plus = false } = {}) {
  const out = [];
  const wSide = side === "heroes" ? tearX(W, H, H) : W - tearX(W, H, H);
  const xOf = (u) => (side === "heroes" ? u * wSide : W - u * wSide);
  if (nBack > 0 || plus) {
    const m = nBack + (plus ? 1 : 0), cells = rosterCells(m, side, W, H);
    const frontTop = Math.max(...cells.map((c) => c.y + c.h)) + H * 0.035;
    const lead = (H - frontTop) / 0.93;             // the lead's head just under the roster, its feet cut by the edge
    const fh = CROWD_H[nFront] ?? [], fu = CROWD_U[nFront] ?? [];
    for (let i = 0; i < nFront; i++) {
      const h = lead * fh[i];
      out.push({ row: "front", i, cx: xOf(fu[i]), bottom: H + h * 0.07, h, z: 20 - i, solo: false });
    }
    for (const cell of cells) {
      const row = cell.i < nBack ? "back" : "more";
      out.push({ row, i: row === "back" ? cell.i : 0, cx: cell.x + cell.w / 2, bottom: cell.y + cell.h, h: cell.h, z: 1 + cell.i, solo: false, cell });
    }
    return out;
  }
  const solo = nFront === 1;
  const fh = FRONT_H[nFront] ?? [], fu = FRONT_U[nFront] ?? [];
  for (let i = 0; i < nFront; i++) {
    const h = (solo ? 1.08 : fh[i]) * H;
    out.push({ row: "front", i, cx: xOf(fu[i]), bottom: H + h * (solo ? 0.12 : 0.07), h, z: 20 - i, solo });
  }
  return out;
}

/**
 * How a picture fills a roster panel (pure: the look measures the picture). kind "cut" | "frame" | "sil"; p = the alpha
 * profile (faceBand's) for a cut-out. Returns { h, top, headU } : the figure's height and the y of its top edge, both
 * as shares of the panel's height, and headU = the x of the head as a share of the figure's width (null = its middle).
 * A whole standing figure is zoomed to head and chest; a bust to head and shoulders; a full frame to its upper part.
 */
export function cellFit(kind, p = null, cellW = 0, cellH = 1) {
  if (kind === "cut" && p) {
    const bw = Math.max(1, p.right - p.left), bh = Math.max(1, p.bottom - p.top);
    const whole = p.footW < 0.3 && bh / bw > 1.1;
    const headU = Number.isFinite(p.headX) && p.w ? p.headX / p.w : null;
    // live 2026-11-25: at 2.7 a big-haired or hunched figure (Dupli-Kate) showed hair and lost its face under the caption
    return whole ? { h: 2.35, top: 0.06, headU } : { h: 1.32, top: 0.08, headU };
  }
  if (kind === "frame") return { h: Math.max(1.25, cellW / Math.max(1, cellH) / 0.78), top: -0.04, headU: null };
  return { h: 1.25, top: 0.04, headU: null };
}

/** Where a length sits in its settable range: 0 at the shortest, 1 at the longest (clamped). */
export const lengthShare = (kind, tableMs) => { const L = LENGTH[kind] ?? LENGTH.vs; return Math.min(1, Math.max(0, ((Number(tableMs) || 0) - L.min) / (L.max - L.min))); };

/** The look's beats on the shared clock (normalised by the framework afterwards). A longer show is not a longer still:
 *  the entrance and the exit grow with it (paced, more deliberate), the clash stays early (the hit is what the table
 *  waits for), and the hold is filled by the surges (vsSurges) over a slow camera push. */
export function vsBeats(tableMs, reduced = false) {
  const T = Math.max(0, Number(tableMs) || 0);
  const k = lengthShare("vs", T);
  const clashMs = Math.min(950 + 350 * k, T * 0.3);
  const exitMs = reduced ? T : Math.max(clashMs, T - (460 + 340 * k));
  return { enterMs: reduced ? 0 : Math.min(430 + 220 * k, clashMs), clashMs, exitMs, endMs: T };
}

/** The hold's surges: a side lunges into the other's panel across the gutter and settles back, "VS" kicks with it.
 *  ms = one surge, gap = the least time a surge needs (so they never run together), after = calm after the clash (the
 *  captions land first), before = calm before the exit, max = most surges in one hold. */
export const SURGE = Object.freeze({ ms: 520, peak: 90, gap: 1800, after: 900, before: 700, max: 3 });
/**
 * The surges of a normalised VS timeline: [{ at, side: "heroes" | "foes" | "both" }] (ms of the show). None in the
 * static version or when the hold is too short; one = both sides clash again; two = heroes, then foes answer; three =
 * heroes, foes, both. Spread evenly between the captions and the exit.
 */
export function vsSurges(tl) {
  if (!tl || tl.reduced) return [];
  const a = tl.clashMs + SURGE.after, b = tl.exitMs - SURGE.before - SURGE.ms;
  const room = b - a;
  const n = Math.min(SURGE.max, Math.max(0, Math.floor((room + SURGE.ms) / SURGE.gap)));
  if (!n) return [];
  const sides = n === 1 ? ["both"] : n === 2 ? ["heroes", "foes"] : ["heroes", "foes", "both"];
  return sides.map((side, i) => ({ at: Math.round(a + (room * (i + 0.5)) / n), side }));
}

/** Name sizes in CSS px from the window height: lead, other front, back, "+N" (DoD: >= 26 / 20 px at 768 high). */
export function nameSizes(H) {
  const k = Math.max(0, Number(H) || 0);
  return { lead: Math.max(30, Math.min(104, k * 0.05)), front: Math.max(26, Math.min(80, k * 0.038)), back: Math.max(20, Math.min(58, k * 0.028)), more: Math.max(24, Math.min(110, k * 0.052)) };
}

/** A roster panel's name size: the back row's size, smaller only when a narrow window makes the panel narrow (never
 *  under the 20 px floor). */
export const cellNameSize = (cell, H) => Math.max(20, Math.min(nameSizes(H).back, cell.w / 7));

/** A roster panel's caption: the name (and its ×N) in at most CAP_CELL.lines lines on the caption's width (the panel's
 *  CAP_CELL.w), so a long name never climbs over the face (live 2026-11-25: four-line captions hid the whole panel).
 *  The size shrinks from cellNameSize toward the floor until the estimate fits (CAP_CELL.em = the caption font's
 *  width a character in em, measured live on the module's Titles face: 0.36-0.44 with the spaces, rounded up); a name
 *  still too long at the floor is cut with an ellipsis by the caption's line clamp (spectacle.css). Returns px. */
export const CAP_CELL = Object.freeze({ w: 0.9, lines: 2, em: 0.46, pad: 0.95, slack: 1.1, floor: 20 });
export function cellCaptionSize(name, count, cell, H) {
  const base = cellNameSize(cell, H);
  const text = String(name ?? "").trim();
  const words = text.split(/\s+/).filter(Boolean);
  const tail = count > 1 ? String(Math.round(count)).length + 1.6 : 0;          // "×N" and its gap, in capitals
  const longest = Math.max(1, ...words.map((w) => w.length)) + (words.length <= 1 ? tail : 0);
  const chars = text.length + tail;
  const avail = cell.w * CAP_CELL.w;
  const oneWord = avail / (longest * CAP_CELL.em + CAP_CELL.pad);
  const lines = (CAP_CELL.lines * avail) / (chars * CAP_CELL.em * CAP_CELL.slack + CAP_CELL.lines * CAP_CELL.pad);
  return Math.max(Math.min(base, CAP_CELL.floor), Math.min(base, oneWord, lines));
}

/** A caption's lines for a name at a font size on a width (the CAP_CELL estimate; the "×N" counted), at least 1. */
export function capLines(name, count, font, maxW) {
  const chars = String(name ?? "").trim().length + (count > 1 ? String(Math.round(count)).length + 1.6 : 0);
  const room = Math.max(1, maxW - CAP_CELL.pad * font);
  return Math.max(1, Math.ceil((chars * CAP_CELL.em * CAP_CELL.slack * font) / room));
}
/** The front lead's caption width (px): a solo lead, the stage, and a crowd side (wider: a one-line name keeps "VS"
 *  room in the crowd tier, where it stands low). */
export const leadCapWidth = (W, nFront, crowd) => Math.max(180, W * (nFront === 1 ? 0.36 : crowd ? 0.3 : 0.22));

/** "VS" in the crowd tier: at least VS_CROWD.y down (clear of the rosters), its lettering (VS_CROWD.up / .down of its
 *  size above / below its middle, measured live: the slanted, shadowed word reaches further down) below both front
 *  leads' chins (live 2026-11-25 at 1280x1024 the S covered the foe lead's face at 62 %) and above the leads' captions
 *  at the foot (their lines estimated from the names: capLines). When a window has no room for both, the word shrinks
 *  (to VS_CROWD.minSize at most) before it covers either. size = the word's size; chinOf(side, slot, card) = the y (px)
 *  of that lead's chin (the look measures its picture: picChin), else VS_CROWD.face of the slot down.
 *  Returns { y: the word's middle (px), size }. */
export const VS_CROWD = Object.freeze({ y: 0.62, face: 0.2, up: 0.75, down: 0.82, capPad: 0.6, minSize: 0.8 });
export function crowdVsPlace(sides, more, W, H, size, chinOf = null) {
  let chin = 0, capH = 0;
  const font = nameSizes(H).lead;
  for (const side of ["heroes", "foes"]) {
    const cast = sideCast(sides?.[side], more?.[side]);
    const lead = sideSlots(cast.front.length, cast.back.length, side, W, H, { plus: cast.plus }).find((q) => q.row === "front" && q.i === 0);
    if (!lead) continue;
    const y = chinOf?.(side, lead, cast.front[0]);
    chin = Math.max(chin, Number.isFinite(y) ? y : lead.bottom - lead.h + lead.h * VS_CROWD.face);
    const card = cast.front[0];
    capH = Math.max(capH, (capLines(card?.name, card?.count, font, leadCapWidth(W, cast.front.length, cast.crowd)) + VS_CROWD.capPad) * font);
  }
  const capTop = H - capH - H * 0.04;
  const { up, down } = VS_CROWD;
  const s = chin + size * up <= capTop - size * down ? size : Math.max(size * VS_CROWD.minSize, (capTop - chin) / (up + down));
  return { y: Math.max(H * VS_CROWD.y, Math.min(chin + s * up, capTop - s * down)), size: s };
}

/** The chin of a cut-out figure in its picture, from the alpha profile (pure; px from the opaque top): a whole standing
 *  figure's head is its top fifth (a hunched or leaning one's bigger than 1/7.5), a bust's chin about half a head under
 *  its eyes (faceBand's measures). null for a picture without alpha. */
export function picChin(p) {
  if (!p?.alpha) return null;
  const bw = Math.max(1, p.right - p.left), bh = Math.max(1, p.bottom - p.top);
  const whole = p.footW < 0.3 && bh / bw > 1.1;
  return whole ? bh * 0.2 : Math.min(bh * 0.15, bw * 0.27) + Math.min(bw * 0.44, bh * 0.3) * 0.55;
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
// Pictures only (world setting vsNames off): every character is a wide band of its eyes (art.vsStrip, else the GM's
// manual eye frame on its picture, else the default mystery eyes: bandSource). A small fight (at most two a side) stacks full-width bands, heroes above and foes
// below the clash line; a bigger one puts two columns of bands either side of the torn gutter.
// Eyes only, at every count and window (user 2026-11-25: "paski oczu", never the whole head, 1v1 above all): no band is
// ever taller than its width / STRIP_EYES.ratio (the strip's own 4 : 1, expr/strip.mjs STRIP_RATIO), so a strip is never
// cut narrower than the band it was made as and a face band never reaches the forehead or chin. A side with few
// characters does not grow its bands to fill the column: the side's comic panel (rays, halftone) shows round them.
/** Eye strips: ratio = the least width : height of a band (and of what is cut into it); band = the eye band's height in
 *  heads, for a band cut from a picture (brows to just under the eyes). */
export const STRIP_EYES = Object.freeze({ ratio: 4, band: 0.42 });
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
    const bh = Math.min(W / (STRIP_EYES.ratio * 1.05), (H - clash - gap * (n + 1)) / n);
    const stackH = bh * n + gap * Math.max(0, n - 1) + clash;
    let y = (H - stackH) / 2;
    for (let i = 0; i < nH; i++) { out.push({ side: "heroes", i, x: 0, y, w: W, h: bh, inner: null }); y += bh + gap; }
    y += clash - gap;
    for (let i = 0; i < nF; i++) { out.push({ side: "foes", i, x: 0, y, w: W, h: bh, inner: null }); y += bh + gap; }
    return out;
  }
  // cols: heroes left of the gutter, foes right. ONE band height for the whole screen (user 2026-11-25 "dalej są różne
  // wysokości chyba tych oczu": every band reads as one set, the eye line in the middle of each, the eyes at one scale),
  // so no taller lead band: the height is the least either side allows (its column's height, colW / STRIP_EYES.ratio).
  // A crowd (STRIP_CROWD.from bands on a side) parts its bands a little more, on both sides alike.
  const g = Math.max(nH, nF) >= STRIP_CROWD.from ? gap * STRIP_CROWD.gap : gap;
  const colOf = (side) => (side === "heroes" ? tearX(W, H, H / 2) - gap * 1.6 : W - tearX(W, H, H / 2) - gap * 1.6);
  let bh = Infinity;
  for (const [side, n] of [["heroes", nH], ["foes", nF]]) if (n) bh = Math.min(bh, (H - g * (n + 1)) / n, colOf(side) / STRIP_EYES.ratio);
  for (const [side, n] of [["heroes", nH], ["foes", nF]]) {
    if (!n) continue;
    const colW = colOf(side);
    let y = (H - (bh * n + g * (n - 1))) / 2;
    for (let i = 0; i < n; i++) {
      const top = tearX(W, H, y), bot = tearX(W, H, y + bh);
      const x = side === "heroes" ? 0 : W - colW;
      out.push({ side, i, x, y, w: colW, h: bh, inner: side === "heroes" ? { top: top - gap * 1.6, bottom: bot - gap * 1.6 } : { top: top + gap * 1.6, bottom: bot + gap * 1.6 } });
      y += bh + g;
    }
  }
  return out;
}
/** Eye strips, crowd tier: from how many bands on a side the gaps grow, and by how much (no taller lead band since
 *  2026-11-25: every band on a screen is one height). */
export const STRIP_CROWD = Object.freeze({ from: 4, gap: 1.6 });

/* ---------------- what fills a band: generated strip > manual eye frame > the default "mystery eyes" ---------------- */
// User 2026-11-25: one consistent set. The eye line is the middle of every band and the eyes sit where a generated strip
// has them (EYE_GUIDE, measured on the module's strips: eyes about 0.35 and 0.65 across, each about a sixth of the width).
// The manual frame (art.vsEyes, set in the workshop on the card's picture) is drawn the same way as a strip: its width
// fills the band's width, cut round its middle. A character with neither gets the procedural default (no guess from the
// outline any more: faceBand only seeds the workshop frame's first suggestion).
/** Where a generated strip has its eyes (shares of a 4 : 1 strip): the eye line y, each eye's centre x and width. */
export const EYE_GUIDE = Object.freeze({ y: 0.5, left: 0.35, right: 0.65, w: 0.17, h: 0.26 });
/** A strip picture is a band (a generated / cut strip) from this width : height; under it (a portrait set by hand as
 *  the strip) it is not used. */
export const STRIP_BAND_MIN = 2.5;

/**
 * What fills a band, in order: the generated strip (a band-shaped picture), the manual eye frame cut from the card's
 * picture, else the default. strip / pic = the loaded pictures' sizes ({ w, h } | null), eyes = the card's frame.
 * Returns { from: "strip" | "frame" | "default" }.
 */
export function bandSource({ strip = null, pic = null, eyes = null } = {}) {
  if (strip && strip.w > 0 && strip.h > 0 && strip.w / strip.h >= STRIP_BAND_MIN) return { from: "strip" };
  if (pic && pic.w > 0 && pic.h > 0 && cleanEyeRect(eyes)) return { from: "frame" };
  return { from: "default" };
}

/**
 * The source rectangle (px) that fills a band of width : height `ratio` (>= STRIP_EYES.ratio): `box` (px { x, y, w, h }:
 * a whole strip, or a frame on its picture) keeps its width and middle, its height is cut to the band's ratio; a box
 * too short for that keeps its height and is narrowed round its middle (never taller than the box: eyes only). Clamped
 * inside the picture (imgW x imgH).
 */
export function bandCut(box, ratio, imgW = Infinity, imgH = Infinity) {
  ratio = Math.max(STRIP_EYES.ratio, Number(ratio) || 0);
  let sw = box.w, sh = sw / ratio;
  if (sh > box.h) { sh = box.h; sw = sh * ratio; }
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  let sx = cx - sw / 2, sy = cy - sh / 2;
  if (Number.isFinite(imgW)) sx = Math.max(0, Math.min(imgW - sw, sx));
  if (Number.isFinite(imgH)) sy = Math.max(0, Math.min(imgH - sh, sy));
  return { sx, sy, sw, sh };
}

/**
 * The default "mystery eyes" of a band without a strip or frame (user 2026-11-25: "generyczne zacienione oczy bez źrenic
 * i tęczówek, białe. czarna twarz"): a face in black shadow, two plain white eyes (no iris, no pupil) on EYE_GUIDE's
 * line and scale, a rim light in the side's colour. A little variation from `seed` so a crowd is not clones; the seed is
 * the band's place in the show (side and index), never anything of the character (a masked one leaks nothing).
 * Pure numbers, all shares of a 4 : 1 strip: { shape, tilt (rad, inner corners down), w, h, sep, dy, squint, rim, brow }.
 */
export const MYSTERY_SHAPES = Object.freeze(["almond", "slit", "lens", "hawk"]);
export function mysteryEyes(seed = "") {
  const r = rng(`eyes:${seed}`);
  const shape = MYSTERY_SHAPES[Math.floor(r() * MYSTERY_SHAPES.length) % MYSTERY_SHAPES.length];
  const base = { almond: 0.5, slit: 0.3, lens: 0.66, hawk: 0.42 }[shape];
  const w = EYE_GUIDE.w * (0.9 + 0.2 * r());
  return {
    shape,
    tilt: (0.13 + 0.17 * r()),
    w,
    h: EYE_GUIDE.h * base * (0.92 + 0.16 * r()),
    sep: (EYE_GUIDE.right - EYE_GUIDE.left) * (0.94 + 0.12 * r()),
    dy: (r() - 0.5) * 0.03,
    squint: r() < 0.3 ? 0.78 + 0.12 * r() : 1,
    rim: r() < 0.5 ? -1 : 1,
    brow: 0.55 + 0.35 * r()
  };
}

/**
 * Where to cut a band round the face from a picture without a strip, from its alpha profile (pure: the look measures
 * the picture). p = { w, h, alpha, top, bottom, left, right, footW } in source px (bounding box of the opaque part,
 * footW = the opaque share of its lowest row). Returns { sx, sy, sw, sh } with sw : sh = ratio (or the widest the
 * picture allows). headX (optional) = the middle of the topmost opaque rows (the head of a leaning figure).
 * A whole standing figure (feet, no straight cut): the eyes about a twelfth down, a head 1/7.5 of it; a cut-out bust:
 * the eyes 0.15 down (never past 0.27 of its width; measured on the module's 941x1672 busts), a head 0.44 of its width;
 * a full frame (no alpha): about a fifth down. Eyes only: the band is STRIP_EYES.band heads high, whatever the ratio; a
 * wider ratio only widens it, and the ratio is never under STRIP_EYES.ratio (a taller cut would reach forehead and chin).
 * A guess from the outline: a crest, hair, a raised fist or a non-human shape can put it off the eyes, so since
 * 2026-11-25 it is never drawn on the VS; it only seeds the workshop's manual eye frame (expr/eyes.mjs suggestFrame).
 */
export function faceBand(p, ratio = STRIP_EYES.ratio) {
  ratio = Math.max(STRIP_EYES.ratio, Number(ratio) || 0);
  const bw = Math.max(1, p.right - p.left), bh = Math.max(1, p.bottom - p.top);
  const whole = p.alpha && p.footW < 0.3 && bh / bw > 1.1;
  let cy, head;
  if (whole) { head = bh / 7.5; cy = p.top + head * 0.62; }
  else if (p.alpha) { cy = p.top + Math.min(bh * 0.15, bw * 0.27); head = Math.min(bw * 0.44, bh * 0.3); }
  else { const d = bh * 0.21; cy = p.top + d; head = d / 0.55; }
  let sh = head * STRIP_EYES.band, sw = sh * ratio;
  if (sw > p.w) { sw = p.w; sh = sw / ratio; }
  const cx = Number.isFinite(p.headX) ? p.headX : p.left + bw / 2;
  let sx = cx - sw / 2, sy = cy - sh / 2;
  sx = Math.max(0, Math.min(p.w - sw, sx)); sy = Math.max(0, Math.min(p.h - sh, sy));
  return { sx, sy, sw: Math.min(sw, p.w), sh: Math.min(sh, p.h) };
}
