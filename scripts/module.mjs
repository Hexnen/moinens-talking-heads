// Moinen's Talking Heads, phase 0: stage state + single writer + chat speaker detection + API. No rendering yet
// (phase 1). Plan: dev/proposal.md.
import { MODULE_ID, STAGE_SETTING, COMBAT_VIEWS, NAME_PLACES, NAME_PLACE_DEFAULT } from "./constants.mjs";
import { normalizeState, findSame, rememberedEmotion } from "./state.mjs";
import { classifyMessage, matchEntry, ChatFocus, resolveFocus } from "./speaker.mjs";
import { registerWriter, stageOp, readStage } from "./writer.mjs";
import { registerSync, stageWriter, followOtherTabs } from "./th-sync.mjs";
import { registerStage } from "./stage.mjs";
import { onStage, highlight, clearHighlights, registerHighlight } from "./stage-highlight.mjs";
import { registerControls } from "./controls.mjs";
import { registerVoice } from "./voice.mjs";
import { registerChatSpeak, activateSpeaker, releaseSpeaker, chatSpeakingAs } from "./chat-speak.mjs";
import { artOf, registerExpressions, setExpression, listExpressions } from "./expr/expressions.mjs";
import { resolveExpression } from "./expr/art.mjs";
import { registerGeneration } from "./expr/generate.mjs";
import { registerWebpMigration } from "./expr/webp-migrate.mjs"; // old PNG pictures -> WebP, once (D264)
import { registerWorkshop, openWorkshop } from "./expr/workshop.mjs";
import { registerSpectacle, spectacleApi } from "./spectacle/index.mjs"; // VS screen + character intros (dev/vs-screen-plan.md)

const HOOK = "moinensTalkingHeads";
const focus = { chat: new ChatFocus(), voice: null, timer: null, last: undefined };

function registerSettings() {
  const f = foundry.data.fields;
  game.settings.register(MODULE_ID, STAGE_SETTING, {
    scope: "world", config: false, type: Object, default: normalizeState(null),
    onChange: (value) => {
      const state = normalizeState(value);
      for (const id of [focus.chat.id, focus.chat.pending?.id]) if (id && !state.entries[id]) focus.chat.forget(id);
      Hooks.callAll(`${HOOK}.stageChanged`, state);
      refreshFocus();
    }
  });
  game.settings.register(MODULE_ID, "focusDecay", {
    name: "MTH.Settings.FocusDecay.Name", hint: "MTH.Settings.FocusDecay.Hint",
    scope: "world", config: true,
    type: new f.NumberField({ initial: 20, min: 0, max: 300, step: 5, integer: true }),
    onChange: (v) => { focus.chat.decayMs = v * 1000; refreshFocus(); }
  });
  game.settings.register(MODULE_ID, "hideLocal", {
    name: "MTH.Settings.HideLocal.Name", hint: "MTH.Settings.HideLocal.Hint",
    scope: "client", config: true, type: new f.BooleanField({ initial: false }),
    onChange: (v) => Hooks.callAll(`${HOOK}.hideLocal`, v)
  });
  game.settings.register(MODULE_ID, "height", {
    name: "MTH.Settings.Height.Name", hint: "MTH.Settings.Height.Hint",
    scope: "client", config: true,
    type: new f.NumberField({ initial: 50, min: 30, max: 75, step: 5, integer: true }),
    onChange: (v) => Hooks.callAll(`${HOOK}.height`, v) // the stage lays out again at once (bughunt r3)
  });
  game.settings.register(MODULE_ID, "namePlace", {
    name: "MTH.Settings.NamePlace.Name", hint: "MTH.Settings.NamePlace.Hint",
    scope: "client", config: true,
    type: new f.StringField({ initial: NAME_PLACE_DEFAULT, choices: Object.fromEntries(NAME_PLACES.map((k) => [k, `MTH.Settings.NamePlace.${k}`])) }),
    onChange: (v) => Hooks.callAll(`${HOOK}.namePlace`, v)
  });
  game.settings.register(MODULE_ID, "reducedMotion", {
    name: "MTH.Settings.ReducedMotion.Name", hint: "MTH.Settings.ReducedMotion.Hint",
    scope: "client", config: true, type: new f.BooleanField({ initial: false }),
    onChange: (v) => Hooks.callAll(`${HOOK}.reducedMotion`, v)
  });
  game.settings.register(MODULE_ID, "depth", {
    name: "MTH.Settings.Depth.Name", hint: "MTH.Settings.Depth.Hint",
    scope: "client", config: true, requiresReload: true, type: new f.BooleanField({ initial: true })
  });
}

