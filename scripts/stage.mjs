// Phase 1: the stage on screen. Plain DOM + CSS + WAAPI inside #interface; depth parallax (depth-view.mjs) draws on
// one WebGL canvas over the same boxes when an entry has a depth map.
// - <section id="mth-stage"> positioned absolutely inside #interface (a flex container): from the scene controls
//   (left) to the sidebar (right), down to the very bottom of the screen (user, 2026-11-24). pointer-events: none.
// - Row layout in JS (layout()): every portrait gets its natural width at the row height; spacing is a small gap when
//   there is room, an overlap when there is not (up to 38% of the average width), and only then the whole row is
//   scaled down. So 2 portraits breathe, 8 overlap like a group shot, 14 shrink.
// - Elements are reused by entry id. One bust is a stack of wrappers, each owning ONE kind of motion so they never
//   fight over a property:
//     .mth-head   layout box (width/height/margin/order from layout()), focus scale + dim (CSS)
//     .mth-move   FLIP (every re-layout: add, remove, reorder, resize) and the GM drag
//     .mth-rise   entrance (rise from fully below the screen's bottom edge, small settle) / exit (sink until fully
//                 below it): never a fade in mid-air, also for the lifted combat thumbnails (user 2026-11-24)
//     .mth-speak  "this one is talking": a syllable-like rhythm of tiny nods while a line is being said
//     .mth-breath breathing: three breaths of different depth and length per cycle, per-character tempo
//   The depth canvas reads the <img> rect (so it follows every transform) and the head's opacity.
// - Focus (pin > voice > chat, module.mjs): the speaker steps forward and comes to the front, the others dim.
// - GM: hover bar over the opaque pixels; click = pin; press + move = drag to reorder (Escape cancels).
// - Combat: thumbnails ("thumbs"), "full" or "hidden" (stage.combatView).
// - Expressions (phase 1a): a new img / depth on a bust that stands = an expression swap. The old picture stays until
//   the new one is decoded (and on the GPU for depth), then both crossfade in the same box (scripts/expr/swap.mjs):
//   in WebGL when both have depth (the <img> is hidden there and swapped silently), as two <img> layers when neither
//   has, and mixed (phase 1b: the GL canvas draws the side with depth, an <img> the flat side) when only one has.
//   A page that is not painted (background tab) finishes a fade at once: its timeline stops (onVisibility, watchXf).
// - Preloading (phase 1b, expr/preload.mjs): the bytes of every expression of the busts on stage are fetched in the
//   background on every client; every loader of a look reads them through urlFor (Foundry sends no-store).
// - reduced motion (prefers-reduced-motion or the client setting): cuts only (no FLIP, rise, breath, speech; the drag still follows the pointer).
import { MODULE_ID, edgeFade, reducedMotion } from "./constants.mjs";
import { XF_MS, xfWeights, xfMode, xfHold, lookOf, sameLook, planSwap, looksInUse } from "./expr/swap.mjs";
import { urlFor, preload, setInUse, fetchInto } from "./expr/preload.mjs";
import { canChangeExpression } from "./expr/expressions.mjs";
import { DepthView } from "./depth-view.mjs";
import { AigenDepthView } from "./depth-aigen.mjs";
import { syncControls } from "./controls.mjs";
import { classifyMessage, matchEntry } from "./speaker.mjs";
import { activateSpeaker, releaseSpeaker, chatSpeakingAs, canSpeakAs, SETTING as CHAT_SPEAK } from "./chat-speak.mjs";

const HOOK = "moinensTalkingHeads";
const reduced = reducedMotion;
const headTop = new Map(); // img src -> fraction of the image height where the first opaque row is (name tag placement)
const aspect = new Map();  // img src -> natural width / height
const alphaMap = new Map(); // img src -> {w, h, a: Uint8Array} small alpha copy (GM hover hit test)
const fullFrames = new Set(); // img srcs that are full-frame pictures (no real transparency): soft edges all round

// motion tokens
const EASE_OUT = "cubic-bezier(0.16, 1, 0.3, 1)";   // confident arrival (expo out): settles, short distances
const EASE_GLIDE = "cubic-bezier(0.3, 0.9, 0.3, 1)"; // row re-layout: starts softer than expo (no first-frame jump)
const EASE_IN = "cubic-bezier(0.55, 0, 0.8, 0.2)";  // leaving: accelerate away
const FLIP_MS = 560, ENTER_MS = 820, EXIT_MS = 480, STAGGER_MS = 70;
const DRAG_PX = 6;                                  // press + this much movement = drag; less = click (pin)
const SPEECH_MS_PER_CHAR = 60, SPEECH_MIN_MS = 900, SPEECH_MAX_MS = 9000;

let menu = null; // GM right-click bar on a bust: {id, x, y} (viewport px of the click) or null
let root = null, row = null, observer = null, measureQueued = false, depth = null, hud = null, hover = null;
const nodes = new Map(); // entry id -> node (see build)
let drag = null;          // GM drag in progress (see beginDrag)
let pendingOrder = null;  // {order, until}: the GM's dropped order until the state write comes back
let lastLine = null;      // {id, until}: the last spoken chat line (a focus switch after the dwell still animates it)
let voiceIds = new Set();

/* ---------------- small helpers ---------------- */
function hashSeed(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function rng(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const live = (n) => !n.exiting && !n.waiting;

function rectOf(sel) {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width && r.height ? r : null;
}

/** Stage box in viewport px: between the left controls and the sidebar, down to the bottom edge of the screen. */
function measure() {
  measureQueued = false;
  if (!root) return;
  const first = snapshot();
  const W = window.innerWidth, H = window.innerHeight, m = 8;
  // #ui-left is a wide column container (half the screen in v14): measure its narrow children instead
  const left = Math.max(rectOf("#scene-controls")?.right ?? 0, rectOf("#players")?.right ?? 0) + m;
  const sb = rectOf("#sidebar"); const right = (sb ? sb.left : W) - m;
  Object.assign(root.style, { left: `${left}px`, top: `${m}px`, width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, H - m)}px` });
  // thumbnails stand above the bottom UI (macro bar, plus-ultra tactics dock); full size covers it (macro bar hidden)
  let lift = 0;
  if (root.classList.contains("is-thumbs")) {
    for (const el of document.querySelectorAll("#ui-bottom > *, #invincible-tactics-dock, #mm-dir-bar")) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && getComputedStyle(el).visibility !== "hidden" && r.top > H * 0.5) lift = Math.max(lift, H - r.top + 6);
    }
  }
  row.style.paddingBottom = `${lift}px`;
  for (const n of nodes.values()) if (n.exiting) n.el.style.bottom = `${lift}px`;
  layout({ first });
  syncChrome();
}
const queueMeasure = () => { if (!measureQueued) { measureQueued = true; requestAnimationFrame(measure); } };

/**
 * Pure row fit: natural widths `ws` (px at height h), available width `avail`. Returns {h, spacing}: spacing > 0 is a
 * gap, < 0 an overlap. Gap 4% of h; overlap at most 38% of the average width; beyond that the height shrinks.
 */
export function fitRow(ws, h, avail, { gapFrac = 0.04, maxOverlap = 0.38 } = {}) {
  const n = ws.length;
  if (!n) return { h, spacing: 0 };
  const sum = ws.reduce((a, b) => a + b, 0);
  if (n === 1) return { h: sum > avail ? h * avail / sum : h, spacing: 0 };
  const gap = gapFrac * h;
  let spacing = Math.min(gap, (avail - sum) / (n - 1));
  const minSpacing = -maxOverlap * (sum / n);
  if (spacing >= minSpacing) return { h, spacing };
  const k = avail / (sum + minSpacing * (n - 1));
  return { h: h * k, spacing: minSpacing * k };
}

/* ---------------- FLIP: every re-layout glides instead of jumping ---------------- */
/** Visual rect of every bust's move layer (includes a FLIP still running, so an interrupted glide continues). */
function snapshot() {
  const m = new Map();
  if (!root || reduced()) return m;
  for (const [id, n] of nodes) if (!n.waiting && n.el.isConnected) m.set(id, n.move.getBoundingClientRect());
  return m;
}

/** After the new layout is written: play each bust from where it was (`first`) to where it is now. */
const slotKey = (n) => `${root.style.left}|${root.style.top}|${root.style.width}|${n.el.offsetLeft}|${n.el.offsetTop}|${n.el.offsetWidth}|${n.el.offsetHeight}`;
function playFlip(first) {
  if (!first?.size) return;
  const moving = [];
  for (const [id, n] of nodes) { // read every slot first (one layout), then touch animations
    if (!first.has(id) || n.waiting || n.exiting || n === drag?.n) continue;
    const key = slotKey(n);
    if (n.flip && n.flipKey === key) continue; // already gliding to this very slot: keep its momentum
    n.flipKey = key;
    moving.push([n, first.get(id)]);
  }
  for (const [n] of moving) { n.flip?.cancel(); n.flip = null; }
  for (const [n, a] of moving) {
    const b = n.move.getBoundingClientRect();
    const k = n.move.offsetHeight ? b.height / n.move.offsetHeight : 1; // scale of the ancestors (focus step)
    if (!b.height || !k) continue;
    const dx = ((a.left + a.width / 2) - (b.left + b.width / 2)) / k;
    const dy = (a.bottom - b.bottom) / k;
    const s = a.height / b.height;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(s - 1) < 0.002) continue;
    n.flip = n.move.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${s})` }, { transform: "none" }],
      { duration: FLIP_MS, easing: EASE_GLIDE });
    n.flip.onfinish = () => { n.flip = null; };
  }
  depth?.wake();
}

