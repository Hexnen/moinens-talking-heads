// Expressions: depth maps of generated pictures (pure, no Foundry; tested in dev/test-expr-depth.mjs).
// Every picture of a set (anchor included) gets its own map from ai-gen's browser engine, computed from its KEYED
// picture (portrait size, opaque, flat key colour around the figure): the same input kind as a portrait (an opaque
// picture), and the map lines up pixel for pixel with the cutout, which has the same size.
//
// Settings: the expression type's ai-gen depth settings (= ai-gen's defaults unless the GM changed them, the same ones
// a sheet portrait's map is made with: Depth Anything V2 Large fp16 at 518, the same post-processing, 16-bit PNG), with
// three things forced for an automatic run:
//  - engine "browser": the generative engine is a PAID call, never started without the GM asking;
//  - figure mask off: BiRefNet lite cannot run on the reference RTX 3070 Ti (17 storage buffers needed, 16 allowed) and
//    a failed run poisons the page's ONNX runtime; the key-colour picture needs no mask anyway;
//  - fallback off: a fallback (V2 Small) would be another download the GM never agreed to.
// An automatic run (right after the cutout) never downloads: when the model is not in this browser's cache the picture
// is saved flat and the GM gets ONE clear message (the workshop's "Depth" button then asks for the download).

import { outputGrowth } from "./output-growth.mjs";
/**
 * The depth settings of an expression run from the type's (normalised) ai-gen depth settings.
 * @param {object} cfg  normalizeDepth(getConfig(typeKey).depth) or {} (ai-gen then fills its defaults)
 */
export function exprDepthSettings(cfg = {}) {
  const c = cfg && typeof cfg === "object" ? cfg : {};
  return { ...c, engine: "browser", fallback: false, mask: { ...(c.mask ?? {}), enabled: false } };
}

/**
 * Can an AUTOMATIC run make a map right now, without asking anything? Plain inputs:
 * {hasApi: ai-gen api.depth exists, plan: planBrowserRun(...) result, cached: the primary model file is in the browser cache}.
 * @returns {{ok:true, step:object} | {ok:false, code:string, step?:object}}
 *   codes: "noDepthApi", "noWebGPU" (V2 Large needs WebGPU, fallback off), "plan" (any other plan error),
 *   "extraDownload" (the plan would pull a fallback / mask: refused), "modelMissing" (not downloaded in this browser)
 */
export function depthReadiness({ hasApi, plan, cached }) {
  if (!hasApi) return { ok: false, code: "noDepthApi" };
  if (!plan || plan.error || !plan.primary) return { ok: false, code: plan?.error === "largeNeedsWebGPU" ? "noWebGPU" : "plan" };
  if (plan.mask || plan.fallbacks?.length) return { ok: false, code: "extraDownload", step: plan.primary };
  if (!cached) return { ok: false, code: "modelMissing", step: plan.primary };
  return { ok: true, step: plan.primary };
}

/** A failed depth run (error from api.depth.run) -> a short code for the message. */
export function depthErrorCode(e) {
  if (!e) return "";
  if (e.code === "runtimeBroken") return "runtimeBroken";
  if (e.cancelled || e.name === "AbortError") return "cancelled";
  if (e.code === "flat") return "flat";
  if (e.code === "largeNeedsWebGPU") return "noWebGPU";
  if (e.code === "upload" || e.code === "uploadSession") return "upload";
  return "failed";
}

/**
 * Runs async jobs one after another (depth runs share one model and one GPU: two at once would load the model twice).
 * A failed job does not stop the next one. Returns `run(fn) -> Promise of fn's result`; `run.size()` = jobs not finished.
 */
export function makeSerial() {
  let tail = Promise.resolve();
  let n = 0;
  const run = (fn) => {
    n++;
    const p = tail.then(fn);
    tail = p.then(() => {}, () => {}).finally(() => { n--; });
    return p;
  };
  run.size = () => n;
  return run;
}

