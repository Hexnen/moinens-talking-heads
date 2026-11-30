// ai-gen UX phase 4.2 (adversary TH #1 and #4): Talking Heads under ai-gen's plan runner. The readiness columns' run()
// puts the batch parts of several characters into ONE partia per column + model (all anchors together ...); a batch
// anchor carries the strip / pose that must be made from it (then.strip / then.pose, sent when the anchor arrives, once);
// the depth maps of several characters of one finished batch go out as one depth partia; the expressions cell counts
// only what the recipe asks for. The harness is test-expr-wave1.mjs's (Foundry, canvas and ai-gen stubbed).
// NO network, NO key. Run from the module folder: node dev/test-expr-cast.mjs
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

const R = await import("../scripts/expr/readiness.mjs");
const { exprCell } = await import("../scripts/expr/readiness-status.mjs");
const { GENERATED_KEYS } = await import("../scripts/expr/catalog.mjs");
const { TH_ID } = await import("../scripts/expr/recipe.mjs");
const cols = new Map();
await R.registerReadiness({ readiness: { version: 1, register: (c) => cols.set(c.key, c) } }, { prefs: () => ({}), openWorkshop() {} });
assert.ok(cols.has("anchor") && cols.has("strip"), "columns registered");

const PREFS = { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium", anchorQuality: "high", mode: "batch", depthEngine: "browser",
  keyColor: "green", cap: 5, stripProvider: "openai", stripModel: "gpt-image-2.5-flare", stripQuality: "medium",
  poseProvider: "openai", poseModel: "gpt-image-2.5-flare", poseQuality: "medium" };
