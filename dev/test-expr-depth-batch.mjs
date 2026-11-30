// Expressions: depth maps through the Batch API, the Foundry glue in scripts/expr/generate.mjs (submitDepthBatch and
// the batch handler for "depth" results) run in Node with Foundry stubbed. ai-gen's gen-batch.mjs (the submit) and
// run.mjs (runDepth) are replaced by recorders; their own logic is tested in ai-gen (dev/test-depth-gen-batch.mjs,
// dev/test-depth-store.mjs). NO network, NO key. Run from the module folder: node dev/test-expr-depth-batch.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";
import { applyUpdate, ForcedDeletion, ForcedReplacement } from "./flag-merge.mjs";
import { register } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const MODULES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
// "/modules/<id>/..." (Foundry's absolute module URLs) -> the files in Data/modules; two ai-gen files -> recorders
const STUBS = {
  "/modules/moinens-ai-gen/scripts/depth/gen-batch.mjs": "export const submitGenerativeDepthBatch = (...a) => globalThis.__stub.submit(...a);",
  "/modules/moinens-ai-gen/scripts/depth/run.mjs": "export const runDepth = (...a) => globalThis.__stub.runDepth(...a);",
  "/modules/moinens-ai-gen/scripts/config-store.mjs": "export const getConfig = () => globalThis.__stub.typeConfig ?? {};",
  "/modules/moinens-ai-gen/scripts/generate-flow.mjs": "export const estimateInfo = (...a) => globalThis.__stub.estimateInfo(...a);"
};
const hook = `
const STUBS = ${JSON.stringify(STUBS)};
const BASE = ${JSON.stringify(pathToFileURL(MODULES + path.sep).href)};
export async function resolve(spec, ctx, next) {
  if (STUBS[spec]) return { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true };
  if (spec.startsWith("/modules/")) return { url: new URL(spec.slice("/modules/".length), BASE).href, shortCircuit: true };
  return next(spec, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`, import.meta.url);

// ---------------------------------------------------------------- Foundry stubs
const MODULE_ID = "moinens-talking-heads";
const notes = [];
const hooks = new Map();
const settings = new Map([[`${MODULE_ID}.exprDepthStyle`, "worlds/invincible/portraits/szara-wampirzyca_depth.webp"]]);
const files = new Set(["worlds/invincible/portraits/rudy_depth.webp"]);
class F { constructor(o) { this.o = o; } }
globalThis.Hooks = {
  on: (n, fn) => { if (!hooks.has(n)) hooks.set(n, []); hooks.get(n).push(fn); return hooks.get(n).length; },
  once: (n, fn) => globalThis.Hooks.on(n, fn), off() {},
  callAll: (n, ...a) => { for (const fn of hooks.get(n) ?? []) fn(...a); }
};
globalThis.ui = { notifications: { info: (m) => notes.push(["info", m]), warn: (m) => notes.push(["warn", m]), error: (m) => notes.push(["error", m]) } };
globalThis.foundry = {
  data: { fields: { NumberField: F, StringField: F, ObjectField: F, BooleanField: F, DataField: F, ArrayField: F, SchemaField: F }, operators: { ForcedReplacement, ForcedDeletion } },
  utils: { escapeHTML: (s) => String(s), getRoute: (p) => `/${p}`, debounce: (fn) => fn },
  applications: { apps: { FilePicker: { implementation: { browse: async (_s, dir) => ({ files: [...files].filter((f) => f.startsWith(`${dir}/`)) }) } } } }
};
const batchHandlers = new Map();
const aigenApi = {
  providers: await import("../../moinens-ai-gen/scripts/providers/index.mjs").catch(() => null),
  registerImageType() {}, registerBatchApply: (id, fn) => batchHandlers.set(id, fn), generateImage() {}, submitImageBatch() {},
  batch: { listBatches: () => [], checkBatches() {} }
};
const actors = new Map();
globalThis.game = {
  user: { isGM: true, id: "gm" },
  settings: { get: (m, k) => { const v = settings.get(`${m}.${k}`); if (v === undefined) throw new Error("not registered"); return v; }, set: async (m, k, v) => settings.set(`${m}.${k}`, v) },
  i18n: { format: (k, d) => `${k} ${JSON.stringify(d ?? {})}`, localize: (k) => k, has: () => false },
  modules: new Map([["moinens-ai-gen", { active: true, api: aigenApi }]]),
  actors: { get: (id) => actors.get(id), find: (fn) => [...actors.values()].find(fn) }
};
globalThis.fromUuid = async (u) => [...actors.values()].find((a) => a.uuid === u) ?? null;

