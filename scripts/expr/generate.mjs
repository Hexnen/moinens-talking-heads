// Expressions phase 2: generating a character's anchor and expressions inside Foundry (GM only), through moinens-ai-gen.
// Plan dev/expressions-plan.md §4 as overridden by the user's decisions (§14):
//  - ANCHOR: one paid repaint of the portrait on a flat key colour at the portrait's exact size; it IS the neutral
//    expression and the base of all the others.
//  - EXPRESSION: a whole-image edit of the anchor's keyed picture only (never of another expression); the result is
//    fitted to the portrait's exact size (the head may move), cut out by chroma, and gets its own depth map.
//  - Now (sync) or Batch (OpenAI gpt-image-2.5 / Gemini: half price, ~1.5 min in the live test, up to 24 h); the GM picks
//    model, quality and mode in the workshop and confirms the estimate before anything is paid.
// After the picture arrives (this browser, no paid step): fit to the canvas -> `<key>.<r>_key.png` (lossless RGB) ->
// chroma -> `<key>.<r>.png` (lossless RGBA, straight alpha) -> depth map from the keyed picture (ai-gen api.depth) ->
// the whole art flag is written with _replace through one queue. A bust on stage showing that key is refreshed.
import { MODULE_ID } from "../constants.mjs";
import {
  normalizeArt, putAnchor, putExpression, setExpressionDepth, putStrip, recropStrip, setStripError, putPose, setPoseError, markAnchorThen, SET,
  setDepthPending, depthPendingOf, setAnchorThenFailed, setUnprocessed
} from "./art.mjs";
import {
  STRIP_KEY, STRIP_GEN, STRIP_DIR, DEFAULT_CROP, REF_BG, REF_MAX_EDGE, stripPrompt, stripRect, refSize, stripStems, stripErrorCode, stripRefOf,
  stripBatchFailures, cleanCrop
} from "./strip.mjs";
import { POSE_KEY, POSE_GEN, POSE_DIR, POSE_REF_MAX_EDGE, posePrompt, posePromptOpts, poseRefOf, poseRefPaths, poseStems, poseCost, poseBatchFailures } from "./pose.mjs";
import { chromaCutout, alphaCutout } from "./chroma.mjs";
import { batchKindLabel, failuresByActor, countParts } from "./batch-ui.mjs";
import { registerJobSource } from "./jobs-source.mjs";
import { actingTab } from "../tab-leader.mjs";
import { patchUpdate } from "../flag-patch.mjs";
import { stageWriter } from "../writer.mjs";
import { keyColor, cleanKeyId, clauseFor, cleanLevel } from "./catalog.mjs";
import { setDir, stems, rnd, itemId, fitRect, planJobs, estimateRun, calibrated, runSetId, exprBatchFailures, pendingKeys } from "./gen-plan.mjs";
import {
  exprDepthSettings, depthReadiness, depthErrorCode, makeSerial, makeOnce, genExprDepthSettings, pickStyleRef, portraitDepthCandidates,
  withinApproved, STYLE_DEFAULT, cleanDepthMode, batchDepthSettings, genDepthRawName, depthBatchFailures, measuredDepthCost
} from "./depth-plan.mjs";

export const AIGEN = "moinens-ai-gen";
export const TYPE_KEY = `${MODULE_ID}.expression`;
export const APPLY_ID = `${MODULE_ID}.expr`;
/** World setting: the default style example of the generative depth engine (a character without any depth map). */
export const STYLE_SETTING = "exprDepthStyle";
const AIGEN_SCRIPTS = `/modules/${AIGEN}/scripts`;
const FAST_PARALLEL = 2;
const POLL_MS = 30_000;

export const aigen = () => { const m = game.modules.get(AIGEN); return m?.active ? m.api ?? null : null; };
/** Can THIS client generate (GM, ai-gen active with the phase-2 API)? */
export const canGenerate = () => !!(game.user?.isGM && aigen()?.generateImage && aigen()?.submitImageBatch);
const lib = { post: null, save: null };
const aigenLib = async () => {
  lib.post ??= await import(`${AIGEN_SCRIPTS}/depth/post.mjs`);
  lib.save ??= await import(`${AIGEN_SCRIPTS}/save-image.mjs`);
  return lib;
};

/** In-memory progress of Now runs and of batch results being processed here: actorUuid -> Map(key -> state). */
export const progress = new Map();
/** Bugfix H-11: where a failed / refused picture came from (a partia): "actorUuid|key" -> {batchId, at, error}. */
export const progressFrom = new Map();
const setProgress = (actorUuid, key, state) => {
  if (state !== "failed" && state !== "refused") progressFrom.delete(`${actorUuid}|${key}`);
  let m = progress.get(actorUuid);
  if (!m) progress.set(actorUuid, m = new Map());
  if (state) m.set(key, state); else m.delete(key);
  Hooks.callAll(`${MODULE_ID}.genProgress`, actorUuid, key, state);
};

/**
 * Bugfix H-12: the picture came back without the key-colour background, so the figure cannot be cut out. Permanent
 * (processing it again fails the same way); `code` "noKey" and the readable `userMessage` reach ai-gen's batch notice
 * and Pracownia instead of "the provider returned an error".
 */
export function noKeyError(extra = {}) {
  const k = "MTH.Gen.Err.NoKeyCut";
  const text = game.i18n?.has?.(k) ? game.i18n.localize(k) : "The picture came back without a plain key-colour background, so the figure cannot be cut out.";
  return Object.assign(new Error(text), { code: "noKey", userMessage: text, permanent: true, ...extra });
}

// ------------------------------------------------------------------------------------------------ sources & files

/** The portrait the anchor repaints: the v1 original (`base`) when the flag still has it, else the actor's image. */
export function sourceOf(actor) {
  const raw = actor?.getFlag?.(MODULE_ID, "art");
  const p = (typeof raw?.base === "string" && raw.base) || actor?.img || "";
  return /^icons\/svg\//.test(p) || /\.svg$/i.test(p) ? "" : p;
}
const route = (p) => (/^(https?:|data:|blob:)/.test(p) ? p : foundry.utils.getRoute(p));
async function loadBitmap(path) {
  const res = await fetch(route(path), { cache: "no-store" });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return createImageBitmap(await res.blob());
}
/** Natural size of an image file. */
export async function imageSize(path) {
  const bmp = await loadBitmap(path);
  try { return { w: bmp.width, h: bmp.height }; } finally { bmp.close?.(); }
}
/** Draw the model's picture into the canvas size (fitRect) -> opaque RGBA pixels. */
function fitPixels(bmp, w, h) {
  const r = fitRect(bmp.width, bmp.height, w, h);
  const c = new OffscreenCanvas(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bmp, r.sx, r.sy, r.sw, r.sh, 0, 0, w, h);
  return { data: ctx.getImageData(0, 0, w, h).data, fit: r };
}
async function uploadPng(dir, stem, bytes) {
  const { save } = await aigenLib();
  await save.ensureDir(dir);
  const file = new File([bytes], `${stem}.png`, { type: "image/png" });
  return (await save.uploadOrThrow(dir, file, { optimized: true })).path;   // optimized: local-media-optimizer keeps it
}
async function encodeRgb(rgba, w, h) {
  const { post } = await aigenLib();
  const raw = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) { raw[j] = rgba[i]; raw[j + 1] = rgba[i + 1]; raw[j + 2] = rgba[i + 2]; }
  return post.encodePng({ width: w, height: h, colorType: 2, bitDepth: 8, raw });
}
async function encodeRgba(rgba, w, h) {
  const { post } = await aigenLib();
  return post.encodePng({ width: w, height: h, colorType: 6, bitDepth: 8, raw: new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength) });
}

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

/** The style example of one map of this actor (depth-plan pickStyleRef: portrait map, anchor map, default). */
export async function styleRefFor(actor, key) {
  const set = normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET];
  let fallback = STYLE_DEFAULT;
  try { fallback = game.settings.get(MODULE_ID, STYLE_SETTING) ?? STYLE_DEFAULT; } catch { /* not registered */ }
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
  // the same GM on two pages passes this per-user test on both: the caller asks actingTab() first (bughunt r4). The one
  // executor is the stage writer, as for every other duty of the module (cleanup TH-10; was game.users.activeGM)
  if (game.users && stageWriter()?.id !== game.user.id) return 0;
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

// ------------------------------------------------------------------------------------------------ batch outcomes in the UI

