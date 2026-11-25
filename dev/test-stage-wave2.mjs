// Wave-2 stage fixes (dev/reviews/wave2-stage.md "Fixes"): M1 swap commit wakes the depth canvas, M3 SVG / failed
// off-thread probe falls back to an <img> decode, L1 voice talk on retire / arrival, L2 bar measured at left 0, L3 failed
// expression pick, L4 pending order reconciled, L5 fallback DepthView decodes off-thread, colour picture once.
// (W2-M2, voice hand-over: dev/test-voice-handover.mjs.) Run from the module folder: node dev/test-stage-wave2.mjs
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
class Style { setProperty(k, v) { this[k] = String(v); } getPropertyValue(k) { return this[k] ?? ""; } }
const anims = [];
class El {
  constructor(tag = "div") { this.tagName = tag.toUpperCase(); this.classList = new ClassList(); this.style = new Style(); this.children = []; this.listeners = {}; this.parent = null; this.isConnected = true; this.dataset = {}; this.offsetHeight = 300; }
  append(...c) { for (const x of c) { x.parent = this; this.children.push(x); } }
  after(x) { x.parent = this.parent; x.isConnected = true; }
  remove() { this.isConnected = false; }
  replaceWith(x) { this.isConnected = false; x.isConnected = true; x.parent = this.parent; }
  addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  getBoundingClientRect() { return { left: 0, top: 300, width: 200, height: 300, right: 200, bottom: 600 }; }
  animate(frames, opts) { const a = { frames, opts, cancelled: false, cancel() { this.cancelled = true; }, finish() {} }; anims.push(a); return a; }
}
let rafQ = [];
globalThis.requestAnimationFrame = (f) => { rafQ.push(f); return rafQ.length; };
globalThis.cancelAnimationFrame = () => {};
const runRaf = (t = 16) => { const q = rafQ; rafQ = []; q.forEach((f) => f(t)); };
globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() {} fire() { this.cb([]); } };
globalThis.window = { addEventListener() {}, devicePixelRatio: 1, innerWidth: 800, innerHeight: 600 };
globalThis.document = { hidden: false, addEventListener() {}, createElement: (t) => (t === "canvas" ? fakeCanvas() : new El(t)), querySelectorAll: () => [] };
let reduced = false;
globalThis.game = { settings: { get: (m, k) => (k === "reducedMotion" ? reduced : false) }, user: { id: "me", isGM: true }, users: null, i18n: { localize: (k) => k }, modules: { get: () => null } };
globalThis.matchMedia = () => ({ matches: false });
globalThis.getComputedStyle = () => ({ opacity: "1", transform: "none", translate: "0px 0px" });
const hookCalls = [];
globalThis.Hooks = { on() {}, once() {}, callAll: (n, ...a) => hookCalls.push([n, ...a]) };
globalThis.foundry = { utils: { getRoute: (p) => `/${p}` } };

const glCalls = [];
function fakeGl() {
  return new Proxy({}, { get: (_t, k) => {
    if (k === "isContextLost") return () => false;
    if (k === "getShaderParameter" || k === "getProgramParameter") return () => true;
    if (typeof k === "symbol") return undefined;
    return (...a) => { glCalls.push([k, ...a]); return {}; };
  } });
}
function fakeCanvas() { const c = new El("canvas"); c.getContext = () => fakeGl(); return c; }

// off-thread decode fakes: a bitmap knows its size and whether it was closed
class FakeBitmap { constructor(w, h, from, opts) { this.width = w; this.height = h; this.from = from; this.opts = opts; this.closed = 0; } close() { this.closed++; } }
globalThis.ImageBitmap = FakeBitmap;
const bitmaps = [];
let svgRejects = true, rasterRejects = false;
globalThis.createImageBitmap = async (src, opts = {}) => {
  if (src instanceof Blob) {
    if (/svg/.test(src.type) && svgRejects) throw new Error("The source image could not be decoded.");
    if (rasterRejects) throw new Error("The source image could not be decoded.");
  }
  const w = opts.resizeWidth ?? src.width ?? 400, h = opts.resizeHeight ?? src.height ?? 800;
  const b = new FakeBitmap(w, h, src, opts); bitmaps.push(b); return b;
};
const drawn = [];
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.w = w; this.h = h; }
  getContext() {
    const { w, h } = this;
    return { drawImage: (im) => drawn.push(im), clearRect() {}, getImageData: () => {
      const d = new Uint8ClampedArray(w * h * 4);
      for (let y = Math.floor(h / 4); y < h; y++) for (let x = 0; x < w; x++) { d[(y * w + x) * 4] = 128; d[(y * w + x) * 4 + 3] = 255; }
      return { data: d };
    } };
  }
};
let images = 0;
globalThis.Image = class { constructor() { images++; this.naturalWidth = 0; this.naturalHeight = 0; } set src(v) { this._src = v; queueMicrotask(() => { this.naturalWidth = 512; this.naturalHeight = 512; this.onload?.(); }); } get src() { return this._src; } async decode() { this.naturalWidth = 512; this.naturalHeight = 512; } };

