// Character intro variants v3 (dev/intro-variants-v3.md): each variant's own SCORE, the pure part (no DOM, no Foundry:
// dev/test-intro-variants.mjs runs it in node). The owner on v2: «różne, ale trochę na siłę; różnią się tylko układem».
// The judge: every variant owned only its first second; from the hit to the end all four played one shared animation (the
// same hold beats at the same times, the same rumble-word schedule, the same balloon timing, the same exit), and a longer
// intro only stretched that shared idle. So nothing of the hold is shared any more: each variant has its own rhythm, its
// own events over the hold, its own way of bringing the text in and its own exit, and a longer intro gives it more of
// its OWN events (never a longer still).
//
//   cut-in  FLIGHT     one long lateral glide: no beats at all. The figure dashes in trailing afterimages that catch up
//                      on the hit; the hold is a tracking shot (streaks stream past, light bands sweep through: `passes`);
//                      sound words whoosh in from the side and drift with the flow; the exit is the figure dashing out of
//                      frame to the right with the band whipped after it (short).
//   drop    GRAVITY    things fall and land, one after another, in decaying aftershocks: the pillar, the figure (the
//                      hit), the ledge's letters raining one by one, the plate, the balloon on its cord; then `shocks`
//                      (debris, or with the pose the sound words) landing at growing gaps; the exit is the floor giving
//                      way: everything drops off the bottom, staggered (long).
//   smash   HEARTBEAT  tension then release: a heartbeat that ACCELERATES into the hit (`heart`), then slow lub-dub
//                      pulses through the hold (`pulses`) and, when there is time, the eye-catch again: the shutter
//                      snaps back to the slit on the eyes for a moment (`inserts`); the exit closes on the eyes.
//   page    READING    the camera reads the page: P1 (the eyes), then P2 where the figure is revealed (the hit), then
//                      P3 where the caption is lettered in reading order, then the whole page (and, with time, an inset
//                      panel P4); the exit turns the page.
// Every score holds `menace` / `menaceEnd` (the pose's sound words: when each starts and when it must have started to
// leave) in the variant's own rhythm, `balloonAt` / `wordMs` (the quote), and its own event lists. The static version
// (reduced) has none of them.
import { lengthShare } from "./vs-layout.mjs";

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.round;

/** Beats per variant on the shared clock (enter = the panel has landed, clash = the title hit, exit = the exit starts):
 *  [base, + k x length share, cap as a share of the length]. The exits are each variant's own length. */
export const SCORE_BEATS = Object.freeze({
  "cut-in": { enter: [300, 160], clash: [640, 260, 0.25], exit: [330, 120] },     // a whip: the shortest exit
  drop: { enter: [330, 180], clash: [700, 300, 0.26], exit: [560, 200] },         // the floor gives way: a long, staggered fall
  smash: { enter: [150, 0], clash: [900, 520, 0.33], exit: [620, 240] },          // a long build; the shutter closes on the eyes
  page: { enter: [380, 150], clash: [820, 380, 0.27], exit: [580, 240] }          // the page turns
});
export function scoreBeats(id, tableMs, reduced = false) {
  const b = SCORE_BEATS[id] ?? SCORE_BEATS["cut-in"];
  const T = Math.max(0, Number(tableMs) || 0), k = lengthShare("intro", T);
  const clashMs = Math.min(b.clash[0] + b.clash[1] * k, T * b.clash[2]);
  const exitMs = reduced ? T : Math.max(clashMs, T - (b.exit[0] + b.exit[1] * k));
  return { enterMs: reduced ? 0 : Math.min(b.enter[0] + b.enter[1] * k, clashMs), clashMs, exitMs, endMs: T };
}

/** The quote lettered word by word: wordMs apart, at most `max` ms a word, within `share` of the time left before `until`
 *  (0 = all at once: one word or no room). */
export function typeOn(words, from, until, { max = 140, share = 0.3, min = 60 } = {}) {
  if (words <= 1) return 0;
  const typeMs = Math.max(0, Math.min(max * (words - 1), (until - from) * share));
  return typeMs >= min * (words - 1) ? R(typeMs / (words - 1)) : 0;
}

const empty = (tl) => ({ reduced: true, balloonAt: (tl?.clashMs ?? 0) + 300, wordMs: 0, menace: [], menaceEnd: [] });

