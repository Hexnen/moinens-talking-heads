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
let mySpeakAs = null;
const out = { ids: [], lastSent: 0, timer: null, hold: null, keepalive: null };
const recv = { ids: [], from: null, stale: null };
let isReady = false;

const setting = (k) => readSetting(k); // registered in init (registerSettings), before any read
const api = () => game.modules.get(MODULE_ID).api;
// The writer user may have several pages open (two tabs, two browsers): only its ACTING page (th-sync.mjs) runs the
// bot bridge, broadcasts and collects the GMs' "speak as" choices; two pages broadcasting different lists made the heads
// flicker for everyone (bughunt r5). False until the election has answered (checkActing).
let actingHere = false;
const amWriter = () => actingHere && isWriterUser();
const log = (...a) => console.info(`${MODULE_ID} | voice:`, ...a); // (re)connect notes: info level, not a plain log

// ------------------------------------------------------------------------------------------------ settings

function registerSettings() {
  const f = foundry.data.fields;
  const reconnect = () => { if (isReady) restart(); };
  game.settings.register(MODULE_ID, "voiceEnabled", {
    scope: "client", config: false, type: new f.BooleanField({ initial: false }), onChange: reconnect
  });
  game.settings.register(MODULE_ID, "voicePort", {
    scope: "client", config: false,
    type: new f.NumberField({ initial: DEFAULT_PORT, min: 1024, max: 65535, step: 1, integer: true }), onChange: reconnect
  });
  // A localhost shared secret between this browser and the bot; never the Discord token.
  game.settings.register(MODULE_ID, "voiceSecret", {
    scope: "client", config: false, type: new f.StringField({ initial: "", blank: true }), onChange: reconnect
  });
  game.settings.register(MODULE_ID, "discordUsers", {
    scope: "world", config: false, type: Object, default: {}, onChange: () => { if (isReady) recompute(); }
  });
  game.settings.registerMenu(MODULE_ID, "voiceConfig", {
    name: "MTH.Voice.Menu.Name", label: "MTH.Voice.Menu.Label", hint: "MTH.Voice.Menu.Hint",
    icon: "fa-brands fa-discord", type: VoiceConfig, restricted: true
  });
}

// ------------------------------------------------------------------------------------------------ bot connection

function shouldConnect() {
  return game.user.isGM && !!setting("voiceEnabled") && String(setting("voiceSecret") ?? "").length >= MIN_SECRET && amWriter();
}

function setStatus(status, error = null) {
  if (status === bridge.status && error === bridge.error) return;
  bridge.status = status; bridge.error = error;
  emitStatus();
}

function emitStatus() {
  Hooks.callAll(`${HOOK}.voiceStatus`, { status: bridge.status, error: bridge.error, discord: bridge.discord, members: bridge.members.map((m) => ({ ...m })) });
}

/** Tell the GM once per session (per reason); the console gets one line per reason too. */
function tellOnce(reason) {
  if (bridge.told.has(reason)) return;
  bridge.told.add(reason);
  const key = { blocked: "MTH.Voice.Notify.Blocked", badSecret: "MTH.Voice.Notify.BadSecret", unreachable: "MTH.Voice.Notify.Unreachable" }[reason];
  if (key && reason !== "unreachable") ui.notifications?.warn(game.i18n.localize(key));
  console.warn(`${MODULE_ID} | voice: ${game.i18n.localize(key ?? reason)}`);
}

/**
 * Chrome's Local Network Access: a public https page needs the "loopback-network" permission before it may open
 * ws://127.0.0.1 (mixed content is exempt for loopback IP literals). "granted" | "prompt" | "denied" | null (unknown).
 */
