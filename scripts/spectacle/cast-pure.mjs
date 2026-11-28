// Spectacle (VS screen / character intro), phase 0: who stands on which side, what the table may see, which picture and
// name each card shows, grouping and order, tiers and the "+N" overflow, and the closed payload. Pure, no Foundry: the
// writer's adapter (scripts/spectacle/adapter.mjs) turns combatants into flat records, this file turns records into the
// plan. Plan: dev/vs-screen-plan.md §2.1, §3.3, §3.6.
//
// Record (one per combatant, built by the adapter on the WRITER's client, a GM, who sees everything):
//   { id, type, side?, owned, disposition, hidden, tokenHidden, vsOut,
//     displayName, combatantName, tokenName, protoName, actorName, civilianName,      (the last two are never shown: see nameOf)
//     initiative, groupKey, members, art, tokenSrc, protoSrc, actorImg, color, ownColor }
//   color: the base actor's intro colour with an unlinked token's own over it; ownColor: the unlinked token's own only
//          (the only colour a masked character may show, see masked()).
//   side: "heroes" | "gm" | null from plus-ultra's api.sides.sideOf (null = a thing without a side); undefined = ask
//         the fallback rule here.
//   protoName: the base actor's prototype token name (a token renamed away from it is masked: tokenRenamed).
//   combatantName: for a token outside the record of a combatant (an intro), the name of its combatant the GM renamed in
//                  the tracker (trackerName), else "".
//   members: how many a minion group holds (system.derived.health.value); 1 for anyone else.
//   groupKey: the base actor's id (an unlinked token's base actor, a linked token's actor).
//   art: the picture of Talking Heads' art flag (its default expression), "" when none.
//   strip: the art flag's VS eye strip (art.vsStrip: a wide ~4:1 band of the eyes), "" when none.
//   eyes: the art flag's manual eye frame (art.vsEyes: {src, x, y, w, h}, expr/eyes.mjs), null when none.
//   pose: the art flag's character intro pose (art.introPose: a cut-out full figure), "" when none.
import { cleanText, cleanPath } from "../state.mjs";
import { eyesRectFor } from "../expr/eyes.mjs";

export const DISP = Object.freeze({ SECRET: -2, HOSTILE: -1, NEUTRAL: 0, FRIENDLY: 1 });
export const SIDES = Object.freeze(["heroes", "foes"]);
/** Card tiers (data only; how big each tier draws is the look's decision, phase 2): a player's character, a named
 *  character (superhero / npc), a group (minions, or several tokens of one actor). */
export const TIERS = Object.freeze(["pc", "named", "group"]);
/** Hard caps of one payload (one setting write stays small whatever the fight). Overflow goes into `more`. */
export const PAYLOAD_LIMITS = Object.freeze({ cards: 24, name: 60, count: 999, title: 60, quote: 160 });
const VIDEO = /\.(webm|mp4|m4v|ogv|ogg|mov)(\?|#|$)/i;

const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);

/** Fallback side without plus-ultra: a player's character or a FRIENDLY token = heroes, the rest = foes. Challenges and
 *  vehicles have no side of their own (a vehicle's crew decides, which only plus-ultra knows): off screen. */
export function fallbackSide(r) {
  if (!r || r.type === "challenge" || r.type === "vehicle") return null;
  return r.owned === true || Number(r.disposition) === DISP.FRIENDLY ? "heroes" : "foes";
}

/** The side a record shows on: plus-ultra's answer when it gave one ("gm" = foes), else the fallback. */
export function sideOfRecord(r) {
  if (r && Object.hasOwn(r, "side") && r.side !== undefined) return r.side === "heroes" ? "heroes" : r.side === "gm" || r.side === "foes" ? "foes" : null;
  return fallbackSide(r);
}

/** May the whole table see this record? Not a hidden combatant, not a hidden token, not a SECRET token, not "out of
 *  VS". The VS is ONE picture for everyone, so the GM's own view does not count here. */
export function visibleInVs(r) {
  return !!r && r.hidden !== true && r.tokenHidden !== true && Number(r.disposition) !== DISP.SECRET && r.vsOut !== true;
}

/** A picture an <img> / bitmap can show: not a wildcard, not a video, a clean path. "" otherwise. */
export function usablePicture(src) {
  if (typeof src !== "string" || !src || src.includes("*") || VIDEO.test(src)) return "";
  return cleanPath(src);
}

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

/** The card's picture (§3.6): disguise -> the token texture only; else art -> token texture -> actor.img; "" = the
 *  look draws a silhouette. Wildcards and videos are skipped at every step. */
