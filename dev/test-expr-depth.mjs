// Expressions: depth maps of generated pictures, the pure parts (settings, readiness, error codes, serial queue, once).
// Uses ai-gen's own pure settings and planner, so a change there that would make an automatic run download something
// else (fallback, mask) fails here. Run from the module folder: node dev/test-expr-depth.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import {
  exprDepthSettings, depthReadiness, depthErrorCode, makeSerial, makeOnce, DEPTH_CODES, DEPTH_ENGINES, cleanDepthEngine, STYLE_DEFAULT, STYLE_DEFAULT_LEGACY, resolveStyleDefault, GEN_POST,
  portraitDepthCandidates, pickStyleRef, genExprDepthSettings, depthKeys, genDepthCost, withinApproved, APPROVE_SLACK,
  DEPTH_MODES, cleanDepthMode, DEPTH_CHOICES, depthChoiceOf, depthPrefsOf, migrateDepthPrefs, DEPTH_PREFS_V, BATCH_DEPTH_MODEL,
  batchDepthSettings, genDepthRawName, depthBatchFailures
} from "../scripts/expr/depth-plan.mjs";
import { normalizeDepth, depthDefaults, GEN_STYLE_PREFIX, GEN_PROMPT_DEFAULT } from "../../moinens-ai-gen/scripts/depth-settings.mjs";
import { planBrowserRun } from "../../moinens-ai-gen/scripts/depth/plan.mjs";
import { genDepthConfig, genPrompt, genEstimate } from "../../moinens-ai-gen/scripts/depth/generative.mjs";
import { estimateSyncCost, estimateBatchCost } from "../../moinens-ai-gen/scripts/batch/cost.mjs";
import { genBatchLine } from "../../moinens-ai-gen/scripts/depth/gen-batch.mjs";
import { modelHasBatch } from "../../moinens-ai-gen/scripts/providers/models.mjs";
// = ai-gen providers/index.mjs supportsBatchFor (OpenRouter has no Batch API); index.mjs itself needs Foundry stubs
const supportsBatchFor = (p, m) => (p === "openai" || p === "gemini") && modelHasBatch(p, m);
import { postProcess } from "../../moinens-ai-gen/scripts/depth/post.mjs";

let passed = 0;
const pending = [];
const test = (name, fn) => {
  const done = () => { passed++; console.log(`ok   ${name}`); };
  const fail = (e) => { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; };
  try { const r = fn(); if (r?.then) pending.push(r.then(done, fail)); else done(); } catch (e) { fail(e); }
};
const env = { webgpu: true };
const settle = (cfg) => normalizeDepth(exprDepthSettings(normalizeDepth(cfg, env)), env);
const RTX3070TI = { ok: true, f16: true, maxStorageBuffers: 16 };

test("defaults: the portrait settings (V2 Large fp16 at 518, same post + output) with mask, fallback and paid engine off", () => {
  const d = settle({});
  const def = depthDefaults(env);
  assert.equal(d.engine, "browser");
  assert.equal(d.model, "da2-large"); assert.equal(d.precision, "fp16"); assert.equal(d.resolution, 518);
  assert.equal(d.fallback, false);
  assert.equal(d.mask.enabled, false);
  assert.deepEqual(d.post, def.post, "post-processing = ai-gen's defaults (what a sheet portrait map gets)");
  assert.deepEqual(d.output, def.output);
});

test("the GM's own type settings are kept, except engine / mask / fallback", () => {
  const d = settle({ engine: "generative", fallback: true, mask: { enabled: true, model: "birefnet-lite" }, post: { gamma: 0.75, smoothPx: 5 }, resolution: 770 });
  assert.equal(d.engine, "browser", "the generative engine is a paid call: never automatic");
  assert.equal(d.fallback, false); assert.equal(d.mask.enabled, false); assert.equal(d.mask.model, "birefnet-lite");
  assert.equal(d.post.gamma, 0.75); assert.equal(d.post.smoothPx, 5); assert.equal(d.resolution, 770);
  assert.deepEqual(exprDepthSettings(null).mask, { enabled: false });
});

