// Expressions data (scripts/expr/art.mjs). Run from the module folder: node dev/test-expr-art.mjs
import assert from "node:assert/strict";
import { normalizeArt, resolveExpression, listExpressions, expressionPatch, expressionDenied, makeThrottle, EMOTIONS, SET } from "../scripts/expr/art.mjs";
import { applyOp } from "../scripts/state.mjs";

let passed = 0;
const pending = [];
const test = (name, fn) => {
  const done = () => { passed++; console.log(`ok   ${name}`); };
  const fail = (e) => { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; };
  try { const r = fn(); if (r?.then) pending.push(r.then(done, fail)); else done(); } catch (e) { fail(e); }
};

const dir = "modules/moinens-talking-heads/dev/fixtures/expr/rudy";
const v2 = () => ({
  v: 2, displayName: "Rudy", heightMul: 1.1, flip: true,
  sets: { base: {
    id: "fx1", canvas: { w: 941, h: 1672 }, default: "neutral", order: ["neutral", "smile", "angry"],
    items: {
      neutral: { label: "Neutralna", img: `${dir}/neutral.webp`, depth: `${dir}/neutral_depth.webp`, origin: "fixture" },
      smile: { label: "", img: `${dir}/smile.webp`, depth: `${dir}/smile_depth.webp`, origin: "fixture" },
      angry: { img: `${dir}/angry.webp`, depth: "" }
    } } }
});

test("the catalogue has the 9 emotions of the user's decision (8 basic + determined)", () => {
  assert.equal(EMOTIONS.length, 9);
  for (const k of ["neutral", "smile", "laugh", "sad", "angry", "surprise", "shy", "worry", "determined"]) assert.ok(EMOTIONS.includes(k), k);
});

test("v2 passes through clean; bust fields kept", () => {
  const a = normalizeArt(v2());
  assert.equal(a.v, 2); assert.equal(a.displayName, "Rudy"); assert.equal(a.heightMul, 1.1); assert.equal(a.flip, true);
  assert.deepEqual(a.sets[SET].order, ["neutral", "smile", "angry"]);
  assert.deepEqual(a.sets[SET].canvas, { w: 941, h: 1672 });
  assert.equal(a.sets[SET].items.angry.depth, "");
  assert.equal(a.sets[SET].items.angry.origin, "upload", "unknown origin -> upload");
});

test("v1 -> v2: the cutout (else the original) and its map become 'neutral'; nothing else is invented", () => {
  const a = normalizeArt({ base: "worlds/w/p.webp", cutout: "worlds/w/p_cut.webp", depth: "worlds/w/p_depth.webp", displayName: "X" });
  assert.deepEqual(a.sets[SET].order, ["neutral"]);
  assert.deepEqual(resolveExpression(a), { key: "neutral", img: "worlds/w/p_cut.webp", depth: "worlds/w/p_depth.webp" });
  assert.equal(a.displayName, "X");
  const b = normalizeArt({ base: "worlds/w/p.webp" });
  assert.equal(resolveExpression(b).img, "worlds/w/p.webp");
  assert.equal(resolveExpression(normalizeArt({ displayName: "only a name" })).error, "noSet");
});

test("garbage never throws and yields an empty set", () => {
  for (const raw of [null, undefined, 3, "x", [], { v: 2, sets: 5 }, { v: 2, sets: { base: { items: [] } } }]) {
    const a = normalizeArt(raw);
    assert.equal(a.v, 2); assert.deepEqual(a.sets[SET].order, []);
    assert.equal(resolveExpression(a).error, "noSet");
  }
});

test("bad paths and bad keys are dropped; default falls back to neutral, else the first", () => {
  const raw = v2();
  const items = raw.sets.base.items;
  items.evil = { img: "javascript:alert(1)" };
  items["Bad Key"] = { img: `${dir}/x.webp` };
  items.blob = { img: "blob:http://x/1" };
  items.smile.depth = "data:image/png;base64,AA"; // bad depth: the expression stays, shown flat
  raw.sets.base.default = "evil";
  const a = normalizeArt(raw);
  assert.deepEqual(a.sets[SET].order, ["neutral", "smile", "angry"]);
  assert.equal(a.sets[SET].items.smile.depth, "");
  assert.equal(a.sets[SET].default, "neutral");
  delete raw.sets.base.items.neutral; raw.sets.base.order = ["smile", "angry"];
  assert.equal(normalizeArt(raw).sets[SET].default, "smile");
});