/** The GM-facing name of an expression key (catalogue label, else the key). */
const keyLabel = (key) => (key === STRIP_KEY ? game.i18n.localize("MTH.Gen.Strip.Pick") : key === POSE_KEY ? game.i18n.localize("MTH.Gen.Pose.Pick")
  : game.i18n.has?.(`MTH.Expr.${key}`) ? game.i18n.localize(`MTH.Expr.${key}`) : String(key ?? ""));
const KIND_LABEL = { anchor: "MTH.Gen.BatchKind.anchor", expr: "MTH.Gen.BatchKind.expr", depth: "MTH.Gen.BatchKind.depth", strip: "MTH.Gen.Strip.Pick", pose: "MTH.Gen.Pose.Pick" };
const kindLabels = {
  kind: (k) => (KIND_LABEL[k] ? game.i18n.localize(KIND_LABEL[k]) : k),
  key: keyLabel,
  anchorThen: (label, n) => game.i18n.format("MTH.Gen.BatchKind.AnchorThen", { kind: label, n })
};
/** "Mina: Uśmiech", "Wzorzec, potem miny: 6" (ai-gen's batches window and notices: "Battle Beast · Mina: Uśmiech"). */
export const batchItemKind = (payload, { then = true } = {}) => batchKindLabel(then ? payload : { ...payload, then: null }, kindLabels);

/** Open this character's expression workshop (the place that shows the tiles and can generate again). */
async function openWorkshopFor(actorUuid) {
  const actor = actorUuid ? await fromUuid(actorUuid).catch(() => null) : null;
  if (!actor) { ui.notifications?.warn(game.i18n.localize("MTH.Gen.Notify.ActorGone")); return; }
  const { openWorkshop } = await import("./workshop.mjs");
  openWorkshop(actor);
}

/** ai-gen's batch UI hooks for our items (registerBatchUi, or the third argument of registerBatchApply). */
export const batchUiSpec = () => ({
  describe: ({ meta } = {}) => {
    const p = meta?.payload ?? {};
    return { name: game.actors?.find?.((a) => a.uuid === p.actorUuid)?.name ?? "", kind: batchItemKind(p) };
  },
  open: ({ item } = {}) => openWorkshopFor(item?.meta?.payload?.actorUuid ?? ""),
  openLabel: game.i18n.localize("MTH.Gen.Notify.OpenWorkshop")
});

/**
 * ai-gen with its own batch notices (they came with registerBatchUi) announces every finished batch itself (one
 * aggregated toast, a digest when the GM was away, a toolbar badge): it owns the failure message, Talking Heads keeps
 * the tile state. Only an older ai-gen gets Talking Heads' own toasts.
 */
const aigenAnnounces = () => typeof aigen()?.registerBatchUi === "function";

/** A permanent warning that opens the character's workshop on click (built up front like ai-gen's clickable toasts). */
function workshopToast(actorUuid, text) {
  const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));
  const action = game.i18n.localize("MTH.Gen.Notify.OpenWorkshop");
  const n = ui.notifications?.warn?.(`${esc(text)} <u>${esc(action)}</u>`, { permanent: true });
  if (!n || typeof n !== "object") return n;
  try {
    if (!n.element) {
      const li = document.createElement("li");
      li.classList.add("notification", n.type ?? "warning", "permanent");
      li.dataset.id = String(n.id);
      li.innerHTML = `<p>${n.message}</p> <span class="pct"></span>`;
      n.element = li;
    }
    n.element.style.cursor = "pointer";
    n.element.setAttribute("role", "button");
    n.element.addEventListener("click", () => openWorkshopFor(actorUuid).catch((e) => console.error(`${MODULE_ID} | open workshop`, e)));
  } catch { /* best effort: the text still names the character */ }
  return n;
}

/** One failure as a short part: "Mina: Uśmiech (HTTP 500)", "Wzorzec (odrzucone przez moderację) (niewysłane: Uśmiech, Smutek)". */
function failurePart(f) {
  const what = batchItemKind({ kind: f.kind, key: f.key }, { then: false });
  const base = f.code === "moderation" ? game.i18n.format("MTH.Gen.Notify.RefusedPart", { what })
    : game.i18n.format("MTH.Gen.Notify.FailedPart", { what, error: f.error });
  return f.notSent?.length ? `${base} ${game.i18n.format("MTH.Gen.Notify.NotSentPart", { keys: f.notSent.map(keyLabel).join(", ") })}` : base;
}

// A finished batch with pictures / depth maps / strip / pose that did not arrive: the tiles say failed / refused (always),
// and the message is ai-gen's aggregated notice, or (older ai-gen) ONE toast per character that opens its workshop.
const reportedBatches = new Set();
function onBatchUpdate(rec) {
  if (!game.user?.isGM || !rec?.id) return;
  if (!["done", "error", "cancelled"].includes(rec.status)) return;
  // the depth maps of the pictures this batch brought go out together, once every item of it is settled
  if ([...depthQueue.values()].some((q) => q.batchId === rec.id)) flushDepthQueue(rec.id).catch((e) => console.error(`${MODULE_ID} | depth batch after ${rec.id}`, e));
  if (reportedBatches.has(rec.id)) return;
  if (!rec.completedAt || Date.now() - rec.completedAt > 15 * 60_000) return;   // old records seen at start-up
  reportedBatches.add(rec.id);
  const toast = !aigenAnnounces();
  const actorOf = (uuid) => game.actors?.find?.((a) => a.uuid === uuid) ?? null;
  const fails = [];
  for (const f of exprBatchFailures(rec, APPLY_ID)) {
    progressFrom.set(`${f.actorUuid}|${f.key}`, { batchId: rec.id, at: Number(rec.completedAt) || Date.now(), error: String(f.error ?? "").slice(0, 300) });
    setProgress(f.actorUuid, f.key, f.code === "moderation" ? "refused" : "failed");
    fails.push(f);
  }
  for (const f of stripBatchFailures(rec, APPLY_ID)) {
    const actor = actorOf(f.actorUuid);
    if (actor) stripFailed(actor, { code: f.code, message: f.error }, { toast: false });
    fails.push({ ...f, kind: STRIP_KEY });
  }
  for (const f of poseBatchFailures(rec, APPLY_ID)) {
    const actor = actorOf(f.actorUuid);
    if (actor) poseFailed(actor, { code: f.code, message: f.error }, { toast: false });
    fails.push({ ...f, kind: POSE_KEY });
  }
  for (const f of depthBatchFailures(rec, APPLY_ID)) fails.push({ ...f, kind: "depth" });
  if (!toast) return;
  for (const g of failuresByActor(fails)) {
    const name = actorOf(g.actorUuid)?.name ?? "";
    workshopToast(g.actorUuid, game.i18n.format("MTH.Gen.Notify.BatchFailedActor", { name, list: countParts(g.fails.map(failurePart)).join("; ") }));
  }
}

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

// ------------------------------------------------------------------------------------------------ one result

// Paid sync depth maps by keyed picture, kept until the flag that uses them is written (wave-1 L4: a retried batch
// handler re-makes the same keyed file name, so its map is reused instead of paid again).
const paidDepth = new Map();

/**
 * Turn one generated picture (saved raw, lossless) into a set file group and write the flag.
 * @param {object} j  {actor, kind: "anchor"|"expr", key, r, rawPath, canvas, setId, keyColor, level, model, quality, cost, src}
 *   An expression's `keyColor` / `canvas` are those of the anchor it was edited from (wave-1 M3; old payloads without
 *   them use the current anchor's). A raw picture that is already the anchor's / item's raw is not processed again.
 */
