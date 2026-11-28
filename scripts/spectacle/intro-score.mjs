// Character intro variants v3 (dev/intro-variants-v3.md): each variant's own SCORE, the pure part (no DOM, no Foundry:
// dev/test-intro-variants.mjs runs it in node). The owner on v2: «różne, ale trochę na siłę; różnią się tylko układem».
// The judge: every variant owned only its first second; from the hit to the end all four played one shared animation (the
// same hold beats at the same times, the same rumble-word schedule, the same balloon timing, the same exit), and a longer
// intro only stretched that shared idle. So nothing of the hold is shared any more: each variant has its own rhythm, its
// own events over the hold, its own way of bringing the text in and its own exit, and a longer intro gives it more of
// its OWN events (never a longer still).
//
//   (v4, dev/intro-variants-v4.md: cut-in climbs a flight path with gusts and boosts; smash's heart slows after the hit.)
//   (v5, dev/intro-variants-v5.md: the quote is READ, not flashed: every score finishes it by `quoteDue` (readNeed ms before
//    the exit, at every length); every score says when it is complete (`full`); the cut-in's boosts are events with their
//    own sonic-boom word (from 4.5 s); drop's girder lands with him and the name lands at once, the balloon drops right
//    after, the aftershocks never thin out to nothing; smash's build is shorter, its heart settles at a living rate, the
//    eye-catch keeps the quote up; page reads its caption at every length and its sound word goes to P3 when P2 is short.)
//   cut-in  FLIGHT     one long lateral glide: no beats at all. The figure dashes in trailing afterimages that catch up
//                      on the hit; the hold is a tracking shot (streaks stream past, light bands sweep through: `passes`);
//                      BOOSTS (a sonic boom: he surges, a cone of air and a boom word go off behind him); the exit is the
//                      figure dashing out of frame with the path whipped after it (short).
//   drop    GRAVITY    things fall and land, one after another, in aftershocks: the pillar, the figure with the girder (the
//                      hit), the name's letters raining one by one, the plate, the balloon on its cord; then `shocks`
//                      (rocks, or with the pose the sound words) landing at growing gaps (capped: the scene keeps settling);
//                      the exit is the floor giving way: everything drops off the bottom, staggered (long).
//   smash   HEARTBEAT  tension then release: a heartbeat that ACCELERATES into the hit (`heart`), then lub-dub pulses
//                      settling to a resting beat through the hold (`pulses`) and, when there is time, the eye-catch again
//                      (`inserts`); the exit flatlines on a black end card with the name.
//   page    READING    the camera reads the page: P1 (the eyes), then P2 where the figure is revealed (the hit), then
//                      P3 where he speaks the caption (lettered in reading order), then the whole page (and, with time, an
//                      inset panel P4); the exit turns the page.
// Every score holds `menace` / `menaceEnd` (its sound words: when each starts and when it must have started to leave, with
// `menaceKinds` = the vocabulary kind of each, default the pose's rumble) in the variant's own rhythm, `balloonAt` /
// `wordMs` / `full` (the quote: it pops, its words' spacing, when the whole of it stands), and its own event lists. The
// static version (reduced) has none of them.
import { lengthShare } from "./vs-layout.mjs";
import { superScore } from "./intro-super.mjs";   // the "super" variant's score (its own pure file)
import { COLLAGE_BEATS, collageScore } from "./intro-collage.mjs";   // the "collage" variant's beats and score (its own pure file)
import { pressScore } from "./intro-press.mjs";   // the "press" variant's score (its own pure file)

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const R = Math.round;

/** Beats per variant on the shared clock (enter = the panel has landed, clash = the title hit, exit = the exit starts):
 *  [base, + k x length share, cap as a share of the length]. The exits are each variant's own length. v5: smash's and
 *  page's builds are shorter (judge v4 D8: a near-still quarter of a 3 s show), so their quote has room at 3 s. */
