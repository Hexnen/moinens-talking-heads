// Stage reducer (scripts/state.mjs). Run from the module folder: node dev/test-state.mjs
import assert from "node:assert/strict";
import { applyOp, normalizeState, emptyState, cleanPath, cleanUuid, rememberedEmotion, stagedFor } from "../scripts/state.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
let n = 0;
const ctx = { newId: () => `id${++n}` };
const run = (s, ...ops) => ops.reduce((st, op) => applyOp(st, op, ctx).state, s);
const guard = (i) => ({ actorUuid: "Actor.guard", tokenUuid: `Scene.s1.Token.t${i}`, name: `Guard ${i}`, img: "worlds/w/guard.webp" });

test("normalize: garbage becomes an empty state", () => {
  for (const raw of [null, 3, "x", [], { order: "x" }]) assert.deepEqual(normalizeState(raw), emptyState());
});

test("show adds an entry with rev+1, a second show of the same token updates in place", () => {
  n = 0;
  const a = applyOp(null, { type: "show", entry: guard(1) }, ctx);
  assert.equal(a.changed, true); assert.equal(a.state.rev, 1); assert.deepEqual(a.state.order, ["id1"]);
  const b = applyOp(a.state, { type: "show", entry: { ...guard(1), name: "Captain" } }, ctx);
  assert.equal(b.result.updated, true); assert.equal(b.state.order.length, 1); assert.equal(b.state.entries.id1.name, "Captain");
});

test("five guards from one actor are five entries", () => {
  n = 0;
  const s = run(null, ...[1, 2, 3, 4, 5].map((i) => ({ type: "show", entry: guard(i) })));
  assert.equal(s.order.length, 5);
  assert.equal(new Set(s.order.map((id) => s.entries[id].tokenUuid)).size, 5);
});

test("an actor staged without a token is matched by actor, not merged with its tokens", () => {
  n = 0;
  const s = run(null, { type: "show", entry: guard(1) }, { type: "show", entry: { actorUuid: "Actor.guard", name: "G", img: "a.webp" } },
    { type: "show", entry: { actorUuid: "Actor.guard", name: "G2" } });
  assert.equal(s.order.length, 2);
  assert.equal(s.entries.id2.name, "G2");
});

test("same op twice = same state (absolute operations)", () => {
  n = 0;
  const s = run(null, { type: "show", entry: guard(1) });
  const once = applyOp(s, { type: "set", id: "id1", patch: { flip: true } }, ctx);
  const twice = applyOp(once.state, { type: "set", id: "id1", patch: { flip: true } }, ctx);
  assert.equal(once.changed, true); assert.equal(twice.changed, false); assert.equal(twice.state.rev, once.state.rev);
});

test("hide removes the entry and releases a pin on it", () => {
  n = 0;
  const s = run(null, { type: "show", entry: guard(1) }, { type: "pin", id: "id1" }, { type: "hide", id: "id1" });
  assert.deepEqual(s.order, []); assert.equal(s.pin, null);
});

test("reorder: unknown ids dropped, missing ones kept at the end, duplicates ignored", () => {
  n = 0;
  const s = run(null, ...[1, 2, 3].map((i) => ({ type: "show", entry: guard(i) })), { type: "reorder", order: ["id3", "zz", "id3", "id1"] });
  assert.deepEqual(s.order, ["id3", "id1", "id2"]);
});

test("show at a position inserts there", () => {
  n = 0;
  const s = run(null, { type: "show", entry: guard(1) }, { type: "show", entry: guard(2) }, { type: "show", entry: guard(3), at: 0 });
  assert.deepEqual(s.order, ["id3", "id1", "id2"]);
});

