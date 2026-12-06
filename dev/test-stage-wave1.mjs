// Wave-1 stage fixes (dev/reviews/wave1-stage.md "Fixes (wave 1)"): the pure helpers of stage.mjs, the writer hand-over,
// the depth renderers' context loss / reduced motion / hidden stage / retry / pruning, the post-layout ticker.
// Run from the module folder: node dev/test-stage-wave1.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";
import fs from "node:fs";

let passed = 0;
const queue = [];
const test = (name, fn) => queue.push([name, fn]);

/* ---------------- minimal DOM / Foundry fakes ---------------- */
class ClassList {
  constructor() { this.s = new Set(); }
  add(...c) { c.forEach((x) => this.s.add(x)); } remove(...c) { c.forEach((x) => this.s.delete(x)); }
  contains(c) { return this.s.has(c); } toggle(c, on = !this.s.has(c)) { if (on) this.s.add(c); else this.s.delete(c); return on; }
}
class El {
  constructor(tag = "div") { this.tagName = tag.toUpperCase(); this.classList = new ClassList(); this.style = {}; this.children = []; this.listeners = {}; this.parent = null; this.isConnected = true; this.width = 0; this.height = 0; }
  append(...c) { for (const x of c) { x.parent = this; this.children.push(x); } }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  dispatch(t, ev = {}) { const e = { type: t, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, ...ev }; for (const f of this.listeners[t] ?? []) f(e); return e; }
  closest(sel) { let x = this; while (x) { if (x.matches?.(sel)) return x; x = x.parent; } return null; }
  getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }; }
}
let rafQ = [];
globalThis.requestAnimationFrame = (f) => { rafQ.push(f); return rafQ.length; };
globalThis.cancelAnimationFrame = () => {};
const runRaf = (t = 16) => { const q = rafQ; rafQ = []; q.forEach((f) => f(t)); };
let roInstances = [];
globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; this.els = []; roInstances.push(this); } observe(el) { this.els.push(el); } fire() { this.cb([]); } };
const winListeners = {};
globalThis.window = { addEventListener: (t, f) => (winListeners[t] ??= []).push(f), devicePixelRatio: 1, innerWidth: 800, innerHeight: 600 };
globalThis.document = { hidden: false, addEventListener() {}, createElement: (t) => (t === "canvas" ? fakeCanvas() : new El(t)) };
let reduced = false;
globalThis.game = { settings: { get: (m, k) => (k === "reducedMotion" ? reduced : false) }, user: { id: "me" }, users: null, i18n: { localize: (k) => k } };
globalThis.matchMedia = () => ({ matches: false });
globalThis.getComputedStyle = () => ({ opacity: "1" });

// a WebGL2 stub: every call works, returns a dummy object (shader / program checks pass)
let ctxLost = false;
const glCalls = [];
function fakeGl() {
  return new Proxy({}, { get: (_t, k) => {
    if (k === "isContextLost") return () => ctxLost;
    if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
    if (typeof k === "symbol") return undefined;
    return (...a) => { glCalls.push(k); return {}; };
  } });
}
function fakeCanvas() { const c = new El("canvas"); c.getContext = () => fakeGl(); return c; }

const { imageSize, alphaFacts, prunable, reconcileOrder, escapeElsewhere, errKey } = await import("../scripts/stage.mjs");
const { retryDue, RETRY_MS } = await import("../scripts/constants.mjs");
const { DepthView, PostLayoutTicker, stageHidden } = await import("../scripts/depth-view.mjs");
const { AigenDepthView } = await import("../scripts/depth-aigen.mjs");

/* ---------------- P1: probe size from the header, alpha facts ---------------- */
test("imageSize reads PNG / WebP (VP8, VP8L, VP8X) / GIF headers; JPEG and EXIF-carrying files go to a full decode", () => {
  const f = (n) => new Uint8Array(fs.readFileSync(new URL(`./fixtures/probe/${n}`, import.meta.url)));
  assert.deepEqual(imageSize(f("a.png")), { w: 37, h: 61 });
  assert.deepEqual(imageSize(f("b.png")), { w: 41, h: 73 });
  assert.deepEqual(imageSize(f("lossy.webp")), { w: 37, h: 61 });
  assert.deepEqual(imageSize(f("lossless.webp")), { w: 37, h: 61 });
  assert.deepEqual(imageSize(f("alpha.webp")), { w: 41, h: 73 });
  assert.deepEqual(imageSize(f("big.webp")), { w: 5000, h: 3001 });
  assert.deepEqual(imageSize(f("c.gif")), { w: 37, h: 61 });
  assert.equal(imageSize(f("d.jpg")), null, "JPEG: full decode (EXIF orientation)");
  assert.equal(imageSize(f("exif.webp")), null, "WebP with EXIF: full decode");
  assert.equal(imageSize(f("exif.png")), null, "PNG with eXIf: full decode");
  assert.equal(imageSize(new Uint8Array(10)), null);
  assert.equal(imageSize(new Uint8Array(64)), null);
});