test("ai-gen's plan for it on the RTX 3070 Ti: ONLY V2 Large fp16 (no fallback, no mask) -> nothing else is downloaded", () => {
  const plan = planBrowserRun(settle({}), RTX3070TI);
  assert.equal(plan.error, undefined);
  assert.deepEqual([plan.primary.repo, plan.primary.device, plan.primary.dtype, plan.primary.sizeMB], ["onnx-community/depth-anything-v2-large", "webgpu", "fp16", 669]);
  assert.deepEqual(plan.fallbacks, []);
  assert.equal(plan.mask, null);
  // a bigger adapter (mask would fit) still gets no mask
  assert.equal(planBrowserRun(settle({ mask: { enabled: true } }), { ...RTX3070TI, maxStorageBuffers: 32 }).mask, null);
  // the unforced defaults WOULD list fallbacks: the reason the settings are forced
  assert.ok(planBrowserRun(normalizeDepth({}, env), RTX3070TI).fallbacks.length > 0);
});

test("readiness: api, WebGPU, extra downloads, model in cache", () => {
  const plan = planBrowserRun(settle({}), RTX3070TI);
  assert.deepEqual(depthReadiness({ hasApi: false, plan, cached: true }), { ok: false, code: "noDepthApi" });
  assert.equal(depthReadiness({ hasApi: true, plan: planBrowserRun(settle({}), { ok: false }), cached: true }).code, "noWebGPU");
  assert.equal(depthReadiness({ hasApi: true, plan: { error: "notBrowserModel", fallbacks: [] }, cached: true }).code, "plan");
  assert.equal(depthReadiness({ hasApi: true, plan: null, cached: true }).code, "plan");
  const extra = depthReadiness({ hasApi: true, plan: planBrowserRun(normalizeDepth({}, env), RTX3070TI), cached: true });
  assert.equal(extra.code, "extraDownload");
  const miss = depthReadiness({ hasApi: true, plan, cached: false });
  assert.equal(miss.ok, false); assert.equal(miss.code, "modelMissing"); assert.equal(miss.step.sizeMB, 669);
  const ok = depthReadiness({ hasApi: true, plan, cached: true });
  assert.equal(ok.ok, true); assert.equal(ok.step.repo, "onnx-community/depth-anything-v2-large");
});

test("error codes of a failed run; every code has its place in DEPTH_CODES", () => {
  assert.equal(depthErrorCode(Object.assign(new Error("x"), { code: "runtimeBroken" })), "runtimeBroken");
  assert.equal(depthErrorCode(Object.assign(new Error("Cancelled."), { name: "AbortError", cancelled: true })), "cancelled");
  assert.equal(depthErrorCode(Object.assign(new Error("flat"), { code: "flat" })), "flat");
  assert.equal(depthErrorCode(Object.assign(new Error("x"), { code: "largeNeedsWebGPU" })), "noWebGPU");
  assert.equal(depthErrorCode(Object.assign(new Error("x"), { code: "uploadSession" })), "upload");
  assert.equal(depthErrorCode(new Error("boom")), "failed");
  assert.equal(depthErrorCode(null), "");
  for (const c of ["runtimeBroken", "cancelled", "flat", "noWebGPU", "upload", "failed", "noDepthApi", "plan", "extraDownload", "modelMissing"]) assert.ok(DEPTH_CODES.includes(c), c);
});

test("serial queue: one job at a time, in order, a failure does not stop the next", async () => {
  const run = makeSerial();
  const log = [];
  let active = 0, maxActive = 0;
  const job = (name, ms, fail = false) => () => new Promise((res, rej) => {
    active++; maxActive = Math.max(maxActive, active); log.push(`start ${name}`);
    setTimeout(() => { active--; log.push(`end ${name}`); fail ? rej(new Error(name)) : res(name); }, ms);
  });
  const a = run(job("a", 20)), b = run(job("b", 5, true)), c = run(job("c", 1));
  assert.equal(run.size(), 3);
  assert.equal(await a, "a");
  await assert.rejects(b, /b/);
  assert.equal(await c, "c");
  assert.equal(maxActive, 1);
  assert.deepEqual(log, ["start a", "end a", "start b", "end b", "start c", "end c"]);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(run.size(), 0);
});