const S = await import("../scripts/stage.mjs");
const { alphaCopy, isSvg, measureHud, pickExpression, pendingShown, _test: T } = S;
const { DepthView, decodePicture } = await import("../scripts/depth-view.mjs");

const mkNode = (id, look = { img: `${id}.webp`, depth: `${id}-d.webp` }) => {
  const el = new El(), move = new El(), rise = new El(), speak = new El(), img = new El("img");
  el.dataset.entry = id;
  return { el, move, rise, speak, img, name: new El(), entry: { id, ...look }, look, order: 0, seed: 7, exiting: null, waiting: false, talk: null, talkUntil: 0 };
};

/* ---------------- M1: a cut swap (reduced motion / hidden tab) wakes the depth canvas ---------------- */
test("M1: commitLook wakes the depth view (reduced-motion cut: no crossfade end, no relayout)", () => {
  let wakes = 0;
  const depth = { wake: () => wakes++, has: () => true, trim() {} };
  T.setDepth(depth);
  const n = mkNode("m1", { img: "m1-a.webp", depth: "m1-a-d.webp" });
  T.setAspect("m1-a.webp", 0.6); T.setAspect("m1-b.webp", 0.6); // same aspect: commitLook does not re-layout
  const im = new El("img"); im.isConnected = false; im.classList.add("mth-img-next");
  T.commitLook(n, { img: "m1-b.webp", depth: "m1-b-d.webp" }, im, 0);
  assert.equal(n.img, im); assert.equal(n.look.img, "m1-b.webp");
  assert.equal(n.el.classList.contains("depth-live"), true);
  assert.ok(wakes >= 1, "the canvas draws the new look");
  T.setDepth(null);
});

/* ---------------- M3: SVG and failed off-thread decodes probe through an <img> ---------------- */
test("M3: isSvg by MIME type, file name or markup", () => {
  const enc = (t) => new TextEncoder().encode(t);
  assert.equal(isSvg(new Blob([], { type: "image/svg+xml" }), "x", enc("")), true);
  assert.equal(isSvg(new Blob([]), "icons/svg/mystery-man.svg", enc("")), true);
  assert.equal(isSvg(new Blob([]), "a/b.svg?v=2", enc("")), true);
  assert.equal(isSvg(new Blob([]), "blob:x", enc("﻿ <?xml version='1.0'?><svg>")), true);
  assert.equal(isSvg(new Blob([]), "blob:x", enc("<svg xmlns='http://www.w3.org/2000/svg'>")), true);
  const png = new Uint8Array(fs.readFileSync(new URL("./fixtures/probe/a.png", import.meta.url)));
  assert.equal(isSvg(new Blob([png], { type: "image/png" }), "a.png", png), false);
  assert.equal(isSvg(new Blob([]), "svg-folder/a.webp", enc("RIFF")), false);
});

test("M3: an SVG (mystery-man) is probed via <img> decode: aspect, alpha copy; createImageBitmap never gets the SVG blob", async () => {
  images = 0; bitmaps.length = 0;
  const svg = new Blob(["<svg xmlns='http://www.w3.org/2000/svg' width='512' height='512'></svg>"], { type: "" }); // no MIME (blob URL)
  const r = await alphaCopy(svg, "icons/svg/mystery-man.svg");
  assert.equal(r.aspect, 1); assert.equal(r.w, 128); assert.equal(r.h, 128);
  assert.equal(r.a.length, 128 * 128); assert.equal(r.a[0], 0); assert.equal(r.a[127 * 128], 255);
  assert.equal(images, 1, "one <img> decode");
  assert.equal(bitmaps.length, 0, "no createImageBitmap on SVG");
});

