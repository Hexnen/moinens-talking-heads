// Intro variant "press" (dev/intro-variant-press.md), the PURE part: its score, its composition, its plate inks and the
// stepped (on twos) registration keys. No DOM, no Foundry: dev/test-intro-press.mjs runs it in node.
//
// The concept (the owner 2026-11-27, «uniwersum mi zrób»: comic-book language in motion, printed, animated on twos; our
// own design): REGISTRATION. The intro is a sheet coming OFF THE PRESS. It feeds in from the right, and everything on it is
// printed in separated plates (a light plate, a cool plate, the ink key) that arrive OUT OF REGISTER and step toward each
// other on twos (12 drawings a second), one pulled back out as an anticipation, and SNAP into register on the hit. Out of
// register = out of focus: the field behind is printed off register for good (its depth), the name rests a hair off (a
// printed title), the figure is sharp. The hold is one smooth camera move over the sheet with parallax (the camera on
// ones, the characters on twos), and at most one RE-STRIKE every 2.4 s: the plates kick out of register for three drawings
// and snap back with a slap. The exit is the plates flying apart while the sheet feeds on out to the left.
// Camera, layout and rhythm differ from the other variants: a flat printed sheet (no band, no letterbox, no panels, no
// diagonal split), the figure left with the NAME as a masthead upper right and the balloon under it, a rolled camera
// drifting over the sheet, a stepped (on twos) convergence instead of an eased entrance.
import { lengthShare } from "./vs-layout.mjs";
import { quoteDue } from "./intro-score.mjs";
import { PAPER_HEX, labDist, unpink, isPink, oklchOf } from "./intro-layout.mjs";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.round;

export const PRESS_ID = "press";
/** One drawing on twos (ms): the plates and the characters move on these, the camera on ones. */
export const ON2 = 1000 / 12;

/* ---------------- beats ---------------- */
/** [base, + k x length share, cap as a share of the length] like intro-score SCORE_BEATS (the row there is this one):
 *  the feed-in is short, the registration takes the build, the exit is a quick feed-out. */
export const PRESS_BEATS = Object.freeze({ enter: [260, 60], clash: [560, 220, 0.23], exit: [400, 120] });

/* ---------------- the score ---------------- */
// STRIKES: the hold's accents. The plates kick out of register for three drawings and snap back (a slap of the press).
// None in the first 1.7 s after the hit (the name and the quote are read first), none in the last 0.8 s (the exit is the
// last event), one every 2.4 s at most: none at 3 s, one at 4.5 s, two at 8 s.
export const PRESS = Object.freeze({ strikeFirst: 1700, strikeGap: 2400, strikeEnd: 800, strikeMax: 3,
  balloon: 330, balloonK: 180, pop: 250, wordFirst: 380, wordOut: 320, wordMin: 600, wordMax: 1900, wordGap: 900, wordEnd: 900 });
/** The strike times (ms) of the hold between the hit C and the exit X. */
export function pressStrikes(C, X) {
  const out = [];
  for (let t = C + PRESS.strikeFirst; t <= X - PRESS.strikeEnd && out.length < PRESS.strikeMax; t += PRESS.strikeGap) out.push(R(t));
  return out;
}
/** The score: { strikes (= events: the hold's accents), balloonAt, full, wordMs, menace, menaceEnd, menaceKinds }. */
export function pressScore(tl, { words = 0, pose = false } = {}) {
  if (!tl || tl.reduced) return { reduced: true, strikes: [], events: [], balloonAt: (tl?.clashMs ?? 0) + 300, full: (tl?.clashMs ?? 0) + 300, wordMs: 0, menace: [], menaceEnd: [], menaceKinds: [] };
  const C = tl.clashMs, X = tl.exitMs, k = lengthShare("intro", tl.endMs);
  const strikes = pressStrikes(C, X);
  // the quote is printed whole (stepped in on twos), after the name and by its due time
  const balloonAt = R(Math.max(C + 220, Math.min(C + PRESS.balloon + PRESS.balloonK * k, quoteDue(tl, words) - PRESS.pop)));
  const out = { strikes, events: strikes, balloonAt, full: balloonAt + PRESS.pop, wordMs: 0, menace: [], menaceEnd: [], menaceKinds: [] };
  // the sound words: with the pose one on the hit's release; a slap on every strike (with or without the pose)
  const cand = [...(pose ? [{ t: C + PRESS.wordFirst, kind: "rumble" }] : []), ...strikes.map((t) => ({ t: t + 40, kind: "slap" }))]
    .filter((w) => w.t <= X - PRESS.wordEnd);
  const ws = [];
  for (const w of cand) if (!ws.length || w.t - ws.at(-1).t >= PRESS.wordGap) ws.push(w);
  const ends = ws.map((w, i) => R(Math.min((ws[i + 1]?.t ?? Infinity) - PRESS.wordOut, X - 120, w.t + PRESS.wordMax)));
  ws.forEach((w, i) => { if (ends[i] - w.t >= PRESS.wordMin) { out.menace.push(R(w.t)); out.menaceEnd.push(ends[i]); out.menaceKinds.push(w.kind); } });
  return out;
}