test("alphaFacts: first opaque row (alpha > 32) and cutout vs full frame (> 5% clear = cutout), like the old probe", () => {
  const w = 10, h = 20, a = new Uint8Array(w * h);
  for (let y = 5; y < h; y++) for (let x = 0; x < w; x++) a[y * w + x] = 255;
  assert.deepEqual(alphaFacts(a, w, h), { headTop: 5 / 20, frame: false });
  a.fill(255);
  assert.deepEqual(alphaFacts(a, w, h), { headTop: 0, frame: true });
  a[0] = 20; // 20 < 32: not "opaque" for the head row, but not "clear" (< 10) either
  assert.equal(alphaFacts(a, w, h).headTop, 0, "row 0 still has other opaque pixels");
});

/* ---------------- L7: per-path caches ---------------- */
test("prunable: nothing below the cap; above it every key not in use", () => {
  assert.deepEqual(prunable(["a", "b"], [], 2), []);
  assert.deepEqual(prunable(["a", "b", "c", "d"], ["b", "d"], 3), ["a", "c"]);
  assert.deepEqual(prunable(new Set(["a", "b", "c"]), new Set(["a", "b", "c"]), 1), []);
});

/* ---------------- M2: a drag's order follows the stage ---------------- */
test("reconcileOrder: ids that left are dropped, new ones come in at their state index, the drag's arrangement stays", () => {
  assert.deepEqual(reconcileOrder(["b", "a", "c"], ["a", "b", "c"]), ["b", "a", "c"]);
  assert.deepEqual(reconcileOrder(["b", "x", "a", "c"], ["a", "b", "c"]), ["b", "a", "c"], "x left the stage during the drag");
  assert.deepEqual(reconcileOrder(["b", "a"], ["a", "b", "n"]), ["b", "a", "n"]);
  assert.deepEqual(reconcileOrder(["b", "a"], ["n", "a", "b"]), ["n", "b", "a"], "a new bust keeps its slot (index 0)");
  assert.deepEqual(reconcileOrder([], ["a"]), ["a"]);
});

/* ---------------- L9: Escape meant for a field / a window ---------------- */
test("escapeElsewhere: fields, contenteditable and application windows keep their Escape; the canvas / body do not", () => {
  const mk = (tag, cls = [], parent = null) => { const e = new El(tag); cls.forEach((c) => e.classList.add(c)); e.parent = parent;
    e.matches = (sel) => sel.split(",").some((s) => { s = s.trim(); return s === "dialog" ? e.tagName === "DIALOG" : s.startsWith(".") && e.classList.contains(s.slice(1)); }); return e; };
  const app = mk("section", ["application"]);
  assert.equal(escapeElsewhere(mk("input")), true);
  assert.equal(escapeElsewhere(mk("textarea")), true);
  assert.equal(escapeElsewhere(Object.assign(mk("div"), { isContentEditable: true })), true);
  assert.equal(escapeElsewhere(mk("button", [], app)), true, "inside a window");
  assert.equal(escapeElsewhere(mk("dialog")), true);
  assert.equal(escapeElsewhere(mk("body")), false);
  assert.equal(escapeElsewhere(mk("canvas")), false);
  assert.equal(escapeElsewhere(null), false);
});

/* ---------------- L6: error codes are localized ---------------- */
test("errKey: known codes map to MTH.Err.Code.<code>, anything else to .other (never the raw code); keys exist in en + pl", () => {
  assert.equal(errKey(new Error("notOwner")), "MTH.Err.Code.notOwner");
  assert.equal(errKey(new Error("noWriter")), "MTH.Err.Code.noWriter");
  assert.equal(errKey(new Error("TypeError: x is undefined")), "MTH.Err.Code.other");
  assert.equal(errKey(null), "MTH.Err.Code.other");
  for (const lang of ["en", "pl"]) {
    const j = JSON.parse(fs.readFileSync(new URL(`../lang/${lang}.json`, import.meta.url), "utf8"));
    for (const c of ["notOwner", "notPermitted", "noWriter", "notWriter", "noEntry", "noActor", "noSet", "noKey", "other"]) assert.ok(j[`MTH.Err.Code.${c}`], `${lang} MTH.Err.Code.${c}`);
    assert.ok(j["MTH.Stage.Label"], `${lang} MTH.Stage.Label`);
  }
});

