// STAND-IN WARM-UP (dev/intro-perf-lead-letr.md).
// Every intro hits with LETR's impact frames on the struck FIGURE: a hidden 256 px stand-in canvas of the pose
// (intro-kit standIn). LETR works its art out from that canvas's pixels once per canvas (cut-out, inked, negative,
// own colours): on a real cut-out pose (half the canvas opaque, thousands of colours) that is 25-45 ms of pixel work in
// two or three tasks, and on a cold first play it landed in the intro's lead as one 24-30 ms frame about 900 ms before
// the start (on the lane's flat placeholder mannequin it was a few ms, so intro-perf-v10 never saw it).
// The stand-in's pixels depend only on the picture and its crop (intro-kit standKey), and one stand-in now serves every
// variant and window size. So that work is PREPAID here, at an unwatched moment: after the world loads (behind the GPU
// rehearsal) and when a scene is drawn, for the characters this seat is likely to see introduced (the tokens it sees
// on the viewed scene first, then the other actors it may see), at most WARM_MAX pictures, one piece per idle slot,
// never while a show is scheduled or playing. A show of such a character then finds the stand-in and LETR's art made.
// A character not warmed here works it out in the show's lead exactly as before (the picture is the same either way).
import { letters, showing, busyMs, seatMode, decodeOnce, leadV16On } from "./player.mjs";
import { figureGeom, standIn, nameBitmap, hasStand, hitSpec, idle, fontSpecs, fitWarmSizes, fitWarmStep } from "./intro-kit.mjs";
import { drawnOn, drawnSoon, aheadWave } from "./anime-hit.mjs";
import { INTRO } from "./intro-layout.mjs";
import { introComposition } from "./intro-layout.mjs";
import { recordOf } from "./adapter.mjs";
import { introPayload } from "./intro-data.mjs";
import { reducedMotion } from "../constants.mjs";

export const WARM_OFF_KEY = "mth.standWarm";   // localStorage "off" = no warm-up on this seat (A/B measuring)
export const WARM_MAX = 8;                 // pictures warmed per page (each keeps a 256 px canvas + LETR's art of it, ~2 MB)

/* ---------------- pure ---------------- */
/** The pictures to warm, in order, from candidate payload pictures ({ pose, img }: the intro's own choice is the pose,
 *  else the portrait): unique, non-empty, not already done, at most `max`. */
