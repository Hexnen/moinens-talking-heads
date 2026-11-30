// LOGO INTRO, the score: every beat of the logo intro as a pure function of time (dev/logo-intro.md). No Foundry, no DOM.
// The renderer (logo-gl.mjs) asks this file for one frame: the lights to draw (frameLights), the camera (cameraAt) and
// the logo's light and focus (logoAt); the soundtrack (assets/sounds/logo-intro/) is cut to the same BEATS.
//
// The idea, after the GTA V logo intro (darkness, out-of-focus lights sweeping and pulsing, a fight heard and never
// seen, then the logo): a lens left open at the edge of a superhero fight. Nobody is on screen. A speedster in the
// Makkari (Eternals) way is only a golden light: she tears past out of focus, something explodes off frame, she
// circles faster and faster, the lights are sucked to the middle, a sonic boom, and the logo stands there lit from
// behind. She orbits it once (its edges catch her light), a sheen crosses it, a glint, a breath, and she snatches it
// away.
//
// Frame units: the frame is 1 high, x runs -A/2..A/2 (A = width / height), y points UP. Times are seconds from the
// show's start. A light is one instance for the renderer: a capsule from a to b (a disc when a == b) of radius r,
// colour = HDR rgb (already times its intensity), soft (0 = a hard-edged bokeh disc, 1 = a gaussian glow), rim (the
// bright rim of a real bokeh disc), cat (the cat's-eye clip of a lens near the frame's edge).
import { clamp as clampTo } from "../util.mjs";

export const LOGO_MS = 23000;   // v3: the music's 20 s, then the logo holds through the track's own decay and a tail
export const LOGO_S = LOGO_MS / 1000;
/** Floats per light instance: ax, ay, bx, by, r, R, G, B, soft, rim, cat, spare. */
export const STRIDE = 12;
export const MAX_LIGHTS = 640;
/** The cinema frame (2.39:1) inside the window; the bars slide in at the start and out at the end. */
export const SCOPE = 2.39;

/** The beat sheet (seconds), laid on the music: the first 20 s of "Runnin'" (Creed II soundtrack; source and cut in
 *  assets/sounds/logo-intro/ATTRIBUTION.md). Measured from the track (dev/logo-mix.py --report): ~101 bpm, its opening
 *  boom at 1.02, the second section's sub hit at 5.85, two big sub hits at 8.56 and 9.11, the third section at 13.05,
 *  the climax at 17.85 (the loudest moment), a loud tail to ~19.5 and a natural decay to 20. The soundtrack mixer reads
 *  these through dev/logo-beats.mjs. */
export const BEATS = Object.freeze({
  fadeIn: [0, 0.35],
  open: 1.02,                  // the music's first boom: the city's lights bloom up out of the dark
  drift: [1.3, 5.2],           // a slow, big, far light drifts across (a car on a bridge, seen through the glass)
  farGlints: [2.0, 3.18, 3.77],
  farZips: [4.64, 4.95],       // something fast, far: twice
  pass1: [5.6, 6.1],           // the first near pass, centred on the second section's hit (5.85)
  impact: 8.56,                // an explosion off frame, right (the first big sub hit)
  thuds: [9.11, 12.47],        // distant slams (sub hits)
  rally: [10.07, 10.66, 11.25, 11.55, 11.85, 12.14],
  impact2: 13.05,              // the third section: a nearer blast off frame, left
  rally2: [14.22, 15.12, 15.72, 16.02, 16.31, 16.6],
  inhale: [16.9, 17.77],       // everything is swirled to the middle while the music swells
  hit: 17.85,                  // the climax: the sonic boom, the logo stands there
  focus: 18.2,                 // the logo is sharp (v3: a quicker rack, 0.35 s)
  orbit: [18.02, 18.95],       // she circles the logo once (behind it), on the loud tail's beats
  sweep: [18.75, 19.15],       // a sheen crosses the logo
  glint: 19.18,
  back: [19.24, 19.56],        // v3: the music's last loud beat (19.39): she tears past BEHIND the logo, re-lighting it
  glint2: 20.9,                // v3: in the hold, a small second glint (upper left)
  hold: [19.6, 22.05],         // v3: the music lets go and the logo stays, alone and lit, the world breathing behind it
  exit: [22.05, 22.35],        // the last pass, in front, right to left: she takes the logo, the full stop
  fadeOut: [22.25, 23.0]
});

/* ---------------- small maths ---------------- */
export const clamp = (v, lo = 0, hi = 1) => clampTo(v, lo, hi);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - (1 - clamp(t)) ** 3;
const easeIn = (t) => clamp(t) ** 2.2;
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));
/** A single decaying pulse: 0 before t0, a fast attack, then exp decay. */
export const pulse = (t, t0, attack, decay) => (t < t0 ? 0 : t < t0 + attack ? (t - t0) / attack : Math.exp(-(t - t0 - attack) / decay));
/** Deterministic PRNG (mulberry32). */
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash1 = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
/** Smooth value noise in -1..1. */
const noise1 = (x) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return (hash1(i) * (1 - u) + hash1(i + 1) * u) * 2 - 1; };
/** Three octaves of it (about -1..1): organic drift, breathing and flicker, never a sine's metronome. */
export const fbm = (x) => noise1(x) * 0.57 + noise1(x * 2.13 + 19.1) * 0.29 + noise1(x * 4.37 + 41.7) * 0.14;
/** A damped spring kicked at t0 (0 before; swings through 0 and settles): follow-through and settle of a hit. */
export const springKick = (t, t0, hz, tau) => (t < t0 ? 0 : Math.exp(-(t - t0) / tau) * Math.sin((t - t0) * hz * Math.PI * 2));
/** The same spring released from 1 at t0 (1 at t0, overshoots below 0, settles to 0). */
const springFrom = (t, t0, hz, tau) => (t < t0 ? 0 : Math.exp(-(t - t0) / tau) * Math.cos((t - t0) * hz * Math.PI * 2));
const easeInOut = (x) => { x = clamp(x); return x < 0.5 ? 4 * x * x * x : 1 - ((-2 * x + 2) ** 3) / 2; };

