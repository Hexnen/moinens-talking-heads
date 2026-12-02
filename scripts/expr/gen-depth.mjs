// Expressions generation, part of generate.mjs (cleanup TH-17): depth maps (local, through the API, through the Batch API).
import { MODULE_ID, setting } from "../constants.mjs";
import { normalizeArt, SET, setDepthPending, depthPendingOf, setExpressionDepth } from "./art.mjs";
import { isWriterUser, confirmPage } from "../th-sync.mjs";
import { rnd, itemId, pendingKeys } from "./gen-plan.mjs";
import {
  makeSerial, makeOnce, exprDepthSettings, depthReadiness, depthErrorCode, genExprDepthSettings, portraitDepthCandidates, STYLE_DEFAULT, resolveStyleDefault,
  pickStyleRef, batchDepthSettings, measuredDepthCost, cleanDepthMode, withinApproved, genDepthRawName
} from "./depth-plan.mjs";
import { AIGEN_SCRIPTS, TYPE_KEY, aigen, sourceOf, STYLE_SETTING, APPLY_ID, setProgress } from "./generate.mjs";
import { writeArt, refreshStage } from "./art-write.mjs";
import { startPolling, pendingBatches } from "./gen-run.mjs";

// ------------------------------------------------------------------------------------------------ depth maps
// Each picture gets its own map from its keyed picture (depth-plan.mjs: why that input, which settings, no downloads in
// an automatic run). Runs are serialised: two workers of a Now run would otherwise load the model twice.
const serialDepth = makeSerial();
const depthOnce = makeOnce(60_000);
const depthLib = async () => {
  const [S, P, E, C] = await Promise.all([
    import(`${AIGEN_SCRIPTS}/depth-settings.mjs`), import(`${AIGEN_SCRIPTS}/depth/plan.mjs`),
    import(`${AIGEN_SCRIPTS}/depth/engine.mjs`), import(`${AIGEN_SCRIPTS}/config-store.mjs`)
  ]);
  return { S, P, E, C };
};

/** The depth settings an expression map is made with (the type's ai-gen settings, forced browser / no mask / no fallback). */
export async function exprDepth() {
  const { S, C } = await depthLib();
  let cfg = {};
  try { cfg = C.getConfig(TYPE_KEY)?.depth ?? {}; } catch { cfg = {}; }
  return S.normalizeDepth(exprDepthSettings(S.normalizeDepth(cfg, { webgpu: !!navigator.gpu })), { webgpu: !!navigator.gpu });
}

/** Can a map be made now without asking anything? depthReadiness(...) + the settings. Never throws. */
export async function depthStatus() {
  const hasApi = !!aigen()?.depth?.run;
  if (!hasApi) return { ok: false, code: "noDepthApi" };
  try {
    const { P, E } = await depthLib();
    const depth = await exprDepth();
    const plan = P.planBrowserRun(depth, await E.probeWebGPU());
    // in this browser's cache, or already loaded in this page (the app's browser pane cannot cache a 669 MB file)
    const p = plan.primary;
    const cached = p ? (!!E.isLoaded?.(p.repo, p.dtype, p.device) || await E.isCached(p.repo, p.dtype)) : false;
    return { ...depthReadiness({ hasApi, plan, cached }), depth };
  } catch (e) {
    console.warn(`${MODULE_ID} | depth status`, e);
    return { ok: false, code: "plan" };
  }
}

/** One clear message per problem (not one per expression). */
function depthNotice(code, step) {
  if (!code || code === "cancelled" || !depthOnce(code)) return;
  const msg = game.i18n.format(`MTH.Gen.DepthProblem.${code}`, { model: step?.label ?? "", size: step?.sizeMB ? `${step.sizeMB} MB` : "" });
  if (code === "modelMissing") ui.notifications?.warn(msg, { permanent: true });
  else ui.notifications?.error(msg, { permanent: true });
}

/**
 * Depth map of a keyed picture. `auto` (right after a cutout): never downloads or asks; a missing model -> "" + one
 * message. Manual (the workshop's Depth button): ai-gen asks for the download when the model is missing.
 * @returns {Promise<{depth:string, error:string, timings?:object, model?:string, device?:string}>}
 */