export const SCORE_BEATS = Object.freeze({
  "cut-in": { enter: [300, 160], clash: [640, 260, 0.25], exit: [330, 120] },     // a whip: the shortest exit
  // v7 (judge v6: drop opened on 0.9 s of empty field at 8 s; smash's slit took 1.2 s; page held P1 0.7 s): the builds stop
  // growing with the length (a longer intro gets more hold events, not a longer wait)
  drop: { enter: [270, 80], clash: [620, 140, 0.24], exit: [380, 100] },          // v10: the floor gives way, faster than the entrance
  smash: { enter: [150, 0], clash: [680, 300, 0.22], exit: [620, 240] },          // the build; the end card flatlines
  page: { enter: [300, 100], clash: [680, 240, 0.21], exit: [580, 240] },         // the page turns
  press: { enter: [260, 60], clash: [560, 220, 0.23], exit: [400, 120] },         // intro-press.mjs PRESS_BEATS: the plates register on the hit
  super: { enter: [200, 60], clash: [820, 220, 0.28], exit: [460, 140] }          // the build and the rush; the dolly through (= intro-super SUPER_BEATS)
});
export function scoreBeats(id, tableMs, reduced = false) {
  const b = id === "collage" ? COLLAGE_BEATS : SCORE_BEATS[id] ?? SCORE_BEATS["cut-in"];
  const T = Math.max(0, Number(tableMs) || 0), k = lengthShare("intro", T);
  const clashMs = Math.min(b.clash[0] + b.clash[1] * k, T * b.clash[2]);
  const exitMs = reduced ? T : Math.max(clashMs, T - (b.exit[0] + b.exit[1] * k));
  return { enterMs: reduced ? 0 : Math.min(b.enter[0] + b.enter[1] * k, clashMs), clashMs, exitMs, endMs: T };
}

/** The quote is the one piece of real content (judge v4 D1: at 3.0 s three variants showed it whole for half a second).
 *  readNeed = how long the WHOLE quote must stand before the exit starts: base + perWord a word, at most max, and never
 *  more than `share` of the hold (a 2.5 s show has little hold); quoteDue = when it must be complete. */
export const READ = Object.freeze({ base: 900, perWord: 110, max: 2600, share: 0.62 });
export const readNeed = (words, hold) => R(Math.max(0, Math.min(READ.max, READ.base + READ.perWord * Math.max(0, words), hold * READ.share)));
export const quoteDue = (tl, words) => R(tl.exitMs - readNeed(words, tl.exitMs - tl.clashMs));

/** The quote lettered word by word: wordMs apart, at most `max` ms a word, within `share` of the time left before `until`
 *  (0 = all at once: one word or no room). */
export function typeOn(words, from, until, { max = 140, share = 0.3, min = 60 } = {}) {
  if (words <= 1) return 0;
  const typeMs = Math.max(0, Math.min(max * (words - 1), (until - from) * share));
  return typeMs >= min * (words - 1) ? R(typeMs / (words - 1)) : 0;
}

const empty = (tl) => ({ reduced: true, balloonAt: (tl?.clashMs ?? 0) + 300, full: (tl?.clashMs ?? 0) + 300, wordMs: 0, menace: [], menaceEnd: [], menaceKinds: [] });
/** Words at least `gap` ms apart (the earlier kept), each with its kind. */
function spaced(list, gap) {
  const out = [];
  for (const w of [...list].sort((a, b) => a.t - b.t)) if (!out.length || w.t - out.at(-1).t >= gap) out.push(w);
  return out;
}

/* ---------------- cut-in: FLIGHT ---------------- */
// v4 (dev/intro-variants-v4.md, RISING SLIPSTREAM): the passes are the GUSTS of the climb (a light band runs down the flight
// path, the figure surges, the streamer snaps). v5: BOOSTS are real events (judge v4 D5: two-frame boosts nobody saw, and 4 s
// with nothing new at 8 s): one from 4.3 s, two from 6.2 s, three from 7.6 s; each is a sonic boom: he crouches and shoots up
// the path, a cone of air bursts behind him, the camera kicks, and a boom word (`sonicboom`) goes off and streams down the
// path. The quote's balloon flies in already lettered (it is read at once, never typed in).
// v10 (critique A7: a row of equal pops, the boost as big as the hit): one energy curve: the hit is the peak, the hold a
// moving climb with at most one accent every two seconds: one boost from 4.3 s, two from 6.2 s (never three), the gusts
// sparser
export const FLIGHT = Object.freeze({ passFirst: 1100, passGaps: [2100, 2500], passEnd: 450, slide: 1750, ghosts: 3,
  boosts: [[6200, [0.38, 1]], [4300, [0.56]]], boostMs: 700, boostClear: 600, boostEnd: 1250,
  wordFirst: 420, wordGap: 900, fly: 240, wordOut: 320, wordRoom: 1000 });