function layout({ first = null } = {}) {
  if (!root || !row) return;
  const ids = [...nodes.keys()].filter((id) => live(nodes.get(id))).sort((a, b) => nodes.get(a).order - nodes.get(b).order);
  const stageW = root.clientWidth, stageH = root.clientHeight - (parseFloat(row.style.paddingBottom) || 0);
  const thumbs = root.classList.contains("is-thumbs");
  const pct = thumbs ? 16 : game.settings.get(MODULE_ID, "height");
  const h0 = stageH * pct / 100;
  const ws = ids.map((id) => { const n = nodes.get(id); return h0 * (n.entry.scale ?? 1) * (aspect.get(n.look?.img ?? n.entry.img) ?? 0.56); });
  const { h, spacing } = fitRow(ws, h0, stageW * (thumbs ? 0.6 : 0.98));
  const k = h / h0;
  ids.forEach((id, i) => {
    const n = nodes.get(id);
    n.el.style.height = `${h0 * k * (n.entry.scale ?? 1)}px`;
    n.el.style.width = `${ws[i] * k}px`;
    n.el.style.marginLeft = i ? `${spacing}px` : "0";
  });
  if (first) playFlip(first);
  depth?.wake();
  if (menu) kickHud(); // the bust under an open bar may glide now
}

function mount() {
  if (root?.isConnected) return;
  const host = document.getElementById("interface") ?? document.body;
  root = document.createElement("section");
  root.id = "mth-stage";
  root.setAttribute("aria-label", game.i18n.localize("MTH.Stage.Label"));
  row = document.createElement("div");
  row.className = "mth-row";
  root.append(row);
  host.append(root);
  // depth: moinens-ai-gen's shared parallax (light, rim, dust, springs) when it is active, else our own prototype
  if (game.settings.get(MODULE_ID, "depth")) {
    AigenDepthView.create(root, () => nodes).then((v) => { depth = v ?? DepthView.create(root, () => nodes); render(); });
  }
  mountHud(); // GM: the full bar; a player: only the expression strip, on their own busts, when the GM allows it
  observer?.disconnect();
  observer = new ResizeObserver(queueMeasure);
  for (const sel of ["#scene-controls", "#players", "#sidebar", "#interface"]) {
    const el = document.querySelector(sel);
    if (el) observer.observe(el);
  }
  window.addEventListener("resize", queueMeasure);
  for (const h of ["collapseSidebar", "renderSceneControls"]) Hooks.on(h, () => setTimeout(queueMeasure, 350));
  measure();
}

/**
 * Pixel size of a PNG / WebP / GIF from its first bytes (no decode), or null (JPEG, AVIF, unknown, or a file whose EXIF
 * orientation may turn it: those are measured by a full decode instead, which applies the orientation like the <img>).
 * @param {Uint8Array} b
 */
export function imageSize(b) {
  if (!b || b.length < 30) return null;
  const u32be = (i) => ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
  const u16le = (i) => b[i] | (b[i + 1] << 8), u24le = (i) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const str = (i, n) => String.fromCharCode(...b.subarray(i, i + n));
  const ok = (w, h) => (w > 0 && h > 0 ? { w, h } : null);
  if (b[0] === 0x89 && str(1, 3) === "PNG") {
    if (str(12, 4) !== "IHDR") return null;
    // an eXIf chunk before the pixels: the browser may rotate the picture
    for (let i = 8; i + 8 <= b.length;) { const len = u32be(i), type = str(i + 4, 4); if (type === "eXIf") return null; if (type === "IDAT") break; i += 12 + len; }
    return ok(u32be(16), u32be(20));
  }
  if (str(0, 4) === "RIFF" && str(8, 4) === "WEBP") {
    const kind = str(12, 4);
    if (kind === "VP8X") return b[20] & 0x08 ? null : ok(u24le(24) + 1, u24le(27) + 1); // 0x08: has EXIF
    if (kind === "VP8L") { if (b[20] !== 0x2f) return null; const v = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0; return ok((v & 0x3fff) + 1, ((v >>> 14) & 0x3fff) + 1); }
    if (kind === "VP8 ") { if (b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) return null; return ok(u16le(26) & 0x3fff, u16le(28) & 0x3fff); }
    return null;
  }
  if (str(0, 4) === "GIF8") return ok(u16le(6), u16le(8));
  return null;
}

/** What one probe learns from a 128 px high alpha copy `a` (w x h): first opaque row, cutout or full frame. Pure. */
export function alphaFacts(a, w, h) {
  let clear = 0;
  for (let i = 0; i < w * h; i++) if (a[i] < 10) clear++;
  let y = 0;
  outer: for (; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > 32) break outer;
  // already a cutout = more than 5% (nearly) transparent pixels (proposal §7.3); otherwise a full-frame picture
  return { headTop: y / h, frame: clear <= 0.05 * w * h };
}

/**
 * The 128 px alpha copy of a picture, decoded OFF the main thread (wave-1 perf P1: the old Image + drawImage path
 * decoded the full picture synchronously inside the 2D canvas, 13-21 ms per depth picture, at every show and cold swap).
 * Bytes come through the preloader (one fetch, shared with every other loader); the size is read from the header
 * where possible, else from a full off-thread decode; createImageBitmap(blob) decodes on a worker thread.
 */
const routeOf = (p) => (/^(https?:|blob:)/i.test(p) ? p : foundry.utils.getRoute(String(p).replace(/^\/+/, "")));
async function decodeAlpha(src) {
  await fetchInto(src); // (a failed preload stays failed in its cache: then fetch it here directly)
  const u = urlFor(src);
  const res = await fetch(u.startsWith("blob:") ? u : routeOf(src));
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return alphaCopy(await res.blob(), src);
}

/** An SVG picture (MIME type, file name, or markup in the first bytes). */
export function isSvg(blob, src, head) {
  if (/svg/i.test(blob?.type ?? "") || /\.svgz?(?:[?#]|$)/i.test(String(src ?? ""))) return true;
  const t = new TextDecoder().decode((head ?? new Uint8Array(0)).subarray(0, 256));
  return /^\uFEFF?\s*<(?:\?xml|svg|!--|!DOCTYPE svg)/i.test(t);
}

/**
 * The 128 px alpha copy of a picture blob: {aspect, w, h, a}. Raster pictures are decoded off the main thread
 * (createImageBitmap). SVG cannot be (Chromium's createImageBitmap rejects SVG blobs: wave-2 M3, Foundry's default
 * icons/svg/mystery-man.svg), and neither can anything createImageBitmap fails on: those go through an <img> decode
 * (img.decode() is asynchronous; rasterising an SVG at 128 px is cheap) and a small drawImage.
 */
export async function alphaCopy(blob, src) {
  const head = new Uint8Array(await blob.slice(0, 4096).arrayBuffer());
  const svg = isSvg(blob, src, head);
  if (!svg) {
    try { return await alphaOffThread(blob, imageSize(head)); }
    catch (err) { console.debug(`${MODULE_ID} | probe: off-thread decode failed, <img> decode instead`, src, err); }
  }
  // an SVG served without its MIME type would not load as an image from a blob URL
  return alphaViaImage(svg && !/svg/i.test(blob.type ?? "") ? new Blob([blob], { type: "image/svg+xml" }) : blob);
}

/** Alpha channel of a 2D context's w x h pixels. */
function alphaOf(g, w, h) {
  const d = g.getImageData(0, 0, w, h).data;
  const a = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3];
  return a;
}

async function alphaOffThread(blob, size) {
  let full = null;
  try {
    if (!size) { full = await createImageBitmap(blob); size = { w: full.width, h: full.height }; }
    const h = 128, w = Math.max(1, Math.round(128 * size.w / size.h));
    const bm = await createImageBitmap(full ?? blob, { resizeWidth: w, resizeHeight: h, resizeQuality: "low" });
    const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    g.drawImage(bm, 0, 0); bm.close();
    return { aspect: size.w / size.h, w, h, a: alphaOf(g, w, h) };
  } finally { full?.close(); }
}

async function alphaViaImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    const im = new Image();
    im.src = url;
    await im.decode();
    const W = im.naturalWidth, H = im.naturalHeight;
    if (!(W > 0 && H > 0)) throw new Error("no intrinsic size");
    const h = 128, w = Math.max(1, Math.round(128 * W / H));
    const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    g.drawImage(im, 0, 0, w, h);
    return { aspect: W / H, w, h, a: alphaOf(g, w, h) };
  } finally { URL.revokeObjectURL(url); }
}

/** First row with alpha > 32 (fraction of the height) and the aspect of an image. Cached per src; a failed probe is
 *  forgotten, so the next apply / swap of that picture tries again (review L2). */
const probing = new Map();
function probe(src) {
  if (!probing.has(src)) probing.set(src, (async () => {
    headTop.set(src, 0);
    try {
      const r = await decodeAlpha(src);
      aspect.set(src, r.aspect);
      alphaMap.set(src, { w: r.w, h: r.h, a: r.a });
      const f = alphaFacts(r.a, r.w, r.h);
      if (f.frame) fullFrames.add(src); else fullFrames.delete(src);
      headTop.set(src, f.headTop);
    } catch (err) {
      probing.delete(src); // keep headTop 0 / the default aspect for now; retried on the next apply or swap
      console.debug(`${MODULE_ID} | probe`, src, err);
    }
  })());
  return probing.get(src);
}

