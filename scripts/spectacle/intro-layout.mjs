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
import { scoreBeats } from "./intro-score.mjs";
import { superComposition, superWordColors } from "./intro-super.mjs";   // the "super" variant (its own pure file)
import { collageComposition, collageWordColors, collageImpactColors } from "./intro-collage.mjs";   // the "collage" variant's pure part
import { pressComposition, pressWordColors, pressImpactColors } from "./intro-press.mjs";   // the "press" variant's pure part

export const INTRO = Object.freeze({
  band: { mid: 0.47, h: 0.54, deg: 5, rise: 0.2 },        // middle line (share of H at x = W / 2), height, tilt, max total rise (share of H)
  ribbon: { x: 0.62, y: 0.71, deg: 8.5, rise: 0.27 },      // centre point (shares), tilt, max rise
  fig: { cx: 0.25, top: 0.045, h: 1.02, maxW: 0.44 },      // cut-out figure: centre x, picture top, height (shares of H), max width (share of W)
  frame: { w: 0.47 },                                      // a full frame fills the band's left part (share of W)
  text: { from: 0.45, to: 0.955 },                         // the title's stretch of the ribbon (screen x shares)
  title: { size: 0.14, floor: 0.062, lines: 2 },           // title font (share of H), floor, wrap to at most 2 lines at the floor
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

/** v4 cut-in (FLIGHT, dev/intro-variants-v4.md): the FLIGHT PATH, a wide band climbing steeply to the right (the
 *  character rides its upper right end, his streamer trails down its length). mid = its middle line's y share at x = 0,
 *  h = its height (share of H), deg = its climb, rise = the most it climbs over the window (share of H, wide screens). */
export const FLY_BAND = Object.freeze({ mid: 0.78, h: 0.62, deg: 13, rise: 0.5 });
/** The flight path: y of its middle / upper / lower edge at x, its slope and angle (deg, negative = rising to the right),
 *  the polygon (overhanging the window by `pad` px on both sides). */
export function flightBandGeom(W, H, pad = 0) {
  const s = slopeOf(FLY_BAND.deg, FLY_BAND.rise, W, H), h = FLY_BAND.h * H;
  const mid = (x) => FLY_BAND.mid * H - x * s;
  const top = (x) => mid(x) - h / 2, bottom = (x) => mid(x) + h / 2;
  const x0 = -pad, x1 = W + pad;
  return { slope: s, deg: -(Math.atan(s) * 180) / Math.PI, h, mid, top, bottom, poly: [[x0, top(x0)], [x1, top(x1)], [x1, bottom(x1)], [x0, bottom(x0)]] };
}
/** The cut-in's streamer (the NAME on yellow): from the window's left edge up the flight path to `xr` (behind the
 *  figure), parallel to the path, `off` x H under its middle line; its far end (the swallow-tail) inside the window.
 *  -> a ribbon spec for ribbonAt (len = its length). */
export const STREAMER = Object.freeze({ xl: 0.02, xr: 0.66, off: 0.09, notch: 0.05, gap: 0.022 });
/** v10b (owner 2026-11-27: "the name runs onto the notch in the strip"): the swallow-tail's depth (px along the strip) for
 *  a strip `rh` px thick: its V reaches at most STREAMER.notch x W in. */
export const notchDepth = (rh, W) => Math.min(rh * 0.62, STREAMER.notch * W);
/** The streamer's text start on screen: clear of the deepest swallow-tail by STREAMER.gap x W (both measured along the
 *  strip, from its far end at STREAMER.xl), so the name's first letter never stands on the notch or its ink, at any
 *  name length or window size (the notch is capped by the width, the strip's thickness only makes it shallower). */
export const streamerTextFrom = (W, H) => STREAMER.xl * W + (STREAMER.notch + STREAMER.gap) * W * ribbonAt(W, H, streamerSpec(W, H)).cos;
export function streamerSpec(W, H) {
  const band = flightBandGeom(W, H), xl = STREAMER.xl * W, xr = STREAMER.xr * W, cx = (xl + xr) / 2;
  return { x: cx / W, y: (band.mid(cx) + STREAMER.off * H) / H, deg: FLY_BAND.deg, rise: FLY_BAND.rise, dir: 1, len: (xr - xl) / W };
}
/** v10b: the x (px from the name's left) the cut-in's slam scales about: as far right as the name is wide (it stamps out
 *  of him, the old 100 %), pulled left only as much as keeps its first letter within `room` px of where it rests (room =
 *  the free strip between the swallow-tail's V and the name's start; the skew's lean at the foot, origin 60 % down, is
 *  taken off it). Pure. */
export function slamOrigin(room, tw, th, scale = 1.12, skewDeg = 5) {
  const lean = Math.tan((skewDeg * Math.PI) / 180) * 0.4 * th * scale;
  const free = Math.max(0, room - lean);
  return clamp(free / Math.max(1e-6, scale - 1), 0, Math.max(0, tw));
}
/** v4 smash (HEARTBEAT): after the hit the shutter stays as a LETTERBOX (each bar this share of H): the cinema frame the
 *  heart beats in; the NAME is lettered in the lower bar, the heart's trace runs in the upper one. */
export const LETTERBOX = 0.15;
/** v12: smash's balloon: the share of the height kept clear above it (it hangs on the upper bar; 0.02 read as flush). */
export const SMASH_BALLOON_TOP = 0.05;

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
 *  beats      [ms] the hold's own beats (each variant plays its own action on them: a re-stamp and a camera kick, a
 *             ripple through the letters, the panels jolting): scheduled over the hold ON THEIR OWN, never from the
 *             room left after reading (judge 2026-11-26: at 3.0 / 4.5 s no beat ever fired), so 3.0 s has two, 4.5 s
 *             three and 8 s six; beatMs = one beat's length;
 *  menace     [ms] with the JoJo pose: the rumble words, the first right after the hit, the next on every other beat
 *             (each REPLACES the one before: at most two on screen, the old one leaving while the new one lands);
 *  menaceEnd  [ms] when each rumble word must have started its exit (the next one's arrival, the last: the exit).
 *  The static version has none of them (everything stands from the start). */
export const INTRO_HOLD = Object.freeze({ beatMs: 420, after: 750, before: 380, gap: 1000, beatMax: 6, menaceAt: 420, menaceMax: 4, wordMax: 140, typeShare: 0.3 });
export function holdBeats(tl) {
  if (!tl || tl.reduced) return [];
  const C = tl.clashMs, X = tl.exitMs, a = C + INTRO_HOLD.after, b = X - INTRO_HOLD.before;
  if (b < a) return X - C > 900 ? [Math.round((C + X) / 2)] : [];
  const n = Math.min(INTRO_HOLD.beatMax, Math.round((b - a) / INTRO_HOLD.gap) + 1);
  return n === 1 ? [Math.round((a + b) / 2)] : Array.from({ length: n }, (_, i) => Math.round(a + ((b - a) * i) / (n - 1)));
}
export function introExtras(tl, { words = 0, pose = false } = {}) {
  const out = { balloonAt: (tl?.clashMs ?? 0) + 290, wordMs: 0, beats: [], menace: [], menaceEnd: [] };
  if (!tl || tl.reduced) return out;
  const k = lengthShare("intro", tl.endMs), C = tl.clashMs, X = tl.exitMs;
  out.balloonAt = Math.round(C + 290 + 260 * k);
  const typeMs = Math.max(0, Math.min(INTRO_HOLD.wordMax * Math.max(0, words - 1), (X - out.balloonAt) * INTRO_HOLD.typeShare));
  out.wordMs = words > 1 && typeMs >= 60 * (words - 1) ? Math.round(typeMs / (words - 1)) : 0;
  out.beats = holdBeats(tl);
  if (pose) {
    const first = C + INTRO_HOLD.menaceAt;
    if (first <= X - 700) out.menace = [first, ...out.beats.filter((b, i) => i % 2 === 1 && b > first + 700 && b <= X - 450)].slice(0, INTRO_HOLD.menaceMax);
    out.menaceEnd = out.menace.map((t, i) => (i + 1 < out.menace.length ? out.menace[i + 1] + 120 : X - 120));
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

/* v6 (dev/intro-variants-v6.md): TWO colours. The PRIMARY (`color`, the one key a single saved colour always had) is the
   panel's: its base, rays, dots, the dark field and the accent (the duplicate block under the name, the figure's
   duplicate, the plate's shadow). The SECONDARY (`color2`) is the signature colour that v5 drew in Invincible yellow: the
   name's strip or the name's letters, the title plate's letters, the caption card, a variant's own marks (cut-in's boom,
   smash's heart trace) and each variant's sound-word colours (wordColors: each variant derives them its own way).
   "" = the default look of that role, so a show with no colours draws what v5 drew. Text stays readable whatever is
   picked: ink or paper by contrast on a secondary fill, the secondary lifted until it reads on black where it is
   lettering, the card always light, and a secondary that would melt into the accent moves the accent. Lettering never
   turns pink (the owner: OKLCH hue 290..360 / 0..15, chroma >= 0.04, lightness >= 0.3): only the colours derived for
   lettering are moved out of the band; a fill keeps the colour picked. */
export const SECONDARY = "#ffe72a", CARD = "#fff3b0", INK_HEX = "#0b0d16", PAPER_HEX = "#fffdf3", GIRDER = "#23262f";
const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
/** WCAG relative luminance of #rrggbb. */
export const luminance = (hex) => { const [r, g, b] = hexRgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** WCAG contrast ratio of two colours (1 .. 21). */
export const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Ink or paper, whichever reads better on `bg`. */
export const inkOn = (bg) => (contrast(bg, INK_HEX) >= contrast(bg, PAPER_HEX) ? INK_HEX : PAPER_HEX);
/** OKLCH of #rrggbb: { L, C, h } (h in degrees). */
export function oklchOf(hex) {
  const [r, g, b] = hexRgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
/** Pink or magenta lettering (the owner's band). */
export const isPink = (hex) => { const o = oklchOf(hex); return o.C >= 0.04 && o.L >= 0.3 && (o.h >= 290 || o.h <= 15); };
const hsl = (h, s, l) => rgbHex(hslRgb(((h % 360) + 360) % 360, clamp(s, 0, 1), clamp(l, 0, 1)));
/** A lettering colour moved out of the pink band: its hue turned the shortest way out (toward violet-blue or toward
 *  orange), its saturation and lightness kept. */
export function unpink(hex) {
  if (!isPink(hex)) return hex;
  const [h, s, l] = rgbHsl(hexRgb(hex));
  for (let d = 3; d <= 180; d += 3) for (const sg of [1, -1]) { const c = hsl(h + sg * d, s, l); if (!isPink(c)) return c; }
  return hsl(h, 0, l);
}
/** The colour lightened (same hue) until it reaches contrast `min` against `bg` (lettering on black). */
export function liftTo(hex, bg, min) {
  const [h, s, l0] = rgbHsl(hexRgb(hex));
  for (let l = l0; l <= 1.0001; l += 0.02) { const c = hsl(h, s, l); if (contrast(c, bg) >= min) return c; }
  return PAPER_HEX;
}
/** A colour as lettering on the girder's steel: lifted to 4.5:1 and out of the pink band (turning the hue out of pink can
 *  darken it, e.g. a magenta into a deep violet: lifted again until both hold). */
export function litOnSteel(hex) {
  // a red: taken to full saturation and a little toward orange before it is lifted (a full red-orange reads red; a red
  // lifted at its own saturation turns salmon pink)
  const [h0, s0] = rgbHsl(hexRgb(hex)), red = s0 >= 0.2 && (h0 >= 335 || h0 < 26);
  let c = unblush(unpink(liftTo(red ? hsl(12, 1, 0.45) : hex, GIRDER, 4.5)));
  for (let i = 0; i < 6 && (contrast(c, GIRDER) < 4.5 || isPink(c)); i++) c = unblush(unpink(liftTo(c, GIRDER, 4.5)));
  return contrast(c, GIRDER) >= 4.5 && !isPink(c) ? c : PAPER_HEX;
}
/** v6 (live: a red secondary lettered the name and the words in salmon pink): a LIGHT red reads pink although its OKLCH
 *  hue (about 25) is outside the pink band, so lettering that is red-hued, not fully saturated and lighter than `maxL`
 *  turns to orange (HSL hue 30, its saturation and lightness kept). A full-saturation red-orange up to lightness 0.62 stays. */
export function unblush(hex, maxL = 0.45) {
  const [h, s, l] = rgbHsl(hexRgb(hex));
  return s >= 0.2 && (h >= 335 || h < 26) && (l > 0.62 || (l > maxL && s < 0.9)) ? hsl(30, s, l) : hex;
}
/** Two colours that would melt into each other where they touch (the strip and its duplicate block). */
export const tooClose = (a, b) => { const d = Math.abs(rgbHsl(hexRgb(a))[0] - rgbHsl(hexRgb(b))[0]) % 360; return contrast(a, b) < 1.6 && Math.min(d, 360 - d) < 45; };

/**
 * Colours from the character's two colours (#rrggbb or ""). From the PRIMARY, as v5: { base, ray, dot, dark, accent }
 * (accent = safeAccent, never a saturated red; base / ray / dot = the panel in its hue, dark enough under white and
 * yellow; red hues pulled toward crimson, red share < 0.62; a yellow primary keeps the hero blue panel). From the
 * SECONDARY: sec (the signature fill, red-guarded like the panel: it is a wide strip), secInk (the text on it: ink or
 * paper), secLit (the secondary as LETTERING on black: lifted to 4.5:1 on the girder's steel, never pink), card (the
 * caption card: the secondary's light tint), cardInk (its text). c1 / c2: whether each colour was picked.
 */
export function introPalette(color, color2 = "") {
  const sec0 = typeof color2 === "string" && /^#[0-9a-f]{6}$/i.test(color2) ? color2.toLowerCase() : "";
  const accent0 = safeAccent(color), ink0 = accent0 && inkAccent(/^#[0-9a-f]{6}$/i.test(color) ? color.toLowerCase() : accent0);
  let out;
  if (!accent0) out = { ...HERO_PANEL, accent: "#3465a3" };
  else {
    const [h, s0] = rgbHsl(hexRgb(accent0));
    const grey = s0 < 0.12;
    if (!grey && h >= 38 && h <= 78) out = { ...HERO_PANEL, accent: ink0 };       // yellow: the hero blue panel, the accent stays
    else {
      const s = grey ? 0.06 : clamp(s0, 0.45, 0.82);
      const at = (l, k = 1) => unred(rgbHex(hslRgb(h, s * k, l)));
      out = { base: at(0.27), ray: at(0.37), dot: at(0.56, 0.9), dark: at(0.12), accent: ink0 };
    }
  }
  if (!sec0) return { ...out, sec: SECONDARY, secInk: INK_HEX, secLit: SECONDARY, card: CARD, cardInk: INK_HEX, c1: !!accent0, c2: false };
  const sec = unred(sec0);
  const [sh, ss, sl] = rgbHsl(hexRgb(sec));
  // a secondary that would melt into the accent (the strip's duplicate block, the plate's shadow): the accent steps away
  if (tooClose(sec, out.accent)) { const [ah, as] = rgbHsl(hexRgb(out.accent)); out.accent = hsl(ah, as, sl > 0.5 ? 0.3 : 0.74); }
  const card = hsl(sh, Math.min(ss, 0.9), Math.max(0.86, sl));
  return { ...out, sec, secInk: inkOn(sec), secLit: litOnSteel(sec), card, cardInk: inkOn(card), c1: !!accent0, c2: true };
}

/** v10 (critique A5, owner 2026-11-27: the panel stays the character's own colour): the ACCENT (the duplicate block, the
 *  print's misregistration, the plate's shadow) is the own hue as a deep INK, never a light red that reads salmon or pink:
 *  a red hue is taken deep and toward vermilion (HSL lightness <= 0.42, saturation >= 0.7), a pink / magenta one turned
 *  out of the band. Everything else keeps the colour picked. */
export function inkAccent(hex) {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? "")) return hex;
  const c = isPink(hex) ? unpink(hex) : hex, [h, s, l] = rgbHsl(hexRgb(c));
  if (s >= 0.2 && (h >= 335 || h < 26)) return hsl(h >= 335 ? 2 : Math.max(2, Math.min(h, 8)), Math.max(0.7, Math.min(s, 0.85)), Math.min(l, 0.42));
  return c;
}
/** v10 (critique A5: a red hero melted into his maroon panel): the figure-ground SEPARATION within the own colour. When
 *  the panel's fields (base, ray) lie within `near` (OKLab) of the figure's telling colours (`tones`, the sampler's), the
 *  panel drops in VALUE and SATURATION (the same hue, deep and greyer: the figure's colour reads against a dark of its
 *  own hue, the halftone carries the texture) until it clears, at most `steps` steps. -> the palette (a copy; sep = the
 *  steps taken). Pure: prepare and the mount compute the same panel (the surface keys match). */
export const SEPARATE_NEAR = 0.2;
export function separatePanel(pal, tones = [], near = SEPARATE_NEAR, steps = 4) {
  const fig = (Array.isArray(tones) ? tones : []).filter((t) => /^#[0-9a-f]{6}$/i.test(t));
  if (!pal || !fig.length) return pal;
  const gap = (p) => Math.min(...[p.base, p.ray].flatMap((c) => fig.map((t) => labDist(c, t))));
  let out = { ...pal }, k = 0;
  while (k < steps && gap(out) < near) {
    k++;
    const deep = (hex, lk, sk) => { const [h, s, l] = rgbHsl(hexRgb(hex)); return hsl(h, s * sk, l * lk); };
    out = { ...out, base: deep(out.base, 0.74, 0.8), ray: deep(out.ray, 0.74, 0.8), dot: deep(out.dot, 0.82, 0.85), dark: deep(out.dark, 0.8, 0.85) };
  }
  return k ? { ...out, sep: k } : pal;
}

/** Each variant's sound-word colours (LETR `colors`, light to deep): the variant's own default when its source colour was
 *  not picked; derived in the variant's manner when it was, light enough to read on the dark panel (LETR inks their
 *  outline) and never pink. cut-in (air): pale tints of the PRIMARY; drop (stone; v6 burnt orange, the judge: the cream
 *  read as paper), smash (heat) and page (print) from the SECONDARY. */
export const WORD_COLORS = Object.freeze({ "cut-in": Object.freeze(["#f2fcff", "#aee8ff", "#58b9ea"]), drop: Object.freeze(["#ffc58a", "#f07a35", "#a8401a"]),
  smash: Object.freeze(["#fff27a", "#ffc23a", "#ff8a1e"]), page: Object.freeze(["#fff3b0", "#ffe072", "#f2c94c"]) });
export function wordColors(id, pal) {
  if (id === "super") return superWordColors(pal);
  if (id === "collage") return collageWordColors(pal);
  if (id === "press") return pressWordColors(pal);
  const def = WORD_COLORS[id] ?? WORD_COLORS["cut-in"];
  const src = id === "cut-in" ? (pal?.c1 ? pal.accent : "") : pal?.c2 ? pal.sec : "";
  if (!src) return [...def];
  const [h, s] = rgbHsl(hexRgb(src));
  const ramp = id === "cut-in" ? [[0.5, 0.95], [0.75, 0.83], [0.85, 0.64]]
    : id === "drop" ? [[0.7, 0.8], [0.8, 0.6], [0.75, 0.4]]                                // stone: a little greyer, deeper
    : id === "smash" ? [[1, 0.8], [1, 0.64], [1, 0.52]]                                    // heat: full colour
    : [[0.9, 0.9], [0.9, 0.77], [0.85, 0.63]];                                             // print: pale inks
  const hot = id === "smash" && s >= 0.12 ? [0, -10, -20] : [0, 0, 0];                     // smash: hotter toward the deep end
  return ramp.map(([k, l], i) => unblush(unpink(hsl(h + hot[i], s * k, l))));
}

/** OKLab distance of two #rrggbb. */
export function labDist(a, b) {
  const lab = (hex) => { const o = oklchOf(hex), r = (o.h * Math.PI) / 180; return [o.L, o.C * Math.cos(r), o.C * Math.sin(r)]; };
  const x = lab(a), y = lab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
/** v7 (judge v6 D5 / shared 5: smash's yellow halftone ring melted into a gold figure, and the hits' colours were the same in
 *  every palette): the two colours of a variant's impact frame (LETR `colors` [a, b]) from the show's colours and the
 *  figure's own telling colours (`tones`, #rrggbb), or null = the variant's own tone (no colour picked and nothing to
 *  dodge). Each candidate is taken in the variant's order of preference unless it lies within `near` (OKLab) of a colour of
 *  the figure; with every candidate too near, the farthest. cut-in: the name's colour and the panel's accent lifted (the
 *  streamer's); drop: the secondary as lettering and paper (dust); smash: the secondary as lettering, the heart's cyan,
 *  paper, the volt yellow (a ring that never melts into the figure); page: the secondary's slab and the accent (a print). */
export const IMPACT_NEAR = 0.16;
export function impactColors(id, pal, tones = [], near = IMPACT_NEAR) {
  if (id === "collage") return collageImpactColors(pal, tones, near);
  if (id === "press") return pressImpactColors(pal, tones, near);
  const fig = (Array.isArray(tones) ? tones : []).filter((t) => /^#[0-9a-f]{6}$/i.test(t));
  const far = (c) => (fig.length ? Math.min(...fig.map((t) => labDist(c, t))) : 1);
  const pick = (list, not = null) => {
    const cs = [...new Set(list.filter((c) => c && /^#[0-9a-f]{6}$/i.test(c) && (!not || labDist(c, not) >= 0.08)))];
    return cs.find((c) => far(c) >= near) ?? cs.sort((p, q) => far(q) - far(p))[0] ?? null;
  };
  const c1 = !!pal?.c1, c2 = !!pal?.c2;
  if (id === "smash") {
    const list = [c2 ? pal.secLit : null, "#19c3ff", PAPER_HEX, "#fff36b"];
    const a = pick(list), b = pick(list.filter((c) => c !== a), a);
    const out = [a ?? "#19c3ff", b ?? PAPER_HEX];
    return !c2 && out[0] === "#19c3ff" && out[1] === "#fff36b" ? null : out;   // the volt tone itself: the default spec
  }
  if (!c1 && !c2) return null;
  const lift = (hex) => liftTo(hex, "#0b0d16", 4.5);
  if (id === "page") return [pick([c2 ? pal.sec : "#ffd400", "#ffd400", PAPER_HEX]), pick([c1 ? unred(pal.accent) : "#19a8ff", "#19a8ff"])];
  if (id === "drop") return [pick([c2 ? pal.secLit : "#e9c98a", "#e9c98a"]), PAPER_HEX];
  return [pick([c2 ? pal.sec : "#ffd400", "#ffd400", PAPER_HEX]), pick([c1 ? lift(pal.accent) : "#19a8ff", "#19a8ff"])];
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

/** A closed polygon with its corners rounded by r (each corner cut r along both edges, a quadratic through the corner). */
export function roundPoly(pts, r) {
  const n = pts.length, f = (v) => v.toFixed(1);
  const cut = (a, b, d) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, k = Math.min(d, L / 2) / L; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
  let d = "";
  for (let i = 0; i < n; i++) {
    const p = pts[i], prev = pts[(i + n - 1) % n], next = pts[(i + 1) % n];
    const a = cut(p, prev, r), b = cut(p, next, r);
    d += `${i ? "L" : "M"} ${f(a[0])} ${f(a[1])} Q ${f(p[0])} ${f(p[1])} ${f(b[0])} ${f(b[1])} `;
  }
  return `${d}Z`;
}
/** v6 (judge v5 shared item 1: one white rounded balloon in three variants): each variant's speech form.
 *  round = the classic balloon (balloonBody); slant = cut-in's, a slanted wedge of air leaning into the climb; plate =
 *  drop's, a heavy hanging sign with chamfered corners. -> SVG path in the box (w, h). */
export function balloonShape(shape, w, h) {
  if (shape === "slant") {
    const k = Math.min(h * 0.26, w * 0.1);
    return roundPoly([[k, 0], [w, 0], [w - k, h], [0, h]], Math.min(h * 0.2, 14));
  }
  if (shape === "plate") {
    const c = Math.min(h * 0.22, w * 0.08, 22);
    return `M ${c} 0 H ${w - c} L ${w} ${c} V ${h - c} L ${w - c} ${h} H ${c} L 0 ${h - c} V ${c} Z`;
  }
  return balloonBody(w, h);
}

/** SVG path of the tail: a curved wedge from the body's edge toward (tx, ty) (box coordinates), stopping at `reach`
 *  of the way; its root sits on the body's lower part, on the side of the target (left when it is left of the middle). */
export function balloonTail(w, h, tx, ty, reach = 0.62) {
  const r0 = clamp(w * 0.2, Math.min(w * 0.5, 30), w * 0.42), ry = h * 0.62;  // root on the body, inside it
  const rx = tx > w / 2 ? w - r0 : r0;                                       // on the side the tail points to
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
/** The title plate's local left: at `want` (by the name's start), shifted left so its `kw` wide box ends by `end` (the
 *  stretch's end), never left of `lo` (where a plate at the stretch's start stands). Pure. */
export const kickLeft = (want, kw, lo, end) => Math.max(lo, Math.min(want, end - kw));
export function fitKicker(natural, avail, base, floor = 12) {
  const size = Math.max(Math.min(floor, base), base * Math.min(1, avail / Math.max(1, natural)));
  return { size, wrap: natural * (size / base) > avail * 1.001 };
}

/* ---------------- variants (intro-variants.mjs): beats and compositions ---------------- */
// Every variant is the same show (panel + rays + halftone, the yellow ribbon with the NAME, the title on the black plate,
// the balloon, the hit at the clash) in a different treatment. The pure part of each: its beats over the whole length
// range and its composition (where the panel, the figure, the ribbon, the text, the balloon and the rumble words go).
// look-intro.mjs and the intro-v-*.mjs looks play them.

/** Beats per variant (ms on the shared clock): each variant's own (v3, intro-score.mjs SCORE_BEATS: its own build length,
 *  hit and exit length). enter = the panel has landed, clash = the title hit (sound, impact), exit = the exit starts. */
export const variantBeats = (id, tableMs, reduced = false) => scoreBeats(id, tableMs, reduced);

/** The ribbon's centre line for a composition's ribbon spec { x, y, deg, rise, dir } (dir 1 = rising to the right, the
 *  original; -1 = rising to the left): y at x, the angle (deg, negative = rising to the right) and the centre point. */
export function ribbonAt(W, H, r) {
  // drop's SPINE: a ribbon standing up the left edge, read top to bottom (its plate on the window side), span = its length
  if (r.spine) return { slope: 0, deg: r.deg, cos: 1, cx: r.x * W, cy: r.y * H, span: r.len * H, spine: true, y: () => r.y * H };
  const s = slopeOf(r.deg, r.rise, W, H), dir = r.dir === -1 ? -1 : 1;
  const cx = r.x * W, cy = r.y * H;
  return { ...(r.len ? { span: (r.len * W) / Math.cos(Math.atan(s)) } : {}), slope: s * dir, deg: -(dir * Math.atan(s) * 180) / Math.PI, cos: Math.cos(Math.atan(s)), cx, cy, y: (x) => cy + (cx - x) * s * dir };
}

/** The drop's pillar: a tall panel leaning right, its left / right edge x at y (px). mirror (v5, judge v4 shared item 1:
 *  drop settled into cut-in's picture): the pillar on the LEFT, leaning left (x -> W - x). */
/** v10 drop: the floor line (share of H from the top: the slab's top edge), the slab's middle (the name's ribbon), the
 *  figure's height (share of H) and the name's size against the other variants'. */
export const DROP = Object.freeze({ floor: 0.8, slab: 0.88, figH: 0.78, name: 1.4 });
export const PILLAR = Object.freeze({ top: [0.555, 0.975], bottom: [0.455, 0.875] });
export function pillarGeom(W, H, pad = 0, mirror = false) {
  const at = (i) => (y) => (PILLAR.top[i] + (PILLAR.bottom[i] - PILLAR.top[i]) * (y / Math.max(1, H))) * W;
  const left = mirror ? (y) => W - at(1)(y) : at(0), right = mirror ? (y) => W - at(0)(y) : at(1), y0 = -pad, y1 = H + pad;
  return { left, right, poly: [[left(y0), y0], [right(y0), y0], [right(y1), y1], [left(y1), y1]] };
}

/** The page's camera (v3 READING): a view = { s, cx, cy } (scale, the page point at the window's middle); the transform puts
 *  it there, held so the page always covers the window (s >= 1, translation clamped). k = a push on top (Ken Burns). */
export function viewTransform(v, W, H, k = 1) {
  const s = Math.max(1, v.s * k);
  return { s, tx: clamp(W / 2 - s * v.cx, W - s * W, 0), ty: clamp(H / 2 - s * v.cy, H - s * H, 0) };
}
export const viewPoint = (v, p, W, H, k = 1) => { const t = viewTransform(v, W, H, k); return { x: t.tx + t.s * p.x, y: t.ty + t.s * p.y }; };
const viewOf = (box, W, H, smax) => ({ s: clamp(Math.min(W / Math.max(1, box.w), H / Math.max(1, box.h)), 1, smax), cx: box.x + box.w / 2, cy: box.y + box.h / 2 });
/** The page camera's largest push on top of a view (the stops' Ken Burns): views showing the title stay top-held under it. */
export const PUSH_MAX = 1.1;
/** The camera's views of the page P (pageGeom) for figure g: p1 the eyes' close-up, p2 the figure's panel (the face down
 *  to the name's ribbon), p3 the caption's panel (null without one), page the whole page. */
export function pageViews(W, H, P, g) {
  const f = g?.face ?? g?.head ?? { x: 0.7 * W, y: 0.25 * H };
  const p1h = P.gy ? Math.max(P.gy(0), P.meet.y) : 0.44 * H, p1y = P.gy ? 0 : clamp(0.36 * H - 0.22 * H, 0, H - p1h);
  // v5: P2's view takes the page's top (the name's title box is there: judge v4 D10, a long name was cut by the crop)
  const p2x = P.gx(0.86 * H) - 0.04 * W, p2y = 0;
  // v7 (judge v6 D1/D2: the title plate and, at 8 s, the name were cut by the top edge): every view that shows the name's
  // title box is held to the page's top (its middle no lower than the camera's push lets the top stay in: a push of up
  // to PUSH_MAX on top keeps the page's top edge on screen)
  const top = (v) => ({ ...v, cy: Math.min(v.cy, H / (2 * v.s * PUSH_MAX)) });
  const tx0 = P.gx(0.1 * H);
  return {
    p1: viewOf({ x: 0, y: p1y, w: P.gx(0), h: p1h }, W, H, 2.3),
    p2: top(viewOf({ x: p2x, y: p2y, w: W - p2x, h: Math.min(H, 0.97 * H) - p2y }, W, H, 1.3)),
    p3: P.p3 ? viewOf({ x: 0, y: P.meet.y, w: P.gx(P.meet.y) + 0.02 * W, h: H - P.meet.y }, W, H, 1.6) : null,
    page: top({ s: 1, cx: W / 2, cy: H / 2 }),
    // v7: the closing read of the panel's title box (the name and its plate) at 8 s
    title: top(viewOf({ x: tx0, y: 0, w: W - tx0, h: 0.38 * H }, W, H, 1.55))
  };
}

/** The comic page: a slanted vertical gutter between the left column and the big right panel, and (with a quote) a
 *  slanted gutter across the left column: P1 (left top, the close-up), P3 (left bottom, the balloon), P2 (right, the figure).
 *  col: the column gutter's x share at the top / bottom; row: the row gutter's y share at the left edge / at the column. */
export const PAGE = Object.freeze({ col: [0.43, 0.38], row: [0.34, 0.31] });
export function pageGeom(W, H, quote = true, pad = 0) {
  const gx = (y) => (PAGE.col[0] + (PAGE.col[1] - PAGE.col[0]) * (y / Math.max(1, H))) * W;    // the column gutter at y
  const xr = gx(PAGE.row[1] * H);                                                             // where the row gutter meets it
  const gy = (x) => (PAGE.row[0] + (PAGE.row[1] - PAGE.row[0]) * (x / Math.max(1, xr))) * H;  // the row gutter at x
  const T = -pad, B = H + pad, L = -pad, R = W + pad;
  const p2 = [[gx(T), T], [R, T], [R, B], [gx(B), B]];
  if (!quote) return { gx, gy: null, p1: [[L, T], [gx(T), T], [gx(B), B], [L, B]], p2, p3: null, meet: null };
  const meet = { x: xr, y: gy(xr) };
  return { gx, gy, p1: [[L, T], [gx(T), T], [meet.x, meet.y], [L, gy(L)]], p2, p3: [[L, gy(L)], [meet.x, meet.y], [gx(B), B], [L, B]], meet };
}

/**
 * A variant's composition in window px (W x H): the figure's frame (shares), the full-frame portrait's rect and fade, the
 * ribbon, the name's stretch along it and its alignment, the balloon's side and room, the rumble words' zone.
 *   fig      { cx, top, h, maxW, floor(cx) -> y the figure must reach (its lower edge is cut there) }
 *   frame    { x, y, w, h, fade: "right" | "left" | "bottom" | "sides" | "none", head: [u, v] }
 *   focus    (head) -> { x, y }  the rays' centre
 *   ribbon   { x, y, deg, rise, dir }
 *   text(g)  -> { from, to, align: "left" | "center" | "right", scale? }  screen x of the name's stretch
 *   balloon(g, head) -> { side: "right" | "left", left, right, top }
 *   menace(g) -> { left, right }  where rumble words may stand
 * v4: the cut-in no longer uses INTRO's band and ribbon (FLY_BAND, STREAMER); bandGeom / ribbonGeom stay for the tests.
 */
export function introComposition(id, W, H, { quote = true } = {}) {
  if (id === "super") return superComposition(W, H, { quote });
  if (id === "collage") return collageComposition(W, H, { quote });
  if (id === "press") return pressComposition(W, H);
  if (id === "drop") {
    // v10 (critique Part B drop, owner 2026-11-27 item 3: a CENTRED drop with weight): full bleed, no pillar, no field. The
    // panel falls in over the whole window; the figure drops into its middle and lands on the FLOOR (an ink slab across the
    // whole width, DROP.floor of the height from the top); the NAME slams down onto that slab with him, full width and big.
    // The balloon hangs on the side of the head with more room; the sound words stand left and right of him above the floor.
    const fy = DROP.floor;
    return {
      id, panel: "fall", floorY: fy, fig: { cx: 0.5, top: 0, h: DROP.figH, maxW: 0.58, floor: () => (fy + 0.015) * H },
      frame: { x: 0.2 * W, y: 0, w: 0.6 * W, h: (fy + 0.02) * H, fade: "sides", head: [0.5, 0.3] },
      focus: (h) => ({ x: W / 2, y: Math.max(0.12 * H, h.y) }),
      ribbon: { x: 0.5, y: DROP.slab, deg: 0, rise: 0, dir: 1, len: 1 },
      text: () => ({ from: 0.05 * W, to: 0.95 * W, align: "center", scale: DROP.name }),
      balloon: (g, head) => {
        const clear = 0.05 * W + 0.06 * (g?.h ?? H), bottom = () => 0.5 * H;
        const roomR = 0.965 * W - (head.x + clear), roomL = head.x - clear - 0.035 * W;
        return roomR >= roomL ? { side: "right", left: Math.max(head.x + clear, 0.4 * W), right: 0.965 * W, top: 0.04 * H, bottom }
          : { side: "left", left: 0.035 * W, right: Math.min(head.x - clear, 0.6 * W), top: 0.04 * H, bottom };
      },
      menace: () => ({ left: 0.03 * W, right: 0.97 * W, top: 0.12 * H, bottom: (fy - 0.04) * H }),
      hit: (g) => ({ x: g.x + g.w / 2, y: fy * H })                       // the contact: his feet on the floor
    };
  }
  if (id === "smash") {
    // v4 CINEMA FRAME: after the hit the shutter stays as a letterbox (LETTERBOX x H each bar); the figure stands centred
    // between the bars, the NAME is lettered IN the lower bar (flat, centred), the heart's trace runs in the upper bar, the
    // balloon hangs on the upper bar beside the head (its tail down to the mouth)
    const LB = LETTERBOX * H;
    return {
      id, letterbox: LB, panel: "rays", fig: { cx: 0.5, top: LETTERBOX + 0.015, h: 0.98, maxW: 0.56, floor: () => 1.01 * H },
      frame: { x: 0.22 * W, y: LB, w: 0.56 * W, h: H - 2 * LB, fade: "sides", head: [0.5, 0.3] },
      focus: (h) => ({ x: h.x, y: Math.max(LB + 0.08 * H, h.y) }),
      ribbon: { x: 0.5, y: 1 - LETTERBOX / 2, deg: 0, rise: 0, dir: 1, len: 1 },
      text: () => ({ from: 0.08 * W, to: 0.92 * W, align: "center", scale: 0.9 }),
      // the figure is big here: the face's half-width (~6 % of the figure's height) plus a gap clears the head
      balloon: (g, head) => {
        const clear = 0.05 * W + 0.06 * (g?.h ?? H), bottom = () => 0.42 * H;
        const roomR = 0.965 * W - (head.x + clear), roomL = head.x - clear - 0.035 * W;
        // v12 (judge v11: a long quote sat flush on the window's top edge): the balloon's highest place keeps SMASH_BALLOON_TOP
        // of the height clear above it (its keyline, its pop's stretch and the shadow all inside)
        const top = SMASH_BALLOON_TOP * H;
        return roomR >= roomL ? { side: "right", left: Math.max(head.x + clear, 0.4 * W), right: 0.965 * W, top, bottom }
          : { side: "left", left: 0.035 * W, right: Math.min(head.x - clear, 0.6 * W), top, bottom };
      },
      menace: () => ({ left: 0.03 * W, right: 0.97 * W, top: LB + 0.03 * H, bottom: H - LB - 0.03 * H }),
      hit: (g) => ({ x: (g.face ?? g.head).x, y: (g.face ?? g.head).y })   // the hit lands on the eyes the slit showed
    };
  }
  if (id === "page") {
    const P = pageGeom(W, H, quote);
    const x0 = P.gx(0);
    // v5 (judge v4 D10: the long name ran off the right edge in P3's crop and under the figure's leg): the NAME is P2's
    // TITLE BOX at the top of the panel (a comic panel's title, read before the figure), the figure stands lower under it
    // v7 (judge v6 D1: the title plate over the name was off the top of the frame for every short name): the title box
    // lower and its name a little smaller, the figure under it
    const ty = 0.14;
    return {
      id, page: P, panel: "print", fig: { cx: 0.71, top: 0.235, h: 1.0, maxW: 0.48, floor: () => 1.02 * H },
      frame: { x: P.gx(H), y: 0.21 * H, w: W - P.gx(H), h: 0.79 * H, fade: "none", head: [0.5, 0.3] },
      focus: (h) => ({ x: Math.max(x0 + 0.08 * W, h.x), y: Math.max(0.1 * H, h.y) }),
      ribbon: (() => { const a = P.gx(ty * H) - 0.03 * W, b = 1.06 * W; return { x: (a + b) / 2 / W, y: ty, deg: 2, rise: 0.04, dir: 1, len: (b - a) / W }; })(),
      text: () => ({ from: P.gx(ty * H) + 0.035 * W, to: 0.965 * W, align: "left", scale: 0.88 }),
      // the balloon sits in P3 (below the row gutter, left of the column gutter); no quote = no P3
      balloon: () => ({ side: "right", left: 0.035 * W, right: P.gx(0.6 * H) - 0.035 * W, top: (P.gy ? P.gy(0) : 0) + 0.06 * H, inPanel: true }),
      // the rumble words in the figure's panel, left of the figure (the figure fills the right edge: no room there)
      menace: () => ({ left: P.gx(0) + 0.015 * W, right: 0.985 * W, top: 0.25 * H, bottom: 0.84 * H }),
      menace3: () => (P.p3 ? { left: 0.03 * W, right: P.gx(0.8 * H) - 0.03 * W, top: P.meet.y + 0.03 * H, bottom: 0.8 * H } : null),
      // in P2, where the camera is at the hit: the page point mapped through the camera's P2 view (the anchor is in window px)
      hit: (g) => viewPoint(pageViews(W, H, P, g).p2, { x: Math.max(P.gx(0.45 * H) + 0.12 * W, (g.face ?? g.head).x - 0.12 * W), y: 0.5 * H }, W, H)
    };
  }
  // v4 cut-in RISING SLIPSTREAM (dev/intro-variants-v4.md): a flight path climbing steeply to the right; the character
  // rides its upper right end (breaking out of its upper edge, banking), his NAME on a yellow streamer trailing down the
  // path behind him (right-aligned: the name ends at him), the balloon OUTSIDE the path over the map, top left
  const band = flightBandGeom(W, H), rspec = streamerSpec(W, H), rib = ribbonAt(W, H, rspec);
  return {
    id: "cut-in", band, panel: "speed", slope: band.slope, fig: { cx: 0.7, top: 0.04, h: 1.0, maxW: 0.42, floor: (cx) => band.bottom(cx) + 0.03 * H },
    // a portrait: the path's right part (overhanging the window and the path: it surges along the path)
    frame: (() => { const x = 0.46 * W, y = band.top(W) - 0.04 * H; return { x, y, w: 1.04 * W - x, h: band.bottom(x) + 0.04 * H - y, fade: "left", head: [0.53, 0.3] }; })(),
    focus: (h) => ({ x: h.x, y: Math.max(band.top(h.x) + 0.1 * H, h.y) }),
    ribbon: rspec,
    // the name ends CLEAR of the figure's box (v5, judge v4 D4: its last letter slid under his hand and cape as he banked:
    // the bank swings his lower half about 3 % of the width left)
    // v10b: the start clears the swallow-tail (streamerTextFrom; was 0.06 W, inside the notch's V)
    text: (g) => ({ from: streamerTextFrom(W, H), to: Math.min(0.6 * W, Math.max(0.34 * W, g.x - 0.035 * W)), align: "right" }),
    // over the map above the path, left of the head; the path's upper edge is its slanted floor
    balloon: (g, head) => {
      const right = Math.max(0.3 * W, Math.min(head.x - 0.05 * W, 0.62 * W)), top = 0.035 * H, bottom = (x) => band.top(x) - 0.03 * H;
      return { side: "left", left: 0.035 * W, right, top, bottom, slide: true, h: Math.max(0.1 * H, bottom(Math.max(0.035 * W, right - 0.3 * W)) - top) };
    },
    // up the path above the streamer, left of the figure, free to break out over the path's upper edge (a sound effect
    // crosses panel borders; the mount keeps the streamer and the balloon off)
    menace: (g) => ({ left: 0.04 * W, right: Math.max(0.3 * W, g.x + 0.1 * g.w), top: 0.1 * H, bottom: rib.y(0.04 * W) }),
    // where the name ends at him: the streamer's snap
    hit: (g, box) => { const x = box.x + box.w - Math.min(box.w * 0.18, 0.05 * W); return { x, y: rib.y(x) }; }
  };
}

/** placeBalloon for either side of the head: "left" puts the box left of the head (its tail to the right). */
export function placeBalloonSide(w, h, head, room, side = "right") {
  if (side !== "left") return placeBalloon(w, h, head, room);
  let x = head.x - Math.min(room.right - room.left, Math.max(w * 0.1, 40)) - w;
  x = Math.max(room.left, Math.min(x, room.right - w));
  // a slanted floor (v4 cut-in: the flight path's upper edge, lower to the left): slide left until the box stands above it
  if (room.slide) for (let i = 0; i < 60 && x > room.left && Math.min(room.bottom(x), room.bottom(x + w)) - h < room.top; i++) x = Math.max(room.left, x - Math.max(4, w * 0.04));
  const floorY = Math.min(room.bottom(x), room.bottom(x + w));
  const y = clamp(head.y - h * 0.55, room.top, Math.max(room.top, floorY - h));
  return { x, y, w, h, tail: { x: head.x, y: head.y } };
}

/* v12 (dev/intro-variants-v12.md, defect 1): the EYES of a portrait (no pose: the picture fills the frame). The skin-patch
   face above is its top (a forehead, or white hair read as skin): page's eye close-up then showed hair. The eye line is
   found from luminance, not skin colour (a grey or blue skin has eyes too): two small dark marks side by side (0.1-0.4 of
   the width apart), each darker than its surroundings and lighter above and below (lids, brows, cheeks), in a band from
   just over the face point to EYE_DOWN under it; the highest row near the strongest pair (a mouth or a chin line under the
   eyes reads as a pair too). d = RGBA of an nw x nh copy (eyesOf: 192 px, high-quality scaling: steady across browsers),
   f = faceFromPixels' { u, v } on that copy. -> { u, v, strength } shares of the picture, or null (no clear pair). */
export const EYE_DOWN = 0.15;
export function eyeLineFromPixels(d, nw, nh, f, { down = EYE_DOWN, up = 0.03, keep = 0.6 } = {}) {
  if (!f || !(nw > 8 && nh > 8)) return null;
  const L = new Float32Array(nw * nh);
  for (let k = 0; k < nw * nh; k++) L[k] = 0.299 * d[k * 4] + 0.587 * d[k * 4 + 1] + 0.114 * d[k * 4 + 2];
  const I = new Float64Array((nw + 1) * (nh + 1)), S = nw + 1;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) I[(y + 1) * S + x + 1] = L[y * nw + x] + I[y * S + x + 1] + I[(y + 1) * S + x] - I[y * S + x];
  const box = (x0, y0, x1, y1) => {
    x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(nw, x1); y1 = Math.min(nh, y1);
    return (I[y1 * S + x1] - I[y0 * S + x1] - I[y1 * S + x0] + I[y0 * S + x0]) / Math.max(1, (x1 - x0) * (y1 - y0));
  };
  const r = Math.max(2, Math.round(nw * 0.035));
  const y0 = Math.max(1, Math.round((f.v - up) * nh)), y1 = Math.min(nh - 2, Math.round((f.v + down) * nh));
  if (y1 < y0) return null;
  const row = (y) => {
    const p = new Float32Array(nw);
    for (let x = 0; x < nw; x++) {
      const v = L[y * nw + x], m = box(x - 2 * r, y - r, x + 2 * r + 1, y + r + 1);
      if (m > 60 && v < 0.6 * m && box(x - r, y - 2 * r, x + r + 1, y - r) > 1.4 * v && box(x - r, y + r + 1, x + r + 1, y + 2 * r + 1) > 1.4 * v) p[x] = (m - v) / m;
    }
    return p;
  };
  const rows = new Map();
  for (let y = y0 - 1; y <= y1 + 1; y++) rows.set(y, row(y));
  const res = [];
  for (let y = y0; y <= y1; y++) {
    const a = rows.get(y - 1), b = rows.get(y), c = rows.get(y + 1), blobs = [];
    let s = -1, m = 0;
    for (let x = 0; x <= nw; x++) {
      const on = x < nw && b[x] + 0.5 * (a[x] + c[x]) > 0.05;
      if (on && s < 0) { s = x; m = 0; }
      if (on) m += b[x] + 0.5 * (a[x] + c[x]);
      if (!on && s >= 0) { if (x - s <= 0.16 * nw) blobs.push({ c: (s + x - 1) / 2, m }); s = -1; }
    }
    let best = 0, cx = null;
    for (let i = 0; i < blobs.length; i++) for (let j = i + 1; j < blobs.length; j++) {
      const dx = (blobs[j].c - blobs[i].c) / nw, w = Math.min(blobs[i].m, blobs[j].m);
      if (dx >= 0.1 && dx <= 0.4 && w > best) { best = w; cx = (blobs[i].c + blobs[j].c) / 2; }
    }
    res.push({ y, w: best, cx });
  }
  const max = Math.max(0, ...res.map((q) => q.w));
  if (!(max > 1)) return null;
  const hit = res.find((q) => q.w >= keep * max);
  return { u: (hit.cx + 0.5) / nw, v: (hit.y + 0.5) / nh, strength: max };
}

/* ---------------- the face: where the close-ups aim ---------------- */
/** A skin pixel (comic art: warm, light, not a saturated red / orange / yellow costume). */
export const isSkin = (r, g, b, a = 255) => a > 160 && r > 95 && g > b && r >= g && g / r >= 0.45 && g / r <= 0.92 && b / r >= 0.3 && b / r <= 0.85 && r - b > 18;

/**
 * The face in a picture, from its skin: the biggest skin patch in the top part of the figure's box (higher patches
 * preferred: a face over a bare hand or a knee), its middle raised a little toward the eyes. d = RGBA pixels of an
 * nw x nh copy of the picture; box = { l, t, r, b } the figure's box in that copy's pixels (the whole copy when none).
 * -> { u, v } shares of the picture, or null (no skin: a mask, a robot, an alien; the caller keeps its head estimate).
 */
export function faceFromPixels(d, nw, nh, box = null) {
  const l = box?.l ?? 0, t = box?.t ?? 0, r = box?.r ?? nw - 1, b = box?.b ?? nh - 1;
  const bh = b - t + 1, y1 = Math.min(b, t + Math.round(bh * 0.55));
  const seen = new Uint8Array(nw * nh), skin = new Uint8Array(nw * nh);
  for (let y = t; y <= y1; y++) for (let x = l; x <= r; x++) { const i = (y * nw + x) * 4; if (isSkin(d[i], d[i + 1], d[i + 2], d[i + 3])) skin[y * nw + x] = 1; }
  const min = Math.max(4, Math.round((r - l + 1) * bh * 0.0025));
  let best = null;
  const stack = [], patch = [];
  for (let y = t; y <= y1; y++) for (let x = l; x <= r; x++) {
    const k = y * nw + x;
    if (!skin[k] || seen[k]) continue;
    let n = 0, sx = 0, sy = 0, top = y, bot = y;
    seen[k] = 1; stack.push(k); patch.length = 0;
    while (stack.length) {
      const q = stack.pop(), qx = q % nw, qy = (q - qx) / nw;
      n++; sx += qx; sy += qy; top = Math.min(top, qy); bot = Math.max(bot, qy); patch.push(q);
      for (const [ax, ay] of [[qx + 1, qy], [qx - 1, qy], [qx, qy + 1], [qx, qy - 1]]) {
        if (ax < l || ax > r || ay < t || ay > y1) continue;
        const a = ay * nw + ax;
        if (skin[a] && !seen[a]) { seen[a] = 1; stack.push(a); }
      }
    }
    if (n < min) continue;
    const cy = sy / n, score = n * (1.15 - (cy - t) / bh);
    if (best && score <= best.score) continue;
    let fx = sx / n, fy = cy - (bot - top) * 0.12;
    // v6 (judge v5 D1: a golden-skinned figure read as one skin patch from the head to the waist, its middle the chest; the
    // page then read the quote over his legs): a patch taller than a head is a whole skin-coloured body: the face is in
    // its top, so its middle is taken from the patch's top rows only (about a head's height), a little under the crown
    if (bot - top > bh * 0.26) {
      const band = top + Math.max(2, Math.round(bh * 0.11));
      let m = 0, mx = 0, my = 0;
      for (const q of patch) { const qx = q % nw, qy = (q - qx) / nw; if (qy <= band) { m++; mx += qx; my += qy; } }
      if (m) { fx = mx / m; fy = Math.min(my / m, top + bh * 0.065); }
    }
    best = { score, x: fx, y: fy };
  }
  return best ? { u: (best.x + 0.5) / nw, v: (best.y + 0.5) / nh } : null;
}