export function warmList(cands, done = new Set(), max = WARM_MAX) {
  const out = [];
  for (const c of cands ?? []) {
    const u = c?.pose || c?.img || "";
    if (!u || /\.svg([?#]|$)/i.test(u) || done.has(u) || out.includes(u)) continue;
    out.push(u);
    if (out.length + done.size >= max) break;
  }
  return out;
}

/** The order to warm in: the poses of the viewed scene's tokens, then the other actors' poses (player characters first:
 *  the caller sorts), then the scene tokens' portraits (a cut-out portrait is a figure too; a framed one is skipped after
 *  its decode). A scene full of tokens never pushes the posed characters out of the cap. */
export function candidateOrder(tokens = [], actors = []) {
  return [...tokens.filter((p) => p?.pose), ...actors.filter((p) => p?.pose), ...tokens.filter((p) => p && !p.pose && p.img).map((p) => ({ pose: "", img: p.img }))];
}

/** Lead v13 (dev/intro-perf-lead-v13.md): drop what an armed LETR impact (I.prepare) painted: its drawings' canvases and
 *  figure layers. -> the number of canvases freed. */
export function freeArmed(a) {
  let n = 0;
  for (const f of a?.plan?.frames ?? []) {
    if (f?.cv) { try { f.cv.width = 0; f.cv.height = 0; } catch { /* a test double */ } f.cv = null; n++; }
    for (const L of f?.figEls ?? []) { try { L.el.remove?.(); L.el.width = 0; L.el.height = 0; } catch { /* gone */ } n++; }
    if (f) f.figEls = null;
  }
  return n;
}

/** Lead v14 (dev/intro-perf-lead-v14.md): run a LETR stepper ({ step(ms) -> more?, cancel() }: I.warm / I.prepare with
 *  { steps: true }, LETR 1.9.30) a step of at most ~`ms` per idle slot (`slot()` resolves with the step's length), giving way
 *  the moment `stop()` says a show is asked for: cancel (LETR keeps nothing half done) -> "done" | "stopped" | "none" (an older
 *  LETR: it did the work in the call itself, the old way). `note({ steps, max })` gets the step count and the longest step. */
export async function runSteps(s, { stop, slot, ms = STEP_MS, clock = () => performance.now(), note } = {}) {
  if (!s || typeof s !== "object" || typeof s.step !== "function") return "none";
  let steps = 0, max = 0;
  try {
    for (;;) {
      if (stop?.()) { try { s.cancel?.(); } catch { /* gone */ } return "stopped"; }
      const len = slot ? await slot(ms) : ms;
      if (stop?.()) { try { s.cancel?.(); } catch { /* gone */ } return "stopped"; }
      const a = clock(); let more = false;
      try { more = s.step(len); } catch { more = false; }
      const d = clock() - a; steps++; if (d > max) max = d;
      if (!more) return "done";
    }
  } finally { note?.({ steps, max }); }
}
export const STEP_MS = 2;                  // a stepped piece's step (ms), well inside a 165 Hz frame's 6 ms

/* ---------------- the page ---------------- */
const done = new Set();                     // urls warmed (or found not to be cut-outs) on this page
let running = null;
const log = [];                             // dev: each piece of the warm-up { u, step, at, ms } (performance.now), at most 80
const timed = (u, step, fn) => { const t = performance.now(); try { return fn(); } finally { if (log.length < 80) log.push({ u: String(u).split("/").pop(), step, at: Math.round(t), ms: +(performance.now() - t).toFixed(2) }); } };
// a show scheduled or playing, or one that ended under AFTER_MS ago (the eye is still on the table: resume a little later)
const AFTER_MS = 1500;
let busyAt = -Infinity;
const busy = () => { if (showing() || busyMs() > 0) { busyAt = performance.now(); return true; } return performance.now() - busyAt < AFTER_MS; };
// an idle slot -> the step's length in it: what is left of the idle period (at most STEP_MS), 1 ms when it came by its timeout
export const idleStep = (ms) => new Promise((r) => { if (typeof requestIdleCallback !== "function") { setTimeout(() => r(1), 16); return; } requestIdleCallback((dl) => r(dl.didTimeout ? 1 : Math.max(0.8, Math.min(ms, dl.timeRemaining() - 0.5))), { timeout: 500 }); });
// a LETR stepper run in idle slots, logged as one piece { steps, max } (the piece's ms = its whole time, idle waits included)
const stepped = async (u, step, s) => { const t = performance.now(); let info = null; const r = await runSteps(s, { stop: busy, slot: idleStep, note: (x) => { info = x; } }); if (r !== "none" && log.length < 80) log.push({ u: String(u).split("/").pop(), step, at: Math.round(t), ms: +(performance.now() - t).toFixed(2), steps: info?.steps ?? 0, max: +(info?.max ?? 0).toFixed(2), r }); return r; };

/** The intro pictures of what this seat may see: visible tokens of the viewed scene first, then visible actors. */
function candidates() {
  const tokens = [], actors = [];
  const payload = (target) => { try { const p = introPayload(recordOf(target), null); return { pose: p.pose ?? "", img: p.img ?? "" }; } catch { return null; } };
  try { for (const t of canvas?.tokens?.placeables ?? []) if (t?.visible && t.document) { const p = payload(t.document); if (p) tokens.push(p); } } catch { /* no scene */ }
  try { for (const a of [...(game.actors ?? [])].sort((x, y) => Number(!!y.hasPlayerOwner) - Number(!!x.hasPlayerOwner))) if (a?.visible) { const p = payload(a); if (p?.pose) actors.push(p); } } catch { /* no actors */ }
  return candidateOrder(tokens, actors);
}

const letrDone = (I) => { const v = I?.stats?.warmFor; return Number.isFinite(v) ? v : null; };
/** Until LETR has worked out `want` warmFor pieces in all and its count has settled (pieces it queues on its own), or ~2 s. */
async function letrDrained(I, want) {
  if (letrDone(I) == null || !Number.isFinite(want)) { for (let i = 0; i < 3; i++) await idle(); return; }   // no stats: the old wait
  for (let i = 0; i < 60 && letrDone(I) < want; i++) await idle();
  for (let i = 0, k = -1; i < 20 && k !== letrDone(I); i++) { k = letrDone(I); await idle(); await idle(); }
}

async function warmOne(url, I) {
  const t0 = performance.now();
  const got = await decodeOnce(url);
  if (log.length < 80) log.push({ u: String(url).split("/").pop(), step: "decode", at: Math.round(t0), ms: +(performance.now() - t0).toFixed(2) });
  if (!got?.pic?.bitmap) return;
  const { pic, own } = got;
  try {
    if (busy()) return;
    await idle();
    if (busy()) return;
    const W = document.documentElement.clientWidth || innerWidth, H = document.documentElement.clientHeight || innerHeight;
    const g = timed(url, "geom", () => figureGeom(pic, W, H, introComposition("cut-in", W, H, { quote: false })));
    const big = drawnOn(I);                                              // the drawn cut (anime-hit.mjs): a finer stand-in, a framed portrait too
    if (g.kind !== "cut" && !big) { done.add(url); return; }             // a framed portrait: no figure, no stand-in
    nameBitmap(pic, url);
    if (hasStand(pic, g, big)) { done.add(url); return; }
    await idle();
    if (busy()) return;
    const c = timed(url, "standIn", () => standIn("stand-warm", pic, g, { big }));
    if (!c) return;
    let n = 0;
    const before = letrDone(I);
    try { n = timed(url, "warmFor(queue)", () => I.warmFor?.({ ...hitSpec("stand-warm", undefined, null, I), subject: c }) ?? 0); } catch { n = 0; }   // LETR's figure (its own idle moment)
    if (!n) { done.add(url); return; }                                     // impact frames off on this seat
    // LETR works the queued pieces out in its OWN idle callbacks (timeout 250 ms), which this file cannot hold back when a
    // show comes: wait until they are done before the next piece, so at most this picture's few pieces are ever pending
    // (measured: with 3-4 pictures queued at once, a show asked for then got LETR's backlog in its lead)
    await letrDrained(I, before + n);
    if (busy()) return;
    if (big) { done.add(url); return; }                                    // the drawn cut needs no other art of it, and is not painted ahead
    // lead v14: in steps (LETR 1.9.30 `{ steps: true }`: a stepper), so a show asked for meanwhile waits at most one ~2 ms
    // step; an older LETR does it in the call, as before
    let w = null;
    try { w = timed(url, "warm", () => I.warm?.(c, { steps: true })); } catch { /* the show works it out */ }             // its own-colour art (the shadow frame's)
    if ((await stepped(url, "warm(steps)", w)) === "stopped") return;
    // lead v13 (dev/intro-perf-lead-v13.md): the intro's impact painted once, unseen (I.prepare: every drawing for the view as
    // it is, nothing shown or counted), then dropped. Its shadow drawing makes the figure's paper and ink silhouettes, which
    // LETR keeps with the stand-in: each is a read-back of the (GPU) stand-in, and on a cold first play they were the 10-11 ms
    // paint (an over-budget frame) about 930 ms before the start; the show's own drawings are then painted as on a warm play
    await idle();
    if (busy()) return;
    if (typeof I.prepare === "function") {
      let a = null;
      try { a = timed(url, "rehearse", () => I.prepare({ ...hitSpec("stand-warm"), subject: c }, { steps: true })); } catch { /* the show paints it */ }
      let r = "none";
      try { r = await stepped(url, "rehearse(steps)", a); } finally { freeArmed(a); }
      if (r === "stopped") return;
    }
    done.add(url);
    await idle();
  } finally { if (own) { try { pic.bitmap.close?.(); } catch { /* gone */ } } }
}

/** Lead v13 (dev/intro-perf-lead-v13.md): the intro's faces loaded at an unwatched moment. On a fresh page the show's
 *  prepare() was the first to ask for one of them (Comic bold), and the font set's "loadingdone" then made moinen-maps
 *  rebuild every district label in the next frame: an over-budget frame at the play call (~1170 ms before the start). */
let fontsAsked = false;
export function warmFonts() {
  if (fontsAsked) return false;
  try {
    const H = document.documentElement.clientHeight || innerHeight;
    for (const spec of fontSpecs(H)) document.fonts.load(spec).catch(() => {});
    fontsAsked = true;
  } catch { /* no font API */ }
  return fontsAsked;
}

/** Lead v16 (dev/intro-perf-lead-v16.md): the quote's fit sizes (intro-kit quoteLadder, every fit scale) laid out once on a
 *  hidden copy at an unwatched moment, one size per idle slot, after the quote's face has loaded; a show asked for stops it
 *  (its prepare lays out what is still missing). -> "done" | "stopped" | "off" | "none" */
export async function warmFits({ stop = () => busy(), H = document.documentElement.clientHeight || innerHeight } = {}) {
  if (!leadV16On() || seatMode() === "off") return "off";
  try { await document.fonts.load(`bold ${Math.round(INTRO.quote.size * H)}px Comic`); } catch { /* no font API: the fallback face */ }
  const sizes = fitWarmSizes(H);
  if (!sizes.length) return "none";
  for (const s of sizes) {
    await idle();
    if (stop()) return "stopped";
    timed("fit", `fit ${s}`, () => fitWarmStep(s));
  }
  return "done";
}

/** What this page warmed (dev): the urls done and whether a pass is running. */
export const standWarmStats = () => ({ done: [...done], running: !!running, passes: passes.slice(), log: log.slice() });
const passes = [];                          // dev: each pass { at, end, result }
/** Warm the stand-ins of the likely intro pictures (idempotent; a running pass is reused). -> a promise. */
export function warmStands({ max = WARM_MAX } = {}) {
  if (running) return running;
  const pass = { at: Math.round(performance.now()), end: null, result: null };
  if (passes.length < 20) passes.push(pass);
  running = (async () => {
    try {
      warmFonts();                                                         // (every seat that may play an intro: before the switches)
      try { await warmFits(); } catch { /* the show's prepare lays them out */ }   // lead v16 (its own switch)
      let off = false; try { off = globalThis.localStorage?.getItem(WARM_OFF_KEY) === "off"; } catch { /* no storage */ }
      if (off || seatMode() !== "full" || reducedMotion()) return "skip";
      const I = letters()?.impact;
      if (!I?.warmFor) return "no-letters";
      for (let i = 0; i < 40 && drawnSoon(I); i++) await new Promise((r) => setTimeout(r, 500));   // LETR's shaders decide which stand-in is asked for
      await aheadWave(I, busy);
      for (const url of warmList(candidates(), done, max)) {
        for (let i = 0; i < 40 && busy(); i++) await new Promise((r) => setTimeout(r, 500));
        if (busy()) return "busy";
        try { await warmOne(url, I); } catch (e) { console.warn("moinens-talking-heads | stand-in warm-up", e); }
      }
      return "done";
    } catch { return "error"; }
  })().then((r) => { running = null; pass.end = Math.round(performance.now()); pass.result = r; return r; });   // (reset here: a pass that ends before its first await must not stay "running")
  return running;
}
