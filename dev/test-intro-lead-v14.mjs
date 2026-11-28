// Lead v14 pins (dev/intro-perf-lead-v14.md): the stand-in warm-up and the intro's lead run LETR's warm-up (I.warm) and rehearsal
// (I.prepare) in steps (LETR 1.9.30 `{ steps: true }`), one ~2 ms step per idle slot, giving way the moment a show is asked for; an
// older LETR (no steps) does the work in the call, as before. Run: node dev/test-intro-lead-v14.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
const SW = await import("../scripts/spectacle/stand-warm.mjs");
const src = (f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8");
const stepper = (n) => { const s = { n, calls: [], cancelled: 0, step(ms) { s.calls.push(ms); s.n--; return s.n > 0; }, cancel() { s.cancelled++; } }; return s; };

await test("runSteps: steps until done, one step per slot, the slot's length passed on", async () => {
  const s = stepper(4);
  let slots = 0, note = null;
  const r = await SW.runSteps(s, { slot: async (ms) => { slots++; return ms - 0.5; }, ms: 2, note: (x) => { note = x; } });
  assert.equal(r, "done");
  assert.equal(slots, 4);
  assert.deepEqual(s.calls, [1.5, 1.5, 1.5, 1.5]);
  assert.equal(note.steps, 4);
  assert.equal(s.cancelled, 0);
});

await test("runSteps: a show asked for = cancel at once (before the next step), nothing more stepped", async () => {
  const s = stepper(100);
  let k = 0;
  const r = await SW.runSteps(s, { slot: async (ms) => ms, stop: () => ++k > 3 });
  assert.equal(r, "stopped");
  assert.equal(s.cancelled, 1);
  assert.ok(s.calls.length <= 2, `stepped ${s.calls.length} times after the stop`);
});

await test("runSteps: the stop is checked again after the idle wait (a show asked for while waiting)", async () => {
  const s = stepper(100);
  let busy = false;
  const r = await SW.runSteps(s, { slot: async (ms) => { busy = true; return ms; }, stop: () => busy });
  assert.equal(r, "stopped");
  assert.equal(s.calls.length, 0);
  assert.equal(s.cancelled, 1);
});

await test("runSteps: an older LETR (a number, an armed impact without step, nothing) = 'none', no throw", async () => {
  assert.equal(await SW.runSteps(42), "none");
  assert.equal(await SW.runSteps({ plan: { frames: [] } }), "none");
  assert.equal(await SW.runSteps(undefined), "none");
  assert.equal(await SW.runSteps(null), "none");
});

await test("runSteps: a step that throws ends it as done (LETR keeps nothing half done; the show works it out)", async () => {
  const s = { step() { throw new Error("x"); } };
  assert.equal(await SW.runSteps(s, { slot: async (ms) => ms }), "done");
});

await test("STEP_MS fits a 165 Hz frame with room", () => {
  assert.ok(SW.STEP_MS > 0 && SW.STEP_MS <= 3);
});

await test("stand-warm asks LETR for steps (warm and rehearsal), stops on busy, frees the rehearsal either way", () => {
  const s = src("stand-warm.mjs");
  assert.match(s, /I\.warm\?\.\(c, \{ steps: true \}\)/);
  assert.match(s, /I\.prepare\(\{ \.\.\.hitSpec\("stand-warm"\), subject: c \}, \{ steps: true \}\)/);
  assert.match(s, /runSteps\(s, \{ stop: busy, slot: idleStep/);
  assert.match(s, /finally \{ freeArmed\(a\); \}/);
});

await test("the intro's lead warms its subject in steps and drops it when the start comes first", () => {
  const s = src("look-intro.mjs");
  assert.match(s, /I\.warm\?\.\(spec\.subject, \{ steps: true \}\)/);
  assert.match(s, /await runSteps\(w, \{ stop: gone, slot: idleStep \}\)/);
});

console.log(failed ? `${failed} FAILED` : "all ok");
process.exit(failed ? 1 : 0);
