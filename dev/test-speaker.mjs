// Speaker detection (scripts/speaker.mjs). Run from the module folder: node dev/test-speaker.mjs
import assert from "node:assert/strict";
import { classifyMessage, matchEntry, parseUuid, ChatFocus, resolveFocus, STYLES } from "../scripts/speaker.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const ic = (over = {}) => ({ style: STYLES.IC, whisper: [], blind: false, rolls: [], speaker: { actor: "A1", token: "T1", scene: "S1" }, content: "Hello there", authorIsGM: false, ...over });

test("public IC and emote lines are speech", () => {
  assert.deepEqual(classifyMessage(ic()), { kind: "speech", speaker: { actor: "A1", token: "T1", scene: "S1" } });
  assert.equal(classifyMessage(ic({ style: STYLES.EMOTE })).kind, "speech");
});

test("whispers, blind rolls and GM-only messages never count (no leak)", () => {
  assert.equal(classifyMessage(ic({ whisper: ["gm"] })), null);
  assert.equal(classifyMessage(ic({ blind: true })), null);
  assert.equal(classifyMessage(ic({ whisper: ["u2"], authorIsGM: true, speaker: {} })), null);
});

test("rolls and cards never move focus", () => {
  assert.equal(classifyMessage(ic({ rolls: [{}] })), null);
  assert.equal(classifyMessage(ic({ rolls: 1 })), null);
  for (const html of ['<div class="card">Damage</div>', "<section>x</section>", "<img src=a.png>", "<h3>Attack</h3>", "<ul><li>a</li></ul>"])
    assert.equal(classifyMessage(ic({ content: html })), null, html);
  assert.equal(classifyMessage(ic({ content: "line one<br>line <em>two</em>" })).kind, "speech");
});

test("OOC from a player is ignored; a plain public GM line without a speaker is the narrator", () => {
  assert.equal(classifyMessage(ic({ style: STYLES.OOC, speaker: {} })), null);
  assert.equal(classifyMessage(ic({ style: STYLES.OOC, speaker: {}, authorIsGM: true })).kind, "narrator");
  assert.equal(classifyMessage(ic({ style: STYLES.OTHER, speaker: {}, authorIsGM: true, content: "  " })), null);
  assert.equal(classifyMessage(ic({ style: STYLES.IC, speaker: {} })), null);
});

test("parseUuid reads scene, token and actor ids", () => {
  assert.deepEqual(parseUuid("Scene.S1.Token.T1"), { scene: "S1", token: "T1", actor: "" });
  assert.deepEqual(parseUuid("Actor.A1"), { scene: "", token: "", actor: "A1" });
  assert.deepEqual(parseUuid("Scene.S1.Token.T1.Actor.A1"), { scene: "S1", token: "T1", actor: "" });
});

const stage = (...entries) => ({ order: entries.map((e) => e.id), entries: Object.fromEntries(entries.map((e) => [e.id, e])) });

test("matchEntry: token first, so each guard is its own portrait", () => {
  const s = stage({ id: "g1", actorUuid: "Actor.G", tokenUuid: "Scene.S1.Token.T1" }, { id: "g2", actorUuid: "Actor.G", tokenUuid: "Scene.S1.Token.T2" });
  assert.equal(matchEntry(s, { actor: "G", token: "T2", scene: "S1" }), "g2");
  assert.equal(matchEntry(s, { actor: "G", token: "T9", scene: "S1" }), null, "two entries of the actor: ambiguous, no guess");
});

test("matchEntry: actor staged without a token; a single linked entry also matches", () => {
  const loose = stage({ id: "h", actorUuid: "Actor.H", tokenUuid: "" });
  assert.equal(matchEntry(loose, { actor: "H", token: "T5", scene: "S1" }), "h");
  const linked = stage({ id: "k", actorUuid: "Actor.K", tokenUuid: "Scene.S1.Token.T7" });
  assert.equal(matchEntry(linked, { actor: "K", token: "", scene: "" }), "k");
  assert.equal(matchEntry(linked, { actor: "Z", token: "", scene: "" }), null);
});

test("ChatFocus: first speaker immediately, a switch waits for the dwell, latest wins", () => {
  const f = new ChatFocus({ dwellMs: 1500, decayMs: 0 });
  f.speak("a", 0); assert.equal(f.current(0), "a");
  f.speak("b", 500); assert.equal(f.current(600), "a");
  f.speak("c", 900); assert.equal(f.current(1499), "a");
  assert.equal(f.current(1500), "c");
});

test("ChatFocus: decay after the last line; speaking again refreshes it", () => {
  const f = new ChatFocus({ dwellMs: 1500, decayMs: 20000 });
  f.speak("a", 0); f.current(0);
  f.speak("a", 15000); assert.equal(f.current(30000), "a");
  assert.equal(f.current(35000), null);
});

test("ChatFocus: narrator clears focus; nextChangeAt names the next edge", () => {
  const f = new ChatFocus({ dwellMs: 1000, decayMs: 5000 });
  f.speak("a", 0); f.current(0);
  assert.equal(f.nextChangeAt(), 5000);
  f.speak(null, 200); assert.equal(f.nextChangeAt(), 1000);
  assert.equal(f.current(1000), null);
});

test("ChatFocus: forget drops an entry that left the stage", () => {
  const f = new ChatFocus();
  f.speak("a", 0); f.current(0); f.forget("a"); assert.equal(f.current(1), null);
});

test("resolveFocus: pin beats voice beats chat", () => {
  assert.equal(resolveFocus({ pin: "p", voice: "v", chat: "c" }), "p");
  assert.equal(resolveFocus({ voice: "v", chat: "c" }), "v");
  assert.equal(resolveFocus({ chat: "c" }), "c");
  assert.equal(resolveFocus({}), null);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
