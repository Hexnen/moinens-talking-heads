// Spectacle adapter: Foundry documents -> the flat records of cast-pure.mjs. Only plain reads, no writes.
// Sides come from invincible-plus-ultra's versioned api.sides (plan §3.4) when it is there; else the fallback rule of
// cast-pure (a player's character or a FRIENDLY token = heroes). The picture candidates follow §3.6 (cast-pure
// pictureOf): the base actor's Talking Heads art (its default expression), the token texture, actor.img.
import { MODULE_ID } from "../constants.mjs";
import { artOf } from "../expr/expressions.mjs";
import { resolveExpression } from "../expr/art.mjs";
import { mergeIntro, cleanIntro } from "./intro-data.mjs";
import { trackerName } from "./cast-pure.mjs";

const PU = "invincible-plus-ultra";
export const SIDES_MIN_VERSION = 1;

/** plus-ultra's sides API when active and new enough, else null (the fallback rule decides). */
export function sidesApi() {
  try {
    const m = game.modules.get(PU);
    const s = m?.active ? m.api?.sides : null;
    return s && Number(s.version) >= SIDES_MIN_VERSION && typeof s.sideOf === "function" ? s : null;
  } catch { return null; }
}

/** {token, actor, base} of a Combatant / TokenDocument / Token / Actor. */
export function docsOf(target) {
  let doc = target?.document ?? target;                       // a placeable Token -> TokenDocument
  let token = null, actor = null;
  if (doc instanceof foundry.documents.Combatant) { token = doc.token ?? null; actor = doc.actor ?? token?.actor ?? null; }
  else if (doc instanceof foundry.documents.TokenDocument) { token = doc; actor = doc.actor; }
  else if (doc instanceof foundry.documents.Actor) { actor = doc; token = doc.token ?? null; }
  const base = token ? (token.baseActor ?? actor) : actor;
  return { token, actor, base };
}

/** The intro data of a character: the base actor's, with an unlinked token's own fields over it. */
export function introOf(target) {
  const { token, base } = docsOf(target);
  return mergeIntro(base?.getFlag?.(MODULE_ID, "intro"), ownIntroOf(target));
}

/** Only the unlinked token's own intro flag (cleaned): all a masked character may show (cast-pure masked, review S1). */
export function ownIntroOf(target) {
  const { token } = docsOf(target);
  return cleanIntro(token && !token.actorLink ? token.getFlag?.(MODULE_ID, "intro") : null);
}

function artPicture(base) {
  try {
    const art = artOf(base);
    const look = resolveExpression(art, null);
    return { img: look.error ? "" : look.img, displayName: art.displayName ?? "", strip: art.vsStrip ?? "", pose: art.introPose ?? "", eyes: art.vsEyes ?? null };
  } catch { return { img: "", displayName: "", strip: "", pose: "", eyes: null }; }
}

/** The combatants of a token in every combat of its scene (or of no scene), the viewed combat's first. */
export function combatantsOfToken(td) {
  if (!td?.id) return [];
  const all = (game.combats?.contents ?? []).filter((c) => !c.scene || c.scene.id === td.parent?.id);
  all.sort((a, b) => (b === game.combat) - (a === game.combat));
  return all.flatMap((c) => (c.combatants?.contents ?? []).filter((x) => x?.tokenId === td.id));
}

/**
 * One record (cast-pure.mjs header) for a Combatant, or for a token / actor outside a combat (intro).
 * sides: the api from sidesApi() (only for combatants).
 */
export function recordOf(target, sides = null) {
  const isCombatant = target instanceof foundry.documents.Combatant;
  const { token, actor, base } = docsOf(target);
  const art = artPicture(base);
  const proto = base?.prototypeToken ?? actor?.prototypeToken ?? null;
  let side;
  if (isCombatant && sides) { try { side = sides.sideOf(target); } catch { side = undefined; } }
  const r = {
    id: isCombatant ? target.id : (token?.id ?? actor?.id ?? ""),
    type: actor?.type ?? "",
    owned: !!actor?.hasPlayerOwner,
    disposition: Number(token?.disposition ?? proto?.disposition ?? 0),
    hidden: isCombatant ? target.hidden === true : false,
    tokenHidden: token?.hidden === true,
    vsOut: isCombatant ? target.getFlag?.(MODULE_ID, "vsOut") === true : false,
    displayName: art.displayName,
    // a token's intro (not a combatant): the name the GM gave its combatant in the tracker masks it too (wave 2 T1)
    combatantName: isCombatant ? (target.name ?? "") : token ? trackerName(token.name, combatantsOfToken(token).map((c) => c.name)) : "",
    tokenName: token?.name ?? proto?.name ?? "",
    protoName: proto?.name ?? "",
    initiative: isCombatant && Number.isFinite(target.initiative) ? target.initiative : null,
    groupKey: base?.id ?? (isCombatant ? target.id : ""),
    members: actor?.type === "minions" ? Number(actor.system?.derived?.health?.value) : 1,
    art: art.img,
    strip: art.strip,
    eyes: art.eyes,
    pose: art.pose,
    tokenSrc: token?.texture?.src ?? (token ? "" : proto?.texture?.src ?? ""),
    protoSrc: proto?.texture?.src ?? "",
    actorImg: actor?.img ?? "",
    color: introOf(target).color,
    ownColor: ownIntroOf(target).color,
    color2: introOf(target).color2,
    ownColor2: ownIntroOf(target).color2
  };
  if (side !== undefined) r.side = side;
  if (!Number.isFinite(r.members)) delete r.members;
  return r;
}

export const recordsOf = (combat) => {
  const sides = sidesApi();
  return (combat?.combatants?.contents ?? []).map((c) => { try { return recordOf(c, sides); } catch (e) { console.warn(`${MODULE_ID} | spectacle record`, e); return null; } }).filter(Boolean);
};

/** May THIS client see the combatant at all (plus-ultra's bar rule, plan §2.1): a GM all; a player not a hidden
 *  combatant, not a hidden token it does not own, not a SECRET token. Used to choose what a player may warm up. */
export function seenHere(c) {
  if (game.user.isGM) return true;
  const td = c?.token ?? null;
  const actor = c?.actor ?? td?.actor ?? null;
  const owner = !!(actor?.isOwner || c?.isOwner);
  return !!c?.visible && !(td?.hidden && !owner) && !td?.isSecret && c?.hidden !== true;
}