test("M3: raster pictures stay off-thread; a createImageBitmap failure falls back to the <img> decode", async () => {
  const png = fs.readFileSync(new URL("./fixtures/probe/a.png", import.meta.url));
  images = 0; bitmaps.length = 0;
  let r = await alphaCopy(new Blob([png], { type: "image/png" }), "a.png");
  assert.equal(images, 0, "off-thread"); assert.equal(bitmaps.length, 1, "header size + one resized decode");
  assert.equal(r.h, 128); assert.equal(r.w, Math.round(128 * 37 / 61));
  rasterRejects = true; images = 0;
  r = await alphaCopy(new Blob([png], { type: "image/png" }), "a.png");
  rasterRejects = false;
  assert.equal(images, 1, "fallback decode"); assert.equal(r.aspect, 1, "size from the <img>");
});

/* ---------------- L1: voice talk on retire / on a late arrival ---------------- */
test("L1a: a bust retired while voice-talking has its endless talk cancelled and leaves the node map", () => {
  const n = mkNode("l1a");
  T.nodes.set("l1a", n);
  const talk = n.talk = { cancel() { this.cancelled = true; } }; n.talkUntil = Infinity;
  T.retire(n);
  assert.equal(talk.cancelled, true); assert.equal(n.talk, null); assert.equal(n.talkUntil, 0);
  assert.equal(T.nodes.has("l1a"), false); assert.equal(n.el.isConnected, false);
});

test("L1b: a bust whose player talks while it waits for its picture starts nodding when it arrives", () => {
  reduced = false;
  const n = mkNode("l1b"); n.waiting = true; n.el.classList.add("is-waiting");
  T.nodes.set("l1b", n);
  T.onVoice(["l1b"]);
  assert.equal(n.talk, null, "refused while waiting");
  T.arrive(n, n.entry); runRaf();
  assert.equal(n.waiting, false);
  assert.ok(n.talk, "talks after arrival"); assert.equal(n.talkUntil, Infinity);
  // not listed: no talk
  const m = mkNode("l1c"); m.waiting = true; T.nodes.set("l1c", m);
  T.arrive(m, m.entry); runRaf();
  assert.equal(m.talk, null);
  T.onVoice([]); T.nodes.clear();
});

/* ---------------- L2: the bar is measured at left 0 ---------------- */
test("L2: measureHud measures at left/top 0 (shrink-to-fit near the right edge) and restores the position", () => {
  const hud = new El(); hud.style.left = "700px"; hud.style.top = "40px";
  const CB = 800; // containing block width: shrink-to-fit width = min(content, CB - left)
  Object.defineProperty(hud, "offsetWidth", { get() { const room = CB - parseFloat(this.style.left || 0); return Math.min(this.classList.contains("is-side") ? 48 : 360, room); } });
  Object.defineProperty(hud, "offsetHeight", { get() { const w = this.offsetWidth; return this.classList.contains("is-side") ? 200 : Math.ceil(360 / w) * 40; } });
  const m = measureHud(hud);
  assert.deepEqual(m, { w: 48, h: 200, wt: 360, ht: 40 }, "full row width, one row high");
  assert.equal(hud.style.left, "700px"); assert.equal(hud.style.top, "40px");
});

/* ---------------- L3: a failed expression pick ---------------- */
test("L3: a failed pick lights the previous expression again, forgets the strip key and rethrows; a good one stays lit", async () => {
  const btns = ["a", "b", "c"].map((k) => { const b = new El("button"); b.dataset.key = k; return b; });
  btns[0].classList.add("active");
  const strip = { querySelectorAll: () => btns };
  T.setStripFor("e|actor|a");
  await assert.rejects(pickExpression(strip, btns[2], async () => { throw new Error("notOwner"); }), /notOwner/);
  assert.deepEqual(btns.map((b) => b.classList.contains("active")), [true, false, false]);
  assert.equal(T.stripFor(), null, "the strip is rebuilt from the state on the next syncHud");
  T.setStripFor("k");
  await pickExpression(strip, btns[1], async () => ({ ok: true }));
  assert.deepEqual(btns.map((b) => b.classList.contains("active")), [false, true, false]);
  assert.equal(T.stripFor(), "k");
});