export function pictureOf(r) {
  if (!r) return "";
  if (disguised(r)) return usablePicture(r.tokenSrc);
  for (const src of [r.art, r.tokenSrc, r.actorImg]) {
    const p = usablePicture(src);
    if (p) return p;
  }
  return "";
}

/** The card's eye strip (the no-names VS): the art's strip, never for a disguised token (it would tell who is under
 *  the disguise); "" = the look cuts a band round the face from the card's picture. */
export function stripOf(r) {
  if (!r || disguised(r)) return "";
  return usablePicture(r.strip);
}

/** The card's manual eye frame [x, y, w, h] (shares of the card's picture; the no-names VS cuts the band there when the
 *  card has no strip): only when it was set on the very picture the card shows (a disguise shows the token's texture,
 *  an art changed since has another default picture: no frame), never for a disguised token. null = none. */
export function eyesOf(r) {
  if (!r || disguised(r) || !r.eyes) return null;
  return eyesRectFor(r.eyes, pictureOf(r));
}

/** The intro's pose picture (art.introPose): never for a disguised token; "" = the intro shows the card's picture. */
export function poseOf(r) {
  if (!r || disguised(r)) return "";
  return usablePicture(r.pose);
}

/** The GM renamed the combatant in the tracker: its name differs from the token's. Core's Combatant#name falls back to
 *  the token's name, so a difference is always the GM's own choice (often to hide who it is). */
export function renamed(r) {
  const c = cleanText(r?.combatantName, PAYLOAD_LIMITS.name), t = cleanText(r?.tokenName, PAYLOAD_LIMITS.name);
  return !!(c && t && c !== t);
}

/** A name without Foundry's number suffix for several tokens of one actor ("Thug (2)" -> "Thug"). */
const unnumbered = (s) => cleanText(s, PAYLOAD_LIMITS.name).replace(/\s*\(\d+\)$/, "");

/** The GM renamed the TOKEN (Token Config) away from its actor's prototype token name, the usual place to hide who it is
 *  (wave 2 T1). Core copies the token's name into the combatant's (Combatant#prepareBaseData: name ||= token.name), so
 *  renamed() cannot see this one. Foundry's number suffix does not count (numbered minions keep their art name), and a
 *  player's own character is exempt (its player names its token as they like; nothing is hidden from that table). */
export function tokenRenamed(r) {
  if (!r || r.owned === true) return false;
  const t = unnumbered(r.tokenName), p = unnumbered(r.protoName);
  return !!(t && p && t !== p);
}

/** For an intro of a TOKEN (not a combatant): the first name of its combatants that differs from the token's, i.e. the
 *  name the GM gave it in the tracker; "" when none (wave 2 T1: the intro from the token HUD then masks it like the VS). */
export function trackerName(tokenName, combatantNames) {
  const t = cleanText(tokenName, PAYLOAD_LIMITS.name);
  for (const n of Array.isArray(combatantNames) ? combatantNames : []) {
    const c = cleanText(n, PAYLOAD_LIMITS.name);
    if (c && t && c !== t) return c;
  }
  return "";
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
    const s = cleanText(n, PAYLOAD_LIMITS.name);
    if (s) return s;
  }
  return "?";
}

/** The card's accent colour: the intro colour; a masked character only its unlinked token's own. */
export const colorOf = (r) => color(masked(r) ? r?.ownColor : r?.color);

export const tierOf = (r) => (r?.type === "minions" ? "group" : r?.owned === true ? "pc" : "named");
const TIER_RANK = { pc: 0, named: 1, group: 2 };
const initOf = (v) => (typeof v === "number" && Number.isFinite(v) ? v : -Infinity);
const color = (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : "");
/** A minion group's head count; unknown (no number) counts as 1, so a group never vanishes for lack of data. */
const members = (r) => (r?.type !== "minions" ? 1 : typeof r.members === "number" && Number.isFinite(r.members) ? Math.max(0, Math.round(r.members)) : 1);

/**
 * Records -> { heroes: [card], foes: [card] } (cards not yet capped). One card per character; a minion group is one
 * card "×N" (N = its members); several visible tokens of one actor that show the same name and picture are one card
 * "×N". Order inside a side: players' characters, then named characters, then groups; then initiative (high first),
 * then name (a tie and a fight without initiative rolls stay stable), then the record id (a full tie).
 */