/* ---------------- cut-in: FLIGHT ---------------- */
export const FLIGHT = Object.freeze({ passFirst: 900, passGaps: [1250, 1550], passEnd: 450, slide: 1750, wordGap: 1400, wordMax: 3, ghosts: 3 });
export function cutInScore(tl, { words = 0, pose = false } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), passes: [], land: 0 };
  const C = tl.clashMs, X = tl.exitMs, k = lengthShare("intro", tl.endMs);
  const land = Math.max(1, Math.min(tl.enterMs, C - 120));
  const balloonAt = R(C + 360 + 180 * k);
  const out = { land, balloonAt, wordMs: typeOn(words, balloonAt, X), passes: [], menace: [], menaceEnd: [] };
  // light bands sweeping through the band: the tracking shot's rhythm (irregular, never a clock)
  for (let t = C + FLIGHT.passFirst, i = 0; t <= X - FLIGHT.passEnd; t += FLIGHT.passGaps[i++ % 2]) out.passes.push(R(t));
  if (pose) {
    for (let t = C + 420; t <= X - 900 && out.menace.length < FLIGHT.wordMax; t += FLIGHT.wordGap) out.menace.push(R(t));
    out.menaceEnd = out.menace.map((t) => R(Math.min(t + FLIGHT.slide, X - 60)));
  }
  return out;
}

/* ---------------- drop: GRAVITY ---------------- */
export const GRAVITY = Object.freeze({ letterFall: 300, letterStep: 55, cascade: 520, plateFall: 240, wordFall: 300, shockFirst: 700, shockGap: 680, shockGrow: 240, shockEnd: 380, wordMax: 3 });
/** letters = how many letters the name has (each falls on its own). */
export function dropScore(tl, { words = 0, pose = false, letters = 1 } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), shocks: [], amps: [], letterAt: [], plateAt: 0, ledgeAt: 0, fall0: 0 };
  const C = tl.clashMs, X = tl.exitMs;
  const n = Math.max(1, letters | 0);
  const step = n > 1 ? Math.min(GRAVITY.letterStep, GRAVITY.cascade / (n - 1)) : 0;
  const letterAt = Array.from({ length: n }, (_, i) => R(C + 70 + i * step));         // each letter starts falling
  const lettersDown = letterAt[n - 1] + GRAVITY.letterFall;
  const plateAt = R(lettersDown + 60), plateLand = plateAt + GRAVITY.plateFall;
  const balloonAt = R(plateLand + 120);
  const out = { ledgeAt: R(Math.max(tl.enterMs + 60, C - 170)), fall0: R(Math.max(tl.enterMs + 40, C - 330)), letterAt, plateAt, plateLand,
    balloonAt, wordMs: 0, shocks: [], amps: [], menace: [], menaceEnd: [] };
  // aftershocks: debris (or the pose's words) landing, the gaps growing and the jolts shrinking (a settling, not a clock)
  for (let t = balloonAt + GRAVITY.shockFirst, j = 0; t <= X - GRAVITY.shockEnd; t += GRAVITY.shockGap + GRAVITY.shockGrow * j, j++) {
    out.shocks.push(R(t)); out.amps.push(Math.max(0.35, 1 - 0.22 * j));
  }
  if (pose) {
    const m = Math.min(GRAVITY.wordMax, out.shocks.length);
    out.menace = out.shocks.slice(0, m).map((t) => t - GRAVITY.wordFall);           // a word falls and LANDS on the shock
    out.menaceEnd = out.menace.map((t, i) => (i + 1 < m ? out.menace[i + 1] + 150 : X - 120));
  }
  return out;
}

/* ---------------- smash: HEARTBEAT ---------------- */
export const HEART = Object.freeze({ last: 140, first: 260, gap0: 170, grow: 1.24, pair: 170, beat: 1050, holdFrom: 800, holdEnd: 350, insert: 700, insertFrom: 1300, insertEnd: 900, wordMax: 3 });
export function smashScore(tl, { words = 0, pose = false } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), heart: [], pulses: [], inserts: [] };
  const C = tl.clashMs, X = tl.exitMs, k = lengthShare("intro", tl.endMs);
  // the heartbeat before the hit: from the hit backwards, every gap a quarter longer (so it ACCELERATES into the hit)
  const heart = [];
  for (let t = C - HEART.last, g = HEART.gap0; t >= HEART.first; t -= g, g *= HEART.grow) heart.unshift(R(t));
  // the eye-catch again in the hold, when it has room: none at 3 s, one at 4.5 s, two at 8 s
  const hold = X - C, n = hold >= 4800 ? 2 : hold >= 2400 ? 1 : 0;
  const a = C + HEART.insertFrom, b = X - HEART.insertEnd - HEART.insert;
  const inserts = b < a ? [] : Array.from({ length: n }, (_, i) => ({ t: R(n === 1 ? (a + b) / 2 + (b - a) * 0.15 : a + ((b - a) * i) / (n - 1)), ms: HEART.insert }));
  const inIns = (t, pad = 160) => inserts.some((s) => t > s.t - pad && t < s.t + s.ms + pad);
  // the slow heart through the hold: lub-dub pairs, never during an insert
  const pulses = [];
  for (let t = C + HEART.holdFrom; t <= X - HEART.holdEnd; t += HEART.beat) if (!inIns(t) && !inIns(t + HEART.pair)) pulses.push(R(t));
  const balloonAt = R(C + 330 + 150 * k);
  const out = { heart, pulses, inserts, balloonAt, wordMs: R(typeOn(words, balloonAt, X) * 0.55), menace: [], menaceEnd: [] };
  if (pose) {
    // the words land ON a lub: the first right after the hit, then every other pulse
    const cand = [C + 420, ...pulses.filter((p, i) => i % 2 === 1)].filter((t) => t <= X - 700 && !inIns(t, 300));
    out.menace = cand.slice(0, HEART.wordMax).map(R);
    out.menaceEnd = out.menace.map((t, i) => {
      const nextIns = inserts.find((s) => s.t > t);
      return R(Math.min(i + 1 < out.menace.length ? out.menace[i + 1] + 120 : X - 120, nextIns ? nextIns.t - 40 : Infinity));
    });
  }
  return out;
}

