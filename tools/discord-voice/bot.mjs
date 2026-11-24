// Discord voice bridge for Moinen's Talking Heads. Runs on the GM's PC.
// Joins one voice channel self-muted (NOT deafened, or Discord sends no audio and nobody "speaks"), listens to the
// receiver's speaking start/end per Discord user and forwards only those events to the GM's Foundry tab over a
// WebSocket on 127.0.0.1. It never subscribes to audio streams: packets are decrypted by @discordjs/voice to detect
// speech and then dropped. Nothing is recorded or stored.
// Protocol and all decisions that can be tested live in protocol.mjs (dev/test-voice.mjs).
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join as joinPath } from "node:path";
import {
  parseConfig, makeSecret, Roster, SpeakingSet, ClientGate, msg, rejoinDelay, MAX_CLIENTS, MAX_MESSAGE, CLOSE
} from "./protocol.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const stamp = () => new Date().toTimeString().slice(0, 8);
const log = (...a) => console.log(stamp(), ...a);
const warn = (...a) => console.warn(stamp(), ...a);

if (process.argv.includes("--secret")) {
  console.log(makeSecret(randomBytes(24)));
  process.exit(0);
}

const envFile = joinPath(here, ".env");
if (!existsSync(envFile)) {
  console.error("Brak pliku .env (skopiuj .env.example do .env i uzupełnij). Missing .env.");
  process.exit(1);
}
process.loadEnvFile(envFile);
let cfg;
try { cfg = parseConfig(process.env); }
catch (e) { console.error(`Błędna konfiguracja .env: ${e.message}`); process.exit(1); }

const { Client, Events, GatewayIntentBits } = await import("discord.js");
const { joinVoiceChannel, entersState, VoiceConnectionStatus } = await import("@discordjs/voice");
const { WebSocketServer } = await import("ws");

const roster = new Roster();
const speaking = new SpeakingSet();
let discordState = "connecting";

// ---------------------------------------------------------------- WebSocket server (127.0.0.1 only)
const clients = new Map(); // ws -> ClientGate
const wss = new WebSocketServer({ host: "127.0.0.1", port: cfg.port, maxPayload: MAX_MESSAGE });