export function buildCast(records) {
  const out = { heroes: [], foes: [] };
  const groups = new Map();
  // wave 2 T5: a masked character (a disguise, a renamed token or combatant) groups by its PUBLIC identity (side, name,
  // picture) and joins the card of the people it is dressed as, taking that card's tier: its base actor id must not split
  // "Guard ×3" into "Guard ×1" + "Guard ×2". So the unmasked records go first and the masked ones look up `pub`.
  const pub = new Map();   // side|name|img -> the first unmasked group with that public identity
  const list = (Array.isArray(records) ? records : []).filter((r) => isObj(r) && visibleInVs(r));
  for (const pass of [false, true]) for (const r of list) {
    if (masked(r) !== pass) continue;
    const side = sideOfRecord(r);
    if (!side) continue;
    const n = members(r);
    if (r.type === "minions" && n <= 0) continue; // a group with nobody left
    const card = { name: nameOf(r), img: pictureOf(r), strip: stripOf(r), count: n, color: colorOf(r), tier: tierOf(r) };
    const eyes = eyesOf(r);
    if (eyes) card.eyes = eyes;
    const pubKey = `${side}|${card.name}|${card.img}`;
    const key = pass ? `${side}|~masked|${pubKey}` : `${side}|${r.groupKey ?? r.id ?? ""}|${card.name}|${card.img}|${card.tier}`;
    const had = groups.get(key) ?? (pass ? pub.get(pubKey) : null);
    if (had) {
      had.card.count += n; had.card.tier = had.card.tier === "pc" ? "pc" : "group";
      had.init = Math.max(had.init, initOf(r.initiative)); had.id = String(r.id ?? "") < had.id ? String(r.id ?? "") : had.id;
      if (!had.card.color && card.color) had.card.color = card.color;
      continue;
    }
    const g = { side, card, init: initOf(r.initiative), id: String(r.id ?? "") };
    groups.set(key, g);
    if (!pass && !pub.has(pubKey)) pub.set(pubKey, g);
  }
  const all = [...groups.values()];
  all.sort((a, b) => (TIER_RANK[a.card.tier] - TIER_RANK[b.card.tier]) || (b.init - a.init)
    || a.card.name.localeCompare(b.card.name, "en") || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const g of all) {
    g.card.count = Math.min(PAYLOAD_LIMITS.count, g.card.count);
    out[g.side].push(g.card);
  }
  return out;
}

/** How many characters a side holds (a card ×N counts N). */
export const headcount = (cards) => (Array.isArray(cards) ? cards.reduce((n, c) => n + (Number(c?.count) || 0), 0) : 0);

/**
 * Split a side into what the look draws and "+N": the first `max` cards, `more` = every character left out (counting
 * each card's ×N), so nobody disappears silently. `max` is the look's (phase 2) decision; the payload cap is 24.
 */
export function fitSide(cards, max = PAYLOAD_LIMITS.cards) {
  const list = Array.isArray(cards) ? cards : [];
  const m = Math.max(0, Math.floor(Number(max) || 0));
  return { cards: list.slice(0, m), more: headcount(list.slice(m)) };
}

/** The VS payload from records: both sides capped at the payload limit with "+N" counts. names: false (the world's
 *  "names on the VS" is off) = no name reaches the setting at all, every card says "?" (review S7: the setting is
 *  readable on every seat). The choice is frozen into the payload (`names`), so every seat and a late joiner draw the
 *  same layout (figures with names, or eye strips) whatever the setting says later (wave 2 live QA F3). */
export function vsPayload(records, { names = true } = {}) {
  const cast = buildCast(records);
  const h = fitSide(cast.heroes), f = fitSide(cast.foes);
  // names off: no picture path either unless a manual eye frame needs it (the eye strips draw nothing else from it), as
  // a path like ".../omni-man.webp" would tell who stands behind a "?" card (bughunt r4)
  if (names === false) for (const c of [...h.cards, ...f.cards]) { c.name = ""; if (!cleanEyeRect(c.eyes)) c.img = ""; }
  return sanitizePayload("vs", { layout: "auto", names: names !== false, sides: { heroes: h.cards, foes: f.cards }, more: { heroes: h.more, foes: f.more } });
}

/** A payload eye frame [x, y, w, h] (shares 0..1 of the card's picture) -> the same, clean, or null. */
export function cleanEyeRect(v) {
  if (!Array.isArray(v) || v.length !== 4) return null;
  const n = v.map((x) => Number(x));
  if (!n.every(Number.isFinite)) return null;
  let [x, y, w, h] = n;
  if (w < 0.01 || h < 0.0025 || w > 1.0001 || h > 1.0001) return null;
  x = Math.min(1 - Math.min(1, w), Math.max(0, x)); y = Math.min(1 - Math.min(1, h), Math.max(0, y));
  return [x, y, Math.min(1, w), Math.min(1, h)].map((q) => Math.round(q * 10000) / 10000);
}

