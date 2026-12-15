// Wave-2 review fixes (dev/reviews/wave2-expressions.md, "Fixes"): one regression test per finding (W2-M1, W2-L1..L6)
// plus native alpha (OpenAI edits with two references come back already transparent). Same stub harness as
// dev/test-expr-wave1.mjs: Foundry, the canvas and ai-gen's save / batch / depth-run parts are stubbed, the real
// chroma / alpha cutout runs on synthetic pictures. NO network, NO key. Run from the module folder: node dev/test-expr-wave2.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";
import { applyUpdate, ForcedDeletion, ForcedReplacement } from "./flag-merge.mjs";
import { register } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import path from "node:path";

const MODULES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const STUBS = {
  "/modules/moinens-ai-gen/scripts/depth/gen-batch.mjs": "export const submitGenerativeDepthBatch = (...a) => globalThis.__stub.submit(...a);",
  "/modules/moinens-ai-gen/scripts/depth/run.mjs": "export const runDepth = (...a) => globalThis.__stub.runDepth(...a);",
  "/modules/moinens-ai-gen/scripts/config-store.mjs": "export const getConfig = () => globalThis.__stub.typeConfig ?? {};",
  "/modules/moinens-ai-gen/scripts/generate-flow.mjs": "export const estimateInfo = (...a) => globalThis.__stub.estimateInfo(...a);",
  "/modules/moinens-ai-gen/scripts/save-image.mjs": [
    "export const ensureDir = async () => {};",
    "export const uploadOrThrow = (...a) => globalThis.__stub.upload(...a);",
    "export const saveImageBlobEx = (...a) => globalThis.__stub.saveBlob(...a);"
  ].join("\n")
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

// ---------------------------------------------------------------- synthetic pictures + canvas stubs
/** A figure with a soft edge, an enclosed key hole and noise on a flat key colour (deterministic). */
function synth(w, h, key = [0, 255, 255], seed = 7) {
  let s = seed; const rnd = () => ((s = (s * 1103515245 + 12345) >>> 0) / 4294967296);
  const px = new Uint8ClampedArray(w * h * 4);
  const cx = w / 2, cy = h * 0.55, rx = w * 0.3, ry = h * 0.4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const d = Math.hypot((x - cx) / rx, (y - cy) / ry);
    const hole = Math.hypot((x - cx) / (rx * 0.15), (y - cy) / (ry * 0.1)) < 1;
    const holeDark = Math.hypot((x - cx - rx * 0.5) / (rx * 0.1), (y - cy) / (ry * 0.08)) < 1;
    let a = Math.min(1, Math.max(0, (1.05 - d) * 12));
    if (hole) a = 0;
    const fig = holeDark ? [20, 15, 10] : [200 + 30 * Math.sin(x / 9), 140 + 40 * Math.cos(y / 13), 90 + 20 * Math.sin((x + y) / 17)];
    for (let c = 0; c < 3; c++) px[i + c] = Math.round(fig[c] * a + key[c] * (1 - a) + (rnd() - 0.5) * 6);
    px[i + 3] = 255;
  }
  return px;
}
/** The same figure on TRANSPARENCY (RGB 0 outside): what an OpenAI edit with two references returns instead of the key colour. */
function synthAlpha(w, h) {
  const px = synth(w, h, [0, 255, 255]);
  const cx = w / 2, cy = h * 0.55, rx = w * 0.3, ry = h * 0.4;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    const a = Math.min(1, Math.max(0, (1.05 - Math.hypot((x - cx) / rx, (y - cy) / ry)) * 12));
    px[i] = Math.round(200 * a); px[i + 1] = Math.round(140 * a); px[i + 2] = Math.round(90 * a); px[i + 3] = Math.round(a * 255);
    if (a > 0) { px[i] = 200; px[i + 1] = 140; px[i + 2] = 90; }
  }
  return px;
}
const KEYS = { cyan: [0, 255, 255], magenta: [255, 0, 255], green: [0, 255, 0] };
const images = new Map();   // Data path -> {w, h, key}
globalThis.fetch = async (url) => {
  const p = String(url).replace(/^\//, "");
  return images.has(p) ? new Response(p) : new Response("", { status: 404 });
};
globalThis.createImageBitmap = async (blob) => { const p = await blob.text(); const im = images.get(p); return { width: im.w, height: im.h, key: im.key, close() {} }; };
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.w = w; this.h = h; this.bmp = null; }
  getContext() {
    const c = this;
    return { drawImage(bmp) { c.bmp = bmp; }, getImageData: (_x, _y, w, h) => ({ data: c.bmp?.key === "alpha" ? synthAlpha(w, h) : synth(w, h, KEYS[c.bmp?.key] ?? KEYS.cyan) }), fillRect() {}, set fillStyle(_v) {} };
  }
  async convertToBlob() { return new Blob(["png"]); }
};