/* ---------------- palette (HDR-ish linear rgb) ---------------- */
// Makkari's light: a white-hot core, gold, amber, a deep ember red; against it the cold of the overcast beach and the
// other hero's blue (the GTA intro's police red/blue, turned superhero: gold against steel blue).
export const PAL = Object.freeze({
  core: [1.0, 0.93, 0.78], gold: [1.0, 0.7, 0.26], amber: [1.0, 0.45, 0.1], ember: [0.9, 0.18, 0.05],
  steel: [0.14, 0.32, 0.86], teal: [0.1, 0.46, 0.66], ice: [0.55, 0.72, 1.0], violet: [0.46, 0.22, 0.86]
});
const mix3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

/* ---------------- the fixed cast of lights (made once, seeded) ---------------- */
const R0 = rng(0x10901);
/** The out-of-focus field: far lights that breathe, drift at their depth, answer every pass a moment late (by their
 *  distance from it), are swirled into the middle and blown out. Through the frosted glass they are big soft masses of
 *  colour, not discs (the GTA V intro's city lights). */
const FIELD = Array.from({ length: 15 }, (_, i) => {
  const warm = i % 4 === 1, red = i % 9 === 4;
  const col = red ? PAL.ember : warm ? mix3(PAL.amber, PAL.gold, R0()) : mix3(PAL.steel, i % 3 ? PAL.teal : PAL.violet, R0() * 0.35);
  const key = i % 5 === 0;
  const z = R0();
  return {
    x: (R0() - 0.5) * 1.9, y: (R0() - 0.5) * 0.8, z, r: (0.12 + R0() ** 1.3 * 0.22) * (0.75 + 0.5 * z), col,
    i: (warm ? 0.3 : 0.26) * (0.45 + R0()) * (key ? 0.5 : 0.25), ph: R0() * 60, sp: 0.4 + R0() * 1.1, dx: (R0() - 0.5) * 0.03, dy: (R0() - 0.5) * 0.016,
    pulse: R0() < 0.6
  };
});
/** The explosion's two late pops (overlapping action): [delay, x (of hw), y, intensity]. */
const POPS = [[0.2, 0.84, -0.12, 0.45], [0.46, 0.92, -0.42, 0.3]];
/** Embers thrown by the explosion (2.6 s). */
const EMBERS = Array.from({ length: 30 }, () => ({ vx: -0.15 - R0() * 0.65, vy: 0.1 + R0() * 0.75, life: 0.8 + R0() * 1.2, near: R0() < 0.22, r: 0.003 + R0() * 0.006, ph: R0() * 9, d: R0() * 0.12 }));
/** Sparks of the sonic boom (5.5 s). */
const BURST = Array.from({ length: 46 }, (_, i) => ({ a: (i / 46) * Math.PI * 2 + R0() * 0.3, v: 0.35 + R0() * 1.1, life: 0.5 + R0() * 1.0, r: 0.0025 + R0() * 0.005, d: R0() * 0.05, near: R0() < 0.15 }));
/** Embers that rise past the logo in the hold. */
const RISE = Array.from({ length: 20 }, () => ({ x: (R0() - 0.5) * 1.4, y0: -0.42 - R0() * 0.2, v: 0.035 + R0() * 0.06, t0: BEATS.hit + 0.15 + R0() * 3.0, r: R0() < 0.2 ? 0.02 + R0() * 0.02 : 0.0025 + R0() * 0.004, ph: R0() * 6.28 }));
/** Sparks a pass sheds (per pass, seeded by its index). */
const SHED = Array.from({ length: 8 }, (_, k) => { const r = rng(0x5eed + k * 97); return Array.from({ length: 16 }, () => ({ u: r(), vx: (r() - 0.5) * 0.5, vy: (r() - 0.25) * 0.7, life: 0.35 + r() * 0.8, r: 0.0025 + r() * 0.004 })); });

/* ---------------- the passes: a speedster is a moving light with a history ---------------- */
// A pass crosses from u = 0 to u = 1 in [t0, t1]; its path runs past both ends (off frame). `hw` = half the frame's
// width in frame units (A / 2), so the paths follow the window's shape.
// Nothing moves on a ruler: every path is an arc (a bow off the straight line), and the head runs it on a speed curve,
// slower where it enters and leaves the frame, fastest in the middle (slow in, slow out). Because the trail is the head's
// own history, it stretches long where she is fast and bunches where she slows (squash and stretch for free).
const SPEEDK = 0.5;
const warp = (u) => u - (SPEEDK * Math.sin(u * Math.PI * 2)) / (Math.PI * 2);
/** The head's speed at u relative to the average (0.5 .. 1.5). */
export const speedAt = (u) => 1 - SPEEDK * Math.cos(u * Math.PI * 2);
const arc = (x0, y0, x1, y1, bow) => (u) => { const w = warp(u); return [x0 + (x1 - x0) * w, y0 + (y1 - y0) * w + bow * 4 * w * (1 - w)]; };
const line = (x0, y0, x1, y1) => arc(x0, y0, x1, y1, 0);

