// Wave-1 review fixes (dev/reviews/wave1-expressions.md, "Fixes (wave 1)"): one regression test per finding, plus the
// measured cost corrections of 2026-11-24/25. The Foundry glue of scripts/expr/generate.mjs and workshop.mjs runs in
// Node with Foundry, the canvas and ai-gen's save / batch / depth-run parts stubbed (pixels are synthetic pictures on a
// key colour, so the real chroma cutout runs). NO network, NO key. Run from the module folder: node dev/test-expr-wave1.mjs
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
    return { drawImage(bmp) { c.bmp = bmp; }, getImageData: (_x, _y, w, h) => ({ data: synth(w, h, KEYS[c.bmp?.key] ?? KEYS.cyan) }), fillRect() {}, set fillStyle(_v) {} };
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
globalThis.ui = { notifications: { info: (m) => notes.push(["info", m]), warn: (m) => notes.push(["warn", m]), error: (m) => notes.push(["error", m]) } };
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
  actors: { get: (id) => actors.get(id), find: (fn) => [...actors.values()].find(fn) }
};
globalThis.fromUuid = async (u) => [...actors.values()].find((a) => a.uuid === u) ?? null;

const { normalizeArt, putAnchor, putExpression, markAnchorThen, SET } = await import("../scripts/expr/art.mjs");
const GP = await import("../scripts/expr/gen-plan.mjs");
const { measuredDepthCost } = await import("../scripts/expr/depth-plan.mjs");
const { pose26Cost, poseCost, POSE_MEASURED_26 } = await import("../scripts/expr/pose.mjs");
const { chromaCutout } = await import("../scripts/expr/chroma.mjs");
const G = await import("../scripts/expr/generate.mjs");
const { ExpressionWorkshop } = await import("../scripts/expr/workshop.mjs");
const { openaiOutputTokens, outputShape } = await import("../../moinens-ai-gen/scripts/providers/models.mjs");
const OG = await import("../scripts/expr/output-growth.mjs");
const { estimateBatchCost } = await import("../../moinens-ai-gen/scripts/batch/cost.mjs");

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 3000) => { const t = Date.now(); while (!fn() && Date.now() - t < ms) await tick(10); };

// ---------------------------------------------------------------- fixture actor + stubs
const SETDIR = `${MODULE_ID}/sets/wave1set`;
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

// ================================================================= H1
await test("H1: failed / refused anchor and expressions of a finished batch: ONE warning, names the unsent expressions, tiles say refused / failed", async () => {
  const a = makeActor();
  notes.length = 0;
  const item = (id, payload) => ({ id, meta: { apply: APPLY, payload: { actorUuid: a.uuid, ...payload } } });
  const rec = {
    id: "recH1", status: "done", completedAt: Date.now(),
    items: [item("anchor-r1", { kind: "anchor", then: { items: [{ key: "smile" }, { key: "sad" }] } }), item("smile-x", { kind: "expr", key: "worry" }), item("ok-1", { kind: "expr", key: "shy" })],
    failed: [{ id: "anchor-r1", error: "Your request was rejected by the safety system." }, { id: "smile-x", error: "HTTP 500" }],
    ingest: { ids: ["ok-1"] }
  };
  assert.deepEqual(GP.exprBatchFailures(rec, APPLY).map((f) => [f.kind, f.key, f.code, f.notSent]),
    [["anchor", "neutral", "moderation", ["smile", "sad"]], ["expr", "worry", "failed", []]]);
  // bugfix H-12: our own handler's reason ("[module:noKey] …", ai-gen moduleErrorText) is shown as it is and coded "cut"
  const cutRec = { ...rec, failed: [{ id: "anchor-r1", error: "[module:noKey] No key background." }] };
  assert.deepEqual(GP.exprBatchFailures(cutRec, APPLY).filter((f) => f.kind === "anchor").map((f) => [f.code, f.error]), [["cut", "No key background."]]);
  Hooks.callAll("aiImageGen.batchUpdate", rec);
  Hooks.callAll("aiImageGen.batchUpdate", rec);
  const w = notes.filter(([lvl, m]) => lvl === "warn" && m.includes("BatchFailedActor"));
  assert.equal(w.length, 1, "one message per character per batch, once (older ai-gen without batch notices)");
  assert.ok(w[0][1].includes(a.name), "names the character");
  assert.match(w[0][1], /RefusedPart/); assert.match(w[0][1], /smile, sad/); assert.match(w[0][1], /FailedPart/); assert.match(w[0][1], /HTTP 500/);
  assert.match(w[0][1], /OpenWorkshop/, "offers the workshop, not ai-gen's batches window");
  assert.doesNotMatch(w[0][1], /okno batchy|batch window/);
  const prog = G.progress.get(a.uuid);
  assert.equal(prog.get("neutral"), "refused"); assert.equal(prog.get("worry"), "failed"); assert.equal(prog.get("shy"), undefined);
});

