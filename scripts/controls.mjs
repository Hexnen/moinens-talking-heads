// Phase 1 staging controls (proposal §8): Token HUD button, actor directory menu, keybindings (all unassigned by
// default), and the "Talking Heads" group in the scene controls (GM: show selected / clear / combat view / voice, drop
// an actor on the map while it is open; everyone: hide locally, settings).
// Only the GM stages characters (decision 2026-11-24). Everything goes through the module API (single writer).
import { MODULE_ID } from "./constants.mjs";
import { activateSpeaker, releaseSpeaker } from "./chat-speak.mjs";
import { makeT } from "./util.mjs";

const api = () => game.modules.get(MODULE_ID)?.api;
const t = makeT("MTH."); // every call passes the key only (localize)
const warn = (e) => { console.warn(`${MODULE_ID} |`, e); ui.notifications?.warn(t(e?.message === "noWriter" ? "Err.NoWriter" : "Err.Generic")); };

/** Show the target when it is not on stage, otherwise take it down. */
export async function toggleOnStage(target) {
  const a = api(); if (!a) return;
  try {
    const id = await a.find(target);
    if (id) await a.hide(id); else await a.show(target);
  } catch (e) { warn(e); }
}

function onTokenHUD(hud, html) {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const col = root?.querySelector(".col.right");
  const doc = hud.document ?? hud.object?.document;
  if (!col || !doc) return;
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "control-icon mth-hud-btn";
  btn.dataset.tooltip = ""; btn.setAttribute("aria-label", t("Hud.Toggle"));
  btn.innerHTML = `<i class="fa-solid fa-masks-theater" inert></i>`;
  api()?.find(doc).then((id) => btn.classList.toggle("active", !!id)).catch(() => {});
  btn.addEventListener("click", async (ev) => {
    ev.preventDefault(); ev.stopPropagation();
    await toggleOnStage(doc);
    btn.classList.toggle("active", !!(await api()?.find(doc).catch(() => null)));
  });
  col.append(btn);
}

function onActorContext(app, options) {
  const actorOf = (li) => game.actors.get(li.closest("[data-entry-id]")?.dataset.entryId);
  options.push({
    label: "MTH.Menu.Toggle",
    icon: "fa-solid fa-masks-theater",
    visible: () => game.user.isGM,
    onClick: (event, li) => { const a = actorOf(li); if (a) toggleOnStage(a); }
  });
}

/** Selected tokens: if any is off stage, stage them all; otherwise take them all down. */
async function toggleSelected({ hint = false } = {}) {
  const a = api(); const tokens = canvas?.tokens?.controlled ?? [];
  if (a && !tokens.length && hint) ui.notifications?.info(t("Tools.NoSelection"));
  if (!a || !tokens.length) return;
  try {
    const ids = await Promise.all(tokens.map((tk) => a.find(tk.document)));
    if (ids.some((id) => !id)) { for (const tk of tokens) await a.show(tk.document); }
    else for (const id of ids) await a.hide(id);
  } catch (e) { warn(e); }
}

/** Move the GM pin to the next / previous entry in stage order (wraps; from nothing starts at the edge). */
async function cyclePin(dir) {
  const a = api(); if (!a) return;
  const s = a.getState(); if (!s.order.length) return;
  const cur = a.focus()?.id ?? s.pin;
  const i = s.order.indexOf(cur);
  const next = i < 0 ? (dir > 0 ? 0 : s.order.length - 1) : (i + dir + s.order.length) % s.order.length;
  try { await a.pin(s.order[next]); activateSpeaker(s.order[next]); } catch (e) { warn(e); }
}

function registerKeybindings() {
  const gm = { restricted: true, editable: [], precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL };
  const kb = (action, onDown, extra = gm) => game.keybindings.register(MODULE_ID, action, {
    name: `MTH.Keys.${action}`, ...extra, onDown: () => { onDown(); return true; }
  });
  kb("toggleSelected", toggleSelected);
  kb("clear", () => api()?.clear().catch(warn));
  kb("pinNext", () => cyclePin(1));
  kb("pinPrev", () => cyclePin(-1));
  kb("unpin", () => { const was = api()?.getState().pin; api()?.pin(null).then(() => { if (was) releaseSpeaker(was); }).catch(warn); });
  kb("hideLocal", () => game.settings.set(MODULE_ID, "hideLocal", !game.settings.get(MODULE_ID, "hideLocal")),
    { restricted: false, editable: [], precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL });
}