/** Every pass of the show: [{ id, t0, t1, path(u), headR, I, trail (s), near (filaments + sparks), shed (index) }]. */
export function passes(hw, logo = { hw: 0.4, hh: 0.13 }) {
  const out = [];
  // the first pass: low, near, out of focus, left to right
  out.push({ id: "pass1", t0: BEATS.pass1[0], t1: BEATS.pass1[1], path: arc(-hw - 0.25, -0.04, hw + 0.25, -0.17, 0.05), headR: 0.05, I: 7, trail: 0.24, near: true, shed: 0 });
  // the drift: slow, big, dim, far (the quiet opening has something moving in it)
  out.push({ id: "drift", t0: BEATS.drift[0], t1: BEATS.drift[1], path: arc(-hw - 0.3, -0.26, hw + 0.3, -0.18, -0.06), headR: 0.05, I: 0.9, trail: 0.7, near: false, shed: 6, slow: true });
  // far zips: something fast, far away
  BEATS.farZips.forEach((tc, k) => out.push({ id: `zip${k}`, t0: tc - 0.14, t1: tc + 0.14, path: k ? arc(-hw - 0.1, 0.2, hw + 0.1, 0.26, 0.05) : arc(hw + 0.1, 0.31, -hw - 0.1, 0.27, 0.04), headR: 0.014, I: 1.6, trail: 0.12, near: false, shed: 7 }));
  // the rallies: from all sides, quicker and quicker, the second one nearer and brighter
  const R = [
    [-hw - 0.1, 0.24, hw + 0.1, 0.3, 0.22, 0.026, 3.2, 0.07],
    [hw + 0.1, -0.1, -hw - 0.1, 0.12, 0.2, 0.022, 2.8, -0.08],
    [-hw - 0.1, -0.3, hw + 0.1, 0.05, 0.19, 0.03, 3.6, 0.1],
    [hw + 0.1, 0.32, -hw - 0.1, -0.06, 0.17, 0.024, 3.0, -0.09],
    [-hw - 0.1, 0.02, hw + 0.1, -0.24, 0.15, 0.032, 4.0, 0.08],
    [hw + 0.1, -0.2, -hw - 0.1, 0.22, 0.14, 0.028, 4.2, 0.1]
  ];
  BEATS.rally.forEach((tc, k) => {
    const [x0, y0, x1, y1, dur, headR, I, bow] = R[k];
    out.push({ id: `rally${k}`, t0: tc - dur / 2, t1: tc + dur / 2, path: arc(x0, y0, x1, y1, bow), headR, I, trail: 0.16, near: k >= 3, shed: 1 + (k % 6) });
  });
  BEATS.rally2.forEach((tc, k) => {
    const [x0, y0, x1, y1, dur, headR, I, bow] = R[(k + 3) % 6];
    out.push({ id: `rallyB${k}`, t0: tc - dur * 0.45, t1: tc + dur * 0.45, path: arc(-x0, -y0 * 0.8, -x1, -y1 * 0.8, -bow * 1.2), headR: headR * 1.25, I: I * 1.2, trail: 0.17, near: true, shed: (k + 2) % 8 });
  });
  // v3, the music's last loud beat: she tears past BEHIND the logo, left to right, high on its face; the logo hides her
  // where it stands, so it reads as a backlight sweeping across it (the GTA V streak behind its title)
  out.push({ id: "back", t0: BEATS.back[0], t1: BEATS.back[1], path: arc(-hw - 0.3, (logo.cy ?? 0.01) + 0.05, hw + 0.3, (logo.cy ?? 0.01) + 0.09, 0.05), headR: 0.06, I: 7.5, trail: 0.26, near: true, shed: 3 });
  // the exit: in front of the logo, right to left, big and bright (always the last pass: logoAt reads it with .at(-1))
  out.push({ id: "exit", t0: BEATS.exit[0], t1: BEATS.exit[1], path: arc(hw + 0.35, logo.cy ?? 0.01, -hw - 0.35, (logo.cy ?? 0.01) - 0.03, 0.03), headR: 0.075, I: 11, trail: 0.3, near: true, shed: 0 });
  return out;
}
const uOf = (p, t) => (t - p.t0) / (p.t1 - p.t0);
// (a slow drift is not a speedster: no speed curve on it, it glides)
/** The head of a pass at t ([x, y]) or null when it is not around (before / long after). */
export function headAt(p, t) {
  const u = uOf(p, t);
  if (u < -0.35 || u > 1.35) return null;
  return p.path(u);
}

/** The spiral of the inhale: she circles the middle, closer and faster. */
function spiralAt(t) {
  const u = clamp((t - BEATS.inhale[0] - 0.05) / (BEATS.inhale[1] - BEATS.inhale[0] - 0.03));
  const th = 2.6 + Math.PI * 2 * 2.2 * u ** 1.5, R = 0.56 * (1 - u) ** 1.15 + 0.02;
  return [Math.cos(th) * R * 1.35, Math.sin(th) * R * 0.62];
}
/** The orbit (5.78-7.05): once round the logo, over the top first, behind it. */
export function orbitAt(t, logo) {
  const [a, b] = BEATS.orbit;
  const u = clamp((t - a) / (b - a));
  const e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
  const th = Math.PI - Math.PI * 2 * (0.12 + e * 1.0);
  return [logo.cx + Math.cos(th) * (logo.hw * 1.16 + 0.03), logo.cy + Math.sin(th) * (logo.hh * 1.9 + 0.05)];
}

/* ---------------- envelopes ---------------- */
/** The show's opacity over the game (0..1). */
export const coverAt = (t) => smooth(BEATS.fadeIn[0], BEATS.fadeIn[1], t) * (1 - smooth(BEATS.fadeOut[0], BEATS.fadeOut[1], t));
/** The scope bars: 0 none, 1 full. */
export const barsAt = (t) => smooth(0.05, 0.75, t) * (1 - smooth(LOGO_S - 0.5, LOGO_S, t));
/** The breath of dark before the boom (1 = normal, 0 = black). */
export const breathAt = (t) => 1 - smooth(BEATS.hit - 0.13, BEATS.hit - 0.06, t) * (1 - smooth(BEATS.hit - 0.012, BEATS.hit, t));
/** How much of the field is sucked to the middle (0..1). */
export const inhaleAt = (t) => easeIn((t - BEATS.inhale[0]) / (BEATS.inhale[1] - BEATS.inhale[0])) * (t < BEATS.hit ? 1 : 0);
/** The blast that throws the field outward after the boom (1 at the boom, 0 later). */
export const blastAt = (t) => springFrom(t, BEATS.hit, 0.62, 0.42);
/** The rack focus: the field grows softer while the logo comes sharp. */
export const fieldFocusAt = (t) => 1 + 0.42 * smooth(BEATS.hit, BEATS.focus + 0.1, t);
/** The field's pulse with the rally's passes and the boom. */
export function fieldPulseAt(t) {
  let p = 0.9 * pulse(t, BEATS.open, 0.06, 0.9);
  for (const tc of BEATS.rally) p += gauss(t - tc, 0.09) * 0.75;
  for (const tc of BEATS.rally2) p += gauss(t - tc, 0.08) * 0.8;
  p += gauss(t - (BEATS.pass1[0] + BEATS.pass1[1]) / 2, 0.16) * 0.9;
  p += pulse(t, BEATS.impact, 0.04, 0.35) * 0.8 + pulse(t, BEATS.impact2, 0.04, 0.4) * 0.9;
  for (const tt of BEATS.thuds) p += pulse(t, tt, 0.04, 0.3) * 0.35;
  return p;
}
/** The field's overall level: it blooms up on the music's first boom, grows with each section, dims under the logo. */
export const fieldLevelAt = (t) => smooth(0.85, 2.2, t) * (0.5 + 0.25 * smooth(5.6, 6.4, t) + 0.25 * smooth(12.8, 14, t)) * (1 - 0.5 * smooth(BEATS.hit + 0.3, BEATS.hit + 1.2, t)) * (1 + 0.5 * smooth(BEATS.hold[0] - 0.2, BEATS.hold[0] + 1.2, t)) * (1 - smooth(BEATS.fadeOut[0] - 0.2, BEATS.fadeOut[1] - 0.05, t));

