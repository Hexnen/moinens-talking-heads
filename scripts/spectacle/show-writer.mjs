// The ONE writer of the `spectacle` setting (plan §2.1, §3.1, §5). The same designated user as the stage
// (th-sync.mjs stageWriter: the active user with the highest role who may modify world settings) computes the plan:
// it is a GM and sees every combatant, so the payload is made, filtered and sanitised in one place, and every seat
// gets the same picture. Other GMs send only ids (a combat id, a token / actor UUID) as a v14 user query; players
// cannot ask for anything. Operations run in a strict queue like the stage's.
//   { type: "vs", combatId, force }        manual; force = a replay (ignores the per-combat switch and "already played")
//   { type: "vs", combatId, auto: true }   the round 0 -> 1 trigger (the writer calls itself)
//   { type: "intro", uuid, variant? }      a TokenDocument or Actor UUID; variant: an intro variant id, else the character's
//                                          own, else a rotation without repeats (intro-variants.mjs; history: `introRecent`)
//   { type: "stop" }                       stop the live show for everyone
import { MODULE_ID, setting } from "../constants.mjs";
import { stageWriter, isWriterUser, writerPage, handleWriter, askWriter } from "../th-sync.mjs";
import { startShow, stopShow, clampLead, clampLength, normalizeShow } from "./show-state.mjs";
import { vsPayload } from "./cast-pure.mjs";
import { introPayload, introVariantOf, withColors } from "./intro-data.mjs";
import { resolveVariant, pushRecent, cleanVariant } from "./intro-variants.mjs";
import { recordsOf, recordOf, introOf, ownIntroOf, docsOf } from "./adapter.mjs";
import { tableNow, readShow, breakActive, SHOW_SETTING } from "./player.mjs";

export const QUERY_SHOW = `${MODULE_ID}.show`;
const get = setting; // (key, fallback): the module's one settings read (constants.mjs, cleanup TH-8)
export const vsFlag = (combat) => { try { return combat?.getFlag?.(MODULE_ID, "vs") ?? {}; } catch { return {}; } };

let chain = Promise.resolve();
const inFlight = new Set(); // combat ids whose auto VS is being written (several YZE updates in one start)

async function write(req) {
  const { show, error } = startShow(readShow(), { ...req, tableMs: clampLength(req.kind, get(req.kind === "vs" ? "vsLength" : "introLength")) },
    { now: tableNow(), lead: clampLead(get("spectacleLead")), newId: () => foundry.utils.randomID(12) });
  if (error) throw new Error(error);
  await game.settings.set(MODULE_ID, SHOW_SETTING, show);
  return show;
}

async function opVs(op) {
  const combat = game.combats.get(op.combatId);
  if (!combat) throw new Error("noCombat");
  const flag = vsFlag(combat);
  if (op.auto && (!get("vsAuto", true) || (!combat.scene && !combat.active))) return { ok: false, reason: "notDue" };
  // a technical break: every seat would drop the show, so the automatic VS is not used up (playedAt stays unset; review S10)
  if (op.auto && breakActive()) return { ok: false, reason: "notDue" };
  if (!op.force && (flag.off === true || Number(flag.playedAt) > 0 || inFlight.has(combat.id))) return { ok: false, reason: "notDue" };
  inFlight.add(combat.id);
  try {
    const payload = vsPayload(recordsOf(combat), { names: get("vsNames", true) !== false });
    const empty = !payload.sides.heroes.length || !payload.sides.foes.length;
    const base = { kind: "vs", combatId: combat.id, sceneId: combat.scene?.id ?? null };
    let show;
    if (empty && op.auto) show = await write({ ...base, skip: true });                   // seats waiting for this VS hear "end" now
    else if (!payload.sides.heroes.length && !payload.sides.foes.length) throw new Error("emptyCast");
    else show = await write({ ...base, payload });
    // only the one key (cleanup TH-7): writing the whole flag from `flag` (read before the show was written) would put
    // back an `off` another GM switched meanwhile
    if (!(Number(flag.playedAt) > 0)) await combat.setFlag(MODULE_ID, "vs.playedAt", Date.now());
    return { ok: !show.skip, id: show.id, skip: show.skip, at: show.at };
  } finally { inFlight.delete(combat.id); }
}

async function opIntro(op) {
  const doc = await fromUuid(op.uuid);
  const { actor, token } = docsOf(doc);
  if (!actor) throw new Error("notActor");
  const record = recordOf(token ?? actor), intro = introOf(token ?? actor), own = ownIntroOf(token ?? actor);
  // the variant is chosen HERE, once, and travels in the payload: every seat plays the same one
  const recent = get("introRecent", []);
  const { variant } = resolveVariant({ requested: op.variant, own: introVariantOf(record, intro, own), recent: Array.isArray(recent) ? recent : [] });
  // v6: api.intro.play's colour overrides (each "" = the character's own)
  const tint = { color: op.color, color2: op.color2 };
  const payload = introPayload(record, withColors(intro, tint), withColors(own, tint), variant);
  const show = await write({ kind: "intro", combatId: null, sceneId: token?.parent?.id ?? null, payload });
  try { await game.settings.set(MODULE_ID, "introRecent", pushRecent(recent, variant)); } catch (e) { console.warn(`${MODULE_ID} | intro rotation`, e); }
  return { ok: true, id: show.id, at: show.at, variant };
}

