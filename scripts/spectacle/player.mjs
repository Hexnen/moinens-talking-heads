// Spectacle playback on THIS seat (plan dev/vs-screen-plan.md §2.1-2.3, §5): every client plays the show the writer
// wrote into the world setting `spectacle`, on the table's shared clock, from its own warmed pictures.
//
//  - Clock: LETR's minimum-round-trip table clock (globalThis.MoinenLetters, L.clock) when an engine is there, else
//    game.time.serverTime. Show times are table ms; toPage() converts them to this page's performance.now().
//  - Filter: a seat plays only a show that is its own (scene / combat, show-state showIsMine), not during a technical
//    break, and not when its "Spectacles" setting is off. A seat that will not play a show it might wait for gets the
//    "end" hook at once.
//  - Late joiners and reloads: the setting is read in `ready` and on every scene change; a live show starts at its
//    current offset (show-state joinPlan).
//  - Skip: a click on the show or the "skip" key ends it here; Escape too, but only while a show is up and the focus is
//    not in a text field. All three end only the show on screen, never one queued behind it. A GM's Shift+click (or
//    api.vs.stop / the "skip for all" key) stops the show on screen for everyone. A skipped show never comes back on a
//    canvas redraw; only a show this seat left with its scene rejoins when the seat comes back.
//  - Everything runs on timers from the clock, nothing waits for animationend (hidden tabs, late joiners).
//  - While a show is up the bust stage's depth parallax loop is paused (its rAF loop draws even when the stage is
//    collapsed to thumbnails: plan §2.3 / review W1) and resumed at the end.
//
// LOOKS (the design agent's hook): registerLook(kind, look) replaces the look of "vs" or "intro". A look is
//   { id, timeline?(payload, { tableMs, reduced }) -> { enterMs, clashMs, exitMs }, mount(ctx) -> { destroy?(), clash?() },
//     prepare?(payload, { warm, startPage, letters, showId, tableMs, reduced }), release?(showId), premountMs? } (premountMs:
//     mount that long before the start, the root invisible and click-through until then, ctx.premount true, offsetMs < 0;
//     the "start" hook still comes at the start) (prepare: optional, called
//     when a show arrives: bake ahead in idle time, stop before startPage, the performance.now() of the first frame, so it
//     never delays the start; release: the show ended here, also one that never mounted: drop what prepare made for it)
//   ctx = { root, kind, payload, timeline, reduced, offsetMs, startPage, premount, picture(url), letters, isGM, edgeFade, t }
//     root      fixed full-window element, empty, already in the DOM (the look owns its children; it is removed after
//               the end, so destroy() is only for the look's own timers / LETR handles);
//     payload   the sanitized payload (cast-pure.mjs sanitizePayload);
//     timeline  normalized beats (timeline.mjs): 0 <= enterMs <= clashMs <= exitMs <= endMs = tableMs;
//     reduced   static version (reduced motion or the seat's "static" setting): cut in, hold, cut out, same end;
//     offsetMs  ms into the timeline at mount (> 0 for a late joiner: start WAAPI animations with delay = beat -
//               offsetMs, negative delays join mid-way); startPage = performance.now() of the timeline's 0 here (LETR
//               startAt / blowAt);
//     picture(url) -> { bitmap, w, h } (warmed ImageBitmap, longer side <= 1536, up to 1728 unscaled) or null (draw a silhouette);
//     letters   the LETR engine (L.play, L.impact) or null.
//   clash() is called at the clash beat (not for a late joiner past it).
import { MODULE_ID, reducedMotion, edgeFade, setting } from "../constants.mjs";
import { depthView } from "../stage.mjs";
import { normalizeShow, joinPlan, showIsMine, isLive, uiVolume } from "./show-state.mjs";
import { normalizeTimeline, defaultTimeline, beatsAhead } from "./timeline.mjs";
import { payloadImages } from "./cast-pure.mjs";
import { imageSize, decodeSize } from "./image-size.mjs";
import { jpegOrientation, swapsSides } from "./exif-orient.mjs";