export function depthFor(path, { auto = true, gen = null } = {}) {
  if (gen) return serialDepth(() => genDepthRun(path, gen));
  return serialDepth(async () => {
    const st = await depthStatus();
    if (!st.ok && (auto || st.code !== "modelMissing")) {
      console.warn(`${MODULE_ID} | depth for ${path}: ${st.code}`);
      depthNotice(st.code, st.step);
      return { depth: "", error: st.code };
    }
    try {
      const r = await aigen().depth.run({ path, depth: st.depth });
      if (!r?.depthPath) return { depth: "", error: "noPath" };
      const tm = Object.fromEntries(Object.entries(r.timings ?? {}).map(([k, v]) => [k, Math.round(v ?? 0)]));
      console.info(`${MODULE_ID} | depth ${path}: ${r.model} ${r.device}/${r.dtype}@${r.resolution}`, tm);
      return { depth: r.depthPath, error: "", timings: tm, model: r.model, device: r.device };
    } catch (e) {
      const code = depthErrorCode(e);
      console.warn(`${MODULE_ID} | depth for ${path} failed (${code})`, e);
      depthNotice(code, st.step);
      return { depth: "", error: code };
    }
  });
}


// ------------------------------------------------------------------------------------------------ depth through the API
// ai-gen's generative engine (paid), with the style-example rule of depth-plan.mjs. The GM confirms the cost first (the
// workshop: with the run, or before the Depth button); ai-gen's own per-map question is then answered here, and only
// within the approved per-map estimate (withinApproved: rounding only, 2%). A dearer map is asked again with both prices
// (approveDepthPrice, p4fix2 R-18, the same rule as ai-gen's plan runs). Local Depth Anything stays the other choice.
const genLib = async () => {
  const [G, F, R, S, C] = await Promise.all([
    import(`${AIGEN_SCRIPTS}/depth/generative.mjs`), import(`${AIGEN_SCRIPTS}/generate-flow.mjs`), import(`${AIGEN_SCRIPTS}/depth/run.mjs`),
    import(`${AIGEN_SCRIPTS}/depth-settings.mjs`), import(`${AIGEN_SCRIPTS}/config-store.mjs`)
  ]);
  return { G, F, R, S, C };
};
/** ai-gen's depth batch (depth/gen-batch.mjs); null when this ai-gen version has none. */
const genBatchLib = async () => { try { return await import(`${AIGEN_SCRIPTS}/depth/gen-batch.mjs`); } catch { return null; } };
/** "batch" | "now" of a run's depthGen ({approved, mode}); an old payload without a mode was a sync run. */
const depthModeOf = (dg) => (dg?.mode === "batch" ? "batch" : "now");

/** The type's depth settings turned into a generative expression run with this style example (path). */
export async function genDepthSettings(styleRef) {
  const { S, C } = await genLib();
  let cfg = {};
  try { cfg = C.getConfig(TYPE_KEY)?.depth ?? {}; } catch { cfg = {}; }
  const env = { webgpu: !!navigator.gpu };
  return S.normalizeDepth(genExprDepthSettings(S.normalizeDepth(cfg, env), styleRef), env);
}

async function listed(dir) {
  try {
    const FP = foundry.applications.apps.FilePicker.implementation;
    const r = await FP.browse("data", dir);
    const norm = (f) => { const s = String(f).replace(/^\/+/, ""); try { return decodeURIComponent(s); } catch { return s; } };
    return new Set((r?.files ?? []).map(norm));
  } catch { return new Set(); }
}

/** The map of the character's portrait: ai-gen's depth index first, else a hand-made `<portrait>_depth.webp|png`. */
export async function portraitDepthOf(actor) {
  const src = sourceOf(actor);
  if (!src) return "";
  try { const info = await aigen()?.depthMaps?.lookup?.(src); if (info?.depth) return info.depth; } catch { /* no index */ }
  const cands = portraitDepthCandidates(src);
  if (!cands.length) return "";
  const files = await listed(cands[0].slice(0, cands[0].lastIndexOf("/")));
  return cands.find((c) => files.has(c)) ?? "";
}