// v6 (judge v5 D9: at 8 s the last second after the third boost was speed lines only): the last boost of a long flight is
// put as late as its own length allows (share 1 = held to exit - boostEnd), so its boom word streams down the path into
// the exit and the climb's last event is the strongest
// v7 (judge v6: at 8 s the third boost's word was not seen; it had 0.66 s before the exit): boostEnd 760 -> 1250, the last
// boom word stands 1.2 s and streams into the exit
export function cutInScore(tl, { words = 0, pose = false } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), passes: [], boosts: [], land: 0 };
  const C = tl.clashMs, X = tl.exitMs, k = lengthShare("intro", tl.endMs);
  const land = Math.max(1, Math.min(tl.enterMs, C - 120));
  const balloonAt = R(Math.max(C + 160, Math.min(C + 300 + 160 * k, quoteDue(tl, words) - FLIGHT.fly)));
  const out = { land, balloonAt, full: balloonAt + FLIGHT.fly, wordMs: 0, passes: [], boosts: [], menace: [], menaceEnd: [], menaceKinds: [] };
  // boosts first (the events), at shares of the hold, clear of the exit
  const plan = FLIGHT.boosts.find(([from]) => tl.endMs >= from);
  for (const f of plan ? plan[1] : []) {
    const t = Math.floor(Math.min(C + (X - C) * f, X - FLIGHT.boostEnd));
    if (t <= X - FLIGHT.boostEnd && t >= C + 900 && (!out.boosts.length || t - out.boosts.at(-1) >= FLIGHT.boostMs + 400)) out.boosts.push(t);
  }
  // gusts through the flight path: the climb's rhythm (irregular, never a clock), never on a boost
  for (let t = C + FLIGHT.passFirst, i = 0; t <= X - FLIGHT.passEnd; t += FLIGHT.passGaps[i++ % 2]) {
    if (!out.boosts.some((b) => Math.abs(b - t) < FLIGHT.boostClear)) out.passes.push(R(t));
  }
  // the words: with the pose a rumble right after the hit, and every boost's boom (with or without the pose)
  // (never more than three words: with three boosts the boosts' booms take them all)
  // v8 (judge v7 C4: at 8 s no word for 1.9 s after the hit): the rumble also comes before three boosts when it can stand
  // its read (wordRoom) and leave before the first boom
  const roomy = out.boosts.length < 3 || out.boosts[0] + 40 - (C + FLIGHT.wordFirst) >= FLIGHT.wordRoom + FLIGHT.wordOut;
  const ws = spaced([...(pose && C + FLIGHT.wordFirst <= X - 900 && roomy ? [{ t: R(C + FLIGHT.wordFirst), kind: "rumble" }] : []),
    ...out.boosts.map((t) => ({ t: t + 40, kind: "sonicboom" }))], FLIGHT.wordGap);
  out.menace = ws.map((w) => w.t);
  out.menaceKinds = ws.map((w) => w.kind);
  // v7 (judge v6: a new boom word was born on the old one; live the path had room for one spot only): a word streams off
  // before the next boom goes off
  // v8 (judge v7 C2: at 8 s the third word was born on the second): it has streamed off (wordOut) before the next is born
  // (a boom word still stands its second: then it leaves just before the next, at least 140 ms clear: it is gone by its end)
  out.menaceEnd = out.menace.map((t, i) => { const nx = out.menace[i + 1] ?? Infinity; return R(Math.min(t + FLIGHT.slide, X - 60, nx - 140, Math.max(t + 1000, nx - FLIGHT.wordOut))); });
  return out;
}

/* ---------------- drop: GRAVITY ---------------- */
// v5 (judge v4: the ledge sat empty 0.3 s, gravity ended at the landing, the balloon came 1.4 s late, the last seconds were
// rain only): the girder lands WITH him on the hit and the first letter lands right after; the balloon drops right after
// the hit (complete by quoteDue); the aftershocks start once the name is down and their gaps stop growing at shockMax,
// their force never under ampMin and every third one a big rock (`big`); without the pose the big ones bring a debris word.
// v8 (the owner on v7: «Remove the falling pebbles completely ... the figure is on one side, the stones on the other,
// completely unrelated»; judge v7: a 0.6 s freeze before every 4.5 s exit, one word from 4.5 to 7.8 at 8 s, each new word
// landing on the old one): the aftershocks are HIS (no rocks, no grit): every shock comes out of his landing (a ring along
// the floor at his feet, dust from his feet, his squash, the letters' ripple from the girder's root); the shocks run on to
// the exit (the last one `lastShock` before it), the gaps capped lower; the words alternate two kinds (never one word
// twice) and each is gone (`wordOut`) before the next breaks out
// v10 (critique Part B drop + A7: weight is timing, not props; one energy curve): ONE long fall (fall: from C - fall, an
// ease-in) onto the floor at the hit, the name with him; after it the hold settles: his weight shifts (`shocks`, now at
// most one every two seconds, small), no aftershock rings, no dust, no girder, no letter rain; the words come on the shifts
export const GRAVITY = Object.freeze({ letterFall: 300, letterStep: 55, cascade: 520, firstLand: 90, plateFall: 240, girder: 230, fall: 420,
  balloonFall: 240, balloonAfter: 300, wordFall: 300, shockAfter: 700, shockGap: 2000, shockGrow: 200, shockMax: 2400, shockEnd: 600,
  lastShock: 200, ampMin: 0.7, wordMax: 4, wordLife: 1500, wordOut: 760, sagMax: 2 });