export const HOOK = "moinensTalkingHeads.spectacle";
export const SHOW_SETTING = "spectacle";
const BREAK = "moinens-technical-break";
const MAX_SIDE = 1536;
const CACHE_MAX = 48;
/** Decoded bitmaps kept warm, in bytes (w x h x 4): a count alone let 48 bitmaps of 1536 px hold ~450 MB (review S11). */
export const CACHE_BYTES = 160 * 1024 * 1024;

/* lead v16 (dev/intro-perf-lead-v16.md): a premounted root at opacity 0 is neither painted nor rastered (Chrome skips a
   subtree under an exact 0), so ALL its layers were painted and rastered in the show's first frames (super: a full-window
   gradient dim and the planes, a dropped frame at +25..40 ms). A look with `rasterAheadMs` is drawn for the lead's last
   rasterAheadMs at PRERASTER_OPACITY instead: Chrome paints and rasters it then, in a quiet frame of the lead, and the start
   only flips the opacity on the compositor. 1/1000 of a layer moves a pixel by at most 0.26 of a level (no 8-bit value changes). */
export const PRERASTER_OPACITY = 0.001;
/** When to draw a premount at PRERASTER_OPACITY: { from (ms after the mount), ms (until the start) } or null (the look does
 *  not ask, the switch is off, or the lead is too short: the mount's own first frames are left alone, MIN_PRE ms). */
export function rasterPlan(ahead, rasterAheadMs, on = true) {
  if (!on || !(rasterAheadMs > 0) || !(ahead > 0)) return null;
  const ms = Math.min(rasterAheadMs, ahead - MIN_PRE);
  return ms >= 40 ? { from: ahead - ms, ms } : null;
}
const MIN_PRE = 60;
/** lead v16 A/B switch: localStorage "mth.leadV16" = "off" turns the v16 prepayments off on this seat (measuring only). */
export function leadV16On() { try { return globalThis.localStorage?.getItem("mth.leadV16") !== "off"; } catch { return true; } }

/* ---------------- clock ---------------- */
let L = null;
export async function initClock() {
  try { L = (await globalThis.MoinenLetters?.engine?.()) ?? null; } catch { L = null; }
  return L;
}
export const letters = () => L;
/** The static version on this seat (reduced motion or the seat's "static" setting). */
export const seatReduced = () => reducedMotion() || seatMode() === "static";
/** Table time (server ms). */
export function tableNow() {
  try {
    const c = L?.clock;
    if (c && (typeof c.ready === "function" ? c.ready() : c.ready)) {
      const v = typeof c.now === "function" ? c.now() : c.serverNow?.();
      if (Number.isFinite(v)) return v;
    }
  } catch { /* fall back */ }
  return game.time.serverTime;
}
/** Table ms -> this page's performance.now(). */
export const toPage = (ms) => performance.now() + (ms - tableNow());

/* ---------------- seat settings ---------------- */
const get = setting; // (key, fallback): the module's one settings read (constants.mjs, cleanup TH-8)
export const seatMode = () => (["full", "static", "off"].includes(get("spectacleMode", "full")) ? get("spectacleMode", "full") : "full");
export function breakActive() {
  try { return !!game.modules.get(BREAK)?.active && game.settings.get(BREAK, "active") === true; } catch { return false; }
}
export const readShow = () => normalizeShow(get(SHOW_SETTING, null));
const here = () => ({ sceneId: canvas?.scene?.id ?? null, combatId: game.combat?.id ?? null });

