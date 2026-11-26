// ai-gen UX phase 4 (I-3): the "Gotowość" board's Talking Heads cells. Pure (no Foundry; dev/test-expr-readiness.mjs).
// Built on the workshop's own status functions (expressionStatus, stripStatus, poseStatus, the pending rows of
// gen-plan, the eye frame's src rule), so the board and the workshop never disagree.
//
// Every function returns a readiness status {state, detail?, why?}: state = ready | missing | running | stale | error | n-a;
// `detail` = a short count ("6/8"); `why` = a code the Foundry side turns into the cell's tooltip text.
import { SET, expressionStatus } from "./art.mjs";
import { GENERATED_KEYS, ANCHOR_KEY } from "./catalog.mjs";
import { stripStatus, STRIP_KEY } from "./strip.mjs";
import { poseStatus, POSE_KEY } from "./pose.mjs";
import { pendingKeys } from "./gen-plan.mjs";

/** What is on its way for an actor: `pend` = pendingBatches rows + inFlightRows. {pics:Set, now:Set} (now = in this browser). */
export function onTheWay(pend = []) {
  const { pics } = pendingKeys((pend ?? []).filter((p) => p?.kind !== "unprocessed"));
  const now = new Set((pend ?? []).filter((p) => p?.kind === "now").map((p) => p.key));
  return { pics, now };
}
const runningOf = (way, key) => (way.pics.has(key) ? { state: "running", why: way.now.has(key) ? "now" : "batch" } : null);
const setOf = (art) => art?.sets?.[SET] ?? { items: {}, anchor: null };

/**
 * The anchor (neutral): missing, running, stale (made from another portrait than the actor's current one), ready.
 * `fail` = the newest failed try of the anchor {at, code} (a finished batch's item; ai-gen UX phase 4 fix R-04): when the
 * anchor is still missing or stale and the try is newer than it, the cell is an error ("refused" for a moderation refusal),
 * as the workshop tile says, instead of a plain gap the plan would send again unchanged.
 */
export function anchorCell(art, { pend = [], src = "", fail = null } = {}) {
  const way = onTheWay(pend);
  const run = runningOf(way, ANCHOR_KEY);
  if (run) return run;
  const set = setOf(art);
  if (set.unprocessed?.[ANCHOR_KEY]) return { state: "error", why: "unprocessed" };
  const gap = !set.anchor ? { state: "missing" } : set.anchor.src && src && set.anchor.src !== src ? { state: "stale", why: "oldPortrait" } : null;
  if (!gap) return { state: "ready" };
  if (fail && (!set.anchor || (Number(fail.at) || 0) > (Number(set.anchor.at) || 0))) return { state: "error", why: fail.code === "moderation" ? "refused" : fail.code === "cut" ? "cutFailed" : "failed" };
  return gap;
}

/** R-19 (phase 4 fix): a part made from the anchor is out of date when the anchor itself is (a new portrait). */
const anchorOld = (cell, anchorStale) => (anchorStale && cell.state === "ready" ? { ...cell, state: "stale", why: "anchorOld" } : cell);

/**
 * The expressions (`keys` = which ones count; default the whole catalogue): detail "have/n". running when one is on its
 * way, error when the anchor could not send some / a paid picture is unprocessed, stale when one is made from an older
 * anchor, missing when one is not there, ready when all are.
 */
export function exprCell(art, { pend = [], keys = GENERATED_KEYS, anchorStale = false } = {}) {
  const list = (keys?.length ? keys : GENERATED_KEYS).filter((k) => GENERATED_KEYS.includes(k));
  const set = setOf(art);
  const way = onTheWay(pend);
  let have = 0, old = 0;
  for (const k of list) {
    if (!set.items?.[k]) continue;
    have++;
    if (expressionStatus(art, k) === "oldAnchor") old++;
  }
  const detail = `${have}/${list.length}`;
  if (list.some((k) => way.pics.has(k))) return { state: "running", detail, why: list.some((k) => way.now.has(k)) ? "now" : "batch" };
  if (list.some((k) => set.unprocessed?.[k])) return { state: "error", detail, why: "unprocessed" };
  const failed = set.anchor?.thenFailed?.keys ?? [];
  if (failed.some((k) => list.includes(k) && !set.items?.[k])) return { state: "error", detail, why: "thenFailed" };
  if (have < list.length) return { state: "missing", detail };
  if (old) return { state: "stale", detail, why: "oldAnchor" };
  return anchorOld({ state: "ready", detail }, anchorStale);
}

/** A generated part (strip / pose) made before the current anchor: its reference has changed since. */
const olderThanAnchor = (gen, set) => !!(gen?.raw && set.anchor?.at && Number.isFinite(gen.at) && gen.at < set.anchor.at);

/** The VS eye strip. "manual" (set by hand) counts as ready; a refused / failed last try with no strip is an error. */
export function stripCell(art, { pend = [], anchorStale = false } = {}) {
  const run = runningOf(onTheWay(pend), STRIP_KEY);
  if (run) return run;
  const s = stripStatus(art);
  if (s === "missing") return { state: "missing" };
  if (s === "refused" || s === "failed") return { state: "error", why: s };
  if (olderThanAnchor(art.vsStripGen, setOf(art))) return { state: "stale", why: "oldAnchor" };
  // a strip / pose set by hand is the GM's own: a new portrait does not make it out of date
  return s === "manual" ? { state: "ready", why: "manual" } : anchorOld({ state: "ready" }, anchorStale);
}

/** The character intro's pose. Same rules as the strip. */
export function poseCell(art, { pend = [], anchorStale = false } = {}) {
  const run = runningOf(onTheWay(pend), POSE_KEY);
  if (run) return run;
  const s = poseStatus(art);
  if (s === "missing") return { state: "missing" };
  if (s === "refused" || s === "failed") return { state: "error", why: s };
  if (olderThanAnchor(art.introPoseGen, setOf(art))) return { state: "stale", why: "oldAnchor" };
  // a strip / pose set by hand is the GM's own: a new portrait does not make it out of date
  return s === "manual" ? { state: "ready", why: "manual" } : anchorOld({ state: "ready" }, anchorStale);
}

/**
 * The manual eye frame (on the VS picture `vsSrc`): n-a when the character has a strip (the strip wins on the VS),
 * stale when the frame was set on another picture (it is not used), missing when none, ready.
 */
export function eyesCell(art, { vsSrc = "" } = {}) {
  if (art?.vsStrip) return { state: "n-a", why: "hasStrip" };
  const e = art?.vsEyes;
  if (!e) return { state: vsSrc ? "missing" : "n-a", why: vsSrc ? undefined : "noPicture" };
  if (e.src !== vsSrc) return { state: "stale", why: "otherPicture" };
  return { state: "ready" };
}

/** The intro text (title / quote; the colour alone is not a text). */
export function introCell(intro) {
  const has = (v) => typeof v === "string" && v.trim().length > 0;
  return has(intro?.title) || has(intro?.quote) ? { state: "ready" } : { state: "missing" };
}

/**
 * The expressions a plan would make for an actor: the recipe's keys that are missing or made from an older anchor,
 * minus those on their way. With `anchorNew` (the anchor is made again in the same run) every recipe key counts.
 */
export function exprToMake(art, recipeKeys, { pend = [], anchorNew = false } = {}) {
  const set = setOf(art);
  const way = onTheWay(pend);
  return recipeKeys.filter((k) => GENERATED_KEYS.includes(k) && !way.pics.has(k)
    && (anchorNew || !set.items?.[k] || expressionStatus(art, k) === "oldAnchor"));
}
