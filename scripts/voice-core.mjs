// Discord voice focus: pure helpers, no Foundry (tested by dev/test-voice.mjs). scripts/voice.mjs wires them up.

const ENTRY_ID = /^[A-Za-z0-9_-]{1,40}$/;
const SNOWFLAKE = /^\d{17,20}$/;
export const MAX_VOICE_IDS = 24;

/**
 * Stage entry a Discord speaker stands for, or null.
 * - unmapped Discord user: null;
 * - a GM: the entry that GM picked with "speak as" (if still on stage), else null (narrator, no focus);
 * - a player: the first entry in stage order whose actorUuid is the player's assigned character.
 * @param {string} discordId
 * @param {{map:object, user:(foundryUserId)=>({isGM:boolean, characterUuid:string|null}|null),
 *          speakAs:(foundryUserId)=>string|null, state:{order:string[], entries:object}}} ctx
 */
export function voiceEntryFor(discordId, { map, user, speakAs, state }) {
  const uid = map?.[discordId];
  if (!uid) return null;
  const u = user(uid);
  if (!u) return null;
  const entries = state?.entries ?? {};
  if (u.isGM) {
    const id = speakAs(uid);
    return id && entries[id] ? id : null;
  }
  if (!u.characterUuid) return null;
  for (const id of state?.order ?? []) if (entries[id]?.actorUuid === u.characterUuid) return id;
  return null;
}

/** Discord speakers -> entry ids, most recent first, deduplicated, without speakers that map to nothing. */
export function voiceEntries(discordIds, ctx) {
  const out = [];
  for (const d of discordIds) {
    const id = voiceEntryFor(d, ctx);
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/**
 * Who is speaking over time (Discord ids). A speaker stays "on" `holdMs` after their end event so short pauses
 * between words do not flicker; talking again inside the hold keeps the original start (no reshuffle).
 * active(now) lists speakers most recent start first.
 */
export class VoiceActivity {
  constructor({ holdMs = 300 } = {}) { this.holdMs = holdMs; this.on = new Map(); this.until = new Map(); }

  start(id, now) {
    if (!SNOWFLAKE.test(id)) return;
    this.until.delete(id);
    if (!this.on.has(id)) this.on.set(id, now);
  }

  end(id, now) { if (this.on.has(id) && !this.until.has(id)) this.until.set(id, now + this.holdMs); }

  /** Drop someone at once (left the channel). */
  drop(id) { this.on.delete(id); this.until.delete(id); }

  active(now) {
    for (const [id, t] of this.until) if (now >= t) { this.until.delete(id); this.on.delete(id); }
    return [...this.on].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  }

  /** When active() changes next without new events, or null. */
  nextChangeAt() { return this.until.size ? Math.min(...this.until.values()) : null; }

  clear() { this.on.clear(); this.until.clear(); }
}

/** Socket payload from the GM -> clean entry id list ([] for anything malformed). */
export function cleanVoiceIds(payload) {
  const ids = Array.isArray(payload?.ids) ? payload.ids : [];
  const out = [];
  for (const id of ids) {
    if (typeof id === "string" && ENTRY_ID.test(id) && !out.includes(id)) out.push(id);
    if (out.length >= MAX_VOICE_IDS) break;
  }
  return out;
}

export const sameIds = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** Clean {discordId: foundryUserId} map (drops bad keys / values). */
export function cleanUserMap(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw)) if (SNOWFLAKE.test(k) && typeof v === "string" && ENTRY_ID.test(v)) out[k] = v;
  return out;
}

/** The saved map with only what was changed in the config window applied (edits: field name -> value; "map-<id>" -> user,
 *  "" = nobody), so a save never undoes a mapping another GM set while the window was open. */
export function editedUserMap(saved, edits) {
  const map = cleanUserMap(saved);
  for (const [name, user] of Object.entries(edits ?? {})) {
    if (!name.startsWith("map-")) continue;
    if (user) map[name.slice(4)] = user; else delete map[name.slice(4)];
  }
  return cleanUserMap(map);
}

/** Browser reconnect delay for attempt n (0-based): 1 s, 2 s, 4 s ... capped at 30 s. */
export const backoffMs = (n) => Math.min(30000, 1000 * 2 ** Math.max(0, Math.min(n, 10)));

/** Bot member list -> [{id, name, avatar?}] (ids are snowflakes, avatars https only, names clipped). */
export function cleanMembers(raw) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (const m of raw.slice(0, 99)) {
    if (!m || !SNOWFLAKE.test(m.id) || out.some((x) => x.id === m.id)) continue;
    const name = typeof m.name === "string" && m.name.trim() ? m.name.trim().slice(0, 80) : m.id;
    const item = { id: m.id, name };
    if (typeof m.avatar === "string" && /^https:\/\//.test(m.avatar) && m.avatar.length <= 400) item.avatar = m.avatar;
    out.push(item);
  }
  return out;
}