/* ---------------- registration on twos ---------------- */
/** A plate's offset path into register: `n` drawings on twos from t0 ending at the hit (the last drawing lands ON t1 in
 *  register). From `from` (px offset [x, y]) it closes in by a falling share each drawing, with ONE drawing pulled back
 *  out (the anticipation, `back` of the gap) two drawings before the snap. -> [{ t, x, y }] (stepped keys, in order). */
export function convergeSteps(t0, t1, from, { n = 6, back = 0.35 } = {}) {
  const N = Math.max(2, Math.round(n)), span = Math.max(1, t1 - t0), step = span / N;
  const share = (i) => { const u = i / N; return (1 - u) ** 1.6; };   // the gap left at drawing i (1 -> 0)
  const out = [];
  for (let i = 0; i < N; i++) {
    let s = share(i);
    if (i === N - 2) s = Math.min(1, share(i - 1) + back * (share(i - 1) - s + 0.15));   // the anticipation: pulled back out
    out.push({ t: R(t0 + i * step), x: from[0] * s, y: from[1] * s });
  }
  out.push({ t: R(t1), x: 0, y: 0 });
  return out;
}
/** A strike's offsets: three drawings out of register (biggest first, then smaller the other way) and the snap. */
export function strikeSteps(t, amp, dir = [1, 0.4]) {
  const k = [1, -0.55, 0.25];
  return [...k.map((s, i) => ({ t: R(t + i * ON2), x: dir[0] * amp * s, y: dir[1] * amp * s })), { t: R(t + 3 * ON2), x: 0, y: 0 }];
}
/** The exit's offsets: the plates fly apart on twos, faster each drawing (from t0 over ms). */
export function apartSteps(t0, ms, to, n = 4) {
  const N = Math.max(1, Math.round(n));
  return Array.from({ length: N + 1 }, (_, i) => { const u = (i / N) ** 1.7; return { t: R(t0 + (ms * i) / N), x: to[0] * u, y: to[1] * u }; });
}

/* ---------------- v12: the living hold ---------------- */
// v12 (judge v11: press's middle hold read as a still frame; the other variants' holds keep moving): the press keeps
// running under the hold. The camera (on ones) rolls, pushes and trucks over the sheet the whole hold; the field and the
// masthead slide against him further; and the figure BREATHES ON TWOS (a printed drawing every 83 ms, not a smooth
// tween), with his light plate slipping a hair off register on each in-breath (the press's own pulse), back in on the out.
/** The hold's breath 0..1 at t (rest at a, full in at a + period / 2), a sine on the hold's own clock. */
export const holdBreath = (t, a, period = 1900) => (t <= a ? 0 : Math.sin((Math.PI * (t - a)) / Math.max(1, period)) ** 2);
/** Stepped keys on twos from a to b: f(t) sampled every drawing (ON2), each held until the next (steps). The last key
 *  lands on b. -> [{ t, transform, easing }] in time order (empty when b <= a). */
export function twosKeys(a, b, f) {
  if (!(b > a)) return [];
  const out = [];
  for (let t = a; t < b - 1; t += ON2) out.push({ t: R(t), transform: f(t), easing: "steps(1, end)" });
  out.push({ t: R(b), transform: f(b), easing: "steps(1, end)" });
  return out.filter((k, i, a2) => !i || k.t > a2[i - 1].t);
}
/** The hold's camera at hold share u (0 at the release, 1 at the exit; eased by the caller) and length share k:
 *  { x, y, deg, s } (x, y as shares of W, H). A roll of 1.3°, a push of 5-8 %, a truck against the figure's side. */
export const holdCam = (u, k = 0) => ({ x: -0.022 * u, y: 0.012 * u, deg: 1.3 * u, s: 1.02 + (0.05 + 0.03 * k) * u });
/** The planes' slide over the hold (shares of W, H at the exit): the field one way, the masthead and the balloon the other. */
export const HOLD_PLANES = Object.freeze({ back: [0.024, 0.01], front: [-0.02, -0.007] });

/* ---------------- the composition ---------------- */
/** Shares: the figure on the left (cut-out), the portrait frame (left part, fading right), the NAME as a masthead upper
 *  right (its strip's middle line y, tilt), the balloon under it, the words lower right, the light upper right. */