export async function processResult(j) {
  const { actor, kind } = j;
  const key = kind === "anchor" ? "neutral" : j.key;
  const now = normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET];
  if (j.rawPath && (kind === "anchor" ? now.anchor?.raw : now.items[key]?.raw) === j.rawPath) {
    console.info(`${MODULE_ID} | ${actor.name} / ${key}: ${j.rawPath} is already applied (replayed batch result)`);
    return { key, skipped: true, img: kind === "anchor" ? now.anchor.img : now.items[key].img, depth: "", depthError: "", depthBatch: false,
      depthPending: now.items[key]?.depthPending ?? null };   // still owed: the caller queues it again (wave-2 L2)
  }
  setProgress(actor.uuid, key, "processing");
  try {
    const art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
    const set = art.sets[SET];
    const canvas = kind === "anchor" ? j.canvas : (j.canvas?.w && j.canvas?.h ? j.canvas : set.canvas);
    if (!canvas?.w || !canvas?.h) throw new Error("noCanvas");
    const setId = kind === "anchor" ? (j.setId || set.id) : (set.id || j.setId); // a new anchor may open a new folder
    const dir = setDir(setId);
    const st = stems(kind === "anchor" ? "anchor" : key, j.r);
    const bmp = await loadBitmap(j.rawPath);
    let px;
    try { px = fitPixels(bmp, canvas.w, canvas.h); } finally { bmp.close?.(); }
    const kc = cleanKeyId(kind === "anchor" ? j.keyColor : (j.keyColor ?? set.anchor?.keyColor));
    // a picture that came back already transparent (OpenAI with two references) is used as it is; its keyed picture is
    // the figure flattened on the key colour, so the depth map and the expressions' edit source stay as before
    const nat = alphaCutout(px.data, canvas.w, canvas.h, { key: keyColor(kc).rgb });
    if (nat) console.info(`${MODULE_ID} | ${actor.name} / ${key}: ${j.rawPath} came back transparent; its own alpha is used (no ${kc} key)`);
    const keyedPath = await uploadPng(dir, st.keyed, await encodeRgb(nat ? nat.keyed : px.data, canvas.w, canvas.h));
    const cut = nat ?? chromaCutout(px.data, canvas.w, canvas.h, { key: keyColor(kc).rgb });
    if (!cut) throw noKeyError({ keyedPath });
    const imgPath = await uploadPng(dir, st.cut, await encodeRgba(cut.rgba, canvas.w, canvas.h));
    // j.depthGen = {approved, mode}: the GM chose depth through the API and confirmed its cost with this run. Batch mode:
    // the map is ordered after the flag is written (below, or by the caller for a whole Now run: j.deferDepth)
    const batchDepth = !!j.depthGen && depthModeOf(j.depthGen) === "batch";
    if (!batchDepth) setProgress(actor.uuid, key, "depth");
    let d = batchDepth ? { depth: "", error: "" } : paidDepth.get(keyedPath);
    if (!d) {
      d = await depthFor(keyedPath, j.depthGen ? { gen: { ...j.depthGen, actor, key } } : {});
      if (j.depthGen && d.depth) paidDepth.set(keyedPath, d);
    }
    const at = Date.now();
    const common = { img: imgPath, depth: d.depth, raw: j.rawPath, keyed: keyedPath, model: j.model, quality: j.quality, cost: Number(j.cost) || 0 };
    // the approved batch map is written WITH the picture (wave-2 L2): it survives a reload until it is ordered
    const owe = (n) => (batchDepth && n ? setDepthPending(n, [key], { approved: Number(j.depthGen.approved) || 0, at }) ?? n : n);
    if (kind === "anchor") {
      await writeArt(actor, (a) => owe(putAnchor(a, { setId, canvas, anchor: { ...common, keyColor: kc, src: j.src, at } })));
    } else {
      const anchorAt = normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET].anchor?.at;
      await writeArt(actor, (a) => owe(putExpression(a, key, { ...common, level: cleanLevel(j.level), at, anchorAt: j.anchorAt ?? anchorAt })));
    }
    paidDepth.delete(keyedPath);
    await refreshStage(actor, key);
    setProgress(actor.uuid, key, null);
    if (batchDepth && !j.deferDepth) await orderDepthBatch(actor, [key], j.depthGen);
    return { key, img: imgPath, depth: d.depth, depthError: d.error, depthBatch: batchDepth, chroma: cut.stats, fit: px.fit };
  } catch (e) {
    setProgress(actor.uuid, key, "failed");
    throw e;
  }
}

/** Compute (again) the depth map of one expression from its keyed picture (free and local, or `gen` = {approved}: paid, API). */
export async function regenerateDepth(actor, key, { gen = null } = {}) {
  const it = normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET].items[key];
  if (!it?.keyed) throw new Error("noKeyed");
  setProgress(actor.uuid, key, "depth");
  try {
    const d = await depthFor(it.keyed, gen ? { auto: false, gen: { ...gen, actor, key } } : { auto: false });
    // depthFor already showed the message of a known problem (code); the caller only reports an unknown one
    if (!d.depth) throw Object.assign(new Error(d.error || "depth"), { code: d.error || "failed" });
    // only onto the picture the map was made from (a batch result may have replaced it meanwhile: wave-1 L2)
    const next = await writeArt(actor, (a) => (a.sets[SET].items[key]?.keyed === it.keyed ? setExpressionDepth(a, key, d.depth) : null));
    if (!next) throw Object.assign(new Error(`${actor.name} / ${key}: the picture changed while its depth map was made; the map ${d.depth} was not applied.`), { code: "changed" });
    await refreshStage(actor, key);
    return d.depth;
  } finally { setProgress(actor.uuid, key, null); }
}

// ------------------------------------------------------------------------------------------------ estimate

/**
 * Cost of a run before paying (ai-gen's estimate for the chosen provider / model / quality / mode at the canvas size).
 * opts: {provider, model, quality, anchorQuality, mode: "now"|"batch"}. Returns estimateRun(...) + {canBatch, noBatchReason, hasKey, size}.
 */
export function estimateFor(actorCanvas, jobs, opts) {
  const api = aigen();
  const base = { typeKey: TYPE_KEY, width: actorCanvas.w, height: actorCanvas.h, provider: opts.provider, model: opts.model, refsCount: 1, mode: opts.mode === "batch" ? "batch" : "sync" };
  const info = api.estimateGeneration({ ...base, quality: opts.quality });
  let source = info.source;
  const run = estimateRun(jobs, opts, ({ quality, count }) => {
    const e = api.estimateGeneration({ ...base, quality, count });
    // the measured 2.5 figure grows with the canvas like ai-gen's table does (wave-1 L1)
    const c = calibrated(e.perImage, { model: e.model, quality: e.quality, mode: e.mode, source: e.source, width: e.width, height: e.height });
    if (c.source === "measured") source = "measured";
    return c.cost * count;
  });
  return { ...run, canBatch: info.canBatch, noBatchReason: info.noBatchReason, hasKey: info.hasKey, size: `${info.width}×${info.height}`, modelLabel: info.modelLabel, source };
}

// ------------------------------------------------------------------------------------------------ Now (sync)

async function saveCandidate(e, dir, stem) {
  const blob = e?.candidates?.[0]?.blob;
  if (!blob) throw e;
  const { save } = await aigenLib();
  const r = await save.saveImageBlobEx(blob, { dir, name: stem, exactName: true, passthrough: true, ifExists: "reuse" });
  return { path: r.path, cost: Number(e.cost) || 0 };
}

async function generateNow({ actor, kind, key, prompt, editImage, canvas, setId, quality, provider, model, signal }) {
  const api = aigen();
  const r = rnd();
  const dir = setDir(setId);
  const st = stems(kind === "anchor" ? "anchor" : key, r);
  setProgress(actor.uuid, kind === "anchor" ? "neutral" : key, "generating");
  let res;
  try {
    res = await api.generateImage({
      typeKey: TYPE_KEY, description: prompt, name: st.raw, editImage, width: canvas.w, height: canvas.h, provider, model, quality,
      saveTo: { dir, name: st.raw, exactName: true }, output: { passthrough: true }, caller: MODULE_ID, signal
    });
  } catch (e) {
    const pk = kind === "anchor" ? "neutral" : key;
    if (!e?.candidates?.length) { setProgress(actor.uuid, pk, e?.name === "AbortError" ? null : "failed"); throw e; }
    try { res = await saveCandidate(e, dir, st.raw); }   // paid for: never lose it
    catch (err) { setProgress(actor.uuid, pk, "failed"); throw err; }   // the tile must not stay on "generating" (wave-1 L5)
  }
  return { r, rawPath: res.path, cost: res.cost };
}

/** Now pictures: a processing error that is not permanent is tried again (processResult is idempotent: wave-2 L6). */
export const NOW_RETRY = { tries: 2, ms: 1500 };
const wait = (ms) => new Promise((res) => setTimeout(res, ms));
async function processNow(j) {
  for (let i = 0; ; i++) {
    try { return await processResult(j); }
    catch (e) {
      if (e?.permanent || i >= NOW_RETRY.tries) throw e;
      console.warn(`${MODULE_ID} | ${j.actor.name} / ${j.kind === "anchor" ? "neutral" : j.key}: processing failed, trying again`, e);
      await wait(NOW_RETRY.ms * (i + 1));
    }
  }
}

