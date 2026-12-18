// Spectacle layer (VS screen and character intros), the entry point. Plan: dev/vs-screen-plan.md (v2), phases 0, 1, 3
// and the v1 intro trigger. module.mjs calls registerSpectacle() in init and merges spectacleApi() into the module API
// (apiVersion 2: api.vs, api.intro, api.spectacle; api.show stays "put on the stage"; apiVersion 3: api.intro.colorsOf,
// api.colors, with api.stage from module.mjs).
//
// Hooks for others: "moinensTalkingHeads.spectacle" { phase: "start" | "clash" | "end", kind, id, combatId, endsInMs }
// ("end" also when this seat will not play a show: another scene, a break, spectacles off, a skipped VS).
// api.vs.expect(combat) -> null | { deadlineMs } (synchronous, this seat's own data), api.vs.busyMs().
import { MODULE_ID } from "../constants.mjs";
import { stageWriter } from "../th-sync.mjs";
import { LENGTH, LEAD, expectVs, expectWhy, startShow, showIsMine, tailOf, isLive } from "./show-state.mjs";
import { vsPayload, payloadImages } from "./cast-pure.mjs";
import { registerShowWriter, showOp, vsFlag } from "./show-writer.mjs";
import { recordsOf, recordOf, seenHere, sidesApi, introOf, ownIntroOf } from "./adapter.mjs";
import { cleanIntro, withColors } from "./intro-data.mjs";
import * as P from "./player.mjs";
import { placeholderVs, placeholderIntro } from "./look-placeholder.mjs";
import { comicVs } from "./look-vs.mjs";
import { comicIntro } from "./look-intro.mjs";
import { registerVsControls } from "./vs-controls.mjs";
import { openIntroConfig, previewIntro } from "./intro-config.mjs";
import { pictureOf, stripOf, introColorsOf } from "./cast-pure.mjs";
import { suggestHex, sampleAt, mean, tone, deltaE } from "../shared/color/index.mjs";
import { INTRO_VARIANTS, cleanVariant } from "./intro-variants.mjs";
import { warmAfterLoad } from "./gpu-warm.mjs";
import { warmStands } from "./stand-warm.mjs";
import { logoLook, registerLogoSettings, registerLogoControls, warmLogoIntro, LOGO_MS } from "./logo-intro.mjs";
import { warnShow } from "./vs-controls.mjs";

function registerSettings() {
  const f = foundry.data.fields;
  game.settings.register(MODULE_ID, P.SHOW_SETTING, { scope: "world", config: false, type: Object, default: {}, onChange: () => { P.syncFromSetting(); prepareLook(); } });
  game.settings.register(MODULE_ID, "vsAuto", { name: "MTH.Show.Settings.VsAuto.Name", hint: "MTH.Show.Settings.VsAuto.Hint", scope: "world", config: true, type: new f.BooleanField({ initial: true }) });
  game.settings.register(MODULE_ID, "vsNames", { name: "MTH.Show.Settings.VsNames.Name", hint: "MTH.Show.Settings.VsNames.Hint", scope: "world", config: true, type: new f.BooleanField({ initial: true }) });
  game.settings.register(MODULE_ID, "vsLength", { name: "MTH.Show.Settings.VsLength.Name", hint: "MTH.Show.Settings.VsLength.Hint", scope: "world", config: true,
    type: new f.NumberField({ initial: LENGTH.vs.def, min: LENGTH.vs.min, max: LENGTH.vs.max, step: 100, integer: true }) });
  game.settings.register(MODULE_ID, "introLength", { name: "MTH.Show.Settings.IntroLength.Name", hint: "MTH.Show.Settings.IntroLength.Hint", scope: "world", config: true,
    type: new f.NumberField({ initial: LENGTH.intro.def, min: LENGTH.intro.min, max: LENGTH.intro.max, step: 100, integer: true }) });
  game.settings.register(MODULE_ID, "spectacleLead", { name: "MTH.Show.Settings.Lead.Name", hint: "MTH.Show.Settings.Lead.Hint", scope: "world", config: true,
    type: new f.NumberField({ initial: LEAD.def, min: LEAD.min, max: LEAD.max, step: 100, integer: true }) });
  game.settings.register(MODULE_ID, "vsSound", { name: "MTH.Show.Settings.VsSound.Name", hint: "MTH.Show.Settings.VsSound.Hint", scope: "world", config: true,
    type: new f.FilePathField({ categories: ["AUDIO"], blank: true, initial: "" }) });
  // the intro variants played last in this world (newest last; intro-variants.mjs): the writer's random pick avoids them
  game.settings.register(MODULE_ID, "introRecent", { scope: "world", config: false, type: new f.ArrayField(new f.StringField({ blank: false }), { initial: [] }) });
  game.settings.register(MODULE_ID, "introSound", { name: "MTH.Show.Settings.IntroSound.Name", hint: "MTH.Show.Settings.IntroSound.Hint", scope: "world", config: true,
    type: new f.FilePathField({ categories: ["AUDIO"], blank: true, initial: "" }) });
  game.settings.register(MODULE_ID, "spectacleMode", { name: "MTH.Show.Settings.Mode.Name", hint: "MTH.Show.Settings.Mode.Hint", scope: "client", config: true,
    type: new f.StringField({ initial: "full", choices: { full: "MTH.Show.Settings.Mode.full", static: "MTH.Show.Settings.Mode.static", off: "MTH.Show.Settings.Mode.off" } }),
    onChange: (v) => { if (v === "off") P.skipLocal(); } });
}