test("once: one message per code within the window", () => {
  let t = 0;
  const once = makeOnce(1000, () => t);
  assert.equal(once("modelMissing"), true);
  assert.equal(once("modelMissing"), false);
  assert.equal(once("failed"), true);
  t = 999; assert.equal(once("modelMissing"), false);
  t = 1000; assert.equal(once("modelMissing"), true);
});

// ------------------------------------------------------------------ depth through the API (generative engine)

test("engines: the API is the default (decision 2026-11-24), local stays selectable; batch is the default mode", () => {
  assert.deepEqual([...DEPTH_ENGINES], ["browser", "generative"]);
  assert.equal(cleanDepthEngine("browser"), "browser");
  for (const v of [undefined, null, "", "comfyui", "GENERATIVE", 1, "generative"]) assert.equal(cleanDepthEngine(v), "generative");
  assert.deepEqual([...DEPTH_MODES], ["batch", "now"]);
  assert.equal(cleanDepthMode("now"), "now");
  for (const v of [undefined, "", "sync", "BATCH"]) assert.equal(cleanDepthMode(v), "batch");
  // the one select of the workshop
  assert.deepEqual([...DEPTH_CHOICES], ["batch", "now", "browser"]);
  assert.equal(depthChoiceOf({}), "batch");
  assert.equal(depthChoiceOf({ depthEngine: "generative", depthMode: "now" }), "now");
  assert.equal(depthChoiceOf({ depthEngine: "browser", depthMode: "now" }), "browser");
  for (const c of DEPTH_CHOICES) assert.equal(depthChoiceOf(depthPrefsOf(c)), c);
  assert.deepEqual(depthPrefsOf("junk"), { depthEngine: "generative", depthMode: "batch" });
});

test("saved workshop prefs: an old save gets the new default once, a choice made after that is kept", () => {
  const old = { provider: "openai", model: "gpt-image-2.5-flare", mode: "now", quality: "low", cap: 2, depthEngine: "browser" };
  const m = migrateDepthPrefs(old);
  assert.equal(m.changed, true);
  assert.deepEqual(m.prefs, { ...old, depthEngine: "generative", depthMode: "batch", depthV: DEPTH_PREFS_V }, "only the depth prefs change");
  assert.equal(depthChoiceOf(m.prefs), "batch");
  // the GM then picks local (the workshop stores depthV with every choice): kept from now on
  const chosen = { ...m.prefs, ...depthPrefsOf("browser"), depthV: DEPTH_PREFS_V };
  assert.deepEqual(migrateDepthPrefs(chosen), { prefs: chosen, changed: false });
  assert.equal(depthChoiceOf(migrateDepthPrefs(chosen).prefs), "browser");
  assert.equal(migrateDepthPrefs({ ...chosen, depthMode: "now", depthEngine: "generative" }).prefs.depthMode, "now");
  // nothing saved: defaults (the workshop does not write anything for an empty save)
  assert.deepEqual(migrateDepthPrefs(null), { prefs: { depthEngine: "generative", depthMode: "batch", depthV: DEPTH_PREFS_V }, changed: true });
  assert.equal(migrateDepthPrefs({ depthV: 1, depthEngine: "browser" }).prefs.depthEngine, "generative");
});