/**
 * A paid Now picture could not be processed: remember it on the set (set.unprocessed) so the tile can process it again
 * for free (reprocessUnprocessed). -> the `failed` row {key, error, kept, raw}. Never throws.
 */
async function nowFailed(j, e) {
  const key = j.kind === "anchor" ? "neutral" : j.key;
  const row = { key, error: String(e?.message ?? e), kept: false, raw: j.rawPath };
  if (e?.permanent) return row;   // e.g. no key background: processing it again would fail the same way
  const note = { raw: j.rawPath, kind: j.kind, r: j.r, level: j.level, model: j.model, quality: j.quality, cost: Number(j.cost) || 0, anchorAt: j.anchorAt,
    keyColor: j.keyColor, canvas: j.canvas, setId: j.setId, src: j.src, depthGen: j.depthGen ?? undefined, error: row.error.slice(0, 300), at: Date.now() };
  try {
    row.kept = !!(await writeArt(j.actor, (a) => setUnprocessed(a, key, note)));
    if (row.kept) setProgress(j.actor.uuid, key, null);   // the tile shows "not processed" (from the flag)
  } catch (err) { console.error(`${MODULE_ID} | ${j.actor.name} / ${key}: the paid picture stays at ${j.rawPath}`, err); }
  return row;
}

/** Process a kept paid Now picture again (free: no provider call). Throws when it fails again (the note stays). */
export async function reprocessUnprocessed(actor, key) {
  const n = normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET].unprocessed?.[key];
  if (!n) throw new Error("noUnprocessed");
  const j = { actor, kind: n.kind, key, r: n.r || rnd(), rawPath: n.raw, level: n.level, model: n.model, quality: n.quality, cost: n.cost,
    anchorAt: n.anchorAt, keyColor: n.keyColor, canvas: n.canvas, setId: n.setId, src: n.src, depthGen: n.depthGen ?? null };
  const same = (a) => a.sets[SET].unprocessed?.[key]?.raw === n.raw;
  let r;
  try { r = await processResult(j); }
  catch (e) {
    try { await writeArt(actor, (a) => (same(a) ? setUnprocessed(a, key, { ...a.sets[SET].unprocessed[key], error: String(e?.message ?? e).slice(0, 300), at: Date.now() }) : null)); }
    catch (err) { console.warn(`${MODULE_ID} | unprocessed note`, err); }
    throw e;
  }
  try { await writeArt(actor, (a) => (same(a) ? setUnprocessed(a, key, null) : null)); }   // usually gone already (putExpression)
  catch (err) { console.warn(`${MODULE_ID} | unprocessed note`, err); }
  return r;
}

/**
 * Now mode: anchor first (when asked), then the expressions with at most FAST_PARALLEL requests at once.
 * @returns {Promise<{done:string[], failed:{key:string, error:string}[], cost:number}>}
 */
export async function runNow(actor, jobs, opts, { signal } = {}) {
  const out = { done: [], failed: [], cost: 0, depthBatch: null };
  // depth through the Batch API: one batch for the whole run, ordered after the last picture
  const batchDepth = !!opts.depthGen && depthModeOf(opts.depthGen) === "batch";
  const finish = async () => {
    if (batchDepth && out.done.length) out.depthBatch = await orderDepthBatch(actor, [...out.done], opts.depthGen);
    return out;
  };
  const { provider, model } = opts;
  let art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  let setId = runSetId(art.sets[SET]);
  if (jobs.anchor) {
    const src = sourceOf(actor);
    if (!src) throw new Error("noPortrait");
    const canvas = await imageSize(src);
    let g;
    try {
      g = await generateNow({ actor, kind: "anchor", prompt: jobs.anchorPrompt, editImage: src, canvas, setId, quality: opts.anchorQuality, provider, model, signal });
      out.cost += g.cost;
    } catch (e) {
      out.failed.push({ key: "neutral", error: String(e?.message ?? e) });
      return out;   // no anchor, no expressions
    }
    const j = { actor, kind: "anchor", r: g.r, rawPath: g.rawPath, canvas, setId, keyColor: opts.keyColor, model, quality: opts.anchorQuality, cost: g.cost, src, depthGen: opts.depthGen, deferDepth: batchDepth };
    try {
      await processNow(j);
      out.done.push("neutral");
    } catch (e) {
      out.failed.push(await nowFailed(j, e));
      return out;
    }
    art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  }
  const anchor = art.sets[SET].anchor;
  if (jobs.items.length && !anchor) { await finish(); throw new Error("noAnchor"); }
  setId = art.sets[SET].id;
  const canvas = art.sets[SET].canvas;
  const queue = [...jobs.items];
  const worker = async () => {
    while (queue.length) {
      if (signal?.aborted) return;
      const it = queue.shift();
      let g;
      try {
        g = await generateNow({ actor, kind: "expr", key: it.key, prompt: it.prompt, editImage: anchor.keyed, canvas, setId, quality: opts.quality, provider, model, signal });
        out.cost += g.cost;
      } catch (e) {
        out.failed.push({ key: it.key, error: String(e?.message ?? e) });
        continue;
      }
      const j = { actor, kind: "expr", key: it.key, r: g.r, rawPath: g.rawPath, level: it.level, model, quality: opts.quality, cost: g.cost, anchorAt: anchor.at,
        keyColor: anchor.keyColor, canvas, setId, depthGen: opts.depthGen, deferDepth: batchDepth };
      try {
        await processNow(j);
        out.done.push(it.key);
      } catch (e) {
        out.failed.push(await nowFailed(j, e));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(FAST_PARALLEL, queue.length) }, worker));
  return finish();
}

// ------------------------------------------------------------------------------------------------ Batch

/** Submit the expressions of `jobs.items` as one batch (edit source = the current anchor). */
async function submitExpressions(actor, items, opts) {
  const rec = await submitCastBatch(opts, exprBatchItems(actor, items, opts));
  return rec;
}

/**
 * The batch items of an actor's expressions (edit source = the current anchor), not sent. ai-gen's Gotowość plan puts
 * the expressions of several actors into ONE partia (phase 4.2, adversary TH #1): every item carries its own actor.
 */
export function exprBatchItems(actor, items, opts) {
  const art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  const set = art.sets[SET];
  if (!set.anchor) throw new Error("noAnchor");
  return items.map((it) => {
    const r = rnd();
    const clause = it.clause || clauseFor(it.key, it.level);
    return {
      id: itemId(it.key, r), description: it.prompt ?? planJobs({ keys: [it.key], levels: { [it.key]: it.level }, clauses: { [it.key]: clause } }).items[0]?.prompt,
      name: stems(it.key, r).raw, editImage: set.anchor.keyed, width: set.canvas.w, height: set.canvas.h,
      saveTo: { dir: setDir(set.id), name: stems(it.key, r).raw },
      // the source anchor's key colour and canvas ride along (wave-1 M3): a newer anchor must not change how this one is cut
      payload: { kind: "expr", actorUuid: actor.uuid, key: it.key, r, level: cleanLevel(it.level), quality: opts.quality, model: opts.model, anchorAt: set.anchor.at,
        keyColor: cleanKeyId(set.anchor.keyColor), canvas: { w: set.canvas.w, h: set.canvas.h },
        ...(opts.depthGen ? { depthGen: { approved: Number(opts.depthGen.approved) || 0, mode: depthModeOf(opts.depthGen) } } : {}) }
    };
  });
}

/**
 * One partia of our items (the items of one or several actors; one provider + model + quality per partia).
 * `group` = {provider, model, quality}. -> the ai-gen batch record.
 */
export async function submitCastBatch(group, items) {
  const rec = await aigen().submitImageBatch({ typeKey: TYPE_KEY, apply: APPLY_ID, items, provider: group.provider, model: group.model, quality: group.quality, caller: MODULE_ID });
  startPolling();
  return rec;
}

/**
 * Batch mode: one batch for the anchor (its handler then submits the expressions, and the strip / pose of
 * `opts.thenParts` from the NEW anchor: adversary TH #4), or the expressions directly.
 */
export async function runBatch(actor, jobs, opts) {
  if (!jobs.anchor) return submitExpressions(actor, jobs.items, opts);
  const item = await anchorBatchItem(actor, jobs, opts);
  return submitCastBatch({ provider: opts.provider, model: opts.model, quality: opts.anchorQuality }, [item]);
}