/** A show just arrived: let its look bake ahead during the lead (optional look.prepare; never blocks the start). Only
 *  a show this seat will play: not another scene's (no download of an off-scene cast, review S7), not during a break. */
function prepareLook() {
  try {
    const show = P.readShow();
    // not live (stop, skip, over, or stale: another run of the server's clock, wave 2 live QA F1) or started already
    const now = P.tableNow();
    if (!isLive(show, now) || P.seatMode() === "off" || now > show.at) return;
    if (!showIsMine(show, { sceneId: canvas?.scene?.id ?? null, combatId: game.combat?.id ?? null }) || P.breakActive()) return;
    P.lookOf(show.kind)?.prepare?.(show.payload, { warm: P.warm, startPage: P.toPage(show.at), letters: P.letters(), showId: show.id, tableMs: show.tableMs, reduced: P.seatReduced() })?.catch?.(() => {});
  } catch (e) { console.warn(`${MODULE_ID} | spectacle prepare`, e); }
}

/* ---------------- expect(): will a VS come for this combat, here? (plan §2.4, §3.1) ---------------- */
function expectInput(combat) {
  return {
    enabled: game.settings.get(MODULE_ID, "vsAuto") === true,
    off: vsFlag(combat).off === true,
    playedAt: Number(vsFlag(combat).playedAt) || 0,
    writer: !!stageWriter(),
    relevant: combat.scene ? combat.scene.id === canvas?.scene?.id : game.combat?.id === combat.id,
    breakActive: P.breakActive(),
    mode: P.seatMode(),
    lead: game.settings.get(MODULE_ID, "spectacleLead"),
    // the VS is queued behind every live show (also one for another scene this seat does not play): wait for those too (review S5)
    // (tailOf ignores a stale show: one from before a server restart, wave 2 live QA F1)
    busy: Math.max(P.busyMs(), Math.max(0, tailOf(P.readShow(), P.tableNow()) - P.tableNow()))
  };
}
const expect = (combat) => { try { return combat ? expectVs(expectInput(combat)) : null; } catch { return null; } };

/* ---------------- warm-up before the start (plan §2.1) ---------------- */
// GM seats warm every combatant of the viewed scene's combats that have not started; a player only those it may see
// (plus-ultra's bar rule). The rest reaches a player only through the payload.
let warmTimer = 0;
function warmSoon() {
  clearTimeout(warmTimer);
  warmTimer = setTimeout(() => {
    try {
      if (P.seatMode() === "off" || !game.settings.get(MODULE_ID, "vsAuto")) return;
      const sides = sidesApi();
      for (const c of game.combats.contents) {
        if (c.round > 0 || (c.scene && c.scene.id !== canvas?.scene?.id)) continue;
        if (vsFlag(c).off === true || Number(vsFlag(c).playedAt) > 0) continue;
        for (const cb of c.combatants) if (seenHere(cb)) { const r = recordOf(cb, sides); for (const url of [pictureOf(r), stripOf(r)]) if (url) P.warm(url); }
      }
    } catch (e) { console.warn(`${MODULE_ID} | spectacle warm-up`, e); }
  }, 600);
}