await test("H1 with ai-gen batch notices (registerBatchUi): ai-gen owns the message, the tiles still say refused / failed", async () => {
  const a = makeActor();
  notes.length = 0;
  aigenApi.registerBatchUi = () => () => {};
  try {
    const item = (id, payload) => ({ id, meta: { apply: APPLY, payload: { actorUuid: a.uuid, ...payload } } });
    const rec = {
      id: "recH1b", status: "done", completedAt: Date.now(),
      items: [item("anchor-r2", { kind: "anchor", then: { items: [{ key: "smile" }] } }), item("w-2", { kind: "expr", key: "worry" }), item("d-2", { kind: "depth", key: "sad" })],
      failed: [{ id: "anchor-r2", error: "Your request was rejected by the safety system." }, { id: "w-2", error: "HTTP 500" }, { id: "d-2", error: "HTTP 500" }]
    };
    Hooks.callAll("aiImageGen.batchUpdate", rec);
    assert.equal(notes.filter(([lvl]) => lvl === "warn" || lvl === "error").length, 0, "no second toast next to ai-gen's notice");
    const prog = G.progress.get(a.uuid);
    assert.equal(prog.get("neutral"), "refused"); assert.equal(prog.get("worry"), "failed");
  } finally { delete aigenApi.registerBatchUi; }
});

await test("batch UI for ai-gen: kind labels name the expression / map / anchor with its waiting expressions; open label set", () => {
  const a = makeActor();
  const ui = G.batchUiSpec();
  assert.equal(typeof ui.open, "function");
  assert.equal(ui.openLabel, "MTH.Gen.Notify.OpenWorkshop");
  assert.deepEqual(ui.describe({ meta: { payload: { kind: "expr", key: "smile", actorUuid: a.uuid } } }), { name: a.name, kind: "MTH.Gen.BatchKind.expr: smile" });
  assert.equal(ui.describe({ meta: { payload: { kind: "depth", key: "sad", actorUuid: a.uuid } } }).kind, "MTH.Gen.BatchKind.depth: sad");
  assert.match(ui.describe({ meta: { payload: { kind: "anchor", actorUuid: a.uuid, then: { items: [{ key: "smile" }, { key: "sad" }] } } } }).kind, /AnchorThen.*"n":2/);
  assert.equal(ui.describe({ meta: { payload: { kind: "strip", actorUuid: a.uuid } } }).kind, "MTH.Gen.Strip.Pick");
  assert.equal(ui.describe({ meta: { payload: { kind: "anchor", actorUuid: a.uuid } } }).kind, "MTH.Gen.BatchKind.anchor");
  assert.equal(ui.describe({ meta: {} }).kind, "", "not ours: ai-gen's own label stays");
});

