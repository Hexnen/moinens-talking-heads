// Discord voice focus (proposal §3a). The bot in tools/discord-voice runs on the GM's PC and reports who talks on the
// Discord voice channel over ws://127.0.0.1. Only the stage writer's browser connects to it; that GM maps Discord
// speakers to stage entries and broadcasts the set of speaking entries over the module socket. Every client (the
// writer too) feeds the most recent speaker into the local focus (pin > voice > chat) and fires
// `moinensTalkingHeads.voice` with the full list so the stage can highlight several heads.
// Pure logic: voice-core.mjs (tested in Node). Bot protocol: tools/discord-voice/protocol.mjs.
import { MODULE_ID, setting as readSetting } from "./constants.mjs";
import { readStage } from "./writer.mjs";
import { actingTab, onTabsChanged, stageWriter, writerId, isWriterUser, onMessage, sendMessage } from "./th-sync.mjs";
import { VoiceActivity, voiceEntries, cleanVoiceIds, cleanMembers, cleanUserMap, sameIds, backoffMs } from "./voice-core.mjs";
import { esc, makeT } from "./util.mjs";
import { registerSettings, VoiceConfig, t } from "./voice-config.mjs";
import { restart, syncConnection } from "./voice-bridge.mjs";
import { actingHere, speakAs, mySpeakAs, onSocket, askSpeakAsIfNewWriter, onStageChanged, onUserConnected, checkActing } from "./voice-sync.mjs";
export { VoiceConfig } from "./voice-config.mjs";

const HOOK = "moinensTalkingHeads";
const DEFAULT_PORT = 47321;
const MIN_SECRET = 16;
const THROTTLE_MS = 100;   // at most ~10 broadcasts a second
const HOLD_MS = 300;       // a speaker stays lit this long after silence
const KEEPALIVE_MS = 5000; // the writer repeats a non-empty list (late joiners, lost packets)
const STALE_MS = 15000;    // receivers drop a non-empty list that was not repeated (writer gone)
const ENTRY_ID = /^[A-Za-z0-9_-]{1,40}$/;
const RECHECK_MS = 10000;  // a page of the writer user that does not act asks the tab election again this often

const bridge = { ws: null, status: "off", error: null, discord: null, members: [], attempt: 0, timer: null, perm: null, seq: 0, told: new Set() };
const activity = new VoiceActivity({ holdMs: HOLD_MS });
const speakAsByUser = new Map(); // on the writer: GM user id -> entry id chosen with "speak as" on THEIR client
const out = { ids: [], lastSent: 0, timer: null, hold: null, keepalive: null };
const recv = { ids: [], from: null, stale: null };
let isReady = false;

const setting = (k) => readSetting(k); // registered in init (registerSettings), before any read
const api = () => game.modules.get(MODULE_ID).api;
const amWriter = () => actingHere && isWriterUser();
const log = (...a) => console.info(`${MODULE_ID} | voice:`, ...a); // (re)connect notes: info level, not a plain log

// ------------------------------------------------------------------------------------------------ entry point

/** Called from module.mjs in init, after the API object exists. */
export function registerVoice() {
  registerSettings();
  const a = api();
  if (a) {
    a.speakAs = speakAs;
    a.voice = {
      /** "off" | "connecting" | "on" | "error" */
      status: () => bridge.status,
      /** null | "unreachable" | "lost" | "blocked" | "badSecret" | "noSecret" */
      error: () => bridge.error,
      /** Bot's Discord side: "ready" | "connecting" | "down" | null (no bot). */
      discord: () => bridge.discord,
      members: () => bridge.members.map((m) => ({ ...m })),
      /** Entry ids speaking now (most recent first), as this client received them. */
      speaking: () => [...recv.ids],
      speakAs,
      speakingAs: () => mySpeakAs,
      openConfig: () => new VoiceConfig().render({ force: true }),
      reconnect: () => { bridge.told.clear(); restart(); }
    };
  }
  Hooks.once("ready", () => {
    isReady = true;
    for (const t of ["voice", "speakAs", "speakAsAsk"]) onMessage(t, (body, { sender }) => onSocket({ ...body, t }, sender));
    askSpeakAsIfNewWriter();
    Hooks.on(`${HOOK}.stageChanged`, onStageChanged);
    Hooks.on("userConnected", onUserConnected);
    syncConnection();
    onTabsChanged(() => { if (isReady) checkActing(); });
    checkActing();
  });
}

// shared with the other parts of the voice.mjs split (cleanup TH-18)
export {
  isReady, DEFAULT_PORT, setting, bridge, HOOK, MIN_SECRET, amWriter, activity, log, speakAsByUser, out, THROTTLE_MS, KEEPALIVE_MS, recv,
  STALE_MS, api, ENTRY_ID, RECHECK_MS
};