const { normalizeArt, putAnchor, putExpression, SET } = await import("../scripts/expr/art.mjs");
const G = await import("../scripts/expr/generate.mjs");
assert.ok(aigenApi.providers?.supportsBatchFor, "ai-gen providers load with the stubs");

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

// ---------------------------------------------------------------- fixture actor with a set
const SETDIR = `${MODULE_ID}/sets/rudyf25a`;
function makeActor({ portrait = "worlds/invincible/portraits/rudy.webp" } = {}) {
  let art = putAnchor(normalizeArt(null), { setId: "rudyf25a", canvas: { w: 941, h: 1672 }, anchor: { img: `${SETDIR}/anchor.a1.png`, keyed: `${SETDIR}/anchor.a1_key.png`, depth: "", keyColor: "green", at: 1000 } });
  art = putExpression(art, "sad", { img: `${SETDIR}/sad.s1.png`, keyed: `${SETDIR}/sad.s1_key.png`, depth: "", level: 2, at: 2000, anchorAt: 1000 });
  art = putExpression(art, "laugh", { img: `${SETDIR}/laugh.l1.png`, keyed: `${SETDIR}/laugh.l1_key.png`, depth: "", level: 2, at: 2000, anchorAt: 1000 });
  const a = {
    id: "rudy", uuid: "Actor.rudy", name: "Rudy", img: portrait, flags: { [MODULE_ID]: { art } },
    getFlag: (m, k) => a.flags[m]?.[k],
    update: async (ch) => { applyUpdate(a, ch); }   // Foundry merge: writeArt writes changed paths only (TH-6)
  };
  actors.set(a.id, a);
  return a;
}
const items = (a) => normalizeArt(a.getFlag(MODULE_ID, "art")).sets[SET].items;

function stub({ per = 0.0156, source = "table", submitError = null, runDepth = null } = {}) {
  const seen = { submits: [], runs: [], estimates: [] };
  globalThis.__stub = {
    typeConfig: {},
    estimateInfo: (cfg, refs, mode) => { seen.estimates.push({ model: cfg.model, quality: cfg.quality, refs, mode, w: cfg.width, h: cfg.height }); return { display: per, source, n: 0 }; },
    submit: async (o) => { seen.submits.push(o); if (submitError) throw submitError; return { id: `rec${seen.submits.length}`, status: "pending" }; },
    runDepth: async (o) => { seen.runs.push(o); if (runDepth) return runDepth(o); return { depthPath: `${SETDIR}/x.generative-r1_depth.png`, cost: 0 }; }
  };
  return seen;
}

// the GM's start: ai-gen ready -> our batch handler is registered (also after every reload)
G.registerGeneration();
Hooks.callAll("aiImageGen.ready", aigenApi);
const handler = batchHandlers.get(`${MODULE_ID}.expr`);
assert.equal(typeof handler, "function");

await test("submit: one batch for the chosen keys, own style example per key, raw picture next to the keyed one, batch estimate", async () => {
  const a = makeActor();
  files.add("worlds/invincible/portraits/rudy_depth.webp");
  const seen = stub();
  const r = await G.submitDepthBatch(a, ["neutral", "sad", "laugh"], { approved: 0.0156 });
  assert.deepEqual(r.keys, ["neutral", "sad", "laugh"]);
  assert.equal(seen.submits.length, 1, "one batch");
  const o = seen.submits[0];
  assert.equal(o.apply, `${MODULE_ID}.expr`);
  assert.equal(o.typeKey, `${MODULE_ID}.expression`);
  assert.deepEqual([o.depth.engine, o.depth.gen.model, o.depth.gen.quality, o.depth.mask.enabled, o.depth.post.guided], ["generative", "gpt-image-2.5-sunburst", "low", false, false]);
  assert.equal(o.items.length, 3);
  for (const it of o.items) {
    assert.match(it.id, /^dpt-[a-z]+-[a-z0-9]{6}$/);
    assert.equal(it.style, "worlds/invincible/portraits/rudy_depth.webp", "the character's own portrait map");
    assert.equal(it.saveTo.dir, SETDIR);
    assert.match(it.saveTo.name, /_key\.[a-z0-9]{6}_gendepth$/);
    assert.equal(it.payload.kind, "depth"); assert.equal(it.payload.keyed, it.path); assert.equal(it.payload.model, "gpt-image-2.5-sunburst");
  }
  assert.deepEqual(seen.estimates.at(-1), { model: "gpt-image-2.5-sunburst", quality: "low", refs: 2, mode: "batch", w: 720, h: 1280 });
});