await test("batch UI (pure): failures grouped per character, anchor first; labels from the given L", async () => {
  const { failuresByActor, batchKindLabel, countParts } = await import("../scripts/expr/batch-ui.mjs");
  assert.deepEqual(countParts(["a (x)", "b", "a (x)"]), ["a (x) ×2", "b"]);
  const g = failuresByActor([{ actorUuid: "A", kind: "expr", key: "sad" }, { actorUuid: "B", kind: "depth" }, { actorUuid: "A", kind: "anchor" }]);
  assert.deepEqual(g.map((x) => [x.actorUuid, x.fails.map((f) => f.kind)]), [["A", ["anchor", "expr"]], ["B", ["depth"]]]);
  const L = { kind: (k) => ({ expr: "Mina", anchor: "Wzorzec" })[k] ?? "", key: (k) => (k === "smile" ? "Uśmiech" : k), anchorThen: (l, n) => `${l}, potem miny: ${n}` };
  assert.equal(batchKindLabel({ kind: "expr", key: "smile" }, L), "Mina: Uśmiech");
  assert.equal(batchKindLabel({ kind: "anchor", then: { items: [{ key: "a" }, {}, { key: "b" }] } }, L), "Wzorzec, potem miny: 2");
  assert.equal(batchKindLabel({ kind: "pose" }, L), "pose");
  assert.equal(batchKindLabel(null, L), "");
});

// ================================================================= H2
await test("H2: default / 'missing' selections leave out keys a pending batch brings (then-keys, strip, pose); the confirm names them", () => {
  const art = normalizeArt(null);   // no anchor: everything would be selected
  const pend = [{ kind: "anchor", key: "neutral", then: ["smile", "sad", "laugh", "angry", "surprise", "shy", "worry", "determined"] }, { kind: "strip", key: "strip", then: [] }, { kind: "pose", key: "pose", then: [] }];
  assert.deepEqual([...GP.defaultSelection(art, pend)], [], "the whole pending set is not ticked again");
  assert.ok(GP.defaultSelection(art, []).has("neutral") && GP.defaultSelection(art, []).has("strip"));
  assert.deepEqual([...GP.missingSelection(art, pend)], []);
  const one = GP.defaultSelection(art, [{ kind: "expr", key: "smile", then: [] }, { kind: "depth", key: "sad", then: [] }]);
  assert.ok(!one.has("smile") && one.has("sad"), "a depth batch does not hold the picture back");
  assert.deepEqual(GP.pendingInJobs({ anchor: true, items: [{ key: "smile" }, { key: "shy" }], strip: true }, pend), ["neutral", "smile", "shy", "strip"]);
  assert.deepEqual(GP.pendingKeys([{ kind: "depth", key: "sad" }]).depth, new Set(["sad"]));
});

await test("H2: the workshop's 'Select missing' and the tile Depth button respect pending batches", async () => {
  const a = makeActor({ exprs: [] });
  stub();
  const app = new ExpressionWorkshop({}, a);
  app.canvasSize = CANVAS;
  batchList.length = 0;
  batchList.push({ id: "p1", status: "pending", items: [
    { id: "e1", meta: { apply: APPLY, payload: { kind: "expr", actorUuid: a.uuid, key: "smile" } } },
    { id: "d1", meta: { apply: APPLY, payload: { kind: "depth", actorUuid: a.uuid, key: "neutral" } } }] });
  ExpressionWorkshop.DEFAULT_OPTIONS.actions.selectMissing.call(app);
  assert.ok(!app.selected.has("smile"), "pending expression not selected"); assert.ok(app.selected.has("sad"));
  confirms.length = 0; notes.length = 0;
  await ExpressionWorkshop.DEFAULT_OPTIONS.actions.depth.call(app, null, { dataset: { key: "neutral" } });
  assert.equal(confirms.length, 0, "no paid depth offered for a map already in a batch");
  assert.ok(notes.some(([lvl, m]) => lvl === "warn" && m.includes("DepthPending")));
  // a run that includes a pending key warns inside the confirmation
  confirms.length = 0;
  app.selected = new Set(["smile"]);
  await ExpressionWorkshop.DEFAULT_OPTIONS.actions.generate.call(app);
  assert.equal(confirms.length, 1); assert.match(confirms[0].content, /Confirm\.Pending/); assert.match(confirms[0].content, /smile/);
  batchList.length = 0;
});