/** v8: the words' kinds in turn (two sounds of the landing: never the same word twice). */
export const DROP_KINDS = Object.freeze({ pose: Object.freeze(["rumble", "thud"]), plain: Object.freeze(["thud", "stomp"]) });
// v6 (judge v5 D4: at 8 s one word stood still 3.8 s and the gaps between shocks were rain only): the gaps stop at 900 ms,
// the small jolts never under 0.7, up to five words, each LANDS on its shock and leaves after wordLife (a new one lands
// before the picture settles); the big shocks bend the girder a little further each time (sagMax degrees, the mount); the
// last word never fades in place: it stands into the exit and falls with its field (menaceEnd past the end)
/** letters = how many letters the name has (each falls on its own). */
export function dropScore(tl, { words = 0, pose = false, letters = 1 } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), shocks: [], amps: [], big: [], letterAt: [], plateAt: 0, ledgeAt: 0, fall0: 0 };
  const C = tl.clashMs, X = tl.exitMs;
  const n = Math.max(1, letters | 0);
  const step = n > 1 ? Math.min(GRAVITY.letterStep, GRAVITY.cascade / (n - 1)) : 0;
  const letterAt = Array.from({ length: n }, (_, i) => R(C + GRAVITY.firstLand - GRAVITY.letterFall + i * step));   // each letter starts falling
  const lettersDown = letterAt[n - 1] + GRAVITY.letterFall;
  const plateAt = R(lettersDown + 40), plateLand = plateAt + GRAVITY.plateFall;
  const balloonAt = Math.min(Math.floor(C + GRAVITY.balloonAfter), R(Math.max(C + 120, Math.min(C + GRAVITY.balloonAfter, quoteDue(tl, words) - GRAVITY.balloonFall))));
  const out = { ledgeAt: R(Math.max(tl.enterMs + 20, C - GRAVITY.girder)), fall0: R(Math.max(tl.enterMs + 40, C - GRAVITY.fall)), letterAt, plateAt, plateLand,
    balloonAt, full: balloonAt + GRAVITY.balloonFall, wordMs: 0, shocks: [], amps: [], big: [], menace: [], menaceEnd: [], menaceKinds: [] };
  // aftershocks: rocks (or the pose's words) landing, the gaps growing to shockMax, the jolts shrinking to ampMin
  const first = Math.max(C + 300, out.full) + GRAVITY.shockAfter;
  for (let t = first, j = 0; t <= X - GRAVITY.shockEnd; t += Math.min(GRAVITY.shockMax, GRAVITY.shockGap + GRAVITY.shockGrow * j), j++) {
    const big = j % 3 === 2;
    out.shocks.push(R(t)); out.big.push(big); out.amps.push(big ? 1 : Math.max(GRAVITY.ampMin, 1 - 0.16 * j));
  }
  // v8 (judge v7 D3: 0.6 s at map-idle before every 4.5 s exit): one more shock right before the exit when the last one is
  // far from it (the floor gives way on it)
  // (v10: no extra shock before the exit: the exit itself is the last event, faster than the entrance)
  // the words: one on a shock (v8: with or without the pose: judge v7, no word for 2 s after the landing without it), spread
  // over the whole hold, at least wordLife apart so one has left before the next breaks out
  const cand = out.shocks.filter((t) => t <= X - 500).map((t) => t - GRAVITY.wordFall);
  const picked = [];
  for (const t of cand) if (picked.length < GRAVITY.wordMax && t > C + 200 && (!picked.length || t - picked.at(-1) >= GRAVITY.wordLife - 300)) picked.push(t);
  out.menace = picked;
  const kinds = pose ? DROP_KINDS.pose : DROP_KINDS.plain;
  out.menaceKinds = out.menace.map((t, i) => kinds[i % kinds.length]);
  // v8 (judge v7 D7: each new word landed on the old one for 0.1 s): a word has LEFT (its exit played) before the next one
  // breaks out; the last stands into the exit and falls with its field
  out.menaceEnd = out.menace.map((t, i) => (i + 1 < out.menace.length ? Math.min(out.menace[i + 1] - GRAVITY.wordOut, t + GRAVITY.wordLife) : R(tl.endMs + 400)));
  return out;
}