test("style example: portrait map first, anchor map for expressions only, else the default (Szara)", () => {
  const P = "worlds/invincible/portraits/rudy-z-mackami_depth.webp", A = "moinens-talking-heads/sets/x/anchor.ab_key.browser-1_depth.png";
  assert.deepEqual(pickStyleRef({ key: "sad", portraitDepth: P, anchorDepth: A }), { path: P, source: "portrait" });
  assert.deepEqual(pickStyleRef({ key: "neutral", portraitDepth: P, anchorDepth: A }), { path: P, source: "portrait" });
  assert.deepEqual(pickStyleRef({ key: "sad", anchorDepth: A }), { path: A, source: "anchor" }, "an expression of a set keeps the anchor's look");
  assert.deepEqual(pickStyleRef({ key: "neutral", anchorDepth: A }), { path: STYLE_DEFAULT, source: "default" }, "the anchor never copies its own old map");
  assert.deepEqual(pickStyleRef({ key: "laugh" }), { path: STYLE_DEFAULT, source: "default" }, "a new character: Szara's map");
  assert.equal(STYLE_DEFAULT, "modules/moinens-talking-heads/assets/depth-style/szara-wampirzyca_depth.webp", "shipped in the module: any server, fresh world");
  assert.ok(existsSync(new URL(`../${STYLE_DEFAULT.replace("modules/moinens-talking-heads/", "")}`, import.meta.url)), "the shipped default file exists");
  assert.deepEqual(pickStyleRef({ key: "laugh", fallback: "a/b_depth.png" }), { path: "a/b_depth.png", source: "default" });
  assert.equal(pickStyleRef({ key: "laugh", fallback: "" }), null);
  assert.deepEqual(pickStyleRef({ key: "sad", portraitDepth: "  ", anchorDepth: ` ${A} ` }), { path: A, source: "anchor" });
});

test("default style example: a stored path whose file is missing falls back to the shipped one, nothing else changes", () => {
  assert.equal(resolveStyleDefault(STYLE_DEFAULT_LEGACY, false), STYLE_DEFAULT, "old one-world default on another server");
  assert.equal(resolveStyleDefault(STYLE_DEFAULT_LEGACY, true), STYLE_DEFAULT_LEGACY, "old default where the file exists (this PC)");
  assert.equal(resolveStyleDefault(STYLE_DEFAULT_LEGACY, null), STYLE_DEFAULT_LEGACY, "unknown: kept, the run reports a bad file");
  assert.equal(resolveStyleDefault("worlds/w/x_depth.png", false), STYLE_DEFAULT, "a custom file that did not travel");
  assert.equal(resolveStyleDefault(" worlds/w/x_depth.png ", true), "worlds/w/x_depth.png");
  assert.equal(resolveStyleDefault(STYLE_DEFAULT, false), STYLE_DEFAULT);
  assert.equal(resolveStyleDefault("", false), "", "cleared by the GM: no default example");
  assert.equal(resolveStyleDefault(undefined), "");
});

test("hand-made portrait map names next to the portrait", () => {
  assert.deepEqual(portraitDepthCandidates("worlds/invincible/portraits/rudy-z-mackami.webp"),
    ["worlds/invincible/portraits/rudy-z-mackami_depth.webp", "worlds/invincible/portraits/rudy-z-mackami_depth.png"]);
  assert.deepEqual(portraitDepthCandidates("a/szara.png?x=1"), ["a/szara_depth.webp", "a/szara_depth.png"]);
  for (const v of ["", null, "https://x.y/a.webp", "a/b_depth.webp", "a/noext"]) assert.deepEqual(portraitDepthCandidates(v), [], String(v));
});

test("generative settings: style example kept by ai-gen, no mask / fallback, lite post, the type's model + quality", () => {
  const env = { webgpu: true };
  const ref = "worlds/invincible/portraits/rudy-z-mackami_depth.webp";
  const d = normalizeDepth(genExprDepthSettings(normalizeDepth({}, env), ref), env);
  assert.equal(d.engine, "generative"); assert.equal(d.fallback, false); assert.equal(d.mask.enabled, false);
  assert.equal(d.gen.styleRef, ref);
  assert.equal(d.gen.model, "gpt-image-2.5-sunburst"); assert.equal(d.gen.quality, "low"); assert.equal(d.gen.maxLong, 1280);
  assert.equal(d.post.flyingPixels, false); assert.equal(d.post.guided, false); assert.equal(d.post.smoothPx, 0);
  assert.equal(d.post.gamma, depthDefaults(env).post.gamma); assert.equal(d.post.normalize, true);
  // the GM's choices of model / quality / gamma survive, the forced parts do not
  const g = normalizeDepth(genExprDepthSettings(normalizeDepth({ gen: { model: "gpt-image-2.5-flare", quality: "medium" }, post: { gamma: 0.75, guided: true }, mask: { enabled: true } }, env), ref), env);
  assert.equal(g.gen.model, "gpt-image-2.5-flare"); assert.equal(g.gen.quality, "medium"); assert.equal(g.post.gamma, 0.75);
  assert.equal(g.post.guided, false); assert.equal(g.mask.enabled, false);
  assert.deepEqual({ ...GEN_POST }, { flyingPixels: false, guided: false, smoothPx: 0 });
  // the local settings are unchanged by all this
  assert.equal(normalizeDepth(exprDepthSettings(normalizeDepth({}, env)), env).engine, "browser");
});

