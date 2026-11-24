// Phase 1: the stage on screen. Plain DOM + CSS + WAAPI inside #interface; depth parallax (depth-view.mjs) draws on
// one WebGL canvas over the same boxes when an entry has a depth map.
// - <section id="mth-stage"> positioned absolutely inside #interface (a flex container): from the scene controls
//   (left) to the sidebar (right), down to the very bottom of the screen (user, 2026-11-24). pointer-events: none.
// - Row layout in JS (layout()): every portrait gets its natural width at the row height; spacing is a small gap when
//   there is room, an overlap when there is not (up to 38% of the average width), and only then the whole row is
//   scaled down. So 2 portraits breathe, 8 overlap like a group shot, 14 shrink.
// - Elements are reused by entry id (enter = rise + fade, exit = the reverse, a re-show mid-exit cancels the exit).
// - Focus (pin > voice > chat, module.mjs): the speaker scales up a little and comes to the front, the others dim.
// - Combat: thumbnails ("thumbs"), "full" or "hidden" (stage.combatView).
import { MODULE_ID } from "./constants.mjs";
import { DepthView } from "./depth-view.mjs";

const HOOK = "moinensTalkingHeads";
const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
const headTop = new Map(); // img src -> fraction of the image height where the first opaque row is (name tag placement)
const aspect = new Map();  // img src -> natural width / height

let root = null, row = null, observer = null, measureQueued = false, depth = null;
const nodes = new Map(); // entry id -> {el, img, name, exiting, entry}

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
  const W = window.innerWidth, H = window.innerHeight, m = 8;
  // #ui-left is a wide column container (half the screen in v14): measure its narrow children instead
  const left = Math.max(rectOf("#scene-controls")?.right ?? 0, rectOf("#players")?.right ?? 0) + m;
  const sb = rectOf("#sidebar"); const right = (sb ? sb.left : W) - m;
  Object.assign(root.style, { left: `${left}px`, top: `${m}px`, width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, H - m)}px` });
  layout();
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

function layout() {
  if (!root || !row) return;
  const ids = [...nodes.keys()].filter((id) => !nodes.get(id).exiting).sort((a, b) => nodes.get(a).order - nodes.get(b).order);
  const stageW = root.clientWidth, stageH = root.clientHeight;
  const thumbs = root.classList.contains("is-thumbs");
  const pct = thumbs ? 16 : game.settings.get(MODULE_ID, "height");
  const h0 = stageH * pct / 100;
  const ws = ids.map((id) => { const n = nodes.get(id); return h0 * (n.entry.scale ?? 1) * (aspect.get(n.entry.img) ?? 0.56); });
  const { h, spacing } = fitRow(ws, h0, stageW * (thumbs ? 0.6 : 0.98));
  const k = h / h0;
  ids.forEach((id, i) => {
    const n = nodes.get(id);
    n.el.style.height = `${h0 * k * (n.entry.scale ?? 1)}px`;
    n.el.style.width = `${ws[i] * k}px`;
    n.el.style.marginLeft = i ? `${spacing}px` : "0";
  });
  depth?.wake();
}

function mount() {
  if (root?.isConnected) return;
  const host = document.getElementById("interface") ?? document.body;
  root = document.createElement("section");
  root.id = "mth-stage";
  root.setAttribute("aria-label", "Talking Heads");
  row = document.createElement("div");
  row.className = "mth-row";
  root.append(row);
  host.append(root);
  if (game.settings.get(MODULE_ID, "depth")) depth = DepthView.create(root, () => nodes);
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

/** First row with alpha > 32 (fraction of the height) and the aspect of an image. Cached per src. */
async function probe(src) {
  if (headTop.has(src)) return;
  headTop.set(src, 0);
  try {
    const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; await im.decode();
    aspect.set(src, im.naturalWidth / im.naturalHeight);
    const h = 128, w = Math.max(1, Math.round(128 * im.naturalWidth / im.naturalHeight));
    const c = new OffscreenCanvas(w, h); const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(im, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let y = 0;
    outer: for (; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 32) break outer;
    headTop.set(src, y / h);
  } catch { /* keep 0 */ }
}

function build(entry) {
  const el = document.createElement("div");
  el.className = "mth-head";
  el.dataset.entry = entry.id;
  const breath = document.createElement("div");
  breath.className = "mth-breath";
  const img = document.createElement("img");
  img.className = "mth-img"; img.alt = ""; img.draggable = false;
  const name = document.createElement("div");
  name.className = "mth-name";
  breath.append(img);
  el.append(breath, name);
  if (!reduced()) {
    breath.animate([{ scale: "1 1" }, { scale: "1.012 1.02" }, { scale: "1 1" }],
      { duration: 8500 + Math.random() * 1500, iterations: Infinity, easing: "ease-in-out", delay: -Math.random() * 9000 });
  }
  return { el, img, name, breath, exiting: null, entry, order: 0, phase: Math.random() * 1000 };
}

function enter(n) {
  if (reduced()) return;
  n.el.animate([{ opacity: 0, translate: "0 28px" }, { opacity: 1, translate: "0 0" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
}

function exit(id, n) {
  if (n.exiting) return;
  const done = () => { n.el.remove(); nodes.delete(id); layout(); };
  if (reduced()) return done();
  n.exiting = n.el.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 28px" }], { duration: 240, easing: "ease-in", fill: "forwards" });
  n.exiting.onfinish = done;
}

function apply(n, e) {
  n.entry = e;
  if (n.img.getAttribute("src") !== e.img) {
    n.img.src = e.img;
    probe(e.img).then(() => { n.el.style.setProperty("--mth-head-top", headTop.get(e.img) ?? 0); layout(); });
  }
  n.name.textContent = e.name;
  n.el.classList.toggle("is-flipped", !!e.flip);
  n.el.style.setProperty("--mth-offset", e.offsetY ?? 0);
  n.el.classList.toggle("has-depth", !!(depth && e.depth));
}

export function render() {
  const api = game.modules.get(MODULE_ID)?.api;
  if (!api) return;
  mount();
  const state = api.getState();
  const hiddenLocal = game.settings.get(MODULE_ID, "hideLocal");
  const inCombat = !!game.combat?.started;
  const view = inCombat ? state.combatView : "normal";
  root.classList.toggle("is-hidden", hiddenLocal || view === "hidden");
  root.classList.toggle("is-thumbs", view === "thumbs");
  root.classList.toggle("reduced-motion", reduced());

  for (const [id, n] of nodes) if (!state.entries[id]) exit(id, n);
  state.order.forEach((id, i) => {
    const e = state.entries[id];
    let n = nodes.get(id);
    if (n?.exiting) { n.exiting.cancel(); n.exiting = null; }
    if (!n) { n = build(e); nodes.set(id, n); row.append(n.el); apply(n, e); enter(n); }
    else apply(n, e);
    n.order = i;
    n.el.style.order = String(i);
    n.el.style.zIndex = String(10 + i);
  });

  const focus = api.focus();
  root.classList.toggle("has-focus", !!focus);
  for (const [id, n] of nodes) {
    n.focus = focus?.id === id;
    n.el.classList.toggle("is-focus", n.focus);
    if (n.focus) n.el.style.zIndex = "100";
  }
  depth?.setFocus(!!focus);
  layout();
}

export function registerStage() {
  Hooks.once("ready", () => {
    render();
    for (const h of [`${HOOK}.stageChanged`, `${HOOK}.speaker`, `${HOOK}.hideLocal`, "combatStart", "deleteCombat", "updateCombat"]) Hooks.on(h, () => render());
  });
}