test("items missing from the order are appended; duplicates ignored; cap of 64", () => {
  const raw = v2(); raw.sets.base.order = ["smile", "smile"];
  assert.deepEqual(normalizeArt(raw).sets[SET].order, ["smile", "neutral", "angry"]);
  const many = { v: 2, sets: { base: { items: Object.fromEntries(Array.from({ length: 80 }, (_, i) => [`k${i}`, { img: `a/${i}.webp` }])) } } };
  assert.equal(normalizeArt(many).sets[SET].order.length, 64);
});

test("resolve: default for null/''; own depth per expression; unknown key -> noKey", () => {
  const a = normalizeArt(v2());
  assert.equal(resolveExpression(a, null).key, "neutral");
  assert.equal(resolveExpression(a, "").key, "neutral");
  assert.deepEqual(resolveExpression(a, "smile"), { key: "smile", img: `${dir}/smile.webp`, depth: `${dir}/smile_depth.webp` });
  assert.equal(resolveExpression(a, "angry").depth, "");
  assert.equal(resolveExpression(a, "nope").error, "noKey");
  assert.equal(resolveExpression(a, "../x").error, "noKey");
});

test("list keeps the order, labels fall back to the key, marks the default", () => {
  const l = listExpressions(normalizeArt(v2()));
  assert.deepEqual(l.map((x) => x.key), ["neutral", "smile", "angry"]);
  assert.equal(l[0].label, "Neutralna"); assert.equal(l[1].label, "smile"); assert.equal(l[0].isDefault, true);
});

test("expressionPatch -> a stage `set` that the reducer accepts", () => {
  const a = normalizeArt(v2());
  const p = expressionPatch(a, "smile");
  assert.deepEqual(p, { emotion: "smile", img: `${dir}/smile.webp`, depth: `${dir}/smile_depth.webp` });
  let n = 0; const ctx = { newId: () => `id${++n}` };
  const s1 = applyOp(null, { type: "show", entry: { actorUuid: "Actor.r", name: "R", ...expressionPatch(a, null) } }, ctx).state;
  const s2 = applyOp(s1, { type: "set", id: "id1", patch: p }, ctx);
  assert.equal(s2.changed, true);
  assert.equal(s2.state.entries.id1.img, p.img); assert.equal(s2.state.entries.id1.emotion, "smile"); assert.equal(s2.state.entries.id1.depth, p.depth);
  assert.equal(expressionPatch(a, "nope").error, "noKey");
});

test("permission: GM always; player only with the setting, an actor and ownership of base + token actor", () => {
  const entry = { actorUuid: "Actor.a", tokenUuid: "Scene.s.Token.t" };
  assert.equal(expressionDenied({ isGM: true, allowed: false, entry: {}, ownsBase: false, ownsToken: false }), "");
  assert.equal(expressionDenied({ isGM: false, allowed: false, entry, ownsBase: true, ownsToken: true }), "notPermitted");
  assert.equal(expressionDenied({ isGM: false, allowed: true, entry: { img: "a.webp" }, ownsBase: true, ownsToken: true }), "noActor");
  assert.equal(expressionDenied({ isGM: false, allowed: true, entry, ownsBase: true, ownsToken: false }), "notOwner");
  assert.equal(expressionDenied({ isGM: false, allowed: true, entry, ownsBase: false, ownsToken: true }), "notOwner");
  assert.equal(expressionDenied({ isGM: false, allowed: true, entry, ownsBase: true, ownsToken: true }), "");
});

test("throttle: one run per second per user; a burst ends on its LAST request", async () => {
  let t = 0; const timers = [];
  const thr = makeThrottle(1000, { now: () => t, timer: (f, ms) => timers.push({ f, at: t + ms }) });
  const runs = [];
  const go = (u, v) => thr(u, () => { runs.push(`${u}:${v}`); return v; });
  const a = go("u1", 1);
  t = 100; const b = go("u1", 2); t = 200; const c = go("u1", 3); const other = go("u2", 9);
  assert.equal(await a, 1);
  assert.deepEqual(await b, { superseded: true });
  assert.equal(await other, 9, "another user is not limited by u1");
  assert.equal(timers.length, 2);
  t = timers[1].at; timers[1].f(); timers[0].f(); // the superseded timer fires too: it must do nothing
  assert.equal(await c, 3);
  assert.deepEqual(runs, ["u1:1", "u2:9", "u1:3"]);
});

await Promise.all(pending);
console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