/** Does this Data-relative file exist? true / false (404 and the like) / null (could not be checked). Cached per path. */
const fileExists = new Map();
const warnedStyle = new Set();
function existsOnServer(path) {
  if (!fileExists.has(path)) {
    fileExists.set(path, (async () => {
      try {
        const url = /^(https?:|data:|blob:)/i.test(path) ? path : foundry.utils.getRoute(String(path).replace(/^\/+/, ""));
        const res = await fetch(url, { method: "HEAD", cache: "no-store" });
        if (res.ok) return true;
        return res.status === 404 || res.status === 410 ? false : null;
      } catch { return null; }
    })());
  }
  return fileExists.get(path);
}
/** The world's default style example, or the module's shipped one when the stored file is missing (depth-plan
 *  resolveStyleDefault: an old world still holding the one-world default keeps working on any server). */
export async function defaultStyleRef() {
  const stored = setting(STYLE_SETTING, STYLE_DEFAULT) ?? STYLE_DEFAULT;
  const s = typeof stored === "string" ? stored.trim() : "";
  const out = resolveStyleDefault(s, s && s !== STYLE_DEFAULT ? await existsOnServer(s) : null);
  if (out !== s && !warnedStyle.has(s)) warnedStyle.add(s) && console.warn(`${MODULE_ID} | depth style example ${s} not found, using the module's default ${out}`);
  return out;
}

/** The style example of one map of this actor (depth-plan pickStyleRef: portrait map, anchor map, default). */
export async function styleRefFor(actor, key) {
  const set = normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET];
  const fallback = await defaultStyleRef();
  return pickStyleRef({ key, portraitDepth: await portraitDepthOf(actor), anchorDepth: set.anchor?.depth ?? "", fallback });
}

/** The type's generative settings for a mode: a batch run swaps a model without the Batch API for 2.5 Sunburst. */
async function genDepthForMode(styleRef, mode) {
  const d = await genDepthSettings(styleRef);
  const canBatch = aigen()?.providers?.supportsBatchFor;
  return mode === "batch" ? batchDepthSettings(d, canBatch) : d;
}

/**
 * Per-map USD of a generative map for a source of `canvas` size: ai-gen's estimate (estimateInfo, 2 references), or,
 * while ai-gen only has its table guess, the MEASURED token usage scaled to this request (depth-plan measuredDepthCost:
 * the references' own tokens from ai-gen's genEstimate; the style map is assumed to have the source's shape).
 * The workshop's figure, the batch submit check and the sync engine's per-map question all use this one function.
 */
function depthPerMap(G, F, cfg, mode, canvas) {
  const m = mode === "batch" ? "batch" : "sync";
  const info = F.estimateInfo(cfg, 2, m);
  const src = { width: canvas?.w || 1024, height: canvas?.h || 1536 };
  let refTokens;
  try { refTokens = G.genEstimate?.(cfg, src, NaN, undefined, src)?.refTokens; } catch { refTokens = undefined; }
  const c = measuredDepthCost(info.display, { model: cfg.model, quality: cfg.quality, source: info.source, mode: m, refTokens, width: cfg.width, height: cfg.height });
  return { display: c.cost, source: c.source };
}

/** ai-gen's own per-map question (runDepth confirmPaid est) turned into the same figure (sync, its planned references). */
export function calibratedDepthEstimate(est) {
  if (!est) return est;
  const c = measuredDepthCost(est.usd, { model: est.model, quality: est.quality, source: est.source ?? "table", mode: "sync", refTokens: est.refTokens,
    width: est.size?.width, height: est.size?.height });
  return { ...est, usd: c.cost };
}

/**
 * What one paid map costs here (depthPerMap: ai-gen's engine config + estimate, calibrated by measured usage; mode
 * "batch" = Batch API rates) and whether the provider has a key. Never throws: {ok:false, error} on failure.
 */