/**
 * The batch item of an actor's anchor, not sent (the Gotowość plan puts several actors' anchors into ONE partia).
 * `opts.thenParts` = {strip?: {opts, mode}, pose?: {opts, mode}}: made from this anchor once it has arrived.
 */
export async function anchorBatchItem(actor, jobs, opts) {
  const art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  const src = sourceOf(actor);
  if (!src) throw new Error("noPortrait");
  const canvas = await imageSize(src);
  const setId = runSetId(art.sets[SET]);
  const r = rnd();
  const st = stems("anchor", r);
  const parts = thenPartsOf(opts.thenParts);
  // ai-gen bugfix H-06: a custom expression's text is the GM's own words: it rides as the item's `secret` (kept in this
  // browser by ai-gen), never in the payload (a world setting every player receives)
  const clauses = Object.fromEntries(jobs.items.filter((it) => it.clause && it.clause !== clauseFor(it.key, it.level)).map((it) => [it.key, it.clause]));
  const then = jobs.items.length || parts ? {
    items: jobs.items.map((it) => ({ key: it.key, level: it.level })),
    quality: opts.quality, model: opts.model, provider: opts.provider,
    ...(opts.depthGen ? { depthGen: { approved: Number(opts.depthGen.approved) || 0, mode: depthModeOf(opts.depthGen) } } : {}),
    ...(parts ?? {})
  } : null;
  return {
    id: itemId("anchor", r), description: jobs.anchorPrompt, name: st.raw, editImage: src, width: canvas.w, height: canvas.h,
    saveTo: { dir: setDir(setId), name: st.raw },
    payload: { kind: "anchor", actorUuid: actor.uuid, r, setId, canvas, keyColor: cleanKeyId(opts.keyColor), src, quality: opts.anchorQuality, model: opts.model, then,
      ...(opts.depthGen ? { depthGen: { approved: Number(opts.depthGen.approved) || 0, mode: depthModeOf(opts.depthGen) } } : {}) },
    ...(Object.keys(clauses).length ? { secret: { clauses } } : {})
  };
}

/** {strip?, pose?} of a run -> the JSON-safe `then` part ({opts: {provider, model, quality, keyColor?}, mode}) or null. */
function thenPartsOf(tp) {
  const out = {};
  for (const k of [STRIP_KEY, POSE_KEY]) {
    const x = tp?.[k];
    if (!x?.opts) continue;
    const o = x.opts;
    out[k] = { mode: x.mode === "batch" ? "batch" : "now", opts: { provider: o.provider, model: o.model, quality: o.quality, mode: o.mode, ...(o.keyColor ? { keyColor: o.keyColor } : {}) } };
  }
  return Object.keys(out).length ? out : null;
}

/** The strip / pose a batch anchor was to make once it arrived (adversary TH #4): from the NEW anchor, in its own mode. */
async function runThenPart(actor, kind, part) {
  const strip = kind === STRIP_KEY;
  try {
    if (part.mode === "batch") {
      await (strip ? submitStrip(actor, part.opts) : submitPose(actor, part.opts));
      ui.notifications?.info(game.i18n.format(strip ? "MTH.Gen.Strip.Submitted" : "MTH.Gen.Pose.Submitted", { name: actor.name }));
    } else {
      const r = await (strip ? runStripNow(actor, part.opts) : runPoseNow(actor, part.opts));
      if (r?.ok) ui.notifications?.info(game.i18n.format(strip ? "MTH.Gen.Strip.Done" : "MTH.Gen.Pose.Done", { name: actor.name, cost: `$${(Number(r.cost) || 0).toFixed(3)}` }));
    }
  } catch (e) {
    console.error(`${MODULE_ID} | ${actor.name}: the ${kind} after the anchor was not made`, e);
    ui.notifications?.error(game.i18n.format(strip ? "MTH.Gen.Strip.Failed" : "MTH.Gen.Pose.Failed", { name: actor.name, error: e?.message ?? String(e) }), { permanent: true });
  }
}

/**
 * A picture of a batch: processed with its depth map deferred; in batch depth mode the key joins the depth queue of its
 * source batch (one depth batch per finished batch and actor). A processing error that ai-gen will retry leaves the tile
 * on "in a batch" (wave-1 L3); the final verdict comes from onBatchUpdate.
 */
async function processBatchPicture(j, batchId) {
  let r;
  try { r = await processResult({ ...j, deferDepth: true }); }
  catch (e) { if (!e?.permanent) setProgress(j.actor.uuid, j.kind === "anchor" ? "neutral" : j.key, null); throw e; }
  if (r.depthBatch && !r.skipped) queueDepth(batchId, j.actor, r.key, j.depthGen);
  // a replay of a picture whose map was approved but never ordered (the first attempt's queue was lost: wave-2 L2)
  else if (r.skipped && r.depthPending) queueDepth(batchId, j.actor, r.key, j.depthGen ?? { approved: r.depthPending.approved, mode: "batch" });
  return r;
}

/**
 * The expressions a batch anchor was to send could not be sent (wave-2 L1): a permanent message naming them, and a
 * note on the anchor (when it is still `raw`) that the workshop shows; the keys stay missing, so they are selected.
 */
async function thenNotSent(actor, raw, keys, error, { replaced = false } = {}) {
  console.error(`${MODULE_ID} | ${actor.name}: the expressions after the anchor ${raw} were not sent (${keys.join(", ")})`, error);
  const msg = String(error?.message ?? error ?? "");
  ui.notifications?.error(game.i18n.format(replaced ? "MTH.Gen.Notify.ThenAnchorReplaced" : "MTH.Gen.Notify.ThenNotSent",
    { name: actor.name, error: msg, keys: keys.map(keyLabel).join(", ") }), { permanent: true });
  if (replaced) return;
  try { await writeArt(actor, (a) => setAnchorThenFailed(a, raw, { keys, error: msg.slice(0, 300), at: Date.now() })); }
  catch (e) { console.warn(`${MODULE_ID} | anchor note`, e); }
}

/** ai-gen hands every finished item of our batches here (after saving the raw picture losslessly under our name). */
async function onBatchResult({ path, payload, cost, batch, secret }) {
  const p = payload ?? {};
  const actor = p.actorUuid ? await fromUuid(p.actorUuid).catch(() => null) : null;
  if (!actor) throw Object.assign(new Error(`The actor ${p.actorUuid} is gone; the picture stays at ${path}.`), { permanent: true });
  if (p.kind === "anchor") {
    await processBatchPicture({ actor, kind: "anchor", r: p.r, rawPath: path, canvas: p.canvas, setId: p.setId, keyColor: p.keyColor, model: p.model, quality: p.quality, cost, src: p.src, depthGen: p.depthGen ?? null }, batch?.id);
    // the expressions go out once per anchor (a replayed handler finds the marker: wave-1 L4)
    const thenKeys = (p.then?.items ?? []).map((it) => it?.key).filter(Boolean);
    const thenParts = [STRIP_KEY, POSE_KEY].filter((k) => p.then?.[k]?.opts);
    const hasThen = thenKeys.length || thenParts.length;
    if (hasThen && normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET].anchor?.raw !== path) {
      // another anchor was written in between (a parallel run): this one's expressions are not sent, and that is told (wave-2 L1)
      await thenNotSent(actor, path, [...thenKeys, ...thenParts], "", { replaced: true });
    } else if (hasThen && await writeArt(actor, (a) => markAnchorThen(a, path, Date.now()))) {
      // strip / pose from the NEW anchor (adversary TH #4), each in its own mode, after the anchor's own processing
      for (const k of thenParts) setTimeout(() => runThenPart(actor, k, p.then[k]), 0);
      if (!thenKeys.length) return;
      // the GM confirmed the whole set: the expressions go out as soon as their edit source (the anchor) exists
      // a custom text comes back only in the browser that sent the anchor (ai-gen H-06); older records still carry `clause`
      const all = p.then.items.map((it) => {
        const level = cleanLevel(it.level);
        const clause = secret?.clauses?.[it.key] || it.clause || clauseFor(it.key, level);
        return { key: it.key, level, clause, prompt: clause ? planJobs({ keys: [it.key], levels: { [it.key]: level }, clauses: { [it.key]: clause } }).items[0]?.prompt : "" };
      });
      const items = all.filter((it) => it.prompt);
      const lost = all.filter((it) => !it.prompt).map((it) => it.key);
      if (lost.length) setTimeout(() => thenNotSent(actor, path, lost, game.i18n.localize("MTH.Gen.Notify.ThenOtherBrowser")), 0);
      if (items.length) setTimeout(() => submitExpressions(actor, items, { provider: p.then.provider, model: p.then.model, quality: p.then.quality, depthGen: p.then.depthGen ?? null })
        .then(() => ui.notifications?.info(game.i18n.format("MTH.Gen.Notify.ExprSubmitted", { name: actor.name, n: items.length })))
        .catch((e) => thenNotSent(actor, path, items.map((i) => i.key), e)), 0);
    }
  } else if (p.kind === STRIP_KEY) {
    // ai-gen retries a failed processing; the error is recorded and told once, from its final verdict (onBatchUpdate: wave-1 L3)
    try { await processStrip({ actor, rawPath: path, crop: p.crop, model: p.model, quality: p.quality, cost }); }
    catch (e) { console.warn(`${MODULE_ID} | strip of ${actor.name} (raw: ${path})`, e); setProgress(actor.uuid, STRIP_KEY, null); throw e; }
  } else if (p.kind === POSE_KEY) {
    try { await processPose({ actor, rawPath: path, keyColor: p.keyColor, poseRef: typeof p.poseRef === "string" ? p.poseRef : "", model: p.model, quality: p.quality, cost }); }
    catch (e) { console.warn(`${MODULE_ID} | pose of ${actor.name} (raw: ${path})`, e); setProgress(actor.uuid, POSE_KEY, null); throw e; }
  } else if (p.kind === "depth") {
    await onDepthResult({ path, payload: p });
  } else if (p.kind === "expr") {
    await processBatchPicture({ actor, kind: "expr", key: p.key, r: p.r, rawPath: path, level: p.level, model: p.model, quality: p.quality, cost, anchorAt: p.anchorAt,
      keyColor: p.keyColor, canvas: p.canvas, depthGen: p.depthGen ?? null }, batch?.id);
  } else throw Object.assign(new Error("unknown payload"), { permanent: true });
}