/** The camera: { s (zoom), x, y (offset, frame units), roll (radians) }. A long lens held by hand: it breathes and drifts
 *  on slow noise, gets shoved by the hits and swings after the near passes (a spring that overshoots and settles), and
 *  pushes in slowly on the logo. */
export function cameraAt(t) {
  const shake = (t0, amp, tau) => (t < t0 ? 0 : amp * Math.exp(-(t - t0) / tau));
  const k1 = shake(BEATS.impact, 0.0055, 0.2) + shake(BEATS.impact2, 0.0065, 0.22) + shake(BEATS.hit, 0.011, 0.22) + shake(BEATS.exit[0] + 0.12, 0.003, 0.2) + shake(BEATS.thuds[0], 0.0015, 0.15) + shake(BEATS.thuds[1], 0.0015, 0.15);
  // follow-through: the frame swings after what passed it (the pass's direction), then settles
  const mid1 = (BEATS.pass1[0] + BEATS.pass1[1]) / 2, midX = (BEATS.exit[0] + BEATS.exit[1]) / 2;
  let swingX = 0.009 * springKick(t, mid1, 0.9, 0.38) - 0.011 * springKick(t, BEATS.impact, 0.75, 0.42) + 0.012 * springKick(t, BEATS.impact2, 0.7, 0.45) - 0.01 * springKick(t, midX, 0.9, 0.35) + 0.006 * springKick(t, (BEATS.back[0] + BEATS.back[1]) / 2, 0.9, 0.35);
  for (let k = 0; k < BEATS.rally.length; k++) swingX += (k % 2 ? -1 : 1) * 0.0035 * springKick(t, BEATS.rally[k], 1.1, 0.25);
  for (let k = 0; k < BEATS.rally2.length; k++) swingX += (k % 2 ? 1 : -1) * 0.004 * springKick(t, BEATS.rally2[k], 1.2, 0.22);
  const swingY = 0.004 * springKick(t, BEATS.impact, 0.75, 0.42) + 0.005 * springKick(t, BEATS.impact2, 0.7, 0.45) + 0.006 * springKick(t, BEATS.hit, 0.8, 0.3);
  const s = 1 + 0.009 * fbm(t * 0.21 + 3) + 0.05 * easeInOut((t - BEATS.hit - 0.1) / (BEATS.fadeOut[1] - BEATS.hit - 0.1)) + 0.03 * blastAt(t) - 0.018 * inhaleAt(t);
  return {
    s,
    x: 0.011 * fbm(t * 0.17) + 0.0025 * fbm(t * 0.9 + 11) + swingX + k1 * noise1(t * 31),
    y: 0.008 * fbm(t * 0.15 + 5) + 0.002 * fbm(t * 0.8 + 23) + swingY + k1 * noise1(t * 29 + 40),
    roll: 0.0035 * fbm(t * 0.12 + 7) + 0.4 * swingX + k1 * 0.6 * noise1(t * 23 + 80)
  };
}

/* ---------------- the logo ---------------- */
/** The logo's box in frame units for a picture w x h in a frame of aspect A: { hw, hh, cx, cy } (half sizes). Wide logos
 *  are limited by width, square ones by height; both stay inside the scope bars. */
export function fitLogo(w, h, A) {
  const iw = Math.max(1, Number(w) || 1), ih = Math.max(1, Number(h) || 1), ar = iw / ih;
  const band = Math.min(1, A / SCOPE);                     // the height between the bars
  const maxW = Math.min(0.62 * A, 1.3), maxH = Math.min(band * 0.5, clamp(0.24 + 0.16 / ar, 0.26, 0.42));
  const k = Math.min(maxW / iw, maxH / ih);
  return { hw: (iw * k) / 2, hh: (ih * k) / 2, cx: 0, cy: 0.012 };
}

/** Glint points on a logo's edge from its alpha (Uint8 alpha values, row-major, w x h, y down): the upper-right and the
 *  upper-left edge pixels most exposed to a key light. [[u, v], [u, v]] in 0..1 (v down). */
export function pickGlints(alpha, w, h) {
  let best = null, bestS = -1, best2 = null, best2S = -1;
  const A = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : alpha[y * w + x]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (A(x, y) < 128) continue;
    if (A(x + 1, y) >= 128 && A(x, y - 1) >= 128 && A(x - 1, y) >= 128) continue;     // not an edge seen from above / the side
    const u = x / Math.max(1, w - 1), v = y / Math.max(1, h - 1);
    const s1 = u * 0.62 + (1 - v) * 0.38, s2 = (1 - u) * 0.55 + (1 - v) * 0.45;
    if (s1 > bestS) { bestS = s1; best = [u, v]; }
    if (s2 > best2S) { best2S = s2; best2 = [u, v]; }
  }
  return [best ?? [0.86, 0.12], best2 ?? [0.14, 0.12]];
}

/**
 * The logo at t, for the renderer (frame units unless said): { on, cx, cy, hw, hh (with the settle scale), defocus
 * (blur radius), smearX (motion blur length, leftward), alpha, front (key light 0..1), rim, rimOmni (rim from all sides
 * 0..1), rimX, rimY (the light that rims it), halo (back glow), sweep (sheen position across the logo, -1..2), sweepI,
 * glint, glint2 (amounts), flash (the boom's white), ring (shock ring radius), ringI }.
 * `fit` = fitLogo(...); `hw` = half the frame's width.
 */