/* ---------------- pictures: warm-up cache ---------------- */
const cache = new Map(); // url -> { promise, pic: {bitmap, w, h} | null, used, bytes }
let cacheBytes = 0;
const route = (p) => (/^https?:/i.test(p) ? p : foundry.utils.getRoute(p));
const resizeOpts = (d) => (d.resize ? { resizeWidth: d.w, resizeHeight: d.h, resizeQuality: "high" } : {});
/** Decode off the main thread (wave 1 perf P1): fetch -> Blob -> createImageBitmap(blob, { resize }) decodes AND scales in
 *  the browser's decoder thread. createImageBitmap(<img>) decoded the picture a second time and resized it on the main
 *  thread (27-29 ms per 941 x 1672 picture, in the lead of every cold show). The size comes from the file's header
 *  (image-size.mjs), so the one call can resize; pictures up to 1.125 x MAX_SIDE are not resized at all. An unknown header
 *  decodes whole (still off-thread) and is scaled from the bitmap. null = this path failed (the caller falls back). */
async function decodeBlob(src) {
  if (typeof fetch !== "function") return null;
  let blob;
  try { const res = await fetch(src); if (!res.ok) return null; blob = await res.blob(); } catch { return null; }
  const first = new Uint8Array(await blob.slice(0, 65536).arrayBuffer());
  // a JPEG turned 90 / 270 degrees by its EXIF (5-8): the header has the stored size, the bitmap comes out turned, so a
  // resize box from the header would stretch it; such a picture decodes whole and is scaled from the bitmap (wave 2 T6)
  const head = swapsSides(jpegOrientation(first)) ? null : imageSize(first);
  if (head) return createImageBitmap(blob, resizeOpts(decodeSize(head.w, head.h, MAX_SIDE)));
  const full = await createImageBitmap(blob);
  const d = decodeSize(full.width, full.height, MAX_SIDE);
  if (!d.resize) return full;
  try { return await createImageBitmap(full, resizeOpts(d)); } finally { full.close?.(); }
}
/** The old path (a picture the fetch cannot read, e.g. a cross-origin URL without CORS): <img> decode + bitmap. */
async function decodeImg(src) {
  const img = new Image();
  img.decoding = "async";
  img.src = src;
  await img.decode();
  return createImageBitmap(img, resizeOpts(decodeSize(img.naturalWidth, img.naturalHeight, MAX_SIDE)));
}
/** Fetch + decode one picture into an ImageBitmap (longer side <= 1536, or up to 1.125 x that unscaled). Cached; never
 *  rejects (null = failed). */
export function warm(url) {
  if (!url) return Promise.resolve(null);
  const had = cache.get(url);
  if (had) { had.used = performance.now(); return had.promise; }
  const e = { pic: null, used: performance.now(), promise: null };
  e.promise = (async () => {
    try {
      const src = route(url);
      let bitmap = null;
      try { bitmap = await decodeBlob(src); } catch { bitmap = null; }
      if (!bitmap) bitmap = await decodeImg(src);
      e.pic = { bitmap, w: bitmap.width, h: bitmap.height };
      if (cache.get(url) === e) { e.bytes = bitmap.width * bitmap.height * 4; cacheBytes += e.bytes; trimCache(); }
      else { bitmap.close?.(); e.pic = null; }              // evicted while it decoded: nobody keeps it
    } catch (err) { console.warn(`${MODULE_ID} | spectacle picture`, url, err?.message ?? err); e.pic = null; }
    return e.pic;
  })();
  cache.set(url, e);
  trimCache();
  return e.promise;
}
/** The same decode as warm() WITHOUT keeping it (stand-warm.mjs, dev/intro-perf-lead-letr.md): a cached picture as it is
 *  ({ pic, own: false }), else a fresh decode the caller closes ({ pic, own: true }); null = failed. */
