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
import { letters, showing, busyMs, seatMode, decodeOnce } from "./player.mjs";
import { figureGeom, standIn, nameBitmap, hasStand, hitSpec, idle } from "./intro-kit.mjs";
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

/* ---------------- the page ---------------- */
const done = new Set();                     // urls warmed (or found not to be cut-outs) on this page
let running = null;
const log = [];                             // dev: each piece of the warm-up { u, step, at, ms } (performance.now), at most 80
const timed = (u, step, fn) => { const t = performance.now(); try { return fn(); } finally { if (log.length < 80) log.push({ u: String(u).split("/").pop(), step, at: Math.round(t), ms: +(performance.now() - t).toFixed(2) }); } };
// a show scheduled or playing, or one that ended under AFTER_MS ago (the eye is still on the table: resume a little later)
const AFTER_MS = 1500;
let busyAt = -Infinity;
const busy = () => { if (showing() || busyMs() > 0) { busyAt = performance.now(); return true; } return performance.now() - busyAt < AFTER_MS; };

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
    if (g.kind !== "cut") { done.add(url); return; }                     // a framed portrait: no figure, no stand-in
    nameBitmap(pic, url);
    if (hasStand(pic, g)) { done.add(url); return; }
    await idle();
    if (busy()) return;
    const c = timed(url, "standIn", () => standIn("stand-warm", pic, g));
    if (!c) return;
    let n = 0;
    const before = letrDone(I);
    try { n = timed(url, "warmFor(queue)", () => I.warmFor?.({ ...hitSpec("stand-warm"), subject: c }) ?? 0); } catch { n = 0; }   // LETR's figure (its own idle moment)
    if (!n) { done.add(url); return; }                                     // impact frames off on this seat
    // LETR works the queued pieces out in its OWN idle callbacks (timeout 250 ms), which this file cannot hold back when a
    // show comes: wait until they are done before the next piece, so at most this picture's few pieces are ever pending
    // (measured: with 3-4 pictures queued at once, a show asked for then got LETR's backlog in its lead)
    await letrDrained(I, before + n);
    if (busy()) return;
    try { timed(url, "warm", () => I.warm?.(c)); } catch { /* the show works it out */ }             // its own-colour art (the shadow frame's)
    done.add(url);
    await idle();
  } finally { if (own) { try { pic.bitmap.close?.(); } catch { /* gone */ } } }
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
      let off = false; try { off = globalThis.localStorage?.getItem(WARM_OFF_KEY) === "off"; } catch { /* no storage */ }
      if (off || seatMode() !== "full" || reducedMotion()) return "skip";
      const I = letters()?.impact;
      if (!I?.warmFor) return "no-letters";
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
