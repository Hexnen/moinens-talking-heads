// The writer user on several pages (bughunt r5): every stage write of that user goes through the acting page's one queue,
// and the scene-change clear runs on the acting page only. The real writer.mjs runs on the real moinen-sync role + rpc (the
// vendored copy) with a fake page election whose result the test sets (dev/sync-stub.mjs). Since the sync pilot the "acting
// page / query to the own user / call order / hand-over" logic lives in the library's rpc.ask; this file checks that TH's
// writer still behaves the same through it. Run from the module folder: node dev/test-writer-tabs.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const stored = { v: null };
let wrote = 0;
const sent = [];
const me = { id: "me", isGM: true, query: async (q, p) => { sent.push([q, p.data.type]); return { ok: true, via: "query" }; } };
globalThis.foundry = { utils: { randomID: () => "rid" } };
globalThis.game = { user: me, users: { getDesignatedUser: () => me },
  settings: { get: () => stored.v, set: async (_m, _k, v) => { wrote++; stored.v = v; } } };

globalThis.__actingDelay = () => 0;   // the election answers through a real timer, as the old stub did
const W = await import("../scripts/writer.mjs");
W.registerWriter();

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

await test("the acting page of the writer user writes here", async () => {
  globalThis.__acting = true;
  const r = await W.stageOp({ type: "combatView", view: "full" });
  assert.equal(r.via, undefined); assert.equal(wrote, 1); assert.equal(sent.length, 0);
});

await test("another page of the writer user sends its op to the acting page (a query to its own user), never writes here", async () => {
  globalThis.__acting = false; wrote = 0;
  const r = await W.stageOp({ type: "combatView", view: "hidden" });
  assert.equal(r.via, "query"); assert.equal(wrote, 0);
  assert.deepEqual(sent, [["moinens-talking-heads.op", "combatView"]]);
});

await test("ops of one page keep their order although the election answers late and unevenly", async () => {
  globalThis.__acting = true; wrote = 0;
  const delays = [30, 0];
  globalThis.__actingDelay = () => delays.shift() ?? 0;
  const order = [];
  const set = game.settings.set;
  game.settings.set = async (m, k, v) => { order.push(v.combatView); return set(m, k, v); };
  await Promise.all([W.stageOp({ type: "combatView", view: "hidden" }), W.stageOp({ type: "combatView", view: "thumbs" })]);
  game.settings.set = set; globalThis.__actingDelay = () => 0;
  assert.deepEqual(order, ["hidden", "thumbs"]);
});

await test("cleanup TH-9: a hand-over that makes this user the writer still goes through its acting page (not written on a sibling page)", async () => {
  const keep = game.users.getDesignatedUser;
  let designated;
  const B = { id: "gmB", isGM: true, query: async () => { designated = me; throw new Error("notWriter"); } };
  designated = B; game.users.getDesignatedUser = () => designated;
  globalThis.__acting = false; wrote = 0; sent.length = 0;
  try {
    const r = await W.stageOp({ type: "combatView", view: "full" });
    assert.equal(r.via, "query"); assert.equal(wrote, 0, "this page is not the acting one: no write here");
    assert.deepEqual(sent, [["moinens-talking-heads.op", "combatView"]]);
  } finally { game.users.getDesignatedUser = keep; globalThis.__acting = true; }
});

await test("cleanup TH-9: showOp (show-writer.mjs) goes through the same library ask as stageOp (acting page, call order, hand-over)", () => {
  const src = readFileSync(new URL("../scripts/spectacle/show-writer.mjs", import.meta.url), "utf8");
  const showOp = src.slice(src.indexOf("export async function showOp"), src.indexOf("/* ---------------- the automatic VS"));
  assert.match(showOp, /return await askWriter\("show", op\)/);
  assert.doesNotMatch(showOp, /applyHere\(|\.query\(/, "no local write and no hand-written query beside the library");
  assert.match(src, /handleWriter\("show", onShow, \{ auth: \(user\) => !!user\?\.isGM \}\)/);
  const writer = readFileSync(new URL("../scripts/writer.mjs", import.meta.url), "utf8");
  assert.match(writer, /return askWriter\(IDEMPOTENT_OPS\.includes\(op\?\.type\) \? "set" : "op", op\)/);
});

await test("moinen-sync 0.2.0 (D17): `set` goes on its own idempotent query (same queue as op); op and show stay non-idempotent", async () => {
  const writer = readFileSync(new URL("../scripts/writer.mjs", import.meta.url), "utf8");
  assert.match(writer, /handleWriter\("set", onSet, \{ auth: \(user\) => !!user\?\.isGM, idempotent: true \}\)/);
  assert.match(writer, /handleWriter\("op", onOp, \{ auth: \(user\) => !!user\?\.isGM \}\)/);
  const expr = readFileSync(new URL("../scripts/expr/expressions.mjs", import.meta.url), "utf8");
  assert.match(expr, /handleWriter\("expr", handleExprQuery, \{ queue: false, idempotent: true \}\)/);
  // a non-acting page sends a set as "set", other ops as "op"
  globalThis.__acting = false; wrote = 0; sent.length = 0;
  stored.v = { rev: 1, order: ["e1"], entries: { e1: { id: "e1", name: "A", img: "a.webp" } }, pin: null, combatView: "thumbs" };
  await W.stageOp({ type: "set", id: "e1", patch: { flip: true } });
  await W.stageOp({ type: "pin", id: "e1" });
  await W.stageOp({ type: "clear" });   // stage 6b: the clear is idempotent too (a second run finds the stage empty)
  assert.deepEqual(sent, [["moinens-talking-heads.set", "set"], ["moinens-talking-heads.op", "pin"], ["moinens-talking-heads.set", "clear"]]);
  assert.equal(wrote, 0);
  // on the acting page an op and a set keep their call order (one role = one queue)
  globalThis.__acting = true; wrote = 0;
  const delays = [30, 0];
  globalThis.__actingDelay = () => delays.shift() ?? 0;
  const order = [];
  const set = game.settings.set;
  game.settings.set = async (m, k, v) => { order.push([v.pin, !!v.entries?.e1?.flip]); return set(m, k, v); };
  try {
    await Promise.all([W.stageOp({ type: "pin", id: "e1" }), W.stageOp({ type: "set", id: "e1", patch: { flip: true } })]);
  } finally { game.settings.set = set; globalThis.__actingDelay = () => 0; }
  assert.deepEqual(order, [["e1", false], ["e1", true]]);
});

// the same intent as before (the clear runs ONCE however many pages see the scene change), on the stage 6b mechanism: only the
// page that issued the activation (preUpdateScene, F6) asks, and the ask goes to the writer page through rpc (stageOp)
await test("the scene-change clear is asked once: by the page that activated the scene (module.mjs)", () => {
  const src = readFileSync(new URL("../scripts/module.mjs", import.meta.url), "utf8");
  assert.match(src, /function onPreUpdateScene[\s\S]{0,200}changes\?\.active === true[\s\S]{0,80}activatedHere\.add\(scene\.id\)/);
  assert.match(src, /function onUpdateScene[\s\S]{0,200}if \(!activatedHere\.delete\(scene\.id\) \|\| !game\.user\.isGM\) return;\s*stageOp\(\{ type: "clear" \}\)/);
  assert.match(src, /Hooks\.on\("preUpdateScene", onPreUpdateScene\)/);
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