export function logoAt(t, fit, hw = 0.89) {
  const { hit, focus } = BEATS;
  const on = t >= hit - 0.001 && t < BEATS.exit[1] + 0.2;
  // it arrives a touch large and settles on a spring (a small overshoot under 1, then rest)
  const settle = on ? 1 + 0.065 * springFrom(t, hit, 1.05, 0.32) : 1;
  // the exit: she passes right to left in front of the logo; it is dragged after her, smeared, and gone
  const ps = passes(hw, fit), ex = ps.at(-1), head = headAt(ex, t);
  const grab = head ? clamp((fit.cx + fit.hw - head[0]) / (2 * fit.hw + 0.25)) : t > BEATS.exit[1] ? 1 : 0;
  const g = grab ** 1.4;
  // anticipation: her light comes up on the right edge first and the logo leans toward it, then it is yanked left
  const pre = smooth(BEATS.exit[0] - 0.42, BEATS.exit[0] - 0.02, t) * (1 - smooth(BEATS.exit[0] - 0.02, BEATS.exit[0] + 0.1, t));
  const lean = 0.014 * easeInOut(clamp((t - BEATS.exit[0] + 0.42) / 0.4)) * (1 - g) * (t < BEATS.exit[1] + 0.2 ? 1 : 0);
  // the rim's light: her orbit; then (v3, the hold) a lingering light that drifts once over the top, right to left and
  // back, so the edges never freeze; before the exit her light on the right
  const hu = clamp((t - BEATS.hold[0]) / (BEATS.exit[0] - 0.5 - BEATS.hold[0])), hx = Math.cos(Math.PI * 2 * easeInOut(hu));
  const orbit = t >= BEATS.orbit[0] - 0.05 && t <= BEATS.orbit[1] + 0.1 ? orbitAt(t, fit) : t > BEATS.exit[0] - 0.5 ? [fit.cx + fit.hw * 1.6, fit.cy + 0.02] : [fit.cx + fit.hw * 1.2 * hx, fit.cy + 0.25 + 0.05 * (1 - hx)];
  const orbitI = smooth(BEATS.orbit[0] - 0.06, BEATS.orbit[0] + 0.1, t) * (1 - smooth(BEATS.orbit[1] - 0.15, BEATS.orbit[1] + 0.05, t));
  // v3: the pass behind it on the last loud beat: the rim follows her head across the logo, the halo flares after her
  const bk = ps.at(-2), bh = headAt(bk, t), backI = bh ? gauss(bh[0] - fit.cx, fit.hw + 0.35) * smooth(bk.t0 - 0.05, bk.t0 + 0.08, t) : 0;
  if (bh && backI > orbitI) { const w = backI - orbitI; orbit[0] += (bh[0] - orbit[0]) * w; orbit[1] += (bh[1] + 0.06 - orbit[1]) * w; }
  // v3, the hold: the logo alone and lit; its light breathes slowly (never a frozen still), its halo with it
  const hold = smooth(BEATS.hold[0], BEATS.hold[0] + 0.6, t) * (1 - smooth(BEATS.exit[0] - 0.4, BEATS.exit[0], t));
  const breathe = hold * (0.5 + 0.5 * fbm(t * 0.45 + 3.3));
  const sw = clamp((t - BEATS.sweep[0]) / (BEATS.sweep[1] - BEATS.sweep[0]));
  const ringT = t - hit;
  return {
    on,
    cx: fit.cx - g * 0.42 + lean, cy: fit.cy, hw: fit.hw * settle, hh: fit.hh * settle,
    defocus: on ? 0.012 * (1 - easeOut((t - hit) / (focus - hit))) ** 1.6 : 0,
    smearX: g * 0.3,
    // it comes up inside the flash (never a dark slab popping in), and goes with the grab
    alpha: on ? smooth(hit + 0.02, hit + 0.11, t) * (1 - smooth(0.35, 0.95, grab)) : 0,
    front: smooth(hit + 0.12, hit + 0.6, t) * (1 - 0.2 * smooth(BEATS.exit[0] - 0.5, BEATS.exit[0], t)) * (1 + 0.08 * breathe) + 0.35 * pulse(t, BEATS.glint, 0.03, 0.25) + 0.2 * pulse(t, BEATS.glint2, 0.04, 0.3) + 0.5 * pulse(t, hit, 0.05, 0.4),
    // the boom's rim stays low: a bright outline round a still-soft logo read as a second, ghost logo
    rim: on ? 0.7 * pulse(t, hit, 0.01, 0.3) + 0.55 + 1.6 * orbitI + 0.5 * gauss(t - BEATS.glint, 0.12) + 1.4 * pre + 1.5 * backI + 0.25 * breathe : 0,
    rimOmni: 1 - smooth(hit, hit + 0.3, t),
    rimX: orbit[0], rimY: orbit[1],
    halo: on ? 1.0 * pulse(t, hit, 0.01, 0.22) + 0.3 + 0.35 * orbitI + 0.45 * pulse(t, BEATS.back[0] + 0.16, 0.06, 0.35) + 0.12 * breathe : 0,
    sweep: -0.6 + sw * 2.2, sweepI: sw > 0 && sw < 1 ? Math.sin(sw * Math.PI) ** 0.7 : 0,
    glint: pulse(t, BEATS.glint, 0.04, 0.32) * (1 - smooth(0.02, 0.3, grab)),
    glint2: 0.55 * pulse(t, BEATS.glint2, 0.05, 0.3) * (1 - smooth(0.02, 0.3, grab)),
    flash: pulse(t, hit - 0.034, 0.034, 0.11) + 0.35 * pulse(t, hit - 0.034, 0.04, 0.5),   // already white on the boom's first frame
    ring: ringT > 0 ? 2.6 * easeOut(ringT / 1.1) * 1.1 : 0,
    ringI: ringT > 0 ? Math.exp(-ringT / 0.32) : 0
  };
}