export async function estimateGenDepth(canvas, mode = "batch") {
  try {
    const { G, F } = await genLib();
    const m = cleanDepthMode(mode);
    const depth = await genDepthForMode("style", m);
    const cfg = G.genDepthConfig(depth, { width: canvas?.w || 1024, height: canvas?.h || 1536 });
    const info = depthPerMap(G, F, cfg, m, canvas);
    const api = aigen();
    const hasKey = !!api?.estimateGeneration?.({ typeKey: TYPE_KEY, provider: cfg.provider, model: cfg.model, quality: cfg.quality, width: cfg.width, height: cfg.height })?.hasKey;
    const modelLabel = api?.providers?.listModels?.(cfg.provider)?.find((m) => m.id === cfg.model)?.label ?? cfg.model;
    return { ok: true, mode: m, perMap: info.display, source: info.source, hasKey, provider: cfg.provider, model: cfg.model, modelLabel, quality: cfg.quality, size: `${cfg.width}×${cfg.height}` };
  } catch (e) {
    console.warn(`${MODULE_ID} | depth estimate`, e);
    return { ok: false, error: String(e?.message ?? e) };
  }
}

/**
 * May a paid map of `usd` (the calibrated per-map figure) go out on the GM's earlier approval of `approved` USD a map?
 * Yes within rounding (withinApproved); a dearer one is asked again with both prices, like ai-gen's plan runs (p4fix2
 * R-18: was up to 1.5× + $0.005 without asking). No dialog here (no UI / not the GM) = no. Never throws.
 */
export async function approveDepthPrice(approved, usd, what = "") {
  if (withinApproved(approved, { usd })) return true;
  const D = foundry.applications?.api?.DialogV2;
  if (!D?.confirm || !game.user?.isGM) return false;
  const usdText = (n) => `$${(Number(n) || 0).toFixed(3)}`;
  const text = game.i18n.format("MTH.Gen.DepthDearer.Text", { what: String(what ?? ""), price: `~${usdText(usd)}`, approved: usdText(approved) });
  try {
    return (await D.confirm({ window: { title: game.i18n.localize("MTH.Gen.DepthDearer.Title") }, content: `<p>${foundry.utils.escapeHTML(text)}</p>`, rejectClose: false, modal: true })) === true;
  } catch (e) { console.warn(`${MODULE_ID} | depth price question`, e); return false; }
}

/** One paid map. gen = {actor, key, approved (USD per map the GM confirmed)}. Same result shape as depthFor. */
async function genDepthRun(path, gen) {
  const { actor, key, approved } = gen;
  if (!aigen()) { depthNotice("noDepthApi"); return { depth: "", error: "noDepthApi" }; }
  const style = actor ? await styleRefFor(actor, key) : null;
  if (!style) { depthNotice("noStyleRef"); return { depth: "", error: "noStyleRef" }; }
  let refused = false;
  try {
    const { R } = await genLib();
    const depth = await genDepthSettings(style.path);
    const r = await R.runDepth({
      path, depth, typeKey: TYPE_KEY,
      ui: {
        confirmDownload: async () => false,   // the generative engine downloads nothing (no mask); never agree here
        // the GM approved the calibrated figure: compare like with like (ai-gen asks with its table guess)
        confirmPaid: async (est) => {
          const c = calibratedDepthEstimate(est);
          if (await approveDepthPrice(approved, c?.usd, `${actor?.name ?? ""} / ${key ?? ""}: ${est?.modelLabel ?? est?.model ?? ""}`)) return true;
          refused = true; return false;
        }
      }
    });
    if (!r?.depthPath) return { depth: "", error: "noPath" };
    console.info(`${MODULE_ID} | depth ${path}: ${r.model}, $${Number(r.cost ?? 0).toFixed(4)}, style ${style.source} ${style.path}`);
    return { depth: r.depthPath, error: "", model: r.model, device: "api", cost: Number(r.cost) || 0, style };
  } catch (e) {
    const code = refused ? "notApproved" : e?.code === "styleRef" ? "styleRef" : depthErrorCode(e);
    if (e?.recover) console.warn(`${MODULE_ID} | depth for ${path}: the paid picture is kept at ${e.recover.candidatePath ?? "(not saved)"}`);
    console.warn(`${MODULE_ID} | depth for ${path} failed (${code})`, e);
    depthNotice(code);
    return { depth: "", error: code };
  }
}

