// ai-gen UX phase 4 (I-3): Talking Heads' columns on Moinens AI Gen's "Gotowość" board: anchor, expressions, VS strip,
// eye frame (manual), intro pose and intro text (manual). Feature-detected both ways: an ai-gen without api.readiness
// gets nothing (the workshop works as before); the board without Talking Heads simply has no such columns.
// Statuses come from readiness-status.mjs (the workshop's own status functions); plans are priced with the workshop's
// own estimates; runs go through the workshop's own flows (runBatch / runNow / submitStrip / runStripNow / submitPose /
// runPoseNow). The board confirmed the total before; the workshop's per-run limit (cap) still applies per character.
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt, SET } from "./art.mjs";
import { GENERATED_KEYS, KEY_COLORS, DEFAULT_LEVEL, cleanKeyId } from "./catalog.mjs";
import { planJobs, inFlightRows, overCap } from "./gen-plan.mjs";
import { STRIP_DEFAULTS } from "./strip.mjs";
import { POSE_DEFAULTS, poseRefPaths } from "./pose.mjs";
import { DEPTH_CHOICES, cleanDepthEngine, cleanDepthMode, APPROVE_SLACK } from "./depth-plan.mjs";
import {
  aigen, sourceOf, imageSize, estimateFor, runNow, runBatch, pendingBatches, progress, startPolling, estimateGenDepth,
  estimateStrip, runStripNow, submitStrip, estimatePose, runPoseNow, submitPose, poseRefFor
} from "./generate.mjs";
import { anchorCell, exprCell, stripCell, poseCell, eyesCell, introCell, exprToMake } from "./readiness-status.mjs";
import { TH_ID, CUSTOM_ID, prefsFromRecipe, fitPrefsWith, levelsOf, recipeKeys, wantsPart } from "./recipe.mjs";

const L = (k, data) => (data ? game.i18n.format(`MTH.Ready.${k}`, data) : game.i18n.localize(`MTH.Ready.${k}`));
const DEFAULT_CANVAS = Object.freeze({ w: 1024, h: 1536 });
const r6 = (v) => Math.round(v * 1e6) / 1e6;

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

const statusText = (st) => (st.why && game.i18n.has(`MTH.Ready.Why.${st.why}`) ? { ...st, title: L(`Why.${st.why}`) } : st);

// ------------------------------------------------------------------------------------------------ plans

async function planAnchor(actor, recipe) {
  const art = artOf(actor);
  const st = anchorCell(art, { pend: pendOf(actor, art), src: sourceOf(actor) });
  if (!["missing", "stale"].includes(st.state)) return [];   // an unprocessed paid anchor is processed again in the workshop (free)
  const p = prefsFor(recipe);
  const canvas = await canvasOf(actor, { anchor: true });
  const est = estimateFor(canvas, planJobs({ keys: [], anchor: true, keyColor: cleanKeyId(p.keyColor) }), p);
  const d = await depthPrice(p, canvas, 1);
  if (!Number.isFinite(est.anchor)) throw new Error(L("Err.price"));
  const cost = r6(est.anchor + d.cost);
  return [{
    column: "anchor", label: L("Plan.anchor", { q: p.anchorQuality }), count: 1 + d.n, mode: specMode(p), tier: tierOf(recipe, "anchor"),
    deps: ["portrait"], est: { cost, low: cost, source: est.source === "table" ? "table" : "learned", n: 1 + d.n },
    params: { prefs: p, depthPerMap: d.perMap }
  }];
}

async function planExpressions(actor, recipe) {
  const art = artOf(actor);
  const set = art.sets[SET];
  const custom = !recipe || recipe.id === CUSTOM_ID;
  const want = custom ? GENERATED_KEYS.slice() : recipeKeys(recipe);
  const keys = exprToMake(art, want, { pend: pendOf(actor, art) });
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
    column: "expressions", label: L("Plan.expressions", { n: keys.length, q: p.quality }), count: keys.length + d.n, mode: specMode(p),
    tier: tierOf(recipe, "expressions"), deps: ["anchor"], est: { cost, low: cost, source: est.source === "table" ? "table" : "learned", n: keys.length + d.n },
    params: { prefs: p, keys, levels, depthPerMap: d.perMap }
  }];
}

const stripOpts = (p) => ({ provider: p.stripProvider || STRIP_DEFAULTS.provider, model: p.stripModel || STRIP_DEFAULTS.model, quality: p.stripQuality || STRIP_DEFAULTS.quality, mode: p.mode });
const poseOpts = (p) => ({ provider: p.poseProvider || POSE_DEFAULTS.provider, model: p.poseModel || POSE_DEFAULTS.model, quality: p.poseQuality || POSE_DEFAULTS.quality, mode: p.mode, keyColor: cleanKeyId(p.keyColor) });