// ---------------------------------------------------------------- Foundry stubs
const MODULE_ID = "moinens-talking-heads";
const notes = [];
const hooks = new Map();
const settings = new Map([[`${MODULE_ID}.exprDepthStyle`, "worlds/invincible/portraits/szara-wampirzyca_depth.webp"]]);
const files = new Set();
class F { constructor(o) { this.o = o; } }
globalThis.Hooks = {
  on: (n, fn) => { if (!hooks.has(n)) hooks.set(n, []); hooks.get(n).push(fn); return hooks.get(n).length; },
  once: (n, fn) => globalThis.Hooks.on(n, fn), off() {},
  callAll: (n, ...a) => { for (const fn of hooks.get(n) ?? []) fn(...a); }
};
globalThis.ui = { notifications: { info: (m, o) => notes.push(["info", m, o]), warn: (m, o) => notes.push(["warn", m, o]), error: (m, o) => notes.push(["error", m, o]) } };
const confirms = [];
let confirmAnswer = false;
class AppV2 { constructor(o) { this.options = o; this.rendered = false; } render() { return this; } }
globalThis.foundry = {
  data: { fields: { NumberField: F, StringField: F, ObjectField: F, BooleanField: F, DataField: F, ArrayField: F, SchemaField: F }, operators: { ForcedReplacement, ForcedDeletion } },
  utils: { escapeHTML: (s) => String(s), getRoute: (p) => `/${p}`, debounce: (fn) => fn },
  applications: {
    api: { ApplicationV2: AppV2, DialogV2: { confirm: (o) => { confirms.push(o); return new Promise((r) => setTimeout(() => r(confirmAnswer), 30)); } } },
    apps: { FilePicker: { implementation: { browse: async (_s, dir) => ({ files: [...files].filter((f) => f.startsWith(`${dir}/`)) }) } } }
  }
};
const batchHandlers = new Map();
const batchList = [];   // ai-gen's tracked batch records (listBatches)
const imageBatches = [];
const genCalls = [];
let generateImpl = null;
const aigenApi = {
  providers: await import("../../moinens-ai-gen/scripts/providers/index.mjs"),
  registerImageType() {}, registerBatchApply: (id, fn) => batchHandlers.set(id, fn),
  generateImage: async (o) => { genCalls.push(o); if (generateImpl) return generateImpl(o); throw new Error("no generate"); },
  submitImageBatch: async (o) => { imageBatches.push(o); return { id: `img${imageBatches.length}`, status: "pending" }; },
  estimateGeneration: (o) => globalThis.__stub.estimateGeneration(o),
  batch: { listBatches: () => batchList, checkBatches() {} }
};
const actors = new Map();
globalThis.game = {
  user: { isGM: true, id: "gm" },
  settings: { get: (m, k) => { const v = settings.get(`${m}.${k}`); if (v === undefined) throw new Error("not registered"); return v; }, set: async (m, k, v) => settings.set(`${m}.${k}`, v) },
  i18n: { format: (k, d) => `${k} ${JSON.stringify(d ?? {})}`, localize: (k) => k, has: () => false },
  modules: new Map([["moinens-ai-gen", { active: true, api: aigenApi }]]),
  actors: { get: (id) => actors.get(id), find: (fn) => [...actors.values()].find(fn), get contents() { return [...actors.values()]; } }
};
globalThis.fromUuid = async (u) => [...actors.values()].find((a) => a.uuid === u) ?? null;

const { normalizeArt, putAnchor, putExpression, markAnchorThen, SET } = await import("../scripts/expr/art.mjs");
const GP = await import("../scripts/expr/gen-plan.mjs");
const { measuredDepthCost } = await import("../scripts/expr/depth-plan.mjs");
const { pose26Cost, poseCost, POSE_MEASURED_26 } = await import("../scripts/expr/pose.mjs");
const { chromaCutout, alphaCutout, hasNativeAlpha, NATIVE_ALPHA } = await import("../scripts/expr/chroma.mjs");
const G = await import("../scripts/expr/generate.mjs");
const { ExpressionWorkshop } = await import("../scripts/expr/workshop.mjs");
const { openaiOutputTokens } = await import("../../moinens-ai-gen/scripts/providers/models.mjs");
const { estimateBatchCost } = await import("../../moinens-ai-gen/scripts/batch/cost.mjs");

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (!fn() && Date.now() - t < ms) await tick(10); };

// ---------------------------------------------------------------- fixture actor + stubs
const SETDIR = `${MODULE_ID}/sets/wave1set`;   // the fixture set of the wave-1 harness
const CANVAS = { w: 72, h: 108 };
let actorN = 0;
function makeActor({ key = "cyan", exprs = ["sad", "laugh"] } = {}) {
  const id = `a${++actorN}`;
  let art = putAnchor(normalizeArt(null), { setId: "wave1set", canvas: CANVAS, anchor: { img: `${SETDIR}/anchor.a1.png`, keyed: `${SETDIR}/anchor.a1_key.png`, raw: `${SETDIR}/anchor.a1_raw.png`, depth: "", keyColor: key, at: 1000 } });
  for (const k of exprs) art = putExpression(art, k, { img: `${SETDIR}/${k}.s1.png`, keyed: `${SETDIR}/${k}.s1_key.png`, raw: `${SETDIR}/${k}.s1_raw.png`, depth: "", level: 2, at: 2000, anchorAt: 1000 });
  const a = {
    id, uuid: `Actor.${id}`, name: `Hero${actorN}`, img: "worlds/w/portraits/hero.webp", flags: { [MODULE_ID]: { art } }, failUpdate: 0,
    getFlag: (m, k) => a.flags[m]?.[k],
    update: async (ch) => {
      if (a.failUpdate > 0) { a.failUpdate--; throw new Error("update refused"); }
      applyUpdate(a, ch);   // Foundry merge: writeArt writes changed paths only (TH-6)
    }
  };
  actors.set(a.id, a);
  return a;
}
const setOf = (a) => normalizeArt(a.getFlag(MODULE_ID, "art")).sets[SET];
function stub({ per = 0.0156, source = "table", runDepth = null, saveBlob = null } = {}) {
  const seen = { submits: [], runs: [], uploads: [], estimates: [] };
  globalThis.__stub = {
    typeConfig: {},
    estimateInfo: (cfg, refs, mode) => { seen.estimates.push({ model: cfg.model, quality: cfg.quality, refs, mode, w: cfg.width, h: cfg.height }); return { display: per, source, n: 0 }; },
    estimateGeneration: (o) => ({ perImage: o.model === "gpt-image-2.6-sunburst" ? 0.038 : 0.02, cost: 0.02, source: "table", model: o.model, quality: o.quality, mode: o.mode, width: o.width, height: o.height, hasKey: true, canBatch: true, modelLabel: o.model }),
    submit: async (o) => { seen.submits.push(o); return { id: `dep${seen.submits.length}`, status: "pending" }; },
    runDepth: async (o) => { seen.runs.push(o); if (runDepth) return runDepth(o); return { depthPath: `${o.path}.d${seen.runs.length}_depth.png`, cost: 0.0134, model: "m" }; },
    upload: async (dir, file) => { const p = `${dir}/${file.name}`; seen.uploads.push(p); return { path: p }; },
    saveBlob: async (blob, o) => { if (saveBlob) return saveBlob(blob, o); return { path: `${o.dir}/${o.name}.png` }; }
  };
  return seen;
}
const APPLY = `${MODULE_ID}.expr`;
const rawPic = (name, key = "cyan", size = CANVAS) => { const p = `${SETDIR}/${name}`; images.set(p, { w: size.w, h: size.h, key }); return p; };

