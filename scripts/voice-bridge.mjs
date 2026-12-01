// Discord voice focus, part of voice.mjs (cleanup TH-18): the connection to the bot (ws://127.0.0.1) on the acting writer page.
import { MODULE_ID } from "./constants.mjs";
import { backoffMs, cleanMembers } from "./voice-core.mjs";
import { setting, MIN_SECRET, amWriter, bridge, HOOK, activity, DEFAULT_PORT, log } from "./voice.mjs";
import { t } from "./voice-config.mjs";
import { recompute } from "./voice-sync.mjs";
import { confirmPage } from "./th-sync.mjs";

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
  // FENCE (stage 6b, sync-primitives.md §16): the bridge runs on ONE page of the table. A page that was frozen (a tablet in a
  // pocket, a throttled tab) still thinks it is the writer page until its siblings' "gone" reaches it; the round trip asks them
  // now. Not confirmed while this page still should connect (cut off, a sibling silent for three rounds): try again later.
  if (!(await confirmPage())) {
    if (seq !== bridge.seq || bridge.ws) return;
    if (shouldConnect()) retry(); else setStatus("off");
    return;
  }
  if (seq !== bridge.seq || !shouldConnect() || bridge.ws) return;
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

// shared with the other parts of the voice.mjs split (cleanup TH-18)
export { restart, syncConnection };
