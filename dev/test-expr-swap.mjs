// Expression swap timing (scripts/expr/swap.mjs). Run from the module folder: node dev/test-expr-swap.mjs
import assert from "node:assert/strict";
import { xfWeights, xfAlpha, xfAlphaOldOnTop, planSwap, sameLook, lookOf, XF_HOLD, xfMode, xfHold, glLayers, looksInUse } from "../scripts/expr/swap.mjs";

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

test("mixed swap, old (GL) on top: the new layer is full first (hold .3), the old fades over 70%, no dip", () => {
  const hold = 1 - XF_HOLD;
  assert.equal(xfWeights(hold - 0.01, hold).prev, 1);
  assert.equal(xfWeights(hold, hold).next, 1);
  for (let i = 0; i <= 100; i++) {
    const t = i / 100;
    assert.ok(Math.abs(xfAlphaOldOnTop(1, t, hold) - 1) < 1e-9, `opaque at t=${t}`);
    assert.ok(xfAlphaOldOnTop(0.5, t, hold) >= 0.5 - 1e-9, `edge at t=${t}`);
  }
  // where both cover a pixel the top (old) layer's fade is what is seen: with hold .3 it takes 70% of the time
  const seen = (hold) => { let n = 0; for (let i = 0; i <= 100; i++) { const w = xfWeights(i / 100, hold).prev; if (w > 0.001 && w < 0.999) n++; } return n; };
  assert.ok(seen(hold) > 60 && seen(XF_HOLD) < 30, `${seen(hold)} / ${seen(XF_HOLD)}`);
  let p = xfWeights(0, hold);
  for (let i = 1; i <= 100; i++) { const w = xfWeights(i / 100, hold); assert.ok(w.next >= p.next - 1e-12 && w.prev <= p.prev + 1e-12); p = w; }
});

test("mode: both on the GPU = gl, one = mix, none / no renderer = dom; the hold follows the stacking", () => {
  const all = () => true, none = () => false, onlyA = (l) => l === A;
  assert.equal(xfMode(A, B, all), "gl");
  assert.equal(xfMode(A, C, all), "mix", "depth -> flat");
  assert.equal(xfMode(C, A, all), "mix", "flat -> depth");
  assert.equal(xfMode(C, { img: "d.webp", depth: "" }, all), "dom");
  assert.equal(xfMode(A, B, none), "dom", "no depth renderer");
  assert.equal(xfMode(A, B, onlyA), "mix", "the new map failed to load: its picture is drawn flat");
  assert.equal(xfMode(A, B), "dom");
  assert.equal(xfHold("mix", A), 1 - XF_HOLD, "old in GL = on top");
  assert.equal(xfHold("mix", C), XF_HOLD);
  assert.equal(xfHold("gl", A), XF_HOLD); assert.equal(xfHold("dom", C), XF_HOLD);
});

test("GL layers: what the canvas draws in each mode (bottom first)", () => {
  const at = (t) => () => t;
  assert.deepEqual(glLayers({ look: A }), [[A, 1]]);
  assert.deepEqual(glLayers({ look: C }), []);
  assert.deepEqual(glLayers({ entry: { img: "a.webp", depth: "a_d.webp", name: "x" } }), [[A, 1]], "waiting: the entry");
  assert.deepEqual(glLayers({ look: A, xf: { mode: "dom", to: C, progress: at(0.5) } }), []);
  const gl = glLayers({ look: A, xf: { mode: "gl", to: B, hold: XF_HOLD, progress: at(0.35) } });
  assert.deepEqual(gl.map(([l]) => l), [A, B]);
  assert.equal(gl[0][1], 1); assert.ok(gl[1][1] > 0.4 && gl[1][1] < 0.6);
  const out = glLayers({ look: A, xf: { mode: "mix", to: C, hold: 1 - XF_HOLD, progress: at(0.65) } });
  assert.deepEqual(out.map(([l]) => l), [A], "depth -> flat: only the old one, fading");
  assert.ok(out[0][1] > 0 && out[0][1] < 1);
  const inn = glLayers({ look: C, xf: { mode: "mix", to: A, hold: XF_HOLD, progress: at(0.35) } });
  assert.deepEqual(inn.map(([l]) => l), [A], "flat -> depth: only the new one, fading in");
  assert.ok(inn[0][1] > 0.4 && inn[0][1] < 0.6);
});

test("looks in use: shown, fading to, loading, and the entry while waiting (the caches never evict these)", () => {
  assert.deepEqual(looksInUse({ look: A, xf: { to: B }, pending: C }), [A, B, C]);
  assert.deepEqual(looksInUse({ look: A, entry: { img: "b.webp", depth: "b_d.webp" } }), [A]);
  assert.deepEqual(looksInUse({ waiting: true, entry: { img: "b.webp", depth: "b_d.webp" } }), [B]);
  assert.deepEqual(looksInUse({}), []);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