G.registerGeneration();
Hooks.callAll("aiImageGen.ready", aigenApi);
const handler = batchHandlers.get(APPLY);
assert.equal(typeof handler, "function");

G.NOW_RETRY.ms = 1;   // the Now processing retry waits 1 ms here
const A = ExpressionWorkshop.DEFAULT_OPTIONS.actions;
const artOf = (a) => normalizeArt(a.getFlag(MODULE_ID, "art"));

// ================================================================= W2-M1
await test("W2-M1: a Now run still going: a reopened workshop does not tick its keys, refuses a second run, and the confirm names in-flight keys", async () => {
  const a = makeActor({ exprs: [] });
  stub();
  genCalls.length = 0;
  let release; const gate = new Promise((r) => (release = r));
  generateImpl = async (o) => { await gate; return { path: rawPic(`${o.name}.png`, "cyan"), cost: 0.02 }; };
  confirmAnswer = true; confirms.length = 0;
  const app1 = new ExpressionWorkshop({}, a); app1.canvasSize = CANVAS; app1.prefs.mode = "now"; app1.prefs.depthEngine = "browser";
  app1.selected = new Set(["smile", "sad"]);
  const run1 = A.generate.call(app1);
  await until(() => genCalls.length >= 2);
  assert.equal(genCalls.length, 2);
  // the GM closes the window and opens it again: a NEW instance
  const app2 = new ExpressionWorkshop({}, a); app2.canvasSize = CANVAS; app2.prefs.mode = "now"; app2.prefs.depthEngine = "browser";
  assert.equal(app2.busy, true, "the new window knows the actor's run is going");
  const rows = GP.inFlightRows(G.progress.get(a.uuid), artOf(a));
  const sel = GP.defaultSelection(artOf(a), rows);
  assert.ok(!sel.has("smile") && !sel.has("sad"), "keys being generated are not ticked again");
  assert.ok(sel.has("laugh"), "other missing keys still are");
  assert.deepEqual(GP.pendingInJobs({ anchor: false, items: [{ key: "smile" }, { key: "laugh" }] }, rows), ["smile"], "the confirm would name it");
  app2.selected = new Set(["smile", "sad", "laugh"]);
  confirms.length = 0;
  await A.generate.call(app2);
  assert.equal(confirms.length, 0, "no second confirmation while the run goes");
  assert.equal(genCalls.length, 2, "nothing paid twice");
  release(); await run1;
  generateImpl = null;
  assert.equal(app2.busy, false, "released for every window of the actor");
  // a later click works again, and a confirmation now names keys in flight from a progress state
  G.progress.set(a.uuid, new Map([["laugh", "processing"]]));
  confirmAnswer = false; confirms.length = 0;
  app2.selected = new Set(["laugh"]);
  await A.generate.call(app2);
  assert.equal(confirms.length, 1); assert.match(confirms[0].content, /Confirm\.Pending/); assert.match(confirms[0].content, /laugh/);
  G.progress.delete(a.uuid);
});

