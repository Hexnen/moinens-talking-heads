// Character intro data (plan dev/vs-screen-plan.md §4.3): flags["moinens-talking-heads"].intro = { title, quote, color, color2, variant }
// on the actor; an unlinked token may override any field in its own flag. Pure, no Foundry.
// Cleaned on read: title <= 60, quote <= 160 characters, colour only #rrggbb; the look always writes text through
// textContent, so markup typed into the form shows as text. Trust at the table, not a lock: an owner can write any flag
// of their actor; nothing a player types here plays for everyone except text and a colour (the sound is the GM's
// world setting).
import { cleanText } from "../state.mjs";
import { PAYLOAD_LIMITS, nameOf, pictureOf, poseOf, sanitizePayload, masked } from "./cast-pure.mjs";
import { cleanVariant } from "./intro-variants.mjs";

const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
export const INTRO_FIELDS = Object.freeze(["title", "quote", "color", "color2", "variant"]);
const hex = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : "");

/** Line breaks and control characters become spaces; markup stays as typed (it is shown as text). variant: a known
 *  intro variant (intro-variants.mjs) or "" = random without repeats. v6 (dev/intro-variants-v6.md): two colours, `color`
 *  the PRIMARY (the key a single saved colour always had: an old flag keeps working as the primary) and `color2` the
 *  SECONDARY; "" = the variant's default look for that role. */
export function cleanIntro(raw) {
  const r = isObj(raw) ? raw : {};
  return { title: cleanText(r.title, PAYLOAD_LIMITS.title), quote: cleanText(r.quote, PAYLOAD_LIMITS.quote), color: hex(r.color), color2: hex(r.color2), variant: cleanVariant(r.variant) };
}

/** The base actor's intro with the unlinked token's own fields over it (a field set on the token wins). */
export function mergeIntro(actorFlag, tokenFlag = null) {
  const a = cleanIntro(actorFlag), t = cleanIntro(tokenFlag);
  return { title: t.title || a.title, quote: t.quote || a.quote, color: t.color || a.color, color2: t.color2 || a.color2, variant: t.variant || a.variant };
}

/** Is there anything to save? (an all-empty form removes the flag instead of storing blanks) */
export const isEmptyIntro = (i) => !i || (!i.title && !i.quote && !i.color && !i.color2 && !i.variant);

/** The character's own variant choice ("" = random): a masked character's only from its unlinked token's own flag. */
export const introVariantOf = (record, intro, ownIntro = null) => cleanIntro(masked(record) ? ownIntro : intro).variant;

/**
 * The intro payload from a record (the same record shape as the VS, cast-pure.mjs) and its intro data: the banner title
 * defaults to the name the VS would show; the picture follows the same disguise rule. A masked character (disguise,
 * renamed combatant or token: cast-pure masked) shows only `ownIntro`, the unlinked token's own intro flag: never the base
 * actor's title, quote or colour (review S1).
 */
export function introPayload(record, intro, ownIntro = null, variant = "") {
  const hide = masked(record);
  const i = cleanIntro(hide ? ownIntro : intro);
  const name = nameOf(record);
  const fallback = cleanIntro({ color: hide ? record?.ownColor : record?.color, color2: hide ? record?.ownColor2 : record?.color2 });
  return sanitizePayload("intro", { name, img: pictureOf(record), pose: poseOf(record), title: i.title || name, quote: i.quote,
    color: i.color || fallback.color, color2: i.color2 || fallback.color2, variant });
}

/** api.intro.play / preview colour overrides { color, color2 } (each "#rrggbb", "" or absent = the character's own):
 *  laid over an intro's fields (a masked character's own fields too: a GM's explicit colour is no leak). */
export function withColors(intro, { color, color2 } = {}) {
  const c = cleanIntro({ color, color2 }), i = cleanIntro(intro);
  return { ...i, color: c.color || i.color, color2: c.color2 || i.color2 };
}