/* ---------------- L3: failed loads retried after a back-off ---------------- */
test("retryDue: only error records, only after RETRY_MS", () => {
  assert.equal(retryDue({ status: "error", failedAt: 1000 }, 1000 + RETRY_MS - 1), false);
  assert.equal(retryDue({ status: "error", failedAt: 1000 }, 1000 + RETRY_MS), true);
  assert.equal(retryDue({ status: "loading" }, 1e12), false);
  assert.equal(retryDue({ status: "ready" }, 1e12), false);
  assert.equal(retryDue(undefined, 1e12), false);
});

/* ---------------- P3: draw after layout ---------------- */
test("PostLayoutTicker: the draw runs in the ResizeObserver callback; a missed callback is drawn by the next request", () => {
  roInstances = [];
  const parent = new El(), drawn = [];
  const t = new PostLayoutTicker(parent, (...a) => drawn.push(a));
  const ro = roInstances[0];
  assert.equal(parent.children[0].className, "mth-depth-tick");
  t.request(1); assert.deepEqual(drawn, [], "not inside rAF");
  assert.equal(t.el.style.width, "2px", "the sentinel is resized");
  ro.fire(); assert.deepEqual(drawn, [[1]]);
  ro.fire(); assert.deepEqual(drawn, [[1]], "nothing pending: no second draw");
  t.request(2); t.request(3); assert.deepEqual(drawn, [[1], [2]], "the missed one first");
  assert.equal(t.el.style.width, "2px");
  t.cancel(); ro.fire(); assert.deepEqual(drawn, [[1], [2]], "cancelled");
});

/* ---------------- built-in DepthView: M1 context loss, M3 reduced motion, L1 hidden stage, L3 retry, L7 pruning ---------------- */
const depthNode = (id) => { const el = new El(); el.dataset = { entry: id }; const img = new El("img"); return { el, img, entry: { id, img: `${id}.webp`, depth: `${id}-d.webp` }, look: { img: `${id}.webp`, depth: `${id}-d.webp` }, phase: 0, order: 0 }; };

test("DepthView: context loss is prevented, textures dropped without freeing, busts go flat, nothing loads; restore rebuilds", () => {
  ctxLost = false;
  const stage = new El(); const nodes = new Map([["a", depthNode("a")]]);
  nodes.get("a").el.classList.add("depth-live");
  const v = DepthView.create(stage, () => nodes);
  assert.ok(v, "created on the stub");
  v.tex.set("c:a.webp", { status: "ready", tex: {} }, 10);
  const canvas = stage.children.find((c) => c.tagName === "CANVAS");
  ctxLost = true;
  const ev = canvas.dispatch("webglcontextlost");
  assert.equal(ev.defaultPrevented, true, "preventDefault: the browser may restore it");
  assert.equal(v.lost, true);
  assert.equal(v.tex.size, 0);
  assert.equal(nodes.get("a").el.classList.contains("depth-live"), false, "flat <img> back");
  assert.equal(v.texture("c:a.webp", "a.webp"), null);
  assert.equal(v.tex.size, 0, "no load started on a lost context");
  rafQ = []; v.wake(); assert.equal(rafQ.length, 0, "no loop while lost");
  const before = glCalls.filter((k) => k === "createProgram").length;
  ctxLost = false;
  canvas.dispatch("webglcontextrestored");
  assert.equal(v.lost, false);
  assert.equal(glCalls.filter((k) => k === "createProgram").length, before + 1, "program rebuilt on the restored context");
  assert.equal(rafQ.length, 1, "woken after the restore");
  rafQ = [];
});