/** { type: "logo" }: the logo intro for everyone (every scene); the picture is the world's "logoIntroImage" setting. */
async function opLogo() {
  const show = await write({ kind: "logo", combatId: null, sceneId: null, payload: { img: get("logoIntroImage", "") } });
  return { ok: true, id: show.id, at: show.at };
}

async function opStop() {
  const next = stopShow(readShow(), tableNow());
  if (!next) return { ok: false, reason: "nothingLive" };
  await game.settings.set(MODULE_ID, SHOW_SETTING, next);
  return { ok: true, id: next.id, stopped: next.stopped };
}

function applyHere(op) {
  const run = chain.then(() => {
    // the designated writer may have changed while this op waited in the queue (a higher-ranked GM connected): a write
    // here now would race the new writer's own read-modify-write of the setting, so the op goes to it instead, as in
    // writer.mjs (bughunt r4): notWriter makes the asker (rpc) send it to the new writer once; an automatic VS is
    // dropped, the new writer sees the round change itself
    if (!isWriterUser()) {
      if (!stageWriter()) throw new Error("noWriter");
      if (op?.auto) return { ok: false, reason: "notWriter" };
      throw new Error("notWriter");
    }
    switch (op?.type) {
      case "vs": return opVs(op);
      case "intro": return opIntro(op);
      case "logo": return opLogo();
      case "stop": return opStop();
      default: throw new Error("badOp");
    }
  });
  chain = run.catch(() => {});
  return run;
}

/** Writer side (rpc "show", registered on every client in init): GMs only (auth, by the sender the server names); rpc runs
 *  it on the writer user's one acting page, in its own queue (sync pilot: the old hand-written query, cleanup TH-1/TH-9). */
function onShow(op, { local, sender } = {}) {
  // this page's own call (showOp on the writer's acting page) runs as given, as before
  if (local) return applyHere(op);
  // a remote GM never triggers the automatic path: that one is the writer's own reaction to the round change. A page of
  // the writer user itself (the auto VS issued on its non-acting page) may: it is the same user.
  const clean = { type: op?.type, combatId: typeof op?.combatId === "string" ? op.combatId : null, uuid: typeof op?.uuid === "string" ? op.uuid : null, force: op?.force === true, variant: cleanVariant(op?.variant),
    color: typeof op?.color === "string" ? op.color : "", color2: typeof op?.color2 === "string" ? op.color2 : "" };
  if (op?.auto === true && sender?.id === game.user.id) clean.auto = true;
  return applyHere(clean);
}

/**
 * Any GM: run a show operation on the writer. Rejects notPermitted / noWriter / writerSilent:<name> / the op's error.
 * A page of the writer user runs it here only when this is the user's one acting page, else the acting page runs it (rpc;
 * two pages of the writer must never each run their own write queue of the `spectacle` setting: cleanup TH-9). Ops of
 * one page keep their call order (rpc).
 */
export async function showOp(op) {
  if (!game.user.isGM) throw new Error("notPermitted");
  try { return await askWriter("show", op); }
  catch (e) {
    if (e?.message !== "timeout") throw e;
    const err = new Error("writerSilent"); err.writer = stageWriter()?.name ?? "?"; throw err;
  }
}

/* ---------------- the automatic VS: round 0 -> >= 1, seen by every client, acted on by the writer ---------------- */
const known = new Map(); // combat id -> the round this client last saw
// combat ids whose round update THIS page issued (preUpdate runs only on the issuing page): when the writer user is
// logged in on two pages, only the page that clicked acts, the other one skips (bughunt r3: doubled auto VS)
const issuedHere = new Set();
function onPreUpdateCombat(combat, changes) {
  if (combat?.id && changes?.round !== undefined) issuedHere.add(combat.id);
}
function onUpdateCombat(combat, changes, options, userId) {
  if (!combat || changes?.round === undefined) return;
  const mine = issuedHere.delete(combat.id);
  const to = Number(combat.round) || 0;
  const from = known.has(combat.id) ? known.get(combat.id) : (to === 1 ? 0 : to);
  known.set(combat.id, to);
  if (!(from === 0 && to >= 1)) return;
  if (!isWriterUser()) return;
  // the writer user may be logged in on several pages: the page that issued the round change triggers (issuedHere); a
  // change from anyone else is triggered by the writer user's one acting page (bughunt r4). Either way it is written by
  // the acting page's one queue (rpc: locally there, else a query to the own user; cleanup TH-9). No retry: after a
  // hand-over the new writer sees the round change itself.
  const acts = userId === game.user.id ? Promise.resolve(mine) : writerPage();   // the writer page (role "stage", stage 6b)
  acts.then((yes) => yes ? askWriter("show", { type: "vs", combatId: combat.id, auto: true }, { retries: 0 }) : null).catch((e) => {
    console.warn(`${MODULE_ID} | auto VS`, e);
    // wave 2 T2: too many shows already wait; the VS is not used up (playedAt unset), the GM can play it by hand
    if (e?.message === "queueFull") ui.notifications?.warn(game.i18n.localize("MTH.Show.Err.queueFullVs"));
  });
}

export function registerShowWriter() {
  handleWriter("show", onShow, { auth: (user) => !!user?.isGM });
  Hooks.on("createCombat", (c) => known.set(c.id, Number(c.round) || 0));
  Hooks.on("deleteCombat", (c) => known.delete(c.id));
  Hooks.on("preUpdateCombat", onPreUpdateCombat);
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.once("ready", () => { for (const c of game.combats ?? []) known.set(c.id, Number(c.round) || 0); });
}

export { normalizeShow };
