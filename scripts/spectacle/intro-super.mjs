// Intro variant "super" (Superatak / Super move): the PURE part (no DOM, no Foundry: dev/test-intro-super.mjs runs it in
// node). Report: dev/intro-variant-super.md. The quality target is the super-move and character-intro cut-in of 2D fighting
// games drawn on depth planes (a quality and style target only: nothing of any game is copied, no asset, no screen, no name).
// What it takes from that grammar, in our own design:
//   - a 2D figure on DEPTH PLANES under ONE moving camera: the stage (far), its backlight (behind him), the figure, the rush
//     lines (near) and the name card (nearest) each follow the same camera path at their own depth (parallax, `planeTransform`);
//   - ANTICIPATION: he is a backlit silhouette (rim light only, the stage in shadow) while the camera eases BACK (the
//     counter-move) and he coils; then the camera RUSHES in on his face, rolling, accelerating;
//   - the HIT: a hard cut under LETR's slam (the full-field negative hides it) to the hero framing, the lights come on (the
//     stage lit, his shade lifted), the name slams onto its card, everything held still through the hit-stop;
//   - his own motion is held on TWOS (12 drawings a second) in the build and on THREES (8) in the hold while the camera
//     glides on every frame (`onTwos`): the held-drawing look of hand animation over a smooth camera;
//   - camera SHAKE WITH INTENT: a few decaying kicks along the blow's line, never a random jitter (`superShake`);
//   - DRAMATIC LIGHT: one backlight in the character's own hue (the aura), a rim on his edges, the shade on him; at most one
//     power FLARE every two seconds in the hold (`accents`: the light swells, he flexes, the camera leans in, a sound word);
//   - the exit is a camera DOLLY THROUGH him with a roll and the card whipped off, then a hard cut back to the table.
// Layout (unlike the four others): the figure left of centre, the name card in the lower right, the balloon upper right.
import { lengthShare } from "./vs-layout.mjs";
import { quoteDue, typeOn } from "./intro-score.mjs";
import { unpink, unblush } from "./intro-layout.mjs";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.round;

export const SUPER_ID = "super";
/** The beats (intro-score SCORE_BEATS row: [base, + k x length share, cap as a share of the length]): the longest build of
 *  the variants (the anticipation and the rush), an exit faster than it (the dolly through). */
export const SUPER_BEATS = Object.freeze({ enter: [200, 60], clash: [820, 220, 0.28], exit: [460, 140] });
/** Timing (ms):
 *  rush        the camera's rush into the face before the hit [base, + k]
 *  accentFirst the first power flare after the hit; accentGap between flares; accentEnd the last one this long before the exit
 *  accentMs    a flare's length; pop = the balloon's pop; wordFirst = the pose's word after the hit; wordLife = a word's
 *  longest stand; wordClear = a word has left this long before the next is born; wordMin = a word shorter than this is dropped */
export const SUPER = Object.freeze({ rush: [400, 140], accentFirst: 1700, accentGap: 2300, accentEnd: 900, accentMs: 520,
  pop: 170, wordFirst: 420, wordLife: 1700, wordClear: 140, wordMin: 520, wordMax: 4, wordGap: 700 });

/** The score: the rush's start, the flares through the hold, the quote's timing and the sound words. -> { rush, accents,
 *  events (= accents), balloonAt, full, wordMs, menace, menaceEnd, menaceKinds }. The static version has none of them. */
