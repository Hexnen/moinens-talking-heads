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
import { stageOp, stageWriter, readStage, applyAsWriter } from "../writer.mjs";
import { siblingStaysSilent } from "../tab-leader.mjs";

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
  const writer = stageWriter();
  if (!writer) throw new Error("noWriter");
  const data = { id, key: key ?? null };
  try {
    return await writer.query(QUERY_EXPR, data, { timeout: 8000 });
  } catch (err) {
    // our view of the writer was a moment behind (a hand-over): ask the current one once more, as stageOp does
    if (err?.message !== "notWriter") throw err;
    const now = stageWriter();
    if (!now) throw new Error("noWriter");
    if (now.id === writer.id || now.id === game.user.id) throw err;
    return now.query(QUERY_EXPR, data, { timeout: 8000 });
  }
}

/** The expressions available to a staged bust: [{key, label, img, depth, isDefault, active}] ([] without a set). */
export async function listExpressions(target) {
  const id = await entryIdOf(target);
  const entry = readStage().entries[id];
  const actor = entry.actorUuid ? await fromUuid(entry.actorUuid).catch(() => null) : null;
  return listOf(artOf(actor)).map((x) => ({ ...x, active: x.key === entry.emotion }));
}

/** Writer side of a player's request. Only {id, key} is read from the caller. */
async function handleExprQuery(data, { user, timeout } = {}) {
  if (stageWriter()?.id !== game.user.id) throw new Error("notWriter");
  await siblingStaysSilent(timeout); // every page of the writer user gets the query: one of them applies it (bughunt r4)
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
  CONFIG.queries[QUERY_EXPR] = handleExprQuery;
  game.settings.register(MODULE_ID, PLAYER_SETTING, {
    name: "MTH.Settings.PlayerExpressions.Name", hint: "MTH.Settings.PlayerExpressions.Hint",
    scope: "world", config: true, type: new foundry.data.fields.BooleanField({ initial: false })
  });
}
