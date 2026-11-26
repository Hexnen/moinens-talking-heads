// Spectacle wave 2 fixes (dev/reviews/wave2-spectacle.md T3, T7, T8) on a mocked DOM: the looks' prepare() against the
// real look-vs.mjs / look-intro.mjs. T1, T2, T5 are in test-spectacle.mjs and test-spectacle-player.mjs, T4 in
// test-spectacle-player.mjs, T6 in test-spectacle-perf.mjs. Run from the module folder:
//   node dev/test-spectacle-wave2.mjs
import assert from "node:assert/strict";
import { bakeOwners, bakeIdle } from "../scripts/spectacle/bake-budget.mjs";

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}

/* ---------------- a DOM just big enough for prepare() ---------------- */
const ctx2d = () => new Proxy({}, { get(_, k) {
  if (k === "getImageData") return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255) });
  if (typeof k === "string" && k.startsWith("create")) return () => ({ addColorStop() {}, setTransform() {} });
  if (k === "measureText") return (t) => ({ width: String(t).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
  return () => {};
}, set() { return true; } });
let made = [], offs = 0;
class Cv { constructor(w = 0, h = 0) { this.width = w; this.height = h; this.style = {}; this.isConnected = false; this.className = ""; } getContext() { return ctx2d(); } }
globalThis.OffscreenCanvas = class extends Cv { constructor(w, h) { super(w, h); offs++; } };
globalThis.document = {
  createElement: (t) => { const c = new Cv(); c.tag = t; if (t === "canvas") made.push(c); return c; },
  documentElement: { clientWidth: 1920, clientHeight: 1080 },
  fonts: { load: async () => {} },
  querySelector: () => null
};
globalThis.innerWidth = 1920; globalThis.innerHeight = 1080;
globalThis.DOMMatrix = class { scale() { return this; } };
globalThis.game = { settings: { get: () => true } };
globalThis.requestIdleCallback = undefined;   // bakeIdle falls back to a 16 ms timer

const VS = await import("../scripts/spectacle/look-vs.mjs");
const IN = await import("../scripts/spectacle/look-intro.mjs");

const pic = { bitmap: { width: 900, height: 1500 }, w: 900, h: 1500 };
const warm = async () => pic;
const card = (name, tier = "named") => ({ name, img: "a.webp", strip: "", count: 1, color: "", tier });
const vsPayload = (nFoes) => ({ layout: "auto", sides: { heroes: [card("M", "pc")], foes: Array.from({ length: nFoes }, (_, i) => card(`F${i}`)) }, more: { heroes: 0, foes: 0 } });
const prepVs = async (payload, showId) => { made = []; offs = 0; await VS.comicVs.prepare(payload, { warm, startPage: performance.now() + 60000, showId, tableMs: 4000 }); return made; };
const figures = (cs) => cs.filter((c) => c.width * c.height > 0 && c.className !== "mth-vs-bgc");

/* ---------------- T3: no throwaway copy of a baked figure in prepare ---------------- */
await test("T3: a second VS prepare with the same cast makes no figure canvas (the cache is only warmed)", async () => {
  const first = figures(await prepVs(vsPayload(1), "A"));
  assert.ok(first.length >= 1 && offs > 0, `the first prepare bakes (${first.length} canvases, ${offs} offscreen)`);
  const second = figures(await prepVs(vsPayload(1), "B"));
  assert.deepEqual(second.map((c) => `${c.width}x${c.height}`), [], "no copies");
  assert.equal(offs, 0, "nothing baked again");
  VS.comicVs.release("A"); VS.comicVs.release("B");
});

await test("T3: the same for the crowd roster panels (4+ cards per side: the cells' own figure size)", async () => {
  const first = figures(await prepVs(vsPayload(5), "C"));
  assert.ok(first.length >= 1, "roster figures baked once");
  const second = figures(await prepVs(vsPayload(5), "D"));
  assert.deepEqual(second.map((c) => `${c.width}x${c.height}`), [], "no copies of the roster figures");
  assert.equal(offs, 0);
  VS.comicVs.release("C"); VS.comicVs.release("D");
});

const introPayload = { name: "Omni-Man", img: "a.webp", pose: "", title: "Viltrumite", quote: "Think!", color: "#aa0000" };
const prepIntro = async (showId) => { made = []; offs = 0; await IN.comicIntro.prepare(introPayload, { warm, startPage: performance.now() + 60000, showId, tableMs: 3000 }); return made; };
const isPanel = (c) => c.width === 1920 && c.height === 1080;

await test("T3: a second intro prepare of the same character makes no figure canvas", async () => {
  const first = (await prepIntro("I1")).filter((c) => !isPanel(c) && c.width * c.height > 0);
  assert.ok(first.length >= 1, "the first prepare bakes the figure");
  const second = (await prepIntro("I2")).filter((c) => !isPanel(c) && c.width * c.height > 0);
  assert.deepEqual(second.map((c) => `${c.width}x${c.height}`), []);
  IN.comicIntro.release("I1"); IN.comicIntro.release("I2");
});

