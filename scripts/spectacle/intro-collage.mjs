// Intro variant "collage" (dev/intro-variant-collage.md), the PURE part: its beats, its score, its composition, its two
// colours and the plan of its cut-letter name. No DOM, no Foundry: dev/test-intro-collage.mjs runs it in node.
//
// The concept (the owner 2026-11-27: a variant in the spirit of the stylish JRPG cut-ins and finish screens: graphic design
// as the image, bold type as the picture, a strong two-colour palette, snap timing; our own design, nothing copied):
//   a POSTER cut from two colours. The character's own colour slashes across the window as one hard diagonal field, an
//   ink SHARD slams in beside it, the figure leaps into the shard as a paper cut-out and is inked by the blow (the shared
//   impact frames draw him as an inked silhouette), then stands in full colour; his NAME is stamped onto the field as a
//   collage of cut-out letters (each letter its own tile of paper, ink or colour, in two faces, tilted, never two alike in a
//   row); the hold is a camera that does not glide but SNAPS (a staircase of hard cuts in, one every two seconds at most,
//   the letters re-cut on each); the exit slashes everything off to the right.
// Camera, layout and rhythm differ from the other variants: a two-colour diagonal split (no rays, no band, no panels, no
// letterbox), the figure LEFT and the name stacked RIGHT, a tilted name block, the snap-step camera, the fastest build.
import { lengthShare } from "./vs-layout.mjs";
import { quoteDue } from "./intro-score.mjs";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.round;

/* ---------------- beats ---------------- */
/** [base, + k x length share, cap as a share of the length] like intro-score SCORE_BEATS: the shortest build of all (the
 *  slash is the entrance), an exit that is a slash too (shorter than the entrance). */
export const COLLAGE_BEATS = Object.freeze({ enter: [170, 30], clash: [500, 120, 0.2], exit: [340, 40] });

/* ---------------- the score ---------------- */
// CUTS: the hold's accents. The camera steps in on each (a hard cut, no ease), the name's letters are re-cut (each tile
// jumps to a new tilt) and the paper slash flicks. One every two seconds at most, none in the first second after the hit
// (the name and the quote are read first), none in the last 0.65 s (the exit is the last event); placed at unequal
// shares of their room (never a clock). With the pose a sound word lands on the hit's release and on the cuts.
export const SNAP = Object.freeze({ first: 1150, gap: 2000, end: 650, max: 4, step: 0.035, balloon: 260, balloonK: 140, pop: 130,
  wordFirst: 380, wordLife: 1700, wordOut: 160, wordMax: 3 });
const SHARES = Object.freeze([[], [0.5], [0.18, 1], [0, 0.46, 1], [0, 0.31, 0.7, 1]]);
/** The snap times (ms) of the hold between the hit C and the exit X. */
export function snapCuts(C, X) {
  const a = C + SNAP.first, b = X - SNAP.end;
  if (b < a) return [];
  const n = Math.min(SNAP.max, Math.floor((b - a) / SNAP.gap) + 1);
  return SHARES[n].map((f) => R(a + (b - a) * f));
}
/** The score: { cuts (= events), balloonAt, full, wordMs, menace, menaceEnd, menaceKinds }. */
export function collageScore(tl, { words = 0, pose = false } = {}) {
  if (!tl || tl.reduced) return { reduced: true, cuts: [], events: [], balloonAt: (tl?.clashMs ?? 0) + 300, full: (tl?.clashMs ?? 0) + 300, wordMs: 0, menace: [], menaceEnd: [], menaceKinds: [] };
  const C = tl.clashMs, X = tl.exitMs, k = lengthShare("intro", tl.endMs);
  const cuts = snapCuts(C, X);
  // the quote snaps up whole (read at once, never typed): after the name, by its due time
  const balloonAt = R(Math.max(C + 160, Math.min(C + SNAP.balloon + SNAP.balloonK * k, quoteDue(tl, words) - SNAP.pop)));
  const out = { cuts, events: cuts, balloonAt, full: balloonAt + SNAP.pop, wordMs: 0, menace: [], menaceEnd: [], menaceKinds: [] };
  // the sound words: with the pose one on the release of the hit; on the cuts (a slash) with or without it
  const cand = [...(pose ? [{ t: C + SNAP.wordFirst, kind: "rumble" }] : []), ...cuts.map((t, i) => ({ t: t + 20, kind: pose && i % 2 ? "rumble" : "slash" }))]
    .filter((w) => w.t <= X - 700);
  const ws = [];
  for (const w of cand) if (ws.length < SNAP.wordMax && (!ws.length || w.t - ws.at(-1).t >= 900)) ws.push(w);
  out.menace = ws.map((w) => R(w.t));
  out.menaceKinds = ws.map((w) => w.kind);
  out.menaceEnd = out.menace.map((t, i) => { const nx = out.menace[i + 1] ?? Infinity; return R(Math.min(t + SNAP.wordLife, nx - SNAP.wordOut - 120, X - 80)); });
  return out;
}

