// Expressions phase 2: generating a character's anchor and expressions inside Foundry (GM only), through moinens-ai-gen.
// Plan dev/expressions-plan.md §4 as overridden by the user's decisions (§14):
//  - ANCHOR: one paid repaint of the portrait on a flat key colour at the portrait's exact size; it IS the neutral
//    expression and the base of all the others.
//  - EXPRESSION: a whole-image edit of the anchor's keyed picture only (never of another expression); the result is
//    fitted to the portrait's exact size (the head may move), cut out by chroma, and gets its own depth map.
//  - Now (sync) or Batch (OpenAI gpt-image-2.5 / Gemini: half price, ~1.5 min in the live test, up to 24 h); the GM picks
//    model, quality and mode in the workshop and confirms the estimate before anything is paid.
// After the picture arrives (this browser, no paid step): fit to the canvas -> `<key>.<r>_key.webp` (lossless WebP RGB) ->
// chroma -> `<key>.<r>.webp` (WebP q0.95 with exact alpha; webp.mjs D260/D261) -> depth map from the keyed picture (ai-gen api.depth) ->
// the whole art flag is written with _replace through one queue. A bust on stage showing that key is refreshed.
import { MODULE_ID, setting } from "../constants.mjs";
import { encodeWebp } from "./webp.mjs";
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
import { writerDuty } from "../th-sync.mjs";
import { useOutputShape, outputShapeInUse } from "./output-growth.mjs";
import { patchUpdate } from "../flag-patch.mjs";
import { keyColor, cleanKeyId, clauseFor, cleanLevel } from "./catalog.mjs";
import { setDir, stems, rnd, itemId, fitRect, planJobs, estimateRun, calibrated, runSetId, exprBatchFailures, pendingKeys } from "./gen-plan.mjs";
import {
  exprDepthSettings, depthReadiness, depthErrorCode, makeSerial, makeOnce, genExprDepthSettings, pickStyleRef, portraitDepthCandidates,
  withinApproved, STYLE_DEFAULT, cleanDepthMode, batchDepthSettings, genDepthRawName, depthBatchFailures, measuredDepthCost
} from "./depth-plan.mjs";
import { sleep as wait, esc } from "../util.mjs";
import { depthQueue, flushDepthQueue, requeuePendingDepth } from "./gen-depth.mjs";
import { onBatchResult, pendingBatches, startPolling } from "./gen-run.mjs";
import { stripFailed, poseFailed } from "./gen-strip-pose.mjs";
export {
  exprDepth, depthStatus, depthFor, genDepthSettings, portraitDepthOf, styleRefFor, calibratedDepthEstimate, estimateGenDepth,
  approveDepthPrice, submitDepthBatch, submitDepthBatchCast, DEPTH_PENDING_TRIES, DEPTH_FLUSH_MS, requeuePendingDepth, flushDepthQueue
} from "./gen-depth.mjs";
export { writeArt } from "./art-write.mjs";
export {
  processResult, regenerateDepth, estimateFor, NOW_RETRY, reprocessUnprocessed, runNow, exprBatchItems, submitCastBatch, runBatch,
  anchorBatchItem, pendingBatches, startPolling
} from "./gen-run.mjs";
export {
  stripRefFor, estimateStrip, processStrip, recropActorStrip, stripFailed, runStripNow, submitStrip, stripBatchItem, poseRefFor, estimatePose,
  processPose, poseFailed, runPoseNow, submitPose, poseBatchItem
} from "./gen-strip-pose.mjs";

export const AIGEN = "moinens-ai-gen";
export const TYPE_KEY = `${MODULE_ID}.expression`;
export const APPLY_ID = `${MODULE_ID}.expr`;
/** World setting: the default style example of the generative depth engine (a character without any depth map). */
export const STYLE_SETTING = "exprDepthStyle";
// B15 (downloads audit 2026-12-01): through getRoute (a routePrefix host); node tests have no `foundry` and get the plain path
const AIGEN_SCRIPTS = globalThis.foundry?.utils?.getRoute?.(`modules/${AIGEN}/scripts`) ?? `/modules/${AIGEN}/scripts`;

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
  return uploadFile(dir, new File([bytes], `${stem}.png`, { type: "image/png" }));
}
async function uploadFile(dir, file) {
  const { save } = await aigenLib();
  await save.ensureDir(dir);
  return (await save.uploadOrThrow(dir, file, { optimized: true })).path;   // optimized: local-media-optimizer keeps it
}
/**
 * Save one picture this module made (owner 2026-12-02: WebP unless PNG is really needed; webp.mjs D260-D262):
 * kind "cut" (RGBA cutout) and "band" (VS strip) as WebP q0.95, "keyed" as LOSSLESS WebP. A browser that cannot make that
 * WebP gets the old lossless PNG (RGBA for a cutout, RGB otherwise). -> Data path
 */
async function savePicture(dir, stem, rgba, w, h, kind) {
  const webp = await encodeWebp(rgba, w, h, kind);
  if (webp) return uploadFile(dir, new File([webp], `${stem}.webp`, { type: "image/webp" }));
  console.info(`${MODULE_ID} | ${stem}: this browser made no ${kind === "keyed" ? "lossless " : ""}WebP; saved as PNG`);
  return uploadPng(dir, stem, kind === "cut" ? await encodeRgba(rgba, w, h) : await encodeRgb(rgba, w, h));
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

// ------------------------------------------------------------------------------------------------ registration

let depthDuty = null;
function registerWithAigen(api) {
  if (!game.user.isGM || !api?.registerImageType) return;
  // our measured prices follow the size like ai-gen's own table (bughunt 6 TH-1); an older ai-gen without it: the old rule
  if (!outputShapeInUse()) import(`${AIGEN_SCRIPTS}/providers/models.mjs`).then((m) => useOutputShape(m.outputShape)).catch(() => {});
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
  // one page only: the stage writer's acting page (two pages of the same GM would each order the same paid maps, bughunt r4).
  // Stage 6b: a writer DUTY (moinen-sync role "stage"), so the page that BECOMES the writer page later (the old one crashed,
  // froze or closed before its 30 s flush; another GM took the role) re-queues the owed maps too, not only a page at start-up.
  // requeuePendingDepth is idempotent (a key already queued or in a pending depth batch is not ordered twice: flushDepth).
  depthDuty ??= writerDuty(() => { requeuePendingDepth(); });
}

export function registerGeneration() {
  Hooks.on("aiImageGen.ready", registerWithAigen);
  Hooks.on("aiImageGen.batchUpdate", onBatchUpdate);
  Hooks.once("ready", () => { const api = aigen(); if (api?.registerBatchApply) registerWithAigen(api); });
}

// shared with the other parts of the generate.mjs split (cleanup TH-17)
export { AIGEN_SCRIPTS, setProgress, loadBitmap, fitPixels, savePicture, uploadFile, encodeRgb, encodeRgba, aigenLib, keyLabel, route };
