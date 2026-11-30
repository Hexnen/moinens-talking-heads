// Chat "speak as" (owner 2026-11-30: "jak aktywujemy ręcznie speakera to czat automatycznie przechodzi na speak as"):
// pure per-page state, no Foundry. The glue (chat-speak.mjs) feeds it the user's own manual actions on the stage and
// the core.messageMode changes; it answers which mode to write and whether a typed line should speak as the entry.
// Decisions and open questions: dev/chat-speak-as.md.
//
// - activate(id): the user picked a speaker by hand. A mode other than "ic" is remembered (once: switching between
//   speakers keeps the FIRST remembered mode) and "ic" is asked for. A user already on "ic" by their own choice owns
//   that mode: nothing is remembered, nothing will be restored.
// - release(id) / clear(): the user took that speaker down (or any). The remembered mode comes back only when TH set
//   "ic" and the mode is still "ic" (the user did not pick another mode meanwhile).
// - modeChanged(value): any mode other than "ic" while TH holds the mode = the user's own choice. TH lets go of the mode
//   (it will not restore it later); the speaker stays for a whisper or a /ic line until released.
// - override(...): a typed line speaks as the entry unless the caller named its own speaker (the line's speaker is not
//   the core default) or the user selected a token after activating that is not one of the entry's own tokens.

export const IC = "ic";

export class ChatSpeakAs {
  constructor() { this.reset(); }

  reset() {
    this.entry = null;     // entry id spoken as, or null
    this.owned = false;    // TH set "ic" and may restore `prev`
    this.prev = null;      // the mode before TH set "ic"
    this.baseline = [];    // ids of the tokens controlled at activation
  }

  get active() { return this.entry !== null; }

  /** What survives a reload (the mode itself is a stored client setting, so the memory of it must be too). */
  toJSON() { return { entry: this.entry, owned: this.owned, prev: this.prev }; }

  /** Back from toJSON; dropped when the entry is no longer on stage or the mode is no longer "ic" (owned). */
  restore(data, { exists = () => false, currentMode } = {}) {
    this.reset();
    if (!data || typeof data.entry !== "string" || !exists(data.entry)) return false;
    this.entry = data.entry;
    if (data.owned && currentMode === IC && typeof data.prev === "string" && data.prev && data.prev !== IC) { this.owned = true; this.prev = data.prev; }
    return true;
  }

  /** @returns {{setMode: string|null}} the mode to write now, or null. */
  activate(entryId, currentMode, controlledIds = []) {
    if (!entryId) return this.clear(currentMode);
    this.entry = entryId;
    this.baseline = [...controlledIds];
    if (currentMode === IC) return { setMode: null }; // already speaking in character (TH's or the user's own)
    if (!this.owned) this.prev = currentMode ?? null;
    this.owned = true;
    return { setMode: IC };
  }

  /** The user took THIS speaker down; another active speaker is left alone. */
  release(entryId, currentMode) {
    if (!this.active || entryId !== this.entry) return { setMode: null };
    return this.clear(currentMode);
  }

  /** End any active speaker (feature switched off, the speaker left the stage). */
  clear(currentMode) {
    const restore = this.owned && currentMode === IC && typeof this.prev === "string" && this.prev && this.prev !== IC;
    const setMode = restore ? this.prev : null;
    this.reset();
    return { setMode };
  }

  /** core.messageMode changed (by anyone: our own write to "ic" is a no-op here). */
  modeChanged(value) {
    if (this.owned && value !== IC) { this.owned = false; this.prev = null; }
  }

  /**
   * Should a typed line speak as the active entry?
   * @param {object} o
   * @param {boolean} o.isDefaultSpeaker   the line's speaker equals ChatMessage.getSpeaker() (no caller-chosen speaker)
   * @param {string[]} o.controlledIds     tokens controlled now
   * @param {string[]} [o.entryTokenIds]   the entry's own tokens (selecting them is fine)
   */
  shouldOverride({ isDefaultSpeaker, controlledIds = [], entryTokenIds = [] }) {
    if (!this.active || !isDefaultSpeaker) return false;
    const known = new Set([...this.baseline, ...entryTokenIds]);
    return !controlledIds.some((id) => !known.has(id));
  }
}

/** Shallow compare of two ChatSpeakerData ({scene, actor, token, alias}). */
export const sameSpeaker = (a, b) => ["scene", "actor", "token", "alias"].every((k) => (a?.[k] ?? null) === (b?.[k] ?? null));