await test("style example: no portrait map -> the anchor's map for expressions, Szara's default for the anchor", async () => {
  files.clear();
  const a = makeActor();
  a.flags[MODULE_ID].art.sets[SET].anchor.depth = `${SETDIR}/anchor_depth.png`;
  const seen = stub();
  await G.submitDepthBatch(a, ["neutral", "sad"], { approved: 0.02 });
  const [n, s] = seen.submits[0].items;
  assert.equal(n.style, "worlds/invincible/portraits/szara-wampirzyca_depth.webp");
  assert.equal(s.style, `${SETDIR}/anchor_depth.png`);
});

await test("not sent: per-map estimate above the approved one, no keyed picture; a 2.6 type model goes out as 2.5 Sunburst", async () => {
  const a = makeActor();
  // a learned figure above the approval (a table guess is replaced by the measured usage, see the wave-1 test)
  let seen = stub({ per: 0.05, source: "learned" });
  let r = await G.submitDepthBatch(a, ["sad"], { approved: 0.0156 });
  assert.equal(seen.submits.length, 0); assert.deepEqual(r.skipped.map((s) => s.error), ["notApproved"]);
  assert.ok(notes.some(([lvl, m]) => lvl === "error" && m.includes("DepthProblem.notApproved")));
  seen = stub();
  r = await G.submitDepthBatch(a, ["nope", "sad"], { approved: 0.0156 });
  assert.deepEqual(r.skipped, [{ key: "nope", error: "noKeyed" }]); assert.deepEqual(r.keys, ["sad"]);
  seen = stub();
  globalThis.__stub.typeConfig = { depth: { v: 4, gen: { provider: "openai", model: "gpt-image-2.6-sunburst", quality: "low" } } };
  await G.submitDepthBatch(a, ["sad"], { approved: 0.0156 });
  assert.equal(seen.submits[0].depth.gen.model, "gpt-image-2.5-sunburst");
  assert.equal((await G.estimateGenDepth({ w: 941, h: 1672 }, "now")).model, "gpt-image-2.6-sunburst", "the sync choice keeps the type's model");
  globalThis.__stub.typeConfig = {};
});

await test("p4fix2 R-18: a dearer map (past 2%) is asked with both prices; yes sends, no refuses; within 2% nobody is asked", async () => {
  const a = makeActor();
  const asked = [];
  let answer = true;
  globalThis.foundry.applications.api = { DialogV2: { confirm: async (o) => { asked.push(o); return answer; } } };
  try {
    // 1.5x the approval: the old slack let this through silently
    let seen = stub({ per: 0.0234, source: "learned" });
    let r = await G.submitDepthBatch(a, ["sad"], { approved: 0.0156 });
    assert.equal(asked.length, 1, "asked once");
    assert.match(asked[0].content, /0\.023/); assert.match(asked[0].content, /0\.016/);
    assert.equal(seen.submits.length, 1); assert.deepEqual(r.keys, ["sad"]);
    answer = false;
    seen = stub({ per: 0.0234, source: "learned" });
    r = await G.submitDepthBatch(a, ["sad"], { approved: 0.0156 });
    assert.equal(asked.length, 2); assert.equal(seen.submits.length, 0); assert.deepEqual(r.skipped.map((s) => s.error), ["notApproved"]);
    // rounding only: no question
    seen = stub({ per: 0.0159, source: "learned" });
    r = await G.submitDepthBatch(a, ["sad"], { approved: 0.0156 });
    assert.equal(asked.length, 2, "not asked within 2%"); assert.equal(seen.submits.length, 1);
    // the direct helper
    assert.equal(await G.approveDepthPrice(0.05, 0.051), true);
    answer = false; assert.equal(await G.approveDepthPrice(0.05, 0.06), false);
    answer = true; assert.equal(await G.approveDepthPrice(0.05, 0.06), true);
  } finally { delete globalThis.foundry.applications.api; }
});

const payloadOf = (a, key, extra = {}) => {
  const it = items(a)[key];
  return { kind: "depth", actorUuid: a.uuid, key, keyed: it.keyed, style: "worlds/invincible/portraits/rudy_depth.webp", styleSource: "portrait", model: "gpt-image-2.5-sunburst", quality: "low", ...extra };
};