/** Recompute the final focus; fire the hook when it changes; arm one timer for the next dwell / decay edge. */
function refreshFocus() {
  const now = Date.now();
  const state = readStage();
  const chat = focus.chat.current(now);
  const id = resolveFocus({ pin: state.pin, voice: focus.voice && state.entries[focus.voice] ? focus.voice : null, chat: chat && state.entries[chat] ? chat : null });
  if (id !== focus.last) {
    focus.last = id;
    Hooks.callAll(`${HOOK}.speaker`, id ? state.entries[id] : null);
  }
  clearTimeout(focus.timer);
  const next = focus.chat.nextChangeAt();
  if (next !== null) focus.timer = setTimeout(refreshFocus, Math.max(50, next - now + 5));
}

const plainMessage = (m) => ({
  style: m.style, whisper: m.whisper, blind: m.blind, rolls: m.rolls, speaker: m.speaker,
  content: m.content, authorIsGM: !!m.author?.isGM
});

function onChatMessage(message) {
  const c = classifyMessage(plainMessage(message));
  if (!c) return;
  const id = c.kind === "speech" ? matchEntry(readStage(), c.speaker) : null;
  if (c.kind === "speech" && !id) return; // someone not on stage talked: focus stays where it was
  focus.chat.speak(id, Date.now());
  refreshFocus();
}

/** Late joiner / reload: the last qualifying line already in the log sets the chat focus. */
function seedFromLog() {
  const state = readStage();
  const msgs = game.messages.contents;
  for (let i = msgs.length - 1; i >= 0 && i >= msgs.length - 50; i--) {
    const c = classifyMessage(plainMessage(msgs[i]));
    if (!c) continue;
    const id = c.kind === "speech" ? matchEntry(state, c.speaker) : null;
    if (c.kind === "speech" && !id) continue;
    const t = msgs[i].timestamp ?? Date.now();
    focus.chat.speak(id, t);
    break;
  }
  refreshFocus();
}

/** Clear the cast when a different scene is activated (decision 2026-11-24). Stage 6b (sync-primitives.md §16): the PAGE that
 *  activated the scene asks the writer (preUpdateScene runs only on the issuing page, F6 [K]), as the automatic VS does. Before,
 *  the writer's acting page reacted to the updateScene it saw: when that page was frozen or crashed at that moment the clear
 *  was lost (the sibling that took over never saw the event), and a thawed page that had lost the role skipped it too. Now the
 *  request is an rpc to the writer page (the library takes it over when that page dies mid-way) and runs exactly once. */
const activatedHere = new Set();
function onPreUpdateScene(scene, changes) {
  if (changes?.active === true && scene?.id) activatedHere.add(scene.id);
}
function onUpdateScene(scene, changes) {
  if (changes.active !== true) return;
  if (!activatedHere.delete(scene.id) || !game.user.isGM) return;
  stageOp({ type: "clear" }).catch((e) => console.warn(`${MODULE_ID} | clear on scene change`, e));
}

/**
 * Entry data for a Token / TokenDocument / Actor / UUID. Snapshots name and image (secret identity: token name).
 * The image is an expression of the base actor's set (scripts/expr/art.mjs; a v1 flag reads as one "neutral"): the
 * one this character showed when it was last taken down (slot memory, phase 1a), else the set's default.
 */
async function entryFor(target, state = null) {
  let doc = typeof target === "string" ? await fromUuid(target) : target;
  if (doc?.document) doc = doc.document; // placeable Token -> TokenDocument
  let token = null, actor = null;
  if (doc instanceof foundry.documents.TokenDocument) { token = doc; actor = doc.actor; }
  else if (doc instanceof foundry.documents.Actor) { actor = doc; token = doc.token ?? null; }
  if (!actor) throw new Error("notActor");
  const base = token ? (token.baseActor ?? actor) : actor;
  const art = artOf(base);
  const name = art.displayName || token?.name || actor.prototypeToken?.name || actor.name;
  const e = { actorUuid: base.uuid, tokenUuid: token?.uuid ?? "", name };
  const remembered = state ? rememberedEmotion(state, e) : "";
  let look = resolveExpression(art, remembered || null);
  if (look.error && remembered) look = resolveExpression(art, null); // that expression was removed meanwhile
  if (look.error) return { ...e, img: actor.img || token?.texture?.src || "", depth: "", emotion: "" };
  return { ...e, img: look.img, depth: look.depth, emotion: look.key };
}