test("errors leave the state unchanged", () => {
  n = 0;
  const s = run(null, { type: "show", entry: guard(1) });
  for (const op of [{ type: "hide", id: "nope" }, { type: "pin", id: "nope" }, { type: "boom" }, { type: "combatView", view: "huge" },
    { type: "show", entry: { name: "nobody" } }, { type: "set", id: "id1", patch: 5 }]) {
    const r = applyOp(s, op, ctx);
    assert.equal(r.changed, false); assert.ok(r.result?.error, JSON.stringify(op)); assert.deepEqual(r.state, s);
  }
});

test("input is never mutated", () => {
  n = 0;
  const s = run(null, { type: "show", entry: guard(1) });
  const copy = structuredClone(s);
  applyOp(s, { type: "clear" }, ctx); applyOp(s, { type: "set", id: "id1", patch: { name: "X" } }, ctx);
  assert.deepEqual(s, copy);
});

test("unsafe paths and uuids are refused; numbers clamped", () => {
  for (const p of ["javascript:alert(1)", "data:image/png;base64,AA", "file:///c:/x.png", "a\"><img src=x>.webp"]) assert.equal(cleanPath(p), "");
  assert.equal(cleanPath("worlds/w/a b.webp"), "worlds/w/a b.webp");
  assert.equal(cleanPath("https://x.test/a.webp"), "https://x.test/a.webp");
  assert.equal(cleanUuid("Actor.<b>"), ""); assert.equal(cleanUuid("Scene.a.Token.b"), "Scene.a.Token.b");
  n = 0;
  const s = run(null, { type: "show", entry: { ...guard(1), scale: 99, offsetY: -9, name: "<b>x</b>".repeat(50) } });
  assert.equal(s.entries.id1.scale, 2); assert.equal(s.entries.id1.offsetY, -0.5); assert.ok(s.entries.id1.name.length <= 80);
});

test("normalize keeps order and entries in agreement and caps the count", () => {
  const entries = {}; const order = [];
  for (let i = 0; i < 40; i++) { entries[`e${i}`] = { ...guard(i), id: `e${i}` }; order.push(`e${i}`); }
  order.push("ghost", "e1");
  const s = normalizeState({ order, entries, pin: "ghost", rev: 7, combatView: "full" });
  assert.equal(s.order.length, 24); assert.equal(s.pin, null); assert.equal(s.rev, 7); assert.equal(s.combatView, "full");
  assert.ok(s.order.every((id) => s.entries[id]));
});

test("combat view is absolute and validated", () => {
  const s = run(null, { type: "combatView", view: "hidden" });
  assert.equal(s.combatView, "hidden");
  assert.equal(applyOp(s, { type: "combatView", view: "hidden" }, ctx).changed, false);
});

test("a re-shown character returns to its old place (hide, and after clear in any order)", () => {
  n = 0;
  const tok = (s) => s.order.map((id) => s.entries[id].tokenUuid.slice(-2));
  let s = run(null, ...[1, 2, 3, 4].map((i) => ({ type: "show", entry: guard(i) })));
  s = run(s, { type: "hide", id: "id2" }, { type: "show", entry: guard(5) }, { type: "show", entry: guard(2) });
  assert.deepEqual(tok(s), ["t1", "t2", "t3", "t4", "t5"]);
  s = run(s, { type: "clear" }, ...[4, 2, 5, 1, 3].map((i) => ({ type: "show", entry: guard(i) })));
  assert.deepEqual(tok(s), ["t1", "t2", "t3", "t4", "t5"]);
  s = run(s, { type: "show", entry: guard(9) }, { type: "hide", id: s.order[0] }, { type: "show", entry: guard(1), at: 3 });
  assert.equal(tok(s)[3], "t1", "an explicit at still wins");
  assert.deepEqual(normalizeState(JSON.parse(JSON.stringify(s))).slots, s.slots);
});

