// ai-gen's "Pracownia" (UX phase 3, I-1): Talking Heads lists its own in-browser generation work there through
// api.jobs.register (feature-detected: an older ai-gen without it simply does not get the rows). Batches need nothing
// here: they are ai-gen batch records already, named by batchUiSpec (registerBatchUi).
// Rows: pictures being generated / cut out / getting their depth map in this browser (generate.mjs `progress`),
// failed or refused ones (until the next run), and paid Now pictures kept unprocessed (set.unprocessed: processed
// again for free from the workshop). Every row's action opens that character's expression workshop.
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt, SET } from "./art.mjs";
import { ANCHOR_KEY } from "./catalog.mjs";
import { STRIP_KEY } from "./strip.mjs";
import { POSE_KEY } from "./pose.mjs";

/** progress state -> Pracownia row state (ai-gen jobs-model STATES). */
const STATE = { generating: "running", processing: "processing", depth: "processing", failed: "error", refused: "refused" };

const loc = (k, fb) => (game.i18n.has?.(k) ? game.i18n.localize(k) : fb);
/** What the key is: "Wzorzec", "Mina: Uśmiech", "Pasek oczu", "Poza". */
function whatOf(key, labelOf) {
  const kind = key === ANCHOR_KEY ? "anchor" : key === STRIP_KEY ? "strip" : key === POSE_KEY ? "pose" : "expr";
  return { kind, text: labelOf({ kind, key }) };
}
/** The status word in the right gender (Polish: "wzorzec" and "pasek" are masculine, "mina" and "poza" feminine). */
function stateWord(kind, state) {
  const male = kind === "anchor" || kind === "strip";
  const k = male && game.i18n.has?.(`MTH.Gen.StatusM.${state}`) ? `MTH.Gen.StatusM.${state}` : `MTH.Gen.Status.${state}`;
  return loc(k, state);
}

/**
 * @param {Map<string, Map<string,string>>} progress  generate.mjs progress (actorUuid -> key -> state)
 * @param {(p:{kind:string,key:string}) => string} labelOf  batchItemKind without "then"
 * @param {Map<string, {batchId:string, at:number}>} [from]  bugfix H-11: failures that came from a partia
 *   ("actorUuid|key"): the row says "partia" (not "teraz") and replaces ai-gen's row of that partia for the character
 */
export function thJobRows(progress, labelOf, from = null) {
  const rows = [];
  const actorOf = (uuid) => { try { return foundry.utils.fromUuidSync?.(uuid) ?? null; } catch { return null; } };
  const seen = new Set();
  for (const [uuid, keys] of progress ?? []) {
    const actor = actorOf(uuid);
    for (const [key, state] of keys ?? []) {
      const st = STATE[state];
      if (!st) continue;
      const w = whatOf(key, labelOf);
      seen.add(`${uuid}|${key}`);
      const b = (st === "error" || st === "refused") ? from?.get?.(`${uuid}|${key}`) : null;
      rows.push({
        id: `${uuid}|${key}`, uuid, name: actor?.name ?? "", img: actor?.img ?? "", kind: "actor",
        // bugfix H-12: a failure from a partia says why (the partia's own row, folded into this one, said it)
        what: w.text, state: st, detail: st === "running" ? "" : [stateWord(w.kind, state), st === "error" ? b?.error : ""].filter(Boolean).join(": "),
        actionLabel: loc("MTH.Gen.Notify.OpenWorkshop", "Open the workshop"),
        ...(b?.batchId ? { mode: "batch", at: b.at, fold: { uuid, since: b.at, batchId: b.batchId } } : {})
      });
    }
  }
  // paid Now pictures whose processing failed: free to process again from the workshop
  for (const actor of game.actors ?? []) {
    const raw = actor.getFlag?.(MODULE_ID, "art");
    if (!raw?.sets) continue;
    const un = normalizeArt(raw).sets[SET]?.unprocessed ?? {};
    for (const [key, note] of Object.entries(un)) {
      if (seen.has(`${actor.uuid}|${key}`)) continue;
      const w = whatOf(key, labelOf);
      rows.push({
        id: `${actor.uuid}|${key}|unprocessed`, uuid: actor.uuid, name: actor.name, img: actor.img, kind: "actor",
        what: w.text, state: "retry", detail: [stateWord(w.kind, "unprocessed"), note?.error].filter(Boolean).join(": "),
        at: Number(note?.at) || 0, actionLabel: loc("MTH.Gen.Notify.OpenWorkshop", "Open the workshop")
      });
    }
  }
  return rows;
}

/**
 * Register with ai-gen's job registry when it has one. @returns {(() => void)|null} unregister
 * @param {object} api ai-gen api
 * @param {{progress:Map, labelOf:Function, openWorkshopFor:(uuid:string)=>Promise<void>}} deps
 */
let hooked = false;
export function registerJobSource(api, { progress, progressFrom = null, labelOf, openWorkshopFor }) {
  if (typeof api?.jobs?.register !== "function") return null;
  try {
    const off = api.jobs.register({
      id: MODULE_ID,
      title: game.modules.get(MODULE_ID)?.title ?? MODULE_ID,
      ownsNow: true,   // our Now calls go through ai-gen's generateImage: we describe them better (character + key)
      list: () => thJobRows(progress, labelOf, progressFrom),
      act: (rowId) => openWorkshopFor(String(rowId ?? "").split("|")[0])
    });
    if (!hooked) { hooked = true; Hooks.on(`${MODULE_ID}.genProgress`, () => globalThis.game?.modules?.get("moinens-ai-gen")?.api?.jobs?.changed?.()); }
    return off;
  } catch (e) {
    console.warn(`${MODULE_ID} | ai-gen job source`, e);
    return null;
  }
}
