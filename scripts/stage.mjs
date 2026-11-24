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
import { updateBar } from "./controls.mjs";

const HOOK = "moinensTalkingHeads";
const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
const headTop = new Map(); // img src -> fraction of the image height where the first opaque row is (name tag placement)
const aspect = new Map();  // img src -> natural width / height
const alphaMap = new Map(); // img src -> {w, h, a: Uint8Array} small alpha copy (GM hover hit test)

let root = null, row = null, observer = null, measureQueued = false, depth = null, hud = null, hover = null;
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
  // thumbnails stand above the bottom UI (macro bar, plus-ultra tactics dock); full size covers it (macro bar hidden)
  let lift = 0;
  if (root.classList.contains("is-thumbs")) {
    for (const el of document.querySelectorAll("#ui-bottom > *, #invincible-tactics-dock, #mm-dir-bar")) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height && getComputedStyle(el).visibility !== "hidden" && r.top > H * 0.5) lift = Math.max(lift, H - r.top + 6);
    }
  }
  row.style.paddingBottom = `${lift}px`;
  layout();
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

function layout() {
  if (!root || !row) return;
  const ids = [...nodes.keys()].filter((id) => !nodes.get(id).exiting).sort((a, b) => nodes.get(a).order - nodes.get(b).order);
  const stageW = root.clientWidth, stageH = root.clientHeight - (parseFloat(row.style.paddingBottom) || 0);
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
  if (game.user.isGM) mountHud();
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
    const a = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) a[i] = d[i * 4 + 3];
    alphaMap.set(src, { w, h, a });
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
  const done = () => { n.el.remove(); nodes.delete(id); if (hover === id) setHover(null); layout(); syncChrome(); };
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

/* ---------------- GM hover: alpha hit test + the bar over a bust ---------------- */
/** The entry id whose OPAQUE pixel is under (x, y), topmost first; transparent parts let the map get the click. */
function hitTest(x, y) {
  const list = [...nodes.entries()].filter(([, n]) => !n.exiting).sort(([, a], [, b]) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex));
  for (const [id, n] of list) {
    const r = n.img.getBoundingClientRect();
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
    const m = alphaMap.get(n.entry.img); if (!m) continue;
    let u = (x - r.left) / r.width; if (n.entry.flip) u = 1 - u;
    const v = (y - r.top) / r.height;
    if (m.a[Math.min(m.h - 1, Math.floor(v * m.h)) * m.w + Math.min(m.w - 1, Math.floor(u * m.w))] > 64) return id;
  }
  return null;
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
  hud = document.createElement("div");
  hud.className = "mth-hud";
  hud.append(hudButton("pin", "fa-thumbtack", "Pin"), hudButton("speakAs", "fa-microphone", "SpeakAs"),
    hudButton("flip", "fa-arrow-right-arrow-left", "Flip"), hudButton("hide", "fa-xmark", "Hide"));
  root.append(hud);
  hud.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-action]"); const id = hud.dataset.entry;
    const api = game.modules.get(MODULE_ID)?.api; const e = api?.getState().entries[id];
    if (!b || !e) return;
    try {
      switch (b.dataset.action) {
        case "pin": await api.pin(api.getState().pin === id ? null : id); break;
        case "speakAs": api.voice?.speakAs?.(api.voice?.speakingAs?.() === id ? null : id); break;
        case "flip": await api.set(id, { flip: !e.flip }); break;
        case "hide": setHover(null); await api.hide(id); break;
      }
    } catch (err) { console.warn(`${MODULE_ID} | head bar`, err); }
    syncHud();
  });
  // a click on the opaque bust itself toggles the GM pin
  row.addEventListener("click", async (ev) => {
    const el = ev.target.closest(".mth-head"); if (!el) return;
    const api = game.modules.get(MODULE_ID)?.api; const id = el.dataset.entry;
    try { await api.pin(api.getState().pin === id ? null : id); } catch (err) { console.warn(`${MODULE_ID} | pin`, err); }
  });
  window.addEventListener("pointermove", (ev) => {
    if (!root || root.classList.contains("is-hidden")) return setHover(null);
    if (hud.contains(ev.target)) return;
    setHover(hitTest(ev.clientX, ev.clientY));
  }, { passive: true });
}

function setHover(id) {
  if (id === hover) return;
  if (hover) nodes.get(hover)?.el.classList.remove("is-hover");
  hover = id;
  if (id) nodes.get(id)?.el.classList.add("is-hover");
  syncHud();
}

function syncHud() {
  if (!hud) return;
  const n = hover && nodes.get(hover);
  hud.classList.toggle("is-on", !!n);
  if (!n) return;
  const api = game.modules.get(MODULE_ID)?.api;
  const sr = root.getBoundingClientRect(), r = n.img.getBoundingClientRect();
  const top = r.top + (headTop.get(n.entry.img) ?? 0) * r.height;
  hud.dataset.entry = hover;
  hud.style.left = `${r.left + r.width / 2 - sr.left}px`;
  hud.style.top = `${Math.max(0, top - sr.top - 34)}px`;
  hud.querySelector('[data-action="pin"]').classList.toggle("active", api?.getState().pin === hover);
  const sa = hud.querySelector('[data-action="speakAs"]');
  sa.hidden = !api?.voice?.speakAs;
  sa.classList.toggle("active", api?.voice?.speakingAs?.() === hover);
  hud.querySelector('[data-action="flip"]').classList.toggle("active", !!n.entry.flip);
}

/** Macro bar off while full-size busts are up (in or out of combat; user 2026-11-24) + the stage bar. */
function syncChrome() {
  if (!root) return;
  const count = [...nodes.values()].filter((n) => !n.exiting).length;
  const shown = !root.classList.contains("is-hidden");
  document.body.classList.toggle("mth-full", shown && count > 0 && !root.classList.contains("is-thumbs"));
  const state = game.modules.get(MODULE_ID)?.api?.getState();
  const inCombat = !!game.combat?.started;
  updateBar({ box: root.getBoundingClientRect(), hiddenLocal: game.settings.get(MODULE_ID, "hideLocal"), inCombat, view: inCombat ? state?.combatView : "normal", count });
  syncHud();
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
  queueMeasure(); // thumbs lift may change with the view
  layout();
  syncChrome();
}

export function registerStage() {
  Hooks.once("ready", () => {
    render();
    for (const h of [`${HOOK}.stageChanged`, `${HOOK}.speaker`, `${HOOK}.hideLocal`, "combatStart", "deleteCombat", "updateCombat", `${HOOK}.voiceStatus`]) Hooks.on(h, () => render());
  });
}