/** Keys of a per-path cache to drop: when it holds more than `max`, every key not in use (pure; review L7). */
export function prunable(keys, inUse, max) {
  const all = [...keys];
  if (all.length <= max) return [];
  const keep = new Set(inUse);
  return all.filter((k) => !keep.has(k));
}

/** The per-picture caches grow with every new picture (the workshop writes a new path per generation): beyond
 *  PATH_CACHE_MAX pictures, forget the ones no bust shows, fades to or loads (a later swap probes them again). */
const PATH_CACHE_MAX = 64;
function prunePathCaches() {
  const drop = prunable(new Set([...probing.keys(), ...aspect.keys(), ...alphaMap.keys()]), pathsInUse(), PATH_CACHE_MAX);
  for (const p of drop) { probing.delete(p); aspect.delete(p); alphaMap.delete(p); headTop.delete(p); fullFrames.delete(p); opaqueBoxes.delete(p); }
}

/* ---------------- one bust ---------------- */
function build(entry) {
  const mk = (cls, tag = "div") => { const e = document.createElement(tag); e.className = cls; return e; };
  const el = mk("mth-head"), move = mk("mth-move"), rise = mk("mth-rise"), speak = mk("mth-speak"), breath = mk("mth-breath");
  el.dataset.entry = entry.id;
  const img = mk("mth-img", "img"); img.alt = ""; img.draggable = false;
  const name = mk("mth-name");
  breath.append(img); speak.append(breath); rise.append(speak, name); move.append(rise); el.append(move);
  const seed = hashSeed(entry.id);
  const n = { el, move, rise, speak, breath, img, name, exiting: null, waiting: false, entry, order: 0,
    phase: (seed % 10000) / 10, seed, flip: null, enterAnims: null, talk: null, talkUntil: 0 };
  if (!reduced()) startBreath(n);
  return n;
}

/**
 * Breathing: one iteration = three breaths of different depth and length (seeded per character, so the tempo is
 * the character's own and the same on every client). Inhale ~40% of a breath, exhale ~45%, a short rest. Chest-led:
 * the bust grows from its bottom edge (scale origin 50% 100%), mostly upward, a hair wider; at most ~0.8% of the height.
 */
function startBreath(n) {
  const r = rng(n.seed ^ 0x9e3779b9);
  const tempo = 0.85 + r() * 0.35; // calm .. slightly quick
  const breaths = [0, 1, 2].map(() => ({ len: (3600 + r() * 1400) * tempo, amp: 0.55 + r() * 0.45 }));
  const total = breaths.reduce((a, b) => a + b.len, 0);
  const frames = []; let t = 0;
  for (const b of breaths) {
    const inhale = 0.36 + r() * 0.08, exhale = 0.82 + r() * 0.08;
    frames.push({ offset: t / total, scale: "1 1", easing: "cubic-bezier(0.45, 0, 0.55, 1)" });
    frames.push({ offset: (t + b.len * inhale) / total, scale: `${1 + 0.003 * b.amp} ${1 + 0.008 * b.amp}`, easing: "cubic-bezier(0.35, 0, 0.6, 1)" });
    frames.push({ offset: (t + b.len * exhale) / total, scale: "1 1" });
    t += b.len;
  }
  frames.push({ offset: 1, scale: "1 1" });
  n.breathAnim = n.breath.animate(frames, { duration: total, iterations: Infinity, delay: -r() * total });
}

/**
 * How far (px, in the rise layer's own units) the bust must sink so that all of it, shadow included, is below the
 * bottom edge of the screen, measured from its slot (the lifted combat thumbnails too).
 */
function belowEdge(n) {
  const r = n.el.getBoundingClientRect();
  const k = n.el.offsetHeight ? r.height / n.el.offsetHeight : 1; // focus / FLIP scale of the ancestors
  const H = n.el.offsetHeight || 300;
  return Math.ceil((window.innerHeight - r.top) / (k || 1) + H * 0.04 + 48); // + shadow and a name tag above the head
}

/** Entrance: rise from fully below the bottom edge of the screen with a small settle (no fade: it comes in from below). */
function enter(n, delay = 0) {
  if (reduced()) return;
  const H = n.el.offsetHeight || 300;
  const from = belowEdge(n);
  n.enterAnims = [
    n.rise.animate([
      { translate: `0 ${from}px`, easing: "cubic-bezier(0.25, 0.75, 0.35, 1)" },
      { translate: `0 ${-Math.round(H * 0.012)}px`, offset: 0.72, easing: "cubic-bezier(0.45, 0, 0.55, 1)" },
      { translate: "0 0" }
    ], { duration: ENTER_MS, delay, fill: "backwards" })
  ];
  depth?.wake();
}

/**
 * Exit: every leaving bust steps out of the row at once, pinned where it stands (neighbours close the gap via FLIP),
 * and sinks back below the edge. Done as a batch: all positions are read BEFORE any is pinned, otherwise a clear()
 * would pin each next bust at the slot the previous exit had already shifted it to.
 * @param {Array<[string, object, number]>} list  [id, node, delay ms]
 */
function exitMany(list) {
  list = list.filter(([, n]) => !n.exiting);
  if (!list.length) return;
  if (list.some(([id]) => drag?.id === id)) cancelDrag();
  const done = retire;
  const first = snapshot();
  const pins = list.map(([, n]) => (n.waiting ? null : n.el.offsetLeft)); // read all, then write
  const bottom = row.style.paddingBottom || "0px";
  list.forEach(([, n], i) => {
    n.exiting = { anims: [] };
    if (pins[i] === null) return;
    n.el.classList.add("is-leaving");
    Object.assign(n.el.style, { left: `${pins[i]}px`, bottom, marginLeft: "0" });
  });
  layout({ first });
  for (const [[, n, delay], i] of list.map((x, i) => [x, i])) {
    if (pins[i] === null || reduced()) { done(n); continue; }
    n.enterAnims?.forEach((a) => a.cancel()); n.enterAnims = null;
    const fromY = parseFloat(getComputedStyle(n.rise).translate.split(" ")[1]) || 0;
    const opts = { duration: EXIT_MS, delay, fill: "forwards" };
    // sink until all of it is below the screen's bottom edge (no fade: it leaves through the bottom)
    n.exiting.anims = [
      n.rise.animate([{ translate: `0 ${fromY}px` }, { translate: `0 ${belowEdge(n)}px` }], { ...opts, easing: EASE_IN })
    ];
    depth?.wake();
    n.exiting.anims[0].onfinish = () => { if (n.exiting) done(n); };
  }
}

/** A bust that finished leaving: out of the DOM and the node map. Its endless animations are cancelled: an unfinished
 *  WAAPI animation with a finish handler (the voice talk, iterations Infinity) would keep the detached subtree alive
 *  for the session (wave-2 L1a). */
function retire(n) {
  n.el.remove(); n.breathAnim?.cancel(); clearTimeout(n.talkTimer);
  n.talk?.cancel(); n.talk = null; n.talkUntil = 0;
  const id = n.el.dataset.entry; if (nodes.get(id) === n) nodes.delete(id);
  if (hover === id) setHover(null);
  syncChrome();
}

/** A re-show of someone still sinking gets a NEW entry id from the state: take over the sinking bust (same actor and
 *  token) instead of raising a second copy next to it. */
function adopt(id, e, first) {
  for (const [old, n] of nodes) {
    if (!n.exiting || n.entry.actorUuid !== e.actorUuid || (n.entry.tokenUuid ?? "") !== (e.tokenUuid ?? "")) continue;
    nodes.delete(old); nodes.set(id, n);
    n.el.dataset.entry = id;
    if (first?.has(old)) first.set(id, first.get(old));
    if (hover === old) hover = id;
    return n;
  }
  return undefined;
}

/** A re-show while sinking: reverse from wherever it is now back into its slot. */
function revive(n) {
  const curY = parseFloat(getComputedStyle(n.rise).translate.split(" ")[1]) || 0;
  n.exiting.anims.forEach((a) => a.cancel());
  n.exiting = null;
  n.el.classList.remove("is-leaving");
  Object.assign(n.el.style, { left: "", bottom: "" });
  if (reduced()) return;
  n.enterAnims = [n.rise.animate([{ translate: `0 ${curY}px` }, { translate: "0 0" }], { duration: 520, easing: EASE_OUT })];
  depth?.wake();
}

function apply(n, e) {
  n.entry = e;
  if (n.look && !n.waiting) swapLook(n, lookOf(e)); // on screen: an expression swap (crossfade)
  else if (n.img.dataset.src !== e.img) {
    n.img.dataset.src = e.img; // the path (src may be a preloaded blob URL)
    n.img.src = urlFor(e.img);
    const ready = [probe(e.img)];
    if (depth && e.depth && n.waiting) ready.push(Promise.race([depth.preload(e), new Promise((r) => setTimeout(r, 2500))]));
    Promise.all(ready).then(() => arrive(n, e));
  }
  n.name.textContent = e.name;
  n.el.classList.toggle("is-flipped", !!e.flip);
  n.el.style.setProperty("--mth-offset", e.offsetY ?? 0);
  syncDepthClass(n);
}