test("re-showing a standing entry keeps its expression (img / depth / emotion) unless named explicitly", () => {
  n = 0;
  const neutral = { ...guard(1), img: "x/neutral.webp", depth: "x/neutral_d.webp", emotion: "neutral" };
  let s = run(null, { type: "show", entry: neutral }, { type: "set", id: "id1", patch: { emotion: "smile", img: "x/smile.webp", depth: "x/smile_d.webp" } });
  // toggleSelected / api.show again: entryFor gives the default look again, plus a new name
  s = run(s, { type: "show", entry: { ...neutral, name: "Captain" } });
  assert.equal(s.entries.id1.emotion, "smile"); assert.equal(s.entries.id1.img, "x/smile.webp"); assert.equal(s.entries.id1.depth, "x/smile_d.webp");
  assert.equal(s.entries.id1.name, "Captain", "other fields still update in place");
  s = run(s, { type: "show", entry: { ...neutral, emotion: "angry", img: "x/angry.webp", depth: "" }, explicit: ["emotion", "img", "depth"] });
  assert.equal(s.entries.id1.emotion, "angry"); assert.equal(s.entries.id1.img, "x/angry.webp"); assert.equal(s.entries.id1.depth, "");
});

test("toggleSelected with one new token: the tokens already up keep their expressions", () => {
  n = 0;
  const look = (i, k) => ({ ...guard(i), img: `x/${k}.webp`, depth: `x/${k}_d.webp`, emotion: k });
  let s = run(null, { type: "show", entry: look(1, "neutral") }, { type: "show", entry: look(2, "neutral") },
    { type: "set", id: "id1", patch: { emotion: "angry", img: "x/angry.webp", depth: "x/angry_d.webp" } },
    { type: "set", id: "id2", patch: { emotion: "sad", img: "x/sad.webp", depth: "x/sad_d.webp" } });
  const before = structuredClone(s.entries);
  s = run(s, ...[1, 2, 3].map((i) => ({ type: "show", entry: look(i, "neutral") })));
  assert.deepEqual(s.entries.id1, before.id1); assert.deepEqual(s.entries.id2, before.id2);
  assert.equal(s.entries.id3.emotion, "neutral");
});

test("the expression is remembered when a character leaves the stage (hide and clear) and survives normalize", () => {
  n = 0;
  let s = run(null, { type: "show", entry: { ...guard(1), emotion: "neutral" } }, { type: "show", entry: { ...guard(2), emotion: "neutral" } },
    { type: "set", id: "id1", patch: { emotion: "smile" } }, { type: "hide", id: "id1" });
  assert.equal(rememberedEmotion(s, guard(1)), "smile");
  s = run(s, { type: "set", id: "id2", patch: { emotion: "determined" } }, { type: "clear" });
  assert.equal(rememberedEmotion(s, guard(2)), "determined");
  assert.equal(rememberedEmotion(normalizeState(JSON.parse(JSON.stringify(s))), guard(1)), "smile");
  assert.equal(rememberedEmotion(s, guard(7)), "", "never on stage: nothing remembered");
  const bad = normalizeState({ slots: { "t:x": { l: null, r: null, emotion: { evil: 1 } } } });
  assert.equal(bad.slots["t:x"].emotion, undefined);
});

test("stagedFor: own token entry; a linked token also any entry of its actor; an unlinked one only its own", () => {
  n = 0;
  const s = run(null, { type: "show", entry: guard(1) }, { type: "show", entry: { actorUuid: "Actor.hero", name: "Hero", img: "h.webp" } });
  assert.equal(stagedFor(s, { actorUuid: "Actor.guard", tokenUuid: "Scene.s1.Token.t1" })?.id, "id1");
  assert.equal(stagedFor(s, { actorUuid: "Actor.guard", tokenUuid: "Scene.s1.Token.t2" }), null, "another goblin is not on stage");
  assert.equal(stagedFor(s, { actorUuid: "Actor.hero", tokenUuid: "Scene.s1.Token.h", linked: true })?.id, "id2");
  assert.equal(stagedFor(s, { actorUuid: "Actor.hero", tokenUuid: "Scene.s1.Token.h", linked: false }), null);
  assert.equal(stagedFor(null, { actorUuid: "Actor.hero" }), null);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