// ------------------------------------------------------------------------------------------------ depth through the Batch API
// The default since 2026-11-24 (depth-plan.mjs): the maps of one run go out as ONE batch (ai-gen depth/gen-batch.mjs, the
// same request as the sync engine), half price, back within 24 h. Each result is saved losslessly next to the keyed
// picture by ai-gen and handed to onDepthResult (registered at every start, so it also applies after a reload), which
// turns it into the map with ai-gen's runDepth({recover}) (no new call) and marks the item's depth ready.

/**
 * Submit the depth maps of `keys` (items with a keyed picture) of one actor as one batch. The GM approved `approved` USD
 * per map before; a batch whose per-map estimate is now dearer (past rounding) is asked again and, refused, is not sent
 * ("notApproved").
 * @returns {Promise<{rec:object|null, keys:string[], skipped:{key:string, error:string}[]}>}  throws on a submit error
 */
export async function submitDepthBatch(actor, keys, { approved } = {}) {
  const r = await submitDepthBatchCast([{ actor, keys, approved }]);
  return { rec: r.rec, keys: r.keys, skipped: r.skipped.map(({ key, error }) => ({ key, error })) };
}

/**
 * The depth maps of SEVERAL actors as one batch (phase 4.2, adversary TH #1: a partia of anchors / expressions of many
 * actors orders ONE depth partia when it finishes, not one per actor). `entries` = [{actor, keys, approved}]; each
 * actor's per-map price is checked against its own approval. ai-gen sizes every line from its own source picture.
 * @returns {Promise<{rec:object|null, keys:string[], skipped:{actorUuid, key, error}[], byActor:Map<string,string[]>}>}
 *   throws on a submit error
 */
export async function submitDepthBatchCast(entries) {
  const out = { rec: null, keys: [], skipped: [], byActor: new Map() };
  const api = aigen();
  const B = api ? await genBatchLib() : null;
  if (!api || !B?.submitGenerativeDepthBatch) {
    depthNotice("noDepthApi");
    for (const e of entries) for (const key of e.keys) out.skipped.push({ actorUuid: e.actor.uuid, key, error: "noDepthApi" });
    return out;
  }
  const lines = [];   // {actor, items, skipped}
  for (const { actor, keys } of entries) {
    const set = normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET];
    const items = [], skipped = [];
    for (const key of keys) {
      const it = set.items[key];
      if (!it?.keyed) { skipped.push({ key, error: "noKeyed" }); continue; }
      const style = await styleRefFor(actor, key);
      if (!style) { depthNotice("noStyleRef"); skipped.push({ key, error: "noStyleRef" }); continue; }
      const r = rnd();
      items.push({
        id: itemId(`dpt-${key}`, r), path: it.keyed, style: style.path, name: `${key} depth`, saveTo: genDepthRawName(it.keyed, r),
        payload: { kind: "depth", actorUuid: actor.uuid, key, keyed: it.keyed, style: style.path, styleSource: style.source }
      });
    }
    lines.push({ actor, set, items, skipped });
  }
  const send = [];
  let G = null, F = null, depth = null;
  for (const l of lines) {
    for (const sk of l.skipped) out.skipped.push({ actorUuid: l.actor.uuid, ...sk });
    if (!l.items.length) continue;
    if (!G) { ({ G, F } = await genLib()); depth = await genDepthForMode("", "batch"); }
    const canvas = l.set.canvas ?? { w: 1024, h: 1536 };
    const cfg = G.genDepthConfig(depth, { width: canvas.w, height: canvas.h });
    const per = depthPerMap(G, F, cfg, "batch", canvas).display;
    const approved = entries.find((e) => e.actor === l.actor)?.approved;
    if (!(await approveDepthPrice(approved, per, `${l.actor.name}: ${l.items.length} × ${cfg.model} ${cfg.quality} (batch)`))) {
      depthNotice("notApproved");
      for (const i of l.items) out.skipped.push({ actorUuid: l.actor.uuid, key: i.payload.key, error: "notApproved" });
      l.items = [];
      l.refused = true;
      continue;
    }
    for (const i of l.items) Object.assign(i.payload, { model: cfg.model, quality: cfg.quality });
    l.per = per; l.cfg = cfg;
    send.push(...l.items);
  }
  if (!send.length) return out;
  out.rec = await B.submitGenerativeDepthBatch({ depth, apply: APPLY_ID, items: send, typeKey: TYPE_KEY, caller: MODULE_ID });
  for (const l of lines) {
    if (!l.items.length) continue;
    const ks = l.items.map((i) => i.payload.key);
    out.keys.push(...ks);
    out.byActor.set(l.actor.uuid, ks);
    console.info(`${MODULE_ID} | depth batch ${out.rec?.id}: ${l.actor.name}: ${ks.join(", ")} (${l.cfg.model} ${l.cfg.quality}, ~$${l.per.toFixed(4)} a map)`);
  }
  startPolling();
  // ordered (or told why not): the approved map is no longer owed (wave-2 L2). A failed clear is harmless: a key in a
  // pending depth batch is never ordered again (flushDepth)
  for (const l of lines) {
    if (l.refused || (!l.items.length && !out.rec)) continue;
    await clearDepthPending(l.actor, [...l.items.map((i) => i.payload.key), ...l.skipped.map((sk) => sk.key)]);
  }
  return out;
}