await test("result (also after a reload: the handler is registered at start): map from the saved picture, item marked ready", async () => {
  const a = makeActor();
  const seen = stub();
  const raw = `${SETDIR}/sad.s1_key.q1w2e3_gendepth.png`;
  await handler({ path: raw, payload: payloadOf(a, "sad"), cost: 0.0067, item: { id: "dpt-sad-q1w2e3" }, batch: { id: "rec1" } });
  assert.equal(seen.runs.length, 1);
  const run = seen.runs[0];
  assert.equal(run.path, `${SETDIR}/sad.s1_key.png`, "the map is made for (and next to) the keyed picture");
  assert.equal(run.recover.candidatePath, raw, "from the saved batch picture: no new call");
  assert.equal(run.recover.cost, 0, "the batch cost is booked by ai-gen's ingest, not again here");
  assert.deepEqual([run.depth.engine, run.depth.gen.styleRef, run.depth.post.flyingPixels, run.depth.post.smoothPx], ["generative", "worlds/invincible/portraits/rudy_depth.webp", false, 0]);
  assert.equal(await run.ui.confirmPaid({ usd: 1 }), false, "never a paid call from the handler");
  assert.equal(items(a).sad.depth, `${SETDIR}/x.generative-r1_depth.png`);
  assert.equal(items(a).laugh.depth, "", "other items untouched");
  // the anchor's map also lands on the set anchor
  await handler({ path: `${SETDIR}/anchor.a1_key.zz_gendepth.png`, payload: payloadOf(a, "neutral"), cost: 0 });
  const set = normalizeArt(a.getFlag(MODULE_ID, "art")).sets[SET];
  assert.equal(set.items.neutral.depth, `${SETDIR}/x.generative-r1_depth.png`);
  assert.equal(set.anchor.depth, `${SETDIR}/x.generative-r1_depth.png`);
});

await test("result for a picture that changed since the order: not applied, permanent error that names the kept file", async () => {
  const a = makeActor();
  const seen = stub();
  const p = payloadOf(a, "sad", { keyed: `${SETDIR}/sad.OLD_key.png` });
  await assert.rejects(handler({ path: `${SETDIR}/sad.OLD_key.k_gendepth.png`, payload: p, cost: 0 }), (e) => e.permanent === true && e.message.includes("sad.OLD_key.k_gendepth.png"));
  assert.equal(seen.runs.length, 0); assert.equal(items(a).sad.depth, "");
  // actor deleted: permanent too
  await assert.rejects(handler({ path: "x.png", payload: { ...payloadOf(a, "sad"), actorUuid: "Actor.gone" }, cost: 0 }), (e) => e.permanent === true);
});

await test("result failures: a flat map is permanent (reported once), an upload error is retried by ai-gen (not permanent)", async () => {
  const a = makeActor();
  notes.length = 0;
  stub({ runDepth: () => { throw Object.assign(new Error("The depth map is flat"), { code: "flat" }); } });
  await assert.rejects(handler({ path: `${SETDIR}/sad.s1_key.f_gendepth.png`, payload: payloadOf(a, "sad"), cost: 0 }), (e) => e.permanent === true);
  assert.ok(notes.some(([, m]) => m.includes("DepthProblem.flat")));
  stub({ runDepth: () => { throw Object.assign(new Error("Upload failed"), { code: "upload" }); } });
  await assert.rejects(handler({ path: `${SETDIR}/laugh.l1_key.u_gendepth.png`, payload: payloadOf(a, "laugh"), cost: 0 }), (e) => !e.permanent);
  assert.equal(items(a).sad.depth, ""); assert.equal(items(a).laugh.depth, "");
});

await test("a finished batch with failed depth maps gives one warning (and only once)", async () => {
  notes.length = 0;
  const rec = { id: "recF", status: "done", completedAt: Date.now(), items: [{ id: "d1", meta: { apply: `${MODULE_ID}.expr`, payload: { kind: "depth", key: "sad", actorUuid: "Actor.rudy" } } }], failed: [{ id: "d1", error: "content_policy" }] };
  Hooks.callAll("aiImageGen.batchUpdate", rec);
  Hooks.callAll("aiImageGen.batchUpdate", rec);
  const w = notes.filter(([lvl, m]) => lvl === "warn" && m.includes("BatchFailedActor"));
  assert.equal(w.length, 1);
  assert.ok(w[0][1].includes('\\"name\\":\\"Rudy\\"') || w[0][1].includes('"name":"Rudy"'), "names the character");
  assert.ok(w[0][1].includes("BatchKind.depth: sad") && w[0][1].includes("content_policy"), "says which map and why");
  assert.ok(w[0][1].includes("OpenWorkshop"), "offers the workshop");
  Hooks.callAll("aiImageGen.batchUpdate", { ...rec, id: "recOld", completedAt: Date.now() - 3_600_000 });
  assert.equal(notes.filter(([lvl]) => lvl === "warn").length, 1, "old records seen at start-up are not re-announced");
});

console.log(`${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
process.exit();   // startPolling's 30 s timer