/**
 * Show a message once per `code` within `ms` (nine expressions of one run with the model missing = one message).
 * `now` is injectable for tests. Returns `shouldShow(code) -> boolean`.
 */
export function makeOnce(ms = 60_000, now = () => Date.now()) {
  const last = new Map();
  return (code) => {
    const t = now(), p = last.get(code);
    if (p !== undefined && t - p < ms) return false;
    last.set(code, t);
    return true;
  };
}

/** Problem codes depthFor reports itself (one message each); a caller shows only other errors. */
export const DEPTH_CODES = Object.freeze(["noDepthApi", "noWebGPU", "plan", "extraDownload", "modelMissing", "runtimeBroken", "cancelled", "flat", "upload", "failed",
  "noStyleRef", "styleRef", "notApproved"]);   // the last three: generative engine (genDepthRun, submitDepthBatch)

// ------------------------------------------------------------------------------------------------ generative engine
// Depth maps drawn by an image model through the API (ai-gen's "generative" engine, PAID). Test 2026-11-24 (Rudy z
// mackami, report in dev/expressions-plan.md "Głębia przez API"): GPT Image 2.6 Sunburst low gave maps as sharp as the
// hand-picked portrait maps and aligned with the cutout (IoU 0.97-0.98, local offsets <= ~5 px), Depth Anything V2 Large
// was blurry. The user's binding rule: every request sends one of OUR good depth maps as the style example
// (ai-gen gen.styleRef + GEN_STYLE_PREFIX):
//  - the character's own existing map (its portrait's map; for an expression also the anchor's map), so a set stays
//    consistent;
//  - a character without any map: the default style example (Szara Wampirzyca's map, a world setting).

// DEFAULT since 2026-11-24 (user decision after a measured test on Rudy's anchor / sad / laugh with Rudy's own map as
// the style example): GPT Image 2.5 Sunburst low through the provider's BATCH API = $0.0067 a map (720×1280), silhouette
// IoU 0.975-0.984, local offsets 0-4 px: as good as 2.6 Sunburst sync ($0.0236), much better aligned than 2.5 Flare
// batch (13-15 px drift). Sync (2.6 / the type's model, "now") and local Depth Anything stay selectable.

/** OpenAI image-model rates, USD per 1M tokens (ai-gen providers/models.mjs OPENAI_RATES; Batch = half). */
export const OPENAI_RATES = Object.freeze({ sync: Object.freeze({ textIn: 5, imageIn: 8, imageOut: 30 }), batch: Object.freeze({ textIn: 2.5, imageIn: 4, imageOut: 15 }) });
/**
 * Measured token usage of one generative map (OpenAI usage, 2026-11-24, Rudy's anchor / sad / laugh, 720x1280 out, two
 * references at the 512 tier = 2 x 576 image tokens): 2.5 Sunburst low via Batch ~1347 in / ~106 out = $0.0067 a map
 * (ai-gen's table said $0.0156: it counts 1536 tokens per reference and 196 output tokens); 2.6 Sunburst low sync $0.0236
 * (same input -> ~447 output tokens). `textTokens` = the prompt part of the input (1347 - 1152).
 */
export const GEN_DEPTH_MEASURED = Object.freeze({
  "gpt-image-2.5": Object.freeze({ low: Object.freeze({ outTokens: 106 }) }),
  "gpt-image-2.6": Object.freeze({ low: Object.freeze({ outTokens: 447 }) })
});
export const GEN_DEPTH_TEXT_TOKENS = 195;
/** The size the maps were measured at (output-growth.mjs scales the output tokens from it like ai-gen does: bughunt 6 TH-1). */
export const GEN_DEPTH_MEASURED_SIZE = Object.freeze({ w: 720, h: 1280 });
const growth = (w, h) => outputGrowth(w, h, GEN_DEPTH_MEASURED_SIZE);
const depthFamily = (model) => (/gpt-image-2\.6/i.test(String(model)) ? "gpt-image-2.6" : /gpt-image-2\.5/i.test(String(model)) ? "gpt-image-2.5" : "");

