// The bust stage, part of stage.mjs (cleanup TH-18): hover hit test, the bar over a bust (right-click), its placement and expression strip.
import { setting, edgeFade, MODULE_ID } from "./constants.mjs";
import { canChangeExpression } from "./expr/expressions.mjs";
import { SETTING as CHAT_SPEAK, canSpeakAs, activateSpeaker, releaseSpeaker, chatSpeakingAs } from "./chat-speak.mjs";
import { nodes, live, alphaMap, root, row, DRAG_PX } from "./stage.mjs";
import { drag, suppressClickUntil, beginDrag, cancelDrag, dropDrag } from "./stage-drag.mjs";

let menu = null; // GM right-click bar on a bust: {id, x, y} (viewport px of the click) or null
let hud = null, hover = null;
let nameHover = null;     // namePlace "hover": the bust whose name tag shows (any shown bust, anyone's pointer)
let press = null;         // GM press on a bust that may become a drag (mountHud -> beginDrag)

/* ---------------- hover: alpha hit test + the bar over a bust (GM; a player for their own expressions) ---------------- */
/** Busts this user may open the bar on: all for the GM, a player's own when expressions are allowed for players. */
// a player reaches their own bust for the expressions, or for chat "speak as" (chat-speak.mjs) while that is on
const chatSpeakOn = () => !!setting(CHAT_SPEAK, false);
const maySpeakAs = (entry) => chatSpeakOn() && canSpeakAs(entry);
const mayTarget = (n) => game.user.isGM || canChangeExpression(n.entry) || maySpeakAs(n.entry);

/** The entry id whose OPAQUE pixel is under (x, y), topmost first; transparent parts let the map get the click. Only
 *  busts `may` accepts (default: the ones this user may open the bar on). */
function hitTest(x, y, may = mayTarget) {
  const list = [...nodes.entries()].filter(([, n]) => live(n) && may(n)).sort(([, a], [, b]) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex));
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
    window.addEventListener("pointermove", hoverAt, { passive: true });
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
    hoverAt(ev);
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

/** The pointer moved: which bust takes clicks (setHover: only makes the opaque bust take them; the bar opens on
 *  right-click) and, with name tags on hover, whose name shows (every shown bust, for everyone). */
function hoverAt(ev) {
  if (!root || root.classList.contains("is-hidden")) { setNameHover(null); return setHover(null); }
  if (ev.target instanceof Node && hud.contains(ev.target)) return;
  setHover(hitTest(ev.clientX, ev.clientY));
  setNameHover(root.dataset.names === "hover" ? hitTest(ev.clientX, ev.clientY, () => true) : null);
}

/** z-order: stage order, the focus in front, the bust whose name shows on hover above it (its tag stands on its bottom
 *  edge: over its neighbours and the depth canvas, z 50), a dragged bust above all. */
function restack() {
  for (const [id, n] of nodes) {
    n.el.style.zIndex = n.dragging ? "200" : id === nameHover ? "150" : n.focus ? "100" : String(10 + n.order);
  }
}

/** namePlace "hover": show the name tag of this bust (null = none). */
function setNameHover(id) {
  if (id === nameHover && (!id || nodes.get(id)?.el.classList.contains("is-name-hover"))) return; // (a rebuilt node has no class yet)
  if (nameHover) nodes.get(nameHover)?.el.classList.remove("is-name-hover");
  nameHover = id;
  if (id) nodes.get(id)?.el.classList.add("is-name-hover");
  restack();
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

// shared with the other parts of the stage.mjs split (cleanup TH-18)
export { menu, kickHud, mountHud, opaqueBoxes, hover, setHover, setNameHover, syncHud, restack, stripFor, press, hud };
// the only writers from another file of the split (an imported binding cannot be assigned there)
export const setHoverId = (v) => { hover = v; };
export const setPress = (v) => { press = v; };
export const setStripForKey = (v) => { stripFor = v; };
