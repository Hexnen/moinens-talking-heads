// Chat "speak as": when THIS user picks a speaker by hand on the stage (GM: click / pin / "speak as" on the bar, the pin
// keys; a player: "speak as" on the bar of their own character's bust), the chat switches to the core "In Character"
// mode and plain typed text speaks as that character. Taking the speaker down brings the previous mode back. Per page,
// nothing goes over the network: core.messageMode is a client setting and the speaker is set on this page's own lines.
// Pure state: chat-speak-core.mjs. Decisions: dev/chat-speak-as.md.
//
// The speaker: core picks the controlled token, else the user's character. TH does not select tokens (no change of
// selection, vision or token HUD); the "chatMessage" hook sets the typed line's speaker to the entry instead, unless
// the line came with its own speaker or the user selected another token after picking the speaker.
import { MODULE_ID } from "./constants.mjs";
import { readStage } from "./writer.mjs";
import { parseUuid } from "./speaker.mjs";
import { ChatSpeakAs, sameSpeaker } from "./chat-speak-core.mjs";

export const SETTING = "chatSpeakAs";
const MEMORY = "chatSpeakAsState"; // hidden client setting: survives a reload (the mode TH set does too)
const HOOK = "moinensTalkingHeads";
const MODE = "messageMode";
const core = new ChatSpeakAs();

const enabled = () => { try { return !!game.settings.get(MODULE_ID, SETTING); } catch { return false; } };
const currentMode = () => game.settings.get("core", MODE);
const controlledIds = () => (canvas?.ready ? canvas.tokens.controlled.map((t) => t.document.id) : []);

const save = () => game.settings.set(MODULE_ID, MEMORY, core.toJSON()).catch(() => {});

function apply({ setMode }) {
  save();
  if (setMode && setMode !== currentMode()) {
    game.settings.set("core", MODE, setMode).catch((e) => console.warn(`${MODULE_ID} | chat speak as`, e));
  }
  Hooks.callAll(`${HOOK}.chatSpeakAs`, core.entry);
}

const docOf = (uuid) => (uuid ? fromUuidSync(uuid, { strict: false }) : null);

/** May this user speak as the entry: the GM always; a player who owns the base actor (and the token's own actor). */
export function canSpeakAs(entry) {
  if (!entry) return false;
  if (game.user.isGM) return true;
  const base = docOf(entry.actorUuid);
  if (!base?.testUserPermission?.(game.user, "OWNER")) return false;
  if (!entry.tokenUuid) return true;
  return !!docOf(entry.tokenUuid)?.actor?.testUserPermission?.(game.user, "OWNER");
}

/** Core speaker data for an entry: its own token when it has one, else its actor (core picks an active token). */
function entrySpeaker(entry) {
  const TokenDocument = foundry.documents.TokenDocument, Actor = foundry.documents.Actor;
  const token = docOf(entry.tokenUuid);
  if (token instanceof TokenDocument) return ChatMessage.implementation.getSpeaker({ token, alias: entry.name });
  const actor = docOf(entry.actorUuid);
  if (actor instanceof Actor) return ChatMessage.implementation.getSpeaker({ actor, alias: entry.name });
  return null;
}

function entryTokenIds(entry) {
  const ids = [];
  const own = parseUuid(entry.tokenUuid).token; if (own) ids.push(own);
  for (const t of docOf(entry.actorUuid)?.getActiveTokens?.(false, true) ?? []) ids.push(t.id);
  return ids;
}

/** The user picked this speaker by hand. */
export function activateSpeaker(id) {
  if (!enabled()) return;
  const entry = readStage().entries[id];
  if (!entry || !canSpeakAs(entry)) return;
  apply(core.activate(id, currentMode(), controlledIds()));
}

/** The user took this speaker down by hand (unpin, "speak as" off). Another active speaker is left alone. */
export function releaseSpeaker(id) {
  if (!core.active) return;
  apply(core.release(id, currentMode()));
}

/** Entry id this page's chat speaks as now, or null. */
export const chatSpeakingAs = () => core.entry;

function onChatMessage(_log, _message, chatData) {
  if (!core.active || !enabled() || !chatData) return;
  const entry = readStage().entries[core.entry];
  if (!entry) return;
  const isDefaultSpeaker = sameSpeaker(chatData.speaker, ChatMessage.implementation.getSpeaker());
  if (!core.shouldOverride({ isDefaultSpeaker, controlledIds: controlledIds(), entryTokenIds: entryTokenIds(entry) })) return;
  const speaker = entrySpeaker(entry);
  if (speaker) chatData.speaker = speaker;
}

export function registerChatSpeak() {
  game.settings.register(MODULE_ID, SETTING, {
    name: "MTH.Settings.ChatSpeakAs.Name", hint: "MTH.Settings.ChatSpeakAs.Hint",
    scope: "client", config: true, type: new foundry.data.fields.BooleanField({ initial: true }),
    onChange: (v) => { if (!v && core.active) apply(core.clear(currentMode())); }
  });
  // (the value read back from the setting: the hook hands over the stored document value)
  Hooks.on("clientSettingChanged", (key) => { if (key === `core.${MODE}`) { core.modeChanged(currentMode()); save(); } });
  game.settings.register(MODULE_ID, MEMORY, { scope: "client", config: false, type: Object, default: {} });
  Hooks.on("chatMessage", onChatMessage);
  Hooks.once("ready", () => {
    const was = game.settings.get(MODULE_ID, MEMORY);
    const stage = readStage();
    const kept = enabled() && core.restore(was, { exists: (id) => !!stage.entries[id] && canSpeakAs(stage.entries[id]), currentMode: currentMode() });
    if (!kept && was?.entry) {
      // the speaker left the stage while this page was closed: give back the mode TH had set
      const back = was.owned && currentMode() === "ic" && typeof was.prev === "string" && was.prev !== "ic" ? was.prev : null;
      apply({ setMode: back });
    } else if (kept) Hooks.callAll(`${HOOK}.chatSpeakAs`, core.entry);
  });
  Hooks.on(`${HOOK}.stageChanged`, (state) => { if (core.active && !state?.entries?.[core.entry]) apply(core.clear(currentMode())); });
}