/**
 * USD of one generative map from MEASURED token usage, scaled to this request: the references' own image tokens
 * (`refTokens`, as ai-gen plans them: generative.mjs genEstimate), the measured prompt and output tokens (output follows
 * the size like ai-gen's table), at the mode's rates. Applies while ai-gen has only its table guess (`source`
 * "table") for a measured family / quality; otherwise ai-gen's own figure `tableUSD` stays.
 * @returns {{cost:number, source:string}}
 */
export function measuredDepthCost(tableUSD, { model = "", quality = "", source = "table", mode = "batch", refTokens, width = 0, height = 0 } = {}) {
  const m = GEN_DEPTH_MEASURED[depthFamily(model)]?.[quality];
  const ref = Number(refTokens);
  if (source !== "table" || !m || !Number.isFinite(ref) || ref < 0) return { cost: tableUSD, source };
  const r = mode === "batch" ? OPENAI_RATES.batch : OPENAI_RATES.sync;
  const usd = (ref * r.imageIn + GEN_DEPTH_TEXT_TOKENS * r.textIn + m.outTokens * growth(width, height) * r.imageOut) / 1e6;
  return { cost: Math.round(usd * 1e6) / 1e6, source: "measured" };
}

/** Engines the workshop offers for expression maps: the image model (paid, default) or local Depth Anything (free). */
export const DEPTH_ENGINES = Object.freeze(["browser", "generative"]);
export const cleanDepthEngine = (v) => (DEPTH_ENGINES.includes(v) ? v : "generative");
/** How a paid map is sent: "batch" (Batch API, half price, arrives later, default) or "now" (sync, while you wait). */
export const DEPTH_MODES = Object.freeze(["batch", "now"]);
export const cleanDepthMode = (v) => (DEPTH_MODES.includes(v) ? v : "batch");
/** The one "Depth maps" choice of the workshop -> {depthEngine, depthMode}, and back. */
export const DEPTH_CHOICES = Object.freeze(["batch", "now", "browser"]);
export const depthChoiceOf = (p) => (cleanDepthEngine(p?.depthEngine) === "browser" ? "browser" : cleanDepthMode(p?.depthMode));
export const depthPrefsOf = (choice) => (choice === "browser" ? { depthEngine: "browser", depthMode: "batch" }
  : { depthEngine: "generative", depthMode: cleanDepthMode(choice) });
/** Version of the workshop's depth prefs. Saved prefs below it get the new default ONCE (see migrateDepthPrefs). */
export const DEPTH_PREFS_V = 2;

/**
 * One-time migration of the saved workshop prefs (client setting). The workshop always saved its WHOLE prefs object,
 * so a saved depthEngine "browser" is usually the old default, not a choice: prefs without `depthV` (or below
 * DEPTH_PREFS_V) move to the new default (API, batch) once. Afterwards the GM's choice is kept as saved.
 * @returns {{prefs:object, changed:boolean}}
 */
export function migrateDepthPrefs(saved) {
  const p = saved && typeof saved === "object" ? { ...saved } : {};
  if (Number(p.depthV) >= DEPTH_PREFS_V) return { prefs: p, changed: false };
  return { prefs: { ...p, depthEngine: "generative", depthMode: "batch", depthV: DEPTH_PREFS_V }, changed: true };
}

/** The model a depth batch is sent with when the configured one has no Batch API (gpt-image-2.6, OpenRouter). */
export const BATCH_DEPTH_MODEL = Object.freeze({ provider: "openai", model: "gpt-image-2.5-sunburst" });
/** Normalised depth settings for a batch run: kept when the model can batch, else BATCH_DEPTH_MODEL (quality kept). */
export function batchDepthSettings(depth, canBatch) {
  const g = depth?.gen ?? {};
  if (typeof canBatch === "function" && canBatch(g.provider, g.model)) return depth;
  return { ...depth, gen: { ...g, ...BATCH_DEPTH_MODEL } };
}

