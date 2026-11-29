// The writer user on several pages (bughunt r5): every stage write of that user goes through the acting page's one queue,
// and the scene-change clear runs on the acting page only. The real writer.mjs runs with tab-leader.mjs replaced by a stub
// whose election result the test sets (module loader hook). Run from the module folder: node dev/test-writer-tabs.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (/(^|\\/)tab-leader\\.mjs$/.test(spec)) return { url: "data:text/javascript," + encodeURIComponent(\`
    export const actingTab = () => new Promise((r) => setTimeout(() => r(globalThis.__acting), globalThis.__actingDelay?.() ?? 0));
    export async function siblingStaysSilent() { if (!globalThis.__acting) throw new Error("otherTab"); return false; }\`), shortCircuit: true };
  return next(spec, ctx);
}`));

const stored = { v: null };
let wrote = 0;
const sent = [];
const me = { id: "me", isGM: true, query: async (q, op) => { sent.push([q, op.type]); return { ok: true, via: "query" }; } };
globalThis.foundry = { utils: { randomID: () => "rid" } };
globalThis.game = { user: me, users: { getDesignatedUser: () => me },
  settings: { get: () => stored.v, set: async (_m, _k, v) => { wrote++; stored.v = v; } } };

const W = await import("../scripts/writer.mjs");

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
  game.settings.set = set; globalThis.__actingDelay = null;
  assert.deepEqual(order, ["hidden", "thumbs"]);
});

await test("cleanup TH-9: a hand-over that makes this user the writer still goes through its acting page (not written on a sibling page)", async () => {
  const keep = game.users.getDesignatedUser;
  let designated;
  const B = { id: "gmB", query: async () => { designated = me; throw new Error("notWriter"); } };
  designated = B; game.users.getDesignatedUser = () => designated;
  globalThis.__acting = false; wrote = 0; sent.length = 0;
  try {
    const r = await W.stageOp({ type: "combatView", view: "full" });
    assert.equal(r.via, "query"); assert.equal(wrote, 0, "this page is not the acting one: no write here");
    assert.deepEqual(sent, [["moinens-talking-heads.op", "combatView"]]);
  } finally { game.users.getDesignatedUser = keep; globalThis.__acting = true; }
});

await test("cleanup TH-9: showOp (show-writer.mjs) asks the election like stageOp, in call order, on both paths", () => {
  const src = readFileSync(new URL("../scripts/spectacle/show-writer.mjs", import.meta.url), "utf8");
  assert.match(src, /async function hereOrActingPage\(op, writer\) \{\s*const turn = asked\.then\(\(\) => actingTab\(\)\);[\s\S]{0,120}if \(await turn\) return applyHere\(op\);\s*return writer\.query\(QUERY_SHOW, op/);
  assert.match(src, /if \(writer\.id === game\.user\.id\) return hereOrActingPage\(op, writer\);/);
  assert.match(src, /if \(now\.id === game\.user\.id\) return hereOrActingPage\(op, now\);/);
  assert.doesNotMatch(src.slice(src.indexOf("export async function showOp")), /return applyHere\(op\)/);
});

await test("the scene-change clear asks the election first (module.mjs)", () => {
  const src = readFileSync(new URL("../scripts/module.mjs", import.meta.url), "utf8");
  assert.match(src, /function onUpdateScene[\s\S]{0,400}actingTab\(\)\.then\(\(yes\) => \(yes \? stageOp\(\{ type: "clear" \}\) : null\)\)/);
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
