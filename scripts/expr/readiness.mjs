// ai-gen UX phase 4 (I-3): Talking Heads' columns on Moinens AI Gen's "Gotowość" board: anchor, expressions, VS strip,
// eye frame (manual), intro pose and intro text (manual). Feature-detected both ways: an ai-gen without api.readiness
// gets nothing (the workshop works as before); the board without Talking Heads simply has no such columns.
// Statuses come from readiness-status.mjs (the workshop's own status functions); plans are priced with the workshop's
// own estimates; runs go through the workshop's own flows (runBatch / runNow / submitStrip / runStripNow / submitPose /
// runPoseNow). The board confirmed the total before; the workshop's per-run limit (cap) still applies per character.
// Phase 4.2 (I-5, adversary TH #1): ai-gen's plan engine calls run() per column with every actor whose turn it is; the
// Batch parts go out as ONE partia per column and model (all anchors together, all expressions together ...), built
// with the workshop's own item builders (anchorBatchItem, exprBatchItems, stripBatchItem, poseBatchItem). The plan
// chains the stages itself (expressions, strip and pose wait for the anchor's cell to be ready), so a strip or pose is
// always made from the new anchor (adversary TH #4). Teraz parts run one actor after another, as before.
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt, SET } from "./art.mjs";
import { GENERATED_KEYS, KEY_COLORS, DEFAULT_LEVEL, cleanKeyId } from "./catalog.mjs";
import { planJobs, inFlightRows, overCap } from "./gen-plan.mjs";
import { STRIP_DEFAULTS } from "./strip.mjs";
import { POSE_DEFAULTS, poseRefPaths, fileLabel } from "./pose.mjs";
import { DEPTH_CHOICES, cleanDepthEngine, cleanDepthMode, APPROVE_SLACK } from "./depth-plan.mjs";
import { kindBatchFailures } from "./strip.mjs";
import {
  APPLY_ID, aigen, sourceOf, imageSize, estimateFor, runNow, pendingBatches, progress, startPolling, estimateGenDepth,
  estimateStrip, runStripNow, estimatePose, runPoseNow, poseRefFor,
  anchorBatchItem, exprBatchItems, stripBatchItem, poseBatchItem, submitCastBatch
} from "./generate.mjs";
import { anchorCell, exprCell, stripCell, poseCell, eyesCell, introCell, exprToMake } from "./readiness-status.mjs";
import { TH_ID, CUSTOM_ID, prefsFromRecipe, fitPrefsWith, levelsOf, recipeKeys, wantsPart } from "./recipe.mjs";
import { makeT } from "../util.mjs";

const L = makeT("MTH.Ready.");
/**
 * ai-gen bugfix L-4: a quality word as label data. The plan stores the key + data (ai-gen plan.mjs jobLabel) so a stored
 * plan is shown in the language of the browser that renders it; `qText` is the same word for the label made now.
 */
const qRef = (q) => ({ i18n: `AIIMG.Quality.${q}`, raw: String(q ?? ""), lower: true });
const qText = (q) => (game.i18n.has(`AIIMG.Quality.${q}`) ? game.i18n.localize(`AIIMG.Quality.${q}`).toLocaleLowerCase() : String(q ?? ""));
const DEFAULT_CANVAS = Object.freeze({ w: 1024, h: 1536 });
const r6 = (v) => Math.round(v * 1e6) / 1e6;
/** A plan's run may cost at most this much over the price it was approved at (rounding only; R-18). */
const PLAN_SLACK = APPROVE_SLACK;   // one rule with the workshop's own depth step (p4fix2)

let deps = null;   // {prefs: () => workshop prefs, openWorkshop: (actor, {focus}) => void}

const artOf = (actor) => normalizeArt(actor?.getFlag?.(MODULE_ID, "art"));
const pendOf = (actor, art) => [...pendingBatches(actor.uuid), ...inFlightRows(progress.get(actor.uuid), art)];

/** Workshop prefs for a recipe ("Własny" = the workshop's own saved settings), fitted to the models that exist. */
export function prefsFor(recipe) {
  const base = deps?.prefs?.() ?? {};
  const p = !recipe || recipe.id === CUSTOM_ID ? { ...base } : prefsFromRecipe(recipe, base);
  return fitPrefsWith(p, aigen()?.providers, { stripDefaults: STRIP_DEFAULTS, poseDefaults: POSE_DEFAULTS });
}
const specMode = (p) => (p.mode === "batch" ? "batch" : "fast");
const tierOf = (recipe, col) => recipe?.assets?.[col]?.tier ?? "type";

