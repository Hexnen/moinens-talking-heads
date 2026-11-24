// Phase 1 (first cut): the stage on screen. Plain DOM + CSS + WAAPI inside #interface; no canvas, no WebGL.
// - One <section id="mth-stage"> positioned absolutely inside #interface (a flex container) over the safe rectangle:
//   between the scene controls (left), the sidebar (right) and the hotbar / tactics dock (bottom), re-measured by a
//   ResizeObserver. The stage itself is pointer-events: none: clicks fall through to the map.
// - Portraits stand in a row anchored bottom-centre; elements are reused by entry id (enter = rise + fade 250 ms,
//   exit = the reverse, a portrait shown again mid-exit cancels its exit).
// - Focus (pin > voice > chat, module.mjs): the speaker scales up a little, the others dim. Idle breathing on an inner
//   wrapper (scale from the feet, random phase). prefers-reduced-motion: no breathing, no transitions.
// - Combat: the row shrinks to thumbnails (stage.combatView "thumbs"), "full" keeps it, "hidden" hides it.
import { MODULE_ID } from "./constants.mjs";

const HOOK = "moinensTalkingHeads";
const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
const headTop = new Map(); // img src -> fraction of the image height where the first opaque row is (name tag placement)

let root = null, row = null, observer = null, measureQueued = false;
const nodes = new Map(); // entry id -> {el, img, name, exiting}

function rectOf(sel) {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width && r.height ? r : null;
}

/** Safe rectangle in viewport px, published as CSS variables on the stage. */
function measure() {
  measureQueued = false;
  if (!root) return;
  const W = window.innerWidth, H = window.innerHeight, m = 8;
  // #ui-left is a wide column container (half the screen in v14): measure its narrow children instead
  const left = Math.max(rectOf("#scene-controls")?.right ?? 0, rectOf("#players")?.right ?? 0) + m;
  const sb = rectOf("#sidebar"); const right = (sb ? sb.left : W) - m;
  const bottomEl = rectOf("#invincible-tactics-dock") ?? rectOf("#hotbar");
  const bottom = (bottomEl ? bottomEl.top : H) - m;
  const top = m;
  Object.assign(root.style, { left: `${left}px`, top: `${top}px`, width: `${Math.max(0, right - left)}px`, height: `${Math.max(0, bottom - top)}px` });
}
const queueMeasure = () => { if (!measureQueued) { measureQueued = true; requestAnimationFrame(measure); } };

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
  observer?.disconnect();
  observer = new ResizeObserver(queueMeasure);
  for (const sel of ["#scene-controls", "#players", "#sidebar", "#hotbar", "#interface"]) {
    const el = document.querySelector(sel);
    if (el) observer.observe(el);
  }
  window.addEventListener("resize", queueMeasure);
  for (const h of ["collapseSidebar", "renderHotbar", "renderSceneControls"]) Hooks.on(h, () => setTimeout(queueMeasure, 350));
  measure();
}

/** Where the drawing starts at the top (first row with alpha > 32), as a fraction of the height. Cached per src. */
async function scanTop(src) {
  if (headTop.has(src)) return headTop.get(src);
  headTop.set(src, 0);
  try {
    const im = new Image(); im.crossOrigin = "anonymous"; im.src = src; await im.decode();
    const h = 128, w = Math.max(1, Math.round(128 * im.naturalWidth / im.naturalHeight));
    const c = new OffscreenCanvas(w, h); const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(im, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let y = 0;
    outer: for (; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] > 32) break outer;
    headTop.set(src, y / h);
  } catch { /* keep 0 */ }
  return headTop.get(src);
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
  return { el, img, name, exiting: null };
}

function enter(n) {
  if (reduced()) return;
  n.el.animate([{ opacity: 0, translate: "0 28px" }, { opacity: 1, translate: "0 0" }], { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
}

function exit(id, n) {
  if (n.exiting) return;
  const done = () => { n.el.remove(); nodes.delete(id); };
  if (reduced()) return done();
  n.exiting = n.el.animate([{ opacity: 1, translate: "0 0" }, { opacity: 0, translate: "0 28px" }], { duration: 240, easing: "ease-in", fill: "forwards" });
  n.exiting.onfinish = done;
}

function apply(n, e) {
  if (n.img.getAttribute("src") !== e.img) {
    n.img.src = e.img;
    scanTop(e.img).then((t) => n.el.style.setProperty("--mth-head-top", t));
  }
  n.name.textContent = e.name;
  n.el.classList.toggle("is-flipped", !!e.flip);
  n.el.style.setProperty("--mth-scale", e.scale ?? 1);
  n.el.style.setProperty("--mth-offset", e.offsetY ?? 0);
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
  root.style.setProperty("--mth-height", `${game.settings.get(MODULE_ID, "height")}%`);
  root.classList.toggle("reduced-motion", reduced());

  for (const [id, n] of nodes) if (!state.entries[id]) exit(id, n);
  state.order.forEach((id, i) => {
    const e = state.entries[id];
    let n = nodes.get(id);
    if (n?.exiting) { n.exiting.cancel(); n.exiting = null; }
    if (!n) { n = build(e); nodes.set(id, n); row.append(n.el); apply(n, e); enter(n); }
    else apply(n, e);
    n.el.style.order = String(i);
    n.el.style.zIndex = String(10 + i);
  });

  const focus = api.focus();
  root.classList.toggle("has-focus", !!focus);
  for (const [id, n] of nodes) {
    const on = focus?.id === id;
    n.el.classList.toggle("is-focus", on);
    if (on) n.el.style.zIndex = "100";
  }
  queueMeasure();
}

export function registerStage() {
  Hooks.once("ready", () => {
    render();
    for (const h of [`${HOOK}.stageChanged`, `${HOOK}.speaker`, `${HOOK}.hideLocal`, "combatStart", "deleteCombat", "updateCombat"]) Hooks.on(h, () => render());
  });
}