/** Forget the "approved batch depth map not ordered yet" marker of `keys` (wave-2 L2). Never throws. */
async function clearDepthPending(actor, keys) {
  if (!keys.length) return;
  try { await writeArt(actor, (a) => setDepthPending(a, keys, null)); }
  catch (e) { console.warn(`${MODULE_ID} | depth order marker of ${actor.name}`, e); }
}

/** A depth batch could not be sent: the markers stay for a later start-up, at most DEPTH_PENDING_TRIES times. Never throws. */
export const DEPTH_PENDING_TRIES = 3;
async function bumpDepthPending(actor, keys) {
  try {
    await writeArt(actor, (a) => {
      let next = null;
      for (const [k, dp] of depthPendingOf(a)) {
        if (!keys.includes(k)) continue;
        const tries = (dp.tries ?? 0) + 1;
        next = setDepthPending(next ?? a, [k], tries >= DEPTH_PENDING_TRIES ? null : { ...dp, tries }) ?? next;
      }
      return next;
    });
  } catch (e) { console.warn(`${MODULE_ID} | depth order marker of ${actor.name}`, e); }
}

/** Submit and report (never throws): used after pictures arrive, where a failed depth order must not fail the picture. */
async function orderDepthBatch(actor, keys, depthGen) {
  try {
    const r = await submitDepthBatch(actor, keys, { approved: depthGen?.approved });
    if (r.keys.length) ui.notifications?.info(game.i18n.format("MTH.Gen.Notify.DepthSubmitted", { name: actor.name, n: r.keys.length }));
    return r;
  } catch (e) {
    (e?.aiimgLimit ? console.warn : console.error)(`${MODULE_ID} | depth batch for ${actor.name}`, e?.aiimgLimit ? e.message : e);   // a limit refusal is not a crash (ai-gen H-09)
    ui.notifications?.error(game.i18n.format("MTH.Gen.Notify.DepthBatchError", { name: actor.name, error: e?.message ?? String(e) }), { permanent: true });
    await bumpDepthPending(actor, keys);
    return { rec: null, keys: [], skipped: keys.map((key) => ({ key, error: "failed" })) };
  }
}