/**
 * A probed picture is ready: the bust takes its look and (when it was waiting) joins the row. Arrivals within one frame
 * are applied together, with ONE snapshot + layout + FLIP for the row (perf item 6: a cold show of N busts re-laid the
 * row and restarted every glide N times).
 */
let arrivals = [], arrivalRaf = 0;
function arrive(n, e) {
  arrivals.push([n, e]);
  if (!arrivalRaf) arrivalRaf = requestAnimationFrame(flushArrivals);
}
function flushArrivals() {
  arrivalRaf = 0;
  const list = arrivals.filter(([n, e]) => n.entry.img === e.img && n.el.isConnected); arrivals = [];
  if (!list.length) return;
  const first = snapshot();
  const entering = [];
  for (const [n, e] of list) {
    n.look = lookOf(n.entry);
    n.el.style.setProperty("--mth-head-top", headTop.get(e.img) ?? 0);
    n.frame = fullFrames.has(e.img);
    n.el.classList.toggle("is-frame", n.frame);
    if (n.waiting) { n.waiting = false; n.el.classList.remove("is-waiting"); if (!n.exiting) entering.push(n); }
    syncDepthClass(n);
  }
  layout({ first });
  entering.forEach((n, i) => enter(n, Math.min(420, STAGGER_MS * i)));
  // the voice list came while it still waited for its picture (talk() refuses waiting busts): nod now (wave-2 L1b)
  for (const n of entering) if (voiceIds.has(n.el.dataset.entry) && n.talkUntil !== Infinity) talk(n, Infinity);
  syncChrome();
}

/** has-depth follows the look SHOWN (not the entry while its new expression still loads). The depth canvas only
 *  clears its own flag for looks that have a map: a bust that lost its map (or a sinking bust taken over by a flat
 *  re-show) would otherwise keep its <img> invisible. */
function syncDepthClass(n) {
  const d = (n.look ?? n.entry).depth;
  n.el.classList.toggle("has-depth", !!(depth && d));
  if (!(depth && d)) n.el.classList.remove("depth-live");
}

/* ---------------- expression swap (phase 1a) ---------------- */
/** Opacity keyframes of one crossfade layer, sampled from the shared weights (same curve as the depth shaders). */
function xfFrames(which, hold) {
  const f = [];
  for (let i = 0; i <= 20; i++) f.push({ offset: i / 20, opacity: xfWeights(i / 20, hold)[which] });
  return f;
}

/** A tab in the background: its animation clock stands still until it is shown again, so a crossfade would hang
 *  half-way (and the GL canvas does not draw there). Finish every running one at once: nobody is watching. */
function onVisibility() {
  if (!document.hidden) return;
  for (const n of nodes.values()) if (n.xf) endXf(n, true);
}

/** Ask a standing bust to show `want` ({img, depth}): load, then crossfade (or cut with reduced motion). */
async function swapLook(n, want) {
  const plan = planSwap({ look: n.look, pending: n.pending, xf: n.xf }, want);
  if (plan === "none") return;
  n.swapTok = (n.swapTok ?? 0) + 1;
  n.pending = null;
  if (plan === "revert") { endXf(n, false); return; } // back to what is shown: drop the load / the top layer
  if (n.xf) endXf(n, true); // a crossfade still running completes at once; its target is now the shown look
  if (sameLook(want, n.look)) return;
  const tok = n.swapTok;
  n.pending = want;
  const t0 = performance.now();
  const im = document.createElement("img");
  im.className = "mth-img mth-img-next"; im.alt = ""; im.draggable = false;
  im.dataset.src = want.img;
  im.src = urlFor(want.img);
  const gl = !!(depth && want.depth);
  // the old picture stays (no time limit) until the new one is decoded and, for depth, on the GPU
  await Promise.all([probe(want.img), im.decode().catch(() => {}), gl ? depth.preload(want) : null]);
  if (tok !== n.swapTok || !n.el.isConnected) return;
  n.pending = null;
  const a0 = aspect.get(n.look.img), a1 = aspect.get(want.img);
  if (a0 && a1 && Math.abs(a1 / a0 - 1) > 0.005) console.warn(`${MODULE_ID} | expression ${want.img} has another aspect than ${n.look.img}: the bust is re-framed`);
  notifyLook(n, want, "ready", t0);
  if (reduced() || document.hidden) { commitLook(n, want, im, t0); return; } // a cut (see onVisibility)
  const mode = xfMode(n.look, want, (l) => !!depth?.has?.(l));
  const hold = xfHold(mode, n.look);
  const xf = n.xf = { mode, hold, to: want, im, tok, start: t0, anims: [] };
  // a flat <img> fades in or out under the head: it needs the head's filter (shadow / dim) back meanwhile (module.css)
  n.el.classList.toggle("is-xf", mode === "mix");
  if (mode !== "dom") {
    // GL draws both layers ("gl") or the side with depth ("mix"), with the bust's motion. The clock is a target-less
    // Web Animation, so the GL fade keeps the page's animation rate (DevTools / recorder slow motion) like the DOM.
    xf.clock = new Animation(new KeyframeEffect(null, null, { duration: XF_MS }), document.timeline);
    xf.progress = () => (Number(xf.clock.currentTime) || 0) / XF_MS;
    xf.clock.onfinish = () => { if (n.xf === xf) endXf(n, true); };
    xf.clock.play();
  }
  if (mode === "dom") {
    n.el.classList.remove("depth-live"); // a flat crossfade: the depth canvas leaves this bust alone meanwhile
    n.img.after(im);
    xf.anims = [im.animate(xfFrames("next", hold), { duration: XF_MS, fill: "both" }), n.img.animate(xfFrames("prev", hold), { duration: XF_MS, fill: "both" })];
    xf.anims[0].onfinish = () => { if (n.xf === xf) endXf(n, true); };
  } else if (mode === "mix" && n.look.depth) {
    // depth -> flat: the old look stays in GL (on top, the canvas lies over the row) and fades away from over the new
    // flat <img>, which is full under it early (hold .3); the old <img> stays hidden by depth-live. WAAPI's opacity
    // overrides the depth-live rule for the new layer.
    n.el.classList.add("depth-live");
    n.img.after(im);
    xf.anims = [im.animate(xfFrames("next", hold), { duration: XF_MS, fill: "both" })];
  } else if (mode === "mix") {
    // flat -> depth: the new look fades in in GL over the old flat <img>, which holds, then fades (hold .7); the new
    // <img> only replaces the old one at the end (hidden by depth-live from then on)
    n.el.classList.remove("depth-live");
    xf.anims = [n.img.animate(xfFrames("prev", hold), { duration: XF_MS, fill: "both" })];
  }
  watchXf(n, xf);
  depth?.wake();
}

/** A page that is not painted (a background tab, an occluded embedded view) stops the document timeline, and with it
 *  the fade, without always saying so (seen in the desktop app's browser pane: visibilityState stays "visible" while
 *  the timeline stands still). Timers still run there (throttled): if the timeline has not moved since the last check,
 *  finish the fade (nobody sees it). A slowed timeline (DevTools / recorder slow motion) moves, so it keeps fading. */
function watchXf(n, xf) {
  let last = document.timeline.currentTime;
  const check = () => {
    if (n.xf !== xf) return;
    const now = document.timeline.currentTime;
    if (now === last) { endXf(n, true); return; }
    last = now;
    xf.watch = setTimeout(check, XF_MS + 200);
  };
  xf.watch = setTimeout(check, XF_MS + 200);
}

/** End the running crossfade: forward = the new look is now the bust's picture; else drop the new layer. */
function endXf(n, forward) {
  const x = n.xf; if (!x) return;
  n.xf = null; x.clock?.cancel(); clearTimeout(x.watch);
  n.el.classList.remove("is-xf");
  if (forward) commitLook(n, x.to, x.im, x.start);
  else { x.im.remove(); if (depth?.has?.(n.look)) n.el.classList.add("depth-live"); } // back to the shown look, as drawn
  x.anims?.forEach((a) => a.cancel());
  depth?.wake();
}

function commitLook(n, want, im, t0) {
  im.classList.remove("mth-img-next");
  if (im.isConnected) n.img.remove(); else n.img.replaceWith(im);
  n.img = im;
  const relayout = aspect.get(n.look.img) !== aspect.get(want.img);
  n.look = want;
  // name tag: keep its place unless the head moved by 1% of the height or more (no jitter between expressions)
  const top = headTop.get(want.img) ?? 0, cur = Number(n.el.style.getPropertyValue("--mth-head-top")) || 0;
  if (Math.abs(top - cur) >= 0.01) n.el.style.setProperty("--mth-head-top", top);
  n.frame = fullFrames.has(want.img);
  n.el.classList.toggle("is-frame", n.frame);
  syncDepthClass(n);
  // a look whose textures are on the GPU is drawn by the canvas from this frame on: hide its <img> now, not one GL
  // frame later (else a flat -> depth swap shows the flat new picture for a frame under the parallax one)
  if (depth?.has?.(want)) n.el.classList.add("depth-live");
  if (relayout) layout({ first: snapshot() });
  depth?.trim?.(); // the old look is no longer in use: beyond the budget its textures may go now
  // with reduced motion (or a hidden tab) the depth canvas has no loop: it draws one frame per wake, and a cut swap has
  // no crossfade end to wake it (wave-2 M1: the bust vanished, kept the old look, or showed two pictures)
  depth?.wake();
  notifyLook(n, want, "done", t0);
}

