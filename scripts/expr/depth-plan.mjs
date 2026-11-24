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
  "noStyleRef", "styleRef", "notApproved"]);   // the last three: generative engine (genDepthRun)

// ------------------------------------------------------------------------------------------------ generative engine
// Depth maps drawn by an image model through the API (ai-gen's "generative" engine, PAID). Test 2026-11-24 (Rudy z
// mackami, report in dev/expressions-plan.md "Głębia przez API"): GPT Image 2.6 Sunburst low gave maps as sharp as the
// hand-picked portrait maps and aligned with the cutout (IoU 0.97-0.98, local offsets <= ~5 px), Depth Anything V2 Large
// was blurry. The user's binding rule: every request sends one of OUR good depth maps as the style example
// (ai-gen gen.styleRef + GEN_STYLE_PREFIX):
//  - the character's own existing map (its portrait's map; for an expression also the anchor's map), so a set stays
//    consistent;
//  - a character without any map: the default style example (Szara Wampirzyca's map, a world setting).

/** Engines the workshop offers for expression maps: local Depth Anything (free) or the image model (paid). */
export const DEPTH_ENGINES = Object.freeze(["browser", "generative"]);
export const cleanDepthEngine = (v) => (DEPTH_ENGINES.includes(v) ? v : "browser");
/** Default style example for a character without a depth map (Data-relative; the world setting can change it). */
export const STYLE_DEFAULT = "worlds/invincible/portraits/szara-wampirzyca_depth.webp";
/** Post-processing forced for a model-drawn map: normalise + gamma only. The full recipe (flying pixels, guided filter,
 *  smoothing) is built for a 518 px Depth Anything output and blurred the model's map (edge sharpness 37 -> 29 in the test). */
export const GEN_POST = Object.freeze({ flyingPixels: false, guided: false, smoothPx: 0 });
/** A paid map is started without a second question only when its own estimate stays within the approved one × this. */
export const APPROVE_SLACK = 1.5;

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
 * size cap and prompt stay the type's (ai-gen defaults: GPT Image 2.6 Sunburst, low, 1280 px, the owner's prompt).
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
  return Number.isFinite(a) && a >= 0 && Number.isFinite(u) && u >= 0 && u <= a * slack + 0.005;
}