// ================================================================= M1
await test("M1: a double click on Generate / strip / Depth opens ONE confirmation", async () => {
  const a = makeActor();
  stub();
  const app = new ExpressionWorkshop({}, a);
  confirms.length = 0; confirmAnswer = false;
  const A = ExpressionWorkshop.DEFAULT_OPTIONS.actions;
  await Promise.all([A.stripRegen.call(app), A.stripRegen.call(app)]);
  assert.equal(confirms.length, 1, "strip");
  confirms.length = 0;
  await Promise.all([A.depth.call(app, null, { dataset: { key: "sad" } }), A.depth.call(app, null, { dataset: { key: "sad" } })]);
  assert.equal(confirms.length, 1, "paid depth");
  assert.equal(app.inFlight, false, "released after a 'no'");
  await A.stripRegen.call(app);
  assert.equal(confirms.length, 2, "a later click works again");
});

// ================================================================= M2
await test("M2: batch pictures order ONE depth batch per finished batch and actor (not one per picture)", async () => {
  const a = makeActor();
  const seen = stub();
  const depthGen = { approved: 0.0067, mode: "batch" };
  for (const k of ["smile", "angry", "shy"]) {
    await handler({ path: rawPic(`${k}.m2${k}_raw.png`), payload: { kind: "expr", actorUuid: a.uuid, key: k, r: `m2${k}`.slice(0, 6), level: 2, keyColor: "cyan", canvas: CANVAS, depthGen }, cost: 0.01, batch: { id: "recM2" } });
  }
  assert.equal(seen.submits.length, 0, "nothing ordered while the batch is still being ingested");
  Hooks.callAll("aiImageGen.batchUpdate", { id: "recM2", status: "done", completedAt: Date.now(), items: [], failed: [] });
  await until(() => seen.submits.length > 0);
  assert.equal(seen.submits.length, 1, "one depth batch");
  assert.deepEqual(seen.submits[0].items.map((i) => i.payload.key).sort(), ["angry", "shy", "smile"]);
  Hooks.callAll("aiImageGen.batchUpdate", { id: "recM2", status: "done", completedAt: Date.now(), items: [], failed: [] });
  await tick(20);
  assert.equal(seen.submits.length, 1, "not twice");
});