export function superScore(tl, { words = 0, pose = false } = {}) {
  if (!tl || tl.reduced) {
    const at = (tl?.clashMs ?? 0) + 300;
    return { reduced: true, rush: 0, accents: [], events: [], balloonAt: at, full: at, wordMs: 0, menace: [], menaceEnd: [], menaceKinds: [] };
  }
  const C = tl.clashMs, X = tl.exitMs, k = lengthShare("intro", tl.endMs);
  const rush = R(Math.max(tl.enterMs, C - (SUPER.rush[0] + SUPER.rush[1] * k)));
  const accents = [];
  for (let t = C + SUPER.accentFirst; t <= X - SUPER.accentEnd; t += SUPER.accentGap) accents.push(R(t));
  // the quote: the balloon pops after the hit (later in a longer intro), its words typed in, all of it read by the due time
  const due = quoteDue(tl, words);
  const balloonAt = R(Math.max(C + 200, Math.min(C + 420 + 200 * k, due - SUPER.pop)));
  const wordMs = typeOn(words, balloonAt + SUPER.pop, due);
  const full = balloonAt + SUPER.pop + wordMs * Math.max(0, words - 1);
  // the words: with the pose a rumble once the hit has settled; every flare brings its own power word (born from the light)
  const cand = [...(pose && C + SUPER.wordFirst <= X - 900 ? [{ t: R(C + SUPER.wordFirst), kind: "rumble" }] : []), ...accents.map((a) => ({ t: a + 60, kind: "powerup" }))];
  const picked = [];
  for (const w of cand) if (picked.length < SUPER.wordMax && (!picked.length || w.t - picked.at(-1).t >= SUPER.wordGap)) picked.push(w);
  const endOf = (list) => list.map((w, i) => R(Math.min(i + 1 < list.length ? list[i + 1].t - SUPER.wordClear : Infinity, w.t + SUPER.wordLife, X - 120)));
  let ws = picked;
  for (let guard = 0; guard < 6; guard++) { const e = endOf(ws), bad = ws.findIndex((w, i) => e[i] - w.t < SUPER.wordMin); if (bad < 0) break; ws = ws.filter((_, i) => i !== bad); }
  return { rush, accents, events: accents, balloonAt, full, wordMs, menace: ws.map((w) => w.t), menaceEnd: endOf(ws), menaceKinds: ws.map((w) => w.kind) };
}

/* ---------------- the camera ---------------- */
/** The camera's path over the whole show: keys { t, x, y, s, r, ease } (x / y = the world's shift in shares of H, s = the
 *  zoom, r = the roll in degrees, ease = the easing to the next key). Establishing shot (slightly pushed in, rolled), the
 *  counter-move back while he coils, the rush into his face (accelerating, the roll swinging over), the CUT at the hit to
 *  the hero framing (exactly the rest: identity) held through the hit-stop, one slow drift through the hold (a slow push,
 *  a little roll and slide; a longer intro: a slower camera, not more moves), a lean in on each flare, and the dolly
 *  through him at the exit. */
export const CAMERA = Object.freeze({ open: { s: 1.07, r: -4, x: 0.02, y: 0.012 }, back: { s: 1.02, r: -5.5, x: 0.03, y: 0.018 },
  peak: { s: 1.6, r: 3.5, x: -0.035, y: 0.045 }, hold: { s: [0.03, 0.025], r: 1.2, x: -0.012, y: -0.004 }, out: { s: 1.8, r: 7, x: -0.05, y: 0.012 }, lean: 0.014 });