/** Dev / measurement hook: `${HOOK}.look` {id, img, depth, phase: "ready" | "done", ms since the swap started, at}. */
function notifyLook(n, want, phase, t0) {
  Hooks.callAll(`${HOOK}.look`, { id: n.el.dataset.entry, img: want.img, depth: want.depth, phase, ms: Math.round(performance.now() - t0), at: Date.now() });
}

/* ---------------- speaking: a rhythm of tiny nods while the line is being said ---------------- */
/**
 * Keyframes for `ms` of speech: phrases of 3..7 "syllable" beats (170..360 ms, random strength), each a quick lift +
 * a hair of tilt from the bottom edge, with short pauses between phrases. Starts from `from` (the current transform).
 */
function speechFrames(ms, r, from = "none") {
  const frames = [{ offset: 0, transform: from }];
  let t = 120 + r() * 80, side = r() < 0.5 ? -1 : 1;
  const push = (at, transform, easing) => { if (at < ms) frames.push({ offset: at / ms, transform, easing }); };
  frames[0].easing = "ease-out";
  push(t, "none", "ease-out");
  while (t < ms - 260) {
    let beats = 3 + Math.floor(r() * 5);
    while (beats-- > 0 && t < ms - 260) {
      const len = 170 + r() * 190, a = 0.4 + r() * 0.6;
      side = r() < 0.7 ? -side : side;
      push(t + len * 0.3, `translateY(${(-0.9 * a).toFixed(3)}%) rotate(${(side * 0.55 * a).toFixed(3)}deg) scale(${(1 + 0.007 * a).toFixed(4)})`, "cubic-bezier(0.3, 0, 0.4, 1)");
      push(t + len, "none", "cubic-bezier(0.2, 0, 0.3, 1)");
      t += len;
    }
    t += 220 + r() * 340; // breath between phrases
  }
  frames.push({ offset: 1, transform: "none" });
  return frames;
}

/** Talk for `ms` (Infinity = until stopTalk; voice). */
function talk(n, ms) {
  if (!n || reduced() || !live(n)) return;
  const from = n.talk ? getComputedStyle(n.speak).transform : "none";
  n.talk?.cancel();
  const r = rng((n.seed + Math.floor(performance.now())) >>> 0);
  const loop = !Number.isFinite(ms);
  const len = loop ? 5600 : Math.max(SPEECH_MIN_MS, ms);
  n.talk = n.speak.animate(speechFrames(len, r, from === "none" || !from ? "none" : from), { duration: len, iterations: loop ? Infinity : 1 });
  n.talkUntil = loop ? Infinity : performance.now() + len;
  n.talk.onfinish = () => { n.talk = null; n.talkUntil = 0; };
  n.el.classList.add("is-talking");
  clearTimeout(n.talkTimer);
  if (!loop) n.talkTimer = setTimeout(() => n.el.classList.remove("is-talking"), len);
}

/** Stop talking softly (from wherever the nod is now back to rest). */
function stopTalk(n) {
  if (!n?.talk) return;
  const cur = getComputedStyle(n.speak).transform;
  n.talk.cancel(); n.talk = null; n.talkUntil = 0;
  clearTimeout(n.talkTimer);
  n.el.classList.remove("is-talking");
  if (cur && cur !== "none" && !reduced()) n.speak.animate([{ transform: cur }, { transform: "none" }], { duration: 180, easing: "ease-out" });
}

const speechMs = (content) => {
  const text = String(content ?? "").replace(/<[^>]*>/g, " ").replace(/&[a-z#0-9]+;/gi, " ").replace(/\s+/g, " ").trim();
  return Math.min(SPEECH_MAX_MS, Math.max(SPEECH_MIN_MS, text.length * SPEECH_MS_PER_CHAR));
};

/** A chat line: when its speaker is the focus (now, or after the focus dwell), that bust says it. Whisper-safe. */
function onChatMessage(message) {
  const c = classifyMessage({ style: message.style, whisper: message.whisper, blind: message.blind, rolls: message.rolls,
    speaker: message.speaker, content: message.content, authorIsGM: !!message.author?.isGM });
  if (c?.kind !== "speech") return;
  const api = game.modules.get(MODULE_ID)?.api; if (!api) return;
  const id = matchEntry(api.getState(), c.speaker); if (!id) return;
  const ms = speechMs(message.content);
  lastLine = { id, until: performance.now() + ms };
  if (api.focus()?.id === id && !voiceIds.has(id)) talk(nodes.get(id), ms);
}

/** Focus moved: if it moved to the one whose line is still "being said", start the speech now for the rest of it. */
function onSpeaker(entry) {
  if (!entry || lastLine?.id !== entry.id || voiceIds.has(entry.id)) return;
  const left = lastLine.until - performance.now();
  const n = nodes.get(entry.id);
  if (left > 500 && n && !n.talk) talk(n, left);
}

/** Voice (Discord bot, phase 2b): the entry ids speaking now. Talks while listed, stops softly when not. */
function onVoice(ids) {
  voiceIds = new Set(Array.isArray(ids) ? ids : ids ? [ids] : []);
  for (const [id, n] of nodes) {
    if (voiceIds.has(id)) { if (n.talkUntil !== Infinity) talk(n, Infinity); }
    else if (n.talkUntil === Infinity) stopTalk(n);
  }
}

/* ---------------- hover: alpha hit test + the bar over a bust (GM; a player for their own expressions) ---------------- */
/** Busts this user may open the bar on: all for the GM, a player's own when expressions are allowed for players. */
// a player reaches their own bust for the expressions, or for chat "speak as" (chat-speak.mjs) while that is on
const chatSpeakOn = () => { try { return !!game.settings.get(MODULE_ID, CHAT_SPEAK); } catch { return false; } };
const maySpeakAs = (entry) => chatSpeakOn() && canSpeakAs(entry);
const mayTarget = (n) => game.user.isGM || canChangeExpression(n.entry) || maySpeakAs(n.entry);

/** The entry id whose OPAQUE pixel is under (x, y), topmost first; transparent parts let the map get the click. */
function hitTest(x, y) {
  const list = [...nodes.entries()].filter(([, n]) => live(n) && mayTarget(n)).sort(([, a], [, b]) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex));
  for (const [id, n] of list) {
    const r = n.img.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    let u = (x - r.left) / r.width; if (n.entry.flip) u = 1 - u;
    const v = (y - r.top) / r.height;
    const m = alphaMap.get(n.look?.img ?? n.entry.img);
    if (!m) { if (edgeFade(u, v, !!n.frame) > 0.25) return id; continue; } // not probed (failed load): the box (L2)
    const a = m.a[Math.min(m.h - 1, Math.floor(v * m.h)) * m.w + Math.min(m.w - 1, Math.floor(u * m.w))];
    if (a * edgeFade(u, v, !!n.frame) > 64) return id; // the faded edges let the click through, as they look
  }
  return null;
}

/** Light the clicked expression at once; if the change fails, light the one that was lit again and let the next
 *  syncHud rebuild the strip from the state (wave-2 L3: the failed pick stayed lit next to the error toast). */
export async function pickExpression(strip, b, run) {
  const buttons = [...strip.querySelectorAll("button")];
  const was = buttons.filter((x) => x.classList.contains("active"));
  buttons.forEach((x) => x.classList.toggle("active", x === b));
  try { return await run(); }
  catch (err) {
    buttons.forEach((x) => x.classList.toggle("active", was.includes(x)));
    stripFor = null;
    throw err;
  }
}

/** The i18n key of an error code (setExpression / writer errors), never the raw code (review L6). */
export const ERR_CODES = Object.freeze(["notOwner", "notPermitted", "noWriter", "notWriter", "noEntry", "noActor", "noSet", "noKey"]);
export const errKey = (err) => (ERR_CODES.includes(err?.message) ? `MTH.Err.Code.${err.message}` : "MTH.Err.Code.other");

/** Escape meant for something else: typing in a field, or inside an application window / dialog (review L9). */
export function escapeElsewhere(t) {
  if (!t || typeof t.closest !== "function") return false;
  if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName ?? "")) return true;
  return !!t.closest(".application, .app, dialog, [contenteditable=''], [contenteditable='true']");
}

function hudButton(action, icon, key) {
  const b = document.createElement("button");
  b.type = "button"; b.dataset.action = action;
  const label = game.i18n.localize(`MTH.Head.${key}`);
  b.dataset.tooltip = label; b.setAttribute("aria-label", label);
  b.innerHTML = `<i class="fa-solid ${icon}" inert></i>`;
  return b;
}