/* ---------------- the composition ---------------- */
/** The split (shares of W): the ink shard's right edge at the top and at the bottom (it leans: wider at the top), the paper
 *  slash beside it, the name's block (right edge, bottom, its tilt), the figure. */
export const COLLAGE = Object.freeze({ shard: [0.64, 0.5], slash: 0.016, slashW: 0.006, nameRight: 0.962, nameBottom: 0.9, tilt: -6,
  nameTop: 0.4, name: 1.45, fig: { cx: 0.3, top: 0.05, h: 0.99, maxW: 0.46 } });
/** The shard's right edge x (px) at y. */
export const shardX = (W, H, y) => (COLLAGE.shard[0] + (COLLAGE.shard[1] - COLLAGE.shard[0]) * (y / Math.max(1, H))) * W;
/** The shard polygon (px; overhanging the window by pad) and the slash line beside its edge. */
export function shardGeom(W, H, pad = 0) {
  const t = -pad, b = H + pad, s = COLLAGE.slash * W;
  return { poly: [[-pad - 0.6 * W, t], [shardX(W, H, t), t], [shardX(W, H, b), b], [-pad - 0.6 * W, b]],
    slash: [[shardX(W, H, t) + s, t], [shardX(W, H, b) + s, b]], deg: (Math.atan2(H, (COLLAGE.shard[1] - COLLAGE.shard[0]) * W) * 180) / Math.PI };
}
/** The name's room (px, before its tilt): from beside the slash to the right edge, its bottom; and the room above it. */
export function nameRoom(W, H) {
  const left = shardX(W, H, COLLAGE.nameBottom * H) - 0.035 * W;   // v2: the name crosses the slash onto the shard (type over the split)
  return { left, right: COLLAGE.nameRight * W, bottom: COLLAGE.nameBottom * H, top: COLLAGE.nameTop * H };
}
/** The composition (intro-layout introComposition's shape; look-intro and prepare read it). */
export function collageComposition(W, H, { quote = true } = {}) {
  const room = nameRoom(W, H), f = COLLAGE.fig;
  return {
    id: "collage", panel: "collage", quote,
    fig: { ...f, floor: () => 1.02 * H },
    // a portrait fills the shard's part of the window, faded toward the field
    frame: { x: 0, y: 0, w: shardX(W, H, H) + 0.02 * W, h: H, fade: "right", head: [0.5, 0.3] },
    focus: (h) => ({ x: h.x, y: h.y }),
    // (prepare lays the kit ribbon out for the hit box; this variant's hit does not read it: the box only has to exist)
    ribbon: { x: (room.left + room.right) / 2 / W, y: COLLAGE.nameBottom - 0.07, deg: 0, rise: 0, dir: 1, len: (room.right - room.left) / W },
    text: () => ({ from: room.left, to: room.right, align: "right", scale: COLLAGE.name }),
    room,
    balloon: (g, head, nameTop = room.top) => ({ side: "right", left: Math.max(shardX(W, H, 0.1 * H) + (COLLAGE.slash + 0.03) * W, 0.45 * W), right: 0.965 * W, top: 0.05 * H,
      bottom: () => Math.max(0.2 * H, nameTop - 0.045 * H) }),
    // the words: over the field above the name, and over the shard above his head (the cover search keeps them off him)
    menace: (g, nameTop = room.top) => ({ left: shardX(W, H, 0) + (COLLAGE.slash + 0.02) * W, right: 0.97 * W, top: 0.05 * H, bottom: Math.max(0.3 * H, nameTop) }),
    menace2: () => ({ left: 0.03 * W, right: shardX(W, H, 0.55 * H) - 0.02 * W, top: 0.05 * H, bottom: 0.55 * H }),
    // the blow lands on his chest (independent of the name: prepare's box and the mount's always agree)
    hit: (g) => ({ x: g.x + g.w * 0.5, y: g.y + g.h * 0.34 })
  };
}

