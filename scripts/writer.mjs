// The ONE writer of the stage setting. `game.settings.set` replaces the whole value with no version check, so two
// clients writing at once lose each other's change. Every change therefore goes through one designated user (the
// active user with the highest role who may modify world settings) and is applied there in a strict queue:
// read current -> applyOp -> write -> next. Other GMs send their operation to the writer as a v14 user query (the
// server identifies the caller; the caller gets the result or the error). Only GMs stage (decision 2026-11-24).
// One exception (user 2026-11-24, expressions Q3): a player may change the expression of their own character when the
// world setting allows it. That goes through its own query (scripts/expr/expressions.mjs), which sends only a key;
// the writer checks ownership, resolves the files itself and then runs an ordinary `set` here.
// Since the sync pilot (stage 2 of Data/dev-shared/sync-primitives.md) the writer is the moinen-sync role "stage" and the
// query goes through its rpc (th-sync.mjs): same rule, same 8000 ms timeout, one retry on a hand-over, the writer user's
// acting page only. What the library does not do stays here: the queue that reads the CURRENT stage right before it writes.
import { MODULE_ID, STAGE_SETTING } from "./constants.mjs";
import { applyOp, normalizeState } from "./state.mjs";
import { handleWriter, askWriter, isWriterUser, stageWriter } from "./th-sync.mjs";

export { stageWriter };

export const readStage = () => normalizeState(game.settings.get(MODULE_ID, STAGE_SETTING));

let chain = Promise.resolve();

/** Run one operation on THIS client (must be the writer). Serialised: the next starts after this one is written. */
function applyHere(op) {
  const run = chain.then(async () => {
    // the designated writer may have changed while this op waited in the queue (a higher-ranked GM connected): writing
    // here now would race the new writer's own writes. notWriter makes the asker (rpc) send it to the new writer once
    // (wave-1 review L5)
    if (!isWriterUser()) throw new Error(stageWriter() ? "notWriter" : "noWriter");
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
  if (!isWriterUser()) return Promise.reject(new Error("notWriter"));
  return applyHere(op);
}

/** Writer side (rpc, registered on every client in init; GMs only, by the sender the server names). */
async function onOp(op) { return applyHere(op); }
/** Ops that are safe to run twice: `set` (absolute values for one entry) and, since stage 6b, `clear` (the scene-change clear:
 *  a second run finds the stage empty and writes nothing). They go on the idempotent "set" query. */
export const IDEMPOTENT_OPS = Object.freeze(["set", "clear"]);
/** Writer side of the idempotent "set" query: a run twice (a takeover after the acting page died mid-run, moinen-sync D17)
 *  changes nothing more; a timeout is retried at the new writer page. Only IDEMPOTENT_OPS are accepted on this query. */
async function onSet(op) {
  if (!IDEMPOTENT_OPS.includes(op?.type)) throw new Error("badOp");
  return applyHere(op);
}

/**
 * Change the stage from any GM client. Resolves with the operation's result; rejects with
 * "notPermitted" (not a GM), "noWriter" (nobody online can write) or the operation's error.
 * On a page of the writer user the op runs here only when this is the user's acting page, else on that page (rpc).
 */
export async function stageOp(op) {
  if (!game.user.isGM) throw new Error("notPermitted");
  // `set` / `clear` go on their own idempotent query (same role, same queue on the writer, so the order of one page's ops holds).
  // Stage 6b: the clear is asked by the page that activated a scene; when the writer page is frozen at that moment its sibling
  // takes the request over (D17) and the idempotent query is also retried after a timeout (the takeover may take ~7 s).
  return askWriter(IDEMPOTENT_OPS.includes(op?.type) ? "set" : "op", op);
}

export function registerWriter() {
  handleWriter("op", onOp, { auth: (user) => !!user?.isGM });
  handleWriter("set", onSet, { auth: (user) => !!user?.isGM, idempotent: true });
}
