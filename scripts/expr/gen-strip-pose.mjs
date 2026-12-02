// Expressions generation, part of generate.mjs (cleanup TH-17): the VS eye strip and the character intro pose.
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt, SET, putStrip, recropStrip, setStripError, putPose, setPoseError } from "./art.mjs";
import {
  stripRefOf, REF_MAX_EDGE, refSize, REF_BG, STRIP_GEN, stripRect, stripStems, STRIP_DIR, DEFAULT_CROP, STRIP_KEY, cleanCrop, stripErrorCode,
  stripPrompt
} from "./strip.mjs";
import { poseRefOf, POSE_GEN, poseCost, POSE_DIR, poseStems, POSE_KEY, posePrompt, posePromptOpts, POSE_REF_MAX_EDGE, poseRefPaths } from "./pose.mjs";
import { alphaCutout, chromaCutout } from "./chroma.mjs";
import { keyColor, cleanKeyId } from "./catalog.mjs";
import { calibrated, rnd, itemId } from "./gen-plan.mjs";
import { sourceOf, loadBitmap, aigen, TYPE_KEY, savePicture, setProgress, noKeyError } from "./generate.mjs";
import { writeArt } from "./art-write.mjs";
import { saveCandidate, submitCastBatch } from "./gen-run.mjs";

// ------------------------------------------------------------------------------------------------ VS eye strip
// One paid picture per character (strip.mjs): a 1536x1024 edit of the reference (the anchor cutout, else the portrait,
// flattened on a dark grey), its own model / quality (default 2.5 Sunburst medium), Now or Batch like the rest. The raw
// picture is kept (lossless, provider bytes); the band (full width x width / 4, centre `crop`) is cut here into a WebP
// (q0.95, webp.mjs D262) and becomes art.vsStrip. A refusal by the provider (moderation) is remembered in art.vsStripGen.error and told to
// the GM: the VS then keeps using the face band cut from the character's picture.

const stripBase = (actor) => `${(actor.name ?? "").slugify?.({ strict: true }) || "actor"}-${actor.id}`.slice(0, 60);

/** The reference of an actor's strip: {path, source} (strip.mjs stripRefOf) or null. */
export function stripRefFor(actor) {
  return stripRefOf(normalizeArt(actor.getFlag(MODULE_ID, "art")).sets[SET], sourceOf(actor));
}

/** The reference picture flattened on REF_BG, longest side at most `max` (strip: 1024) -> PNG Blob (in memory only, never
 *  saved: the paid request's body stays as tested; webp.mjs D266). */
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

/** Cut the band of `rawPath` at `crop` and upload it (WebP q0.95, webp.mjs D262). -> {path, center} */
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
  const path = await savePicture(STRIP_DIR, st.band, rgba, rect.sw, rect.sh, "band");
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
// medium), Now or Batch like the rest. The raw picture is kept (provider bytes); the chroma cutout (WebP q0.95 with exact
// alpha, webp.mjs D260) becomes art.introPose and the previous one goes to the history. A refusal (moderation) is remembered in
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

/** Chroma-cut the raw pose on key colour `keyId` and upload the cutout (WebP q0.95 with exact alpha, webp.mjs D260). -> path */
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
  return savePicture(POSE_DIR, poseStems(stripBase(actor), r).cut, cut.rgba, w, h, "cut");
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