test("the request ai-gen builds from them: Rudy's 941×1672 -> 720×1280, style prefix before the owner's prompt", () => {
  const env = { webgpu: true };
  const d = normalizeDepth(genExprDepthSettings(normalizeDepth({}, env), "x_depth.webp"), env);
  const cfg = genDepthConfig(d, { width: 941, height: 1672 });
  assert.deepEqual([cfg.provider, cfg.model, cfg.quality, cfg.width, cfg.height], ["openai", "gpt-image-2.5-sunburst", "low", 720, 1280]);
  const prompt = genPrompt(d, { style: true });
  assert.ok(prompt.startsWith(GEN_STYLE_PREFIX)); assert.ok(prompt.endsWith(GEN_PROMPT_DEFAULT));
  const est = genEstimate(cfg, { width: 941, height: 1672 }, NaN, {}, { width: 941, height: 1672 });
  assert.deepEqual(est.ref, { width: 288, height: 512 }); assert.deepEqual(est.styleRef, { width: 288, height: 512 });
  // measured 2026-11-24: 2.6 Sunburst sync $0.0236 a map, 2.5 Sunburst batch $0.0067 (~1347 in / ~106 out tokens); the
  // tables (what the GM sees until ai-gen has learned 3 real costs) stay above the measured costs
  assert.equal(est.refTokens, 1152);
  const item = [{ quality: cfg.quality, width: cfg.width, height: cfg.height, refs: [1, 1] }];
  assert.ok(estimateSyncCost("openai", "gpt-image-2.6-sunburst", item) >= 0.0236);
  const batch = estimateBatchCost("openai", cfg.model, item);
  assert.ok(batch >= 0.0067 && batch < estimateSyncCost("openai", cfg.model, item), `batch table ${batch}`);
});

test("lite post keeps a model's sharp map sharp (the full recipe blurs it)", () => {
  const w = 64, h = 64, D = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) D[y * w + x] = (y < 2 ? 0 : y > 61 ? 1 : 0.5) + (x % 8 < 2 && y >= 2 && y <= 61 ? 0.25 : 0);   // 2 px strands, like hair
  const contrast = (a) => { let s = 0; for (let i = 1; i < a.length; i++) s += Math.abs(a[i] - a[i - 1]); return s / a.length; };
  const base = depthDefaults({ webgpu: true }).post;
  const full = postProcess(D, { w, h, post: base, modelSize: 48 }).depth;
  const lite = postProcess(D, { w, h, post: { ...base, ...GEN_POST }, modelSize: 48 }).depth;
  assert.ok(contrast(lite) > contrast(full) * 1.3, `${contrast(lite)} vs ${contrast(full)}`);
});

test("cost of N paid maps: key, estimate, cap", () => {
  assert.deepEqual(genDepthCost({ n: 9, perMap: 0.0236 }), { n: 9, perMap: 0.0236, total: 0.2124, ok: true, code: "" });
  assert.equal(genDepthCost({ n: 9, perMap: 0.0236, cap: 0.2 }).code, "overCap");
  assert.equal(genDepthCost({ n: 9, perMap: 0.0236, cap: 0 }).ok, true, "cap 0 = no limit");
  assert.equal(genDepthCost({ n: 1, perMap: 0.05, hasKey: false }).code, "noKey");
  assert.equal(genDepthCost({ n: 1, perMap: NaN }).code, "noEstimate");
  assert.equal(genDepthCost({ n: 1, perMap: -1 }).code, "noEstimate");
  assert.equal(genDepthCost({ n: 2.7, perMap: 0.01 }).n, 2);
  assert.equal(genDepthCost({ n: 0, perMap: 0.05 }).total, 0);
});