/** Our active batches (ai-gen records), with the actor and keys they will fill. */
export function pendingBatches(actorUuid = null) {
  const api = aigen();
  const list = api?.batch?.listBatches?.() ?? [];
  const out = [];
  for (const rec of list) {
    if (!["submitting", "pending", "cancelling"].includes(rec.status)) continue;
    const mine = (rec.items ?? []).filter((i) => i.meta?.apply === APPLY_ID);
    if (!mine.length) continue;
    const done = new Set(rec.ingest?.ids ?? []);
    for (const i of mine) {
      const p = i.meta.payload ?? {};
      if (actorUuid && p.actorUuid !== actorUuid) continue;
      if (done.has(i.id)) continue;
      out.push({ batchId: rec.id, status: rec.status, createdAt: rec.createdAt, kind: p.kind, key: p.kind === "anchor" ? "neutral" : [STRIP_KEY, POSE_KEY].includes(p.kind) ? p.kind : p.key, then: [...(p.then?.items ?? []).map((t) => t.key), ...[STRIP_KEY, POSE_KEY].filter((k) => p.then?.[k]?.opts)] });
    }
  }
  return out;
}

// ai-gen checks batches every 5 min; while one of ours is out, ask every 30 s (a GET per batch; the live test took ~1.5 min).
// ai-gen with ONE adaptive poller (pollState.adaptive, UX phase 3): it already asks every 30 s while a young batch is
// out, so we only tell it that one was just sent (kickPoller) instead of running a second clock.
let pollTimer = null;
export function startPolling() {
  if (pollTimer || !game.user?.isGM) return;
  const b = aigen()?.batch;
  if (b?.pollState?.adaptive && typeof b.kickPoller === "function") { b.kickPoller(); return; }
  pollTimer = setInterval(() => {
    if (!pendingBatches().length) { clearInterval(pollTimer); pollTimer = null; return; }
    aigen()?.batch?.checkBatches?.({ force: true });
  }, POLL_MS);
}

// ------------------------------------------------------------------------------------------------ VS eye strip
// One paid picture per character (strip.mjs): a 1536x1024 edit of the reference (the anchor cutout, else the portrait,
// flattened on a dark grey), its own model / quality (default 2.5 Sunburst medium), Now or Batch like the rest. The raw
// picture is kept (lossless, provider bytes); the band (full width x width / 4, centre `crop`) is cut here into a lossless
// PNG and becomes art.vsStrip. A refusal by the provider (moderation) is remembered in art.vsStripGen.error and told to
// the GM: the VS then keeps using the face band cut from the character's picture.

const stripBase = (actor) => `${(actor.name ?? "").slugify?.({ strict: true }) || "actor"}-${actor.id}`.slice(0, 60);

/** The reference of an actor's strip: {path, source} (strip.mjs stripRefOf) or null. */
export function stripRefFor(actor) {
  return stripRefOf(normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET], sourceOf(actor));
}

/** The reference picture flattened on REF_BG, longest side at most `max` (strip: 1024) -> PNG Blob. */
async function stripRefBlob(path, max = REF_MAX_EDGE) {
  const bmp = await loadBitmap(path);
  try {
    const { w, h } = refSize(bmp.width, bmp.height, max);
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext("2d");
    ctx.fillStyle = `rgb(${REF_BG.join(",")})`; ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, w, h);
    return await c.convertToBlob({ type: "image/png" });
  } finally { bmp.close?.(); }
}

/**
 * Cost of one strip before paying: opts {provider, model, quality, mode}. Never throws.
 * @returns {{ok:boolean, cost:number, hasKey:boolean, canBatch:boolean, mode:"batch"|"now", modelLabel:string, quality:string, size:string, error?:string}}
 */
export function estimateStrip(opts) {
  try {
    const api = aigen();
    const canBatch = !!api.providers.supportsBatchFor(opts.provider, opts.model);
    const mode = opts.mode === "batch" && canBatch ? "batch" : "now";
    const e = api.estimateGeneration({ typeKey: TYPE_KEY, width: STRIP_GEN.w, height: STRIP_GEN.h, provider: opts.provider, model: opts.model, quality: opts.quality, refsCount: 1, mode: mode === "batch" ? "batch" : "sync" });
    const c = calibrated(e.perImage, { model: e.model, quality: e.quality, mode: e.mode, source: e.source, width: e.width, height: e.height });
    return { ok: true, cost: c.cost, hasKey: e.hasKey, canBatch, mode, modelLabel: e.modelLabel, quality: e.quality, size: `${e.width}×${e.height}` };
  } catch (e) {
    return { ok: false, cost: NaN, hasKey: false, canBatch: false, mode: "now", modelLabel: "", quality: "", size: "", error: String(e?.message ?? e) };
  }
}

/** Cut the band of `rawPath` at `crop` and upload it (lossless PNG). -> {path, center} */
async function cutStrip(actor, rawPath, crop) {
  const bmp = await loadBitmap(rawPath);
  let rgba, rect;
  try {
    rect = stripRect(bmp.width, bmp.height, crop);
    const c = new OffscreenCanvas(rect.sw, rect.sh);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bmp, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, rect.sw, rect.sh);
    rgba = ctx.getImageData(0, 0, rect.sw, rect.sh).data;
  } finally { bmp.close?.(); }
  const r = /\.([a-z0-9]{6})_raw\.[a-z0-9]+$/i.exec(rawPath)?.[1] ?? rnd();
  const st = stripStems(stripBase(actor), r, rect.center);
  const path = await uploadPng(STRIP_DIR, st.band, await encodeRgb(rgba, rect.sw, rect.sh));
  return { path, center: rect.center };
}

/** A strip picture arrived (Now or Batch): cut the band, write art.vsStrip (+ the raw picture for a later re-crop). */
export async function processStrip({ actor, rawPath, crop = DEFAULT_CROP, model, quality, cost }) {
  // a replayed batch result (ai-gen could not write its marker) must not push the same picture into the history (wave-2 L4)
  const art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  if (rawPath && [art.vsStripGen, ...(art.vsStripGen?.history ?? [])].some((e) => e?.raw === rawPath)) {
    console.info(`${MODULE_ID} | ${actor.name} / strip: ${rawPath} is already applied (replayed batch result)`);
    return art.vsStrip ?? "";
  }
  setProgress(actor.uuid, STRIP_KEY, "processing");
  try {
    const band = await cutStrip(actor, rawPath, cleanCrop(crop));
    await writeArt(actor, (a) => putStrip(a, { img: band.path, raw: rawPath, crop: band.center, model, quality, cost: Number(cost) || 0, at: Date.now() }));
    setProgress(actor.uuid, STRIP_KEY, null);
    return band.path;
  } catch (e) {
    setProgress(actor.uuid, STRIP_KEY, "failed");
    throw e;
  }
}

