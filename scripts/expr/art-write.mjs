// Expressions generation, part of generate.mjs (cleanup TH-17): the art flag write queue and the stage refresh.
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt } from "./art.mjs";
import { patchUpdate } from "../flag-patch.mjs";

// ------------------------------------------------------------------------------------------------ flag queue

let chain = Promise.resolve();
/**
 * Read the actor's art fresh, change it (pure fn -> new art or null), save it. Serialised on this page; the change is built
 * when the write runs, not when it is queued. Only the paths that changed are written (scripts/flag-patch.mjs; cleanup
 * TH-6): a whole-flag write from this page's copy would drop what another page / GM wrote to other keys meanwhile.
 */
export function writeArt(actor, change) {
  const run = chain.then(async () => {
    const fresh = game.actors.get(actor.id) ?? actor;
    const raw = fresh.getFlag(MODULE_ID, "art");
    const stored = raw === undefined ? undefined : structuredClone(raw);   // the change fn never sees (or edits) the stored copy
    const next = change(normalizeArt(raw === undefined ? undefined : structuredClone(raw)));
    if (!next) return null;
    const upd = patchUpdate(`flags.${MODULE_ID}.art`, stored, next);
    if (Object.keys(upd).length) await fresh.update(upd);
    return next;
  });
  chain = run.catch(() => {});
  return run;
}

/** Busts on stage that show this actor's `key` get the new files (one `set` each through the writer). */
async function refreshStage(actor, key) {
  const api = game.modules.get(MODULE_ID)?.api;
  if (!api) return;
  for (const e of Object.values(api.getState().entries)) {
    if (e.actorUuid !== actor.uuid || e.emotion !== key) continue;
    try { await api.setExpression(e.id, key); } catch (err) { console.warn(`${MODULE_ID} | refresh stage after generation`, err); }
  }
}

// shared with the other parts of the generate.mjs split (cleanup TH-17)
export { refreshStage };
