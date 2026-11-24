// Who is speaking: pure helpers, no Foundry. Every client runs them on the chat it can SEE, so a whisper never lights
// a portrait for someone who did not receive it, and nothing about focus is ever written to the world.
//
// classifyMessage: one chat message -> {kind:"speech", speaker} | {kind:"narrator"} | null (ignore).
//  - private things never count: whispers, blind / self / GM rolls (whisper or blind set);
//  - rolls never count (attack / damage / skill cards with rolls would make focus jump every second in combat);
//  - only in-character speech moves focus: style IC or EMOTE (Foundry v14 sets them for typed IC text and /ic /em);
//  - cards are skipped even when they claim IC: content with block HTML (div, section, table, button, img, lists,
//    headings) is a system / module card, not a spoken line;
//  - a public, plain message from a GM with no actor and no token is the narrator talking: it clears chat focus.
// matchEntry: the stage entry a speaker stands for: token first (each guard is its own entry), then the actor.

export const STYLES = Object.freeze({ OTHER: 0, OOC: 1, IC: 2, EMOTE: 3 });
const CARD_HTML = /<(div|section|article|table|button|img|form|ol|ul|h[1-6]|video|iframe)\b/i;

const str = (v) => (typeof v === "string" ? v : "");

/**
 * @param {object} m  plain view of a ChatMessage: {style, whisper, blind, rolls, speaker:{scene,token,actor,alias},
 *                    content, authorIsGM}
 */
export function classifyMessage(m) {
  if (!m || typeof m !== "object") return null;
  if ((Array.isArray(m.whisper) && m.whisper.length) || m.blind) return null;
  if (Array.isArray(m.rolls) ? m.rolls.length : m.rolls) return null;
  const content = str(m.content);
  if (CARD_HTML.test(content)) return null;
  const sp = m.speaker ?? {};
  const actor = str(sp.actor), token = str(sp.token), scene = str(sp.scene);
  if (m.style === STYLES.IC || m.style === STYLES.EMOTE) {
    if (!actor && !token) return null;
    return { kind: "speech", speaker: { actor, token, scene } };
  }
  if (m.authorIsGM && !actor && !token && content.trim()) return { kind: "narrator" };
  return null;
}

/** Ids out of a UUID: "Scene.S.Token.T" -> {scene:S, token:T}; "Actor.A" -> {actor:A}; synthetic token actors too. */
export function parseUuid(uuid) {
  const p = str(uuid).split(".");
  const out = { scene: "", token: "", actor: "" };
  for (let i = 0; i + 1 < p.length; i += 2) {
    if (p[i] === "Scene") out.scene = p[i + 1];
    else if (p[i] === "Token") out.token = p[i + 1];
    else if (p[i] === "Actor" && !out.token) out.actor = p[i + 1];
  }
  return out;
}

/**
 * The entry id this speaker stands for, or null.
 * 1. an entry staged from this very token (same scene + token id);
 * 2. else an entry of the same actor staged WITHOUT a token (from the actor directory, cast palette);
 * 3. else, only when exactly one entry has this actor, that one (a linked actor's token staged earlier).
 * @param {{order:string[], entries:object}} state
 * @param {{actor:string, token:string, scene:string}} speaker
 */
export function matchEntry(state, speaker) {
  if (!state?.order?.length || !speaker) return null;
  const list = state.order.map((id) => state.entries[id]).filter(Boolean);
  if (speaker.token) {
    const hit = list.find((e) => { const t = parseUuid(e.tokenUuid); return t.token === speaker.token && (!speaker.scene || !t.scene || t.scene === speaker.scene); });
    if (hit) return hit.id;
  }
  if (!speaker.actor) return null;
  const sameActor = list.filter((e) => parseUuid(e.actorUuid).actor === speaker.actor);
  const loose = sameActor.find((e) => !e.tokenUuid);
  if (loose) return loose.id;
  return sameActor.length === 1 ? sameActor[0].id : null;
}

/**
 * Chat focus over time, per client. `now` is passed in (tests drive the clock).
 * - minimum dwell: a new speaker replaces the current one only after `dwellMs` (rapid exchanges do not flicker);
 *   the latest request wins when the dwell ends;
 * - decay: chat focus goes out `decayMs` after the last line (0 = keep until someone else talks);
 * - narrator: clears chat focus (after the same dwell).
 */
export class ChatFocus {
  constructor({ dwellMs = 1500, decayMs = 20000 } = {}) {
    this.dwellMs = dwellMs; this.decayMs = decayMs;
    this.id = null; this.since = -Infinity; this.lastLine = -Infinity; this.pending = undefined;
  }

  /** A classified line arrived: entryId, or null for the narrator. */
  speak(entryId, now) {
    if (entryId === this.id) { this.lastLine = now; this.pending = undefined; return; }
    this.pending = { id: entryId, at: now };
  }

  /** Current chat focus at `now` (applies a pending switch whose dwell has passed, and the decay). */
  current(now) {
    if (this.pending && (this.id === null || now - this.since >= this.dwellMs)) {
      this.id = this.pending.id; this.since = now; this.lastLine = this.pending.at; this.pending = undefined;
    }
    if (this.id !== null && this.decayMs > 0 && now - this.lastLine >= this.decayMs) this.id = null;
    return this.id;
  }

  /** When `current` may change next without new input (for one timer), or null. */
  nextChangeAt() {
    const t = [];
    if (this.pending) t.push(Math.max(this.pending.at, this.since + this.dwellMs));
    if (this.id !== null && this.decayMs > 0) t.push(this.lastLine + this.decayMs);
    return t.length ? Math.min(...t) : null;
  }

  /** An entry left the stage. */
  forget(entryId) {
    if (this.id === entryId) this.id = null;
    if (this.pending?.id === entryId) this.pending = undefined;
  }
}

/** Final focus: GM pin beats voice beats chat. */
export const resolveFocus = ({ pin = null, voice = null, chat = null } = {}) => pin ?? voice ?? chat ?? null;