export const PRESS_LAYOUT = Object.freeze({ fig: { cx: 0.29, top: 0.06, h: 1.0, maxW: 0.5 }, frame: 0.55, name: { y: 0.28, deg: 2.5, rise: 0.04, from: 0.45, max: 0.55, to: 0.97, scale: 1.3 },
  light: [0.9, 0.08] });
export function pressComposition(W, H) {
  const L = PRESS_LAYOUT, n = L.name;
  return {
    id: PRESS_ID, panel: "press",
    fig: { cx: L.fig.cx, top: L.fig.top, h: L.fig.h, maxW: L.fig.maxW, floor: () => 1.03 * H },
    frame: { x: 0, y: 0, w: L.frame * W, h: H, fade: "right", head: [0.48, 0.3] },
    focus: () => ({ x: L.light[0] * W, y: L.light[1] * H }),
    // the masthead strip (invisible: the name is printed straight on the sheet), rising a little to the right
    ribbon: { x: (n.from + 1.02) / 2, y: n.y, deg: n.deg, rise: n.rise, dir: 1, len: 1.1 - n.from },
    text: (g) => ({ from: clamp((g?.x ?? 0) + (g?.w ?? 0) + 0.02 * W, n.from * W, n.max * W), to: n.to * W, align: "left", scale: n.scale }),
    // under the name, right of the head: its tail to the mouth
    balloon: (g, head) => {
      const clear = 0.04 * W + 0.05 * (g?.h ?? H);
      return { side: "right", left: Math.max(head.x + clear, 0.47 * W), right: 0.965 * W, top: 0.45 * H, bottom: () => 0.84 * H };
    },
    // the words: right of the figure, under the name (the balloon and the name are kept off by the mount)
    menace: (g) => ({ left: Math.max(0.42 * W, (g?.x ?? 0) + (g?.w ?? 0) * 0.8), right: 0.975 * W, top: 0.4 * H, bottom: 0.96 * H }),
    // the hit: on his chest (the plates snap together there)
    hit: (g) => ({ x: g.x + g.w / 2, y: g.y + g.h * 0.36 })
  };
}

/* ---------------- the plates' inks ---------------- */
/** The process inks used when no colour was picked: a warm light plate and a cool plate (never pink). */
export const PROCESS = Object.freeze({ yellow: "#ffd21f", cyan: "#14b4e6", vermilion: "#ff5a1f", violet: "#8a6bff" });
export const PLATE_NEAR = 0.16;
/** The two plate inks { a, b } of a palette: a = the secondary lifted for lettering when it was picked, else the process
 *  yellow; b = the first candidate of the other temperature that stands clear (OKLab >= PLATE_NEAR) of a and of the panel's tones (base, dot,
 *  ray), else the farthest of them. Never pink. */
export function plateInks(pal) {
  const hex = (c) => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c);
  let a = pal?.c2 && hex(pal.secLit) ? pal.secLit.toLowerCase() : PROCESS.yellow;
  if (isPink(a)) a = unpink(a);
  const avoid = [a, pal?.base, pal?.dot, pal?.ray].filter(hex);
  const gap = (c) => Math.min(...avoid.map((t) => labDist(c, t)));
  // a warm light plate takes a cool second plate; a cool one (the secondary picked cool) a warm one
  const cool = (() => { const o = oklchOf(a); return o.C >= 0.05 && o.h >= 150 && o.h <= 280; })();
  const list = (cool ? [PROCESS.vermilion, PROCESS.yellow, PROCESS.violet, PAPER_HEX] : [PROCESS.cyan, "#7fe0ff", PROCESS.violet, PROCESS.vermilion, "#2fd0b0", PAPER_HEX]).filter((c) => c !== a);
  const b = list.find((c) => gap(c) >= PLATE_NEAR) ?? [...list].sort((p, q) => gap(q) - gap(p))[0];
  return { a, b };
}
/** The sound words' colours (LETR `colors`, light to deep): paper, then the two plates. */
export const pressWordColors = (pal) => { const { a, b } = plateInks(pal); return [PAPER_HEX, a, b]; };
/** The impact frame's two colours: the plates (the light plate dodged to paper when it melts into the figure). */
export function pressImpactColors(pal, tones = [], near = 0.16) {
  const { a, b } = plateInks(pal);
  const fig = (Array.isArray(tones) ? tones : []).filter((t) => /^#[0-9a-f]{6}$/i.test(t));
  const far = (c) => (fig.length ? Math.min(...fig.map((t) => labDist(c, t))) : 1);
  return [far(a) >= near ? a : PAPER_HEX, far(b) >= near ? b : (far(PAPER_HEX) >= near && far(a) >= near ? PAPER_HEX : b)];
}
/** The plates' rest offsets (px) at window height H: the name rests a hair off register (a printed title), the field's
 *  dots further off (depth), the figure in register. */
export const restReg = (H) => Math.max(2, Math.round(H * 0.0035));
