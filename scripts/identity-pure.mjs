// The "secret identity" rule of Talking Heads as ONE pure file (no Foundry; its only import is text-pure.mjs): who is
// masked, and which name a masked character may show. Moved here from spectacle/cast-pure.mjs (2026-12-02) so other modules
// can carry it byte-identical (Moinen's Hover Portraits vendors this file and text-pure.mjs with a drift test) instead of a
// second version.
// cast-pure.mjs and state.mjs re-export everything from here; their callers did not change.
//
// Record fields used (cast-pure.mjs header has the full record):
//   tokenSrc, protoSrc        the token's texture and the base actor's prototype texture (may be a wildcard)
//   tokenName, protoName      the token's name and the base actor's prototype token name
//   combatantName             the combatant's name in the tracker ("" when none)
//   displayName               Talking Heads' art display name ("" when none)
//   owned                     a player owns the actor

import { cleanText } from "./text-pure.mjs";

export { cleanText };

/** Longest name a card / plate shows. */
export const NAME_MAX = 60;

/** Does `src` match a prototype texture that may be a wildcard ("tokens/thug-*.webp")? */
export function matchesTexture(proto, src) {
  if (typeof proto !== "string" || typeof src !== "string" || !proto || !src) return false;
  if (!proto.includes("*")) return proto === src;
  const re = new RegExp(`^${proto.split("*").map((p) => p.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*")}$`);
  return re.test(src);
}

/** A token wearing a disguise: its texture differs from the actor's prototype texture (and does not match the
 *  prototype's wildcard). Then only the token's own texture may show: never the art, never actor.img. */
export const disguised = (r) => !!(r?.tokenSrc && r?.protoSrc && !matchesTexture(r.protoSrc, r.tokenSrc));

/** The GM renamed the combatant in the tracker: its name differs from the token's. Core's Combatant#name falls back to
 *  the token's name, so a difference is always the GM's own choice (often to hide who it is). */
export function renamed(r) {
  const c = cleanText(r?.combatantName, NAME_MAX), t = cleanText(r?.tokenName, NAME_MAX);
  return !!(c && t && c !== t);
}

/** A name without Foundry's number suffix for several tokens of one actor ("Thug (2)" -> "Thug"). */
const unnumbered = (s) => cleanText(s, NAME_MAX).replace(/\s*\(\d+\)$/, "");

/** The GM renamed the TOKEN (Token Config) away from its actor's prototype token name, the usual place to hide who it is
 *  (wave 2 T1). Core copies the token's name into the combatant's (Combatant#prepareBaseData: name ||= token.name), so
 *  renamed() cannot see this one. Foundry's number suffix does not count (numbered minions keep their art name), and a
 *  player's own character is exempt (its player names its token as they like; nothing is hidden from that table). */
export function tokenRenamed(r) {
  if (!r || r.owned === true) return false;
  const t = unnumbered(r.tokenName), p = unnumbered(r.protoName);
  return !!(t && p && t !== p);
}

/** A character whose identity the GM hides (review S1, wave 2 T1): a disguised token, a renamed combatant or a renamed
 *  token. Then only the token-side identity may show: the combatant / token name, never the art's display name, never
 *  the base actor's intro title, quote or colour (the unlinked token's own intro flag still counts). */
export const masked = (r) => disguised(r) || renamed(r) || tokenRenamed(r);

/** The card's name: the art's display name, else the combatant's name (the GM may change it in the tracker), else the
 *  token's; for a masked character (disguise, renamed combatant or token) only the combatant's, else the token's. Never the
 *  actor's name behind the token and never a civilian name (a secret identity). */
export function nameOf(r) {
  for (const n of masked(r) ? [r?.combatantName, r?.tokenName] : [r?.displayName, r?.combatantName, r?.tokenName]) {
    const s = cleanText(n, NAME_MAX);
    if (s) return s;
  }
  return "?";
}