export async function decodeOnce(url) {
  if (!url) return null;
  const had = cache.get(url);
  if (had) { const pic = await had.promise; return pic ? { pic, own: false } : null; }
  try {
    const src = route(url);
    let bitmap = null;
    try { bitmap = await decodeBlob(src); } catch { bitmap = null; }
    if (!bitmap) bitmap = await decodeImg(src);
    return { pic: { bitmap, w: bitmap.width, h: bitmap.height }, own: true };
  } catch { return null; }
}
/** Evict the least recently used pictures (never one a run here needs) until both the count and the byte budget hold. */
function trimCache() {
  if (cache.size <= CACHE_MAX && cacheBytes <= CACHE_BYTES) return;
  const inUse = new Set([...runs.values()].flatMap((r) => r.images));
  const old = [...cache.entries()].filter(([u]) => !inUse.has(u)).sort((a, b) => a[1].used - b[1].used);
  for (const [u, e] of old) {
    if (cache.size <= CACHE_MAX && cacheBytes <= CACHE_BYTES) break;
    cache.delete(u); cacheBytes -= e.bytes ?? 0; e.bytes = 0; e.pic?.bitmap?.close?.();
  }
}
export const cacheStats = () => ({ count: cache.size, bytes: cacheBytes });
const pictureNow = (url) => cache.get(url)?.pic ?? null;

/* ---------------- looks ---------------- */
const looks = new Map();
/** Replace the look of a kind ("vs" | "intro"). Returns the previous one. */
export function registerLook(kind, look) {
  if (!["vs", "intro", "logo"].includes(kind) || typeof look?.mount !== "function") throw new Error("badLook");
  const prev = looks.get(kind);
  looks.set(kind, look);
  return prev;
}
export const lookOf = (kind) => looks.get(kind) ?? null;

/* ---------------- runs ---------------- */
const runs = new Map();      // show id -> run (at most one playing and one waiting: the writer never overlaps shows)
const done = new Set();      // show ids this seat finished or skipped (a re-delivered setting must not restart them)
const rejoin = new Set();    // show ids this seat dropped only because it was on another scene (they may join on return)
const stats = [];            // measurements, newest last (api.spectacle.stats())
let paused = null;           // the depth view this seat paused

function emit(phase, show, endsInMs = 0) {
  try { Hooks.callAll(HOOK, { phase, kind: show.kind, id: show.id, combatId: show.combatId ?? null, endsInMs: Math.max(0, Math.round(endsInMs)) }); }
  catch (e) { console.warn(`${MODULE_ID} | spectacle hook`, e); }
}

function stat(run, k, v) { run.stat[k] = v; }

function pauseDepth(on) {
  try {
    if (on) {
      const v = depthView?.();
      if (!v || paused) return;
      paused = v;
      cancelAnimationFrame(v.raf); v.raf = 0;
      v.wake = () => {};                                   // instance shadow of the prototype method: nothing schedules a frame
    } else if (paused && ![...runs.values()].some((r) => r.mounted)) {
      const v = paused; paused = null;
      delete v.wake;                                       // back to the prototype's wake()
      v.last = 0;
      v.wake?.();
    }
  } catch (e) { console.warn(`${MODULE_ID} | spectacle depth pause`, e); }
}
export const depthPaused = () => !!paused;
/** The bust stage's depth view was just created (its async start: ai-gen's scripts, the shader link). A show mounted before
 *  it existed (a late joiner or a reload joining a live show mounts at once) found nothing to pause, and the parallax loop
 *  then drew under the whole show (bughunt 6 TH-3): pause it now. */
export function onDepthView() { if ([...runs.values()].some((r) => r.mounted)) pauseDepth(true); }

