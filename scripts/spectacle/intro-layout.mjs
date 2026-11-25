// Character intro look, the pure part (plan dev/vs-screen-plan.md §4.1): the geometry of the cut-in, the beats, the
// panel colours from the character's colour and the fitting of the banner text and the speech balloon. No DOM, no
// Foundry: dev/test-spectacle.mjs runs it in node.
//
// Composition (one character, lots of room): a slanted comic PANEL band crosses the screen (the scene stays visible
// above and below it); the character stands in it on the left, cut by its lower edge and breaking out over its upper
// edge (a full-frame portrait stays inside the band); a yellow RIBBON, steeper than the band, slams across the lower
// part with the name (the title on a small plate over it); the catchphrase is a speech BALLOON over the panel's upper
// right, its tail at the head.
import { safeAccent, lengthShare } from "./vs-layout.mjs";

export const INTRO = Object.freeze({
  band: { mid: 0.47, h: 0.54, deg: 5, rise: 0.2 },        // middle line (share of H at x = W / 2), height, tilt, max total rise (share of H)
  ribbon: { x: 0.62, y: 0.71, deg: 8.5, rise: 0.27 },      // centre point (shares), tilt, max rise
  fig: { cx: 0.25, top: 0.045, h: 1.02, maxW: 0.44 },      // cut-out figure: centre x, picture top, height (shares of H), max width (share of W)
  frame: { w: 0.47 },                                      // a full frame fills the band's left part (share of W)
  text: { from: 0.45, to: 0.955 },                         // the title's stretch of the ribbon (screen x shares)
  title: { size: 0.105, floor: 0.046, lines: 2 },          // title font (share of H), floor, wrap to at most 2 lines at the floor
  quote: { size: 0.034, floor: 0.022, maxW: 0.4, px: 17 }  // quote font (share of H), floor, max balloon text width (share of W), min px
});

const rad = (d) => (d * Math.PI) / 180;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Slope (px of y per px of x, positive = rising to the right) of a tilt, capped so the total rise stays under `rise` x H. */
export const slopeOf = (deg, rise, W, H) => Math.min(Math.tan(rad(deg)), (rise * H) / Math.max(1, W));

/** The band: y of its upper / lower edge at x, and the polygon (overhanging the window by `pad` px on both sides). */
export function bandGeom(W, H, pad = 0) {
  const s = slopeOf(INTRO.band.deg, INTRO.band.rise, W, H), h = INTRO.band.h * H;
  const top = (x) => INTRO.band.mid * H - h / 2 + (W / 2 - x) * s;
  const bottom = (x) => top(x) + h;
  const x0 = -pad, x1 = W + pad;
  return { slope: s, h, top, bottom, poly: [[x0, top(x0)], [x1, top(x1)], [x1, bottom(x1)], [x0, bottom(x0)]] };
}

/** The ribbon's centre line: y at x, the angle (deg, negative = rising to the right) and the centre point. */
export function ribbonGeom(W, H) {
  const s = slopeOf(INTRO.ribbon.deg, INTRO.ribbon.rise, W, H);
  const cx = INTRO.ribbon.x * W, cy = INTRO.ribbon.y * H;
  return { slope: s, deg: -(Math.atan(s) * 180) / Math.PI, cos: Math.cos(Math.atan(s)), cx, cy, y: (x) => cy + (cx - x) * s };
}

/** The beats on the shared clock: the band and the figure come in, the ribbon slams at the clash (the title hit), the
 *  balloon follows; the exit sends everything off its own way. */
export function introBeats(tableMs, reduced = false) {
  const T = Math.max(0, Number(tableMs) || 0);
  const k = lengthShare("intro", T);
  const clashMs = Math.min(620 + 280 * k, T * 0.24);
  const exitMs = reduced ? T : Math.max(clashMs, T - (430 + 270 * k));
  return { enterMs: reduced ? 0 : Math.min(380 + 200 * k, clashMs), clashMs, exitMs, endMs: T };
}

/** The hold's pieces after the title hit, from the normalised timeline (pure; the look plays them):
 *  balloonAt  the speech balloon pops (later in a longer intro, after the title has been read);
 *  wordMs     the catchphrase is lettered word by word, wordMs apart (0 = all at once: short hold or one word);
 *  beats      [ms] title re-stamps with a camera kick, after the balloon has been read (none in a short hold);
 *  menace     [ms] with the JoJo pose: rumble words rising one by one beside the figure (none without the pose).
 *  The static version has none of them (everything stands from the start). */