test("DepthView: reduced motion draws one frame per wake (no loop), a hidden stage stops the loop, left busts' look state is pruned", () => {
  ctxLost = false; roInstances = [];
  const stage = new El(); const nodes = new Map([["a", depthNode("a")]]);
  const v = DepthView.create(stage, () => nodes);
  let draws = 0; v.draw = () => { draws++; };
  const ro = roInstances.at(-1);
  rafQ = []; v.wake(); runRaf(); ro.fire();
  assert.equal(draws, 1); assert.equal(rafQ.length, 1, "normal motion: the loop continues");
  rafQ = []; v.raf = 0;
  reduced = true; v.wake(); runRaf(); ro.fire();
  assert.equal(draws, 2); assert.equal(rafQ.length, 0, "reduced motion: no next frame");
  reduced = false;
  stage.classList.add("is-hidden"); v.raf = 0; v.wake(); runRaf(); ro.fire();
  assert.equal(draws, 2, "hidden stage: no draw"); assert.equal(rafQ.length, 0, "and no loop");
  assert.equal(stageHidden(stage), true);
  stage.classList.remove("is-hidden");
  v.looks.set("gone", { x: 0, y: 0 }); v.looks.set("a", { x: 0, y: 0 });
  v.raf = 0; v.wake(); runRaf(); ro.fire(); rafQ = [];
  assert.deepEqual([...v.looks.keys()], ["a"], "look state of a bust that left is dropped");
});

test("DepthView: a failed texture is retried after the back-off, not before; failed() tells the preloader", () => {
  ctxLost = false;
  const stage = new El(); const v = DepthView.create(stage, () => new Map());
  const t0 = performance.now();
  v.tex.set("c:x.webp", { status: "error", failedAt: t0 }, 0);
  v.tex.set("d:x-d.webp|x.webp", { status: "ready", tex: {} }, 0);
  assert.equal(v.failed({ img: "x.webp", depth: "x-d.webp" }), true);
  assert.equal(v.texture("c:x.webp", "x.webp"), null);
  assert.equal(v.tex.peek("c:x.webp").status, "error", "within the back-off: stays failed");
  v.tex.peek("c:x.webp").failedAt = t0 - RETRY_MS - 1;
  globalThis.Image = class { set src(_v) { /* never loads */ } };
  v.texture("c:x.webp", "x.webp");
  assert.equal(v.tex.peek("c:x.webp").status, "loading", "after the back-off: a new load");
});

/* ---------------- AigenDepthView (ai-gen's renderer stubbed) ---------------- */
function aigenLib() {
  const r = { gl: fakeGl(), lost: false, images: new Map(), depths: new Map(), maxTextureSize: 4096, draw() {}, setImage() {}, setDepth() {}, dropImage() {}, dropDepth() {} };
  return { r, lib: {
    GL: { ParallaxRenderer: { create: () => r } },
    CORE: { viewDefaults: () => ({ on: {}, strength: 1, focus: 0.5 }), offsetFor: () => ({}), overscanFor: () => 0, stepsFor: () => 8 },
    PC: { createMotion: () => ({ look: { x: 0, y: 0 } }), stepMotion: () => { aigenSteps++; }, pointerTarget: () => ({ x: 0, y: 0, k: 1 }), cropForLook: () => ({}), effectAmount: () => 0, portraitTextureSide: () => 2048 },
    FX: { FX_KEYS: [], fxSettingKey: () => "", FX_DEVICE_OFF_KEY: "", effectiveFx: () => ({}), normalizeFx: () => ({}), FX_DEFAULTS: { portrait: {} }, breathLook: () => ({ x: 0, y: 0 }), LIGHT: { rimGain: 1, relief: 1 } },
    L: {}, P: { portraitFx: () => ({}) }
  } };
}
let aigenSteps = 0;

test("AigenDepthView: the pointer wakes the loop only while a depth bust is drawn, never with reduced motion", () => {
  roInstances = [];
  const stage = new El(); const nodes = new Map();
  const { lib } = aigenLib();
  delete winListeners.pointermove;
  const v = new AigenDepthView(stage, () => nodes, lib);
  const move = () => winListeners.pointermove.forEach((f) => f({ clientX: 10, clientY: 10 }));
  rafQ = []; move(); assert.equal(rafQ.length, 0, "empty stage: asleep");
  nodes.set("a", depthNode("a"));
  v.wake(); runRaf(); // a frame sees the bust: active
  assert.equal(v.active, true);
  v.raf = 0; rafQ = []; move(); assert.equal(rafQ.length, 1, "a depth bust on stage: the pointer wakes it");
  v.raf = 0; rafQ = []; reduced = true; move(); assert.equal(rafQ.length, 0, "reduced motion: no pointer follow");
  reduced = false; nodes.clear(); v.raf = 0; v.wake(); runRaf(); rafQ = [];
  assert.equal(v.active, false);
  move(); assert.equal(rafQ.length, 0, "stage emptied: asleep again");
});