async function canvasOf(actor, { fresh = false, anchor = false } = {}) {
  const set = artOf(actor).sets[SET];
  if (!anchor && set.canvas && !fresh) return set.canvas;
  const src = sourceOf(actor);
  return (src ? await imageSize(src).catch(() => null) : null) ?? set.canvas ?? DEFAULT_CANVAS;
}

/** Paid depth maps through the API for `n` pictures: {perMap, cost, mode} (0 for the browser engine). Throws when unknown. */
async function depthPrice(p, canvas, n) {
  if (!n || cleanDepthEngine(p.depthEngine) !== "generative") return { perMap: 0, cost: 0, n: 0 };
  const g = await estimateGenDepth(canvas, cleanDepthMode(p.depthMode));
  if (!g.ok || !Number.isFinite(g.perMap)) throw new Error(L("Err.depthPrice", { error: g.error ?? "" }));
  return { perMap: g.perMap, cost: r6(g.perMap * n), n, mode: g.mode };
}

/** The kind of an error for ai-gen's plan (phase 4 fix R-04): the free way out it offers instead of paying again. */
const CODE_OF = { refused: "refused", unprocessed: "unprocessed" };
const statusText = (st) => {
  const out = st.why && game.i18n.has(`MTH.Ready.Why.${st.why}`) ? { ...st, title: L(`Why.${st.why}`) } : { ...st };
  if (out.state === "error" && CODE_OF[st.why]) out.code = CODE_OF[st.why];
  return out;
};

/** The newest failed anchor try of this actor in ai-gen's finished batch records: {at, code} or null (R-04). */
function anchorFail(actor) {
  let best = null;
  let list = [];
  try { list = aigen()?.batch?.listBatches?.() ?? []; } catch { list = []; }
  for (const rec of list) {
    for (const f of kindBatchFailures(rec, APPLY_ID, "anchor")) {
      if (f.actorUuid !== actor.uuid) continue;
      const at = Number(rec.finishedAt ?? rec.updatedAt ?? rec.createdAt) || 0;
      if (!best || at > best.at) best = { at, code: f.code };
    }
  }
  return best;
}
const anchorOf = (actor, art) => anchorCell(art, { pend: pendOf(actor, art), src: sourceOf(actor), fail: anchorFail(actor) });
/** R-19: a new portrait makes the anchor stale, and with it everything made from the anchor. */
const anchorStale = (actor, art) => anchorOf(actor, art).state === "stale";

// ------------------------------------------------------------------------------------------------ plans

async function planAnchor(actor, recipe) {
  const art = artOf(actor);
  const st = anchorOf(actor, art);
  // an unprocessed paid anchor is processed again in the workshop (free); a refused one needs a changed portrait or
  // description first (the plan shows the refusal); a failed one may simply be tried again
  if (!["missing", "stale"].includes(st.state) && !(st.state === "error" && (st.why === "failed" || st.why === "cutFailed"))) return [];
  const p = prefsFor(recipe);
  const canvas = await canvasOf(actor, { anchor: true });
  const est = estimateFor(canvas, planJobs({ keys: [], anchor: true, keyColor: cleanKeyId(p.keyColor) }), p);
  const d = await depthPrice(p, canvas, 1);
  if (!Number.isFinite(est.anchor)) throw new Error(L("Err.price"));
  const cost = r6(est.anchor + d.cost);
  return [{
    column: "anchor", label: L("Plan.anchor", { q: qText(p.anchorQuality) }), labelKey: "MTH.Ready.Plan.anchor", labelData: { q: qRef(p.anchorQuality) }, count: 1 + d.n, mode: specMode(p), tier: tierOf(recipe, "anchor"),
    deps: ["portrait"], est: { cost, low: cost, source: est.source === "table" ? "table" : "learned", n: 1 + d.n },
    params: { prefs: p, depthPerMap: d.perMap, depthN: d.n }
  }];
}