test("ai-gen's per-map question is answered yes only within the approved estimate", () => {
  assert.equal(withinApproved(0.05, { usd: 0.05 }), true);
  assert.equal(withinApproved(0.05, { usd: 0.05 * APPROVE_SLACK }), true);
  assert.equal(withinApproved(0.05, { usd: 0.05 * APPROVE_SLACK + 0.006 }), false);
  // p4fix2 R-18: the same rule as ai-gen's plan runs, rounding only (2%); the old 1.5x + $0.005 is gone
  assert.equal(APPROVE_SLACK, 1.02);
  assert.equal(withinApproved(0.05, { usd: 0.051 }), true, "2% over: rounding");
  assert.equal(withinApproved(0.05, { usd: 0.0511 }), false, "past 2%: asked");
  assert.equal(withinApproved(0.05, { usd: 0.074 }), false, "the old 1.5x slack is gone");
  assert.equal(withinApproved(0.001, { usd: 0.0055 }), false, "the old +$0.005 is gone");
  assert.equal(withinApproved(0, { usd: 0.001 }), false, "nothing approved: ask");
  assert.equal(withinApproved(0.05, { usd: null }), false);
  assert.equal(withinApproved(undefined, { usd: 0.01 }), false, "nothing approved = no");
  assert.equal(withinApproved(0.05, null), false);
});

test("keys of a depth run: selected, with a keyed picture, in set order", () => {
  const items = { neutral: { keyed: "a" }, smile: { keyed: "b" }, sad: {}, laugh: { keyed: "c" } };
  assert.deepEqual(depthKeys(items, new Set(["laugh", "sad", "neutral"]), ["neutral", "smile", "laugh", "sad"]), ["neutral", "laugh"]);
  assert.deepEqual(depthKeys(items, ["smile"], null), ["smile"]);
  assert.deepEqual(depthKeys(null, ["smile"], null), []);
});

test("the generative error codes have messages", () => {
  for (const c of ["noStyleRef", "styleRef", "notApproved"]) assert.ok(DEPTH_CODES.includes(c), c);
});


// ------------------------------------------------------------------ depth through the Batch API (default)

test("batch settings: a model without the Batch API (2.6, OpenRouter) is swapped for 2.5 Sunburst, a batch model is kept", () => {
  const env = { webgpu: true };
  const base = normalizeDepth(genExprDepthSettings(normalizeDepth({}, env), "s_depth.webp"), env);
  assert.equal(batchDepthSettings(base, supportsBatchFor), base, "default 2.5 Sunburst: unchanged");
  const s26 = normalizeDepth(genExprDepthSettings(normalizeDepth({ gen: { model: "gpt-image-2.6-sunburst", quality: "medium" } }, env), "s_depth.webp"), env);
  const b = batchDepthSettings(s26, supportsBatchFor);
  assert.deepEqual([b.gen.provider, b.gen.model, b.gen.quality, b.gen.styleRef], ["openai", BATCH_DEPTH_MODEL.model, "medium", "s_depth.webp"]);
  assert.equal(s26.gen.model, "gpt-image-2.6-sunburst", "the input is not mutated");
  const or = batchDepthSettings({ gen: { provider: "openrouter", model: "openai/gpt-image-2.5-sunburst" } }, supportsBatchFor);
  assert.deepEqual([or.gen.provider, or.gen.model], ["openai", "gpt-image-2.5-sunburst"]);
  const flare = { gen: { provider: "openai", model: "gpt-image-2.5-flare" } };
  assert.equal(batchDepthSettings(flare, supportsBatchFor), flare, "a chosen batch model is the GM's choice");
  assert.equal(batchDepthSettings(flare, null).gen.model, "gpt-image-2.5-sunburst", "no capability check -> the safe batch model");
});

