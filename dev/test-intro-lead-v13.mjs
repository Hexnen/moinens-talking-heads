// Lead v13 pins (dev/intro-perf-lead-v13.md): the stand-in warm-up also loads the intro's faces (warmFonts) and paints the
// intro's impact once, unseen, dropping what it painted (freeArmed). Run: node dev/test-intro-lead-v13.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
const SW = await import("../scripts/spectacle/stand-warm.mjs");
const K = await import("../scripts/spectacle/intro-kit.mjs");
const src = (f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8");

await test("freeArmed: every drawing canvas and figure layer is emptied and let go; odd input is fine", () => {
  const cv = () => ({ width: 1584, height: 892 });
  const removed = [];
  const fig = { el: { width: 300, height: 300, remove() { removed.push(this); } } };
  const a = { plan: { frames: [{ cv: cv(), figEls: [] }, { cv: cv(), figEls: [fig] }, { cv: undefined }, null] } };
  const kept = a.plan.frames.slice(0, 2).map((f) => f.cv);
  assert.equal(SW.freeArmed(a), 3);
  for (const c of kept) assert.deepEqual([c.width, c.height], [0, 0]);
  assert.deepEqual([fig.el.width, fig.el.height, removed.length], [0, 0, 1]);
  assert.equal(a.plan.frames[0].cv, null);
  assert.equal(a.plan.frames[1].figEls, null);
  assert.equal(SW.freeArmed(null), 0);
  assert.equal(SW.freeArmed({}), 0);
  assert.equal(SW.freeArmed({ plan: { frames: [{ cv: { set width(v) { throw new Error("x"); } } }] } }), 1);
});

await test("warmFonts: asks for every intro face once per page; no font API is no throw", () => {
  const asked = [];
  globalThis.document = { documentElement: { clientHeight: 900 }, fonts: { load: (s) => { asked.push(s); return Promise.resolve([]); } } };
  try {
    assert.equal(SW.warmFonts(), true);
    assert.equal(SW.warmFonts(), false);
    assert.deepEqual(asked, K.fontSpecs(900));
    assert.equal(asked.length, 3);
  } finally { delete globalThis.document; }
});

await test("source pins: the pass loads the faces first; the warm-up rehearses the intro impact after I.warm, freed, busy-guarded", () => {
  const s = src("stand-warm.mjs");
  assert.match(s, /running = \(async \(\) => \{\s*try \{\s*warmFonts\(\);/);
  // lead v14 (dev/intro-perf-lead-v14.md): both in LETR steps now, the rehearsal freed in a finally (test-intro-lead-v14.mjs)
  const iw = s.indexOf('"warm", () => I.warm?.(c, { steps: true })'), re = s.indexOf('"rehearse", () => I.prepare({ ...hitSpec("stand-warm"), subject: c }, { steps: true })');
  assert.ok(iw > 0 && re > iw, "rehearse after I.warm");
  assert.match(s.slice(iw, re), /await idle\(\);\s*if \(busy\(\)\) return;/);
});

await test("afterFrames / drainAnimations defer: nothing in the caller's task, the queue a frame on; past the deadline at once", async () => {
  const frames = [];
  globalThis.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
  globalThis.document = { timeline: {} };
  const tick = async () => { const f = frames.splice(0); for (const x of f) x(performance.now()); await new Promise((r) => setTimeout(r, 2)); };
  try {
    const seen = [];
    K.afterFrames(2, () => seen.push("a"));
    await new Promise((r) => setTimeout(r, 2)); assert.deepEqual(seen, []);
    await tick(); assert.deepEqual(seen, []);
    await tick(); assert.deepEqual(seen, ["a"]);
    // a pinned clock queues; defer leaves the first step to the next frame
    const made = [], node = { animate: () => { made.push(1); return {}; } };
    K.showClock(performance.now() + 500); K.deferAnimations();
    for (let i = 0; i < 3; i++) K.anim(node, [{}, {}], 0, 100, 0);
    assert.equal(K.drainAnimations({ deadline: performance.now() + 400, defer: true }), 3);
    assert.equal(made.length, 0);
    await tick(); assert.equal(made.length, 3);
    // a deadline already passed: at once, in the caller's task
    K.deferAnimations(); K.anim(node, [{}, {}], 0, 100, 0);
    K.drainAnimations({ deadline: performance.now() - 1, defer: true });
    assert.equal(made.length, 4);
    // no defer: the old way (first step in the caller's task)
    K.deferAnimations(); K.anim(node, [{}, {}], 0, 100, 0);
    K.drainAnimations({ deadline: performance.now() + 400 });
    assert.equal(made.length, 5);
  } finally { K.showClock(null); delete globalThis.requestAnimationFrame; delete globalThis.document; }
});

await test("source pins: a premount (over 100 ms ahead) splits the rumble words off two frames on; a late mount keeps one task", () => {
  const s = src("look-intro.mjs");
  assert.match(s, /const split = !!ctx\.premount && ctx\.startPage - performance\.now\(\) > 100;/);
  assert.match(s, /drainAnimations\(\{ deadline: ctx\.startPage - 12, alive: \(\) => root\.isConnected, defer: true \}\)/);
  assert.match(s, /if \(later\) afterFrames\(2, \(\) => \{ if \(gone \|\| !root\.isConnected\) return;/);
  assert.match(s, /if \(split\) return \{ handles: \[\.\.\.\(hit \? \[hit, wave\] : \[\]\), \.\.\.\(lay\.handles \?\? \[\]\)\], later: \(\) => rumble\(ctx, S, lay, seed\) \};/);
  assert.match(s, /destroy\(\) \{\s*gone = true;/);
});

if (failed) { console.log(`${failed} failed`); process.exit(1); }
console.log("all ok");
