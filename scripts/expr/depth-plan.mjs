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
export const DEPTH_CODES = Object.freeze(["noDepthApi", "noWebGPU", "plan", "extraDownload", "modelMissing", "runtimeBroken", "cancelled", "flat", "upload", "failed"]);