/** Strip / pose: one picture; made from the anchor when the recipe makes one (else from the portrait, like the workshop). */
async function planPart(actor, recipe, column) {
  const art = artOf(actor);
  const cell = column === "strip" ? stripCell(art, { pend: pendOf(actor, art) }) : poseCell(art, { pend: pendOf(actor, art) });
  if (!["missing", "stale", "error"].includes(cell.state)) return [];
  const p = prefsFor(recipe);
  const opts = column === "strip" ? stripOpts(p) : poseOpts(p);
  const e = column === "strip" ? estimateStrip(opts) : estimatePose(opts, poseRefPaths(poseRefFor(actor, p.keyColor)).length || 1);
  if (!e.ok || !Number.isFinite(e.cost)) throw new Error(e.error || L("Err.price"));
  const fromAnchor = !!art.sets[SET].anchor || wantsPart(recipe, "anchor") || (recipe?.id === CUSTOM_ID);
  return [{
    column, label: L(`Plan.${column}`, { q: e.quality }), count: 1, mode: e.mode === "batch" ? "batch" : "fast", tier: tierOf(recipe, column),
    deps: fromAnchor ? ["anchor"] : ["portrait"], est: { cost: r6(e.cost), low: r6(e.cost), source: "learned", n: 1 },
    params: { prefs: p }
  }];
}

// ------------------------------------------------------------------------------------------------ runs

/** One actor's specs through the workshop's flows. -> {ok: ids, failed: [{id, error}]} */
async function runActor(actor, specs) {
  const out = { ok: [], failed: [] };
  const fail = (list, error) => { for (const s of list) out.failed.push({ id: s.id, error: String(error) }); };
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
          if (planned > 0 && g.perMap > planned * APPROVE_SLACK) throw new Error(L("Err.priceChanged"));
          run.depthGen = { approved: g.perMap, mode: g.mode === "batch" ? "batch" : "now" };
        }
        if (run.mode === "batch") { await runBatch(actor, jobs, run); startPolling(); out.ok.push(...pics.map((s) => s.id)); }
        else {
          const r = await runNow(actor, jobs, run);
          if (r.done.length || !r.failed.length) out.ok.push(...pics.map((s) => s.id));
          else fail(pics, r.failed.map((f) => `${f.key}: ${f.error}`).join("; "));
        }
      }
    } catch (e) { console.error(`${MODULE_ID} | readiness run`, e); fail(pics, e?.message ?? e); }
  }
  for (const column of ["strip", "pose"]) {
    const s = by[column];
    if (!s) continue;
    try {
      const opts = column === "strip" ? stripOpts(p) : poseOpts(p);
      const e = column === "strip" ? estimateStrip(opts) : estimatePose(opts, poseRefPaths(poseRefFor(actor, p.keyColor)).length || 1);
      if (!e.ok) throw new Error(e.error || L("Err.price"));
      if (e.mode === "batch") { await (column === "strip" ? submitStrip(actor, opts) : submitPose(actor, opts)); startPolling(); out.ok.push(s.id); }
      else {
        const r = await (column === "strip" ? runStripNow(actor, opts) : runPoseNow(actor, opts));
        if (r?.ok) out.ok.push(s.id); else fail([s], r?.error ?? L("Err.failed"));
      }
    } catch (e) { console.error(`${MODULE_ID} | readiness ${column}`, e); fail([s], e?.message ?? e); }
  }
  return out;
}

async function runSpecs(specs) {
  const out = { ok: [], failed: [] };
  const groups = new Map();
  for (const s of specs) { const l = groups.get(s.actorUuid) ?? []; l.push(s); groups.set(s.actorUuid, l); }
  for (const [uuid, list] of groups) {
    const actor = await fromUuid(uuid).catch(() => null);
    if (!actor) { for (const s of list) out.failed.push({ id: s.id, error: L("Err.gone") }); continue; }
    const r = await runActor(actor, list);
    out.ok.push(...r.ok); out.failed.push(...r.failed);
  }
  return out;
}

// ------------------------------------------------------------------------------------------------ registration

const exprItems = () => GENERATED_KEYS.map((k) => ({ key: k, label: game.i18n.localize(`MTH.Expr.${k}`) }));

function columns() {
  const open = (focus) => (actor) => deps?.openWorkshop?.(actor, { focus });
  const status = (fn) => (actor) => { const art = artOf(actor); return statusText(fn(actor, art)); };
  return [
    {
      key: "anchor", order: 100, icon: "fa-solid fa-user", deps: ["portrait"],
      label: () => L("Col.anchor"),
      status: status((actor, art) => anchorCell(art, { pend: pendOf(actor, art), src: sourceOf(actor) })),
      open: open("anchor"), plan: (actor, recipe) => planAnchor(actor, recipe), run: runSpecs,
      recipe: { tiers: true, options: [{ key: "keyColor", type: "select", label: () => L("Opt.keyColor"), default: "cyan",
        choices: () => Object.keys(KEY_COLORS).map((k) => ({ value: k, label: game.i18n.localize(`MTH.Gen.Key.${k}`) })) }] }
    },
    {
      key: "expressions", order: 110, icon: "fa-solid fa-face-smile", deps: ["anchor"],
      label: () => L("Col.expressions"),
      status: status((actor, art) => exprCell(art, { pend: pendOf(actor, art) })),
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
      status: status((actor, art) => stripCell(art, { pend: pendOf(actor, art) })),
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
      status: status((actor, art) => poseCell(art, { pend: pendOf(actor, art) })),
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

let vsPictureFn = null;
/** The VS picture of the actor (the picture its card shows), as the workshop's eye frame uses it. */
function vsPicture(actor) {
  try {
    const p = vsPictureFn?.(actor) ?? "";
    return /\.svg([?#]|$)/i.test(p) ? "" : p;
  } catch { return ""; }
}

let registered = false;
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
  registered = true;
  return true;
}
export const readinessRegistered = () => registered;