/* ---------------- smash: HEARTBEAT ---------------- */
// v4 (dev/intro-variants-v4.md, CINEMA FRAME): after the hit the heart SLOWS DOWN (the release): lub-dub pulses from just
// after the hit, every gap a fifth longer up to the resting beat; the balloon pops on the first lub and its words come in
// CHUNKS on the next lubs. v5: the resting beat is 780 ms (1050 left 0.6 s of a frozen screen between beats, judge v4 D3);
// the chunks are all in by quoteDue; the eye-catch inserts come once the quote has stood its read time and the balloon STAYS
// up through them (judge v4 D2: the insert cut the quote away as it completed); without the pose a heartbeat word lands on
// a late lub.
// v7: `first` 260 -> 220: the shorter clash (the slit opens quicker) still leaves two beats before the hit at 2.5 s
// v10 (critique A7: the hold was a row of equal pops, later ones as big as the hit): the heart after the hit is SLOWER and
// heavier (fewer lubs, the resting beat 1.25 s), one eye-catch at most, no rally into the end (the end card is the peak-end)
export const HEART = Object.freeze({ last: 140, first: 220, gap0: 170, grow: 1.24, holdFrom: 450, slowFirst: 520, slow: 1.3, beat: 1250, holdEnd: 350,
  dub: 170, dubShare: 0.35, insert: [420, 280], insertFrom: 1100, insertAfter: 600, insertEnd: 600, insertPad: 160, oneAt: 2400, twoAt: Infinity,
  chunks: 3, chunkStep: 220, chunkIn: 120, wordMax: 4, rally: Infinity, rallyGap: 470, longQuote: 9, wordGapMin: 1100, wordOut: 320, wordMinMs: 420 });
