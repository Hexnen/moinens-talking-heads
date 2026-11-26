// v9 perf: the GPU warm-up's pure parts (scripts/spectacle/gpu-warm.mjs). Run from the module folder: node dev/test-gpu-warm.mjs
import assert from "node:assert/strict";
import { warmSignature, needsWarm, staggerStarts, warmPayload, WARM_VARIANTS, WARM_MS, CLASH_GAP, WARM_VERSION } from "../scripts/spectacle/gpu-warm.mjs";
import { INTRO_VARIANTS } from "../scripts/spectacle/intro-variants.mjs";
import { variantBeats } from "../scripts/spectacle/intro-layout.mjs";
import { normalizeTimeline } from "../scripts/spectacle/timeline.mjs";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

test("signature: version, browser and GPU, each change gives another", () => {
  const a = warmSignature({ browser: "Chrome/142.0.7444.60", gpu: "ANGLE (NVIDIA RTX 3070 Ti)" });
  assert.equal(a, `v${WARM_VERSION}|Chrome/142.0.7444.60|ANGLE (NVIDIA RTX 3070 Ti)`);
  assert.notEqual(a, warmSignature({ browser: "Chrome/142.0.7444.61", gpu: "ANGLE (NVIDIA RTX 3070 Ti)" }));
  assert.notEqual(a, warmSignature({ browser: "Chrome/142.0.7444.60", gpu: "ANGLE (AMD)" }));
  assert.notEqual(a, warmSignature({ version: WARM_VERSION + 1, browser: "Chrome/142.0.7444.60", gpu: "ANGLE (NVIDIA RTX 3070 Ti)" }));
  assert.equal(warmSignature({}), `v${WARM_VERSION}||`);
});

test("needsWarm: once per signature; never when off, on a still or no-show seat, or reduced motion", () => {
  const s = warmSignature({ browser: "b", gpu: "g" });
  assert.equal(needsWarm(null, s), true);
  assert.equal(needsWarm("v0|b|g", s), true);
  assert.equal(needsWarm(s, s), false);
  assert.equal(needsWarm("off", s), false);
  assert.equal(needsWarm(null, s, { mode: "static" }), false);
  assert.equal(needsWarm(null, s, { mode: "off" }), false);
  assert.equal(needsWarm(null, s, { reduced: true }), false);
});

test("staggerStarts: every blow at least the gap after the one before, the first at 0, none earlier than needed", () => {
  assert.deepEqual(staggerStarts([]), []);
  assert.deepEqual(staggerStarts([800]), [0]);
  const c = [700, 400, 1500, 900], s = staggerStarts(c, 1000);
  assert.equal(s[0], 0);
  const blows = c.map((x, i) => s[i] + x);
  for (let i = 1; i < blows.length; i++) assert.ok(blows[i] - blows[i - 1] >= 1000 - 1e-9, `blow ${i} ${blows[i]} after ${blows[i - 1]}`);
  // a blow already far enough after the one before starts at once
  assert.deepEqual(staggerStarts([100, 5000], 1000), [0, 0]);
  for (const x of s) assert.ok(x >= 0);
});

test("the rehearsal: every playable variant, its blows a flash window apart, the whole well under 10 s", () => {
  const ids = INTRO_VARIANTS.map((v) => v.id ?? v);
  for (const v of WARM_VARIANTS) assert.ok(ids.includes(v), `${v} is a variant`);
  for (const v of ids) assert.ok(WARM_VARIANTS.includes(v), `variant ${v} is rehearsed`);
  assert.ok(CLASH_GAP > 1000, "LETR's flash window is 1000 ms");
  const tls = WARM_VARIANTS.map((v) => normalizeTimeline(variantBeats(v, WARM_MS, false), WARM_MS, false));
  const starts = staggerStarts(tls.map((t) => t.clashMs));
  const total = Math.max(...tls.map((t, i) => starts[i] + t.endMs));
  assert.ok(total < 10000, `rehearsal ${total} ms`);
  console.log(`     rehearsal: starts ${starts.map(Math.round).join(", ")} ms, ends at ${Math.round(total)} ms`);
});

test("warmPayload: a full intro (pose, picture, title, quote) with the variant asked for", () => {
  for (const v of WARM_VARIANTS) {
    const p = warmPayload(v);
    assert.equal(p.variant, v);
    assert.ok(p.pose && p.img && p.title && p.quote && p.name);
  }
});

console.log(`${passed} passed`);