/* ---------------- scene controls: the "Talking Heads" group in Foundry's left toolbar ---------------- */
// Every stage control lives in one native control group (no canvas layer, like ai-gen / plus-ultra): GM tools
// (show / take down selected, clear, combat view, Discord voice) are visible to the GM only; "hide for me" and the
// settings are there for everyone. While the group is open, an actor dropped on the map is staged instead of placed.
const CONTROL = "talkingHeads";
const VIEW_ICON = { thumbs: "fa-table-cells", full: "fa-expand", hidden: "fa-eye-slash" };
let shownKey = null; // what the rendered tools show (view, hide, voice); a change re-renders the controls

function controlsKey() {
  const a = api();
  return JSON.stringify([a?.getState().combatView, !!game.settings.get(MODULE_ID, "hideLocal"), !!a?.voice, a?.voice?.status?.() ?? "off"]);
}

async function cycleView() {
  const a = api(); if (!a) return;
  const views = a.COMBAT_VIEWS; const cur = a.getState().combatView;
  try { await a.combatView(views[(views.indexOf(cur) + 1) % views.length]); } catch (e) { warn(e); }
}

/** Core settings window on this module's tab. */
async function openSettings() {
  const app = game.settings.sheet;
  await app.render({ force: true });
  try { app.changeTab(MODULE_ID, "categories"); } catch { /* the tab may not exist (no visible settings) */ }
}

function onGetSceneControlButtons(controls) {
  const gm = game.user.isGM;
  const a = api();
  const view = a?.getState().combatView ?? "thumbs";
  const status = a?.voice?.status?.() ?? "off";
  const tools = {};
  const add = (name, def) => { tools[name] = { name, order: Object.keys(tools).length, ...def }; };
  add("stage", { title: "MTH.Tools.Stage", icon: "fa-solid fa-user-plus", button: true, visible: gm, onChange: () => toggleSelected({ hint: true }) });
  add("clear", { title: "MTH.Bar.Clear", icon: "fa-solid fa-broom", button: true, visible: gm, onChange: () => { if (a?.getState().order.length) a.clear().catch(warn); } });
  add("combatView", { title: `${t("Bar.View")}: ${t(`View.${view}`)}`, icon: `fa-solid ${VIEW_ICON[view] ?? "fa-table-cells"}`, button: true, visible: gm, onChange: cycleView });
  add("voice", { title: `${t("Bar.Voice")}: ${t(`Voice.Status.${status}`)}`, icon: "fa-solid fa-headset", button: true, visible: gm && !!a?.voice, onChange: () => a?.voice?.openConfig?.() });
  add("hideLocal", { title: "MTH.Bar.HideLocal", icon: "fa-solid fa-eye-slash", toggle: true, active: !!game.settings.get(MODULE_ID, "hideLocal"),
    onChange: (event, active) => { if (active !== game.settings.get(MODULE_ID, "hideLocal")) game.settings.set(MODULE_ID, "hideLocal", active); } });
  add("settings", { title: "MTH.Tools.Settings", icon: "fa-solid fa-gear", button: true, onChange: openSettings });
  controls[CONTROL] = { name: CONTROL, title: "MTH.Tools.Group", icon: "fa-solid fa-masks-theater", order: Object.keys(controls).length, visible: true, tools, activeTool: "" };
  shownKey = controlsKey();
}

/** Called by the stage after every render: re-render the tools when what they show changed (view, hide, voice). */
export function syncControls() {
  if (!ui.controls?.rendered || shownKey === null || controlsKey() === shownKey) return;
  ui.controls.render({ reset: true });
}

/** GM, Talking Heads group open: an actor dragged from the directory onto the map goes on stage (no token placed). */
function onDropCanvasData(_canvas, data) {
  if (!game.user.isGM || ui.controls?.control?.name !== CONTROL || data?.type !== "Actor" || !data.uuid) return;
  api()?.show(data.uuid).catch(warn);
  return false;
}

export function registerControls() {
  registerKeybindings();
  Hooks.on("renderTokenHUD", onTokenHUD);
  Hooks.on("getActorContextOptions", onActorContext);
  Hooks.on("getSceneControlButtons", onGetSceneControlButtons);
  // hook-veto: an actor dropped while the Talking Heads group is open goes on stage, no token
  Hooks.on("dropCanvasData", onDropCanvasData);
}