/** Schedule `show` here (or say "end" at once when this seat will not play it). `local` = a private preview. */
export function schedule(show, { local = false } = {}) {
  if (!show?.kind || runs.has(show.id) || done.has(show.id)) return null;
  if (show.skip) { if (showIsMine(show, here())) emit("end", show); done.add(show.id); return null; }
  if (!local && (!showIsMine(show, here()) || breakActive() || seatMode() === "off")) {
    if (!showIsMine(show, here())) rejoin.add(show.id);
    emit("end", show); done.add(show.id); return null;
  }
  const now = tableNow();
  const plan = joinPlan(show, now);
  if (!plan) { done.add(show.id); return null; }
  // the run's start and end on THIS page's clock, fixed now: a table clock that jumps later (a server restart: wave 2
  // live QA F1) cannot move a run that is already scheduled, nor make busyMs() report the old run's hours
  const startPage = toPage(show.at), endPage = toPage(show.until);
  const run = { show, local, timers: [], mounted: false, started: false, handle: null, root: null, startPage, endPage, images: payloadImages(show.kind, show.payload), stat: { id: show.id, kind: show.kind, local } };
  stat(run, "recvMs", Math.round(now - show.wrote));
  stat(run, "lateMs", Math.max(0, Math.round(plan.offset)));
  runs.set(show.id, run);
  Promise.all(run.images.map(warm)).then(() => { stat(run, "readyMs", Math.round(tableNow() - show.wrote)); stat(run, "readyBeforeStartMs", Math.round(show.at - tableNow())); });
  // v7 perf: a look with premountMs is mounted that long before its start, invisible (mount below), when the lead allows
  const pre = lookOf(show.kind)?.premountMs ?? 0;
  const startIn = Math.max(0, startPage - performance.now() - pre);
  run.timers.push(setTimeout(() => mount(run), startIn));
  return run;
}

function mount(run) {
  if (!runs.has(run.show.id) || run.mounted) return;
  const show = run.show;
  if (!run.local && (!showIsMine(show, here()) || breakActive() || seatMode() === "off")) return finish(run, "filtered");
  const look = lookOf(show.kind);
  if (!look) return finish(run, "noLook");
  const reduced = reducedMotion() || seatMode() === "static";
  const startPage = run.startPage;
  // v7 perf: a PREMOUNT (offsetMs < 0): the look builds in the lead with its root invisible and click-through until the
  // start, so its build (v6: a 13-16 ms task at the start) is spread over the lead's frames; only when the lead is long
  // enough (60 ms) and no other show is on screen (a queued show follows the one playing: mounted at its start then)
  const ahead = startPage - performance.now();
  if (ahead > 0 && (ahead < 60 || [...runs.values()].some((r) => r.mounted && r !== run))) { run.timers.push(setTimeout(() => mount(run), ahead)); return; }
  const premount = ahead >= 60;
  const offsetMs = premount ? -ahead : Math.max(0, performance.now() - startPage);
  let tl;
  try { tl = normalizeTimeline(look.timeline?.(show.payload, { tableMs: show.tableMs, reduced }) ?? defaultTimeline(show.kind, show.tableMs, { reduced }), show.tableMs, reduced); }
  catch { tl = defaultTimeline(show.kind, show.tableMs, { reduced }); }
  if (offsetMs >= tl.endMs - 1) return finish(run, "late");
  const root = document.createElement("div");
  root.className = `mth-spectacle mth-spectacle-${show.kind}${reduced ? " is-static" : ""}`;
  root.dataset.show = show.id;
  root.setAttribute("role", "presentation");
  root.addEventListener("pointerdown", (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    if (ev.shiftKey && game.user.isGM && !run.local) game.modules.get(MODULE_ID)?.api?.vs?.stop?.().catch?.(() => {});
    finish(run, "skipped");
  });
  if (premount) {
    root.style.pointerEvents = "none";
    // hidden on the compositor until the start (an animation pinned to the page clock: no task needed to show it)
    try { const a = root.animate([{ opacity: 0 }, { opacity: 0 }], { duration: ahead, fill: "none" }); a.startTime = startPage - ahead; } catch { /* no WAAPI */ }
    // lead v16: drawn (at an opacity no pixel shows) for the lead's last rasterAheadMs, so its first paint and raster are done
    // before the start, not in the show's first frames; a second animation on the same clock, over the first
    const pre = rasterPlan(ahead, lookOf(show.kind)?.rasterAheadMs, leadV16On());
    if (pre) { try { const b = root.animate([{ opacity: PRERASTER_OPACITY }, { opacity: PRERASTER_OPACITY }], { duration: pre.ms, delay: pre.from, fill: "none" }); b.startTime = startPage - ahead; } catch { /* no WAAPI */ } }
    run.timers.push(setTimeout(() => { root.style.pointerEvents = ""; run.started = true; emit("start", show, tl.endMs); }, ahead));
  }
  document.body.append(root);
  run.root = root; run.mounted = true; run.started = !premount;
  pauseDepth(true);
  addEscape();
  stat(run, "mountLateMs", Math.round(Math.max(0, offsetMs)));
  if (premount) stat(run, "premountMs", Math.round(ahead));
  stat(run, "mountWall", Date.now());
  requestAnimationFrame(() => stat(run, "firstFrameWall", Date.now()));
  try {
    run.handle = look.mount({ root, kind: show.kind, payload: show.payload, timeline: tl, reduced, offsetMs, startPage, premount, picture: pictureNow,
      letters: L, isGM: game.user.isGM, edgeFade, t: (k, data) => (data ? game.i18n.format(`MTH.Show.${k}`, data) : game.i18n.localize(`MTH.Show.${k}`)) }) ?? null;
  } catch (e) { console.warn(`${MODULE_ID} | spectacle look`, e); return finish(run, "error"); }
  if (!premount) emit("start", show, tl.endMs - offsetMs);
  for (const b of beatsAhead(tl, offsetMs)) {
    run.timers.push(setTimeout(() => {
      if (b.name === "clash") {
        try { run.handle?.clash?.(); } catch (e) { console.warn(`${MODULE_ID} | spectacle clash`, e); }
        emit("clash", show, tl.endMs - tl.clashMs);
        playSound(show.kind);
      } else finish(run, "end");
    }, b.inMs));
  }
}