/** Cut the band again from the kept raw picture (free, no call). */
export async function recropActorStrip(actor, crop) {
  const g = normalizeArt(actor.getFlag(MODULE_ID, "art")).vsStripGen;
  if (!g?.raw) throw new Error("noRaw");
  setProgress(actor.uuid, STRIP_KEY, "processing");
  try {
    const band = await cutStrip(actor, g.raw, cleanCrop(crop));
    const next = await writeArt(actor, (a) => (a.vsStripGen?.raw === g.raw ? recropStrip(a, { img: band.path, crop: band.center }) : null));
    if (!next) throw new Error("changed");
    return band.path;
  } finally { setProgress(actor.uuid, STRIP_KEY, null); }
}

/** A strip try failed: remember it on the actor and tell the GM (a refusal clearly: the VS uses the face band).
 *  `toast: false` = a batch outcome (ai-gen's notice or onBatchUpdate's per-character toast tells the GM). */
export async function stripFailed(actor, err, { toast = true } = {}) {
  const code = err?.code === "moderation" ? "moderation" : stripErrorCode(err);
  const text = String(err?.message ?? err ?? "").slice(0, 300);
  setProgress(actor.uuid, STRIP_KEY, null);
  try { await writeArt(actor, (a) => setStripError(a, { code, text, at: Date.now() })); } catch (e) { console.warn(`${MODULE_ID} | strip error note`, e); }
  if (!toast) return code;
  if (code === "moderation") ui.notifications?.warn(game.i18n.format("MTH.Gen.Strip.Refused", { name: actor.name }), { permanent: true });
  else ui.notifications?.error(game.i18n.format("MTH.Gen.Strip.Failed", { name: actor.name, error: text }), { permanent: true });
  return code;
}

/** Now: one strip while the GM waits. -> {ok, cost, code?} (a provider failure is reported, not thrown). */
export async function runStripNow(actor, opts, { signal } = {}) {
  const ref = stripRefFor(actor);
  if (!ref) throw new Error("noPortrait");
  const r = rnd();
  const st = stripStems(stripBase(actor), r);
  setProgress(actor.uuid, STRIP_KEY, "generating");
  let res;
  try {
    res = await aigen().generateImage({
      typeKey: TYPE_KEY, description: stripPrompt(), name: st.raw, editImage: await stripRefBlob(ref.path), width: STRIP_GEN.w, height: STRIP_GEN.h,
      provider: opts.provider, model: opts.model, quality: opts.quality,
      saveTo: { dir: STRIP_DIR, name: st.raw, exactName: true }, output: { passthrough: true }, caller: MODULE_ID, signal
    });
  } catch (e) {
    if (e?.candidates?.length) {
      // paid for: never lose it; when even the rescue save fails, report it (never throw, never stay "generating": wave-2 L3)
      try { res = await saveCandidate(e, STRIP_DIR, st.raw); }
      catch (err) {
        console.error(`${MODULE_ID} | strip: the paid picture could not be saved`, err);
        return { ok: false, cost: Number(e.cost) || 0, code: await stripFailed(actor, { code: "failed", message: game.i18n.format("MTH.Gen.Notify.RescueLost", { error: err?.message ?? String(err) }) }) };
      }
    } else if (e?.name === "AbortError") { setProgress(actor.uuid, STRIP_KEY, null); throw e; }
    else { console.warn(`${MODULE_ID} | strip`, e); return { ok: false, cost: 0, code: await stripFailed(actor, e) }; }
  }
  try {
    await processStrip({ actor, rawPath: res.path, model: opts.model, quality: opts.quality, cost: res.cost });
    return { ok: true, cost: Number(res.cost) || 0 };
  } catch (e) {
    console.error(`${MODULE_ID} | strip cut`, e);
    return { ok: false, cost: Number(res.cost) || 0, code: await stripFailed(actor, { code: "failed", message: `${e.message} (raw: ${res.path})` }) };
  }
}

/** Batch: the strip as its own one-item batch (its model may differ from the expressions'). */
export async function submitStrip(actor, opts) {
  return submitCastBatch(opts, [await stripBatchItem(actor, opts)]);
}

/** The batch item of an actor's strip (reference resolved NOW: the anchor when it exists), not sent. */
export async function stripBatchItem(actor, opts) {
  const ref = stripRefFor(actor);
  if (!ref) throw new Error("noPortrait");
  const r = rnd();
  const st = stripStems(stripBase(actor), r);
  return {
    id: itemId(STRIP_KEY, r), description: stripPrompt(), name: st.raw, editImage: await stripRefBlob(ref.path), width: STRIP_GEN.w, height: STRIP_GEN.h,
    saveTo: { dir: STRIP_DIR, name: st.raw },
    payload: { kind: STRIP_KEY, actorUuid: actor.uuid, r, crop: DEFAULT_CROP, model: opts.model, quality: opts.quality, ref: ref.source }
  };
}

// ------------------------------------------------------------------------------------------------ character intro pose
// One paid picture per try (pose.mjs): a 1024x1536 edit of the reference (the anchor's keyed picture on its key colour,
// else the portrait flattened on a dark grey; plus the character reference sheet art.refSheet when it exists), drawn on a flat key colour, own model / quality (default 2.5 Sunburst
// medium), Now or Batch like the rest. The raw picture is kept (provider bytes); the chroma cutout (lossless RGBA PNG)
// becomes art.introPose and the previous one goes to the history. A refusal (moderation) is remembered in
// art.introPoseGen.error and told to the GM: the intro then keeps showing the portrait.

/**
 * The references of an actor's pose: {path, source, keyColor, sheet?, pose?} (pose.mjs poseRefOf; sheet = art.refSheet,
 * pose = art.introPoseRef, the GM's pose reference) or null.
 */
export function poseRefFor(actor, prefKey) {
  const art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  return poseRefOf(art.sets[SET], sourceOf(actor), prefKey, art.refSheet ?? "", art.introPoseRef ?? "");
}

/**
 * Cost of one pose before paying: opts {provider, model, quality, mode}. Never throws. Same shape as estimateStrip.
 */
export function estimatePose(opts, refsCount = 1) {
  try {
    const api = aigen();
    const canBatch = !!api.providers.supportsBatchFor(opts.provider, opts.model);
    const mode = opts.mode === "batch" && canBatch ? "batch" : "now";
    const e = api.estimateGeneration({ typeKey: TYPE_KEY, width: POSE_GEN.w, height: POSE_GEN.h, provider: opts.provider, model: opts.model, quality: opts.quality, refsCount: Math.max(1, refsCount), mode: mode === "batch" ? "batch" : "sync" });
    const how = { model: e.model, quality: e.quality, mode: e.mode, source: e.source, width: e.width, height: e.height };
    const c = poseCost(e.perImage, { ...how, refs: Math.max(1, refsCount) }, calibrated(e.perImage, how));
    return { ok: true, cost: c.cost, hasKey: e.hasKey, canBatch, mode, modelLabel: e.modelLabel, quality: e.quality, size: `${e.width}×${e.height}` };
  } catch (e) {
    return { ok: false, cost: NaN, hasKey: false, canBatch: false, mode: "now", modelLabel: "", quality: "", size: "", error: String(e?.message ?? e) };
  }
}

/** Chroma-cut the raw pose on key colour `keyId` and upload the cutout (lossless RGBA PNG). -> path */
async function cutPose(actor, rawPath, keyId) {
  const bmp = await loadBitmap(rawPath);
  let rgba, w, h;
  try {
    w = bmp.width; h = bmp.height;
    const c = new OffscreenCanvas(w, h);
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(bmp, 0, 0);
    rgba = ctx.getImageData(0, 0, w, h).data;
  } finally { bmp.close?.(); }
  // a pose sent with two or more references (the reference sheet, the pose reference) can come back already transparent:
  // its own alpha is used (alphaCutout is tried first whatever the number of references)
  const key = keyColor(cleanKeyId(keyId)).rgb;
  const nat = alphaCutout(rgba, w, h, { key });
  if (nat) console.info(`${MODULE_ID} | ${actor.name} / pose: ${rawPath} came back transparent; its own alpha is used`);
  const cut = nat ?? chromaCutout(rgba, w, h, { key });
  if (!cut) { console.warn(`${MODULE_ID} | ${actor.name} / pose: no ${cleanKeyId(keyId)} background found in ${rawPath}`); throw noKeyError(); }
  const r = /\.([a-z0-9]{6})_raw\.[a-z0-9]+$/i.exec(rawPath)?.[1] ?? rnd();
  return uploadPng(POSE_DIR, poseStems(stripBase(actor), r).cut, await encodeRgba(cut.rgba, w, h));
}