// v6 (judge v5 D3: at 8 s the heart stopped the film, 6.5-7.4 at map-idle with a flat trace, and no word after 3.4 s;
// D6: a long quote was complete at 2.4 s and gone at 4.1): the heart RALLIES in its last `rally` ms before the exit (the
// gaps shrink back toward rallyGap: it races into the end card's flatline), the words are spread over the whole hold
// (with the pose up to wordMax, wordGapMin apart; without it a heartbeat word on a lub in the second half too), and a
// long quote (>= longQuote words) comes in chunks at a fixed quick step from the pop, not on the slowing lubs
export function smashScore(tl, { words = 0, pose = false } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), heart: [], pulses: [], dubs: [], inserts: [], chunks: [] };
  const C = tl.clashMs, X = tl.exitMs, k = lengthShare("intro", tl.endMs);
  // the heartbeat before the hit: from the hit backwards, every gap a quarter longer (so it ACCELERATES into the hit)
  const heart = [];
  for (let t = C - HEART.last, g = HEART.gap0; t >= HEART.first; t -= g, g *= HEART.grow) heart.unshift(R(t));
  // after the hit it settles: lubs from C + holdFrom, the gaps growing to the resting beat
  const lubs = [];
  const rallyAt = X - HEART.rally, longHold = X - C >= 2 * HEART.rally;
  for (let t = C + HEART.holdFrom, g = HEART.slowFirst; t <= X - HEART.holdEnd;) {
    lubs.push(R(t));
    t += g;
    g = longHold && t >= rallyAt ? Math.max(HEART.rallyGap, g * 0.8) : Math.min(HEART.beat, g * HEART.slow);
  }
  // the quote: the balloon pops on the first lub, the words in up to three chunks on the lubs after it, all in by the due
  // (a short intro has room for fewer chunks: one chunk = the whole quote at once)
  const due = quoteDue(tl, words), last = due - HEART.chunkIn;
  const balloonAt = R(Math.max(C + 280, Math.min(lubs[0] ?? C + 330 + 150 * k, last - (HEART.chunks - 1) * HEART.chunkStep)));
  const nCh = Math.max(words ? 1 : 0, Math.min(HEART.chunks, words, 1 + Math.floor(Math.max(0, last - balloonAt) / HEART.chunkStep)));
  const chunks = [];
  for (let i = 0, from = 0; i < nCh; i++) {
    const to = Math.round((words * (i + 1)) / nCh);
    const quick = words >= HEART.longQuote ? balloonAt + HEART.chunkStep * i : Infinity;      // a long quote: no waiting for the lubs
    let at = Math.min(quick, lubs[i] ?? balloonAt + 260 * i, last - (nCh - 1 - i) * HEART.chunkStep);
    at = i ? Math.max(at, chunks.at(-1).at + HEART.chunkStep) : balloonAt;
    chunks.push({ at: R(at), from, to });
    from = to;
  }
  const full = chunks.length ? chunks.at(-1).at + HEART.chunkIn : balloonAt + 300;
  // the eye-catch again once the quote has been read for a while, starting ON a lub when one falls in its room
  const hold = X - C, n = hold >= HEART.twoAt ? 2 : hold >= HEART.oneAt ? 1 : 0, ms = R(HEART.insert[0] + HEART.insert[1] * k);
  const a = Math.max(C + HEART.insertFrom, full + HEART.insertAfter), b = Math.min(X - HEART.insertEnd - ms, longHold ? rallyAt - 250 - ms : Infinity);   // v6: never into the rally
  const inserts = [];
  // v8 (judge v7 S4: no word after the insert at 4.5 s): a single insert comes earlier in its room (a word after it)
  if (n && b >= a) for (const f of n === 1 ? [0.3] : [0.12, 0.88]) {
    const want = a + (b - a) * f, lub = lubs.filter((t) => t >= a && t <= b).sort((p, q) => Math.abs(p - want) - Math.abs(q - want))[0];
    const t = R(lub ?? want);
    if (!inserts.length || t >= inserts.at(-1).t + inserts.at(-1).ms + 500) inserts.push({ t, ms });
  }
  const inIns = (t, pad = HEART.insertPad) => inserts.some((s) => t > s.t - pad && t < s.t + s.ms + pad);
  // v7 (judge v6 D7: 0.35 s at map-idle after the insert at 8 s): the heart beats again as the frame opens after an insert
  const inIns0 = (t) => inserts.some((s) => t > s.t - HEART.insertPad && t < s.t + s.ms + HEART.insertPad);
  for (const s of inserts) {
    const t = R(s.t + s.ms + HEART.insertPad + 90);
    if (t <= X - HEART.holdEnd && !lubs.some((l) => !inIns0(l) && Math.abs(l - t) < 330)) lubs.push(t);
  }
  lubs.sort((p, q) => p - q);
  const pulses = [], dubs = [];
  lubs.forEach((t, i) => {
    const gap = (lubs[i + 1] ?? X) - t, dub = R(Math.min(HEART.dub, gap * HEART.dubShare));
    if (!inIns(t) && !inIns(t + dub)) { pulses.push(t); dubs.push(dub); }
  });
  const out = { heart, pulses, dubs, inserts, chunks, balloonAt, full, wordMs: 0, menace: [], menaceEnd: [], menaceKinds: [] };
  // the words land ON a lub: with the pose every other pulse from the second; without it, a heartbeat word on a late lub
  const cand = pulses.filter((p, i) => i >= 1).filter((t) => t <= X - 700 && !inIns(t, 300));
  // spread: the candidates nearest to evenly spaced targets over the hold, at least wordGapMin apart
  const spread = (list, n) => {
    if (!list.length || n <= 0) return [];
    const a = list[0], b = list.at(-1), got = [];
    for (let k = 0; k < n; k++) {
      const want = n === 1 ? (a + b) / 2 : a + ((b - a) * k) / (n - 1);
      const c = list.filter((t) => !got.length || t - got.at(-1) >= HEART.wordGapMin).sort((p, q) => Math.abs(p - want) - Math.abs(q - want))[0];
      if (c != null && (!got.length || c > got.at(-1))) got.push(c);
    }
    return got;
  };
  const nW = pose ? Math.min(HEART.wordMax, Math.max(1, Math.floor((X - C) / 1500))) : (X - C >= 4500 ? 2 : 1);
  let ts = (pose ? spread(cand, nW) : spread(cand.filter((t) => t >= full), nW)).map(R);
  // v8 (judge v7 S4): when the last insert leaves the frame with no word after it, a word comes as the frame reopens (on
  // the lub after the insert, or right at the reopening)
  const lastIns = inserts.at(-1);
  if (lastIns) {
    const open = lastIns.t + lastIns.ms + HEART.insertPad;
    const lub = pulses.find((p) => p >= open && p <= X - 700);
    const t = R(lub ?? open);
    if (!ts.some((w) => w >= lastIns.t) && X - 120 - t >= HEART.wordMinMs && (!ts.length || t - ts.at(-1) >= HEART.wordMinMs)) ts.push(t);
  }
  // v8 (judge v7: a word overlapped the next for 0.1 s; a 0.35 s word nobody could read): each word has streamed off
  // (wordOut) before the next comes, and none stands less than wordMinMs (dropped instead)
  const endOf = (list) => list.map((t, i) => {
    const nextIns = inserts.find((s) => s.t > t);
    return R(Math.min(i + 1 < list.length ? list[i + 1] - HEART.wordOut : X - 120, nextIns ? nextIns.t - 40 : Infinity, t + 1900));
  });
  for (let guard = 0; guard < 6; guard++) { const e = endOf(ts), bad = ts.findIndex((t, i) => e[i] - t < HEART.wordMinMs); if (bad < 0) break; ts = ts.filter((_, i) => i !== bad); }
  out.menace = ts;
  out.menaceKinds = out.menace.map(() => (pose ? "rumble" : "heartbeat"));
  out.menaceEnd = endOf(ts);
  return out;
}