/** End a run here: look torn down, DOM gone, depth resumed, "end" hook. */
export function finish(run, reason = "end") {
  if (!run || !runs.has(run.show.id)) return;
  runs.delete(run.show.id);
  done.add(run.show.id);
  if (done.size > 200) done.delete(done.values().next().value);
  if (reason === "scene" && !run.local) rejoin.add(run.show.id); else rejoin.delete(run.show.id);
  if (rejoin.size > 50) rejoin.delete(rejoin.values().next().value);
  for (const t of run.timers) clearTimeout(t);
  try { run.handle?.destroy?.(); } catch (e) { console.warn(`${MODULE_ID} | spectacle destroy`, e); }
  try { lookOf(run.show.kind)?.release?.(run.show.id); } catch (e) { console.warn(`${MODULE_ID} | spectacle release`, e); }
  run.root?.remove();
  stat(run, "end", reason);
  stats.push(run.stat); if (stats.length > 50) stats.shift();
  pauseDepth(false);
  if (![...runs.values()].some((r) => r.mounted)) removeEscape();
  emit("end", run.show);
}

/** Skip here. mountedOnly (Escape, the skip key): only the show on screen, the one queued behind it still plays, the
 *  same as a click (review S9); a premounted run still invisible in its lead is not on screen yet and is left alone
 *  (bughunt r5); else everything that plays or waits (spectacles switched off, api.spectacle.skip). */
export function skipLocal({ mountedOnly = false } = {}) {
  let any = false;
  for (const run of [...runs.values()]) { if (mountedOnly && !run.started) continue; finish(run, "skipped"); any = true; }
  return any;
}
/** A technical break starting: what plays or waits here ends, as a show arriving during a break is not played at all
 *  (schedule). A GM's local preview stays. */
export function onSettingChange(setting) {
  if (setting?.key !== `${BREAK}.active` || !breakActive()) return;
  for (const run of [...runs.values()]) if (!run.local) finish(run, "break");
}
/** A show is mounted here (also a premount still invisible in its lead: busy for warm-ups). */
export const showing = () => [...runs.values()].some((r) => r.mounted);
/** A show is visible here (past its start): what Escape and the skip key act on (bughunt r5). */
export const onScreen = () => [...runs.values()].some((r) => r.started);

/** ms until the end of what this seat plays or waits to play (0 = nothing). */
export function busyMs() {
  let ms = 0;
  for (const r of runs.values()) ms = Math.max(ms, r.endPage - performance.now());
  return Math.max(0, Math.round(ms));
}