test("AigenDepthView: reduced motion leaves the springs alone (static parallax); spring state of busts that left is pruned", () => {
  roInstances = [];
  const stage = new El(); const n = depthNode("a"); n.look = { img: "a.webp", depth: "a-d.webp" };
  const nodes = new Map([["a", n]]);
  const { lib } = aigenLib();
  const v = new AigenDepthView(stage, () => nodes, lib);
  v.asset = () => ({ imgKey: "i", depKey: "d", w: 100, h: 200 });
  aigenSteps = 0; reduced = true;
  v.draw([...nodes.entries()], 0.016);
  assert.equal(aigenSteps, 0, "no stepMotion");
  assert.deepEqual(v.motions.get("a").look, { x: 0, y: 0 });
  reduced = false;
  v.draw([...nodes.entries()], 0.016);
  assert.equal(aigenSteps, 1);
  v.motions.set("gone", {});
  rafQ = []; v.raf = 0; v.wake(); runRaf(); rafQ = [];
  assert.equal(v.motions.has("gone"), false);
});

test("AigenDepthView: a cutout is drawn with open edges (no zoom, a margin of the shift round its box: owner 2026-12-06, hair cut at the top); a full-frame picture keeps the zoomed crop; an older ai-gen too", () => {
  const stage = new El(); const n = depthNode("a"); const nodes = new Map([["a", n]]);
  const run = ({ openEdges, frame, flip = false }) => {
    const { r, lib } = aigenLib();
    const draws = [];
    r.draw = (panels, u) => draws.push({ panel: panels[0], u, rect: u.rectFor(panels[0]) });
    lib.GL.ParallaxRenderer.openEdges = openEdges;
    lib.CORE.overscanFor = () => ({ x: 0.02, y: 0.05 });
    lib.PC.cropForLook = (c) => ({ ...c, zoomed: true });
    const v = new AigenDepthView(stage, () => nodes, lib);
    v.asset = () => ({ imgKey: "i", depKey: "d", w: 100, h: 200 });
    n.frame = frame; n.entry.flip = flip;
    v.draw([...nodes.entries()], 0.016);
    return draws[0];
  };
  // the box is the stub's 800 x 600 rect: margin 16 px each side, 30 px on top, none below (the bust stands on its bottom)
  const c = run({ openEdges: true, frame: false });
  assert.deepEqual(c.u.crop, { x: 0, y: 0 }, "no overscan zoom");
  assert.deepEqual(c.u.open, { left: true, top: true, right: true, bottom: false });
  assert.deepEqual(c.panel, { key: "d", image: "i", x: -16, y: -30, w: 832, h: 630 });
  assert.deepEqual(c.rect, { x: 16 / 832, y: 30 / 630, w: 800 / 832, h: 600 / 630 });
  const fl = run({ openEdges: true, frame: false, flip: true });
  assert.deepEqual(fl.rect, { x: 16 / 832 + 800 / 832, y: 30 / 630, w: -800 / 832, h: 600 / 630 }, "mirrored inside the same margin");
  for (const f of [run({ openEdges: true, frame: true }), run({ openEdges: undefined, frame: false })]) {
    assert.equal(f.u.crop.zoomed, true, "full frame / older ai-gen: the zoomed crop as before");
    assert.equal(f.u.open, null);
    assert.deepEqual(f.panel, { key: "d", image: "i", x: 0, y: 0, w: 800, h: 600 });
    assert.deepEqual(f.rect, { x: 0, y: 0, w: 1, h: 1 });
  }
  n.frame = undefined; n.entry.flip = false;
});

test("AigenDepthView: context loss stops loads; a failed texture retries after the back-off", () => {
  const stage = new El(); const { r, lib } = aigenLib();
  const v = new AigenDepthView(stage, () => new Map(), lib);
  lib.L.loadPortrait = () => new Promise(() => {});
  lib.L.loadDepthConditioned = () => new Promise(() => {});
  v.tex.set("i:x.webp", { status: "error", failedAt: performance.now(), key: "k" }, 0);
  assert.equal(v.failed({ img: "x.webp", depth: "x-d.webp" }), true);
  assert.equal(v.asset({ img: "x.webp", depth: "x-d.webp" }), null);
  assert.equal(v.tex.peek("i:x.webp").status, "error");
  v.tex.peek("i:x.webp").failedAt -= RETRY_MS + 1;
  v.asset({ img: "x.webp", depth: "x-d.webp" });
  assert.equal(v.tex.peek("i:x.webp").status, "loading", "retried");
  r.lost = true; v.tex.clear({ free: false });
  assert.equal(v.asset({ img: "y.webp", depth: "y-d.webp" }), null);
  assert.equal(v.tex.size, 0, "nothing loads onto a lost context");
});