/* ---------------- colour: two colours, ink and paper ---------------- */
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
function hsl(h, s, l) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return rgbHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}
const lin = (v) => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (hex) => { const [r, g, b] = hexRgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrastOf = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
export const INK_C = "#0b0d16", PAPER_C = "#fffdf3";
const inkOrPaper = (bg) => (contrastOf(bg, INK_C) >= contrastOf(bg, PAPER_C) ? INK_C : PAPER_C);
/** Red share R / (R + G + B) under `max` (a big field never a saturated red: plan §3.5 pt 5, as intro-layout's panel). */
function unredC(hex, max = 0.62) {
  const share = (x) => { const c = hexRgb(x); return c[0] / Math.max(1, c[0] + c[1] + c[2]); };
  if (share(hex) < max) return hex;
  // v2 (an orange came out brick brown): first turn the hue toward orange and lift it a little (it stays his colour at full
  // voice); only a colour that cannot get there is dulled toward ink
  const [h, s, l] = rgbHsl(hexRgb(hex));
  if (s >= 0.3 && h >= 15 && h <= 45) {   // the orange family only: a red stays red, deepened (value: the owner's red-on-red ruling)
    const base = h;
    for (let d = 0; base + d <= 45; d += 2) for (const dl of [0, 0.03, 0.06]) { const x = hsl(base + d, s, Math.min(0.6, l + dl)); if (share(x) < max) return x; }
  }
  let c = hexRgb(hex);
  const to = [150, 72, 46];   // v2: dulled toward a warm brick (a cool ink turned crimson into magenta, a dark one into mud)
  for (let k = 0; k < 16 && c[0] / Math.max(1, c[0] + c[1] + c[2]) >= max; k++) c = c.map((v, i) => v + (to[i] - v) * 0.16);
  return rgbHex(c);
}
/** Pink or magenta (OKLCH hue 290..360 / 0..15, C >= 0.04, L >= 0.3: the owner's band): turned the shortest way out. */
function oklch(hex) {
  const [r, g, b] = hexRgb(hex).map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { L, C: Math.hypot(A, B), h: ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360 };
}
export const pinkC = (hex) => { const o = oklch(hex); return o.C >= 0.04 && o.L >= 0.3 && (o.h >= 290 || o.h <= 15); };
function unpinkC(hex) {
  if (!pinkC(hex)) return hex;
  const [h, s, l] = rgbHsl(hexRgb(hex));
  for (let d = 3; d <= 180; d += 3) for (const sg of [1, -1]) { const c = hsl(h + sg * d, s, l); if (!pinkC(c)) return c; }
  return hsl(h, 0, l);
}
/** The default field when no colour was picked: our own cobalt (the house blue panel's family, at full voice). */
export const COLLAGE_DEFAULT = "#2448e0";
/** The two colours from the show's palette (intro-layout introPalette + separatePanel; the accent keeps the primary's hue):
 *  hot = the character's own colour at full voice (the field: saturated, mid-light; never a saturated red over the window,
 *  never pink), deep = the same hue deep (a letter on paper), light = the same hue pale (sound words), sec = the secondary
 *  when picked (one tile style), else none. All derived, pure. */
export function collageColors(pal) {
  const src = pal?.c1 && /^#[0-9a-f]{6}$/i.test(pal.accent ?? "") ? pal.accent : COLLAGE_DEFAULT;
  // the hue of the panel family (introPalette keeps the primary's hue in base / ray; its accent is pulled toward red)
  // (only when it is the same family: a yellow primary gets a blue panel there, never here)
  const hd = (a, b) => { const d = Math.abs(rgbHsl(hexRgb(a))[0] - rgbHsl(hexRgb(b))[0]) % 360; return Math.min(d, 360 - d); };
  const fam = pal?.c1 && /^#[0-9a-f]{6}$/i.test(pal.ray ?? "") && hd(pal.ray, src) <= 40 ? pal.ray : src;
  const [h] = rgbHsl(hexRgb(fam)), [, s0] = rgbHsl(hexRgb(src));
  const grey = s0 < 0.12;
  const yellow = !grey && h >= 40 && h <= 75;
  const hot = unredC(unpinkC(unredC(grey ? hsl(h, 0.04, 0.6) : hsl(h, clamp(Math.max(s0, 0.74), 0, 0.92), yellow ? 0.54 : 0.47))));   // (the pink turn may lift the red share again)
  const [hh, hs] = rgbHsl(hexRgb(hot));
  const deep = unpinkC(hsl(hh, Math.min(0.85, hs), 0.22)), light = unpinkC(hsl(hh, Math.min(0.9, hs), 0.82)), lighter = unpinkC(hsl(hh, Math.min(0.9, hs), 0.92));
  const sec = pal?.c2 && /^#[0-9a-f]{6}$/i.test(pal.sec ?? "") ? pal.sec : null;
  return { hot, hotInk: inkOrPaper(hot), deep, light, lighter, sec, secInk: sec ? inkOrPaper(sec) : null };
}
/** The sound words' colours (LETR `colors`, light to deep): paper and the field's own pale tones (they stand on the field). */
export const collageWordColors = (pal) => { const c = collageColors(pal); return [PAPER_C, c.lighter, c.light]; };
/** OKLab distance of two #rrggbb (local: intro-layout imports this file). */
export function labDistC(a, b) {
  const lab = (hex) => { const o = oklch(hex), r = (o.h * Math.PI) / 180; return [o.L, o.C * Math.cos(r), o.C * Math.sin(r)]; };
  const x = lab(a), y = lab(b);
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}
/** The impact frame's two colours (LETR `colors` [lettering, paper]): the secondary when picked, else the field's own pale
 *  tone, then paper; each kept away (`near`, OKLab) from the figure's telling colours (`tones`), else the farthest. */
export function collageImpactColors(pal, tones = [], near = 0.16) {
  const c = collageColors(pal);
  const fig = (Array.isArray(tones) ? tones : []).filter((t) => /^#[0-9a-f]{6}$/i.test(t));
  const far = (x) => (fig.length ? Math.min(...fig.map((t) => labDistC(x, t))) : 1);
  const list = [...new Set([c.sec, c.light, PAPER_C, c.hot].filter(Boolean))];
  const a = list.find((x) => far(x) >= near) ?? [...list].sort((p, q) => far(q) - far(p))[0];
  const rest = list.filter((x) => x !== a && labDistC(x, a) >= 0.08);
  const b = rest.find((x) => far(x) >= near) ?? rest.sort((p, q) => far(q) - far(p))[0] ?? PAPER_C;
  return [a, b];
}

/* ---------------- the cut-letter name ---------------- */
// Each letter its own tile: a STYLE (paper with an ink letter, ink with a paper letter, the field's colour, or the
// secondary), a FACE (the condensed title face, or a bold serif cut from another page), a tilt, a size and a lift, all
// seeded from the name (every seat, prepare and the mount draw the same). Rules: never two tiles of one style side by
// side, never two serif letters side by side, a word's first letter the biggest; punctuation is no tile (a small bare
// glyph). Nothing repeats as a unit: the draw is seeded, not a cycle.
const hash = (s) => { let x = 2166136261; for (const ch of String(s)) { x ^= ch.codePointAt(0); x = Math.imul(x, 16777619); } return x >>> 0; };
export function rng(seed) { let s = hash(seed) || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const LETTER = /[\p{L}\p{N}]/u;
export const TILE = Object.freeze({ rot: [1.5, 7], first: 1.16, k: [0.9, 1.06], lift: 0.06, serif: 0.34 });
/** -> [[{ ch, tile, style, face, rot, k, dy }]] one list per word. sec = whether a secondary tile style exists. */
export function tilePlan(text, { sec = false, seed = "" } = {}) {
  const r = rng(`${seed}|${text}`);
  const styles = sec ? ["paper", "ink", "hot", "sec"] : ["paper", "ink", "hot"];
  const weights = sec ? [0.36, 0.34, 0.15, 0.15] : [0.42, 0.4, 0.18];
  const pick = (not) => { const opts = styles.map((s, i) => [s, weights[i]]).filter(([s]) => s !== not); let u = r() * opts.reduce((a, [, w]) => a + w, 0); for (const [s, w] of opts) { if ((u -= w) <= 0) return s; } return opts.at(-1)[0]; };
  let last = null, lastFace = "sans", sign = r() < 0.5 ? -1 : 1;
  return String(text).trim().split(/\s+/).filter(Boolean).map((word) => {
    let first = true;
    return [...word].map((ch) => {
      if (!LETTER.test(ch)) return { ch, tile: false, style: "bare", face: "sans", rot: 0, k: 0.86, dy: 0 };
      const style = pick(last);
      const face = lastFace !== "serif" && !first && r() < TILE.serif ? "serif" : "sans";
      sign = r() < 0.78 ? -sign : sign;                                      // mostly alternating, never a strict cycle
      const rot = sign * (TILE.rot[0] + (TILE.rot[1] - TILE.rot[0]) * r());
      const k = first ? TILE.first : TILE.k[0] + (TILE.k[1] - TILE.k[0]) * r();
      const dy = (r() * 2 - 1) * TILE.lift;
      last = style; lastFace = face; first = false;
      return { ch, tile: true, style, face, rot: Math.round(rot * 10) / 10, k: Math.round(k * 1000) / 1000, dy: Math.round(dy * 1000) / 1000 };
    });
  });
}
/** A tile's tilt after the n-th cut (n = 0: its first; the re-cut keeps its side, a new size of tilt). */
export const recut = (t, n, seed = "") => { if (!t.tile || !n) return t.rot; const r = rng(`${seed}|${t.ch}|${n}|${t.rot}`); return Math.round(Math.sign(t.rot || 1) * (TILE.rot[0] + (TILE.rot[1] - TILE.rot[0]) * r()) * 10) / 10 * (r() < 0.3 ? -1 : 1); };
/** Stack the words (one row each) when there are at most three and the longest is not too long, else let them flow. */
export const stackWords = (words) => words.length > 1 && words.length <= 3 && Math.max(...words.map((w) => w.length)) <= 12;
/** The name's size: the base shrunk to fit w x h px (natural w0 x h0 measured at base), not under the floor. */
export function fitName(w0, h0, room, base, floor) {
  const k = Math.min(1, room.w / Math.max(1, w0), room.h / Math.max(1, h0));
  return Math.max(floor, base * k);
}
/** The tilted box's bounds (px) of a w x h box at (x, y) turned by deg about its centre. */
export function turnedBounds(x, y, w, h, deg) {
  const a = (deg * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const bw = w * c + h * s, bh = w * s + h * c, cx = x + w / 2, cy = y + h / 2;
  return { x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh };
}