/**
 * Where the provider's picture of a batch map is saved (losslessly, as returned) before it is turned into the map:
 * next to the keyed picture, `<keyed stem>.<r>_gendepth` (the map itself is written by ai-gen next to it too).
 */
export function genDepthRawName(keyed, r) {
  const s = String(keyed ?? "").split(/[?#]/)[0];
  const slash = s.lastIndexOf("/");
  const file = s.slice(slash + 1).replace(/\.[a-z0-9]+$/i, "") || "depth";
  return { dir: slash > 0 ? s.slice(0, slash) : "", name: `${file}.${r}_gendepth` };
}

/** Terminal statuses of an ai-gen batch record. */
const BATCH_DONE = ["done", "error", "cancelled"];
/**
 * Depth maps of one finished batch record that did NOT arrive (provider error, expired, save failed, handler refused):
 * [{key, actorUuid, error, retry}] for our items (meta.apply === applyId, payload.kind "depth"). A batch that ended in
 * error / cancelled with items never settled gets one entry per such item with the batch error.
 */
export function depthBatchFailures(rec, applyId) {
  if (!rec || !BATCH_DONE.includes(rec.status)) return [];
  const ours = (rec.items ?? []).filter((i) => i?.meta?.apply === applyId && i.meta?.payload?.kind === "depth");
  if (!ours.length) return [];
  const failed = new Map((rec.failed ?? []).map((f) => [f.id, f]));
  const settled = new Set(rec.ingest?.ids ?? []);
  const out = [];
  for (const it of ours) {
    const p = it.meta.payload, f = failed.get(it.id);
    if (f) out.push({ key: p.key, actorUuid: p.actorUuid, error: String(f.error ?? "error"), retry: !!f.retry });
    else if (rec.status !== "done" && !settled.has(it.id) && !(Number(rec.applied) >= ours.length)) {
      out.push({ key: p.key, actorUuid: p.actorUuid, error: String(rec.error ?? rec.status), retry: false });
    }
  }
  return out;
}
/** Default style example for a character without a depth map (Data-relative; the world setting can change it). Shipped
 *  inside the module (Szara Wampirzyca's map), so it exists on any server and in a fresh world. */
export const STYLE_DEFAULT = "modules/moinens-talking-heads/assets/depth-style/szara-wampirzyca_depth.webp";
/** The default before 2026-12-02: a file of one world. Worlds made then still have it stored in the setting. */
export const STYLE_DEFAULT_LEGACY = "worlds/invincible/portraits/szara-wampirzyca_depth.webp";
/**
 * The default style example actually used, from the stored setting and whether its file exists (`exists`: true, false,
 * or null = could not be checked). Nothing is written to the world: a stored path that is MISSING (the old one-world
 * default on another server, a custom file that did not travel with a copied world) falls back to the shipped file;
 * a path that exists, or could not be checked, stays; "" stays "" (the GM cleared it: no default example).
 */
export function resolveStyleDefault(stored, exists = null) {
  const s = typeof stored === "string" ? stored.trim() : "";
  if (!s) return "";
  if (s === STYLE_DEFAULT) return s;
  return exists === false ? STYLE_DEFAULT : s;
}
/** Post-processing forced for a model-drawn map: normalise + gamma only. The full recipe (flying pixels, guided filter,
 *  smoothing) is built for a 518 px Depth Anything output and blurred the model's map (edge sharpness 37 -> 29 in the test). */
export const GEN_POST = Object.freeze({ flyingPixels: false, guided: false, smoothPx: 0 });
/** A paid map is started without a second question only when its own estimate stays within the approved one × this:
 *  rounding only, the same rule as ai-gen's plan runs (ai-gen phase 4 R-18, p4fix2; was 1.5× + $0.005). A dearer one is
 *  asked again with both prices (generate.mjs approveDepthPrice). */
export const APPROVE_SLACK = 1.02;

/** Hand-made map files next to a portrait (`<dir>/<base>_depth.webp|png`, the convention of the test portraits). */
export function portraitDepthCandidates(src) {
  const s = String(src ?? "").split(/[?#]/)[0];
  if (!s || /^[a-z][a-z0-9+.-]*:/i.test(s) || !/\.[a-z0-9]+$/i.test(s) || /_depth\.[a-z0-9]+$/i.test(s)) return [];
  const stem = s.replace(/\.[a-z0-9]+$/i, "");
  return [`${stem}_depth.webp`, `${stem}_depth.png`];
}

/**
 * The style example for one map. `key` = the expression ("neutral" = the anchor), `portraitDepth` = the character
 * portrait's map ("" = none), `anchorDepth` = the set anchor's map ("" = none; never used for the anchor itself),
 * `fallback` = the default example. @returns {{path:string, source:"portrait"|"anchor"|"default"} | null}
 */
export function pickStyleRef({ key = "", portraitDepth = "", anchorDepth = "", fallback = STYLE_DEFAULT } = {}) {
  const p = (v) => (typeof v === "string" ? v.trim() : "");
  if (p(portraitDepth)) return { path: p(portraitDepth), source: "portrait" };
  if (key !== "neutral" && p(anchorDepth)) return { path: p(anchorDepth), source: "anchor" };
  if (p(fallback)) return { path: p(fallback), source: "default" };
  return null;
}

/**
 * Settings of a generative expression run from the type's (normalised) ai-gen depth settings: engine "generative",
 * the style example, no figure mask (the keyed picture needs none), no fallback, GEN_POST. The image model, quality,
 * size cap and prompt stay the type's (ai-gen defaults since its schema v4: GPT Image 2.5 Sunburst, low, 1280 px, the
 * owner's prompt). A batch run then passes through batchDepthSettings (a model without the Batch API -> 2.5 Sunburst).
 */
export function genExprDepthSettings(cfg = {}, styleRef = "") {
  const c = cfg && typeof cfg === "object" ? cfg : {};
  return {
    ...c, engine: "generative", fallback: false,
    mask: { ...(c.mask ?? {}), enabled: false },
    post: { ...(c.post ?? {}), ...GEN_POST },
    gen: { ...(c.gen ?? {}), styleRef: String(styleRef ?? "") }
  };
}

/** Keys whose map a depth run can make: selected ones that have a keyed picture, in the given order. */
export function depthKeys(items, selected, order) {
  const sel = selected instanceof Set ? selected : new Set(selected ?? []);
  return (order ?? Object.keys(items ?? {})).filter((k) => sel.has(k) && items?.[k]?.keyed);
}

/**
 * Cost of `n` paid maps before asking: {n, perMap, total, ok, code}. code: "" | "noKey" | "noEstimate" | "overCap"
 * (cap = the workshop's $ limit; 0 or less = no limit, like overCap in gen-plan).
 */
export function genDepthCost({ n = 0, perMap, hasKey = true, cap = 0 } = {}) {
  const count = Math.max(0, Math.floor(Number(n)) || 0);
  const per = Number(perMap);
  if (!hasKey) return { n: count, perMap: per, total: NaN, ok: false, code: "noKey" };
  if (!Number.isFinite(per) || per < 0) return { n: count, perMap: per, total: NaN, ok: false, code: "noEstimate" };
  const total = Math.round(per * count * 1e6) / 1e6;
  const over = Number(cap) > 0 && total > Number(cap) + 1e-9;
  return { n: count, perMap: per, total, ok: !over, code: over ? "overCap" : "" };
}

/** ai-gen asks before every paid map: yes without a second dialog only within the approved per-map estimate. */
export function withinApproved(approvedPerMap, est, slack = APPROVE_SLACK) {
  const a = typeof approvedPerMap === "number" ? approvedPerMap : NaN, u = typeof est?.usd === "number" ? est.usd : NaN;
  return Number.isFinite(a) && a >= 0 && Number.isFinite(u) && u >= 0 && u <= a * slack + 1e-6;
}
