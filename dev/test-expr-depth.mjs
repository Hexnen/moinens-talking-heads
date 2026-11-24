// Expressions: depth maps of generated pictures, the pure parts (settings, readiness, error codes, serial queue, once).
// Uses ai-gen's own pure settings and planner, so a change there that would make an automatic run download something
// else (fallback, mask) fails here. Run from the module folder: node dev/test-expr-depth.mjs
import assert from "node:assert/strict";
import { exprDepthSettings, depthReadiness, depthErrorCode, makeSerial, makeOnce, DEPTH_CODES } from "../scripts/expr/depth-plan.mjs";
import { normalizeDepth, depthDefaults } from "../../moinens-ai-gen/scripts/depth-settings.mjs";
import { planBrowserRun } from "../../moinens-ai-gen/scripts/depth/plan.mjs";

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

await Promise.all(pending);
console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