function mountHud() {
  const gm = game.user.isGM;
  hud = document.createElement("div");
  hud.className = "mth-hud";
  if (gm) hud.append(hudButton("pin", "fa-thumbtack", "Pin"), hudButton("speakAs", "fa-microphone", "SpeakAs"), hudButton("flip", "fa-arrow-right-arrow-left", "Flip"));
  else hud.append(hudButton("speakAs", "fa-microphone", "SpeakAsChat")); // a player: chat only (no Discord voice)
  hud.append(hudButton("expr", "fa-face-smile", "Expression"));
  if (gm) hud.append(hudButton("hide", "fa-xmark", "Hide"));
  const strip = document.createElement("div");
  strip.className = "mth-expr";
  hud.append(strip);
  root.append(hud);
  hud.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-action]"); const id = hud.dataset.entry;
    const api = game.modules.get(MODULE_ID)?.api; const e = api?.getState().entries[id];
    if (!b || !e) return;
    try {
      switch (b.dataset.action) {
        case "pin": { const next = api.getState().pin === id ? null : id; await api.pin(next); if (next) activateSpeaker(id); else releaseSpeaker(id); break; }
        case "speakAs": { // GM: Discord voice + chat; a player: chat only (chat-speak.mjs)
          const voiceOn = gm && api.voice?.speakingAs?.() === id;
          const on = !(voiceOn || chatSpeakingAs() === id);
          if (gm && on) api.voice?.speakAs?.(id);
          else if (voiceOn) api.voice?.speakAs?.(null);
          if (on) activateSpeaker(id); else releaseSpeaker(id);
          break;
        }
        case "flip": await api.set(id, { flip: !e.flip }); break;
        case "hide": closeMenu(); setHover(null); await api.hide(id); break;
        case "expr": if (menu) menu.expr = !menu.expr; break;
        case "setExpr": await pickExpression(strip, b, () => api.setExpression(id, b.dataset.key)); break;
      }
    } catch (err) {
      console.warn(`${MODULE_ID} | head bar`, err);
      if (b.dataset.action === "setExpr") ui.notifications?.warn(game.i18n.format("MTH.Err.Expression", { error: game.i18n.localize(errKey(err)) }));
    }
    syncHud();
  });
  // right-click on the opaque bust opens the bar at the pointer (user 2026-11-24: "jako PPM, nie hover"); a player's
  // bar has only the expressions, so it opens with them shown
  row.addEventListener("contextmenu", (ev) => {
    const el = ev.target.closest(".mth-head"); if (!el || drag) return;
    const n = nodes.get(el.dataset.entry); if (!n || !mayTarget(n)) return;
    ev.preventDefault(); ev.stopPropagation();
    menu = { id: el.dataset.entry, x: ev.clientX, y: ev.clientY, expr: !gm };
    syncHud();
  });
  // any press outside the bar closes it (the press itself still does what it does)
  window.addEventListener("pointerdown", (ev) => {
    if (menu && !(ev.target instanceof Node && hud.contains(ev.target))) closeMenu();
  }, { capture: true });
  if (!gm) { // a player: no pin, no drag; the hover only lets the right-click reach their own bust
    window.addEventListener("pointermove", (ev) => {
      if (!root || root.classList.contains("is-hidden")) return setHover(null);
      if (ev.target instanceof Node && hud.contains(ev.target)) return;
      setHover(hitTest(ev.clientX, ev.clientY));
    }, { passive: true });
    window.addEventListener("keydown", (ev) => {
      if (menu && ev.key === "Escape" && !escapeElsewhere(ev.target)) { ev.preventDefault(); ev.stopImmediatePropagation(); closeMenu(); }
    }, { capture: true });
    return;
  }
  // a click on the opaque bust itself toggles the GM pin (not the click that ends a drag)
  row.addEventListener("click", async (ev) => {
    const el = ev.target.closest(".mth-head"); if (!el) return;
    if (drag || performance.now() < suppressClickUntil) return;
    const api = game.modules.get(MODULE_ID)?.api; const id = el.dataset.entry;
    const next = api.getState().pin === id ? null : id;
    try { await api.pin(next); if (next) activateSpeaker(id); else releaseSpeaker(id); } catch (err) { console.warn(`${MODULE_ID} | pin`, err); }
  });
  row.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || drag) return;
    const el = ev.target.closest(".mth-head"); const n = el && nodes.get(el.dataset.entry);
    if (!n || !live(n)) return;
    press = { id: el.dataset.entry, x: ev.clientX, y: ev.clientY, pointerId: ev.pointerId };
  });
  window.addEventListener("pointermove", (ev) => {
    if (drag) { if (ev.pointerId === drag.pointerId) { drag.px = ev.clientX; drag.py = ev.clientY; } return; }
    // (the button must still be down: a release the window never saw, e.g. after Alt-Tab, ends the press: L4)
    if (press && ev.pointerId === press.pointerId && !(ev.buttons & 1)) press = null;
    if (press && ev.pointerId === press.pointerId && Math.hypot(ev.clientX - press.x, ev.clientY - press.y) > DRAG_PX) beginDrag(ev);
    if (!root || root.classList.contains("is-hidden")) return setHover(null);
    if (ev.target instanceof Node && hud.contains(ev.target)) return;
    setHover(hitTest(ev.clientX, ev.clientY)); // only makes the opaque bust take clicks; the bar opens on right-click
  }, { passive: true });
  const up = (ev) => {
    if (drag && ev.pointerId === drag.pointerId) { if (ev.type === "pointercancel") cancelDrag(); else dropDrag(); }
    if (press?.pointerId === ev.pointerId) press = null;
  };
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", up);
  window.addEventListener("keydown", (ev) => {
    if (menu && !drag && ev.key === "Escape" && !escapeElsewhere(ev.target)) { ev.preventDefault(); ev.stopImmediatePropagation(); closeMenu(); return; }
    if (!drag || ev.key !== "Escape") return;
    ev.preventDefault(); ev.stopImmediatePropagation();
    cancelDrag();
  }, { capture: true });
  window.addEventListener("blur", () => { press = null; if (drag) cancelDrag(); });
}

/* ---------------- GM drag reorder ---------------- */
let press = null, suppressClickUntil = 0;

/** Head layout centre x in viewport px (the head box itself is never FLIP-ed: only its .mth-move is). */
const slotX = (n) => { const r = n.el.getBoundingClientRect(); return r.left + r.width / 2; };

function beginDrag(ev) {
  const n = nodes.get(press.id); const p = press; press = null;
  if (!n || !live(n)) return;
  // continue from where the bust is drawn now (a FLIP may still be running)
  const vis = n.move.getBoundingClientRect();
  n.flip?.cancel(); n.flip = null;
  const ids = [...nodes.keys()].filter((id) => live(nodes.get(id))).sort((a, b) => nodes.get(a).order - nodes.get(b).order);
  drag = { id: p.id, n, pointerId: p.pointerId, grab: p.x - (vis.left + vis.width / 2), px: ev.clientX, py: ev.clientY,
    start: ids, order: ids.slice(), lift: 0, tilt: 0, lastX: vis.left + vis.width / 2, last: performance.now(), raf: 0 };
  try { n.el.setPointerCapture(p.pointerId); } catch { /* the pointer may already be gone */ }
  n.dragging = true;
  n.el.classList.add("is-dragging");
  root.classList.add("is-dragging");
  n.el.style.zIndex = "200";
  hud?.classList.remove("is-on");
  dragTick();
}

function dragTick() {
  if (!drag) return;
  const { n } = drag;
  const now = performance.now(), dt = Math.min(0.05, (now - drag.last) / 1000) || 0.016; drag.last = now;
  const cx = drag.px - drag.grab; // where the bust's centre should be
  // slot: how many of the others stand left of the dragged centre
  // (a bust that is leaving / already gone has no slot: skipped, never read)
  const standing = drag.order.filter((id) => id === drag.id || (nodes.get(id) && live(nodes.get(id))));
  const others = standing.filter((id) => id !== drag.id);
  const idx = others.filter((id) => slotX(nodes.get(id)) < cx).length;
  if (standing.indexOf(drag.id) !== idx) {
    const first = snapshot();
    // move the dragged id next to the standing busts only; ids still waiting to enter keep their places
    const rest = drag.order.filter((id) => id !== drag.id);
    const at = idx < others.length ? rest.indexOf(others[idx]) : rest.lastIndexOf(others[others.length - 1]) + 1;
    rest.splice(Math.max(0, at), 0, drag.id); drag.order = rest;
    drag.order.forEach((id, i) => { const m = nodes.get(id); if (m) { m.order = i; m.el.style.order = String(i); } });
    layout({ first });
  }
  // follow the pointer horizontally; lift a little, lean into the motion
  const k = n.move.offsetHeight ? n.el.getBoundingClientRect().height / n.el.offsetHeight : 1;
  const motion = !reduced();
  drag.lift += ((motion ? 1 : 0) - drag.lift) * (1 - Math.exp(-dt / 0.07));
  const v = (cx - drag.lastX) / dt; drag.lastX = cx;
  const tiltTarget = motion ? Math.max(-3, Math.min(3, v * 0.0045)) : 0;
  drag.tilt += (tiltTarget - drag.tilt) * (1 - Math.exp(-dt / 0.09));
  const dx = (cx - slotX(n)) / (k || 1);
  const H = n.el.offsetHeight || 300;
  n.move.style.transform = `translate(${dx.toFixed(1)}px, ${(-0.035 * H * drag.lift).toFixed(1)}px) rotate(${drag.tilt.toFixed(2)}deg) scale(${(1 + 0.03 * drag.lift).toFixed(4)})`;
  depth?.wake();
  drag.raf = requestAnimationFrame(dragTick);
}

function endDrag() {
  const d = drag; drag = null;
  cancelAnimationFrame(d.raf);
  const { n } = d;
  try { n.el.releasePointerCapture(d.pointerId); } catch { /* ok */ }
  n.dragging = false;
  n.el.classList.remove("is-dragging");
  root.classList.remove("is-dragging");
  suppressClickUntil = performance.now() + 250;
  return d;
}

