// VS crowd roster, fixes from the live check (dev/reviews/wave2-perf.md part A): "VS" under the front leads' chins,
// two-line roster captions, the whole-figure panel zoom, the "+N" landing with its panel, late pictures for figures.
// Run from the module folder:  node dev/test-spectacle-crowd-live.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as V from "../scripts/spectacle/vs-layout.mjs";

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}
const SCREENS = [[1366, 768], [1600, 900], [1920, 1080], [2560, 1440], [3840, 2160], [2560, 1080], [1280, 1024]];
const card = (n, count = 1) => ({ name: `c${n}`, img: "", count });
const sidesOf = (h, f) => ({ heroes: Array.from({ length: h }, (_, k) => card(k)), foes: Array.from({ length: f }, (_, k) => card(k + 20)) });
const capTopOf = (sides, W, H) => { const f = V.nameSizes(H).lead; let h = 0; for (const side of ["heroes", "foes"]) { const c = V.sideCast(sides[side], 0); h = Math.max(h, (V.capLines(c.front[0].name, c.front[0].count, f, V.leadCapWidth(W, c.front.length, c.crowd)) + V.VS_CROWD.capPad) * f); } return H - h - H * 0.04; };
const leadOf = (sides, side, W, H) => { const c = V.sideCast(sides[side], 0); return V.sideSlots(c.front.length, c.back.length, side, W, H, { plus: c.plus }).find((q) => q.row === "front" && q.i === 0); };

await test("crowd VS: lettering under both leads' chins and above a two-line lead caption (shrinking, not covering, when tight); never above 62 %", () => {
  const { up, down } = V.VS_CROWD;
  for (const [W, H] of SCREENS) for (const [h, f] of [[4, 4], [6, 8], [1, 9], [9, 2]]) {
    const sides = sidesOf(h, f), size0 = Math.max(90, Math.min(W * 0.17, H * 0.21));
    const { y, size } = V.crowdVsPlace(sides, {}, W, H, size0);
    const tag = `${W}x${H} ${h}v${f}`;
    const capTop = capTopOf(sides, W, H);
    assert.ok(size <= size0 && size >= size0 * V.VS_CROWD.minSize - 0.01, `${tag} size ${size}`);
    assert.ok(y >= H * V.VS_CROWD.y - 0.01, `${tag} at least 62 % down`);
    assert.ok(y + size * down <= capTop + 0.01, `${tag} clear of the lead captions`);
    for (const side of ["heroes", "foes"]) {
      const q = leadOf(sides, side, W, H), chin = q.bottom - q.h + q.h * V.VS_CROWD.face;
      if (size > size0 * V.VS_CROWD.minSize + 0.01) assert.ok(y - size * up >= chin - 0.01, `${tag} ${side}: VS under the lead's chin`);
    }
  }
});

await test("crowd VS: a measured chin moves it (lower chin = lower VS); too low a chin shrinks the word, then the caption limit wins", () => {
  const [W, H] = [1280, 1024], sides = sidesOf(6, 8), size = 215;
  const { up, down } = V.VS_CROWD;
  const base = V.crowdVsPlace(sides, {}, W, H, size);
  const hi = V.crowdVsPlace(sides, {}, W, H, size, () => H * 0.3);
  const lo = V.crowdVsPlace(sides, {}, W, H, size, (side, q) => (side === "foes" ? H * 0.6 : null));
  const deep = V.crowdVsPlace(sides, {}, W, H, size, () => H * 0.95);
  assert.ok(hi.y <= base.y && lo.y >= base.y, `${hi.y} ${base.y} ${lo.y}`);
  assert.equal(hi.y, H * V.VS_CROWD.y, "a high chin: the 62 % floor");
  assert.equal(hi.size, size);
  const capTop = capTopOf(sides, W, H);
  assert.ok(lo.size < size && Math.abs(lo.y - size * 0 - (H * 0.6 + lo.size * up)) < 0.01 && lo.y + lo.size * down <= capTop + 0.01, `the 1280x1024 Battle Beast case: smaller, between chin and caption ${JSON.stringify(lo)}`);
  assert.equal(deep.size, size * V.VS_CROWD.minSize, "no room at all: the smallest size");
  assert.ok(Math.abs(deep.y - Math.max(H * V.VS_CROWD.y, capTop - deep.size * down)) < 0.01, "then the caption limit");
  assert.deepEqual(V.crowdVsPlace(sides, {}, W, H, size, () => NaN), base, "a failed measure falls back");
});