/* ---------------- T7: panels baked for a show that never mounts are freed on release ---------------- */
await test("T7: VS panels (also with the roster) baked for a show that never mounted are shrunk on its release; a panel another show still wants stays", async () => {
  for (const n of [1, 5]) {
    const a = (await prepVs(vsPayload(n), `P${n}`)).filter((c) => c.className === "mth-vs-bgc");
    assert.equal(a.length, 2, "two side panels baked");
    assert.ok(a.every((c) => c.width > 0));
    await prepVs(vsPayload(n), `Q${n}`);   // a second show with the same window and cast shares the baked panels
    VS.comicVs.release(`P${n}`);
    assert.ok(a.every((c) => c.width > 0), "Q still wants them");
    VS.comicVs.release(`Q${n}`);
    assert.ok(a.every((c) => c.width === 0 && c.height === 0), "nobody wants them: shrunk");
  }
});

await test("T7: the intro's window-sized panel is shrunk when its show is released without a mount", async () => {
  const p = (await prepIntro("R1")).filter(isPanel);
  assert.equal(p.length, 1);
  IN.comicIntro.release("R1");
  assert.equal(p[0].width, 0); assert.equal(p[0].height, 0);
  IN.comicIntro.release("R1");   // a second release is harmless
});

await test("T7: bakeOwners: claim / release / forget", () => {
  const o = bakeOwners();
  o.claim("k1", "A"); o.claim("k1", "B"); o.claim("k2", "A"); o.claim("k3", null);
  assert.deepEqual(o.release("A"), ["k2"]);
  assert.deepEqual(o.release("B"), ["k1"]);
  o.claim("k4", "C"); o.forget("k4");
  assert.deepEqual(o.release("C"), [], "taken by a mount: the look no longer owns it");
  assert.equal(o.size(), 0);
});

/* ---------------- T8: bakes of a queued show do not force themselves into the show on screen ---------------- */
await test("T8: bakeIdle: nothing on screen -> idle slot with a 100 ms timeout; a show on screen -> no timeout and only a slot with >= 8 ms left", async () => {
  const calls = [];
  let screen = false;
  globalThis.requestIdleCallback = (fn, o) => { calls.push({ fn, o }); };
  try {
    const idle = bakeIdle({ onScreen: () => screen });
    let done = false;
    idle().then(() => { done = true; });
    assert.deepEqual(calls[0].o, { timeout: 100 });
    calls[0].fn({ timeRemaining: () => 0, didTimeout: true }); await null; await null;
    assert.equal(done, true);
    screen = true; done = false; calls.length = 0;
    idle().then(() => { done = true; });
    assert.equal(calls[0].o, undefined, "no forced timeout while a show plays");
    calls[0].fn({ timeRemaining: () => 3 }); await null; await null;
    assert.equal(done, false, "a 3 ms slot is not enough");
    assert.equal(calls.length, 2, "asks for the next slot");
    calls[1].fn({ timeRemaining: () => 12 }); await null; await null;
    assert.equal(done, true, "a 12 ms slot is used");
    done = false; calls.length = 0;
    idle().then(() => { done = true; });
    screen = false;                                     // the show on screen ended: the next slot is taken whatever its size
    calls[0].fn({ timeRemaining: () => 0 }); await null; await null;
    assert.equal(done, true);
  } finally { globalThis.requestIdleCallback = undefined; }
});

await test("T8: both looks bake through bakeIdle (no forced 100 ms timeout of their own)", async () => {
  const { readFileSync } = await import("node:fs");
  for (const f of ["look-vs.mjs", "intro-kit.mjs"]) {   // the intro bakes through its kit (dev/intro-variants.md)
    const src = readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8");
    assert.match(src, /const idle = bakeIdle\(\);/, f);
    assert.doesNotMatch(src, /requestIdleCallback\(\(\) => r\(\), \{ timeout: 100 \}\)/, f);
  }
});

/* ---------------- wave 2 live QA F3: the layout comes from the show's payload, not the live vsNames setting ---------------- */
await test("F3: the VS look draws names / eye strips from payload.names; the live vsNames setting is not read", async () => {
  const oldGet = game.settings.get;
  const asked = [];
  const sc = (name) => ({ name, img: `img/${name}.webp`, strip: `strip/${name}.webp`, count: 1, color: "", tier: "named" });
  const pl = (names) => ({ layout: "auto", names, sides: { heroes: [sc("M")], foes: [sc("F")] }, more: { heroes: 0, foes: 0 } });
  const loads = async (payload, setting, id) => {
    const urls = [];
    game.settings.get = (m, k) => { asked.push(k); return k === "vsNames" ? setting : true; };
    try { await VS.comicVs.prepare(payload, { warm: async (u) => { urls.push(u); return pic; }, startPage: performance.now() + 60000, showId: id, tableMs: 4000 }); }
    finally { game.settings.get = oldGet; VS.comicVs.release(id); }
    return urls;
  };
  // written with names off, the GM switched the setting on during the lead: still eye strips
  const strips = await loads(pl(false), true, "F3a");
  assert.ok(strips.some((u) => u.startsWith("strip/")) && !strips.some((u) => u.startsWith("img/")), strips.join());
  // written with names on, the setting is off now (a late joiner after a change): still figures
  const figs = await loads(pl(true), false, "F3b");
  assert.ok(figs.some((u) => u.startsWith("img/")) && !figs.some((u) => u.startsWith("strip/")), figs.join());
  assert.ok(!asked.includes("vsNames"), "vsNames is never read by the look");
  const src = (await import("node:fs")).readFileSync(new URL("../scripts/spectacle/look-vs.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(src, /"vsNames"\)/, "no settings read of vsNames left in the look");
  assert.match(src, /showNames\(ctx\.payload\) \? mountFigures/, "mount takes the payload's choice");
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