async function planExpressions(actor, recipe) {
  const art = artOf(actor);
  const set = art.sets[SET];
  const custom = !recipe || recipe.id === CUSTOM_ID;
  const want = custom ? GENERATED_KEYS.slice() : recipeKeys(recipe);
  // R-19: with a stale anchor (a new portrait) every wanted expression is made again from the new anchor
  const keys = exprToMake(art, want, { pend: pendOf(actor, art), anchorNew: anchorStale(actor, art) });
  if (!keys.length) return [];
  const lv = custom ? {} : levelsOf(recipe);
  const levels = Object.fromEntries(keys.map((k) => [k, custom ? (set.items[k]?.level ?? DEFAULT_LEVEL) : lv[k]]));
  const p = prefsFor(recipe);
  const canvas = await canvasOf(actor);
  const est = estimateFor(canvas, planJobs({ keys, levels, anchor: false, keyColor: cleanKeyId(p.keyColor) }), p);
  const d = await depthPrice(p, canvas, keys.length);
  if (!Number.isFinite(est.expressions)) throw new Error(L("Err.price"));
  const cost = r6(est.expressions + d.cost);
  return [{
    column: "expressions", label: L("Plan.expressions", { n: keys.length, q: qText(p.quality) }), labelKey: "MTH.Ready.Plan.expressions", labelData: { n: keys.length, q: qRef(p.quality) }, count: keys.length + d.n, mode: specMode(p),
    tier: tierOf(recipe, "expressions"), deps: ["anchor"], est: { cost, low: cost, source: est.source === "table" ? "table" : "learned", n: keys.length + d.n },
    params: { prefs: p, keys, levels, depthPerMap: d.perMap, depthN: d.n }
  }];
}

const stripOpts = (p) => ({ provider: p.stripProvider || STRIP_DEFAULTS.provider, model: p.stripModel || STRIP_DEFAULTS.model, quality: p.stripQuality || STRIP_DEFAULTS.quality, mode: p.mode });
const poseOpts = (p) => ({ provider: p.poseProvider || POSE_DEFAULTS.provider, model: p.poseModel || POSE_DEFAULTS.model, quality: p.poseQuality || POSE_DEFAULTS.quality, mode: p.mode, keyColor: cleanKeyId(p.keyColor) });

/** Strip / pose: one picture; made from the anchor when the recipe makes one (else from the portrait, like the workshop). */
async function planPart(actor, recipe, column) {
  const art = artOf(actor);
  const o = { pend: pendOf(actor, art), anchorStale: anchorStale(actor, art) };
  const cell = column === "strip" ? stripCell(art, o) : poseCell(art, o);
  if (!["missing", "stale", "error"].includes(cell.state)) return [];
  const p = prefsFor(recipe);
  const opts = column === "strip" ? stripOpts(p) : poseOpts(p);
  const poseRef = column === "pose" ? poseRefFor(actor, p.keyColor) : null;
  const e = column === "strip" ? estimateStrip(opts) : estimatePose(opts, poseRefPaths(poseRef).length || 1);
  if (!e.ok || !Number.isFinite(e.cost)) throw new Error(e.error || L("Err.price"));
  const fromAnchor = !!art.sets[SET].anchor || wantsPart(recipe, "anchor") || (recipe?.id === CUSTOM_ID);
  // the GM's pose reference is model input: the plan line names it (and its price counts it as one more reference)
  const lk = poseRef?.pose ? "poseRef" : column, file = poseRef?.pose ? fileLabel(poseRef.pose) : undefined;
  return [{
    column, label: L(`Plan.${lk}`, { q: qText(e.quality), file }), labelKey: `MTH.Ready.Plan.${lk}`, labelData: { q: qRef(e.quality), ...(file ? { file } : {}) }, count: 1, mode: e.mode === "batch" ? "batch" : "fast", tier: tierOf(recipe, column),
    deps: fromAnchor ? ["anchor"] : ["portrait"], est: { cost: r6(e.cost), low: r6(e.cost), source: "learned", n: 1 },
    params: { prefs: p }
  }];
}

// ------------------------------------------------------------------------------------------------ runs

/** An error as a failed entry; ai-gen's limit / slot refusals keep their code (the plan waits for the GM / a slot). */
const failEntry = (id, e) => ({ id, error: String(e?.message ?? e), ...(e?.aiimgLimit ? { code: "limit" } : e?.code === "slots" ? { code: "slots" } : {}) });

