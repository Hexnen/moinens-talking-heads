// GPU WARM-UP (v9 perf, dev/intro-perf-v9.md).
// Chrome draws the page through Skia Graphite on Dawn. Every new kind of draw (a "pipeline": the pass, the geometry step,
// the paint, the blend) is compiled the first time it is drawn, and that frame waits for it: 11-27 ms per pipeline on
// D3D11 (v9 traces: CommandBuffer::addRenderPass blocked in SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass). A fresh
// profile (and a browser update or a new GPU driver, which drop the disk cache) has none of the intro's pipelines yet, so
// the first intro stuttered 2-4 times (18-30 ms frames at 165 Hz) while a browser restart on a used profile played clean.
// Nothing cheaper draws the same pipelines: a group opacity (v7's 0-opacity premount, tried at 0.004 and 0.03 in v9) puts
// the intro in an offscreen pass of another format, and an element under an opaque layer is culled, never drawn.
// The cure: right after the world loads, the four variants REHEARSE (synthetic character, real looks, real LETR words and
// impact frames), drawn for real in the page's own pass, UNDER THE BOARD (the board canvas is opaque), with the board
// turned by a hair (0.01 deg, and 1.0005 bigger so its edges still reach past the window's) for those seconds: the
// compositor takes only axis-aligned opaque layers for occluders, so what lies under the turned board is drawn (and its
// pipelines compiled) though nobody can see it. The board stays live (pan, tokens, animations). The variants start
// staggered so their impact frames keep LETR's flash budget (2 flash drawings per rolling second: a quieted frame would
// not draw its pipelines). Chrome keeps compiled pipelines on disk, so this runs once per browser version and GPU
// (localStorage mth.gpuWarm; "off" disables it).
import { normalizeTimeline } from "./timeline.mjs";
import { lookOf, letters, showing, busyMs, seatMode } from "./player.mjs";
import { edgeFade, reducedMotion } from "../constants.mjs";
import { sleep } from "../util.mjs";
import { drawnSoon } from "./anime-hit.mjs";

export const WARM_KEY = "mth.gpuWarm";
export const WARM_VERSION = 6;                      // 6: + the hand-drawn hit and its wave (anime-hit.mjs); 5: + the press variant's draws (plates, the graded sheet); v12: + the super variant's draws (planes, light canvases); v11: + the collage variant's draws; v10: the smear gradient, the cast shadow, the sheen clip, the shared impact; bump when the looks gain new kinds of draws: every seat rehearses again
export const WARM_VARIANTS = Object.freeze(["cut-in", "drop", "smash", "page", "collage", "super", "press"]);
export const WARM_MS = 2500;                        // each rehearsal's length (the shortest intro: the same draws, sooner)
export const CLASH_GAP = 1100;                      // ms between two rehearsals' blows (LETR's flash window is 1000 ms)

/* ---------------- pure ---------------- */
/** The signature a warm-up holds for: the look version, the browser's full version, the GPU (null parts are fine). */
export const warmSignature = ({ version = WARM_VERSION, browser = "", gpu = "" } = {}) => `v${version}|${String(browser)}|${String(gpu)}`;
/** Whether this seat should rehearse: not when switched off, already done for this signature, a still or no-show seat. */
export function needsWarm(stored, signature, { mode = "full", reduced = false } = {}) {
  if (stored === "off" || mode !== "full" || reduced) return false;
  return stored !== signature;
}
/** Start offsets (ms) for rehearsals whose blows fall at clashes[i] ms of each: in order, each blow at least `gap` after
 *  the one before (the first starts at 0). */
export function staggerStarts(clashes, gap = CLASH_GAP) {
  const starts = [];
  let last = -Infinity;
  for (const c of clashes) {
    const s = Math.max(0, last + gap - c);
    starts.push(s);
    last = s + c;
  }
  return starts;
}
/** The synthetic character's payload for a variant (the picture urls are served by the rehearsal's own picture()). */
export const warmPayload = (variant) => ({ name: "Warm Up", title: "The Rehearsal", quote: "Nobody sees this one", img: "mth-warm:img", pose: "mth-warm:pose",
  color: "", color2: "", variant });

/* ---------------- the page ---------------- */
const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
function readStored() { try { return globalThis.localStorage?.getItem(WARM_KEY) ?? null; } catch { return null; } }
function writeStored(v) { try { globalThis.localStorage?.setItem(WARM_KEY, v); } catch { /* no storage: rehearse again next load */ } }

async function signatureNow() {
  let browser = navigator.userAgent;
  try {
    const hi = await navigator.userAgentData?.getHighEntropyValues?.(["fullVersionList"]);
    const list = hi?.fullVersionList?.map((b) => `${b.brand}/${b.version}`).join(",");
    if (list) browser = list;
  } catch { /* the plain user agent */ }
  let gpu = "";
  try {
    const gl = canvas?.app?.renderer?.gl, ext = gl?.getExtension("WEBGL_debug_renderer_info");
    gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : (gl?.getParameter(gl.RENDERER) ?? "");
  } catch { gpu = ""; }
  return warmSignature({ browser, gpu });
}

