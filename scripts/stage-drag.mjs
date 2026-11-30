// The bust stage, part of stage.mjs (cleanup TH-18): the GM drag reorder and the order the row shows meanwhile.
import { MODULE_ID } from "./constants.mjs";
import { nodes, live, root, snapshot, layout, reduced, depth, EASE_GLIDE, slotKey, render } from "./stage.mjs";
import { press, hud, restack, setPress } from "./stage-hover.mjs";

let drag = null;          // GM drag in progress (see beginDrag)
let pendingOrder = null;  // {order, until}: the GM's dropped order until the state write comes back

/* ---------------- GM drag reorder ---------------- */
let suppressClickUntil = 0;

/** Head layout centre x in viewport px (the head box itself is never FLIP-ed: only its .mth-move is). */
const slotX = (n) => { const r = n.el.getBoundingClientRect(); return r.left + r.width / 2; };

function beginDrag(ev) {
  const n = nodes.get(press.id); const p = press; setPress(null);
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

// shared with the other parts of the stage.mjs split (cleanup TH-18)
export { drag, cancelDrag, shownOrder, pendingOrder, suppressClickUntil, beginDrag, dropDrag };
// the only writers from another file of the split (an imported binding cannot be assigned there)
export const setPendingOrder = (v) => { pendingOrder = v; };
