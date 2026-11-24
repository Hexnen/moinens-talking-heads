// Byte-counted LRU of the GPU textures and preloaded files (scripts/expr/lru.mjs). Run: node dev/test-expr-lru.mjs
import assert from "node:assert/strict";
import { SizedLru, MB, GPU_BUDGET, rgba8MipBytes, rgba16fBytes } from "../scripts/expr/lru.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

test("counts bytes; set replaces without onEvict; resize changes the count", () => {
  const freed = [];
  const c = new SizedLru({ budget: 100, onEvict: (k) => freed.push(k) });
  c.set("a", 1, 30); c.set("b", 2, 30);
  assert.equal(c.bytes, 60);
  c.set("a", 3, 10);
  assert.equal(c.bytes, 40); assert.deepEqual(freed, []);
  c.resize("b", 50);
  assert.equal(c.bytes, 60);
  c.resize("nope", 5); c.set("z", 0, -4); c.set("y", 0, NaN);
  assert.equal(c.bytes, 60);
});

test("nothing is evicted on insert; trim evicts the coldest first until it fits", () => {
  const freed = [];
  const c = new SizedLru({ budget: 100, onEvict: (k) => freed.push(k) });
  for (const k of ["a", "b", "c", "d"]) c.set(k, k, 40);
  assert.equal(c.bytes, 160); assert.deepEqual(freed, []);
  c.get("a"); // a is now the most recent
  assert.deepEqual(c.trim(), ["b", "c"]);
  assert.deepEqual(freed, ["b", "c"]);
  assert.equal(c.bytes, 80);
  assert.deepEqual(c.keys(), ["d", "a"]);
});

test("peek does not change the order, get / touch do", () => {
  const c = new SizedLru({ budget: 50 });
  c.set("a", 1, 30); c.set("b", 2, 30);
  c.peek("a");
  assert.deepEqual(c.trim(), ["a"]);
  c.set("a", 1, 30); c.touch("b");
  assert.deepEqual(c.trim(), ["a"]);
});

test("protected entries are never evicted, even when they alone are over the budget", () => {
  const c = new SizedLru({ budget: 50 });
  for (const k of ["shown1", "old", "shown2", "loading"]) c.set(k, k, 30);
  const keep = new Set(["shown1", "shown2", "loading"]);
  assert.deepEqual(c.trim((k) => keep.has(k)), ["old"]);
  assert.equal(c.bytes, 90, "over budget with only protected entries left");
  assert.deepEqual(c.trim((k) => keep.has(k)), []);
});

test("delete frees once; clear frees all (or none after a lost context)", () => {
  const freed = [];
  const c = new SizedLru({ budget: 100, onEvict: (k) => freed.push(k) });
  c.set("a", 1, 10); c.set("b", 2, 10); c.set("c", 3, 10);
  assert.equal(c.delete("a"), true); assert.equal(c.delete("a"), false);
  c.clear({ free: false });
  assert.deepEqual(freed, ["a"]); assert.equal(c.bytes, 0); assert.equal(c.size, 0);
  c.set("d", 4, 10); c.clear();
  assert.deepEqual(freed, ["a", "d"]);
});

test("the plan's numbers: one expression ~13 MB on the GPU, 128 MB holds 9 of them", () => {
  const img = rgba8MipBytes(941, 1672), map = rgba16fBytes(576, 1024);
  assert.ok(Math.abs(img / MB - 8.0) < 0.1, `picture ${img / MB}`);   // 941*1672*4*4/3 = 8.0 MiB (8.4 MB)
  assert.ok(Math.abs(map / MB - 4.5) < 0.01, `map ${map / MB}`);      // 576*1024*8 = 4.5 MiB (4.7 MB)
  assert.equal(GPU_BUDGET, 128 * MB);
  assert.equal(Math.floor(GPU_BUDGET / (img + map)), 10);
});

test("a stage cycling through 3 sets x 8 expressions stays within the budget (only the shown look protected)", () => {
  const c = new SizedLru({ budget: GPU_BUDGET });
  const img = rgba8MipBytes(941, 1672), map = rgba16fBytes(576, 1024);
  let peak = 0;
  for (const s of ["a", "b", "c"]) for (let k = 0; k < 8; k++) {
    const shown = new Set([`i:${s}${k}`, `d:${s}${k}`]);
    c.set(`i:${s}${k}`, 1, img); c.set(`d:${s}${k}`, 1, map);
    c.trim((key) => shown.has(key));
    peak = Math.max(peak, c.bytes);
  }
  assert.ok(peak <= GPU_BUDGET, `peak ${peak / MB} MB`);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