// ================================================================= W2-L1
await test("W2-L1: the anchor's expressions fail to submit: a permanent message names them, the anchor keeps a note, they stay selected", async () => {
  const a = makeActor({ exprs: [] });
  stub();
  const orig = aigenApi.submitImageBatch;
  aigenApi.submitImageBatch = async () => { throw new Error("Budget limit reached"); };
  imageBatches.length = 0; notes.length = 0;
  const raw = rawPic("anchor.c1c1c1_raw.png", "cyan");
  const payload = { kind: "anchor", actorUuid: a.uuid, r: "c1c1c1", setId: "wave1set", canvas: CANVAS, keyColor: "cyan", then: { items: [{ key: "smile", level: 2 }, { key: "sad", level: 2 }], quality: "medium", model: "gpt-image-2.5-flare", provider: "openai" } };
  try {
    await handler({ path: raw, payload, cost: 0.02, batch: { id: "recW2L1" } });
    await until(() => artOf(a).sets[SET].anchor?.thenFailed);
  } finally { aigenApi.submitImageBatch = orig; }
  const err = notes.filter(([l, m]) => l === "error" && m.includes("ThenNotSent"));
  assert.equal(err.length, 1); assert.match(err[0][1], /smile, sad/); assert.match(err[0][1], /Budget limit reached/);
  assert.equal(err[0][2]?.permanent, true, "permanent, not a 5-second toast");
  const tf = artOf(a).sets[SET].anchor.thenFailed;
  assert.deepEqual(tf.keys, ["smile", "sad"]); assert.match(tf.error, /Budget/);
  const sel = GP.defaultSelection(artOf(a), G.pendingBatches(a.uuid));
  assert.ok(sel.has("smile") && sel.has("sad"), "they stay missing and selected");
  // once the GM makes one of them, the note shrinks; the other one stays named
  a.flags[MODULE_ID].art = putExpression(a.flags[MODULE_ID].art, "smile", { img: `${SETDIR}/smile.z.png`, keyed: `${SETDIR}/smile.z_key.png`, raw: `${SETDIR}/smile.z_raw.png`, depth: "", level: 2, at: 9000 });
  assert.deepEqual(artOf(a).sets[SET].anchor.thenFailed.keys, ["sad"]);
  a.flags[MODULE_ID].art = putExpression(a.flags[MODULE_ID].art, "sad", { img: `${SETDIR}/sad.z.png`, keyed: `${SETDIR}/sad.z_key.png`, raw: `${SETDIR}/sad.z_raw.png`, depth: "", level: 2, at: 9001 });
  assert.equal(artOf(a).sets[SET].anchor.thenFailed, undefined, "gone when all are made");
});

await test("W2-L1: another anchor written between processing and the marker: the expressions are not sent and that is told", async () => {
  const a = makeActor({ exprs: [] });
  stub();
  imageBatches.length = 0; notes.length = 0;
  const upd = a.update;
  a.update = async (ch) => {   // a parallel run writes its own anchor right after this one
    await upd(ch);
    a.update = upd;
    a.flags[MODULE_ID].art = putAnchor(a.flags[MODULE_ID].art, { canvas: CANVAS, anchor: { img: `${SETDIR}/anchor.other.png`, keyed: `${SETDIR}/anchor.other_key.png`, raw: `${SETDIR}/anchor.other_raw.png`, depth: "", keyColor: "cyan", at: 7777 } });
  };
  const raw = rawPic("anchor.c2c2c2_raw.png", "cyan");
  await handler({ path: raw, payload: { kind: "anchor", actorUuid: a.uuid, r: "c2c2c2", setId: "wave1set", canvas: CANVAS, keyColor: "cyan", then: { items: [{ key: "angry", level: 2 }], quality: "medium", model: "gpt-image-2.5-flare", provider: "openai" } }, cost: 0.02, batch: { id: "recW2L1b" } });
  await tick(20);
  assert.equal(imageBatches.length, 0, "nothing sent from a replaced anchor");
  const err = notes.filter(([l, m]) => l === "error" && m.includes("ThenAnchorReplaced"));
  assert.equal(err.length, 1); assert.match(err[0][1], /angry/); assert.equal(err[0][2]?.permanent, true);
});

await test("W2-L1: a successful anchor still sends its expressions once (replay included)", async () => {
  const a = makeActor({ exprs: [] });
  stub();
  imageBatches.length = 0;
  const raw = rawPic("anchor.c3c3c3_raw.png", "cyan");
  const payload = { kind: "anchor", actorUuid: a.uuid, r: "c3c3c3", setId: "wave1set", canvas: CANVAS, keyColor: "cyan", then: { items: [{ key: "shy", level: 2 }], quality: "medium", model: "gpt-image-2.5-flare", provider: "openai" } };
  await handler({ path: raw, payload, cost: 0.02, batch: { id: "recW2L1c" } });
  await handler({ path: raw, payload, cost: 0.02, batch: { id: "recW2L1c" } });
  await until(() => imageBatches.length > 0); await tick(20);
  assert.equal(imageBatches.length, 1);
  assert.equal(artOf(a).sets[SET].anchor.thenFailed, undefined);
});

// ================================================================= W2-L2
const depthGen = { approved: 0.0067, mode: "batch" };
await test("W2-L2: the approved batch depth map is written on the item with the picture and cleared when it is ordered", async () => {
  const a = makeActor();
  const seen = stub();
  await handler({ path: rawPic("smile.d1d1d1_raw.png"), payload: { kind: "expr", actorUuid: a.uuid, key: "smile", r: "d1d1d1", level: 2, keyColor: "cyan", canvas: CANVAS, depthGen }, cost: 0.01, batch: { id: "recW2D1" } });
  assert.equal(artOf(a).sets[SET].items.smile.depthPending?.approved, 0.0067, "the order survives a reload (on the flag)");
  Hooks.callAll("aiImageGen.batchUpdate", { id: "recW2D1", status: "done", completedAt: Date.now(), items: [], failed: [] });
  await until(() => seen.submits.length > 0); await tick(20);
  assert.equal(seen.submits.length, 1);
  assert.equal(artOf(a).sets[SET].items.smile.depthPending, undefined, "cleared once ordered");
});