/* ---------------- L4: the GM's dropped order across other stage changes ---------------- */
test("L4: pendingShown keeps the dropped arrangement across shows / hides, and lets go once the write landed", () => {
  // dropped [b, a, c]; a show of n lands first (state [a, b, c, n])
  assert.deepEqual(pendingShown(["b", "a", "c"], ["a", "b", "c", "n"]), ["b", "a", "c", "n"]);
  // a hide of c lands first
  assert.deepEqual(pendingShown(["b", "a", "c"], ["a", "b"]), ["b", "a"]);
  // the reorder write landed (with or without the other change)
  assert.equal(pendingShown(["b", "a", "c"], ["b", "a", "c"]), null);
  assert.equal(pendingShown(["b", "a", "c"], ["n", "b", "a", "c"]), null, "a new bust at 0 + the landed order");
  assert.equal(pendingShown(["b", "a", "c"], ["b", "a"]), null);
});

test("L4: shownOrder holds the reconciled pending order on a count change, drops it when landed or expired", () => {
  const st = (order) => ({ order, entries: Object.fromEntries(order.map((id) => [id, { id }])) });
  T.setPending({ order: ["b", "a", "c"], until: performance.now() + 3000 });
  assert.deepEqual(T.shownOrder(st(["a", "b", "c", "n"])), ["b", "a", "c", "n"], "no snap back on a show");
  assert.ok(T.pending(), "still pending");
  assert.deepEqual(T.shownOrder(st(["b", "a", "c", "n"])), ["b", "a", "c", "n"]);
  assert.equal(T.pending(), null, "landed: released");
  T.setPending({ order: ["b", "a"], until: performance.now() - 1 });
  assert.deepEqual(T.shownOrder(st(["a", "b"])), ["a", "b"], "expired");
  assert.equal(T.pending(), null);
});

/* ---------------- L5: the fallback DepthView decodes off the main thread, the colour picture once ---------------- */
test("L5: decodePicture: off-thread with the right alpha / colour options; an undecodable blob falls back to <img>", async () => {
  const fetched = [];
  globalThis.fetch = async (u) => { fetched.push(u); return { ok: true, blob: async () => new Blob([new Uint8Array(8)], { type: "image/webp" }) }; };
  bitmaps.length = 0; images = 0;
  const c = await decodePicture("a.webp");
  assert.deepEqual(c.opts, { premultiplyAlpha: "premultiply", colorSpaceConversion: "default" });
  const d = await decodePicture("a-d.webp", { colour: false });
  assert.deepEqual(d.opts, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  assert.equal(images, 0);
  rasterRejects = true;
  const f = await decodePicture("x.webp");
  rasterRejects = false;
  assert.equal(images, 1); assert.equal(f.naturalWidth, 512);
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  await assert.rejects(decodePicture("gone.webp"), /HTTP 404/);
});

test("L5: DepthView.preload: one fetch + one decode per picture (colour shared with the map's range), no <img>, bitmaps closed", async () => {
  const fetched = [];
  globalThis.fetch = async (u) => { fetched.push(u); return { ok: true, blob: async () => new Blob([new Uint8Array(8)], { type: "image/webp" }) }; };
  bitmaps.length = 0; images = 0; glCalls.length = 0; drawn.length = 0;
  const stage = new El(); const v = DepthView.create(stage, () => new Map());
  const look = { img: "p.webp", depth: "p-d.webp" };
  await v.preload(look);
  assert.equal(v.has(look), true, "both textures ready");
  assert.deepEqual(fetched.sort(), ["p-d.webp", "p.webp"], "each file fetched once");
  const fromBlob = bitmaps.filter((b) => b.from instanceof Blob);
  assert.equal(fromBlob.length, 2, "two decodes: the colour picture once, the map once");
  assert.equal(images, 0, "no main-thread <img> decode");
  const uploads = glCalls.filter((c) => c[0] === "texImage2D").map((c) => c.at(-1));
  assert.ok(uploads.every((x) => x instanceof FakeBitmap), "textures uploaded from ImageBitmaps");
  assert.ok(drawn.every((x) => x instanceof FakeBitmap && !(x.from instanceof Blob)), "normalise draws downscaled copies, not the full pictures");
  await new Promise((r) => setTimeout(r, 0));
  assert.ok(fromBlob.every((b) => b.closed === 1), "full-size bitmaps closed once, after both users");
  assert.equal(v.decoding.size, 0);
  const r = v.tex.peek("d:p-d.webp|p.webp");
  assert.ok(Array.isArray(r.dn) && r.dn.length === 2, "depth range measured");
  assert.equal(r.w, 400); assert.equal(r.h, 800);
});

for (const [name, fn] of queue) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
}
console.log(`${passed} passed`);