await test("capLines: a short lead name is one line on a crowd lead's wider caption, a long one more; the ×N counts", () => {
  assert.equal(V.capLines("Battle Beast", 1, 51.2, V.leadCapWidth(1280, 3, true)), 1);
  assert.equal(V.capLines("Battle Beast", 1, 51.2, V.leadCapWidth(1280, 3, false)), 2, "the stage's narrower caption wraps it (as seen live)");
  assert.ok(V.capLines("Machine Head, Król Podziemnego Miasta", 1, 51.2, 384) >= 3);
  assert.ok(V.capLines("Iguana", 12, 40, 200) >= V.capLines("Iguana", 1, 40, 200));
  assert.equal(V.leadCapWidth(1280, 1, true), 1280 * 0.36, "a solo lead keeps its own width");
});

await test("picChin: a standing figure's chin in its top fifth, a bust's half a head under its eyes, nothing without alpha", () => {
  const whole = { w: 600, h: 1400, alpha: true, top: 20, bottom: 1380, left: 120, right: 480, footW: 0.12 };
  const bust = { w: 941, h: 1672, alpha: true, top: 60, bottom: 1672, left: 40, right: 900, footW: 0.9 };
  assert.ok(Math.abs(V.picChin(whole) - 1360 * 0.2) < 1e-9);
  const b = V.picChin(bust), bh = 1612, bw = 860;
  assert.ok(b > Math.min(bh * 0.15, bw * 0.27) && b < bh * 0.5, `bust chin ${b}`);
  assert.equal(V.picChin({ ...whole, alpha: false }), null);
  assert.equal(V.picChin(null), null);
});

await test("roster captions: short names keep the panel's size, long ones shrink toward the floor, never under it, never over it", () => {
  for (const [W, H] of SCREENS) {
    const cells = V.rosterCells(6, "foes", W, H);
    for (const c of cells) {
      const base = V.cellNameSize(c, H);
      assert.equal(V.cellCaptionSize("Kursk", 1, c, H), base, "a short name");
      const long = V.cellCaptionSize("Machine Head, Król Podziemnego Miasta", 1, c, H);
      const longer = V.cellCaptionSize("Dupli-Kate i jej Niekończące się Kopie Na Zawsze", 12, c, H);
      assert.ok(long <= base && long >= Math.min(base, V.CAP_CELL.floor), `${W}x${H} ${long}`);
      assert.ok(longer <= long, "longer is not bigger");
      // what the estimate lets through fits in two lines of the caption's width
      for (const [name, n] of [["Białowłosa w pomarańczu", 1], ["Żołnierze GDA", 12], ["Machine Head, Król Podziemnego Miasta", 1]]) {
        const s = V.cellCaptionSize(name, n, c, H);
        if (s > V.CAP_CELL.floor) {
          const chars = name.length + (n > 1 ? String(n).length + 1.6 : 0);
          assert.ok(chars * V.CAP_CELL.em * s <= V.CAP_CELL.lines * (c.w * V.CAP_CELL.w - V.CAP_CELL.pad * s) + 0.5, `${W}x${H} ${name} fits two lines`);
        }
      }
    }
  }
  assert.ok(V.cellCaptionSize("A".repeat(30), 1, { w: 200, h: 160 }, 1080) >= V.CAP_CELL.floor, "one unbreakable word: the floor, the clamp cuts it");
});

await test("roster panels: a whole standing figure still zooms to head and chest, a little wider than before (big hair, hunched poses)", () => {
  const whole = { w: 616, h: 1006, alpha: true, top: 0, bottom: 1006, left: 0, right: 616, footW: 0.05, headX: 300 };
  const f = V.cellFit("cut", whole, 200, 160);
  assert.ok(f.h >= 2.2 && f.h <= 2.5 && f.top <= 0.08, JSON.stringify(f));
  // the face of a whole figure (rows 0.1-0.2 of its height) sits above the caption band (the panel's lower 0.3)
  assert.ok(f.top + f.h * 0.2 < 0.7, "face clear of the caption band");
});

