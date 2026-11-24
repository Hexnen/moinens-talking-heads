// Discord voice bridge: the pure part (no dependencies, no I/O). Tested by dev/test-voice.mjs.
// The bot (bot.mjs) is a thin layer that feeds Discord and WebSocket events into these helpers.
//
// Wire protocol (JSON text frames over ws://127.0.0.1:<port>):
//   client -> bot  {t:"auth", secret}      first message, within AUTH_TIMEOUT_MS, else the socket is closed
//   client -> bot  {t:"pong"}              answer to every ping
//   bot -> client  {t:"hello", members:[{id,name,avatar?}], discord}   after a good auth
//   bot -> client  {t:"members", members:[...]}                         someone joined / left the channel
//   bot -> client  {t:"speaking", id, on}                               a Discord user started / stopped talking
//   bot -> client  {t:"state", discord}                                 "ready" | "connecting" | "down"
//   bot -> client  {t:"ping"}                                           heartbeat, every PING_MS
// Close codes: 4001 auth timeout, 4002 bad first message, 4003 wrong secret, 4004 heartbeat lost, 4005 too many clients.

export const DEFAULT_PORT = 47321;
export const AUTH_TIMEOUT_MS = 3000;
export const PING_MS = 15000;
export const PONG_TIMEOUT_MS = 45000;
export const MAX_CLIENTS = 4;
export const MAX_MESSAGE = 4096;
export const MIN_SECRET = 16;
export const CLOSE = Object.freeze({ AUTH_TIMEOUT: 4001, BAD_MESSAGE: 4002, BAD_SECRET: 4003, NO_PONG: 4004, FULL: 4005 });
export const DISCORD_STATES = Object.freeze(["ready", "connecting", "down"]);

/** Discord ids are snowflakes: 17-20 digits. */
export const isSnowflake = (v) => typeof v === "string" && /^\d{17,20}$/.test(v);

/**
 * Validate the .env values. Returns {token, guildId, channelId, port, secret}; throws one Error listing every problem
 * (names only, never the values).
 */
export function parseConfig(env = {}) {
  const problems = [];
  const s = (k) => (typeof env[k] === "string" ? env[k].trim() : "");
  const token = s("DISCORD_TOKEN"), guildId = s("GUILD_ID"), channelId = s("VOICE_CHANNEL_ID"), secret = s("WS_SECRET");
  const portRaw = s("WS_PORT");
  const port = portRaw ? Number(portRaw) : DEFAULT_PORT;
  if (!token || token.length < 30) problems.push("DISCORD_TOKEN is missing or too short");
  if (!isSnowflake(guildId)) problems.push("GUILD_ID must be a Discord id (17-20 digits)");
  if (!isSnowflake(channelId)) problems.push("VOICE_CHANNEL_ID must be a Discord id (17-20 digits)");
  if (!Number.isInteger(port) || port < 1024 || port > 65535) problems.push("WS_PORT must be a whole number 1024-65535");
  if (secret.length < MIN_SECRET) problems.push(`WS_SECRET must have at least ${MIN_SECRET} characters`);
  if (problems.length) throw new Error(problems.join("; "));
  return { token, guildId, channelId, port, secret };
}

/** A random secret from the given bytes (crypto.randomBytes in the bot): URL-safe, one char (6 bits) per byte. */
export function makeSecret(bytes) {
  const abc = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "";
  for (const b of bytes) out += abc[b & 63];
  return out;
}

/** Constant-time string compare (length leaks, content does not). */
export function secretMatches(given, secret) {
  if (typeof given !== "string" || typeof secret !== "string" || !secret) return false;
  let diff = given.length ^ secret.length;
  for (let i = 0; i < secret.length; i++) diff |= (given.charCodeAt(i % (given.length || 1)) || 0) ^ secret.charCodeAt(i);
  return diff === 0;
}

/** One incoming frame -> plain object with a string `t`, or null (too big, not JSON, not an object). */
export function parseMessage(raw) {
  const text = typeof raw === "string" ? raw : raw?.toString?.("utf8");
  if (typeof text !== "string" || !text || text.length > MAX_MESSAGE) return null;
  try {
    const m = JSON.parse(text);
    return m && typeof m === "object" && !Array.isArray(m) && typeof m.t === "string" ? m : null;
  } catch { return null; }
}