async function loopbackPermission() {
  try {
    if (!bridge.perm) {
      bridge.perm = await navigator.permissions.query({ name: "loopback-network" });
      bridge.perm.addEventListener("change", () => {
        if (bridge.perm.state === "denied") { closeSocket(); setStatus("error", "blocked"); return; }
        if (bridge.perm.state === "granted" && bridge.status !== "on") { bridge.attempt = 0; restart(); }
      });
    }
    return bridge.perm.state;
  } catch { return null; } // older browser / not Chromium / name unknown: just try
}

function closeSocket() {
  bridge.seq++; // cancels a connect() still waiting for the permission check
  const ws = bridge.ws;
  bridge.ws = null;
  if (ws) { ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null; try { ws.close(1000); } catch {} }
  clearTimeout(bridge.timer); bridge.timer = null;
  lostBot();
}

/** Bot gone: nobody is speaking, no members known. */
function lostBot() {
  bridge.members = []; bridge.discord = null;
  activity.clear();
  recompute();
}

function restart() { closeSocket(); bridge.attempt = 0; syncConnection(); }

/** Connect when this client should, disconnect when it should not (writer changed, disabled). */
function syncConnection() {
  if (!shouldConnect()) {
    if (bridge.ws || bridge.timer) closeSocket();
    const noSecret = game.user.isGM && setting("voiceEnabled") && String(setting("voiceSecret") ?? "").length < MIN_SECRET;
    setStatus(noSecret ? "error" : "off", noSecret ? "noSecret" : null);
    return;
  }
  if (!bridge.ws && !bridge.timer) connect();
}

function retry() {
  clearTimeout(bridge.timer);
  const ms = backoffMs(bridge.attempt++);
  bridge.timer = setTimeout(() => { bridge.timer = null; if (shouldConnect()) connect(); }, ms);
}

async function connect() {
  // Between retries the status stays "error" (unreachable / lost) so the stage bar does not blink.
  if (!(bridge.status === "error" && (bridge.error === "unreachable" || bridge.error === "lost"))) setStatus("connecting");
  const seq = ++bridge.seq;
  const perm = await loopbackPermission();
  if (seq !== bridge.seq || !shouldConnect() || bridge.ws) return;
  if (perm === "denied") { setStatus("error", "blocked"); tellOnce("blocked"); return; } // waits for the permission change event
  const port = Number(setting("voicePort")) || DEFAULT_PORT;
  let ws;
  try { ws = new WebSocket(`ws://127.0.0.1:${port}`); }
  catch { setStatus("error", "blocked"); tellOnce("blocked"); return; }
  bridge.ws = ws;
  let opened = false;
  ws.onopen = () => { opened = true; ws.send(JSON.stringify({ t: "auth", secret: String(setting("voiceSecret")) })); };
  ws.onmessage = (ev) => { if (bridge.ws === ws) onBotMessage(ws, ev.data); };
  ws.onerror = () => {}; // a close event always follows; the browser already logs the failed connection once
  ws.onclose = (ev) => {
    if (bridge.ws !== ws) return;
    bridge.ws = null;
    const wasOn = bridge.status === "on";
    lostBot();
    if (ev.code === 4003) { setStatus("error", "badSecret"); tellOnce("badSecret"); return; } // retry only after a settings change
    if (!shouldConnect()) { setStatus("off"); return; }
    if (wasOn) log("lost the bot, reconnecting");
    else if (!opened && bridge.perm?.state === "denied") { setStatus("error", "blocked"); tellOnce("blocked"); return; }
    else if (!opened) tellOnce("unreachable");
    setStatus("error", opened ? "lost" : "unreachable");
    retry();
  };
}