/* ---------------- page: READING ---------------- */
export const READING = Object.freeze({ move: 260, stay: 700, stayShare: 0.22, stayPose: 1100, stayPoseShare: 0.3, stayMin: 450, read: 500, minRead: 900, toFull: 380, insetRoom: 1300, insetAfter: 350, wordLife: 600 });
/** quote = whether there is a caption (P3). The camera's stops: [{ at, panel: "p1" | "p2" | "p3" | "page", ms }] where `at`
 *  is when the camera has arrived (it moves for `ms` before). A quote always gets its P3 stop (shorter stays when the
 *  intro is short); the whole page is a stop only when it fits before the exit (else the exit itself pulls out). */
export function pageScore(tl, { words = 0, pose = false, quote = true } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), stops: [], caption: 0, inset: 0 };
  const C = tl.clashMs, X = tl.exitMs, M = READING.move;
  const hold = X - C;
  const stops = [{ at: 0, panel: "p1", ms: 0 }, { at: R(C - 60), panel: "p2", ms: M }];
  // how long the camera stays on P2 (the hit, the name; with the pose a sound word lands there)
  const stay = pose ? Math.max(READING.stayPose, hold * READING.stayPoseShare) : Math.max(READING.stay, hold * READING.stayShare);
  let t = C + stay;
  let caption = 0, wordMs = 0, full;
  if (quote && words > 0) {
    if (t + M + READING.minRead > X - 300) t = Math.max(C + READING.stayMin, X - 300 - M - READING.minRead);
    stops.push({ at: R(t + M), panel: "p3", ms: M });
    caption = R(t + M - 80);
    // reading order: the caption's words one after another, never a column of stubs (judge D6)
    wordMs = words > 1 ? R(clamp(((X - 300 - caption - READING.read) / Math.max(1, words - 1)) * 0.6, 60, 150)) : 0;
    full = caption + 300 + Math.max(700, (words - 1) * wordMs + READING.read);
  } else full = t;
  if (full + READING.toFull <= X - 150) stops.push({ at: R(full + READING.toFull), panel: "page", ms: READING.toFull });
  const page = stops.find((s) => s.panel === "page");
  const inset = page && X - page.at >= READING.insetRoom ? R(page.at + READING.insetAfter) : 0;
  const out = { stops, caption, inset, balloonAt: caption, wordMs, menace: [], menaceEnd: [] };
  if (pose) {
    // a sound word is panel content: one in P2 while the camera is on it, one in the inset P4
    const next = stops[2];
    const w1 = C + 380, e1 = (next ? next.at - next.ms : X) - 60;
    if (e1 - w1 >= READING.wordLife) { out.menace.push(R(w1)); out.menaceEnd.push(R(e1)); }
    if (inset && X - 120 - (inset + 200) >= READING.wordLife) { out.menace.push(R(inset + 200)); out.menaceEnd.push(R(X - 120)); }
  }
  return out;
}

/** The score of a variant id (an unknown id: the cut-in's). opts: { words, pose, quote, letters } */
export function scoreOf(id, tl, opts = {}) {
  if (id === "drop") return dropScore(tl, opts);
  if (id === "smash") return smashScore(tl, opts);
  if (id === "page") return pageScore(tl, opts);
  return cutInScore(tl, opts);
}

/** The motion of a sound word on its own clock (u = ms since its startAt), as an offset from its resting spot (px):
 *  cut-in: in from the right fast, then drifting left with the flow; drop: falls from above and lands at `fall` ms;
 *  others: still (the variant moves the layer). -> { dx, dy } */
export function wordDrift(id, u, { W = 1600, H = 900, fall = GRAVITY.wordFall } = {}) {
  const t = Math.max(0, u);
  if (id === "cut-in") {
    const a = Math.min(1, t / 380), e = 1 - (1 - a) ** 3;
    return { dx: 0.42 * W * (1 - e) - 0.035 * W * (t / 1000), dy: 0 };
  }
  if (id === "drop") {
    const a = Math.min(1, t / fall);
    return { dx: 0, dy: -0.75 * H * (1 - a * a) };
  }
  return { dx: 0, dy: 0 };
}