export const RUSH_EASE = "cubic-bezier(.5,0,.85,.45)";    // accelerating into the face (real-figure pass: felt from its first third, not only in its last frames)
export const OUT_EASE = "cubic-bezier(.6,0,.9,.4)";
export function superCamera(tl, sc, { hitstop = 150 } = {}) {
  const C = tl.clashMs, X = tl.exitMs, E = tl.endMs, k = lengthShare("intro", E);
  const A = Math.max(1, Math.min(sc.rush, C - 2)), H0 = C + hitstop;
  const o = CAMERA.open, b = CAMERA.back, p = CAMERA.peak, ho = CAMERA.hold, out = CAMERA.out;
  const rest = { x: 0, y: 0, s: 1, r: 0 }, end = { x: ho.x, y: ho.y, s: 1 + ho.s[0] + ho.s[1] * k, r: ho.r };
  const drift = (t) => { const u = clamp((t - H0) / Math.max(1, X - H0), 0, 1); return { x: end.x * u, y: end.y * u, s: 1 + (end.s - 1) * u, r: end.r * u }; };
  const keys = [
    { t: 0, ...o, ease: "cubic-bezier(.3,0,.5,1)" },
    { t: A, ...b, ease: RUSH_EASE },
    { t: C - 1, ...p, ease: "steps(1, end)" },
    { t: C, ...rest, ease: "steps(1, end)" },
    { t: H0, ...rest, ease: "linear" }
  ];
  for (const a of sc.accents ?? []) {
    if (a < H0 + 200 || a + SUPER.accentMs > X) continue;
    const peak = a + 130, back = a + SUPER.accentMs, d = drift(peak);
    keys.push({ t: a, ...drift(a), ease: "cubic-bezier(.2,.8,.3,1)" }, { t: peak, ...d, s: d.s + CAMERA.lean, ease: "cubic-bezier(.4,0,.4,1)" }, { t: back, ...drift(back), ease: "linear" });
  }
  keys.push({ t: X, ...end, ease: OUT_EASE }, { t: E, ...out });
  return keys.sort((a, b2) => a.t - b2.t);
}
/** A plane's transform for a camera key at `depth` (0 = infinitely far, 1 = the figure's plane, > 1 = nearer than him):
 *  the shift and the zoom scaled by the depth (parallax), the roll by `roll` (a far plane rolls less), `base` = its own
 *  scale on top (the stage overscans so a roll and a shake never show its edge). Origin: the camera's pivot (the face). */
export function planeTransform(key, depth, H, { roll = 1, base = 1 } = {}) {
  const s = (1 + (key.s - 1) * depth) * base;
  return `translate(${(key.x * H * depth).toFixed(1)}px, ${(key.y * H * depth).toFixed(1)}px) rotate(${(key.r * roll).toFixed(3)}deg) scale(${s.toFixed(4)})`;
}
/** The planes and their depths. */
export const PLANES = Object.freeze({ stage: { depth: 0.55, roll: 0.45, base: 1.12 }, aura: { depth: 0.75, roll: 0.75 }, figure: { depth: 1, roll: 1 },
  rush: { depth: 1.5, roll: 1.2 }, card: { depth: 1.18, roll: 0.6 } });
/** The shake with intent: kicks ALONG the blow's line (deg, screen: 0 = right, 90 = down), each held two frames, decaying,
 *  on the release of the hit-stop; a small one on each flare. -> keys { t, dx, dy, ease } in shares of H. */
export const SHAKE = Object.freeze({ amp: 0.016, steps: [1, -0.62, 0.36, -0.16, 0.05], frame: 42, flare: 0.3 });
export function superShake(tl, sc, { hitstop = 150, dir = 20 } = {}) {
  const ux = Math.cos((dir * Math.PI) / 180), uy = Math.sin((dir * Math.PI) / 180);
  const keys = [{ t: 0, dx: 0, dy: 0, ease: "steps(1, end)" }];
  const kick = (t0, a) => {
    SHAKE.steps.forEach((m, i) => keys.push({ t: t0 + i * SHAKE.frame, dx: ux * a * m, dy: uy * a * m, ease: "steps(1, end)" }));
    keys.push({ t: t0 + SHAKE.steps.length * SHAKE.frame, dx: 0, dy: 0, ease: "steps(1, end)" });
  };
  kick(tl.clashMs + hitstop, SHAKE.amp);
  for (const a of sc.accents ?? []) if (a + 400 < tl.exitMs) kick(a + 130, SHAKE.amp * SHAKE.flare);
  keys.push({ t: tl.endMs, dx: 0, dy: 0 });
  return keys;
}

/* ---------------- held drawings ---------------- */
/** Keys of a motion held on twos (fps 12) or threes (8): fn(u) sampled every 1000 / fps ms from t0 to t1 (u = 0..1), each
 *  held until the next (steps): the figure's own drawings change at that rate while the camera moves every frame. */