function onBotMessage(ws, data) {
  let m;
  try { m = JSON.parse(data); } catch { return; }
  if (!m || typeof m !== "object") return;
  const now = Date.now();
  switch (m.t) {
    case "hello":
      bridge.attempt = 0;
      bridge.members = cleanMembers(m.members);
      bridge.discord = typeof m.discord === "string" ? m.discord : null;
      bridge.told.delete("unreachable");
      activity.clear();
      log(`connected to the bot (${bridge.members.length} on the channel)`);
      bridge.status = "on"; bridge.error = null;
      emitStatus();
      recompute();
      break;
    case "members": {
      bridge.members = cleanMembers(m.members);
      const present = new Set(bridge.members.map((x) => x.id));
      for (const id of activity.active(now)) if (!present.has(id)) activity.drop(id);
      emitStatus();
      recompute();
      break;
    }
    case "state":
      bridge.discord = typeof m.discord === "string" ? m.discord : null;
      if (bridge.discord !== "ready") activity.clear();
      emitStatus();
      recompute();
      break;
    case "speaking":
      if (typeof m.id !== "string") return;
      if (m.on) activity.start(m.id, now); else activity.end(m.id, now);
      recompute();
      break;
    case "ping":
      if (ws.readyState === WebSocket.OPEN) ws.send('{"t":"pong"}');
      break;
  }
}

// ------------------------------------------------------------------------------------------------ writer: map + broadcast

function mapContext() {
  return {
    map: cleanUserMap(setting("discordUsers")),
    user: (uid) => {
      const u = game.users.get(uid);
      return u ? { isGM: u.isGM, characterUuid: u.character?.uuid ?? null } : null;
    },
    speakAs: (uid) => (uid === game.user.id ? mySpeakAs : speakAsByUser.get(uid) ?? null),
    state: readStage()
  };
}

/** Writer only: speaking Discord users -> entry ids; broadcast when the list changes (throttled). */
function recompute() {
  if (!isReady) return;
  clearTimeout(out.hold); out.hold = null;
  if (!amWriter()) { stopBroadcast(); return; }
  const now = Date.now();
  const ids = bridge.status === "on" ? voiceEntries(activity.active(now), mapContext()) : [];
  const next = activity.nextChangeAt();
  if (next !== null) out.hold = setTimeout(recompute, Math.max(10, next - now + 5));
  if (sameIds(ids, out.ids)) return;
  out.ids = ids;
  if (out.timer) return; // the pending send carries the newest list
  out.timer = setTimeout(() => { out.timer = null; send(); }, Math.max(0, out.lastSent + THROTTLE_MS - now));
}

function send() {
  if (!amWriter()) { stopBroadcast(); return; } // the role moved while a send / keepalive was pending (wave-2 M2)
  out.lastSent = Date.now();
  const ids = [...out.ids];
  sendMessage("voice", { ids });
  applyVoice(ids, game.user.id);
  clearTimeout(out.keepalive); out.keepalive = null;
  if (ids.length) out.keepalive = setTimeout(send, KEEPALIVE_MS);
}

/**
 * This client is not (or no longer) the stage writer: nothing of its own may go out any more (wave-2 M2: a GM who lost
 * the role kept re-sending its last list every 5 s, forever). Pending send and keepalive are dropped; a list it was
 * still broadcasting is closed with ONE empty list (receivers accept that from the sender whose list they show), and
 * its own copy is cleared, so the new writer's list (or none) takes over.
 */
function stopBroadcast() {
  clearTimeout(out.timer); out.timer = null;
  clearTimeout(out.keepalive); out.keepalive = null;
  if (!out.ids.length) return;
  out.ids = [];
  sendMessage("voice", { ids: [] });
  if (recv.from === game.user.id) applyVoice([], null);
}

// ------------------------------------------------------------------------------------------------ every client: apply

function applyVoice(ids, from) {
  recv.from = from;
  clearTimeout(recv.stale); recv.stale = null;
  if (ids.length) recv.stale = setTimeout(() => applyVoice([], null), STALE_MS);
  if (sameIds(ids, recv.ids)) return;
  recv.ids = ids;
  api()?.setVoice(ids[0] ?? null);
  Hooks.callAll(`${HOOK}.voice`, [...ids]);
  markSpeaking();
}

/** `is-speaking` on every speaking head (styling belongs to the stage CSS). */
function markSpeaking() {
  const on = new Set(recv.ids);
  for (const el of document.querySelectorAll("#mth-stage [data-entry]")) el.classList.toggle("is-speaking", on.has(el.dataset.entry));
}