/** Settle the dragged bust from its lifted, leaning pose into its (new) slot. */
function settleDragged(n, from) {
  n.move.style.transform = "";
  if (reduced() || !from) return;
  n.flip = n.move.animate([{ transform: from }, { transform: "none" }], { duration: 480, easing: EASE_GLIDE });
  n.flipKey = slotKey(n);
  n.flip.onfinish = () => { n.flip = null; };
}

function dropDrag() {
  const d = endDrag();
  const from = d.n.move.style.transform;
  settleDragged(d.n, from);
  restack();
  if (d.order.join() === d.start.join()) return;
  pendingOrder = { order: d.order, until: performance.now() + 3000 };
  game.modules.get(MODULE_ID)?.api?.reorder(d.order).catch((err) => { console.warn(`${MODULE_ID} | reorder`, err); pendingOrder = null; render(); });
}

function cancelDrag() {
  const d = endDrag();
  // back to the original order: the others glide back, the dragged one glides from the pointer to its old slot
  const vis = d.n.move.getBoundingClientRect();
  const first = snapshot(); first.set(d.id, vis);
  d.n.move.style.transform = "";
  d.start.forEach((id, i) => { const m = nodes.get(id); if (m) { m.order = i; m.el.style.order = String(i); } });
  layout({ first });
  restack();
}

/** z-order: stage order, the focus in front, a dragged bust above all. */
function restack() {
  for (const n of nodes.values()) {
    n.el.style.zIndex = n.dragging ? "200" : n.focus ? "100" : String(10 + n.order);
  }
}

function setHover(id) {
  if (drag) return; // frozen while dragging
  if (id === hover) return;
  if (hover) nodes.get(hover)?.el.classList.remove("is-hover");
  hover = id;
  if (id) nodes.get(id)?.el.classList.add("is-hover");
  syncHud();
}

function closeMenu() { if (!menu) return; menu = null; syncHud(); }

function syncHud() {
  if (!hud) return;
  if (menu && !nodes.has(menu.id)) menu = null; // the bust left the stage
  const n = !drag && menu && nodes.get(menu.id);
  hud.classList.toggle("is-on", !!n);
  if (!n) return;
  const api = game.modules.get(MODULE_ID)?.api;
  hud.dataset.entry = menu.id;
  hud.querySelector('[data-action="pin"]')?.classList.toggle("active", api?.getState().pin === menu.id);
  const sa = hud.querySelector('[data-action="speakAs"]');
  if (sa) {
    sa.hidden = game.user.isGM ? !api?.voice?.speakAs : !maySpeakAs(n.entry);
    sa.classList.toggle("active", (game.user.isGM && api?.voice?.speakingAs?.() === menu.id) || chatSpeakingAs() === menu.id);
  }
  hud.querySelector('[data-action="flip"]')?.classList.toggle("active", !!n.entry.flip);
  const eb = hud.querySelector('[data-action="expr"]');
  eb.hidden = !canChangeExpression(n.entry); // the GM always; nothing to switch without a base actor
  eb.classList.toggle("active", !!menu.expr);
  syncExprStrip(n, !!menu.expr && !eb.hidden);
  hudFollowUntil = performance.now() + HUD_FOLLOW_MS;
  placeHud();
}

/* The bar (and its expression list) never covers the bust it acts on (user 2026-11-24: the GM must SEE each swap while
 * picking several in a row): it stands BESIDE the bust's opaque pixels, on the side of the click, else the other side,
 * else above it (combat thumbnails: room above the small row), as a narrow column on a side. It follows the bust while
 * open (focus step, FLIP glides, a re-layout after a swap). Over a NEIGHBOUR is fine: those are not being changed. */
const opaqueBoxes = new Map(); // img src -> {x0, x1, y0, y1} fractions of the image box with alpha > 64
function opaqueBox(src) {
  if (opaqueBoxes.has(src)) return opaqueBoxes.get(src);
  const m = alphaMap.get(src); if (!m) return { x0: 0, x1: 1, y0: 0, y1: 1 };
  let x0 = m.w, x1 = -1, y0 = m.h, y1 = -1;
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) if (m.a[y * m.w + x] > 64) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const b = x1 < 0 ? { x0: 0, x1: 1, y0: 0, y1: 1 } : { x0: x0 / m.w, x1: (x1 + 1) / m.w, y0: y0 / m.h, y1: (y1 + 1) / m.h };
  opaqueBoxes.set(src, b);
  return b;
}

/** Where the bust's opaque pixels are on screen (viewport px), edge softening included. */
function bustRect(n) {
  const r = n.img.getBoundingClientRect(), b = opaqueBox(n.look?.img ?? n.entry.img);
  const [u0, u1] = n.entry.flip ? [1 - b.x1, 1 - b.x0] : [b.x0, b.x1];
  return { left: r.left + u0 * r.width, right: r.left + u1 * r.width, top: r.top + b.y0 * r.height, bottom: r.top + b.y1 * r.height };
}

const HUD_GAP = 10;
/** Pure placement: bust rect `b`, hud size {w, h} for a side column and {wt, ht} for the row above, bounds `s`
 *  (all viewport px), click point (cx, cy). Returns {x, y, side: "right" | "left" | "above"} (top-left corner). */
export function hudPlace(b, { w, h, wt, ht }, s, cx, cy) {
  const y = Math.min(Math.max(s.top + 4, cy - 24), s.bottom - h - 4);
  const right = { x: b.right + HUD_GAP, y, side: "right", ok: b.right + HUD_GAP + w <= s.right - 4 };
  const left = { x: b.left - HUD_GAP - w, y, side: "left", ok: b.left - HUD_GAP - w >= s.left + 4 };
  const near = cx >= (b.left + b.right) / 2 ? [right, left] : [left, right];
  const pick = near.find((p) => p.ok);
  if (pick) return pick;
  const ax = Math.min(Math.max(s.left + 4, (b.left + b.right) / 2 - wt / 2), s.right - wt - 4);
  return { x: ax, y: Math.max(s.top + 4, b.top - HUD_GAP - ht), side: "above" };
}

/** Keep following the bust (every 150 ms) only this long after something that may move it (open, a re-layout, a
 *  focus step, a swap): a bar left open costs nothing at rest (review L8). The longest motion is the 820 ms rise. */
const HUD_FOLLOW_MS = 1200;
let hudFollow = 0, hudFollowUntil = 0, hudSizes = null;
function kickHud() { hudFollowUntil = performance.now() + HUD_FOLLOW_MS; if (menu && !hudFollow) placeHud(); }
/** The bar's size as a side column {w, h} and as a row {wt, ht}. Measured at left / top 0: it is absolutely placed
 *  and shrink-to-fit, so at its last position near the stage's right edge it would come out narrower and taller than
 *  it is (wave-2 L2; the sizes are cached per content). */
export function measureHud(hud) {
  const { left, top } = hud.style;
  hud.style.translate = "none";
  hud.style.left = "0px"; hud.style.top = "0px";
  hud.classList.add("is-side"); const w = hud.offsetWidth, h = hud.offsetHeight;
  hud.classList.remove("is-side"); const wt = hud.offsetWidth, ht = hud.offsetHeight;
  hud.style.left = left; hud.style.top = top;
  return { w, h, wt, ht };
}

function placeHud() {
  const n = !drag && menu && nodes.get(menu.id);
  clearTimeout(hudFollow); hudFollow = 0;
  if (!n || !hud.classList.contains("is-on")) { hudSizes = null; return; }
  const sr = root.getBoundingClientRect();
  // measure both layouts (a column beside, a row above) once per content, then keep the one that fits
  const strip = hud.querySelector(".mth-expr");
  const key = `${[...hud.children].map((c) => (c.hidden ? 0 : 1)).join("")}|${strip?.childElementCount}|${strip?.textContent}`;
  if (hudSizes?.key !== key) hudSizes = { key, ...measureHud(hud) };
  const { w, h, wt, ht } = hudSizes;
  // above the bottom UI the thumbnails are lifted over (macro bar, tactics dock): the row's bottom padding
  const s = { left: Math.max(0, sr.left), right: Math.min(window.innerWidth, sr.right), top: 0,
    bottom: Math.min(window.innerHeight, sr.bottom - (parseFloat(row.style.paddingBottom) || 0)) };
  const p = hudPlace(bustRect(n), { w, h, wt, ht }, s, menu.x, menu.y);
  hud.classList.toggle("is-side", p.side !== "above");
  hud.dataset.side = p.side;
  hud.style.left = `${Math.round(p.x - sr.left)}px`;
  hud.style.top = `${Math.round(p.y - sr.top)}px`;
  if (performance.now() < hudFollowUntil) hudFollow = setTimeout(placeHud, 150); // follow the bust while it moves
}

/** The expression strip under the bar: one button per expression of the bust's set, the shown one lit. */
let stripFor = null;
function syncExprStrip(n, open) {
  const strip = hud.querySelector(".mth-expr");
  strip.hidden = !open;
  if (!open) { stripFor = null; return; }
  const key = `${n.el.dataset.entry}|${n.entry.actorUuid}|${n.entry.emotion}`;
  if (stripFor === key) return;
  stripFor = key;
  game.modules.get(MODULE_ID)?.api?.listExpressions(n.el.dataset.entry).then((list) => {
    if (stripFor !== key) return;
    strip.replaceChildren(...list.map((x) => {
      const b = document.createElement("button");
      b.type = "button"; b.dataset.action = "setExpr"; b.dataset.key = x.key;
      const i18n = `MTH.Expr.${x.key}`;
      b.textContent = x.label !== x.key ? x.label : game.i18n.has(i18n) ? game.i18n.localize(i18n) : x.key;
      b.classList.toggle("active", x.active);
      return b;
    }));
    if (!list.length) strip.hidden = true;
    placeHud(); // its size changed
  }).catch((err) => { console.warn(`${MODULE_ID} | expressions`, err); strip.hidden = true; });
}