// every picture our flows wrote can be read back (the processed anchor is the strip's reference)
const baseFetch = globalThis.fetch;
globalThis.fetch = async (url) => {
  const p = String(url).replace(/^\//, "");
  if (!images.has(p) && p.startsWith(`${MODULE_ID}/`)) images.set(p, { w: CANVAS.w, h: CANVAS.h, key: "green" });
  return baseFetch(url);
};
function castActor(opts) {
  const a = makeActor(opts);
  images.set(a.img, { w: CANVAS.w, h: CANVAS.h, key: "cyan" });
  images.set(`${SETDIR}/anchor.a1.png`, { w: CANVAS.w, h: CANVAS.h, key: "cyan" });
  return a;
}
const spec = (a, column, extra = {}) => ({ id: `${a.id}:${column}`, actorUuid: a.uuid, column, est: { cost: 0.01 }, params: { prefs: { ...PREFS }, ...extra } });

await test("run(): the anchors of three characters go out as ONE partia, their expressions as another, strips as a third", async () => {
  stub();
  imageBatches.length = 0;
  const [a, b, c] = [castActor({ exprs: [] }), castActor({ exprs: [] }), castActor({ exprs: [] })];
  let r = await cols.get("anchor").run([a, b, c].map((x) => spec(x, "anchor")));
  assert.deepEqual(r.failed, []);
  assert.deepEqual(r.ok.sort(), [a, b, c].map((x) => `${x.id}:anchor`).sort());
  assert.equal(imageBatches.length, 1, "one partia");
  assert.equal(imageBatches[0].quality, "high", "the anchor quality");
  assert.deepEqual(imageBatches[0].items.map((i) => i.payload.actorUuid), [a.uuid, b.uuid, c.uuid]);
  assert.ok(imageBatches[0].items.every((i) => i.payload.kind === "anchor" && i.payload.then === null), "the plan chains the stages itself");
  r = await cols.get("expressions").run([a, b].map((x) => spec(x, "expressions", { keys: ["smile", "sad"], levels: { smile: 2, sad: 2 } })));
  assert.deepEqual(r.failed, []);
  assert.equal(imageBatches.length, 2);
  assert.deepEqual(imageBatches[1].items.map((i) => `${i.payload.actorUuid}/${i.payload.key}`), [`${a.uuid}/smile`, `${a.uuid}/sad`, `${b.uuid}/smile`, `${b.uuid}/sad`]);
  assert.equal(imageBatches[1].quality, "medium");
  r = await cols.get("strip").run([a, b, c].map((x) => spec(x, "strip")));
  assert.deepEqual(r.failed, []);
  assert.equal(imageBatches.length, 3);
  assert.deepEqual(imageBatches[2].items.map((i) => i.payload.kind), ["strip", "strip", "strip"]);
  assert.ok(imageBatches[2].items.every((i) => i.payload.ref === "anchor"), "made from the anchor");
});

await test("run(): a refused partia fails every spec in it with the ai-gen code (slots / limit); the cap still applies per character", async () => {
  stub();
  const [a, b] = [castActor({ exprs: [] }), castActor({ exprs: [] })];
  const orig = aigenApi.submitImageBatch;
  aigenApi.submitImageBatch = async () => { throw Object.assign(new Error("all partia slots busy"), { code: "slots" }); };
  let r = await cols.get("anchor").run([a, b].map((x) => spec(x, "anchor")));
  assert.deepEqual(r.ok, []);
  assert.deepEqual(r.failed.map((f) => [f.id, f.code]), [[`${a.id}:anchor`, "slots"], [`${b.id}:anchor`, "slots"]]);
  aigenApi.submitImageBatch = async () => { throw Object.assign(new Error("over the limit"), { aiimgLimit: true }); };
  r = await cols.get("anchor").run([spec(a, "anchor")]);
  assert.equal(r.failed[0].code, "limit");
  aigenApi.submitImageBatch = orig;
  imageBatches.length = 0;
  const big = { ...spec(b, "strip"), est: { cost: 9 } };
  r = await cols.get("strip").run([spec(a, "strip"), big]);
  assert.deepEqual(r.ok, [`${a.id}:strip`]);
  assert.equal(r.failed[0].id, `${b.id}:strip`);
  assert.equal(imageBatches.length, 1); assert.equal(imageBatches[0].items.length, 1);
});

const THEN = {
  strip: { opts: { provider: "openai", model: "gpt-image-2.5-flare", quality: "low", mode: "batch" }, mode: "batch" },
  pose: { opts: { provider: "openai", model: "gpt-image-2.5-flare", quality: "medium", mode: "batch", keyColor: "green" }, mode: "batch" }
};

await test("#4: a workshop batch anchor carries strip + pose; they go out from the NEW anchor when it arrives, once", async () => {
  const a = castActor({ exprs: [] });
  const seen = stub();
  imageBatches.length = 0;
  const item = await G.anchorBatchItem(a, { anchor: true, items: [], anchorPrompt: "p" }, { ...PREFS, thenParts: THEN });
  assert.deepEqual(item.payload.then.items, []);
  assert.deepEqual([item.payload.then.strip.mode, item.payload.then.strip.opts.quality, item.payload.then.pose.opts.keyColor], ["batch", "low", "green"]);
  assert.ok(JSON.parse(JSON.stringify(item.payload)).then.pose, "JSON-safe (it lives in the batch record)");
  // while the record is pending, the board / workshop know the strip and pose wait for it
  batchList.length = 0;
  batchList.push({ id: "recT4", status: "pending", items: [{ id: item.id, meta: { apply: APPLY, payload: item.payload } }] });
  assert.deepEqual(G.pendingBatches(a.uuid)[0].then, ["strip", "pose"]);
  batchList.length = 0;
  // the anchor arrives: processed, then strip and pose are submitted from it
  const raw = rawPic("anchor.t4t4t4_raw.png", "green");
  const payload = { ...item.payload, r: "t4t4t4", canvas: CANVAS };
  await handler({ path: raw, payload, cost: 0.02, batch: { id: "recT4" } });
  await until(() => imageBatches.length >= 2);
  assert.equal(imageBatches.length, 2, "strip and pose");
  assert.deepEqual(imageBatches.map((b) => b.items[0].payload.kind).sort(), ["pose", "strip"]);
  const strip = imageBatches.find((b) => b.items[0].payload.kind === "strip");
  assert.equal(strip.quality, "low"); assert.equal(strip.items[0].payload.ref, "anchor");
  assert.equal(setOf(a).anchor.raw, raw, "the strip's reference is the new anchor");
  // a replay of the same result sends nothing again
  await handler({ path: raw, payload, cost: 0.02, batch: { id: "recT4" } });
  await tick(20);
  assert.equal(imageBatches.length, 2, "sent once");
  assert.ok(seen.uploads.length > 0);
});

await test("#4: an anchor that is no longer the current one sends no strip / pose and says so", async () => {
  const a = castActor({ exprs: [] });
  stub();
  imageBatches.length = 0; notes.length = 0;
  const item = await G.anchorBatchItem(a, { anchor: true, items: [], anchorPrompt: "p" }, { ...PREFS, thenParts: { strip: THEN.strip } });
  const raw1 = rawPic("anchor.t5aaaa_raw.png", "green");
  await handler({ path: raw1, payload: { ...item.payload, r: "t5aaaa", canvas: CANVAS, then: null }, cost: 0.02, batch: { id: "recT5" } });
  // another anchor is written in between (a parallel run)
  const art = normalizeArt(a.getFlag(MODULE_ID, "art"));
  art.sets[SET].anchor.raw = `${SETDIR}/anchor.other_raw.png`;
  await a.update({ [`flags.${MODULE_ID}.art`]: art });
  const orig = a.update;
  a.update = async (ch) => { await orig(ch); const an = a.flags[MODULE_ID].art?.sets?.[SET]?.anchor; if (an) an.raw = `${SETDIR}/anchor.other_raw.png`; };
  await handler({ path: raw1, payload: { ...item.payload, r: "t5aaaa", canvas: CANVAS }, cost: 0.02, batch: { id: "recT5" } });
  a.update = orig;
  await tick(20);
  assert.equal(imageBatches.length, 0, "nothing sent from an anchor that is not the current one");
  assert.ok(notes.some(([lvl, m]) => lvl === "error" && m.includes("ThenAnchorReplaced") && m.includes("Strip.Pick")), "told, naming the strip");
});

await test("depth: two characters of one finished batch -> ONE depth partia; one over its approval is left out alone", async () => {
  const [a, b] = [castActor(), castActor()];
  files.add("worlds/w/portraits/hero_depth.webp");
  const seen = stub();
  const r = await G.submitDepthBatchCast([{ actor: a, keys: ["sad", "laugh"], approved: 0.02 }, { actor: b, keys: ["sad"], approved: 0.02 }]);
  assert.equal(seen.submits.length, 1, "one depth partia");
  assert.deepEqual(seen.submits[0].items.map((i) => `${i.payload.actorUuid}/${i.payload.key}`), [`${a.uuid}/sad`, `${a.uuid}/laugh`, `${b.uuid}/sad`]);
  assert.deepEqual(r.byActor.get(a.uuid), ["sad", "laugh"]); assert.deepEqual(r.byActor.get(b.uuid), ["sad"]);
  const s2 = stub({ per: 0.05, source: "learned" });
  const r2 = await G.submitDepthBatchCast([{ actor: a, keys: ["sad"], approved: 0.1 }, { actor: b, keys: ["sad"], approved: 0.01 }]);
  assert.equal(s2.submits.length, 1);
  assert.deepEqual(s2.submits[0].items.map((i) => i.payload.actorUuid), [a.uuid]);
  assert.deepEqual(r2.skipped.map((x) => [x.actorUuid, x.error]), [[b.uuid, "notApproved"]]);
  // the old single-actor wrapper keeps its shape
  stub();
  const r3 = await G.submitDepthBatch(a, ["sad", "nope"], { approved: 0.02 });
  assert.deepEqual(r3.keys, ["sad"]); assert.deepEqual(r3.skipped, [{ key: "nope", error: "noKeyed" }]);
});

await test("depth queue: maps owed by two characters of one batch flush as ONE partia", async () => {
  const [a, b] = [castActor({ exprs: [] }), castActor({ exprs: [] })];
  const seen = stub();
  const dg = { approved: 1, mode: "batch" };
  for (const [x, r] of [[a, "q1q1q1"], [b, "q2q2q2"]]) {
    const raw = rawPic(`smile.${r}_raw.png`, "green");
    await handler({ path: raw, payload: { kind: "expr", actorUuid: x.uuid, key: "smile", r, level: 2, keyColor: "green", canvas: CANVAS, depthGen: dg }, cost: 0.01, batch: { id: "recQ" } });
  }
  assert.ok(setOf(a).items.smile && setOf(b).items.smile, "both pictures in");
  await G.flushDepthQueue("recQ");
  assert.equal(seen.submits.length, 1, "one depth partia for both characters");
  assert.deepEqual(seen.submits[0].items.map((i) => i.payload.actorUuid).sort(), [a.uuid, b.uuid].sort());
});

await test("expressions cell counts only what the recipe asks for (2/2, not 2/8); none / Własny = the whole catalogue", () => {
  assert.deepEqual(R.wantedKeys(null), [...GENERATED_KEYS]);
  assert.equal(R.wantedKeys({ id: "custom" }).length, GENERATED_KEYS.length);
  const levels = Object.fromEntries(GENERATED_KEYS.map((k) => [k, ["sad", "laugh"].includes(k) ? 2 : 0]));
  const recipe = { id: "r1", assets: { expressions: { on: true } }, options: { [TH_ID]: { levels } } };
  assert.deepEqual(R.wantedKeys(recipe), GENERATED_KEYS.filter((k) => ["sad", "laugh"].includes(k)));
  const a = castActor({ exprs: ["sad", "laugh"] });
  const st = cols.get("expressions").status(a, { recipe });
  assert.equal(st.detail, "2/2"); assert.equal(st.state, "ready");
  const all = cols.get("expressions").status(a, {});
  assert.equal(all.detail, `2/${GENERATED_KEYS.length}`); assert.equal(all.state, "missing");
  assert.equal(exprCell(normalizeArt(a.getFlag(MODULE_ID, "art")), { keys: R.wantedKeys(recipe) }).detail, "2/2");
});

console.log(`${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
process.exit();   // startPolling / depth queue timers