function onSocket(payload, senderId) {
  if (!payload || typeof payload !== "object") return;
  const sender = game.users.get(senderId);
  if (payload.t === "voice") {
    if (!sender?.isGM) return; // sender comes from the server, never from the payload
    const ids = cleanVoiceIds(payload);
    // only the stage writer's list counts; a GM that lost the role may still close the list it was showing (M2)
    if (senderId !== writerId() && !(ids.length === 0 && senderId === recv.from)) return;
    applyVoice(ids, senderId);
  } else if (payload.t === "speakAs") {
    if (senderId === game.user.id) { adoptSpeakAs(payload.id); return; } // another page of this user (bughunt r5)
    if (!sender?.isGM || !amWriter()) return;
    speakAsByUser.set(senderId, typeof payload.id === "string" && ENTRY_ID.test(payload.id) ? payload.id : null);
    recompute();
  } else if (payload.t === "speakAsAsk") {
    // a (new) writer collects the choices it may have missed while it was still loading (bughunt r4)
    if (!sender?.isGM || !game.user.isGM || amWriter() || senderId !== writerId() || !mySpeakAs) return;
    sendMessage("speakAs", { id: mySpeakAs });
  }
}

/**
 * Writer: ask every GM for its "speak as" choice when this client becomes the writer (at ready, or when the role moves
 * here). A choice another GM re-sent on the userConnected edge reaches a reloading writer before its socket listener
 * exists (it is added at ready) and was lost for good; the ask comes from the writer once it listens (bughunt r4).
 */
let wasWriter = false;
function askSpeakAsIfNewWriter() {
  const now = amWriter();
  if (now && !wasWriter) sendMessage("speakAsAsk", {});
  wasWriter = now;
}

// ------------------------------------------------------------------------------------------------ speak as

/** GM: who the GM's own Discord voice speaks as (entry id), or null for the narrator (no focus). One choice per user:
 *  it also goes to this user's other pages (the acting one may be another page: bughunt r5). */
function speakAs(id = null) {
  if (!game.user.isGM) throw new Error("notPermitted");
  const next = typeof id === "string" && readStage().entries[id] ? id : null;
  if (next === mySpeakAs) return next;
  mySpeakAs = next;
  if (amWriter()) recompute();
  sendMessage("speakAs", { id: next }); // the writer, and this user's other pages
  Hooks.callAll(`${HOOK}.speakAs`, next);
  return next;
}

/** A choice made on another page of this user. */
function adoptSpeakAs(id) {
  if (!game.user.isGM) return;
  const next = typeof id === "string" && ENTRY_ID.test(id) && readStage().entries[id] ? id : null;
  if (next === mySpeakAs) return;
  mySpeakAs = next;
  if (amWriter()) recompute();
  Hooks.callAll(`${HOOK}.speakAs`, next);
}

// ------------------------------------------------------------------------------------------------ acting page

let checking = null, checkAgain = false, recheck = null;
/** Ask the tab election whether this page acts for its user; on a change, connect / disconnect and broadcast or stop. */
function checkActing() {
  if (checking) { checkAgain = true; return checking; }
  clearTimeout(recheck); recheck = null;
  checking = actingTab().catch(() => false).then((yes) => {
    checking = null;
    if (yes !== actingHere) {
      actingHere = yes;
      askSpeakAsIfNewWriter();
      syncConnection();
      recompute();
    }
    // a sibling page that closed without a word is only found by asking again (the election pings it then)
    if (!yes && game.user.isGM && isWriterUser()) recheck = setTimeout(checkActing, RECHECK_MS);
    if (checkAgain) { checkAgain = false; checkActing(); }
  });
  return checking;
}

// ------------------------------------------------------------------------------------------------ hooks

