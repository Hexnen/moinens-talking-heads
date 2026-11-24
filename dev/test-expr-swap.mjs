// Expression swap timing (scripts/expr/swap.mjs). Run from the module folder: node dev/test-expr-swap.mjs
import assert from "node:assert/strict";
import { xfWeights, xfAlpha, planSwap, sameLook, lookOf, XF_HOLD } from "../scripts/expr/swap.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const A = { img: "a.webp", depth: "a_d.webp" }, B = { img: "b.webp", depth: "b_d.webp" }, C = { img: "c.webp", depth: "" };

test("weights: start = only the old, end = only the new; the old holds until 70%", () => {
  assert.deepEqual(xfWeights(0), { next: 0, prev: 1 });
  assert.deepEqual(xfWeights(1), { next: 1, prev: 0 });
  assert.equal(xfWeights(XF_HOLD - 0.01).prev, 1);
  assert.ok(xfWeights(0.85).prev < 1 && xfWeights(0.85).prev > 0);
  for (const bad of [NaN, Infinity, 5]) assert.deepEqual(xfWeights(bad), { next: 1, prev: 0 });
  assert.deepEqual(xfWeights(-1), { next: 0, prev: 1 });
});

test("weights are monotonic (no flicker)", () => {
  let p = xfWeights(0);
  for (let i = 1; i <= 100; i++) { const w = xfWeights(i / 100); assert.ok(w.next >= p.next - 1e-12 && w.prev <= p.prev + 1e-12, `t=${i / 100}`); p = w; }
});

test("summed alpha never dips: opaque stays 1, a soft edge (a=.5) never drops below its own alpha", () => {
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    assert.ok(Math.abs(xfAlpha(1, t) - 1) < 1e-9, `opaque at t=${t}`);
    assert.ok(xfAlpha(0.5, t) >= 0.5 - 1e-9, `edge at t=${t}: ${xfAlpha(0.5, t)}`);
  }
});

test("plan: same look = nothing; new look = load; a newer request replaces the pending one", () => {
  assert.equal(planSwap({ look: A }, A), "none");
  assert.equal(planSwap({ look: A }, B), "load");
  assert.equal(planSwap({ look: A, pending: B }, B), "none", "already loading it");
  assert.equal(planSwap({ look: A, pending: B }, C), "load", "a newer swap cancels the older one");
  assert.equal(planSwap({ look: A, xf: { to: B } }, B), "none", "already fading to it");
  assert.equal(planSwap({ look: A, xf: { to: B } }, C), "load");
});

test("plan: back to the shown look while loading / fading = revert (drop the top layer)", () => {
  assert.equal(planSwap({ look: A, pending: B }, A), "revert");
  assert.equal(planSwap({ look: A, xf: { to: B } }, A), "revert");
});

test("a look is img + depth: the same picture with another map is a different look", () => {
  assert.equal(sameLook(A, { img: "a.webp", depth: "a_d.webp" }), true);
  assert.equal(sameLook(A, { img: "a.webp", depth: "" }), false);
  assert.equal(sameLook(null, A), false);
  assert.deepEqual(lookOf({ img: "x", depth: undefined, name: "n" }), { img: "x", depth: "" });
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