/**
 * One actor's specs through the workshop's flows. Batch parts are not sent here: they are added to `cast` (one partia per
 * column + model + quality across the actors of this call). -> {ok: ids, failed: [{id, error, code?}]}
 */
async function runActor(actor, specs, cast) {
  const out = { ok: [], failed: [] };
  const fail = (list, error) => { for (const s of list) out.failed.push(failEntry(s.id, error)); };
  const by = Object.fromEntries(specs.map((s) => [s.column, s]));
  const p = fitPrefsWith({ ...(specs[0]?.params?.prefs ?? prefsFor(null)) }, aigen()?.providers, { stripDefaults: STRIP_DEFAULTS, poseDefaults: POSE_DEFAULTS });
  const total = specs.reduce((a, s) => a + (Number(s.est?.cost) || 0), 0);
  if (overCap(total, p.cap)) { fail(specs, L("Err.overCap", { cap: `$${Number(p.cap).toFixed(2)}` })); return out; }
  const pics = [by.anchor, by.expressions].filter(Boolean);
  if (pics.length) {
    try {
      const art = artOf(actor);
      const keys = by.expressions ? exprToMake(art, by.expressions.params.keys ?? [], { pend: pendOf(actor, art) }) : [];
      const levels = by.expressions?.params?.levels ?? {};
      const anchor = !!by.anchor;
      if (!anchor && !art.sets[SET].anchor) throw new Error(L("Err.noAnchor"));
      if (!anchor && !keys.length) { out.ok.push(...pics.map((s) => s.id)); }
      else {
        const jobs = planJobs({ keys, levels, anchor, keyColor: cleanKeyId(p.keyColor) });
        const canvas = await canvasOf(actor, { fresh: true, anchor });
        const run = { ...p, mode: p.mode === "batch" && aigen().providers.supportsBatchFor(p.provider, p.model) ? "batch" : "now" };
        if (cleanDepthEngine(run.depthEngine) === "generative") {
          const planned = Math.max(...pics.map((s) => Number(s.params?.depthPerMap) || 0));
          const g = await estimateGenDepth(canvas, cleanDepthMode(run.depthMode));
          if (!g.ok) throw new Error(L("Err.depthPrice", { error: g.error ?? "" }));
          // the plan approved exactly this price (re-priced at its turn): only rounding may differ (ai-gen phase 4 fix R-18;
          // the workshop's later depth step asks with the same APPROVE_SLACK since p4fix2)
          if (planned > 0 && g.perMap > planned * PLAN_SLACK + 1e-9) throw new Error(L("Err.priceChanged"));
          run.depthGen = { approved: g.perMap, mode: g.mode === "batch" ? "batch" : "now" };
        }
        if (run.mode === "batch") {
          // all actors' anchors in one partia, all their expressions in another (one per model + quality)
          if (anchor) cast.add("anchor", { provider: run.provider, model: run.model, quality: run.anchorQuality }, [await anchorBatchItem(actor, jobs, run)], pics.map((s) => s.id));
          else cast.add("expr", { provider: run.provider, model: run.model, quality: run.quality }, exprBatchItems(actor, jobs.items, run), pics.map((s) => s.id));
        } else {
          const r = await runNow(actor, jobs, run);
          if (r.done.length || !r.failed.length) out.ok.push(...pics.map((s) => s.id));
          else fail(pics, r.failed.map((f) => `${f.key}: ${f.error}`).join("; "));
        }
      }
    } catch (e) { console.error(`${MODULE_ID} | readiness run`, e); fail(pics, e); }
  }
  for (const column of ["strip", "pose"]) {
    const s = by[column];
    if (!s) continue;
    try {
      const opts = column === "strip" ? stripOpts(p) : poseOpts(p);
      const e = column === "strip" ? estimateStrip(opts) : estimatePose(opts, poseRefPaths(poseRefFor(actor, p.keyColor)).length || 1);
      if (!e.ok) throw new Error(e.error || L("Err.price"));
      if (e.mode === "batch") {
        // the reference is resolved now: the anchor (the plan sends this only after the anchor's cell is ready)
        const item = column === "strip" ? await stripBatchItem(actor, opts) : await poseBatchItem(actor, opts);
        cast.add(column, { provider: opts.provider, model: opts.model, quality: opts.quality }, [item], [s.id]);
      } else {
        const r = await (column === "strip" ? runStripNow(actor, opts) : runPoseNow(actor, opts));
        // the flow recorded why (provider error, refusal) on the art: the plan's failure row says it, not just "failed"
        const why = () => String((column === "strip" ? artOf(actor).vsStripGen : artOf(actor).introPoseGen)?.error?.text ?? "");
        if (r?.ok) out.ok.push(s.id); else fail([s], r?.error || why() || L("Err.failed"));
      }
    } catch (e) { console.error(`${MODULE_ID} | readiness ${column}`, e); fail([s], e); }
  }
  return out;
}