/** A combat (document or id); default: the active combat of the viewed scene, else the viewed combat. */
const combatOf = (combat) => (typeof combat === "string" ? game.combats.get(combat) : combat)
  ?? game.combats.find((c) => c.active && c.scene && c.scene.id === canvas?.scene?.id) ?? game.combat;

export function spectacleApi() {
  return {
    apiVersion: 3,
    vs: {
      /** GM: play the VS of a combat for everyone (default: the viewed combat; force: also when switched off / played). */
      play: (combat, { force = true } = {}) => { const c = combatOf(combat); return c ? showOp({ type: "vs", combatId: c.id, force }) : Promise.reject(new Error("noCombat")); },
      /** GM: stop the live show (VS or intro) for everyone. */
      stop: () => showOp({ type: "stop" }),
      /** GM: the VS of a combat on this screen only (nothing written). */
      preview: (combat) => {
        const c = combatOf(combat); if (!c || !game.user.isGM) return null;
        const { show } = startShow(null, { kind: "vs", payload: vsPayload(recordsOf(c), { names: game.settings.get(MODULE_ID, "vsNames") !== false }), tableMs: game.settings.get(MODULE_ID, "vsLength") },
          { now: P.tableNow(), lead: 300, newId: () => `p${foundry.utils.randomID(10)}` });
        return P.playLocal(show);
      },
      expect,
      /** Why expect() says no ("" = it says yes): disabled, off, played, noWriter, notMine, break, mode. */
      expectWhy: (combat) => { const c = combatOf(combat); return c ? expectWhy(expectInput(c)) : "noCombat"; },
      busyMs: () => P.busyMs()
    },
    intro: {
      /** GM: a character's intro for everyone (Token / TokenDocument / Actor / UUID). variant: one of api.intro.variants
       *  (default: the character's own choice, else a rotation that avoids the last ones played in this world). v6: color /
       *  color2 ("#rrggbb") override the character's primary / secondary colour for this intro ("" = its own). */
      play: async (target, { variant = "", color = "", color2 = "" } = {}) => {
        let doc = typeof target === "string" ? await fromUuid(target) : target;
        doc = doc?.document ?? doc;
        if (!doc?.uuid) throw new Error("notActor");
        const c = cleanIntro({ color, color2 });
        return showOp({ type: "intro", uuid: doc.uuid, variant: cleanVariant(variant), color: c.color, color2: c.color2 });
      },
      /** The intro variants' ids. */
      variants: [...INTRO_VARIANTS],
      stop: () => showOp({ type: "stop" }),
      /** This screen only, nothing written. */
      preview: async (target, { variant = "", color = "", color2 = "" } = {}) => {
        const doc = typeof target === "string" ? await fromUuid(target) : target;
        const tint = cleanIntro({ color, color2 });
        return previewIntro(doc, tint.color || tint.color2 ? withColors(introOf(doc), tint) : null, tint.color || tint.color2 ? withColors(ownIntroOf(doc), tint) : null, cleanVariant(variant));
      },
      /** The "Character intro" window (GM, or the owner). */
      edit: (target) => openIntroConfig(target),
      /** v3: a character's intro colours { color, color2 } ("#rrggbb" or "") for a Token / TokenDocument / Actor; a masked
       *  character (disguise, renamed token or combatant) only its unlinked token's own, never the base actor's. Sync. */
      colorsOf: (target) => introColorsOf(recordOf(target?.document ?? target))
    },
    /** v3: the intro window's colour sampler on a picture's RGBA pixels, for other modules' accents (the shared moinen-color
     *  library, scripts/shared/color/; suggest = its suggestHex). v2 of this object: + mean (linear-light mean colour, {rgb, lab,
     *  hex, weight}), tone (OKLab -> a toned OKLab), deltaE (OKLab distance). */
    colors: { version: 2, suggest: suggestHex, sampleAt, mean, tone, deltaE },
    logo: {
      /** GM: the logo intro for everyone, in sync (the world's "logoIntroImage" picture; logo-intro.mjs). */
      play: () => showOp({ type: "logo" }),
      /** This screen only, nothing written; img: another picture to try (default: the world's). */
      preview: (img = "") => {
        const { show } = startShow(null, { kind: "logo", payload: { img: img || game.settings.get(MODULE_ID, "logoIntroImage") }, tableMs: LOGO_MS },
          { now: P.tableNow(), lead: 1200, newId: () => `p${foundry.utils.randomID(10)}` });
        logoLook.prepare(show.payload, { reduced: P.seatReduced() }).catch(() => {});
        return P.playLocal(show);
      },
      stop: () => showOp({ type: "stop" })
    },
    spectacle: {
      /** The design agent's hook: replace the look of "vs" or "intro" (see player.mjs). */
      registerLook: P.registerLook,
      look: P.lookOf,
      placeholders: { vs: placeholderVs, intro: placeholderIntro },
      skip: () => P.skipLocal(),
      showing: () => P.showing(),
      current: () => P.currentRuns(),
      state: () => P.readShow(),
      stats: () => P.spectacleStats(),
      tableNow: () => P.tableNow(),
      depthPaused: () => P.depthPaused(),
      payloadImages
    }
  };
}