/* ---------------- page: READING ---------------- */
// v5: the caption is complete by quoteDue at every length (judge v4 D1: 0.4 s at 3 s): the camera comes down to P3 earlier
// in a short intro and the words come quicker (all at once when there is no room); a pose word that has no room in P2 goes
// to P3 (judge: no sound word at 3 s), `wordPanels` says which panel each word is in.
export const READING = Object.freeze({ move: 260, stay: 700, stayShare: 0.22, stayPose: 1100, stayPoseShare: 0.3, stayMin: 380, glance: 160, read: 500, toFull: 380, insetRoom: 1300, insetAfter: 350, wordLife: 480, stamp: 180, stayMax: 1150, wordMax: 85, titleRoom: 1500 });
/** quote = whether there is a caption (P3). The camera's stops: [{ at, panel: "p1" | "p2" | "p3" | "page", ms }] where `at`
 *  is when the camera has arrived (it moves for `ms` before). A quote always gets its P3 stop (shorter stays when the
 *  intro is short); the whole page is a stop only when it fits before the exit (else the exit itself pulls out). */
export function pageScore(tl, { words = 0, pose = false, quote = true } = {}) {
  if (!tl || tl.reduced) return { ...empty(tl), stops: [], caption: 0, inset: 0, wordPanels: [] };
  const C = tl.clashMs, X = tl.exitMs, M = READING.move;
  const hold = X - C;
  const stops = [{ at: 0, panel: "p1", ms: 0 }, { at: R(C - 60), panel: "p2", ms: M }];
  // how long the camera stays on P2 (the hit, the name; with the pose a sound word lands there)
  // v6 (judge v5 D7: at 8 s each stop was held 1.7 s by a slow push and the caption crawled): the stays are capped (stayMax)
  const stay = pose ? Math.max(READING.stayPose, Math.min(READING.stayMax, hold * READING.stayPoseShare)) : Math.max(READING.stay, Math.min(READING.stayMax - 300, hold * READING.stayShare));
  let caption = 0, wordMs = 0, full, glance = false;
  if (quote && words > 0) {
    const due = quoteDue(tl, words);
    caption = R(C + stay + M - 80);
    const typed = (c, w) => c + READING.stamp + Math.max(0, words - 1) * w + 100;
    const fit = (c) => (words > 1 ? Math.floor(clamp((due - c - READING.stamp - 100) / Math.max(1, words - 1), 0, READING.wordMax)) : 0);
    wordMs = words > 1 ? R(clamp(((X - 300 - caption - READING.read) / Math.max(1, words - 1)) * 0.6, 60, READING.wordMax)) : 0;
    if (typed(caption, wordMs) > due) {
      // a shorter stay on P2, down to stayMin; then quicker words; then all at once
      caption = R(Math.max(C + READING.stayMin + M - 80, due - (typed(0, 60))));
      wordMs = fit(caption);
      if (wordMs < 40) wordMs = 0;
    }
    if (typed(caption, wordMs) > due) {
      // v5: no time to go down to P3 and read there (a short intro): right after the hit the camera pulls out to the
      // whole page and the caption is stamped in P3 as it does (`glance`: the page read at a glance)
      glance = true;
      caption = R(C + READING.glance);
      wordMs = fit(caption);
      if (wordMs < 40) wordMs = 0;
      // v6 (known issue: no face close-up at 3 s): the glance goes down to P3 (his face and the caption), not out to the page
      stops.push({ at: caption + READING.toFull, panel: "p3", ms: READING.toFull });
    } else stops.push({ at: caption + 80, panel: "p3", ms: M });
    full = typed(caption, wordMs);
  } else full = R(C + stay);
  const pageAt = Math.max(full + (quote && words > 0 ? Math.max(700, READING.read) - 100 : 0), R(C + stay));
  if (pageAt + READING.toFull <= X - 150) stops.push({ at: R(pageAt + READING.toFull), panel: "page", ms: READING.toFull });
  const page = stops.find((s) => s.panel === "page");
  const inset = page && X - page.at >= READING.insetRoom ? R(page.at + READING.insetAfter) : 0;
  // v7 (judge v6 D6: at 8 s the page view and the inset were held 1.8 s by a slow push): with room after the inset the
  // camera closes on the panel's title box (the name and its plate) for the last read before the page turns
  const titleAt = inset && X - inset >= 1300 + READING.titleRoom ? R(Math.max(inset + 1300, X - READING.titleRoom + 300)) : 0;
  if (titleAt) stops.push({ at: titleAt, panel: "title", ms: 320 });
  const out = { stops, caption, inset, title: titleAt, glance, balloonAt: caption, full, wordMs, menace: [], menaceEnd: [], menaceKinds: [], wordPanels: [] };
  {
    // a sound word is panel content: one in P2 while the camera is on it (else in P3 beside the caption), one in the inset
    // P4 with the pose; v6 (known issue: no sound word without the pose): without the pose the hit's own word (a whump)
    const next = stops[2];
    const w1 = C + 220, e1 = (next ? next.at - next.ms : X) - 60;
    const p3 = stops.find((s) => s.panel === "p3"), e3 = (stops[stops.indexOf(p3) + 1] ? stops[stops.indexOf(p3) + 1].at - READING.toFull : X) - 60;
    if (e1 - w1 >= READING.wordLife) { out.menace.push(R(w1)); out.menaceEnd.push(R(e1)); out.wordPanels.push("p2"); }
    else if (p3 && e3 - (p3.at - 60) >= READING.wordLife) { out.menace.push(R(p3.at - 60)); out.menaceEnd.push(R(e3)); out.wordPanels.push("p3"); }
    const e4 = titleAt ? titleAt - 320 - 60 : X - 120;
    if (pose && inset && e4 - (inset + 200) >= READING.wordLife) { out.menace.push(R(inset + 200)); out.menaceEnd.push(R(e4)); out.wordPanels.push("p4"); }
    out.menaceKinds = out.menace.map(() => (pose ? "rumble" : "whump"));
  }
  return out;
}

