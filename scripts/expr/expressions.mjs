// Expressions on stage (plan phase 1a + the user's decisions of §14): switch which expression a staged bust shows.
// Foundry glue around the pure art.mjs. Nothing here generates anything: the files already exist (phase 2 makes them).
//
// - GM: api.setExpression(target, key) resolves the key on the entry's BASE actor and sends one ordinary `set`
//   {emotion, img, depth} through the single writer (one setting write, everyone fades to it).
// - Player (world setting "playerExpressions", default off): the same call sends ONLY {id, key} to the writer as a
//   user query. The writer checks the setting and that the player owns the base actor AND the token's actor (unlinked
//   tokens), refuses entries without an actor, resolves the files itself (a player never names a path) and rate
//   limits to one change per second per user (a burst ends on its last request).
// - There are no chat-driven expressions (user 2026-11-24, Q4): only these explicit calls change them.
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt, listExpressions as listOf, expressionPatch, expressionDenied, makeThrottle } from "./art.mjs";
import { stageOp, readStage, applyAsWriter } from "../writer.mjs";
import { handleWriter, askWriter } from "../th-sync.mjs";

export const QUERY_EXPR = `${MODULE_ID}.expr`;
export const PLAYER_SETTING = "playerExpressions";

const throttle = makeThrottle(1000);
let findId = async () => null; // set by registerExpressions (module.mjs owns entryFor)

export const artOf = (actor) => normalizeArt(actor?.getFlag?.(MODULE_ID, "art"));
const playersAllowed = () => { try { return !!game.settings.get(MODULE_ID, PLAYER_SETTING); } catch { return false; } };

/** Ownership of a stage entry for `user`: the base actor, and the token's own actor when the entry has a token. */
function ownership(user, entry) {
  const base = entry?.actorUuid ? fromUuidSync(entry.actorUuid, { strict: false }) : null;
  const ownsBase = !!base?.testUserPermission?.(user, "OWNER");
  if (!entry?.tokenUuid) return { ownsBase, ownsToken: true };
  const token = fromUuidSync(entry.tokenUuid, { strict: false });
  return { ownsBase, ownsToken: !!token?.actor?.testUserPermission?.(user, "OWNER") };
}

/** May THIS user change the expression of this entry (UI: show the control or not). */
export function canChangeExpression(entry) {
  return !expressionDenied({ isGM: game.user.isGM, allowed: playersAllowed(), entry, ...ownership(game.user, entry) });
}

async function patchFor(entry, key) {
  const actor = entry?.actorUuid ? await fromUuid(entry.actorUuid).catch(() => null) : null;
  if (!actor) throw new Error("noActor");
  const p = expressionPatch(artOf(actor), key);
  if (p.error) throw new Error(p.error);
  return p;
}

/** Entry id for an entry id / Token / TokenDocument / Actor / UUID, or throws "noEntry". */
async function entryIdOf(target) {
  const state = readStage();
  const id = typeof target === "string" && state.entries[target] ? target : await findId(target);
  if (!id || !state.entries[id]) throw new Error("noEntry");
  return id;
}

/**
 * Show expression `key` (null = the set's default) on a staged bust. Resolves with the writer's result.
 * Errors: noEntry, noActor, noSet, noKey, notPermitted, notOwner, noWriter.
 */
export async function setExpression(target, key = null) {
  const id = await entryIdOf(target);
  if (game.user.isGM) return stageOp({ type: "set", id, patch: await patchFor(readStage().entries[id], key) });
  const denied = expressionDenied({ isGM: false, allowed: playersAllowed(), entry: readStage().entries[id], ...ownership(game.user, readStage().entries[id]) });
  if (denied) throw new Error(denied);
  // to the writer's acting page (rpc "expr": 8000 ms, one retry at the new writer after a hand-over, as stageOp)
  return askWriter("expr", { id, key: key ?? null });
}

/** The expressions available to a staged bust: [{key, label, img, depth, isDefault, active}] ([] without a set). */
export async function listExpressions(target) {
  const id = await entryIdOf(target);
  const entry = readStage().entries[id];
  const actor = entry.actorUuid ? await fromUuid(entry.actorUuid).catch(() => null) : null;
  return listOf(artOf(actor)).map((x) => ({ ...x, active: x.key === entry.emotion }));
}

/** Writer side of a player's request (rpc "expr": only the writer user's acting page runs it). Only {id, key} is read
 *  from the caller; `sender` is the user the server names. */
async function handleExprQuery(data, { sender: user } = {}) {
  const id = typeof data?.id === "string" ? data.id : "";
  const key = typeof data?.key === "string" ? data.key : null;
  const check = () => {
    const entry = readStage().entries[id];
    if (!entry) throw new Error("noEntry");
    const denied = expressionDenied({ isGM: !!user?.isGM, allowed: playersAllowed(), entry, ...ownership(user, entry) });
    if (denied) throw new Error(denied);
    return entry;
  };
  check();
  // checked again when the throttled write runs: the entry may have left or the GM may have turned the setting off
  return throttle(user?.id ?? "?", async () => applyAsWriter({ type: "set", id, patch: await patchFor(check(), key) }));
}

export function registerExpressions({ find }) {
  findId = find;
  // the throttle waits per user: never in a queue. Idempotent: an absolute expression set, safe to run twice (D17)
  handleWriter("expr", handleExprQuery, { queue: false, idempotent: true });
  game.settings.register(MODULE_ID, PLAYER_SETTING, {
    name: "MTH.Settings.PlayerExpressions.Name", hint: "MTH.Settings.PlayerExpressions.Hint",
    scope: "world", config: true, type: new foundry.data.fields.BooleanField({ initial: false })
  });
}
