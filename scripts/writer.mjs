// The ONE writer of the stage setting. `game.settings.set` replaces the whole value with no version check, so two
// clients writing at once lose each other's change. Every change therefore goes through one designated user (the
// active user with the highest role who may modify world settings) and is applied there in a strict queue:
// read current -> applyOp -> write -> next. Other GMs send their operation to the writer as a v14 user query (the
// server identifies the caller; the caller gets the result or the error). Only GMs stage (decision 2026-11-24).
// One exception (user 2026-11-24, expressions Q3): a player may change the expression of their own character when the
// world setting allows it. That goes through its own query (scripts/expr/expressions.mjs), which sends only a key;
// the writer checks ownership, resolves the files itself and then runs an ordinary `set` here.
import { MODULE_ID, STAGE_SETTING, QUERY_OP } from "./constants.mjs";
import { applyOp, normalizeState } from "./state.mjs";
import { siblingStaysSilent, actingTab } from "./tab-leader.mjs";

/** The designated writer, or null when nobody online may modify world settings. */
export function stageWriter() {
  return game.users.getDesignatedUser((u) => u.active && u.hasPermission("SETTINGS_MODIFY"));
}

export const readStage = () => normalizeState(game.settings.get(MODULE_ID, STAGE_SETTING));

let chain = Promise.resolve();

/** Run one operation on THIS client (must be the writer). Serialised: the next starts after this one is written. */
function applyHere(op) {
  const run = chain.then(async () => {
    // the designated writer may have changed while this op waited in the queue (a higher-ranked GM connected): writing
    // here now would race the new writer's own writes, so the op goes to it instead (wave-1 review L5)
    const writer = stageWriter();
    if (writer?.id !== game.user.id) {
      if (!writer) throw new Error("noWriter");
      return writer.query(QUERY_OP, op, { timeout: 8000 });
    }
    const { state, changed, result } = applyOp(readStage(), op, { newId: () => foundry.utils.randomID(12) });
    if (result?.error) throw new Error(result.error);
    if (changed) await game.settings.set(MODULE_ID, STAGE_SETTING, state);
    return result ?? { ok: true };
  });
  chain = run.catch(() => {});
  return run;
}

/** Run an operation that THIS client (the writer) has already authorised (the expressions query). */
export function applyAsWriter(op) {
  if (stageWriter()?.id !== game.user.id) return Promise.reject(new Error("notWriter"));
  return applyHere(op);
}

/** Query handler, registered on every client in init. Rejections reach the caller as errors. */
export async function handleOpQuery(op, { user, timeout } = {}) {
  if (!user?.isGM) throw new Error("notPermitted");
  if (stageWriter()?.id !== game.user.id) throw new Error("notWriter");
  await siblingStaysSilent(timeout); // every page of the writer user gets the query: one of them applies it (bughunt r4)
  return applyHere(op);
}

let asked = Promise.resolve();
/** A page of the writer user: apply here only on the user's one acting page, else send the op to that page. */
async function hereOrActingPage(op, writer) {
  // in call order: the election answers asynchronously, two ops of this page must still reach the queue in order
  const turn = asked.then(() => actingTab());
  asked = turn.catch(() => {});
  if (await turn) return applyHere(op);
  // the writer user on several pages: every write goes through the acting page's one queue (bughunt r5). A query to
  // ourselves reaches every page of this user; only the acting page answers (handleOpQuery: siblingStaysSilent).
  return writer.query(QUERY_OP, op, { timeout: 8000 });
}

/**
 * Change the stage from any GM client. Resolves with the operation's result; rejects with
 * "notPermitted" (not a GM), "noWriter" (nobody online can write) or the operation's error.
 */
export async function stageOp(op) {
  if (!game.user.isGM) throw new Error("notPermitted");
  const writer = stageWriter();
  if (!writer) throw new Error("noWriter");
  if (writer.id === game.user.id) return hereOrActingPage(op, writer);
  try {
    return await writer.query(QUERY_OP, op, { timeout: 8000 });
  } catch (err) {
    // our view of the writer was a moment behind (a hand-over): ask the current one once more
    if (err?.message !== "notWriter") throw err;
    const now = stageWriter();
    if (!now) throw new Error("noWriter");
    if (now.id === writer.id) throw err;
    // the role came to this user: still only its acting page applies (cleanup TH-9)
    return now.id === game.user.id ? hereOrActingPage(op, now) : now.query(QUERY_OP, op, { timeout: 8000 });
  }
}

export function registerWriter() {
  CONFIG.queries[QUERY_OP] = handleOpQuery;
}
