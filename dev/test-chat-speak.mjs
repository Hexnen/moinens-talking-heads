// Chat "speak as" state (scripts/chat-speak-core.mjs). Run from the module folder: node dev/test-chat-speak.mjs
import assert from "node:assert/strict";
import { ChatSpeakAs, sameSpeaker, IC } from "../scripts/chat-speak-core.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

/** A tiny page: the mode setting + the state, with the mode change event fired as core would. */
function page(mode = "public") {
  const c = new ChatSpeakAs();
  const p = { mode, c };
  const write = ({ setMode }) => { if (setMode && setMode !== p.mode) { p.mode = setMode; c.modeChanged(setMode); } };
  p.activate = (id, sel = []) => write(c.activate(id, p.mode, sel));
  p.release = (id) => write(c.release(id, p.mode));
  p.clear = () => write(c.clear(p.mode));
  p.user = (m) => { p.mode = m; c.modeChanged(m); }; // the user clicks a mode button
  return p;
}

test("manual activation: public -> ic; release -> public", () => {
  const p = page("public");
  p.activate("A");
  assert.equal(p.mode, IC); assert.equal(p.c.entry, "A");
  p.release("A");
  assert.equal(p.mode, "public"); assert.equal(p.c.entry, null);
});

test("a remembered gm / self mode comes back too", () => {
  for (const m of ["gm", "self", "blind"]) { const p = page(m); p.activate("A"); assert.equal(p.mode, IC); p.release("A"); assert.equal(p.mode, m); }
});

test("switching speakers keeps the FIRST remembered mode", () => {
  const p = page("gm");
  p.activate("A"); p.activate("B");
  assert.equal(p.c.entry, "B");
  p.release("B");
  assert.equal(p.mode, "gm");
});

test("releasing another speaker than the active one changes nothing", () => {
  const p = page("public");
  p.activate("A"); p.release("B");
  assert.equal(p.mode, IC); assert.equal(p.c.entry, "A");
});

test("the user changes the mode meanwhile: respected, never reverted", () => {
  const p = page("public");
  p.activate("A");
  p.user("gm");
  assert.equal(p.mode, "gm"); assert.equal(p.c.owned, false);
  p.release("A");
  assert.equal(p.mode, "gm");
});

test("the user goes back to ic by hand after an override: TH no longer restores", () => {
  const p = page("public");
  p.activate("A"); p.user("self"); p.user(IC);
  p.release("A");
  assert.equal(p.mode, IC);
});

test("already on ic by the user's own choice: nothing remembered, nothing restored", () => {
  const p = page(IC);
  p.activate("A");
  assert.equal(p.c.owned, false);
  p.release("A");
  assert.equal(p.mode, IC);
});

test("a new manual activation after an override switches to ic again (fresh intent)", () => {
  const p = page("public");
  p.activate("A"); p.user("self");
  p.activate("B");
  assert.equal(p.mode, IC);
  p.release("B");
  assert.equal(p.mode, "self");
});

test("clear (feature off / speaker left the stage) restores like a release", () => {
  const p = page("public");
  p.activate("A"); p.clear();
  assert.equal(p.mode, "public"); assert.equal(p.c.active, false);
});

test("activate(null) = clear", () => {
  const p = page("public");
  p.activate("A"); p.activate(null);
  assert.equal(p.mode, "public");
});

test("release with nothing active is a no-op", () => {
  const p = page("gm");
  p.release("A");
  assert.equal(p.mode, "gm");
});

test("speaker override: default speaker, no new selection", () => {
  const c = new ChatSpeakAs();
  c.activate("A", "public", ["t1"]);
  assert.equal(c.shouldOverride({ isDefaultSpeaker: true, controlledIds: [] }), true);
  assert.equal(c.shouldOverride({ isDefaultSpeaker: true, controlledIds: ["t1"] }), true, "selection from before the activation");
  assert.equal(c.shouldOverride({ isDefaultSpeaker: true, controlledIds: ["tA"], entryTokenIds: ["tA"] }), true, "the entry's own token");
  assert.equal(c.shouldOverride({ isDefaultSpeaker: true, controlledIds: ["t2"] }), false, "another token selected after");
  assert.equal(c.shouldOverride({ isDefaultSpeaker: true, controlledIds: ["t1", "t2"] }), false);
  assert.equal(c.shouldOverride({ isDefaultSpeaker: false, controlledIds: [] }), false, "the caller named its own speaker");
});

test("no override when nothing is active", () => {
  const c = new ChatSpeakAs();
  assert.equal(c.shouldOverride({ isDefaultSpeaker: true, controlledIds: [] }), false);
});

test("re-activation resets the selection baseline", () => {
  const c = new ChatSpeakAs();
  c.activate("A", "public", []);
  c.activate("B", IC, ["t2"]);
  assert.equal(c.shouldOverride({ isDefaultSpeaker: true, controlledIds: ["t2"] }), true);
});

test("sameSpeaker compares scene / actor / token / alias, null = missing", () => {
  assert.equal(sameSpeaker({ scene: "s", actor: "a", token: null, alias: "X" }, { scene: "s", actor: "a", alias: "X" }), true);
  assert.equal(sameSpeaker({ scene: "s", actor: "a", alias: "X" }, { scene: "s", actor: "b", alias: "X" }), false);
  assert.equal(sameSpeaker(undefined, {}), true);
});

test("reload: state comes back while the entry stands and the mode is still ic", () => {
  const c = new ChatSpeakAs(); c.activate("A", "gm", []);
  const d = JSON.parse(JSON.stringify(c));
  const r = new ChatSpeakAs();
  assert.equal(r.restore(d, { exists: (id) => id === "A", currentMode: IC }), true);
  assert.deepEqual(r.toJSON(), { entry: "A", owned: true, prev: "gm" });
  assert.equal(r.release("A", IC).setMode, "gm");
});

test("reload: the user's mode changed meanwhile -> speaker kept, nothing to restore", () => {
  const r = new ChatSpeakAs();
  r.restore({ entry: "A", owned: true, prev: "gm" }, { exists: () => true, currentMode: "self" });
  assert.equal(r.entry, "A"); assert.equal(r.owned, false);
});

test("reload: the entry is gone -> nothing restored", () => {
  const r = new ChatSpeakAs();
  assert.equal(r.restore({ entry: "A", owned: true, prev: "gm" }, { exists: () => false, currentMode: IC }), false);
  assert.equal(r.active, false);
  assert.equal(r.restore(null, {}), false);
  assert.equal(r.restore({ entry: 5 }, { exists: () => true }), false);
});

console.log(`\n${passed} passed`);