/** The partie of one run call: kind + provider + model + quality -> items of every actor (and the spec ids they carry). */
function castCollector() {
  const groups = new Map();
  return {
    groups,
    add(kind, group, items, ids) {
      const k = `${kind}|${group.provider}|${group.model}|${group.quality}`;
      const g = groups.get(k) ?? { group, items: [], ids: new Set() };
      g.items.push(...items);
      for (const id of ids) g.ids.add(id);
      groups.set(k, g);
    }
  };
}

async function runSpecs(specs) {
  const out = { ok: [], failed: [] };
  const groups = new Map();
  for (const s of specs) { const l = groups.get(s.actorUuid) ?? []; l.push(s); groups.set(s.actorUuid, l); }
  const cast = castCollector();
  for (const [uuid, list] of groups) {
    const actor = await fromUuid(uuid).catch(() => null);
    if (!actor) { for (const s of list) out.failed.push({ id: s.id, error: L("Err.gone") }); continue; }
    const r = await runActor(actor, list, cast);
    out.ok.push(...r.ok); out.failed.push(...r.failed);
  }
  // one partia per kind + model + quality, for every actor of this call (adversary TH #1: slots follow the work)
  for (const g of cast.groups.values()) {
    try { await submitCastBatch(g.group, g.items); out.ok.push(...g.ids); }
    catch (e) { console.error(`${MODULE_ID} | readiness partia`, e); for (const id of g.ids) out.failed.push(failEntry(id, e)); }
  }
  if (cast.groups.size) startPolling();
  // a spec in a partia that failed and in another that went out (anchor + expressions of one actor): failed wins
  const bad = new Set(out.failed.map((f) => f.id));
  out.ok = [...new Set(out.ok)].filter((id) => !bad.has(id));
  return out;
}

// ------------------------------------------------------------------------------------------------ registration

/** The expressions a recipe asks for (the board counts only these: "6/6", not "6/8"); none / Własny = the whole catalogue. */
export const wantedKeys = (recipe) => (!recipe || recipe.id === CUSTOM_ID ? GENERATED_KEYS.slice() : recipeKeys(recipe));

const exprItems = () => GENERATED_KEYS.map((k) => ({ key: k, label: game.i18n.localize(`MTH.Expr.${k}`) }));