test("AigenDepthView: a restored context gets ai-gen's renderer through createAsync (no blocking create); a newer restore drops an older one; an older ai-gen falls back to create", async () => {
  const stage = new El(); const { r, lib } = aigenLib();
  const v = new AigenDepthView(stage, () => new Map(), lib);
  let creates = 0; const pending = [];
  const fresh = () => ({ ...r, lost: false, images: new Map(), depths: new Map(), destroyed: 0, destroy() { this.destroyed++; } });
  lib.GL.ParallaxRenderer = {
    create: () => { creates++; return fresh(); },
    createAsync: (_c, _a, live) => new Promise((res) => pending.push(() => { const x = fresh(); if (!live()) { x.destroy(); res(null); } else res(x); }))
  };
  v.canvas.dispatch("webglcontextlost");
  assert.equal(v.r.lost, true);
  v.canvas.dispatch("webglcontextrestored");
  v.canvas.dispatch("webglcontextrestored");   // a second restore (loss + restore while the first linked)
  assert.equal(creates, 0, "no blocking create");
  assert.equal(v.r.lost, true, "the lost renderer stays until the new one is linked");
  pending[0](); await new Promise((res) => setTimeout(res, 0));
  assert.equal(v.r.lost, true, "the older restore was dropped");
  pending[1](); await new Promise((res) => setTimeout(res, 0));
  assert.equal(v.r.lost, false, "the newest restore drew in");
  // ai-gen before parallaxLib 3: the blocking create, as before
  delete lib.GL.ParallaxRenderer.createAsync;
  v.canvas.dispatch("webglcontextlost"); v.canvas.dispatch("webglcontextrestored");
  await new Promise((res) => setTimeout(res, 0));
  assert.equal(creates, 1);
  assert.equal(v.r.lost, false);
});

/* ---------------- L5: writer hand-over ---------------- */
test("writer: an op queued on a writer that lost the role is forwarded to the new writer; a stale view retries once", async () => {
  const W = await import("../scripts/writer.mjs");
  const sent = [];
  const mkUser = (id) => ({ id, query: async (_q, p) => { sent.push([id, p.data.type]); if (id === "stale") throw new Error("notWriter"); return { ok: true, by: id }; } });
  let writer = mkUser("me"); let wrote = 0;
  const stored = { v: null };
  globalThis.foundry = { utils: { randomID: () => "rid" } };
  globalThis.game = { ...globalThis.game, user: { id: "me", isGM: true },
    users: { getDesignatedUser: () => writer },
    settings: { get: () => stored.v, set: async (_m, _k, v) => { wrote++; stored.v = v; } } };
  W.registerWriter(); // the "op" handler of moinen-sync's rpc (th-sync.mjs)
  // 1) normal: written here
  await W.stageOp({ type: "combatView", view: "hidden" });
  assert.equal(wrote, 1);
  // 2) the role moves while an op is queued: it is forwarded, not written here
  let release; const gate = new Promise((r) => { release = r; });
  const slowSet = game.settings.set;
  game.settings.set = async (...a) => { await gate; return slowSet(...a); };
  const p1 = W.stageOp({ type: "combatView", view: "full" });
  const p2 = W.stageOp({ type: "clear" });
  writer = mkUser("boss"); // a full GM connects
  release();
  await p1; const r2 = await p2;
  assert.deepEqual(sent.at(-1), ["boss", "clear"], "the queued op went to the new writer");
  assert.equal(r2.by, "boss");
  game.settings.set = slowSet;
  // 3) a caller whose view is one step behind gets notWriter from the old writer: it asks the current one
  sent.length = 0;
  let calls = 0;
  game.users.getDesignatedUser = () => (calls++ === 0 ? mkUser("stale") : mkUser("boss"));
  const r3 = await W.stageOp({ type: "clear" });
  assert.equal(r3.by, "boss"); assert.deepEqual(sent.map((x) => x[0]), ["stale", "boss"]);
});

for (const [name, fn] of queue) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
}
console.log(`${passed} passed`);