// ================================================================= M3
await test("M3: an expression is cut with the key colour / canvas of the anchor it was edited from, and the payload carries them", async () => {
  const a = makeActor({ key: "cyan" });
  stub();
  // the batch was sent from the cyan anchor; its payload has the key colour and the canvas
  imageBatches.length = 0;
  await G.runBatch(a, { anchor: false, items: [{ key: "worry", level: 2, clause: "", prompt: "p" }] }, { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium" });
  const pl = imageBatches.at(-1).items[0].payload;
  assert.equal(pl.keyColor, "cyan"); assert.deepEqual(pl.canvas, CANVAS);
  // meanwhile the GM made a new MAGENTA anchor with another canvas
  a.flags[MODULE_ID].art = putAnchor(a.flags[MODULE_ID].art, { canvas: { w: 80, h: 120 }, anchor: { img: `${SETDIR}/anchor.b2.png`, keyed: `${SETDIR}/anchor.b2_key.png`, raw: `${SETDIR}/anchor.b2_raw.png`, depth: "", keyColor: "magenta", at: 3000 } });
  const r = await G.processResult({ actor: a, kind: "expr", key: "worry", r: "m3m3m3", rawPath: rawPic("worry.m3m3m3_raw.png", "cyan"), level: 2, anchorAt: 1000, keyColor: pl.keyColor, canvas: pl.canvas });
  assert.ok(r.chroma, "cut out (the magenta key would have found no background: noKey)");
  assert.equal(setOf(a).items.worry.raw, `${SETDIR}/worry.m3m3m3_raw.png`);
  // an old payload without them still uses the current anchor (and fails on the wrong key, as before)
  await assert.rejects(G.processResult({ actor: a, kind: "expr", key: "shy", r: "m3old0", rawPath: rawPic("shy.m3old0_raw.png", "cyan"), level: 2 }), (e) => e.code === "noKey" && e.permanent && !!e.userMessage);
});

// ================================================================= L1
await test("L1: the measured 2.5 figure stays at its measured size and follows ai-gen's size curve elsewhere (bughunt 6 TH-1)", () => {
  // the old rule (before ai-gen is loaded, or an older ai-gen): flat up to 2.4 MP, 1.9x at 4K
  OG.useOutputShape(null);
  assert.ok(Math.abs(GP.outputGrowth(2160, 3840) - 1.9) < 1e-9);
  // ai-gen's curve, as generate.mjs installs it when ai-gen's scripts load
  OG.useOutputShape(outputShape);
  const at = (w, h, q = "medium") => GP.calibrated(0.5, { model: "gpt-image-2.5-flare", quality: q, mode: "batch", width: w, height: h }).cost;
  assert.equal(at(944, 1680), GP.MEASURED_25.medium, "the measured size: unchanged");
  assert.equal(at(0, 0), GP.MEASURED_25.medium, "no size: flat");
  const outPart = GP.MEASURED_25_OUT.medium;
  for (const [w, h] of [[2000, 3000], [1024, 1536], [720, 1280], [2160, 3840]]) {
    // the output part scales exactly like ai-gen's own token table between the measured size and this one
    const tableGrowth = openaiOutputTokens("gpt-image-2.5-flare", "medium", w, h) / openaiOutputTokens("gpt-image-2.5-flare", "medium", 944, 1680);
    assert.ok(Math.abs(at(w, h) - (GP.MEASURED_25.medium - outPart + outPart * tableGrowth)) < 2e-5, `${w}x${h}: the output part grows by ai-gen's factor`);
  }
  // 2000x3000: the old rule priced ~1.55x the measured output, ai-gen's billed curve says ~2.3x
  assert.ok(GP.outputGrowth(2000, 3000) > 2.2, `growth ${GP.outputGrowth(2000, 3000)}`);
  const big = at(2000, 3000), huge = at(2160, 3840);
  assert.ok(big > GP.MEASURED_25.medium && huge > GP.MEASURED_25.medium); // (a long thin 4K picture is not dearer than 2000x3000 on that curve)
  assert.equal(GP.calibrated(0.5, { model: "gpt-image-2.5-flare", quality: "high", mode: "sync", width: 2160, height: 3840 }).cost, at(2160, 3840, "high") * 2);
  // depth maps (measured at 720x1280) and poses (1024x1536) use the same curve from their own measured size
  const d0 = measuredDepthCost(0, { model: "gpt-image-2.5-sunburst", quality: "low", refTokens: 1152, width: 720, height: 1280 }).cost;
  const d1 = measuredDepthCost(0, { model: "gpt-image-2.5-sunburst", quality: "low", refTokens: 1152, width: 1440, height: 2560 }).cost;
  const dOut = 106 * 15e-6;
  assert.ok(Math.abs((d1 - d0) - dOut * (outputShape(1440, 2560) / outputShape(720, 1280) - 1)) < 2e-6, "depth: output part by ai-gen's curve");
  assert.ok(Math.abs(pose26Cost("low") - POSE_MEASURED_26.low) < 1e-6, "pose: measured size unchanged");
  assert.ok(pose26Cost("low", { width: 2160, height: 3840 }) > pose26Cost("low"));
  // the workshop estimate passes the canvas size through
  stub();
  const est = G.estimateFor({ w: 2000, h: 3000 }, GP.planJobs({ keys: ["smile"] }), { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium", anchorQuality: "high", mode: "batch" });
  assert.ok(Math.abs(est.perExpression - big) < 1e-9, `perExpression ${est.perExpression}`);
});

// ================================================================= L2
await test("L2: 'Depth again' does not attach a map to a picture that changed while it was made", async () => {
  const a = makeActor();
  stub({ runDepth: async (o) => {
    a.flags[MODULE_ID].art = putExpression(a.flags[MODULE_ID].art, "sad", { img: `${SETDIR}/sad.n2.png`, keyed: `${SETDIR}/sad.n2_key.png`, raw: `${SETDIR}/sad.n2_raw.png`, depth: "", level: 2, at: 5000, anchorAt: 1000 });
    return { depthPath: `${o.path}.old_depth.png`, cost: 0.0134, model: "m" };
  } });
  await assert.rejects(G.regenerateDepth(a, "sad", { gen: { approved: 1 } }), (e) => e.code === "changed");
  assert.equal(setOf(a).items.sad.keyed, `${SETDIR}/sad.n2_key.png`); assert.equal(setOf(a).items.sad.depth, "", "the old picture's map is not on the new one");
  stub();
  assert.ok(await G.regenerateDepth(a, "sad", { gen: { approved: 1 } }), "unchanged picture: applied");
  assert.match(setOf(a).items.sad.depth, /sad\.n2_key\.png/);
});

// ================================================================= L3
await test("L3: a strip processing error that ai-gen retries is neither recorded nor announced; the final verdict once", async () => {
  const a = makeActor();
  stub();
  notes.length = 0;
  await assert.rejects(handler({ path: `${MODULE_ID}/strips/missing.l3_raw.png`, payload: { kind: "strip", actorUuid: a.uuid, r: "l3l3l3", crop: 0.44 }, cost: 0.01, batch: { id: "recL3" } }));
  assert.equal(notes.length, 0, "no message per attempt");
  assert.equal(normalizeArt(a.getFlag(MODULE_ID, "art")).vsStripGen?.error, undefined, "no 'failed' while a retry is pending");
  assert.equal(G.progress.get(a.uuid)?.get("strip"), undefined, "the tile goes back to 'in a batch'");
  await assert.rejects(handler({ path: `${MODULE_ID}/poses/missing.l3_raw.png`, payload: { kind: "pose", actorUuid: a.uuid, r: "l3l3l4", keyColor: "cyan" }, cost: 0.01, batch: { id: "recL3" } }));
  assert.equal(notes.length, 0);
  const it = (id, kind) => ({ id, meta: { apply: APPLY, payload: { kind, actorUuid: a.uuid } } });
  Hooks.callAll("aiImageGen.batchUpdate", { id: "recL3", status: "done", completedAt: Date.now(), items: [it("strip-1", "strip"), it("pose-1", "pose")], failed: [{ id: "strip-1", error: "x (gave up after 3 attempts)" }, { id: "pose-1", error: "y" }] });
  await tick(10);
  // the final verdict: ONE toast for the character (older ai-gen) naming the strip and the pose; nothing per kind
  const w = notes.filter(([lvl, m]) => lvl === "warn" && m.includes("BatchFailedActor"));
  assert.equal(w.length, 1);
  assert.ok(w[0][1].includes("Strip.Pick") && w[0][1].includes("Pose.Pick") && w[0][1].includes(a.name));
  assert.equal(notes.filter(([lvl]) => lvl === "error").length, 0);
  assert.equal(normalizeArt(a.getFlag(MODULE_ID, "art")).vsStripGen.error.code, "failed");
});

// ================================================================= L4
await test("L4: a replayed anchor result sends its expressions once; a replayed picture is not processed again; a paid map is reused", async () => {
  const a = makeActor({ exprs: [] });
  const seen = stub();
  imageBatches.length = 0;
  const raw = rawPic("anchor.l4l4l4_raw.png", "green");
  const payload = { kind: "anchor", actorUuid: a.uuid, r: "l4l4l4", setId: "wave1set", canvas: CANVAS, keyColor: "green", then: { items: [{ key: "smile", level: 2 }, { key: "sad", level: 2 }], quality: "medium", model: "gpt-image-2.5-flare", provider: "openai" } };
  await handler({ path: raw, payload, cost: 0.02, batch: { id: "recL4" } });
  const uploads = seen.uploads.length;
  await handler({ path: raw, payload, cost: 0.02, batch: { id: "recL4" } });   // ai-gen could not write its marker: runs again
  await tick(10);
  assert.equal(imageBatches.length, 1, "the expressions batch went out once");
  assert.deepEqual(imageBatches[0].items.map((i) => i.payload.key), ["smile", "sad"]);
  assert.equal(seen.uploads.length, uploads, "the replay uploaded nothing");
  assert.ok(Number.isFinite(setOf(a).anchor.thenAt));
  assert.equal(markAnchorThen(a.getFlag(MODULE_ID, "art"), raw, 1), null, "already marked");
  // depth Now inside the handler: the flag write fails after the paid map -> the retry reuses the map
  a.failUpdate = 1;
  const p2 = { kind: "expr", actorUuid: a.uuid, key: "smile", r: "l4exp1", level: 2, keyColor: "green", canvas: CANVAS, depthGen: { approved: 1, mode: "now" } };
  const raw2 = rawPic("smile.l4exp1_raw.png", "green");
  await assert.rejects(handler({ path: raw2, payload: p2, cost: 0.01, batch: { id: "recL4b" } }), /update refused/);
  assert.equal(seen.runs.length, 1);
  await handler({ path: raw2, payload: p2, cost: 0.01, batch: { id: "recL4b" } });
  assert.equal(seen.runs.length, 1, "the depth map was not paid again");
  assert.match(setOf(a).items.smile.depth, /smile\.l4exp1_key\.png/);
});

// ================================================================= L5
await test("L5: a paid Now picture whose rescue save also fails leaves the tile on 'failed', not 'generating'", async () => {
  const a = makeActor();
  stub({ saveBlob: async () => { throw new Error("upload refused"); } });
  generateImpl = async () => { throw Object.assign(new Error("save failed"), { candidates: [{ blob: new Blob(["x"]) }], cost: 0.02 }); };
  const r = await G.runNow(a, { anchor: false, items: [{ key: "angry", level: 2, prompt: "p" }] }, { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium" });
  generateImpl = null;
  assert.deepEqual(r.failed.map((f) => f.key), ["angry"]);
  assert.equal(G.progress.get(a.uuid).get("angry"), "failed");
});

// ================================================================= L6
await test("L6: the leaner chroma cutout gives bit-identical output (hashes taken from the old Float64 implementation)", () => {
  const hash = (r) => (r ? createHash("sha256").update(Buffer.from(r.rgba.buffer, r.rgba.byteOffset, r.rgba.byteLength)).update(JSON.stringify(r.stats)).digest("hex").slice(0, 16) : "null");
  const cases = [[160, 240, [0, 255, 255], "25f5a2ad58632590"], [97, 151, [255, 0, 255], "5d7297c82e70479c"], [128, 128, [0, 200, 0], "7d8e0ea2efaad579"]];
  for (const [w, h, key, want] of cases) assert.equal(hash(chromaCutout(synth(w, h, key), w, h, { key })), want, `${w}x${h}`);
  assert.equal(chromaCutout(synth(64, 64, [0, 255, 255]), 64, 64, { key: [255, 0, 255] }), null, "wrong key: null as before");
});

// ================================================================= measured cost corrections (2026-11-24/25)
await test("costs: generative depth 2.5 Sunburst low via Batch = measured $0.0067 at 720x1280 (table said $0.0156); scales with the references", async () => {
  const c = measuredDepthCost(0.0156, { model: "gpt-image-2.5-sunburst", quality: "low", mode: "batch", refTokens: 1152, width: 720, height: 1280 });
  assert.equal(c.source, "measured"); assert.ok(Math.abs(c.cost - 0.0067) < 0.0002, `${c.cost}`);
  assert.ok(Math.abs(measuredDepthCost(0.0236, { model: "gpt-image-2.6-sunburst", quality: "low", mode: "sync", refTokens: 1152, width: 720, height: 1280 }).cost - 0.0236) < 0.0002, "2.6 sync measured");
  assert.ok(measuredDepthCost(0, { model: "gpt-image-2.5-sunburst", quality: "low", refTokens: 2000 }).cost > c.cost, "bigger references cost more");
  assert.deepEqual(measuredDepthCost(0.02, { model: "gpt-image-2.5-sunburst", quality: "low", source: "learned", refTokens: 1152 }), { cost: 0.02, source: "learned" });
  assert.equal(measuredDepthCost(0.02, { model: "gpt-image-2.5-sunburst", quality: "medium", refTokens: 1152 }).cost, 0.02, "unmeasured quality: ai-gen's");
  // the workshop figure, the batch submit check and the sync per-map question agree
  const tablePer = estimateBatchCost("openai", "gpt-image-2.5-sunburst", [{ refs: [1, 2], width: 720, height: 1280, quality: "low" }]);
  stub({ per: tablePer });
  const e = await G.estimateGenDepth({ w: 720, h: 1280 }, "batch");
  assert.ok(e.ok && Math.abs(e.perMap - 0.0067) < 0.0003, `perMap ${e.perMap} (table ${tablePer})`);
  const a = makeActor();
  const seen = stub({ per: tablePer });
  const r = await G.submitDepthBatch(a, ["sad"], { approved: e.perMap });
  assert.equal(seen.submits.length, 1, `sent within the approval (${r.skipped.map((s) => s.error)})`);
  // sync: ai-gen asks with its table guess; the approved measured figure must still answer yes
  const syncApproved = (await G.estimateGenDepth({ w: 720, h: 1280 }, "now")).perMap;
  const asked = G.calibratedDepthEstimate({ usd: tablePer * 2, source: "table", model: "gpt-image-2.5-sunburst", quality: "low", refTokens: 1152, size: { width: 720, height: 1280 } });
  assert.ok(asked.usd <= syncApproved * 1.5 + 0.005 && Math.abs(asked.usd - 0.0134) < 0.0004, `${asked.usd} vs ${syncApproved}`);
});

await test("costs: intro pose 2.6 Sunburst 1024x1536, 1 reference, sync = measured low $0.0327 / medium $0.0463; a reference sheet adds its tokens", () => {
  assert.equal(pose26Cost("low"), POSE_MEASURED_26.low); assert.equal(pose26Cost("medium"), POSE_MEASURED_26.medium);
  assert.ok(pose26Cost("low", { refs: 2 }) > pose26Cost("low") && pose26Cost("low", { refs: 2 }) < 0.04);
  assert.ok(pose26Cost("low", { width: 2160, height: 3840 }) > pose26Cost("low"), "grows above 2.4 MP");
  assert.equal(pose26Cost("high"), null, "unmeasured quality");
  assert.deepEqual(poseCost(0.038, { model: "gpt-image-2.6-sunburst", quality: "low", mode: "sync", source: "table" }), { cost: 0.0327, source: "measured" });
  assert.deepEqual(poseCost(0.038, { model: "gpt-image-2.6-sunburst", quality: "high", mode: "sync", source: "table" }), { cost: 0.038, source: "table" });
  assert.deepEqual(poseCost(0.03, { model: "gpt-image-2.6-sunburst", quality: "low", source: "learned" }), { cost: 0.03, source: "learned" });
  stub();
  const e = G.estimatePose({ provider: "openai", model: "gpt-image-2.6-sunburst", quality: "medium", mode: "batch" }, 1);
  assert.equal(e.mode, "now", "2.6 has no Batch API");
  assert.equal(e.cost, 0.0463);
});

console.log(`${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
process.exit();   // startPolling / depth queue timers