/** The score of a variant id (an unknown id: the cut-in's). opts: { words, pose, quote, letters } */
export function scoreOf(id, tl, opts = {}) {
  if (id === "collage") return collageScore(tl, opts);
  if (id === "drop") return dropScore(tl, opts);
  if (id === "smash") return smashScore(tl, opts);
  if (id === "page") return pageScore(tl, opts);
  if (id === "press") return pressScore(tl, opts);
  if (id === "super") return superScore(tl, opts);
  return cutInScore(tl, opts);
}

/** The motion of a sound word on its own clock (u = ms since its startAt), as an offset from its resting spot (px):
 *  cut-in: born AT its spot (v5, judge v4 D6: it used to fly in from up the path, over his chest), then swept down the
 *  flight path faster and faster; drop: falls from above and lands at `fall` ms; others: still (the variant moves the
 *  layer). -> { dx, dy } */
export function wordDrift(id, u, { W = 1600, H = 900, fall = GRAVITY.wordFall, slope = 0, room = Infinity, from = null } = {}) {
  const t = Math.max(0, u);
  if (id === "cut-in") {
    // v8 (judge v7: the words drifted half off the left edge as they left): the drift eases out before it has used the
    // room the word has toward the edge (`room` px along the path; never past it)
    const s = t / 1000, raw = 0.03 * W * s + 0.045 * W * s * s, c = 1 / Math.hypot(1, slope);
    const d = -(Number.isFinite(room) && room > 0 ? room * (1 - Math.exp(-raw / room)) : Number.isFinite(room) ? 0 : raw);
    return { dx: d * c, dy: -d * slope * c };
  }
  if (id === "drop" && from) {
    // v8 (the owner on v7: every element must belong to the figure and its action): the word BREAKS OUT of his panel's
    // edge where the shock comes through (`from` = that point minus the word's rest) and is thrown up and over into its
    // spot (decelerating, a little arc), landing at `fall`; then it settles a hair under its own weight
    const a = Math.min(1, t / fall), e = 1 - (1 - a) * (1 - a), sink = Math.max(0, t - fall) / 1000;
    return { dx: from.dx * (1 - e), dy: from.dy * (1 - e) - 0.09 * H * Math.sin(Math.PI * a) + 0.012 * H * (1 - Math.exp(-2.5 * sink)) };
  }
  if (id === "drop") {
    // v7 (judge v6 drop: each word sat still 1.5-1.8 s): after it lands it keeps SINKING under its own weight (slowly, a
    // little faster at first: it is pressing into the field), so a held stone word is never a still picture
    const a = Math.min(1, t / fall), sink = Math.max(0, t - fall) / 1000;
    return { dx: 0, dy: -0.75 * H * (1 - a * a) + 0.022 * H * (sink + 0.6 * (1 - Math.exp(-3 * sink))) };
  }
  return { dx: 0, dy: 0 };
}