/* v9 perf: Foundry's chat log rewrites every message's "time since" stamp every 15 s (ChatLog#updateTimestamps, bound
   into an interval at its first render): in the v9 traces a 7 ms task and a 9 ms layout of the whole log, a hitch that
   lands in an intro one time in two or three. While a show plays or waits to play here the rewrite skips that tick (the
   next one, 15 s on, catches up). Wrapped on the prototype at init, before the log binds it. */
function quietChatClock() {
  const CL = globalThis.foundry?.applications?.sidebar?.tabs?.ChatLog, f = CL?.prototype?.updateTimestamps;
  if (typeof f !== "function" || f.mthQuiet) return;
  const quiet = function (...args) { return P.busyMs() > 0 ? undefined : f.apply(this, args); };
  quiet.mthQuiet = true;
  CL.prototype.updateTimestamps = quiet;
}

export function registerSpectacle() {
  quietChatClock();
  registerSettings();
  registerShowWriter();
  P.registerLook("vs", comicVs);
  P.registerLook("intro", comicIntro);
  registerVsControls();
  registerLogoSettings(); P.registerLook("logo", logoLook); registerLogoControls(() => game.modules.get(MODULE_ID)?.api, warnShow);   // the logo intro
  // (createSetting: the first break ever in a world creates the Setting document)
  for (const h of ["createSetting", "updateSetting"]) Hooks.on(h, (s) => P.onSettingChange(s));   // a technical break ends the show on screen
  Hooks.on("moinensTalkingHeads.depthView", () => P.onDepthView());   // the stage's depth view came after a show mounted (TH-3)
  Hooks.once("ready", async () => {
    await P.initClock();
    P.syncFromSetting();                                   // a reload / late joiner joins a live show mid-way
    Hooks.on("canvasReady", () => { P.onSceneChange(); warmSoon(); });
    for (const h of ["createCombatant", "createCombat", "updateCombatant"]) Hooks.on(h, warmSoon);
    Hooks.on("updateCombat", (c, ch) => { if ("round" in (ch ?? {}) || "active" in (ch ?? {})) warmSoon(); });
    warmSoon();
    warmAfterLoad().finally(() => { warmStands(); Hooks.on("canvasReady", () => setTimeout(() => warmStands(), 3000)); });   // v9 perf: the intro's GPU pipelines (gpu-warm.mjs); then the likely figures' stand-ins + LETR art (stand-warm.mjs, dev/intro-perf-lead-letr.md)
    warmLogoIntro({ isBusy: () => P.busyMs() > 0 || P.showing() });   // the logo intro's renderer, logo and sound, once per page
  });
}