function columns() {
  const open = (focus) => (actor) => deps?.openWorkshop?.(actor, { focus });
  const status = (fn) => (actor) => { const art = artOf(actor); return statusText(fn(actor, art)); };
  return [
    {
      key: "anchor", order: 100, icon: "fa-solid fa-user", deps: ["portrait"],
      label: () => L("Col.anchor"),
      status: status((actor, art) => anchorOf(actor, art)),
      previews: (actor) => [artOf(actor).sets[SET].anchor?.img].filter(Boolean),
      open: open("anchor"), plan: (actor, recipe) => planAnchor(actor, recipe), run: runSpecs,
      recipe: { tiers: true, options: [{ key: "keyColor", type: "select", label: () => L("Opt.keyColor"), default: "cyan",
        choices: () => Object.keys(KEY_COLORS).map((k) => ({ value: k, label: game.i18n.localize(`MTH.Gen.Key.${k}`) })) }] }
    },
    {
      key: "expressions", order: 110, icon: "fa-solid fa-face-smile", deps: ["anchor"],
      label: () => L("Col.expressions"),
      status: (actor, ctx = {}) => { const art = artOf(actor); return statusText(exprCell(art, { pend: pendOf(actor, art), keys: wantedKeys(ctx.recipe), anchorStale: anchorStale(actor, art) })); },
      previews: (actor) => { const set = artOf(actor).sets[SET]; return GENERATED_KEYS.map((k) => set.items[k]?.img).filter(Boolean); },
      open: open("expressions"), plan: (actor, recipe) => planExpressions(actor, recipe), run: runSpecs,
      recipe: { tiers: true, options: [
        { key: "levels", type: "levels", label: () => L("Opt.levels"), max: 3, items: exprItems, default: Object.fromEntries(GENERATED_KEYS.map((k) => [k, DEFAULT_LEVEL])) },
        { key: "depthChoice", type: "select", label: () => L("Opt.depth"), default: "batch",
          choices: () => DEPTH_CHOICES.map((c) => ({ value: c, label: game.i18n.localize(`MTH.Ready.DepthOpt.${c}`) })) }
      ] }
    },
    {
      key: "strip", order: 120, icon: "fa-solid fa-eye", deps: ["anchor"],
      label: () => L("Col.strip"),
      status: status((actor, art) => stripCell(art, { pend: pendOf(actor, art), anchorStale: anchorStale(actor, art) })),
      previews: (actor) => [artOf(actor).vsStrip].filter(Boolean),
      open: open("strip"), plan: (actor, recipe) => planPart(actor, recipe, "strip"), run: runSpecs, recipe: { tiers: true }
    },
    {
      key: "eyes", order: 130, icon: "fa-solid fa-crop-simple", manual: true,
      label: () => L("Col.eyes"),
      status: status((actor, art) => eyesCell(art, { vsSrc: vsPicture(actor) })),
      open: open("eyes")
    },
    {
      key: "pose", order: 140, icon: "fa-solid fa-person", deps: ["anchor"],
      label: () => L("Col.pose"),
      status: (actor) => { const art = artOf(actor); return withPoseRef(art, statusText(poseCell(art, { pend: pendOf(actor, art), anchorStale: anchorStale(actor, art) }))); },
      previews: (actor) => [artOf(actor).introPose].filter(Boolean),
      open: open("pose"), plan: (actor, recipe) => planPart(actor, recipe, "pose"), run: runSpecs, recipe: { tiers: true }
    },
    {
      key: "intro", order: 150, icon: "fa-solid fa-id-card", manual: true,
      label: () => L("Col.intro"),
      status: (actor) => introCell(actor.getFlag(MODULE_ID, "intro")),
      open: (actor) => import("../spectacle/intro-config.mjs").then((m) => m.openIntroConfig(actor))
    }
  ].map((c) => ({ ...c, module: TH_ID }));
}

/** The pose cell's tooltip names the GM's pose reference when one is set (it is model input: the GM sees it everywhere). */
function withPoseRef(art, cell) {
  if (!art.introPoseRef) return cell;
  return { ...cell, title: [cell.title, L("PoseRefTip", { file: fileLabel(art.introPoseRef) })].filter(Boolean).join(" · ") };
}

let vsPictureFn = null;
/** The VS picture of the actor (the picture its card shows), as the workshop's eye frame uses it. */
function vsPicture(actor) {
  try {
    const p = vsPictureFn?.(actor) ?? "";
    return /\.svg([?#]|$)/i.test(p) ? "" : p;
  } catch { return ""; }
}

/**
 * Register the columns with ai-gen's readiness registry (when it has one). `d` = {prefs, openWorkshop}. Safe to call on
 * every aiImageGen.ready (a second register replaces the same keys).
 */
export async function registerReadiness(api, d) {
  if (d) deps = d;
  const reg = api?.readiness;
  if (!game.user?.isGM || !reg || typeof reg.register !== "function" || !(Number(reg.version) >= 1)) return false;
  if (!vsPictureFn) {
    try {
      const [{ pictureOf }, { recordOf }] = await Promise.all([import("../spectacle/cast-pure.mjs"), import("../spectacle/adapter.mjs")]);
      vsPictureFn = (actor) => pictureOf(recordOf(actor));
    } catch (e) { console.warn(`${MODULE_ID} | readiness: VS picture`, e); }
  }
  for (const c of columns()) {
    try { reg.register(c); } catch (e) { console.warn(`${MODULE_ID} | readiness column ${c.key}`, e); }
  }
  return true;
}