/** A finished depth map of our batch: the provider's picture is saved at `path`; make the map from it and mark it ready. */
async function onDepthResult({ path, payload }) {
  const p = payload ?? {};
  const actor = p.actorUuid ? await fromUuid(p.actorUuid).catch(() => null) : null;
  if (!actor) throw Object.assign(new Error(`The actor ${p.actorUuid} is gone; the depth picture stays at ${path}.`), { permanent: true });
  const same = (a) => a.sets[SET].items[p.key]?.keyed === p.keyed;
  const changed = () => Object.assign(new Error(`${actor.name} / ${p.key}: the picture changed after this depth map was ordered; the depth picture stays at ${path}.`), { permanent: true });
  if (!same(normalizeArt(actor.getFlag(MODULE_ID, "art")))) throw changed();
  setProgress(actor.uuid, p.key, "depth");
  try {
    const { R } = await genLib();
    const depth = await genDepthSettings(p.style ?? "");
    let r;
    try {
      r = await R.runDepth({
        path: p.keyed, depth, typeKey: TYPE_KEY,
        recover: { candidatePath: path, cost: 0, model: [p.model ?? "generative", p.quality ?? "", "(batch)"].filter(Boolean).join(" ") },
        ui: { confirmDownload: async () => false, confirmPaid: async () => false }   // recover: nothing to download or pay
      });
    } catch (e) {
      const code = depthErrorCode(e);
      depthNotice(code);
      throw Object.assign(e instanceof Error ? e : new Error(String(e)), code === "flat" ? { permanent: true } : {});
    }
    if (!r?.depthPath) throw new Error(`No depth map was written for ${path}.`);
    const next = await writeArt(actor, (a) => (same(a) ? setExpressionDepth(a, p.key, r.depthPath) : null));
    if (!next) throw changed();
    console.info(`${MODULE_ID} | depth ${p.keyed}: batch map ${r.depthPath}, style ${p.styleSource ?? ""} ${p.style ?? ""}`);
    await refreshStage(actor, p.key);
  } finally { setProgress(actor.uuid, p.key, null); }
}

// Depth maps of pictures that arrive through a batch (wave-1 M2): collected per source batch and actor, and ordered as
// ONE depth batch when that batch finishes (onBatchUpdate) or, as a fallback, DEPTH_FLUSH_MS after the last picture
// (instead of one 1-item depth batch per picture, which filled ai-gen's 32 batch slots).
// The queue is memory only; the ORDER is also on the item (depthPending, written with the picture: wave-2 L2), so a
// reload / restart before the flush re-queues it at start-up (requeuePendingDepth) and a replayed picture re-queues it.
export const DEPTH_FLUSH_MS = 30_000;
const depthQueue = new Map();   // `${batchId}|${actorUuid}` -> {batchId, actorUuid, keys: Set, depthGen, timer}
function queueDepth(batchId, actor, key, depthGen) {
  const id = `${batchId || "-"}|${actor.uuid}`;
  let q = depthQueue.get(id);
  if (!q) depthQueue.set(id, q = { batchId: batchId || "", actorUuid: actor.uuid, keys: new Set(), depthGen, timer: null });
  q.keys.add(key);
  clearTimeout(q.timer);
  q.timer = setTimeout(() => flushDepth(id), DEPTH_FLUSH_MS);
}
// one flush at a time: two queues of one actor (a batch's and the start-up one) must not both order the same owed map
const serialFlush = makeSerial();
/**
 * FENCE before a PAID depth order (stage 6b, sync-primitives.md §16): this page is still its user's acting page, checked now with a
 * round trip to the user's other pages (th-sync.mjs confirmPage). The queue is memory of ONE page and its timer runs DEPTH_FLUSH_MS
 * after the last picture: a page frozen in between (a tablet in a pocket) wakes up, its timer fires, and without this check it
 * ordered maps the page that took over had already re-queued from the items' depthPending marker (writer duty, generate.mjs).
 * Not confirmed: nothing is ordered here; the marker stays on the item, so the acting page's re-queue (or the next start) orders it.
 */
async function stillActing() {
  const ok = await confirmPage(null);
  if (!ok) console.info(`${MODULE_ID} | depth order skipped: this page is no longer the acting page (the acting page orders what is owed)`);
  return ok;
}
function flushDepth(id) {
  const q = depthQueue.get(id);
  if (!q) return Promise.resolve(null);
  depthQueue.delete(id);
  clearTimeout(q.timer);
  return serialFlush(async () => {
    const actor = await fromUuid(q.actorUuid).catch(() => null);
    if (!actor || !q.keys.size) return null;
    // only maps still owed (the item's marker) and not already in a pending depth batch
    const owed = new Set(depthPendingOf(actor.getFlag(MODULE_ID, "art")).map(([k]) => k));
    const inBatch = pendingKeys(pendingBatches(actor.uuid)).depth;
    const keys = [...q.keys].filter((k) => owed.has(k) && !inBatch.has(k));
    if (!keys.length) return null;
    if (!(await stillActing())) return null;
    return orderDepthBatch(actor, keys, q.depthGen);
  });
}

