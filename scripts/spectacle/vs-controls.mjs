// Spectacle controls (plan §3.1, §3.3, §4.2): in the combat tracker the per-combat "no VS" switch beside Begin Combat
// (round 0) and a "play VS" button (GM); in the token HUD "out of VS" (GM, a token in a combat), "play intro" (GM) and
// "intro" (its form: GM or the owner); in the actor directory menu "play intro" (GM) and "intro" (GM or owner);
// keybindings (all unassigned): skip here, skip for everyone (GM), play VS (GM). Everything goes through the API.
import { MODULE_ID } from "../constants.mjs";
import { vsFlag } from "./show-writer.mjs";
import { skipLocal, onScreen } from "./player.mjs";
import { openIntroConfig } from "./intro-config.mjs";
import { makeT } from "../util.mjs";

const api = () => game.modules.get(MODULE_ID)?.api;
const t = makeT("MTH.Show."); // every call passes the key only (localize)
export function warnShow(e) {
  console.warn(`${MODULE_ID} | spectacle`, e);
  const m = e?.message;
  if (m === "writerSilent") ui.notifications?.warn(game.i18n.format("MTH.Show.Err.WriterSilent", { name: e.writer ?? "?" }));
  else ui.notifications?.warn(game.i18n.localize(m === "noWriter" ? "MTH.Err.NoWriter" : ["emptyCast", "notActor", "noCombat", "queueFull"].includes(m) ? `MTH.Show.Err.${m}` : "MTH.Err.Generic"));
}

function button(cls, icon, label, onClick) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.setAttribute("aria-label", label);
  b.dataset.tooltip = label;
  b.innerHTML = `<i class="${icon}" inert></i>`;
  b.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); onClick(ev, b); });
  return b;
}

function onRenderTracker(app, html) {
  if (!game.user.isGM) return;
  const root = html instanceof HTMLElement ? html : html?.[0];
  const combat = app?.viewed ?? game.combat;
  if (!root || !combat) return;
  // the per-combat switch, beside Begin Combat while the fight has not started
  const begin = root.querySelector('[data-action="startCombat"]');
  if (begin && !(combat.round > 0) && !root.querySelector(".mth-vs-off")) {
    const off = vsFlag(combat).off === true;
    const label = `${t("Tracker.Off")}: ${t(off ? "Tracker.OffOn" : "Tracker.OffOff")}`;
    const b = button(`inline-control combat-control icon mth-vs-off${off ? " active" : ""}`, off ? "fa-solid fa-ban" : "fa-solid fa-bolt", label, async () => {
      // only the switch (cleanup TH-7): a whole-flag write from this page's copy could drop a playedAt the writer just set
      try { await combat.setFlag(MODULE_ID, "vs.off", !(vsFlag(combat).off === true)); } catch (e) { warnShow(e); }
    });
    b.setAttribute("aria-pressed", String(off));
    begin.after(b);
  }
  // "play VS" (a replay: ignores the switch and "already played"), left of the encounter title
  const left = root.querySelector(".encounter-controls .control-buttons.left");
  if (left && !left.querySelector(".mth-vs-play") && combat.combatants?.size) {
    left.append(button("inline-control combat-control icon mth-vs-play", "fa-solid fa-bolt-lightning", t("Tracker.Play"), () => api()?.vs?.play(combat, { force: true }).catch(warnShow)));
  }
}

/** The combatants that stand for this token in the combats of its scene. */
const combatantsOf = (td) => game.combats.contents.filter((c) => !c.scene || c.scene.id === td.parent?.id).flatMap((c) => c.combatants.filter((x) => x.tokenId === td.id));

function onTokenHUD(hud, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const col = root?.querySelector(".col.left") ?? root?.querySelector(".col.right");
  const td = hud.document ?? hud.object?.document;
  if (!col || !td) return;
  const gm = game.user.isGM;
  if (gm) {
    const cbs = combatantsOf(td);
    if (cbs.length) {
      const out = cbs.every((c) => c.getFlag(MODULE_ID, "vsOut") === true);
      const b = button(`control-icon mth-hud-vsout${out ? " active" : ""}`, "fa-solid fa-user-slash", t(out ? "Hud.VsOutOn" : "Hud.VsOutOff"), async (_ev, el) => {
        const now = !cbs.every((c) => c.getFlag(MODULE_ID, "vsOut") === true);
        try { for (const c of cbs) await (now ? c.setFlag(MODULE_ID, "vsOut", true) : c.unsetFlag(MODULE_ID, "vsOut")); el.classList.toggle("active", now); el.dataset.tooltip = t(now ? "Hud.VsOutOn" : "Hud.VsOutOff"); }
        catch (e) { warnShow(e); }
      });
      col.append(b);
    }
    col.append(button("control-icon mth-hud-intro", "fa-solid fa-bullhorn", t("Hud.IntroPlay"), () => api()?.intro?.play(td).catch(warnShow)));
  }
  if (gm || td.actor?.isOwner) col.append(button("control-icon mth-hud-introedit", "fa-solid fa-id-card", t("Hud.IntroEdit"), () => openIntroConfig(td)));
}

function onActorContext(_app, options) {
  const actorOf = (li) => game.actors.get(li.closest("[data-entry-id]")?.dataset.entryId);
  options.push({ label: "MTH.Show.Menu.IntroPlay", icon: "fa-solid fa-bullhorn", visible: () => game.user.isGM,
    onClick: (_e, li) => { const a = actorOf(li); if (a) api()?.intro?.play(a).catch(warnShow); } });
  options.push({ label: "MTH.Show.Menu.IntroEdit", icon: "fa-solid fa-id-card", visible: (li) => game.user.isGM || !!actorOf(li)?.isOwner,
    onClick: (_e, li) => { const a = actorOf(li); if (a) openIntroConfig(a); } });
}

function registerKeys() {
  const kb = (action, onDown, restricted) => game.keybindings.register(MODULE_ID, action, {
    name: `MTH.Show.Keys.${action}`, restricted, editable: [], precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL, onDown: () => onDown() === true
  });
  kb("spectacleSkip", () => onScreen() && skipLocal({ mountedOnly: true }), false);   // only the show on screen (review S9), not an invisible premount (bughunt r5)
  kb("spectacleSkipAll", () => { api()?.vs?.stop().catch(warnShow); return true; }, true);
  kb("vsPlay", () => { if (game.combat) api()?.vs?.play(game.combat, { force: true }).catch(warnShow); return true; }, true);
}

export function registerVsControls() {
  registerKeys();
  Hooks.on("renderCombatTracker", onRenderTracker);
  Hooks.on("renderTokenHUD", onTokenHUD);
  Hooks.on("getActorContextOptions", onActorContext);
  // the switch's look follows the flag (another GM may flip it)
  Hooks.on("updateCombat", (c, ch) => { if (ch?.flags?.[MODULE_ID] && c === ui.combat?.viewed) ui.combat.render(); });
}