await test("W2-L2: first attempt's queue lost, then a replay: the replay orders the map", async () => {
  const b = makeActor();
  const seen = stub();
  const raw2 = rawPic("smile.d2d2d2_raw.png");
  await G.processResult({ actor: b, kind: "expr", key: "smile", r: "d2d2d2", rawPath: raw2, level: 2, keyColor: "cyan", canvas: CANVAS, depthGen, deferDepth: true });   // queue lost
  await handler({ path: raw2, payload: { kind: "expr", actorUuid: b.uuid, key: "smile", r: "d2d2d2", level: 2, keyColor: "cyan", canvas: CANVAS, depthGen }, cost: 0.01, batch: { id: "recW2D2" } });
  Hooks.callAll("aiImageGen.batchUpdate", { id: "recW2D2", status: "done", completedAt: Date.now(), items: [], failed: [] });
  await until(() => seen.submits.length > 0); await tick(20);
  assert.equal(seen.submits.length, 1, "one depth batch for the replayed picture");
  assert.deepEqual(seen.submits[0].items.map((i) => i.payload.key), ["smile"]);
});

await test("W2-L2: start-up re-queues owed maps once; a key already in a depth batch is not ordered again; a failing submit gives up after 3 tries", async () => {
  const c = makeActor();
  const seen = stub();
  await G.processResult({ actor: c, kind: "expr", key: "angry", r: "d3d3d3", rawPath: rawPic("angry.d3d3d3_raw.png"), level: 2, keyColor: "cyan", canvas: CANVAS, depthGen, deferDepth: true });
  await G.processResult({ actor: c, kind: "expr", key: "worry", r: "d3d3d4", rawPath: rawPic("worry.d3d3d4_raw.png"), level: 2, keyColor: "cyan", canvas: CANVAS, depthGen, deferDepth: true });
  // "worry" is already in a pending depth batch (ordered before the reload, marker not cleared)
  batchList.length = 0;
  batchList.push({ id: "pD", status: "pending", items: [{ id: "dw", meta: { apply: APPLY, payload: { kind: "depth", actorUuid: c.uuid, key: "worry" } } }] });
  const onlyC = [...actors.values()].filter((x) => x !== c);
  for (const x of onlyC) actors.delete(x.id);   // start-up sees this actor only
  try {
    // bughunt r3: another GM is the stage writer (the module's one executor, TH-10): this client does not re-order (that one does)
    game.users = { getDesignatedUser: () => ({ id: "otherGM" }) };
    try { assert.equal(G.requeuePendingDepth(), 0, "not the stage writer: no start-up re-order"); } finally { delete game.users; }
    // ... and an active GM that is not the stage writer (the old activeGM test) no longer decides it
    game.users = { activeGM: { isSelf: false }, getDesignatedUser: () => game.user };
    try { assert.equal(G.requeuePendingDepth(), 2, "the stage writer re-orders"); } finally { delete game.users; }
    assert.equal(G.requeuePendingDepth(), 2);
    await G.flushDepthQueue("");
    assert.equal(seen.submits.length, 1);
    assert.deepEqual(seen.submits[0].items.map((i) => i.payload.key), ["angry"], "the key in a pending depth batch is left out");
    assert.equal(artOf(c).sets[SET].items.angry.depthPending, undefined);
    batchList.length = 0;
    // the depth batch submit throws (network): the marker stays for the next start-up, at most 3 times
    globalThis.__stub.submit = async () => { throw new Error("network down"); };
    for (let i = 1; i <= 3; i++) {
      assert.equal(G.requeuePendingDepth(), 1, `start-up ${i}`);
      await G.flushDepthQueue("");
    }
    assert.equal(artOf(c).sets[SET].items.worry.depthPending, undefined, "given up after 3 failed submits (each told permanently)");
    assert.equal(G.requeuePendingDepth(), 0);
  } finally { for (const x of onlyC) actors.set(x.id, x); }
});

// ================================================================= W2-L3
await test("W2-L3: Now strip / pose paid but the rescue save fails too: reported (not thrown), error recorded, tile not 'generating'", async () => {
  const a = makeActor();
  images.set(`${SETDIR}/anchor.a1.png`, { w: 72, h: 108, key: "cyan" });
  images.set(`${SETDIR}/anchor.a1_key.png`, { w: 72, h: 108, key: "cyan" });
  stub({ saveBlob: async () => { throw new Error("upload refused"); } });
  generateImpl = async () => { throw Object.assign(new Error("save failed"), { candidates: [{ blob: new Blob(["x"]) }], cost: 0.02 }); };
  try {
    for (const [name, fn, gen] of [["strip", G.runStripNow, "vsStripGen"], ["pose", G.runPoseNow, "introPoseGen"]]) {
      const r = await fn(a, { provider: "openai", model: "gpt-image-2.5-sunburst", quality: "medium", keyColor: "cyan" });
      assert.equal(r.ok, false, name); assert.equal(r.code, "failed", name); assert.equal(r.cost, 0.02, `${name}: the paid cost is reported`);
      assert.equal(G.progress.get(a.uuid)?.get(name), undefined, `${name}: tile not stuck on generating`);
      assert.match(artOf(a)[gen].error.text, /RescueLost/, `${name}: the error note names the lost save`);
      assert.match(artOf(a)[gen].error.text, /upload refused/);
    }
  } finally { generateImpl = null; }
});