function onStageChanged(state) {
  if (mySpeakAs && !state.entries[mySpeakAs]) speakAs(null);
  for (const [uid, id] of speakAsByUser) if (id && !state.entries[id]) speakAsByUser.set(uid, null);
  recompute();
  requestAnimationFrame(markSpeaking); // after the stage re-rendered its heads
}

function onUserConnected(user, connected) {
  if (!connected && user.id === recv.from) applyVoice([], null);
  if (!actingHere) checkActing(); // the writer role may have come to this user
  askSpeakAsIfNewWriter();
  syncConnection();
  if (amWriter()) {
    if (!connected) speakAsByUser.delete(user.id);
    else if (out.ids.length) { clearTimeout(out.keepalive); send(); } // late joiner gets the current list now
    recompute();
  } else if (game.user.isGM && mySpeakAs) {
    sendMessage("speakAs", { id: mySpeakAs }); // the writer may have changed
  }
}

// ------------------------------------------------------------------------------------------------ config dialog

const { ApplicationV2 } = foundry.applications.api;
const t = makeT("");

export class VoiceConfig extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "mth-voice-config",
    tag: "form",
    // standard-form (layout pass 2026-11-26): labels beside their fields and the footer buttons in one row, as in core forms
    classes: ["mth-voice-config", "standard-form"],
    window: { title: "MTH.Voice.Config.Title", icon: "fa-brands fa-discord", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: VoiceConfig.#onSubmit, closeOnSubmit: true },
    actions: { reconnect: VoiceConfig.#onReconnect }
  };

  #draft = {};
  #hook = null;

  // one window: the scene-control tool and the settings menu both do `new VoiceConfig()`; a second instance with the same
  // id would push the open one out of the DOM while it stays rendered, its hook live for the session (bughunt r3)
  constructor(options) {
    const open = foundry.applications.instances?.get(VoiceConfig.DEFAULT_OPTIONS.id);
    if (open instanceof VoiceConfig && open.rendered) return open;
    super(options);
  }

  async _prepareContext() {
    const saved = cleanUserMap(setting("discordUsers"));
    const members = bridge.members.map((m) => ({ ...m, present: true }));
    for (const id of Object.keys(saved)) if (!members.some((m) => m.id === id)) members.push({ id, name: id, present: false });
    const writer = stageWriter();
    return {
      status: bridge.status, error: bridge.error, discord: bridge.discord,
      enabled: this.#draft.enabled ?? !!setting("voiceEnabled"),
      port: this.#draft.port ?? (Number(setting("voicePort")) || DEFAULT_PORT),
      secret: this.#draft.secret ?? String(setting("voiceSecret") ?? ""),
      members: members.map((m) => ({ ...m, user: this.#draft[`map-${m.id}`] ?? saved[m.id] ?? "" })),
      users: game.users.contents.map((u) => ({ id: u.id, name: u.name, gm: u.isGM })),
      notWriter: writer && writer.id !== game.user.id ? writer.name : null
    };
  }

  async _renderHTML(c) {
    const statusText = t(`MTH.Voice.Status.${c.status}`) + (c.error ? ` (${t(`MTH.Voice.Error.${c.error}`)})` : "")
      + (c.status === "on" && c.discord ? ` · ${t(`MTH.Voice.Discord.${c.discord}`)}` : "");
    const userOpts = (sel) => [`<option value="">${esc(t("MTH.Voice.Members.None"))}</option>`]
      .concat(c.users.map((u) => `<option value="${esc(u.id)}"${u.id === sel ? " selected" : ""}>${esc(u.name)}${u.gm ? ` (${esc(t("MTH.Voice.Members.GM"))})` : ""}</option>`))
      .join("");
    const rows = c.members.map((m) => `
      <div class="form-group">
        <label>${m.avatar ? `<img src="${esc(m.avatar)}" alt="" width="24" height="24" style="border-radius:50%;vertical-align:middle;margin-right:6px;border:none">` : ""}${esc(m.name)}${m.present ? "" : ` <em>${esc(t("MTH.Voice.Members.Absent"))}</em>`}</label>
        <div class="form-fields"><select name="map-${esc(m.id)}">${userOpts(m.user)}</select></div>
      </div>`).join("");
    const html = `
      <p class="mth-voice-status"><strong>${esc(t("MTH.Voice.Config.Status"))}:</strong> ${esc(statusText)}</p>
      ${c.notWriter ? `<p class="notification warning">${esc(t("MTH.Voice.Config.NotWriter", { name: c.notWriter }))}</p>` : ""}
      <fieldset>
        <legend>${esc(t("MTH.Voice.Config.Connection"))}</legend>
        <div class="form-group">
          <label>${esc(t("MTH.Voice.Enabled.Name"))}</label>
          <div class="form-fields"><input type="checkbox" name="enabled"${c.enabled ? " checked" : ""}></div>
          <p class="hint">${esc(t("MTH.Voice.Enabled.Hint"))}</p>
        </div>
        <div class="form-group">
          <label>${esc(t("MTH.Voice.Port.Name"))}</label>
          <div class="form-fields"><input type="number" name="port" min="1024" max="65535" step="1" value="${esc(c.port)}"></div>
        </div>
        <div class="form-group">
          <label>${esc(t("MTH.Voice.Secret.Name"))}</label>
          <div class="form-fields"><input type="password" name="secret" autocomplete="off" value="${esc(c.secret)}"></div>
          <p class="hint">${esc(t("MTH.Voice.Secret.Hint"))}</p>
        </div>
      </fieldset>
      <fieldset>
        <legend>${esc(t("MTH.Voice.Members.Title"))}</legend>
        <p class="hint">${esc(t("MTH.Voice.Members.Hint"))}</p>
        ${rows || `<p class="hint">${esc(t("MTH.Voice.Members.Empty"))}</p>`}
      </fieldset>
      <footer class="form-footer">
        <button type="button" data-action="reconnect"><i class="fa-solid fa-rotate"></i> ${esc(t("MTH.Voice.Config.Reconnect"))}</button>
        <button type="submit"><i class="fa-solid fa-floppy-disk"></i> ${esc(t("MTH.Voice.Config.Save"))}</button>
      </footer>`;
    const div = document.createElement("div");
    div.innerHTML = html;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(...result.childNodes); }

  _onRender(context, options) {
    super._onRender?.(context, options);
    if (!options.isFirstRender) return; // the <form> element survives re-renders: listen once
    // Keep unsaved edits when a live status / member update re-renders the dialog.
    this.element.addEventListener("change", (ev) => {
      const el = ev.target;
      if (!el?.name) return;
      this.#draft[el.name] = el.type === "checkbox" ? el.checked : el.value;
    });
    this.#hook = Hooks.on(`${HOOK}.voiceStatus`, () => { if (this.rendered) this.render(); });
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.#hook !== null) Hooks.off(`${HOOK}.voiceStatus`, this.#hook);
    this.#hook = null; this.#draft = {};
  }

  static async #onSubmit(event, form) {
    const map = cleanUserMap(setting("discordUsers"));
    for (const sel of form.querySelectorAll('select[name^="map-"]')) {
      const id = sel.name.slice(4);
      if (sel.value) map[id] = sel.value; else delete map[id];
    }
    await game.settings.set(MODULE_ID, "discordUsers", cleanUserMap(map));
    const port = Math.round(Number(form.elements.port.value)) || DEFAULT_PORT;
    await game.settings.set(MODULE_ID, "voicePort", Math.min(65535, Math.max(1024, port)));
    await game.settings.set(MODULE_ID, "voiceSecret", String(form.elements.secret.value ?? "").trim());
    await game.settings.set(MODULE_ID, "voiceEnabled", !!form.elements.enabled.checked);
  }

  static #onReconnect() { bridge.told.clear(); restart(); }
}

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