export const INTRO_HOLD = Object.freeze({ beatMs: 420, beatGap: 1700, menaceGap: 700, menaceSpan: 1900, menaceMax: 3, wordMax: 140, typeShare: 0.3 });
export function introExtras(tl, { words = 0, pose = false } = {}) {
  const out = { balloonAt: (tl?.clashMs ?? 0) + 290, wordMs: 0, beats: [], menace: [] };
  if (!tl || tl.reduced) return out;
  const k = lengthShare("intro", tl.endMs), C = tl.clashMs, X = tl.exitMs;
  out.balloonAt = Math.round(C + 290 + 260 * k);
  const typeMs = Math.max(0, Math.min(INTRO_HOLD.wordMax * Math.max(0, words - 1), (X - out.balloonAt) * INTRO_HOLD.typeShare));
  out.wordMs = words > 1 && typeMs >= 60 * (words - 1) ? Math.round(typeMs / (words - 1)) : 0;
  const read = out.balloonAt + 280 + out.wordMs * Math.max(0, words - 1) + 500;   // the quote has landed and been read
  const room = X - 450 - INTRO_HOLD.beatMs - read;
  const n = Math.min(3, Math.max(0, Math.floor((room + INTRO_HOLD.beatMs) / INTRO_HOLD.beatGap)));
  for (let i = 0; i < n; i++) out.beats.push(Math.round(read + (room * (i + 0.5)) / n));
  if (pose) {                                         // spread over the hold (a longer hold: further apart, up to menaceSpan)
    const a = C + 420, last = X - 900;
    const n2 = last < a ? 0 : Math.min(INTRO_HOLD.menaceMax, Math.floor((last - a) / INTRO_HOLD.menaceGap) + 1);
    const step = n2 > 1 ? Math.min(INTRO_HOLD.menaceSpan, (last - a) / (n2 - 1)) : 0;
    for (let i = 0; i < n2; i++) out.menace.push(Math.floor(a + step * i));
  }
  return out;
}

/* ---------------- colour ---------------- */
function hexRgb(hex) { return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); }
function rgbHex(c) { return `#${c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`; }
function rgbHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
/** Red share R / (R + G + B): the LETR guard's measure of a saturated red. */
export const redShare = (hex) => { const [r, g, b] = hexRgb(hex); return r / Math.max(1, r + g + b); };
/** Mix toward a dark violet-grey until the red share is under `max` (no saturated red on a big field: plan §3.5 pt 5). */
function unred(hex, max = 0.62) {
  let c = hexRgb(hex);
  const to = [40, 34, 62];
  for (let k = 0; k < 16 && c[0] / Math.max(1, c[0] + c[1] + c[2]) >= max; k++) c = c.map((v, i) => v + (to[i] - v) * 0.16);
  return rgbHex(c);
}

/** The VS heroes' blue panel: the default and the panel of a yellow character (a yellow panel turns olive). */
export const HERO_PANEL = Object.freeze({ base: "#1c4c9c", ray: "#2f6fd0", dot: "#6f9cf0", dark: "#0b1a3a" });

/**
 * Panel colours from the character's colour (#rrggbb or ""): { base, ray, dot, dark, accent }. accent = the colour of
 * the ribbon's duplicate block, the figure's duplicate and the balloon's keyline accent (safeAccent: never a
 * saturated red); base / ray / dot = the panel in the colour's hue, dark enough under white and yellow; red hues are
 * pulled toward crimson (red share < 0.62 on every panel colour).
 */
export function introPalette(color) {
  const accent = safeAccent(color);
  if (!accent) return { ...HERO_PANEL, accent: "#3465a3" };
  const [h, s0, l0] = rgbHsl(hexRgb(accent));
  const grey = s0 < 0.12;
  if (!grey && h >= 38 && h <= 78) return { ...HERO_PANEL, accent };              // yellow: the hero blue panel, the accent stays
  const s = grey ? 0.06 : clamp(s0, 0.45, 0.82);
  const at = (l, k = 1) => unred(rgbHex(hslRgb(h, s * k, l)));
  void l0;
  return { base: at(0.27), ray: at(0.37), dot: at(0.56, 0.9), dark: at(0.12), accent };
}

/* ---------------- text fitting ---------------- */
/** Title font size: the base size shrunk to fit `avail` px (natural = the measured width at `base`), not under the floor.
 *  wrap = still too wide at the floor (the title takes up to two lines). */