export function onTwos(t0, t1, fn, fps = 12) {
  const step = 1000 / fps, n = Math.max(1, Math.ceil((t1 - t0) / step - 1e-6)), out = [];
  for (let i = 0; i <= n; i++) { const t = i === n ? t1 : t0 + i * step; out.push({ t: R(t * 10) / 10, ...fn(n ? Math.min(1, (t - t0) / Math.max(1, t1 - t0)) : 1), easing: "steps(1, end)" }); }
  return out;
}
export const easeIn = (u) => u * u * u;
export const easeOut = (u) => 1 - (1 - u) ** 3;
export const easeInOut = (u) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
/** The figure's own pose at a moment (scale x / y, lift in shares of H, lean in degrees): coiled in the build, uncoiling into
 *  the hit (stretched toward the camera), breathing in the hold, leaning into the camera's dolly at the exit. */
export const POSE = Object.freeze({ coil: { sx: 1.025, sy: 0.955, y: 0.012, r: -1.4 }, reach: { sx: 0.975, sy: 1.045, y: -0.014, r: 1.6 },
  breath: { s: 0.012, y: 0.005, r: 0.6, ms: 2600 }, lean: { sx: 0.99, sy: 1.03, y: -0.01, r: 2.2 } });
const mix = (a, b, u) => ({ sx: a.sx + (b.sx - a.sx) * u, sy: a.sy + (b.sy - a.sy) * u, y: a.y + (b.y - a.y) * u, r: a.r + (b.r - a.r) * u });
const REST = Object.freeze({ sx: 1, sy: 1, y: 0, r: 0 });
export function figurePose(t, tl, sc, { hitstop = 150 } = {}) {
  const C = tl.clashMs, X = tl.exitMs, E = tl.endMs, A = Math.min(sc.rush, C - 2), H0 = C + hitstop;
  if (t < A) return mix(REST, POSE.coil, easeOut(t / Math.max(1, A)));
  if (t < C) return mix(POSE.coil, POSE.reach, easeIn((t - A) / Math.max(1, C - A)));
  if (t < H0) return { ...REST };
  if (t < X) {
    const w = (2 * Math.PI * (t - H0)) / POSE.breath.ms, b = POSE.breath;
    return { sx: 1 - b.s * 0.4 * Math.sin(w), sy: 1 + b.s * Math.sin(w), y: -b.y * Math.sin(w), r: b.r * Math.sin(w + 1.1) };
  }
  return mix(REST, POSE.lean, easeIn((t - X) / Math.max(1, E - X)));
}
export const poseTransform = (p, H) => `translateY(${(p.y * H).toFixed(1)}px) rotate(${p.r.toFixed(3)}deg) scale(${p.sx.toFixed(4)}, ${p.sy.toFixed(4)})`;

/* ---------------- light ---------------- */
function hexRgb(hex) { return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)); }
function rgbHex(c) { return `#${c.map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, "0")).join("")}`; }
function hueSat(hex) {
  const [r, g, b] = hexRgb(hex).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn, l = (mx + mn) / 2;
  if (!d) return [0, 0];
  const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, d / (1 - Math.abs(2 * l - 1))];
}
function hsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs((((h % 360) + 360) % 360 / 60) % 2 - 1)), m = l - c / 2, hh = ((h % 360) + 360) % 360;
  const [r, g, b] = hh < 60 ? [c, x, 0] : hh < 120 ? [x, c, 0] : hh < 180 ? [0, c, x] : hh < 240 ? [0, x, c] : hh < 300 ? [x, 0, c] : [c, 0, x];
  return rgbHex([(r + m) * 255, (g + m) * 255, (b + m) * 255]);
}
/** The backlight in the character's OWN hue (the panel's: owner 2026-11-27 item 2): `light` = the glow and the shafts,
 *  `core` = the hot middle and the rim on his edges (nearly white, tinted). Never pink, never a light red that reads
 *  salmon (a red hero is lit in a fiery orange): the lettering guards (unpink, unblush) applied to light. */