wss.on("listening", () => log(`WebSocket: ws://127.0.0.1:${cfg.port}`));
wss.on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${cfg.port} jest zajęty (czy bot już działa?).` : `WebSocket: ${e.message}`);
  process.exit(1);
});

wss.on("connection", (ws) => {
  if (clients.size >= MAX_CLIENTS) { ws.close(CLOSE.FULL, "too many clients"); return; }
  const gate = new ClientGate({ secret: cfg.secret, now: Date.now() });
  clients.set(ws, gate);
  ws.on("message", (data, isBinary) => {
    if (isBinary) { ws.close(CLOSE.BAD_MESSAGE, "text only"); return; }
    const r = gate.onMessage(data, Date.now());
    if (r?.action === "close") { if (r.code === CLOSE.BAD_SECRET) warn("Foundry: zły sekret, rozłączam."); ws.close(r.code, r.reason); }
    else if (r?.action === "authed") {
      log(`Foundry połączone (klientów: ${authedCount()}).`);
      ws.send(msg.hello(roster.list(), discordState));
      for (const id of speaking.list()) ws.send(msg.speaking(id, true));
    }
  });
  ws.on("close", () => { const was = clients.get(ws)?.authed; clients.delete(ws); if (was) log("Foundry rozłączone."); });
  ws.on("error", () => {});
});

const authedCount = () => [...clients.values()].filter((g) => g.authed).length;
function broadcast(frame) {
  for (const [ws, gate] of clients) if (gate.authed && ws.readyState === 1) ws.send(frame);
}
setInterval(() => {
  const now = Date.now();
  for (const [ws, gate] of clients) {
    const r = gate.tick(now);
    if (r?.action === "close") ws.close(r.code, r.reason);
    else if (r?.action === "ping" && ws.readyState === 1) ws.send(msg.ping());
  }
}, 1000).unref();

function setDiscordState(s) {
  if (s === discordState) return;
  discordState = s;
  broadcast(msg.state(s));
}

// ---------------------------------------------------------------- Discord
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates] });
let connection = null, rejoinTimer = null, rejoinAttempt = 0, shuttingDown = false;

const memberView = (m) => ({ id: m.id, name: m.displayName, avatar: m.displayAvatarURL({ size: 64, extension: "png" }) });

function loadRoster(channel) {
  roster.clear();
  for (const m of channel.members.values()) if (!m.user.bot) roster.set(memberView(m));
  broadcast(msg.members(roster.list()));
  log(`Na kanale „${channel.name}”: ${roster.list().map((m) => m.name).join(", ") || "nikogo"}.`);
}

function stopAllSpeaking() {
  for (const id of speaking.clear()) broadcast(msg.speaking(id, false));
}

function scheduleRejoin(why) {
  if (shuttingDown || rejoinTimer) return;
  const ms = rejoinDelay(rejoinAttempt++);
  warn(`Głos: ${why}; ponowna próba za ${Math.round(ms / 1000)} s.`);
  setDiscordState("down");
  rejoinTimer = setTimeout(() => { rejoinTimer = null; join(); }, ms);
}

async function join() {
  const guild = await client.guilds.fetch(cfg.guildId).catch(() => null);
  if (!guild) return scheduleRejoin("nie widzę serwera GUILD_ID (czy bot jest zaproszony?)");
  const channel = await guild.channels.fetch(cfg.channelId).catch(() => null);
  if (!channel?.isVoiceBased?.()) return scheduleRejoin("VOICE_CHANNEL_ID nie jest kanałem głosowym albo bot go nie widzi");
  loadRoster(channel);
  setDiscordState("connecting");
  connection?.destroy?.();
  const conn = connection = joinVoiceChannel({
    guildId: guild.id, channelId: channel.id, adapterCreator: guild.voiceAdapterCreator,
    selfDeaf: false, selfMute: true
  });

  // Speaking events only. We never call receiver.subscribe(), so no audio stream is ever created or kept.
  conn.receiver.speaking.on("start", (id) => { if (speaking.start(id)) broadcast(msg.speaking(id, true)); });
  conn.receiver.speaking.on("end", (id) => { if (speaking.end(id)) broadcast(msg.speaking(id, false)); });

  conn.on(VoiceConnectionStatus.Ready, () => {
    rejoinAttempt = 0;
    setDiscordState("ready");
    log("Głos: połączony, nasłuchuję (bez nagrywania).");
  });
  conn.on(VoiceConnectionStatus.Disconnected, async () => {
    stopAllSpeaking();
    setDiscordState("connecting");
    try {
      // Moved to another channel / short network drop: the library reconnects by itself.
      await Promise.race([
        entersState(conn, VoiceConnectionStatus.Signalling, 5000),
        entersState(conn, VoiceConnectionStatus.Connecting, 5000)
      ]);
    } catch {
      if (connection === conn) { conn.destroy(); connection = null; }
      scheduleRejoin("rozłączony z kanału");
    }
  });
  conn.on(VoiceConnectionStatus.Destroyed, () => { stopAllSpeaking(); if (connection === conn) connection = null; });
  conn.on("error", (e) => warn(`Głos: ${e.message}`));

  try { await entersState(conn, VoiceConnectionStatus.Ready, 30000); }
  catch {
    if (connection === conn) { conn.destroy(); connection = null; }
    scheduleRejoin("nie udało się wejść na kanał w 30 s (uprawnienia Connect / View Channel?)");
  }
}

client.on(Events.VoiceStateUpdate, (oldState, newState) => {
  if (newState.guild.id !== cfg.guildId) return;
  const member = newState.member ?? oldState.member;
  if (!member || member.user.bot) return;
  const was = oldState.channelId === cfg.channelId, is = newState.channelId === cfg.channelId;
  if (is) {
    const changed = roster.set(memberView(member));
    if (!was) log(`+ ${member.displayName}`);
    if (changed) broadcast(msg.members(roster.list()));
  } else if (was) {
    roster.remove(member.id);
    if (speaking.end(member.id)) broadcast(msg.speaking(member.id, false));
    log(`- ${member.displayName}`);
    broadcast(msg.members(roster.list()));
  }
});

client.on(Events.GuildMemberUpdate, (_old, member) => {
  if (roster.has(member.id) && roster.set(memberView(member))) broadcast(msg.members(roster.list()));
});

client.once(Events.ClientReady, (c) => { log(`Discord: zalogowano jako ${c.user.tag}.`); join(); });
client.on(Events.ShardDisconnect, () => { setDiscordState("down"); warn("Discord: utracono połączenie, discord.js wznawia samo."); });
client.on(Events.ShardResume, () => { log("Discord: wznowiono."); if (!connection) scheduleRejoin("brak połączenia głosowego po wznowieniu"); });
client.on(Events.Error, (e) => warn(`Discord: ${e.message}`));

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  log("Zamykam.");
  clearTimeout(rejoinTimer);
  try { connection?.destroy(); } catch {}
  for (const ws of clients.keys()) ws.close(1001, "bot stopping");
  wss.close();
  client.destroy().finally(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

client.login(cfg.token).catch((e) => {
  console.error(`Discord: logowanie nieudane (${e.code ?? e.message}). Sprawdź DISCORD_TOKEN.`);
  process.exit(1);
});
