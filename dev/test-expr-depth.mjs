// Expressions: depth maps of generated pictures, the pure parts (settings, readiness, error codes, serial queue, once).
// Uses ai-gen's own pure settings and planner, so a change there that would make an automatic run download something
// else (fallback, mask) fails here. Run from the module folder: node dev/test-expr-depth.mjs
import assert from "node:assert/strict";
import {
  exprDepthSettings, depthReadiness, depthErrorCode, makeSerial, makeOnce, DEPTH_CODES, DEPTH_ENGINES, cleanDepthEngine, STYLE_DEFAULT, GEN_POST,
  portraitDepthCandidates, pickStyleRef, genExprDepthSettings, depthKeys, genDepthCost, withinApproved, APPROVE_SLACK
} from "../scripts/expr/depth-plan.mjs";
import { normalizeDepth, depthDefaults, GEN_STYLE_PREFIX, GEN_PROMPT_DEFAULT } from "../../moinens-ai-gen/scripts/depth-settings.mjs";
import { planBrowserRun } from "../../moinens-ai-gen/scripts/depth/plan.mjs";
import { genDepthConfig, genPrompt, genEstimate } from "../../moinens-ai-gen/scripts/depth/generative.mjs";
import { estimateSyncCost } from "../../moinens-ai-gen/scripts/batch/cost.mjs";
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

test("engines: local stays the default, only the two known engines", () => {
  assert.deepEqual([...DEPTH_ENGINES], ["browser", "generative"]);
  assert.equal(cleanDepthEngine("generative"), "generative");
  for (const v of [undefined, null, "", "comfyui", "GENERATIVE", 1]) assert.equal(cleanDepthEngine(v), "browser");
});

test("style example: portrait map first, anchor map for expressions only, else the default (Szara)", () => {
  const P = "worlds/invincible/portraits/rudy-z-mackami_depth.webp", A = "moinens-talking-heads/sets/x/anchor.ab_key.browser-1_depth.png";
  assert.deepEqual(pickStyleRef({ key: "sad", portraitDepth: P, anchorDepth: A }), { path: P, source: "portrait" });
  assert.deepEqual(pickStyleRef({ key: "neutral", portraitDepth: P, anchorDepth: A }), { path: P, source: "portrait" });
  assert.deepEqual(pickStyleRef({ key: "sad", anchorDepth: A }), { path: A, source: "anchor" }, "an expression of a set keeps the anchor's look");
  assert.deepEqual(pickStyleRef({ key: "neutral", anchorDepth: A }), { path: STYLE_DEFAULT, source: "default" }, "the anchor never copies its own old map");
  assert.deepEqual(pickStyleRef({ key: "laugh" }), { path: STYLE_DEFAULT, source: "default" }, "a new character: Szara's map");
  assert.equal(STYLE_DEFAULT, "worlds/invincible/portraits/szara-wampirzyca_depth.webp");
  assert.deepEqual(pickStyleRef({ key: "laugh", fallback: "a/b_depth.png" }), { path: "a/b_depth.png", source: "default" });
  assert.equal(pickStyleRef({ key: "laugh", fallback: "" }), null);
  assert.deepEqual(pickStyleRef({ key: "sad", portraitDepth: "  ", anchorDepth: ` ${A} ` }), { path: A, source: "anchor" });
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
  assert.equal(d.gen.model, "gpt-image-2.6-sunburst"); assert.equal(d.gen.quality, "low"); assert.equal(d.gen.maxLong, 1280);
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
  assert.deepEqual([cfg.provider, cfg.model, cfg.quality, cfg.width, cfg.height], ["openai", "gpt-image-2.6-sunburst", "low", 720, 1280]);
  const prompt = genPrompt(d, { style: true });
  assert.ok(prompt.startsWith(GEN_STYLE_PREFIX)); assert.ok(prompt.endsWith(GEN_PROMPT_DEFAULT));
  const est = genEstimate(cfg, { width: 941, height: 1672 }, NaN, {}, { width: 941, height: 1672 });
  assert.deepEqual(est.ref, { width: 288, height: 512 }); assert.deepEqual(est.styleRef, { width: 288, height: 512 });
  // measured 2026-11-24: 1152 image tokens in (2 refs) and 446 out = $0.0236 a map; the table (what the GM sees until
  // ai-gen has learned 3 real costs) stays above it
  assert.equal(est.refTokens, 1152);
  const table = estimateSyncCost("openai", cfg.model, [{ quality: cfg.quality, width: cfg.width, height: cfg.height, refs: [1, 1] }]);
  assert.ok(table >= 0.0236, `table ${table}`);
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

await Promise.all(pending);
console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