// ================================================================= W2-L4
await test("W2-L4: a replayed strip / pose batch result does not push the same picture into the history", async () => {
  const b = makeActor();
  stub();
  for (let i = 0; i < 3; i++) { const p = `${MODULE_ID}/strips/old${i}.aaaaa${i}_raw.png`; images.set(p, { w: 1536, h: 1024, key: "cyan" }); await handler({ path: p, payload: { kind: "strip", actorUuid: b.uuid, crop: 0.44 }, cost: 0.01, batch: { id: "old" } }); }
  const sraw = `${MODULE_ID}/strips/hero-x.e2e2e2_raw.png`; images.set(sraw, { w: 1536, h: 1024, key: "cyan" });
  await handler({ path: sraw, payload: { kind: "strip", actorUuid: b.uuid, crop: 0.44 }, cost: 0.01, batch: { id: "recE2" } });
  const once = artOf(b);
  await handler({ path: sraw, payload: { kind: "strip", actorUuid: b.uuid, crop: 0.44 }, cost: 0.01, batch: { id: "recE2" } });   // replay
  const twice = artOf(b);
  const names = (art) => [art.vsStripGen.raw, ...(art.vsStripGen.history ?? []).map((h) => h.raw)].map((p) => p.split("/").pop());
  assert.deepEqual(names(twice), names(once));
  assert.deepEqual(names(twice), ["hero-x.e2e2e2_raw.png", "old2.aaaaa2_raw.png", "old1.aaaaa1_raw.png", "old0.aaaaa0_raw.png"].slice(0, names(once).length));
  // pose: 5 versions kept; the replay changes nothing
  for (let i = 0; i < 5; i++) { const p = `${MODULE_ID}/poses/old${i}.bbbbb${i}_raw.png`; images.set(p, { w: 1024, h: 1536, key: "cyan" }); await handler({ path: p, payload: { kind: "pose", actorUuid: b.uuid, keyColor: "cyan" }, cost: 0.01, batch: { id: "oldp" } }); }
  const praw = `${MODULE_ID}/poses/hero-x.e2e2e3_raw.png`; images.set(praw, { w: 1024, h: 1536, key: "cyan" });
  await handler({ path: praw, payload: { kind: "pose", actorUuid: b.uuid, keyColor: "cyan" }, cost: 0.01, batch: { id: "recE2p" } });
  const p1 = artOf(b).introPoseGen;
  await handler({ path: praw, payload: { kind: "pose", actorUuid: b.uuid, keyColor: "cyan" }, cost: 0.01, batch: { id: "recE2p" } });
  const p2 = artOf(b).introPoseGen;
  assert.deepEqual(p2, p1);
  assert.ok(p2.history.some((h) => /bbbbb0/.test(h.raw)), "the oldest real version is still there");
  assert.ok(!p2.history.some((h) => h.raw === praw), "the replayed picture is not in its own history");
  // a replay of a picture that is already in the history (the GM went back meanwhile) changes nothing either
  const before = JSON.stringify(artOf(b).vsStripGen);
  await handler({ path: `${MODULE_ID}/strips/old2.aaaaa2_raw.png`, payload: { kind: "strip", actorUuid: b.uuid, crop: 0.44 }, cost: 0.01, batch: { id: "old" } });
  assert.equal(JSON.stringify(artOf(b).vsStripGen), before);
});

// ================================================================= W2-L5
await test("W2-L5: a run with a new anchor is estimated at the portrait's CURRENT size (not the set's stored canvas)", async () => {
  const a = makeActor();
  const BIG = { w: CANVAS.w * 3, h: CANVAS.h * 3 };
  images.set(a.img, { w: BIG.w, h: BIG.h, key: "cyan" });   // the portrait was replaced with a bigger one
  stub();
  const sizes = [];
  const est = globalThis.__stub.estimateGeneration;
  globalThis.__stub.estimateGeneration = (o) => { sizes.push(`${o.width}x${o.height}`); return est(o); };
  confirmAnswer = false;
  const app = new ExpressionWorkshop({}, a); app.canvasSize = CANVAS; app.prefs.depthEngine = "browser";
  app.selected = new Set(["neutral", "smile"]);
  confirms.length = 0;
  await A.generate.call(app);
  assert.equal(confirms.length, 1);
  assert.ok(sizes.length && sizes.every((s) => s === `${BIG.w}x${BIG.h}`), `anchor run priced at ${sizes}`);
  assert.match(confirms[0].content, new RegExp(`${BIG.w}×${BIG.h}`));
  // without a new anchor the set's canvas (what the expressions are made at) is used
  sizes.length = 0; confirms.length = 0;
  app.selected = new Set(["smile"]);
  await A.generate.call(app);
  assert.ok(sizes.length && sizes.every((s) => s === `${CANVAS.w}x${CANVAS.h}`), `expression run priced at ${sizes}`);
  // the window's own context does the same, and is not cached across renders
  app.selected = new Set(["neutral", "smile"]);
  const ctx = await app._prepareContext();
  assert.deepEqual(ctx.canvas, BIG);
  images.set(a.img, { w: BIG.w * 2, h: BIG.h * 2, key: "cyan" });
  app.srcSize = null;   // what the window's updateActor hook does (not registered here: no render)
  assert.deepEqual((await app._prepareContext()).canvas, { w: BIG.w * 2, h: BIG.h * 2 });
});

