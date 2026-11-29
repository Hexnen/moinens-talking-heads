// The ONE writer of the `spectacle` setting (plan §2.1, §3.1, §5). The same designated user as the stage
// (writer.mjs stageWriter: the active user with the highest role who may modify world settings) computes the plan:
// it is a GM and sees every combatant, so the payload is made, filtered and sanitised in one place, and every seat
// gets the same picture. Other GMs send only ids (a combat id, a token / actor UUID) as a v14 user query; players
// cannot ask for anything. Operations run in a strict queue like the stage's.
//   { type: "vs", combatId, force }        manual; force = a replay (ignores the per-combat switch and "already played")
//   { type: "vs", combatId, auto: true }   the round 0 -> 1 trigger (the writer calls itself)
//   { type: "intro", uuid, variant? }      a TokenDocument or Actor UUID; variant: an intro variant id, else the character's
//                                          own, else a rotation without repeats (intro-variants.mjs; history: `introRecent`)
//   { type: "stop" }                       stop the live show for everyone
import { MODULE_ID } from "../constants.mjs";
import { stageWriter } from "../writer.mjs";
import { actingTab, siblingStaysSilent } from "../tab-leader.mjs";
import { startShow, stopShow, clampLead, clampLength, normalizeShow } from "./show-state.mjs";
import { vsPayload } from "./cast-pure.mjs";
import { introPayload, introVariantOf, withColors } from "./intro-data.mjs";
import { resolveVariant, pushRecent, cleanVariant } from "./intro-variants.mjs";
import { recordsOf, recordOf, introOf, ownIntroOf, docsOf } from "./adapter.mjs";
import { tableNow, readShow, breakActive, SHOW_SETTING } from "./player.mjs";

export const QUERY_SHOW = `${MODULE_ID}.show`;
const get = (k, d) => { try { return game.settings.get(MODULE_ID, k); } catch { return d; } };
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
    // writer.mjs (bughunt r4); an automatic VS is dropped, the new writer sees the round change itself
    const writer = stageWriter();
    if (writer?.id !== game.user.id) {
      if (!writer) throw new Error("noWriter");
      if (op?.auto) return { ok: false, reason: "notWriter" };
      return writer.query(QUERY_SHOW, op, { timeout: 8000 });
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

/** Query handler (registered on every client in init): GMs only, and only on the writer. */
async function handleShowQuery(op, { user, timeout } = {}) {
  if (!user?.isGM) throw new Error("notPermitted");
  if (stageWriter()?.id !== game.user.id) throw new Error("notWriter");
  // the server delivers the query to every page of the writer user: only one of them writes (tab-leader.mjs, bughunt r4)
  await siblingStaysSilent(timeout);
  // a remote GM never triggers the automatic path: that one is the writer's own reaction to the round change
  const clean = { type: op?.type, combatId: typeof op?.combatId === "string" ? op.combatId : null, uuid: typeof op?.uuid === "string" ? op.uuid : null, force: op?.force === true, variant: cleanVariant(op?.variant),
    color: typeof op?.color === "string" ? op.color : "", color2: typeof op?.color2 === "string" ? op.color2 : "" };
  return applyHere(clean);
}

let asked = Promise.resolve();
/**
 * This page is a page of the writer user: run the op here only when this is the user's one acting page (tab-leader.mjs),
 * else send it to that page (a query to our own user reaches every page of it; only the acting one answers, see
 * handleShowQuery). Two pages of the writer must never each run their own write queue of the `spectacle` setting
 * (cleanup TH-9, as stageOp in writer.mjs). The election answers asynchronously: ops of this page keep their call order.
 */
async function hereOrActingPage(op, writer) {
  const turn = asked.then(() => actingTab());
  asked = turn.catch(() => {});
  if (await turn) return applyHere(op);
  return writer.query(QUERY_SHOW, op, { timeout: 8000 });
}

/** Any GM: run a show operation on the writer. Rejects notPermitted / noWriter / writerSilent:<name> / the op's error. */
export async function showOp(op) {
  if (!game.user.isGM) throw new Error("notPermitted");
  const writer = stageWriter();
  if (!writer) throw new Error("noWriter");
  if (writer.id === game.user.id) return hereOrActingPage(op, writer);
  const silent = (e, who) => {
    if (!/time/i.test(String(e?.message))) return e;
    const err = new Error("writerSilent"); err.writer = who.name; return err;
  };
  try { return await writer.query(QUERY_SHOW, op, { timeout: 8000 }); }
  catch (e) {
    // our view of the writer was a moment behind (a hand-over): ask the current one once more, as stageOp does (bughunt r4)
    if (e?.message !== "notWriter") throw silent(e, writer);
    const now = stageWriter();
    if (!now) throw new Error("noWriter");
    if (now.id === writer.id) throw e;
    if (now.id === game.user.id) return hereOrActingPage(op, now);
    try { return await now.query(QUERY_SHOW, op, { timeout: 8000 }); } catch (e2) { throw silent(e2, now); }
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
  if (stageWriter()?.id !== game.user.id) return;
  // the writer user may be logged in on several pages: the page that issued the round change acts (issuedHere); a change
  // from anyone else is acted on by the writer user's one acting page (tab-leader.mjs; bughunt r4)
  const acts = userId === game.user.id ? Promise.resolve(mine) : actingTab();
  acts.then((yes) => yes ? applyHere({ type: "vs", combatId: combat.id, auto: true }) : null).catch((e) => {
    console.warn(`${MODULE_ID} | auto VS`, e);
    // wave 2 T2: too many shows already wait; the VS is not used up (playedAt unset), the GM can play it by hand
    if (e?.message === "queueFull") ui.notifications?.warn(game.i18n.localize("MTH.Show.Err.queueFullVs"));
  });
}

export function registerShowWriter() {
  CONFIG.queries[QUERY_SHOW] = handleShowQuery;
  Hooks.on("createCombat", (c) => known.set(c.id, Number(c.round) || 0));
  Hooks.on("deleteCombat", (c) => known.delete(c.id));
  Hooks.on("preUpdateCombat", onPreUpdateCombat);
  Hooks.on("updateCombat", onUpdateCombat);
  Hooks.once("ready", () => { for (const c of game.combats ?? []) known.set(c.id, Number(c.round) || 0); });
}

export { normalizeShow };