export function fitTitle(natural, avail, base, floor) {
  const k = natural > avail ? avail / Math.max(1, natural) : 1;
  const size = Math.max(floor, base * k);
  return { size, wrap: natural * (size / base) > avail * 1.001 };
}

/** The quote's size: the largest of a few steps from base down to floor whose box fits in the room (fn(size) ->
 *  {w, h} measured). Returns { size, w, h, fits }. */
export function fitQuote(measure, room, base, floor) {
  let last = null;
  const steps = 7;
  for (let i = 0; i <= steps; i++) {
    const size = base - ((base - floor) * i) / steps;
    const m = measure(size);
    last = { size, w: m.w, h: m.h, fits: m.w <= room.w + 0.5 && m.h <= room.h + 0.5 };
    if (last.fits) return last;
  }
  return last;
}

/**
 * The balloon's box and tail: the text box (w, h) placed to the right of the head (hx, hy) in the room above the
 * ribbon; returns { x, y, w, h, tail: { x, y } } (tail = the point the tail aims at, in px; the tail stops short of it).
 * room = { left, right, top, bottom(x) } with bottom a function of x (the ribbon's upper edge minus a gap).
 */
export function placeBalloon(w, h, head, room) {
  let x = Math.max(room.left, head.x + Math.min(room.right - room.left, Math.max(w * 0.1, 40)));
  x = Math.min(x, room.right - w);
  x = Math.max(room.left, x);
  const floorY = Math.min(room.bottom(x), room.bottom(x + w));
  let y = clamp(head.y - h * 0.55, room.top, Math.max(room.top, floorY - h));
  return { x, y, w, h, tail: { x: head.x, y: head.y } };
}

/** SVG path of the balloon's body: a rounded box (radius up to half its height, a pill for one line). */
export function balloonBody(w, h) {
  const r = Math.min(h / 2, w / 2, Math.max(18, h * 0.42));
  return `M ${r} 0 H ${w - r} A ${r} ${r} 0 0 1 ${w} ${r} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V ${r} A ${r} ${r} 0 0 1 ${r} 0 Z`;
}

/** SVG path of the tail: a curved wedge from the body's edge toward (tx, ty) (box coordinates), stopping at `reach`
 *  of the way; its root sits on the body's lower-left part. */
export function balloonTail(w, h, tx, ty, reach = 0.62) {
  const rx = clamp(w * 0.2, Math.min(w * 0.5, 30), w * 0.42), ry = h * 0.62;  // root on the body, inside it
  const ex = rx + (tx - rx) * reach, ey = ry + (ty - ry) * reach;
  const half = clamp(h * 0.16, 9, Math.min(w * 0.12, 34));
  const len = Math.hypot(ex - rx, ey - ry) || 1;
  const nx = -(ey - ry) / len, ny = (ex - rx) / len;                         // normal of the tail
  const a = [rx + nx * half, ry + ny * half], b = [rx - nx * half, ry - ny * half];
  const c = [(rx + ex) / 2 + nx * half * 0.25, (ry + ey) / 2 + ny * half * 0.25];
  return `M ${a[0].toFixed(1)} ${a[1].toFixed(1)} Q ${c[0].toFixed(1)} ${c[1].toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)} Q ${((rx + ex) / 2).toFixed(1)} ${((ry + ey) / 2).toFixed(1)} ${b[0].toFixed(1)} ${b[1].toFixed(1)} Z`;
}

/** Does the title differ from the name (then the title rides on a small plate over the name)? */
export const nameDiffers = (name, title) => !!name && !!title && name.trim().toLocaleLowerCase() !== title.trim().toLocaleLowerCase();

/** The ribbon's text from an intro payload (the user 2026-11-25: "VILTRUMITE  OMNI-MAN"): the NAME is the big slammed
 *  text, the title (origin, epithet) the small plate read before it, over its left end; no plate when the title is empty
 *  or the name itself. The payload's name is already the public one (a masked character's: intro-data introPayload).
 *  -> { main, kicker } */
export function introText(p) {
  const name = (p?.name || "").trim(), title = (p?.title || "").trim();
  return { main: name || title || "?", kicker: nameDiffers(name, title) ? title : "" };
}

/** The plate's font size: its base (a share of the name's size, capped by H) shrunk so its natural width (measured at
 *  base) fits avail, not under floor px. wrap = still too wide at the floor. */
export function fitKicker(natural, avail, base, floor = 12) {
  const size = Math.max(Math.min(floor, base), base * Math.min(1, avail / Math.max(1, natural)));
  return { size, wrap: natural * (size / base) > avail * 1.001 };
}