// ================================================================= W2-L6
await test("W2-L6: a Now picture whose processing fails is retried; when it keeps failing the paid raw is kept and processed again for free", async () => {
  const a = makeActor({ exprs: [] });
  const seen = stub();
  genCalls.length = 0;
  generateImpl = async (o) => ({ path: rawPic(`${o.name}.png`, "cyan"), cost: 0.02 });
  let failUploads = 1;
  const up = globalThis.__stub.upload;
  globalThis.__stub.upload = async (...x) => { if (failUploads > 0) { failUploads--; throw new Error("session lost"); } return up(...x); };
  try {
    // one blip: the retry processes it
    let r = await G.runNow(a, { anchor: false, items: [{ key: "angry", level: 2, prompt: "p" }] }, { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium" });
    assert.deepEqual(r.done, ["angry"]); assert.equal(genCalls.length, 1);
    // keeps failing (3 attempts): kept on the set, the failed row says so
    failUploads = 3;
    r = await G.runNow(a, { anchor: false, items: [{ key: "sad", level: 2, prompt: "p" }] }, { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium" });
    assert.deepEqual(r.failed.map((f) => [f.key, f.kept]), [["sad", true]]);
    const note = artOf(a).sets[SET].unprocessed?.sad;
    assert.ok(note?.raw && /sad\.[a-z0-9]{6}_raw\.png$/.test(note.raw), "the raw path is recorded");
    assert.match(note.error, /session lost/);
    assert.equal(G.progress.get(a.uuid)?.get("sad"), undefined, "the tile shows the flag's 'not processed'");
    assert.ok(!GP.defaultSelection(artOf(a), GP.inFlightRows(G.progress.get(a.uuid), artOf(a))).has("sad"), "not ticked to be paid again");
    // processed again for free
    const calls = genCalls.length;
    await G.reprocessUnprocessed(a, "sad");
    assert.equal(genCalls.length, calls, "no provider call");
    assert.equal(artOf(a).sets[SET].items.sad.raw, note.raw);
    assert.equal(artOf(a).sets[SET].unprocessed, undefined, "note gone");
    // a failing re-process keeps the note (updated error)
    failUploads = 3;
    r = await G.runNow(a, { anchor: false, items: [{ key: "shy", level: 2, prompt: "p" }] }, { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium" });
    failUploads = 1;
    await assert.rejects(G.reprocessUnprocessed(a, "shy"), /session lost/);
    assert.ok(artOf(a).sets[SET].unprocessed?.shy, "still kept");
    await G.reprocessUnprocessed(a, "shy");
    assert.ok(artOf(a).sets[SET].items.shy);
    // the anchor of a Now run is kept the same way
    failUploads = 3;
    r = await G.runNow(a, { anchor: true, anchorPrompt: "p", items: [] }, { provider: "openai", model: "gpt-image-2.5-flare", quality: "high", anchorQuality: "high", keyColor: "cyan" })
;
    assert.deepEqual(r.failed.map((f) => [f.key, f.kept]), [["neutral", true]]);
    const n = artOf(a).sets[SET].unprocessed.neutral;
    assert.equal(n.kind, "anchor"); assert.ok(n.canvas && n.setId);
    await G.reprocessUnprocessed(a, "neutral");
    assert.equal(artOf(a).sets[SET].anchor.raw, n.raw);
    assert.ok(seen.uploads.length > 0);
  } finally { globalThis.__stub.upload = up; generateImpl = null; }
});

// ================================================================= native alpha (two-reference OpenAI edits)
await test("native alpha: an RGBA result that is already transparent is used as it is (chroma would find no key)", () => {
  const w = 120, h = 180;
  const px = synthAlpha(w, h);
  assert.equal(chromaCutout(px, w, h, { key: KEYS.magenta }), null, "the chroma path fails on it (the reported bug)");
  const cut = alphaCutout(px, w, h, { key: KEYS.magenta });
  assert.ok(cut, "accepted");
  assert.equal(cut.stats.native, true);
  assert.ok(cut.stats.transparent > 0.3 && cut.stats.transparent < 0.9, `transparent ${cut.stats.transparent}`);
  // corners transparent, centre opaque; near-0 / near-255 alpha normalised
  assert.equal(cut.rgba[3], 0); assert.equal(cut.rgba[((h >> 1) * w + (w >> 1)) * 4 + 3], 255);
  for (let i = 3; i < cut.rgba.length; i += 4) assert.ok(cut.rgba[i] === 0 || cut.rgba[i] >= NATIVE_ALPHA.BG, "no faint junk alpha");
  // the figure's colour is bled into the transparent ring next to it (like the chroma path's stage 7)
  const row = h >> 1; let edge = -1;
  for (let x = 0; x < w; x++) if (cut.rgba[(row * w + x) * 4 + 3] > 0) { edge = x; break; }
  assert.ok(edge > 1 && cut.rgba[(row * w + edge - 1) * 4] > 0, "bled colour next to the figure");
  // keyed picture: opaque, the background is the key colour
  assert.deepEqual([...cut.keyed.slice(0, 4)], [...KEYS.magenta, 255]);
  for (let i = 3; i < cut.keyed.length; i += 4) assert.equal(cut.keyed[i], 255);
  // an opaque picture (the normal chroma case) and a picture with only a few clear pixels are left to chroma
  assert.equal(alphaCutout(synth(w, h, KEYS.cyan), w, h, { key: KEYS.cyan }), null);
  const few = synth(w, h, KEYS.cyan); for (let i = 0; i < 30; i++) few[i * 4 + 3] = 0;
  assert.equal(alphaCutout(few, w, h, { key: KEYS.cyan }), null);
  assert.ok(chromaCutout(few, w, h, { key: KEYS.cyan }), "chroma still cuts it");
  assert.equal(hasNativeAlpha(new Uint8ClampedArray(w * h * 4), w, h), false, "an all-transparent picture is not a figure");
});

await test("native alpha: an expression and a pose that came back transparent are processed (keyed upload on the key colour, cutout written)", async () => {
  const a = makeActor({ key: "magenta" });
  const seen = stub();
  const r = await G.processResult({ actor: a, kind: "expr", key: "worry", r: "na1na1", rawPath: rawPic("worry.na1na1_raw.png", "alpha"), level: 2, keyColor: "magenta", canvas: CANVAS });
  assert.equal(r.chroma.native, true);
  assert.equal(artOf(a).sets[SET].items.worry.raw, `${SETDIR}/worry.na1na1_raw.png`);
  assert.ok(seen.uploads.some((p) => p.endsWith("worry.na1na1_key.png")) && seen.uploads.some((p) => p.endsWith("worry.na1na1.png")));
  const praw = `${MODULE_ID}/poses/hero-x.na2na2_raw.png`; images.set(praw, { w: 64, h: 96, key: "alpha" });
  const img = await G.processPose({ actor: a, rawPath: praw, keyColor: "magenta", model: "gpt-image-2.5-sunburst", quality: "medium", cost: 0.03 });
  assert.match(img, /na2na2\.png$/);
  assert.equal(artOf(a).introPose, img);
  assert.equal(artOf(a).introPoseGen.raw, praw);
});

// ================================================================= cleanup TH-6 (P2) and TH-10
await test("TH-6: writeArt writes only the changed paths: another page's write to other keys, landing first, survives", async () => {
  const a = makeActor();
  const orig = a.update;
  const sent = [];
  // another page (a second tab of the GM, another GM) writes the display name; its write reaches the server just before ours
  a.update = async (ch) => { sent.push(ch); applyUpdate(a, { [`flags.${MODULE_ID}.art.displayName`]: "Remote" }); return orig(ch); };
  await G.writeArt(a, (art) => putExpression(art, "smile", { img: `${SETDIR}/smile.p6.png`, keyed: `${SETDIR}/smile.p6_key.png`, raw: `${SETDIR}/smile.p6_raw.png`, depth: "", level: 2, at: 9100, anchorAt: 1000 }));
  a.update = orig;
  assert.equal(artOf(a).displayName, "Remote", "the other page's key is kept (a whole-flag write would drop it)");
  assert.equal(artOf(a).sets[SET].items.smile.img, `${SETDIR}/smile.p6.png`);
  assert.equal(sent.length, 1);
  assert.ok(Object.keys(sent[0]).every((k) => k.startsWith(`flags.${MODULE_ID}.art.sets.`)), `only set paths written: ${Object.keys(sent[0])}`);
  // a change that removes something deletes exactly that (ForcedDeletion), the stored flag ends equal to the change's result
  const before = artOf(a);
  const next = await G.writeArt(a, (art) => { const n = structuredClone(art); delete n.displayName; return n; });
  assert.equal(artOf(a).displayName, undefined);
  assert.deepEqual(artOf(a), next);
  assert.deepEqual({ ...artOf(a), displayName: "Remote" }, before);
});

await test("TH-10: the Własny migration runs on the stage writer's acting page only (not by activeGM)", async () => {
  const { migrateCustom } = await import("../scripts/expr/workshop.mjs");
  const saved = [];
  const api = { recipes: { saveCustom: async (r) => { saved.push(r); }, get: () => null } };
  game.users = { activeGM: game.user, getDesignatedUser: () => ({ id: "otherGM" }) };
  try { await migrateCustom(api); } finally { delete game.users; }
  assert.equal(saved.length, 0, "another user is the stage writer: no migration here, although this user is activeGM");
  game.users = { activeGM: { isSelf: false }, getDesignatedUser: () => game.user };
  try { await migrateCustom(api); } finally { delete game.users; }
  assert.equal(saved.length, 1, "the stage writer migrates (its acting page: actingTab is true without an election)");
  const src = (await import("node:fs")).readFileSync(new URL("../scripts/expr/workshop-prefs.mjs", import.meta.url), "utf8");   // migrateCustom lives there since cleanup TH-18
  // stage 6b: one check of the writer PAGE (role "stage" = writer user AND its acting page) instead of the isWriterUser + actingTab pair
  assert.match(src, /async function migrateOnce[\s\S]{0,400}if \(game\.users && !\(await writerPage\(\)\)\) return;/);
});

// ================================================================= bughunt 6 TH-2
await test("TH-2: a workshop setting writes only what changed, over the stored prefs; open windows follow the stored settings", async () => {
  globalThis.window ??= { innerWidth: 1600, innerHeight: 1000 };
  const KEY = `${MODULE_ID}.genPrefs`;
  settings.set(KEY, { quality: "medium", stripQuality: "medium", cap: 1 });
  const a1 = makeActor(), a2 = makeActor();
  const w1 = ExpressionWorkshop.open(a1), w2 = ExpressionWorkshop.open(a2);
  assert.ok(w1 && w2 && w1 !== w2, "two windows");
  assert.equal(w2.prefs.quality, "medium");
  // window 1: high quality (Foundry runs the setting's onChange: here by hand)
  assert.equal(w1.changeSetting("quality", "high"), true);
  await tick();
  assert.equal(settings.get(KEY).quality, "high");
  // window 2, still on its old copy (before the fix there was no sync of anything but the cap): the strip quality
  assert.equal(w2.changeSetting("stripQuality", "low"), true);
  await tick();
  assert.equal(settings.get(KEY).quality, "high", "window 2's save keeps window 1's quality (was: back to medium)");
  assert.equal(settings.get(KEY).stripQuality, "low");
  // the hub / another tab writes the cap and the quality: open windows follow
  settings.set(KEY, { ...settings.get(KEY), cap: 3, quality: "low" });
  ExpressionWorkshop.syncPrefs(settings.get(KEY));
  assert.equal(w1.prefs.cap, 3); assert.equal(w2.prefs.quality, "low"); assert.equal(w1.prefs.stripQuality, "low");
  assert.equal(w2.changeSetting("stripCrop", "0.5"), false, "not a saved setting");
  w1.close?.(); w2.close?.();
});

console.log(`${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
process.exit();   // startPolling / depth queue timers
