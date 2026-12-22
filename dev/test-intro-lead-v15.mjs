// Lead v15 (dev/intro-perf-lead-v15.md): the intro's impact asks LETR to paint its drawings on graphics-card canvases (LETR 1.9.31
// spec `paint: "gpu"`), so no drawing is rastered or read back on the page's thread in the lead. A localStorage switch
// ("mth.letrPaint" = "cpu") gives LETR's old software path for A/B measurements. Run: node dev/test-intro-lead-v15.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const K = await import("../scripts/spectacle/intro-kit.mjs");

await test("hitSpec asks LETR for the graphics-card paint by default", async () => {
  store.clear();
  assert.equal(K.letrPaint(), "gpu");
  assert.equal(K.hitSpec("x").paint, "gpu");
  assert.equal(K.hitSpec("x", K.impactAlong(-13), ["#112233", "#445566"]).paint, "gpu");
});

await test("the A/B switch mth.letrPaint = cpu gives the old software path (no paint key at all)", async () => {
  store.set("mth.letrPaint", "cpu");
  assert.equal(K.letrPaint(), null);
  assert.ok(!("paint" in K.hitSpec("x")));
  store.set("mth.letrPaint", "anything");
  assert.equal(K.hitSpec("x").paint, "gpu");
  store.clear();
});

await test("no storage (or a throwing one) = the default", async () => {
  const ls = globalThis.localStorage;
  globalThis.localStorage = { getItem() { throw new Error("denied"); } };
  try { assert.equal(K.letrPaint(), "gpu"); } finally { globalThis.localStorage = ls; }
  delete globalThis.localStorage;
  try { assert.equal(K.letrPaint(), "gpu"); } finally { globalThis.localStorage = ls; }
});

await test("the rest of the intro's spec is unchanged (no figures, hit-stop or punch from LETR)", async () => {
  const s = K.hitSpec("x");
  assert.equal(s.figures, false); assert.equal(s.hitstop, false); assert.equal(s.punch, false);
  assert.deepEqual(s.frames.map((f) => f.type), ["slam", "shadow", "lines"]);
});

await test("the stand-in rehearsal and the shows go through hitSpec (so they all paint on the card)", async () => {
  const sw = readFileSync(new URL("../scripts/spectacle/stand-warm.mjs", import.meta.url), "utf8");
  const li = readFileSync(new URL("../scripts/spectacle/look-intro.mjs", import.meta.url), "utf8");
  const kit = readFileSync(new URL("../scripts/spectacle/intro-kit.mjs", import.meta.url), "utf8");
  assert.match(sw, /I\.prepare\(\{ \.\.\.hitSpec\("stand-warm"\), subject: c \}, \{ steps: true \}\)/);
  assert.match(li, /const spec = \{ \.\.\.hitSpec\(/);
  assert.match(kit, /I\.play\(\{ \.\.\.hitSpec\(seed, impact, colors, I\)/);
});

await test("LETR (the module's engine copy) knows paint: \"gpu\" (1.9.31+)", async () => {
  let ix = null;
  for (const p of ["../../moinen-maps/scripts/letters/impact/index.mjs", "../../invincible-plus-ultra/scripts/letters/impact/index.mjs"]) {
    try { ix = readFileSync(new URL(p, import.meta.url), "utf8"); break; } catch { /* that module is not installed */ }
  }
  if (!ix) { console.log("     (no LETR copy next to this module: skipped)"); return; }
  assert.match(ix, /gpu: spec\.paint === "gpu"/);
  assert.match(ix, /function gpuKick\(c\)/);
});

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log("all ok");