/** A figure with a see-through background (a pose) and an opaque portrait, drawn here: no file to fetch. */
async function warmPictures() {
  const fig = new OffscreenCanvas(480, 900), x = fig.getContext("2d");
  x.fillStyle = "#3a3f5c";
  x.beginPath(); x.ellipse(240, 150, 80, 100, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#c98f6b"; x.beginPath(); x.ellipse(240, 160, 55, 70, 0, 0, Math.PI * 2); x.fill();
  x.fillStyle = "#2b6cb0"; x.beginPath(); x.moveTo(110, 300); x.lineTo(370, 300); x.lineTo(430, 880); x.lineTo(50, 880); x.closePath(); x.fill();
  x.fillStyle = "#f2c94c"; x.fillRect(170, 420, 140, 60);
  const por = new OffscreenCanvas(600, 600), y = por.getContext("2d");
  y.fillStyle = "#6b4f3a"; y.fillRect(0, 0, 600, 600);
  y.drawImage(fig, 60, 0, 480, 900);
  const pic = async (c) => { const bitmap = await createImageBitmap(c); return { bitmap, w: bitmap.width, h: bitmap.height }; };
  return { "mth-warm:pose": await pic(fig), "mth-warm:img": await pic(por) };
}

let running = null;
/** Rehearse the intro variants once under the board; resolves true when every rehearsal ran to its end. */
export async function rehearse({ variants = WARM_VARIANTS, tableMs = WARM_MS, abort = () => false } = {}) {
  const look = lookOf("intro"), L = letters(), board = document.getElementById("board");
  const rect = board?.getBoundingClientRect?.();
  if (!look || running || !rect || rect.width < 32 || rect.height < 32) return false;
  running = true;
  let pics = null, closed = false, resized = false;
  const roots = [], handles = [], timers = [], had = board.style.transform;
  const onResize = () => { resized = true; };                      // the hidden roots hold the board's old size: stop
  const stopped = () => closed || resized || abort();
  addEventListener("resize", onResize);
  try {
    pics = await warmPictures();
    const runs = variants.map((v) => {
      const payload = warmPayload(v);
      const root = document.createElement("div");
      root.className = "mth-spectacle mth-spectacle-intro mth-gpu-warm";
      root.dataset.show = `warm-${v}-${Math.random().toString(36).slice(2, 8)}`;
      root.setAttribute("aria-hidden", "true");
      // the board's own place and stacking level, before it in the page: under it
      Object.assign(root.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, right: "auto", bottom: "auto",
        zIndex: getComputedStyle(board).zIndex === "auto" ? "0" : getComputedStyle(board).zIndex, pointerEvents: "none" });
      roots.push(root);
      return { v, payload, root, tl: normalizeTimeline(look.timeline(payload, { tableMs, reduced: false }), tableMs, false) };
    });
    board.style.transform = "rotate(0.01deg) scale(1.0005)";
    board.before(...roots);
    await frame(); await frame();
    const starts = staggerStarts(runs.map((r) => r.tl.clashMs));
    const t0 = performance.now() + 30;
    const later = (fn, ms) => timers.push(setTimeout(fn, Math.max(0, ms)));
    const done = runs.map((r, i) => new Promise((res) => {
      const startPage = t0 + starts[i];
      later(() => {
        if (stopped()) return res(false);
        let h = null;
        try {
          h = look.mount({ root: r.root, kind: "intro", payload: r.payload, timeline: r.tl, reduced: false, offsetMs: 0, startPage, premount: false,
            picture: (u) => pics[u] ?? null, letters: L, isGM: false, edgeFade, t: (k) => k });
        } catch (e) { console.warn("moinens-talking-heads | gpu warm-up mount", e); return res(false); }
        handles.push({ h, id: r.root.dataset.show });
        later(() => { try { h?.clash?.(); } catch { /* gone */ } }, startPage + r.tl.clashMs - performance.now());
        later(() => res(!stopped()), startPage + r.tl.endMs + 60 - performance.now());
      }, startPage - 20 - performance.now());
    }));
    let stop = false;
    const watch = (async () => { while (!stop) { if (stopped()) return; await sleep(50); } })();
    const ok = await Promise.race([Promise.all(done).then((a) => a.every(Boolean)), watch.then(() => false)]);
    stop = true;
    return ok && !stopped();
  } finally {
    closed = true;
    for (const t of timers) clearTimeout(t);
    removeEventListener("resize", onResize);
    for (const { h, id } of handles) { try { h?.destroy?.(); } catch { /* gone */ } try { look.release?.(id); } catch { /* gone */ } }
    for (const r of roots) r.remove();
    await frame();
    board.style.transform = had;
    for (const p of Object.values(pics ?? {})) try { p.bitmap.close?.(); } catch { /* gone */ }
    running = false;
  }
}

/** After the world loads: rehearse once per browser version and GPU, unless this seat plays no animated intro. A show that
 *  starts meanwhile wins (the rehearsal stops; the next load tries again). */
export async function warmAfterLoad({ delay = 1500 } = {}) {
  try {
    if (readStored() === "off" || seatMode() !== "full" || reducedMotion()) return "skip";
    const sig = await signatureNow();
    if (!needsWarm(readStored(), sig, { mode: seatMode(), reduced: reducedMotion() })) return "done before";
    await sleep(delay);
    try { await document.fonts?.ready; } catch { /* */ }
    for (let i = 0; i < 40 && (busyMs() > 0 || showing() || !canvas?.ready); i++) await sleep(500);
    for (let i = 0; i < 40 && drawnSoon(letters()?.impact); i++) await sleep(500);   // LETR's shaders: the rehearsal draws the hit the shows will
    if (busyMs() > 0 || showing()) return "busy";
    const ok = await rehearse({ abort: () => showing() || busyMs() > 0 });
    if (ok) writeStored(sig);
    return ok ? "warmed" : "stopped";
  } catch (e) { console.warn("moinens-talking-heads | gpu warm-up", e); return "error"; }
}