export function superLight(pal) {
  const [h, s] = hueSat(pal?.ray ?? "#2f6fd0"), grey = s < 0.12;
  const sat = grey ? 0.08 : clamp(s * 1.15, 0.55, 0.95);
  return { light: unblush(unpink(hsl(h, sat, 0.66))), core: unblush(unpink(hsl(h, grey ? 0.06 : 0.85, 0.9))) };
}

/* ---------------- the composition ---------------- */
/** Where everything goes (intro-layout introComposition's shape): the figure left of centre on the stage, cut by the lower
 *  edge (a portrait fills the left half, fading into the stage); the backlight behind his upper chest; the name card in
 *  the lower right (a flat card tilted a hair, rising to the left: toward him); the balloon in the upper right, its tail to
 *  his mouth; the sound words right of him between the balloon and the card, or over his shoulder. */
// Real-figure pass: a cut-out is framed bigger and lower (h 1.12 of the window from 0.1 down: cut about the knees, his head
// a tenth of the window under the top edge, so the camera's push and roll never press his hair on the edge; at 1.0 from
// 0.05 a real standing figure's crown touched the top edge through the whole hold)
export const SUPER_LAYOUT = Object.freeze({ figCx: 0.3, figTop: 0.1, figH: 1.12, card: { x0: 0.5, x1: 0.985, y: 0.765, deg: 2.5, from: 0.53, to: 0.955, scale: 1.05 } });
export function superComposition(W, H, { quote = true } = {}) {
  const c = SUPER_LAYOUT.card;
  return {
    id: SUPER_ID, panel: "stage", quote,
    fig: { cx: SUPER_LAYOUT.figCx, top: SUPER_LAYOUT.figTop, h: SUPER_LAYOUT.figH, maxW: 0.5, floor: () => 1.03 * H },
    frame: { x: 0, y: 0, w: 0.54 * W, h: H, fade: "right", head: [0.5, 0.3] },
    // the backlight's centre: behind his upper chest (the rays' focus in the other variants)
    focus: (h) => ({ x: clamp(h.x, 0.12 * W, 0.5 * W), y: clamp(h.y + 0.2 * H, 0.25 * H, 0.6 * H) }),
    ribbon: { x: (c.x0 + c.x1) / 2, y: c.y, deg: c.deg, rise: 0.04, dir: -1, len: c.x1 - c.x0 },
    text: () => ({ from: c.from * W, to: c.to * W, align: "left", scale: c.scale }),
    balloon: (g, head) => ({ side: "right", left: clamp(head.x + 0.05 * W + 0.06 * (g?.h ?? H), 0.5 * W, 0.62 * W), right: 0.965 * W, top: 0.05 * H, bottom: () => 0.52 * H }),
    menace: () => ({ left: 0.5 * W, right: 0.97 * W, top: 0.3 * H, bottom: 0.64 * H }),
    menace2: () => ({ left: 0.03 * W, right: 0.5 * W, top: 0.06 * H, bottom: 0.5 * H }),
    // the blow lands on his chest (the cut lands on him: the shadow frame draws him where he stands)
    hit: (g) => ({ x: g.x + g.w * 0.5, y: (g.face ?? g.head).y + 0.14 * g.h })
  };
}

/** The sound words' colours (LETR `colors`, light to deep: intro-layout wordColors' "super" row): power words in the
 *  light's own hue, a white-hot core then the full colour, from the PRIMARY when it was picked (the default: a violet
 *  power ramp); never pink, never a salmon red. */
export const SUPER_WORDS = Object.freeze(["#ece8ff", "#a99bff", "#7258ff"]);
export function superWordColors(pal) {
  if (!pal?.c1 || !/^#[0-9a-f]{6}$/i.test(pal.accent ?? "")) return [...SUPER_WORDS];
  const [h, s] = hueSat(pal.accent);
  if (s < 0.08) return ["#f4f4f8", "#c9cbd6", "#9a9db0"];                 // a grey hero: a cold steel light
  return [[0.7, 0.93], [1, 0.74], [1, 0.6]].map(([k, l]) => unblush(unpink(hsl(h, clamp(s * k, 0.35, 0.95), l))));
}