function onKey(ev) {
  if (ev.key !== "Escape" || !onScreen()) return;       // an invisible premount does not swallow Escape (bughunt r5)
  const t = ev.target;
  if (t instanceof HTMLElement && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
  ev.preventDefault(); ev.stopImmediatePropagation();
  skipLocal({ mountedOnly: true });
}
let escOn = false;
const addEscape = () => { if (!escOn) { window.addEventListener("keydown", onKey, true); escOn = true; } };
const removeEscape = () => { if (escOn) { window.removeEventListener("keydown", onKey, true); escOn = false; } };

function playSound(kind) {
  if (kind === "logo") return;                             // the logo intro plays its own soundtrack (logo-intro.mjs)
  const src = get(kind === "vs" ? "vsSound" : "introSound", "");
  if (!src) return;
  try {
    // wave 2 T4: AudioHelper.play uses the "interface" channel, whose gain IS the interface volume already; core plays its
    // own interface sounds at volume 1 there (passing the volume again squared it). Muted: skip the load (optimisation).
    if (!(uiVolume(game.settings.get("core", "globalInterfaceVolume")) > 0)) return;
    foundry.audio.AudioHelper.play({ src, volume: 1, channel: "interface", autoplay: true, loop: false }, false);
  } catch (e) { console.warn(`${MODULE_ID} | spectacle sound`, e); }
}

/* ---------------- the shared setting ---------------- */
/** onChange of the world setting, ready, scene change: start, join or stop what the setting says. */
export function syncFromSetting() {
  const show = readShow();
  if (!show.kind) return;
  // "skip for everyone": the write names every show it stops, also an earlier one still on screen (review S3)
  for (const id of show.stopped) {
    const r = runs.get(id);
    if (r && !r.local) finish(r, "stopped");
    else if (!r) { done.add(id); rejoin.delete(id); }
  }
  const run = runs.get(show.id);
  if (run) {
    if (show.stop) finish(run, "stopped");
    return;
  }
  // a new show replaces a waiting one that never started and is not in its queue (the writer queues every live show);
  // a skip write replaces nothing: it keeps the queue (review S4)
  if (!show.skip) {
    const queued = new Set(show.queue.map((e) => e.id));
    // also a waiting VS of the same combat whatever its time: two pages of the writer user may both write it (bughunt r3)
    const twin = (r) => show.kind === "vs" && r.show.kind === "vs" && !!show.combatId && r.show.combatId === show.combatId;
    for (const r of [...runs.values()]) if (!r.mounted && !r.local && r.show.id !== show.id && !queued.has(r.show.id) && (r.show.at >= show.at || twin(r))) finish(r, "replaced");
  }
  if (show.stop) { done.add(show.id); return; }
  schedule(show);
}

/** Scene changed (or the same scene redrawn: canvasReady fires for both) on this seat: a show that is no longer ours
 *  ends; a live one that is ours now joins, but only when this seat dropped it for being elsewhere. A show the seat
 *  skipped or finished stays done (review S8). */
export function onSceneChange() {
  for (const r of [...runs.values()]) if (!r.local && !showIsMine(r.show, here())) finish(r, "scene");
  const show = readShow();
  if (show.kind && isLive(show, tableNow()) && showIsMine(show, here()) && rejoin.has(show.id)) { rejoin.delete(show.id); done.delete(show.id); schedule(show); }
}

/** A private preview: the same show only on this screen, nothing written. */
export function playLocal(show) {
  const s = normalizeShow(show);
  if (!s.kind) return null;
  return schedule(s, { local: true });
}

export const spectacleStats = () => stats.slice();
export const currentRuns = () => [...runs.values()].map((r) => ({ id: r.show.id, kind: r.show.kind, mounted: r.mounted, local: r.local, combatId: r.show.combatId, untilMs: Math.round(r.endPage - performance.now()) }));