const actorList = () => {
  const c = game.actors;
  if (!c) return [];
  if (Array.isArray(c.contents)) return c.contents;
  try { return [...c]; } catch { return []; }
};
/**
 * Start-up (GM): every approved batch depth map that was never ordered (item.depthPending: the page closed before the
 * flush, or a failed submit) joins the queue again and goes out DEPTH_FLUSH_MS later. Exported for tests.
 */
export function requeuePendingDepth() {
  if (!game.user?.isGM) return 0;
  // one GM only: every GM client loads at start-up, and two of them would each pay for the same owed maps (bughunt r3);
  // the same GM on two pages passes this per-user test on both: the caller is the writer duty, which runs on the writer's acting page only (bughunt r4; stage 6b). The one
  // executor is the stage writer, as for every other duty of the module (cleanup TH-10; was game.users.activeGM)
  if (game.users && !isWriterUser()) return 0;
  let n = 0;
  for (const actor of actorList()) {
    let owed = [];
    try { owed = depthPendingOf(actor.getFlag?.(MODULE_ID, "art")); } catch { owed = []; }
    for (const [key, dp] of owed) { queueDepth("", actor, key, { approved: dp.approved, mode: "batch" }); n++; }
  }
  if (n) console.info(`${MODULE_ID} | ${n} approved depth map(s) not ordered yet: ordered in ${DEPTH_FLUSH_MS / 1000} s`);
  return n;
}
/**
 * Order the collected depth maps of a finished batch now (all of them with no id). Exported for tests. The maps of
 * several actors of ONE batch go out as one depth partia (submitDepthBatchCast).
 */
export async function flushDepthQueue(batchId = null) {
  const qs = [...depthQueue.values()].filter((q) => batchId === null || q.batchId === batchId);
  const ids = qs.map((q) => `${q.batchId || "-"}|${q.actorUuid}`);
  if (!batchId || qs.length < 2) return Promise.all(ids.map(flushDepth));
  for (const [i, q] of qs.entries()) { depthQueue.delete(ids[i]); clearTimeout(q.timer); }
  return serialFlush(async () => {
    const entries = [];
    for (const q of qs) {
      const actor = await fromUuid(q.actorUuid).catch(() => null);
      if (!actor || !q.keys.size) continue;
      const owed = new Set(depthPendingOf(actor.getFlag(MODULE_ID, "art")).map(([k]) => k));
      const inBatch = pendingKeys(pendingBatches(actor.uuid)).depth;
      const keys = [...q.keys].filter((k) => owed.has(k) && !inBatch.has(k));
      if (keys.length) entries.push({ actor, keys, approved: q.depthGen?.approved });
    }
    if (!entries.length) return null;
    if (!(await stillActing())) return null;
    if (entries.length === 1) return orderDepthBatch(entries[0].actor, entries[0].keys, { approved: entries[0].approved });
    try {
      const r = await submitDepthBatchCast(entries);
      for (const e of entries) {
        const n = r.byActor.get(e.actor.uuid)?.length ?? 0;
        if (n) ui.notifications?.info(game.i18n.format("MTH.Gen.Notify.DepthSubmitted", { name: e.actor.name, n }));
      }
      return r;
    } catch (e) {
      (e?.aiimgLimit ? console.warn : console.error)(`${MODULE_ID} | depth batch for ${entries.map((x) => x.actor.name).join(", ")}`, e?.aiimgLimit ? e.message : e);
      ui.notifications?.error(game.i18n.format("MTH.Gen.Notify.DepthBatchError", { name: entries.map((x) => x.actor.name).join(", "), error: e?.message ?? String(e) }), { permanent: true });
      for (const x of entries) await bumpDepthPending(x.actor, x.keys);
      return { rec: null, keys: [], skipped: entries.flatMap((x) => x.keys.map((key) => ({ actorUuid: x.actor.uuid, key, error: "failed" }))), byActor: new Map() };
    }
  });
}

// shared with the other parts of the generate.mjs split (cleanup TH-17)
export { depthQueue, depthModeOf, orderDepthBatch, queueDepth, onDepthResult };