/** A pose picture arrived (Now or Batch): cut it out, write art.introPose (+ the raw picture, the old pose to the history). */
export async function processPose({ actor, rawPath, keyColor: keyId, poseRef = "", model, quality, cost }) {
  // a replayed batch result must not push the same picture into the history and drop a real older one (wave-2 L4)
  const art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  if (rawPath && [art.introPoseGen, ...(art.introPoseGen?.history ?? [])].some((e) => e?.raw === rawPath)) {
    console.info(`${MODULE_ID} | ${actor.name} / pose: ${rawPath} is already applied (replayed batch result)`);
    return art.introPose ?? "";
  }
  setProgress(actor.uuid, POSE_KEY, "processing");
  try {
    const kc = cleanKeyId(keyId);
    const img = await cutPose(actor, rawPath, kc);
    await writeArt(actor, (a) => putPose(a, { img, raw: rawPath, keyColor: kc, poseRef, model, quality, cost: Number(cost) || 0, at: Date.now() }));
    setProgress(actor.uuid, POSE_KEY, null);
    return img;
  } catch (e) {
    setProgress(actor.uuid, POSE_KEY, "failed");
    throw e;
  }
}

/** A pose try failed: remember it on the actor and tell the GM (a refusal clearly: the intro shows the portrait).
 *  `toast: false` = a batch outcome (ai-gen's notice or onBatchUpdate's per-character toast tells the GM). */
export async function poseFailed(actor, err, { toast = true } = {}) {
  const code = err?.code === "moderation" ? "moderation" : stripErrorCode(err);
  const text = String(err?.message ?? err ?? "").slice(0, 300);
  setProgress(actor.uuid, POSE_KEY, null);
  try { await writeArt(actor, (a) => setPoseError(a, { code, text, at: Date.now() })); } catch (e) { console.warn(`${MODULE_ID} | pose error note`, e); }
  if (!toast) return code;
  if (code === "moderation") ui.notifications?.warn(game.i18n.format("MTH.Gen.Pose.Refused", { name: actor.name }), { permanent: true });
  else ui.notifications?.error(game.i18n.format("MTH.Gen.Pose.Failed", { name: actor.name, error: text }), { permanent: true });
  return code;
}

/** Now: one pose while the GM waits. opts {provider, model, quality, keyColor}. -> {ok, cost, code?} (failures reported, not thrown). */
export async function runPoseNow(actor, opts, { signal } = {}) {
  const ref = poseRefFor(actor, opts.keyColor);
  if (!ref) throw new Error("noPortrait");
  const st = poseStems(stripBase(actor), rnd());
  setProgress(actor.uuid, POSE_KEY, "generating");
  let res;
  try {
    res = await aigen().generateImage({
      typeKey: TYPE_KEY, description: posePrompt(ref.keyColor, posePromptOpts(ref)), name: st.raw, editImage: await stripRefBlob(ref.path, POSE_REF_MAX_EDGE),
      refs: poseRefPaths(ref).slice(1), width: POSE_GEN.w, height: POSE_GEN.h, provider: opts.provider, model: opts.model, quality: opts.quality,
      saveTo: { dir: POSE_DIR, name: st.raw, exactName: true }, output: { passthrough: true }, caller: MODULE_ID, signal
    });
  } catch (e) {
    if (e?.candidates?.length) {
      // paid for: never lose it; a failed rescue save is reported like any failure (wave-2 L3)
      try { res = await saveCandidate(e, POSE_DIR, st.raw); }
      catch (err) {
        console.error(`${MODULE_ID} | pose: the paid picture could not be saved`, err);
        return { ok: false, cost: Number(e.cost) || 0, code: await poseFailed(actor, { code: "failed", message: game.i18n.format("MTH.Gen.Notify.RescueLost", { error: err?.message ?? String(err) }) }) };
      }
    } else if (e?.name === "AbortError") { setProgress(actor.uuid, POSE_KEY, null); throw e; }
    else { console.warn(`${MODULE_ID} | pose`, e); return { ok: false, cost: 0, code: await poseFailed(actor, e) }; }
  }
  try {
    await processPose({ actor, rawPath: res.path, keyColor: ref.keyColor, poseRef: ref.pose ?? "", model: opts.model, quality: opts.quality, cost: res.cost });
    return { ok: true, cost: Number(res.cost) || 0 };
  } catch (e) {
    console.error(`${MODULE_ID} | pose cut`, e);
    return { ok: false, cost: Number(res.cost) || 0, code: await poseFailed(actor, { code: "failed", message: `${e.message} (raw: ${res.path})` }) };
  }
}

/** Batch: the pose as its own one-item batch (its model may differ from the expressions'); applied when it arrives. */
export async function submitPose(actor, opts) {
  return submitCastBatch(opts, [await poseBatchItem(actor, opts)]);
}

/** The batch item of an actor's pose (references resolved NOW: the anchor when it exists), not sent. */
export async function poseBatchItem(actor, opts) {
  const ref = poseRefFor(actor, opts.keyColor);
  if (!ref) throw new Error("noPortrait");
  const r = rnd();
  const st = poseStems(stripBase(actor), r);
  return {
    id: itemId(POSE_KEY, r), description: posePrompt(ref.keyColor, posePromptOpts(ref)), name: st.raw, editImage: await stripRefBlob(ref.path, POSE_REF_MAX_EDGE),
    refs: poseRefPaths(ref).slice(1), width: POSE_GEN.w, height: POSE_GEN.h, saveTo: { dir: POSE_DIR, name: st.raw },
    payload: { kind: POSE_KEY, actorUuid: actor.uuid, r, keyColor: ref.keyColor, model: opts.model, quality: opts.quality, ref: ref.source, sheet: !!ref.sheet, ...(ref.pose ? { poseRef: ref.pose } : {}) }
  };
}

// ------------------------------------------------------------------------------------------------ registration

function registerWithAigen(api) {
  if (!game.user.isGM || !api?.registerImageType) return;
  try {
    api.registerImageType({
      key: TYPE_KEY, label: "MTH.Gen.TypeLabel", group: "MTH.Gen.TypeGroup", owner: MODULE_ID, requiresRef: true,
      // the prompt is built by Talking Heads (catalogue + key colour); the template only wraps it
      defaults: { promptTemplate: "{description}", width: 1024, height: 1536, quality: "medium", provider: "openai", model: "gpt-image-2.5-flare",
        refPurpose: "max", output: { maxEdge: 0, format: "png", quality: 1 } }
    });
  } catch (e) { console.warn(`${MODULE_ID} | ai-gen image type`, e); }
  // the third argument (ai-gen with batch notices) names our items ("Battle Beast · Mina: Uśmiech") and opens the workshop
  try { api.registerBatchApply?.(APPLY_ID, onBatchResult, batchUiSpec()); } catch (e) { console.warn(`${MODULE_ID} | ai-gen batch handler`, e); }
  if (pendingBatches().length) startPolling();
  // ai-gen's Pracownia (UX phase 3): our in-browser work as rows; feature-detected (older ai-gen: nothing happens)
  registerJobSource(api, { progress, progressFrom, labelOf: (p) => batchItemKind(p, { then: false }), openWorkshopFor });
  // one page of the GM only (tab-leader.mjs): two pages of the same GM would each order the same paid maps (bughunt r4)
  actingTab().then((yes) => { if (yes) requeuePendingDepth(); }).catch((e) => console.warn(`${MODULE_ID} | depth orders after start-up`, e));
}

export function registerGeneration() {
  Hooks.on("aiImageGen.ready", registerWithAigen);
  Hooks.on("aiImageGen.batchUpdate", onBatchUpdate);
  Hooks.once("ready", () => { const api = aigen(); if (api?.registerBatchApply) registerWithAigen(api); });
}