const clip = (v, n) => (typeof v === "string" ? v.slice(0, n) : "");

/** A member as sent to Foundry: {id, name, avatar?}. Null for anything without a valid id. */
export function cleanMember(m) {
  if (!m || !isSnowflake(m.id)) return null;
  const out = { id: m.id, name: clip(m.name, 80) || m.id };
  const avatar = clip(m.avatar, 400);
  if (/^https:\/\//.test(avatar)) out.avatar = avatar;
  return out;
}

/** People on the voice channel (bots excluded by the caller). */
export class Roster {
  #map = new Map();
  /** Add or update; true when something visible changed. */
  set(member) {
    const m = cleanMember(member);
    if (!m) return false;
    const old = this.#map.get(m.id);
    if (old && old.name === m.name && old.avatar === m.avatar) return false;
    this.#map.set(m.id, m);
    return true;
  }
  remove(id) { return this.#map.delete(id); }
  has(id) { return this.#map.has(id); }
  clear() { const had = this.#map.size > 0; this.#map.clear(); return had; }
  list() { return [...this.#map.values()].sort((a, b) => a.name.localeCompare(b.name)); }
}

/** Who is talking now. start/end return true only on a real change, so duplicates never reach the clients. */
export class SpeakingSet {
  #on = new Set();
  start(id) { if (!isSnowflake(id) || this.#on.has(id)) return false; this.#on.add(id); return true; }
  end(id) { return this.#on.delete(id); }
  /** Everyone off (voice connection lost); returns the ids that were on. */
  clear() { const ids = [...this.#on]; this.#on.clear(); return ids; }
  list() { return [...this.#on]; }
}

/** Outgoing frames. */
export const msg = {
  hello: (members, discord) => JSON.stringify({ t: "hello", members, discord }),
  members: (members) => JSON.stringify({ t: "members", members }),
  speaking: (id, on) => JSON.stringify({ t: "speaking", id, on: !!on }),
  state: (discord) => JSON.stringify({ t: "state", discord }),
  ping: () => JSON.stringify({ t: "ping" })
};

/**
 * One WebSocket client's life: auth deadline, then heartbeat. No timers inside: the bot calls onMessage() for every
 * frame and tick(now) every second, and carries out the returned action.
 * Actions: {action:"authed"} | {action:"close", code, reason} | {action:"ping"} | null (nothing to do).
 */
export class ClientGate {
  constructor({ secret, now }) {
    this.secret = secret; this.openedAt = now; this.authed = false; this.lastPong = now; this.lastPing = now;
  }

  onMessage(raw, now) {
    const m = parseMessage(raw);
    if (!this.authed) {
      if (!m || m.t !== "auth") return { action: "close", code: CLOSE.BAD_MESSAGE, reason: "auth expected" };
      if (!secretMatches(m.secret, this.secret)) return { action: "close", code: CLOSE.BAD_SECRET, reason: "bad secret" };
      this.authed = true; this.lastPong = now; this.lastPing = now;
      return { action: "authed" };
    }
    if (m?.t === "pong") this.lastPong = now;
    return null; // anything else from an authed client is ignored
  }

  tick(now) {
    if (!this.authed) {
      return now - this.openedAt >= AUTH_TIMEOUT_MS ? { action: "close", code: CLOSE.AUTH_TIMEOUT, reason: "auth timeout" } : null;
    }
    if (now - this.lastPong >= PONG_TIMEOUT_MS) return { action: "close", code: CLOSE.NO_PONG, reason: "heartbeat lost" };
    if (now - this.lastPing >= PING_MS) { this.lastPing = now; return { action: "ping" }; }
    return null;
  }
}

/** Reconnect delay for attempt n (0-based): 2 s, 4 s, 8 s ... capped at 60 s. */
export const rejoinDelay = (n) => Math.min(60000, 2000 * 2 ** Math.max(0, Math.min(n, 10)));