await test("roster look: '+N' lands with its panel (not after the clash), figures and panels wait for late pictures, VS measured on the leads", () => {
  const src = readFileSync(new URL("../scripts/spectacle/look-vs.mjs", import.meta.url), "utf8");
  assert.match(src, /if \(made\.badge && !reduced\) slap\(made\.badge, pop \+ 170, offsetMs\)/);
  assert.doesNotMatch(src, /if \(made\.badge\) badges\.push\(made\.badge\)/, "no '+N' in the after-clash slap order");
  assert.match(src, /lateFigures\(ctx, waiting, reduced/);
  assert.match(src, /vsPlace\(payload, W, H, true, ctx\.picture\)/, "mount measures the leads");
  assert.match(src, /const place = vsPlace\(payload, W, H, names, \(url\) => leadPics\.get\(url\) \?\? null\)/, "prepare measures the same leads");
  const css = readFileSync(new URL("../styles/spectacle.css", import.meta.url), "utf8");
  assert.match(css, /\.mth-vs-cap\.is-cell \.mth-vs-name \{[^}]*-webkit-line-clamp: 2/);
});

/* lateFigures on fake timers and a fake page */
await test("lateFigures: one swap per look, only pictures that arrived, disconnected figures dropped, stops at the exit", async () => {
  const timers = [];
  globalThis.setInterval = (fn, ms) => { timers.push({ fn, ms, on: true }); return timers.length - 1; };
  globalThis.clearInterval = (id) => { if (timers[id]) timers[id].on = false; };
  let now = 0;
  globalThis.performance = { now: () => now };
  globalThis.document = { createElement: () => ({ style: {}, getContext: () => new Proxy({}, { get: () => () => {} }) }), documentElement: {}, fonts: { load: async () => {} }, querySelector: () => null };
  globalThis.game = { settings: { get: () => true } };
  const VS = await import("../scripts/spectacle/look-vs.mjs");
  const have = new Map();
  const swapped = [];
  const w = (url, node = { isConnected: true }) => ({ node, url, swap: (p, red) => swapped.push([url, p, red]) });
  const waiting = [w("a"), w("b"), w("c", { isConnected: false }), w("d")];
  const h = VS.lateFigures({ picture: (u) => have.get(u) ?? null }, waiting, false, 1000);
  const t = timers.at(-1);
  t.fn(); assert.equal(swapped.length, 0, "nothing warm yet"); assert.equal(waiting.length, 3, "the gone figure is dropped");
  have.set("a", { w: 1 }); have.set("d", { w: 2 });
  t.fn(); assert.equal(swapped.length, 1, "one per look");
  t.fn(); assert.equal(swapped.length, 2);
  assert.deepEqual(swapped.map((s) => s[0]).sort(), ["a", "d"]);
  assert.ok(t.on, "still waits for b");
  now = 1001; t.fn(); assert.equal(t.on, false, "stops at the exit");
  h.stop();
});

/* part B: the panel bakes in stripes */
await test("panel bake stripes: whole canvas rows, contiguous, cover the canvas; each stripe clipped; same layer order", async () => {
  const { stripeRows } = await import("../scripts/spectacle/bake-budget.mjs");
  for (const [rows, k, n] of [[1080, 1, 6], [2160, 2, 6], [1065, 1, 8], [1023, 2, 7], [5, 1, 8]]) {
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const [y0, y1] = stripeRows(rows, k, n, i);
      assert.equal(y0, prev, "contiguous"); assert.ok(y1 >= y0);
      assert.ok(Number.isInteger(y0 * k) && Number.isInteger(y1 * k), "on whole canvas rows");
      prev = y1;
    }
    assert.equal(prev, rows / k, "covers the canvas");
  }
  const VS = await import("../scripts/spectacle/look-vs.mjs");
  const log = [];
  const x = new Proxy({}, { get: (_t, key) => (key === "createPattern" ? () => ({ setTransform() {} }) : key === "createRadialGradient" ? () => ({ addColorStop() {} }) : (...a) => log.push([key, ...a])), set: () => true });
  const spec = VS.panelSpec("foes", 1600, 900, 1200, 1);
  globalThis.DOMMatrix ??= class { scale() { return this; } };
  for (let l = 0; l < 3; l++) VS.paintPanel(x, spec, l, () => ({ getContext: () => new Proxy({}, { get: () => () => {}, set: () => true }) }), [150, 300]);
  assert.equal(log.filter((e) => e[0] === "clip").length, 3);
  assert.deepEqual(log.find((e) => e[0] === "rect").slice(1), [spec.x0, 150, spec.x1 - spec.x0, 150]);
  assert.equal(log.filter((e) => e[0] === "save").length, log.filter((e) => e[0] === "restore").length);
  for (const f of ["look-vs.mjs", "intro-kit.mjs"]) {   // the intro's surfaces bake in its kit (dev/intro-variants.md)
    const src = readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8");
    assert.match(src, /const s = stripeStep\(b\.step, (PANEL_STRIPES|stripes), (PANEL_LAYERS|3|painters\.length)\)/, `${f} bakes by stripes`);
    assert.doesNotMatch(src, /b\.layers\+\+/, `${f}: no whole-layer step left`);
  }
  assert.ok(VS.PANEL_STRIPES >= 4);
  const { stripeStep } = await import("../scripts/spectacle/bake-budget.mjs");
  const walk = () => { const out = []; let step = 0; for (let s; (s = stripeStep(step, 6, 3));) { out.push(s); step = s.layer * 6 + s.to; } return out; };
  const fast = walk();
  assert.equal(fast.length, 18, "one stripe per step");
  assert.deepEqual(fast.map((s) => s.layer), [...Array(6).fill(0), ...Array(6).fill(1), ...Array(6).fill(2)], "layer order kept");
  assert.deepEqual(fast[7], { layer: 1, from: 1, to: 2 });
  assert.equal(stripeStep(18, 6, 3), null);
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