const cleanCard = (c) => {
  if (!isObj(c)) return null;
  const count = Math.round(Number(c.count));
  const out = {
    name: cleanText(c.name, PAYLOAD_LIMITS.name) || "?",
    img: usablePicture(c.img),
    strip: usablePicture(c.strip),
    count: Number.isFinite(count) ? Math.min(PAYLOAD_LIMITS.count, Math.max(1, count)) : 1,
    color: color(c.color),
    tier: TIERS.includes(c.tier) ? c.tier : "named"
  };
  // the manual eye frame: four shares of the card's own picture, only with a picture (a frame is of a picture)
  const eyes = out.img ? cleanEyeRect(c.eyes) : null;
  if (eyes) out.eyes = eyes;
  return out;
};
const LAYOUTS = ["auto"];
const nonNeg = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 ? Math.min(99999, n) : 0; };

/**
 * The closed list of payload fields (§2.1): everything else is dropped, so no UUID, document id or path of anything
 * off screen can ride along. Every client reads the world setting, so this is what the whole table can see.
 *   vs:    { layout, names, sides: { heroes: [card], foes: [card] }, more: { heroes, foes } },  card = { name, img, strip, count, color, tier, eyes? }
 *          eyes: the manual eye frame [x, y, w, h] (shares of img), only when set
 *          names: false = the eye-strip layout (no names), anything else (also missing: a payload from before) = figures
 *   intro: { name, img, pose, title, quote, color, color2, variant }   (pose: the art's intro pose, "" = none; variant: intro-variants.mjs)
 * Returns null for an unknown kind.
 */
export function sanitizePayload(kind, raw) {
  const p = isObj(raw) ? raw : {};
  if (kind === "vs") {
    const sides = isObj(p.sides) ? p.sides : {};
    const more = isObj(p.more) ? p.more : {};
    const side = (k) => (Array.isArray(sides[k]) ? sides[k] : []).slice(0, PAYLOAD_LIMITS.cards).map(cleanCard).filter(Boolean);
    const cut = (k) => Math.max(0, (Array.isArray(sides[k]) ? sides[k].length : 0) - PAYLOAD_LIMITS.cards);
    const overflow = (k) => headcount((Array.isArray(sides[k]) ? sides[k] : []).slice(PAYLOAD_LIMITS.cards).map(cleanCard).filter(Boolean));
    return {
      layout: LAYOUTS.includes(p.layout) ? p.layout : "auto",
      names: p.names !== false,
      sides: { heroes: side("heroes"), foes: side("foes") },
      more: { heroes: nonNeg(more.heroes) + (cut("heroes") ? overflow("heroes") : 0), foes: nonNeg(more.foes) + (cut("foes") ? overflow("foes") : 0) }
    };
  }
  if (kind === "intro") {
    return {
      name: cleanText(p.name, PAYLOAD_LIMITS.name) || "?",
      img: usablePicture(p.img),
      pose: usablePicture(p.pose),
      title: cleanText(p.title, PAYLOAD_LIMITS.title),
      quote: cleanText(p.quote, PAYLOAD_LIMITS.quote),
      color: color(p.color),
      color2: color(p.color2),                  // v6: the secondary colour ("" = the variant's default)
      // the intro variant every seat plays (intro-variants.mjs); any id-like string, an unknown one plays the default
      variant: typeof p.variant === "string" && /^[a-z0-9-]{1,24}$/.test(p.variant.trim()) ? p.variant.trim() : ""
    };
  }
  // logo: { img } the logo intro's picture (logo-intro.mjs; "" = the default logo)
  if (kind === "logo") return { img: usablePicture(p.img) };
  return null;
}

/** Every image path a payload makes clients load (warm-up, network checks). */
export function payloadImages(kind, payload) {
  // the no-names VS (eye strips) draws only strips and the pictures of manual eye frames (no outline guess any more)
  if (kind === "vs") return [...new Set([...(payload?.sides?.heroes ?? []), ...(payload?.sides?.foes ?? [])].flatMap((c) => (payload?.names === false ? [c.strip, c.eyes ? c.img : ""] : [c.img, c.strip])).filter(Boolean))];
  if (kind === "intro") return [...new Set([payload?.pose, payload?.img].filter(Boolean))];
  // logo: none here; the logo intro loads and keeps its own picture (a GPU texture with mipmaps, logo-intro.mjs logoOf)
  return [];
}