/** The frosted glass between the lens and the world (the owner: "rozmyte światła, jak za frosted glass"): k = how much
 *  of the picture is the diffused light (the rest is the plain defocused scene), spread = how far it reaches (the weight
 *  of each deeper pyramid level), edge = how smeared a light's own disc edge is. It thickens after the boom, so the
 *  sharp logo stands against the softest world. Reused object: allocation-free. */
const FROST = { k: 0.96, spread: 0.9, edge: 0.4 };
export function frostAt(t) {
  const after = smooth(BEATS.hit, BEATS.focus + 0.2, t);
  FROST.k = 0.96 + 0.03 * after;
  FROST.spread = 0.9 + 0.04 * after;
  FROST.edge = 0.4 + 0.2 * after;
  return FROST;
}

/** The exposure (the boom's flash opens it, the breath of dark closes it). */
export const exposureAt = (t) => 1.0 * breathAt(t) * (1 + 0.15 * pulse(t, BEATS.impact, 0.03, 0.4) + 0.18 * pulse(t, BEATS.impact2, 0.03, 0.45));

/* ---------------- the lights of one frame ---------------- */
/**
 * Fill `out` (Float32Array, STRIDE floats per light) with the lights of time t in a frame of aspect A; the camera is
 * applied here (far lights move less). Returns the number of lights. `fit` = fitLogo(...) (the orbit follows the logo).
 */