test("the batch line ai-gen sends for an expression: Rudy 941×1672 -> 720×1280, 2.5 Sunburst low, style prefix, png", () => {
  const env = { webgpu: true };
  const d = batchDepthSettings(normalizeDepth(genExprDepthSettings(normalizeDepth({}, env), ""), env), supportsBatchFor);
  const { cfg, line } = genBatchLine(d, { width: 941, height: 1672 }, {
    id: "dpt-sad-ab12cd", style: true, apply: "moinens-talking-heads.expr", typeKey: "moinens-talking-heads.expression",
    saveTo: genDepthRawName("moinens-talking-heads/sets/rudyf25a/sad.imp001_key.png", "q1w2e3"),
    payload: { kind: "depth", key: "sad", keyed: "moinens-talking-heads/sets/rudyf25a/sad.imp001_key.png" }
  });
  assert.deepEqual([cfg.provider, cfg.model, cfg.quality, line.width, line.height], ["openai", "gpt-image-2.5-sunburst", "low", 720, 1280]);
  assert.ok(line.prompt.startsWith(GEN_STYLE_PREFIX) && line.prompt.endsWith(GEN_PROMPT_DEFAULT));
  assert.deepEqual(line.meta.saveTo, { dir: "moinens-talking-heads/sets/rudyf25a", name: "sad.imp001_key.q1w2e3_gendepth" });
  assert.equal(line.meta.payload.kind, "depth");
});

test("raw picture of a batch map: next to the keyed picture, a fresh name", () => {
  assert.deepEqual(genDepthRawName("m/sets/x/anchor.ab12_key.png", "r9"), { dir: "m/sets/x", name: "anchor.ab12_key.r9_gendepth" });
  assert.deepEqual(genDepthRawName("m/sets/x/a.png?v=2", "z"), { dir: "m/sets/x", name: "a.z_gendepth" });
  assert.deepEqual(genDepthRawName("", "z"), { dir: "", name: "depth.z_gendepth" });
});

test("failed depth maps of a finished batch are reported (provider error, save failure, batch error), others are not", () => {
  const A = "moinens-talking-heads.expr";
  const item = (id, kind, key, apply = A) => ({ id, meta: { apply, payload: { kind, key, actorUuid: "Actor.r" } } });
  const rec = {
    id: "b1", status: "done", items: [item("d1", "depth", "sad"), item("d2", "depth", "laugh"), item("e1", "expr", "smile"), item("x", "depth", "o", "other.mod")],
    failed: [{ id: "d2", error: "content_policy" }, { id: "e1", error: "boom" }, { id: "x", error: "no" }]
  };
  assert.deepEqual(depthBatchFailures(rec, A), [{ key: "laugh", actorUuid: "Actor.r", error: "content_policy", retry: false }]);
  assert.deepEqual(depthBatchFailures({ ...rec, status: "pending" }, A), [], "only finished batches");
  assert.deepEqual(depthBatchFailures({ ...rec, failed: [{ id: "d1", error: "Upload refused (retry available)", stage: "save", retry: true }] }, A),
    [{ key: "sad", actorUuid: "Actor.r", error: "Upload refused (retry available)", retry: true }]);
  // a batch that ended in error (expired / not found / abandoned) before any item settled: every map of ours is reported
  const err = depthBatchFailures({ ...rec, status: "error", error: "No result after 26 h; abandoned locally.", failed: [], applied: 0 }, A);
  assert.deepEqual(err.map((f) => f.key), ["sad", "laugh"]);
  assert.ok(err.every((f) => /abandoned/.test(f.error)));
  assert.deepEqual(depthBatchFailures(null, A), []);
  assert.deepEqual(depthBatchFailures({ status: "done", items: [item("e1", "expr", "smile")], failed: [{ id: "e1", error: "x" }] }, A), []);
});

await Promise.all(pending);
console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
