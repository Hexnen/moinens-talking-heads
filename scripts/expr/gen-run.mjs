// Expressions generation, part of generate.mjs (cleanup TH-17): one result, estimate, Now (sync) and Batch runs.
import { MODULE_ID } from "../constants.mjs";
import {
  normalizeArt, SET, setDepthPending, putAnchor, putExpression, setExpressionDepth, setUnprocessed, setAnchorThenFailed, markAnchorThen
} from "./art.mjs";
import { STRIP_KEY } from "./strip.mjs";
import { POSE_KEY } from "./pose.mjs";
import { alphaCutout, chromaCutout } from "./chroma.mjs";
import { cleanKeyId, keyColor, cleanLevel, clauseFor } from "./catalog.mjs";
import { setDir, stems, estimateRun, calibrated, rnd, runSetId, itemId, planJobs } from "./gen-plan.mjs";
import { sleep as wait } from "../util.mjs";
import {
  setProgress, loadBitmap, fitPixels, savePicture, noKeyError, aigen, TYPE_KEY, aigenLib, sourceOf, imageSize, APPLY_ID,
  keyLabel
} from "./generate.mjs";
import { writeArt, refreshStage } from "./art-write.mjs";
import { depthModeOf, depthFor, orderDepthBatch, queueDepth, onDepthResult } from "./gen-depth.mjs";
import { submitStrip, submitPose, runStripNow, runPoseNow, processStrip, processPose } from "./gen-strip-pose.mjs";

const FAST_PARALLEL = 2;
const POLL_MS = 30_000;
// ------------------------------------------------------------------------------------------------ one result

// Paid sync depth maps by keyed picture, kept until the flag that uses them is written (wave-1 L4: a retried batch
// handler re-makes the same keyed file name, so its map is reused instead of paid again).
const paidDepth = new Map();

/**
 * Turn one generated picture (saved raw, as the provider returned it) into a set file group (keyed: lossless WebP,
 * cutout: WebP q0.95 with exact alpha; webp.mjs) and write the flag.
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
    const keyedPath = await savePicture(dir, st.keyed, nat ? nat.keyed : px.data, canvas.w, canvas.h, "keyed");
    const cut = nat ?? chromaCutout(px.data, canvas.w, canvas.h, { key: keyColor(kc).rgb });
    if (!cut) throw noKeyError({ keyedPath });
    const imgPath = await savePicture(dir, st.cut, cut.rgba, canvas.w, canvas.h, "cut");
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

// shared with the other parts of the generate.mjs split (cleanup TH-17)
export { onBatchResult, saveCandidate };
