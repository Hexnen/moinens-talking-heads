// Phase 1 staging controls (proposal §8): Token HUD button, actor directory menu, keybindings (all unassigned by
// default), and the small stage bar (GM: clear / combat view / voice / drop zone; everyone: hide locally).
// Only the GM stages characters (decision 2026-11-24). Everything goes through the module API (single writer).
import { MODULE_ID } from "./constants.mjs";

const api = () => game.modules.get(MODULE_ID)?.api;
const t = (k) => game.i18n.localize(`MTH.${k}`);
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
async function toggleSelected() {
  const a = api(); const tokens = canvas?.tokens?.controlled ?? [];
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
  try { await a.pin(s.order[next]); } catch (e) { warn(e); }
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
  kb("unpin", () => api()?.pin(null).catch(warn));
  kb("hideLocal", () => game.settings.set(MODULE_ID, "hideLocal", !game.settings.get(MODULE_ID, "hideLocal")),
    { restricted: false, editable: [], precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL });
}

/* ---------------- stage bar ---------------- */
let bar = null;
const VIEW_ICON = { thumbs: "fa-table-cells", full: "fa-expand", hidden: "fa-eye-slash" };

function button(action, icon, label) {
  const b = document.createElement("button");
  b.type = "button"; b.className = "mth-bar-btn"; b.dataset.action = action;
  b.dataset.tooltip = label; b.setAttribute("aria-label", label);
  b.innerHTML = `<i class="fa-solid ${icon}" inert></i>`;
  return b;
}

function mountBar() {
  if (bar?.isConnected) return bar;
  bar = document.createElement("div");
  bar.id = "mth-bar";
  bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Talking Heads");
  const gm = game.user.isGM;
  if (gm) {
    bar.append(button("clear", "fa-broom", t("Bar.Clear")), button("view", "fa-table-cells", t("Bar.View")), button("voice", "fa-headset", t("Bar.Voice")));
  }
  bar.append(button("hideLocal", "fa-eye", t("Bar.HideLocal")));
  bar.addEventListener("click", async (ev) => {
    const b = ev.target.closest("button[data-action]"); if (!b) return;
    const a = api();
    try {
      switch (b.dataset.action) {
        case "clear": if (a?.getState().order.length) await a.clear(); break;
        case "view": {
          const views = a.COMBAT_VIEWS; const cur = a.getState().combatView;
          await a.combatView(views[(views.indexOf(cur) + 1) % views.length]);
          break;
        }
        case "voice": a?.voice?.openConfig?.(); break;
        case "hideLocal": await game.settings.set(MODULE_ID, "hideLocal", !game.settings.get(MODULE_ID, "hideLocal")); break;
      }
    } catch (e) { warn(e); }
  });
  if (gm) {
    // drop an actor (directory) or a token's actor onto the bar to stage it
    bar.addEventListener("dragover", (ev) => { ev.preventDefault(); bar.classList.add("is-drop"); });
    bar.addEventListener("dragleave", () => bar.classList.remove("is-drop"));
    bar.addEventListener("drop", async (ev) => {
      ev.preventDefault(); bar.classList.remove("is-drop");
      let data; try { data = JSON.parse(ev.dataTransfer.getData("text/plain")); } catch { return; }
      if (data?.type !== "Actor" && data?.type !== "Token") return;
      try { await api()?.show(data.uuid); } catch (e) { warn(e); }
    });
  }
  (document.getElementById("interface") ?? document.body).append(bar);
  return bar;
}

/** Called by the stage after every render / measure with the stage box (viewport px) and current flags. */
export function updateBar({ box, hiddenLocal, inCombat, view, count }) {
  const b = mountBar();
  if (box) {
    // left edge of the stage, standing above the players list (it widens on hover and would cover the bar)
    const pl = document.getElementById("players")?.getBoundingClientRect();
    const floor = pl?.height ? Math.min(box.bottom, pl.top) : box.bottom;
    Object.assign(b.style, { left: `${box.left}px`, bottom: `${Math.max(8, window.innerHeight - floor + 8)}px` });
  }
  b.classList.toggle("is-empty", !count);
  const hl = b.querySelector('[data-action="hideLocal"]');
  hl.classList.toggle("active", hiddenLocal);
  hl.querySelector("i").className = `fa-solid ${hiddenLocal ? "fa-eye-slash" : "fa-eye"}`;
  const v = b.querySelector('[data-action="view"]');
  if (v) {
    v.hidden = !inCombat;
    v.querySelector("i").className = `fa-solid ${VIEW_ICON[view] ?? "fa-table-cells"}`;
    const lab = `${t("Bar.View")}: ${t(`View.${view}`)}`; v.dataset.tooltip = lab; v.setAttribute("aria-label", lab);
  }
  const vo = b.querySelector('[data-action="voice"]');
  if (vo) {
    const st = api()?.voice?.status?.() ?? "off";
    vo.hidden = !api()?.voice;
    vo.dataset.status = st;
  }
}

export function registerControls() {
  registerKeybindings();
  Hooks.on("renderTokenHUD", onTokenHUD);
  Hooks.on("getActorContextOptions", onActorContext);
}