export function frameLights(t, A, out, fit = fitLogo(898, 286, A)) {
  const hw = A / 2, cam = cameraAt(t), cr = Math.cos(cam.roll), sr = Math.sin(cam.roll);
  const breath = breathAt(t);
  let n = 0;
  const put = (ax, ay, bx, by, r, c, I, soft, rim, cat, z = 0.5) => {
    if (n >= MAX_LIGHTS || !(I > 0.002) || !(r > 0)) return;
    const s = 1 + (cam.s - 1) * (0.5 + z), px = cam.x * (0.35 + z), py = cam.y * (0.35 + z);
    const X = (x, y) => (x * s) * cr - (y * s) * sr + px, Y = (x, y) => (x * s) * sr + (y * s) * cr + py;
    const o = n * STRIDE, k = I * breath;
    out[o] = X(ax, ay); out[o + 1] = Y(ax, ay); out[o + 2] = X(bx, by); out[o + 3] = Y(bx, by);
    out[o + 4] = r * s; out[o + 5] = c[0] * k; out[o + 6] = c[1] * k; out[o + 7] = c[2] * k;
    out[o + 8] = soft; out[o + 9] = rim; out[o + 10] = cat; out[o + 11] = 0;
    n++;
  };

  // the passes of this frame (they also stir the field)
  const ps = passes(hw, fit);

  // 1. the field: drift and breathe on slow noise at their own depth (parallax comes from the camera in put()); every
  // pass stirs them a beat late, by distance (overlapping action): they flare and are nudged along her wake, then settle
  const lvl = fieldLevelAt(t), pls = fieldPulseAt(t), inh = inhaleAt(t), bl = blastAt(t), foc = fieldFocusAt(t);
  const swirl = 1.5 * inh * inh, cs = Math.cos(swirl), sn = Math.sin(swirl);
  const hb = smooth(BEATS.hold[0] - 0.2, BEATS.hold[0] + 0.8, t);   // v3: the hold's slow warm / cold alternation
  if (lvl > 0.001) for (let i = 0; i < FIELD.length; i++) {
    const L = FIELD[i];
    let x = L.x * hw + L.dx * t + 0.05 * fbm(t * 0.11 * L.sp + L.ph), y = L.y + L.dy * t + 0.03 * fbm(t * 0.09 * L.sp + L.ph + 9);
    let wake = 0;
    for (let k = 0; k < ps.length; k++) {
      const p = ps[k];
      if (t < p.t0 - 0.2 || t > p.t1 + 1.2) continue;
      const lag = 0.06 + 0.35 * Math.abs(x - p.path(0.5)[0]) / (2 * hw);
      const h = headAt(p, t - lag), h2 = headAt(p, t - lag - 0.02);
      if (!h || !h2) continue;
      const dx = x - h[0], dy = y - h[1], q = Math.exp(-(dx * dx + dy * dy) / 0.07);
      const vx = h[0] - h2[0], vy = h[1] - h2[1], vl = Math.hypot(vx, vy) || 1;
      wake += q * p.I * 0.05;
      x += (vx / vl) * 0.03 * q * (p.near ? 1.4 : 0.8); y += (vy / vl) * 0.03 * q * (p.near ? 1.4 : 0.8);
    }
    // the inhale swirls them in (an arc, not a straight pull), the boom throws them out on a spring
    const sx = x * cs - y * sn, sy = x * sn + y * cs;
    x = sx * (1 - 0.78 * inh) * (1 + 0.5 * bl); y = sy * (1 - 0.78 * inh) * (1 + 0.5 * bl);
    const r = L.r * (1 + 0.1 * fbm(t * 0.5 + L.ph)) * (1 - 0.5 * inh) * (1 + 0.4 * Math.max(0, bl)) * foc;
    const flick = (0.8 + 0.2 * fbm(t * (0.9 + L.sp) + L.ph)) * (1 + hb * (0.85 * Math.sin(t * 2.4 + L.z + (L.col[0] > L.col[2] ? 0 : Math.PI)) + 0.2));
    const I = L.i * lvl * flick * (1 + (L.pulse ? pls : pls * 0.35) + wake) * (1 - 0.55 * inh) * (1 + 1.4 * Math.max(0, bl)) / (foc * foc);
    put(x, y, x, y, r, L.col, I, 0.55, 0.2, 0.6, L.z);
  }

  // 2. far glints: something fast, far away
  for (let g = 0; g < BEATS.farGlints.length; g++) {
    const tg = BEATS.farGlints[g], e = pulse(t, tg, 0.03, 0.12);
    if (e > 0.01) { const x = hw * (0.62 - 0.55 * g * (g - 1.4)) - (t - tg) * 0.9 * (1 - 0.4 * (t - tg)), y = 0.19 - 0.08 * g + 0.04 * (t - tg); put(x, y, x + 0.04, y + 0.004, 0.02, PAL.gold, 0.9 * e, 1, 0, 0, 0.1); put(x, y, x, y, 0.07, PAL.gold, 0.12 * e, 1, 0, 0, 0.1); }
  }

  // 3. the impacts off frame (right, then nearer on the left): a flood that swells (ease out) and cools from white-gold
  // to ember, two late pops after it (overlapping action), the embers it throws
  blast(BEATS.impact, 1, 1, t, hw, put);
  blast(BEATS.impact2, -1, 1.25, t, hw, put);

  // 4. distant thuds in the rally: a soft swell that grows as it fades
  for (const tt of BEATS.thuds) {
    const e = pulse(t, tt, 0.05, 0.3);
    if (e > 0.005) { const x = tt < 4 ? -hw * 0.55 : hw * 0.4, y = tt < 4 ? -0.22 : 0.26; put(x, y, x, y, 0.2 + 0.18 * easeOut((t - tt) / 0.5), PAL.amber, 0.4 * e, 1, 0, 0, 0.3); }
  }

  // 5. the passes
  for (const p of ps) drawPass(p, t, put);

  // 6. the inhale spiral
  const s0 = BEATS.inhale[0] + 0.05;
  if (t > s0 && t < BEATS.hit) {
    const N = 34;
    for (let k = 0; k < N; k++) {
      const tau = (k / N) * 0.2, tk = t - tau;
      if (tk < s0) break;
      const a = spiralAt(tk), b = spiralAt(Math.max(s0, tk - 0.2 / N));
      const f = 1 - k / N, grow = smooth(s0, BEATS.inhale[1] - 0.02, t);
      put(a[0], a[1], b[0], b[1], 0.045 + 0.07 * (1 - f), mix3(PAL.amber, PAL.core, f * f), (0.45 + 1.0 * grow) * f ** 1.6, 1, 0, 0, 0.5);
    }
    const h = spiralAt(t);
    put(h[0], h[1], h[0], h[1], 0.09, PAL.gold, 0.5 * smooth(s0, BEATS.inhale[1] - 0.02, t), 1, 0, 0, 0.5);
  }

  // 7. the boom's sparks
  if (t > BEATS.hit) for (const s of BURST) {
    const a = t - BEATS.hit - s.d;
    if (a <= 0 || a > s.life) continue;
    const life = 1 - a / s.life, v = s.v * (1 - 0.45 * a / s.life);
    const d = 0.04 + v * a, x = fit.cx + Math.cos(s.a) * d * 1.3, y = fit.cy + Math.sin(s.a) * d * 0.8 - 0.25 * a * a;
    const bx = fit.cx + Math.cos(s.a) * (d - v * 0.05) * 1.3, by = fit.cy + Math.sin(s.a) * (d - v * 0.05) * 0.8 - 0.25 * a * a;
    if (s.near) put(x * 1.2, y * 1.2, x * 1.2, y * 1.2, 0.05, PAL.gold, 0.3 * life, 1, 0, 0, 1);
    else put(x, y, bx, by, s.r * 4.5, mix3(PAL.amber, PAL.core, life), 0.6 * life ** 1.4, 1, 0, 0, 0.6);
  }

  // 8. the orbit: once round the logo, behind it (the logo hides her where it stands)
  if (t > BEATS.orbit[0] - 0.02 && t < BEATS.orbit[1] + 0.3) {
    const N = 30, live = smooth(BEATS.orbit[0] - 0.02, BEATS.orbit[0] + 0.12, t) * (1 - smooth(BEATS.orbit[1] - 0.1, BEATS.orbit[1] + 0.25, t));
    for (let k = 0; k < N; k++) {
      const tau = (k / N) * 0.26, tk = clamp(t - tau, BEATS.orbit[0], BEATS.orbit[1]);
      const a = orbitAt(tk, fit), b = orbitAt(clamp(tk - 0.26 / N, BEATS.orbit[0], BEATS.orbit[1]), fit);
      const f = 1 - k / N;
      put(a[0], a[1], b[0], b[1], 0.045 + 0.07 * (1 - f), mix3(PAL.amber, PAL.core, f * f), 1.3 * live * f ** 1.5, 1, 0, 0, 0.45);
      if (k % 7 === 3) put(a[0], a[1], a[0], a[1], 0.06 + 0.06 * (1 - f), PAL.gold, 0.12 * live * f, 1, 0, 0, 0.45);
    }
  }

  // 9. embers rising past the logo in the hold
  for (const e of RISE) {
    const a = t - e.t0;
    if (a <= 0 || a > 3.2) continue;
    const life = Math.sin((a / 3.2) * Math.PI);
    const x = e.x * hw * 0.8 + 0.035 * fbm(a * 0.6 + e.ph), y = e.y0 + e.v * a * 3;
    const fade = 1 - smooth(BEATS.fadeOut[0] - 0.3, BEATS.fadeOut[1] - 0.1, t);
    if (e.r > 0.015) put(x, y, x, y, e.r * 1.8, PAL.amber, 0.12 * life * fade, 1, 0, 0, 0.9);
    else put(x, y, x - 0.004, y - 0.02, e.r * 3, mix3(PAL.ember, PAL.gold, life), 0.8 * life * fade, 1, 0, 0, 0.55);
  }
  return n;
}

/** One pass. Anticipation: her light spills in from the edge before she arrives. The head: a hot core stretched by her
 *  speed (long and thin when fast, short and round when slow) inside a wide soft glow. The trail is her own history:
 *  hot near the head, then an afterglow that lingers, spreads, rises a little and fades (follow-through and drag). The
 *  sparks she sheds are soft motes. */