function buildApi() {
  return {
    apiVersion: 1,
    /** Stage a token / actor / UUID (or update it in place when already on stage). Resolves {id, updated}. */
    // a bust already standing keeps its expression; only what the caller names in opts.entry replaces it
    show: async (target, opts = {}) => stageOp({ type: "show", entry: { ...(await entryFor(target, readStage())), ...opts.entry },
      at: opts.at, explicit: Object.keys(opts.entry ?? {}) }),
    hide: (id) => stageOp({ type: "hide", id }),
    clear: () => stageOp({ type: "clear" }),
    reorder: (order) => stageOp({ type: "reorder", order }),
    set: (id, patch) => stageOp({ type: "set", id, patch }),
    /** Switch a staged bust's expression (entry id / token / actor / UUID; key null = default). GM, or a player for
     *  their own character when the world setting allows it. Rejects noEntry / noActor / noSet / noKey / notOwner... */
    setExpression,
    setEmotion: setExpression, // phase 0 name: it only stored text nobody read; now the same as setExpression
    /** [{key, label, img, depth, isDefault, active}] of a staged bust. */
    listExpressions,
    /** GM: the expressions workshop of an actor (generate the anchor + expressions through moinens-ai-gen). */
    openWorkshop,
    pin: (id = null) => stageOp({ type: "pin", id }),
    combatView: (view) => stageOp({ type: "combatView", view }),
    COMBAT_VIEWS,
    getState: () => readStage(),
    /** apiVersion 3 (stage-highlight.mjs; Moinen's Hover Portraits): local, nothing written. has(target): the character
     *  (Token / TokenDocument / Actor) stands on the stage visible on THIS screen; highlight(target, on, {color}): a soft
     *  outline round that bust (one at a time), returns whether one is lit; clear(): all off. */
    stage: { has: (target) => onStage(target), highlight: (target, on = true, opts = {}) => highlight(target, on, opts), clear: () => clearHighlights() },
    /** Entry id standing for this token/actor, or null. */
    find: async (target) => findSame(readStage(), await entryFor(target))?.id ?? null,
    /** The entry in focus now (pin > voice > chat), or null. */
    focus: () => { const s = readStage(); return focus.last ? s.entries[focus.last] ?? null : null; },
    /** Voice input (phase 2b, Discord bot): the entry id speaking now, or null. */
    setVoice: (id) => { focus.voice = id ?? null; refreshFocus(); },
    writer: () => stageWriter(),
    /** Chat "speak as" of THIS page (dev/chat-speak-as.md): what the stage's own manual controls call. */
    chatSpeakAs: { activate: activateSpeaker, release: releaseSpeaker, current: chatSpeakingAs },
    /** Dev / measurement handles for the console (cleanup TH-15/19): async, each loads its file on first use. Not a stable API. */
    dev: {
      preloadStats: async () => (await import("./expr/preload.mjs")).preloadStats(),
      clearPreload: async () => (await import("./expr/preload.mjs")).clearPreload(),
      nameAheadCheck: async (args) => (await import("./spectacle/intro-v-collage.mjs")).nameAheadCheck(args),
      logoDebug: async () => (await import("./spectacle/logo-intro.mjs")).logoDebug(),
      standWarmStats: async () => (await import("./spectacle/stand-warm.mjs")).standWarmStats(),
      cacheStats: async () => (await import("./spectacle/player.mjs")).cacheStats(),
      /** WebP migration (D264): the stored report (+ the old PNGs that may be removed), a run now ({dryRun: true} lists only). */
      webpReport: async () => (await import("./expr/webp-migrate.mjs")).webpReport(),
      webpMigrate: async (opts = {}) => (await import("./expr/webp-migrate.mjs")).runWebpMigration({ force: true, ...opts })
    }
  };
}

Hooks.once("init", () => {
  registerSync(); // moinen-sync: one page of the writer user acts on queries and start-up work (bughunt r4)
  registerSettings();
  registerChatSpeak();
  registerWriter();
  registerExpressions({ find: async (target) => findSame(readStage(), await entryFor(target))?.id ?? null });
  focus.chat.decayMs = (game.settings.get(MODULE_ID, "focusDecay") ?? 20) * 1000;
  game.modules.get(MODULE_ID).api = Object.assign(buildApi(), spectacleApi()); // apiVersion 3 (spectacleApi wins): + api.stage, api.intro.colorsOf, api.colors; 2: + api.vs / api.intro / api.spectacle
  registerStage();
  registerHighlight();
  registerControls();
  registerVoice();
  registerGeneration();
  registerWebpMigration();
  registerWorkshop();
  registerSpectacle();
});

Hooks.once("ready", () => {
  Hooks.on("createChatMessage", onChatMessage);
  Hooks.on("preUpdateScene", onPreUpdateScene);
  Hooks.on("updateScene", onUpdateScene);
  followOtherTabs(); // a client setting changed in another tab of this browser runs its onChange here too (S9, stage 6b)
  seedFromLog();
  Hooks.callAll(`${HOOK}.ready`, game.modules.get(MODULE_ID).api);
});