/** Macro bar off while full-size busts are up (in or out of combat; user 2026-11-24) + the scene-control tools. */
function syncChrome() {
  if (!root) return;
  const count = [...nodes.values()].filter((n) => !n.exiting).length;
  const shown = !root.classList.contains("is-hidden");
  document.body.classList.toggle("mth-full", shown && count > 0 && !root.classList.contains("is-thumbs"));
  syncControls();
  syncHud();
}

/**
 * A drag's own order brought in line with the stage that changed under it (review M2): ids that left are dropped, new
 * ones are inserted at their index in the state's order, the rest keep the dragged arrangement. Pure.
 */
export function reconcileOrder(order, stateOrder) {
  const inState = new Set(stateOrder);
  const out = order.filter((id) => inState.has(id));
  const have = new Set(out);
  stateOrder.forEach((id, i) => { if (!have.has(id)) { out.splice(Math.min(i, out.length), 0, id); have.add(id); } });
  return out;
}

/** The order to show: the state's, unless the GM just dropped a new one that has not come back yet. */
function shownOrder(state) {
  if (drag) {
    drag.order = reconcileOrder(drag.order, state.order);
    drag.start = reconcileOrder(drag.start, state.order);
    return drag.order;
  }
  if (pendingOrder) {
    const order = performance.now() > pendingOrder.until ? null : pendingShown(pendingOrder.order, state.order);
    if (!order) pendingOrder = null;
    else return (pendingOrder.order = order);
  }
  return state.order;
}

/**
 * The GM's dropped order while its write is on the way, brought in line with stage changes that landed first
 * (wave-2 L4: a show / hide made the row snap back, then forward again): ids that left are dropped, new ones come in at
 * their state index. Null once the state carries the dropped arrangement (the write landed). Pure.
 */
export function pendingShown(pending, stateOrder) {
  const order = reconcileOrder(pending, stateOrder);
  const mine = new Set(pending);
  const landed = stateOrder.filter((id) => mine.has(id)).join() === order.filter((id) => mine.has(id)).join();
  return landed ? null : order;
}

// the viewed combat (game.combat = ui.combat.viewed) and whether it started, as the last render saw it: viewing another
// scene changes the viewed combat with no combat hook, only a tracker render (bughunt r3)
const combatKey = () => `${game.combat?.id ?? ""}:${!!game.combat?.started}`;
let seenCombat = "";
export function render() {
  const api = game.modules.get(MODULE_ID)?.api;
  if (!api) return;
  mount();
  const first = snapshot();
  const state = api.getState();
  const hiddenLocal = game.settings.get(MODULE_ID, "hideLocal");
  seenCombat = combatKey();
  const inCombat = !!game.combat?.started;
  const view = inCombat ? state.combatView : "normal";
  const wasHidden = root.classList.contains("is-hidden");
  root.classList.toggle("is-hidden", hiddenLocal || view === "hidden");
  root.classList.toggle("is-thumbs", view === "thumbs");
  root.classList.toggle("reduced-motion", reduced());

  let leaving = 0;
  exitMany([...nodes].filter(([id, n]) => !state.entries[id] && !n.exiting).map(([id, n]) => [id, n, Math.min(240, STAGGER_MS * 0.6 * leaving++)]));
  let arriving = 0;
  shownOrder(state).forEach((id, i) => {
    const e = state.entries[id];
    let n = nodes.get(id) ?? adopt(id, e, first);
    if (n?.exiting) revive(n);
    if (!n) {
      n = build(e); nodes.set(id, n);
      n.waiting = !aspect.has(e.img) || !!(depth && e.depth && !depth.has(e));
      n.el.classList.toggle("is-waiting", n.waiting);
      row.append(n.el); apply(n, e);
      if (!n.waiting) n.enterDelay = Math.min(420, STAGGER_MS * arriving++);
    } else apply(n, e);
    n.order = i;
    n.el.style.order = String(i);
  });

  const focus = api.focus();
  root.classList.toggle("has-focus", !!focus);
  for (const [id, n] of nodes) {
    n.focus = focus?.id === id;
    n.el.classList.toggle("is-focus", n.focus);
    if (!n.focus && n.talk && n.talkUntil !== Infinity) stopTalk(n); // a chat line stops when the focus leaves
  }
  restack();
  depth?.setFocus(!!focus);
  layout({ first: wasHidden ? null : first });
  for (const n of nodes.values()) if (n.enterDelay !== undefined) { enter(n, n.enterDelay); delete n.enterDelay; }
  queueMeasure(); // thumbs lift may change with the view
  syncChrome();
  schedulePreload();
  prunePathCaches();
}

/* ---------------- preloading (phase 1b) ---------------- */
const PRELOAD_DELAY_MS = 1500; // after the stage settles: entrances and their textures go first
let preloadTimer = 0, preloadWaits = 0;
function schedulePreload() {
  clearTimeout(preloadTimer);
  preloadTimer = setTimeout(runPreload, PRELOAD_DELAY_MS);
}

/** Wish list: every expression of every bust on stage (the focus first, then stage order; the shown ones last),
 *  pictures and, when a depth canvas draws, their maps. */
async function runPreload() {
  const api = game.modules.get(MODULE_ID)?.api;
  if (!api?.listExpressions) return;
  // what is on screen loads first: wait while a bust still waits to enter or draws its look flat for want of textures
  const busy = [...nodes.values()].some((n) => !n.exiting && (n.waiting || n.pending || (depth && n.look?.depth && !depth.has(n.look) && !depth.failed?.(n.look))));
  if (busy && ++preloadWaits <= 10) { schedulePreload(); return; } // (a map that failed to load must not block it forever)
  preloadWaits = 0;
  const list = [...nodes.entries()].filter(([, n]) => !n.exiting).sort(([, a], [, b]) => (b.focus - a.focus) || (a.order - b.order));
  const want = [], shown = [];
  for (const [id, n] of list) {
    let xs = [];
    try { xs = await api.listExpressions(id); } catch { continue; } // left the stage meanwhile / no actor
    for (const x of xs) {
      const to = sameLook(lookOf(x), n.look) ? shown : want;
      to.push(x.img);
      if (depth && x.depth) to.push(x.depth);
    }
  }
  preload([...want, ...shown]);
}

/** Paths the preload cache must never evict (a blob URL an <img> shows, a file a swap is loading). */
function pathsInUse() {
  const out = [];
  for (const n of nodes.values()) for (const l of looksInUse(n)) { out.push(l.img); if (l.depth) out.push(l.depth); }
  return out;
}

/** The bust stage's depth view now (or null): the spectacle player pauses its rAF loop while a show is up. */
export const depthView = () => depth;

/** Dev / measurement (dev scripts import this module by URL: the same instance as the running stage). useDepth swaps
 *  the depth view (e.g. the built-in DepthView on a client that has ai-gen, to test the fallback live). */
export function stageDebug() { return { depth, nodes, render, useDepth: (v) => { depth = v; render(); } }; }

/** Node tests only (dev/test-stage-wave2.mjs, mocked DOM): internals that have no other way in. */
export const _test = { commitLook, retire, arrive, flushArrivals, onVoice, nodes, shownOrder,
  setDepth: (v) => { depth = v; }, setPending: (p) => { pendingOrder = p; }, pending: () => pendingOrder,
  setAspect: (src, a) => aspect.set(src, a), stripFor: () => stripFor, setStripFor: (k) => { stripFor = k; } };

export function registerStage() {
  setInUse(pathsInUse);
  Hooks.once("ready", () => {
    render();
    document.addEventListener("visibilitychange", onVisibility);
    for (const h of [`${HOOK}.stageChanged`, `${HOOK}.speaker`, `${HOOK}.hideLocal`, `${HOOK}.height`, "combatStart", "deleteCombat", "updateCombat", `${HOOK}.voiceStatus`]) Hooks.on(h, () => render());
    Hooks.on("renderCombatTracker", () => { if (combatKey() !== seenCombat) render(); });
    Hooks.on(`${HOOK}.speaker`, onSpeaker);
    Hooks.on(`${HOOK}.chatSpeakAs`, () => syncHud());
    Hooks.on(`${HOOK}.voice`, onVoice);
    Hooks.on("createChatMessage", onChatMessage);
    // the OS "reduce motion" switch flipped mid-session: busts built before keep no breathing / nods (and get them back)
    globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.addEventListener?.("change", onReducedChange);
    Hooks.on(`${HOOK}.reducedMotion`, onReducedChange);
  });
}

function onReducedChange() {
  const r = reduced();
  for (const n of nodes.values()) {
    if (r) {
      n.breathAnim?.cancel(); n.breathAnim = null;
      if (n.talk) { n.talk.cancel(); n.talk = null; n.talkUntil = 0; n.el.classList.remove("is-talking"); }
      n.enterAnims?.forEach((a) => a.finish()); n.enterAnims = null;
      n.flip?.finish();
    } else if (!n.breathAnim && live(n)) startBreath(n);
  }
  render();
}