const TRAIL_LINGER = 0.55, WIDEN = 2.4, DIM = 0.42;
function drawPass(p, t, put) {
  if (t < p.t0 - 0.5 || t > p.t1 + 1.6) return;
  const span = p.t1 - p.t0;
  // anticipation: a glow at the entry edge, swelling until she is there, then gone into her
  const entry = p.path(-0.08);
  const ant = smooth(p.t0 - 0.38, p.t0 + 0.02, t) * (1 - smooth(p.t0, p.t0 + 0.12, t));
  if (ant > 0.01) put(entry[0], entry[1], entry[0], entry[1], p.headR * (4 + 3 * ant), PAL.amber, p.I * 0.05 * ant, 1, 0, 0, p.near ? 0.9 : 0.2);
  // the trail: samples denser near the head, ages from 0 to trail + linger
  const N = p.near ? 46 : 30, total = p.trail + TRAIL_LINGER, R = p.headR * WIDEN;   // dense enough that the joints never bead
  let pX = 0, pY = 0, have = false, prevAge = 0;
  for (let k = 0; k <= N; k++) {
    const age = total * (k / N) ** 1.7;
    const h = headAt(p, t - age);
    if (!h) { have = false; continue; }
    const rise = 0.05 * Math.max(0, age - p.trail * 0.5) ** 1.5;                     // the afterglow lifts a little
    const ax = h[0] + 0.006 * fbm(age * 4 + t * 0.7 + k), ay = h[1] + rise;
    if (have) {
      const am = (age + prevAge) / 2;
      const hot = Math.exp(-am / (p.trail * 0.42)), glow = 0.1 * Math.exp(-am / 0.38);
      const r = R * (0.55 + 1.2 * clamp(am / p.trail) + 1.6 * Math.max(0, am - p.trail));
      put(pX, pY, ax, ay, r, mix3(mix3(PAL.ember, PAL.amber, clamp(1.6 - am * 2.2)), PAL.core, hot * hot), p.I * DIM * (0.5 * hot + glow) * 0.7, 1, 0, 0, p.near ? 0.9 : 0.2);
    }
    pX = ax; pY = ay; have = true; prevAge = age;
  }
  // the head: stretched by speed, a wide frosted glow round it
  const head = headAt(p, t);
  if (head) {
    const sp = speedAt(uOf(p, t));
    const b = headAt(p, t - 0.018 * sp);
    if (b) put(head[0], head[1], b[0], b[1], R * (0.62 - 0.14 * (sp - 1)), PAL.core, p.I * DIM * 0.7, 1, 0, 0, 0.5);
    put(head[0], head[1], head[0], head[1], R * 2.6, PAL.gold, p.I * DIM * 0.06, 1, 0, 0, 0.5);
  }
  // the sparks she sheds along her way: soft motes on little arcs
  if (!p.slow) for (const s of SHED[p.shed % SHED.length]) {
    const tb = p.t0 + s.u * span, a = t - tb;
    if (a <= 0 || a > s.life) continue;
    const o = p.path(s.u), life = 1 - a / s.life;
    const x = o[0] + s.vx * a * (1 - 0.35 * a), y = o[1] + s.vy * a - 0.6 * a * a;
    put(x, y, x, y, s.r * (p.near ? 5 : 3.5), mix3(PAL.ember, PAL.gold, life), (p.near ? 0.45 : 0.25) * life ** 1.5, 1, 0, 0, 0.5);
  }
}

/** One blast off frame at t0 on a side (1 right, -1 left), `k` its size. */
function blast(t0, side, k, t, hw, put) {
  const ia = t - t0;
  if (ia > -0.25 && ia < 2.4) {
    const pre = ia < 0 ? 0.08 * smooth(-0.25, 0, ia) : 0;   // a glimmer first: something is coming
    const ie = pre + (ia >= 0 ? pulse(t, t0, 0.05, 0.5) * (0.85 + 0.15 * fbm(t * 9 + side)) : 0);
    const grow = easeOut(ia / 0.7), cool = clamp(ia / 1.2);
    if (ie > 0.003) {
      put(side * hw * 0.96, -0.32, side * hw * 0.96, -0.32, (0.35 + 0.45 * grow) * k, mix3(PAL.gold, PAL.ember, cool), 0.75 * ie, 1, 0, 0, 0.9);
      put(side * hw * 1.0, -0.27, side * hw * 1.0, -0.27, (0.16 + 0.12 * grow) * k, mix3(PAL.core, PAL.amber, cool), 1.6 * ie, 1, 0, 0, 0.9);
    }
    for (const [dt, x, y, a] of POPS) {
      const e = pulse(t, t0 + dt, 0.06, 0.32);
      if (e > 0.005) put(side * hw * x, y, side * hw * x, y, (0.2 + 0.2 * easeOut((ia - dt) / 0.5)) * k, mix3(PAL.gold, PAL.amber, clamp((ia - dt) / 0.6)), a * e, 1, 0, 0, 0.8);
    }
  }
  if (ia > 0) for (const e of EMBERS) {
    const a = ia - e.d;
    if (a <= 0 || a > e.life) continue;
    const life = 1 - a / e.life, ox = side * hw * 0.9, oy = -0.3;
    const x = ox + side * e.vx * a + 0.03 * fbm(a * 1.5 + e.ph), y = oy + e.vy * a - 0.42 * a * a + 0.02 * fbm(a * 1.3 + e.ph + 5);
    const c = mix3(PAL.ember, PAL.gold, life * 0.8);
    if (e.near) put(x * 1.15, y * 1.15, x * 1.15, y * 1.15, 0.05 + e.r * 3, c, 0.3 * life, 1, 0, 0, 1);
    else put(x, y, x, y, e.r * 3.5, c, 0.9 * life ** 1.5, 1, 0, 0, 0.6);
  }
}

/* ---------------- audio sync ---------------- */
/**
 * When to start the soundtrack so its 0 meets the picture's 0: `stamp` = AudioContext.getOutputTimestamp() (contextTime in
 * s, performanceTime in ms), `startPage` = performance.now() of the show's 0, `now` = performance.now(), `current` =
 * ctx.currentTime. Returns { when (context seconds), offset (seconds into the file) }. A show already running (a late
 * joiner) starts the file at its offset as soon as possible.
 */
export function audioStart(stamp, startPage, now, current, { lead = 0.03 } = {}) {
  const ct = Number(stamp?.contextTime), pt = Number(stamp?.performanceTime);
  const base = Number.isFinite(ct) && Number.isFinite(pt) && pt > 0 ? ct + (startPage - pt) / 1000 : current + (startPage - now) / 1000;
  const soonest = current + lead;
  if (base >= soonest) return { when: base, offset: 0 };
  return { when: soonest, offset: Math.max(0, soonest - base) };
}
