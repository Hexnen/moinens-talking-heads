// Discord voice bridge: bot protocol (tools/discord-voice/protocol.mjs) and module mapping (scripts/voice-core.mjs).
// Run from the module folder: node dev/test-voice.mjs
import assert from "node:assert/strict";
import {
  parseConfig, makeSecret, secretMatches, parseMessage, cleanMember, Roster, SpeakingSet, ClientGate, msg, rejoinDelay,
  CLOSE, AUTH_TIMEOUT_MS, PING_MS, PONG_TIMEOUT_MS, DEFAULT_PORT, MAX_MESSAGE
} from "../tools/discord-voice/protocol.mjs";
import {
  voiceEntryFor, voiceEntries, VoiceActivity, cleanVoiceIds, cleanUserMap, editedUserMap, cleanMembers, sameIds, backoffMs
} from "../scripts/voice-core.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

const D1 = "111111111111111111", D2 = "222222222222222222", D3 = "333333333333333333", DGM = "999999999999999999";
const SECRET = "abcdefghijklmnop1234";
const env = { DISCORD_TOKEN: "x".repeat(70), GUILD_ID: "123456789012345678", VOICE_CHANNEL_ID: "223456789012345678", WS_SECRET: SECRET };

test("config save: only the changed rows are written, a mapping set meanwhile by another GM stays", () => {
  const saved = { [D1]: "AAAAAAAAAAAAAAAA", [D2]: "BBBBBBBBBBBBBBBB", [D3]: "CCCCCCCCCCCCCCCC" };
  assert.deepEqual(editedUserMap(saved, { [`map-${D1}`]: "", [`map-${D2}`]: "DDDDDDDDDDDDDDDD", port: "4000", enabled: true }),
    { [D2]: "DDDDDDDDDDDDDDDD", [D3]: "CCCCCCCCCCCCCCCC" });
  assert.deepEqual(editedUserMap(saved, {}), saved);
});

// ---------------------------------------------------------------- bot protocol

test("config: valid .env parses, port defaults", () => {
  const c = parseConfig(env);
  assert.equal(c.port, DEFAULT_PORT);
  assert.equal(c.secret, SECRET);
  assert.equal(parseConfig({ ...env, WS_PORT: " 50000 " }).port, 50000);
});

test("config: every problem is listed, values never echoed", () => {
  try { parseConfig({ DISCORD_TOKEN: "Qz9tok", GUILD_ID: "abc", WS_PORT: "80", WS_SECRET: "Qz9sec" }); assert.fail("no throw"); }
  catch (e) {
    for (const k of ["DISCORD_TOKEN", "GUILD_ID", "VOICE_CHANNEL_ID", "WS_PORT", "WS_SECRET"]) assert.match(e.message, new RegExp(k));
    assert.doesNotMatch(e.message, /Qz9/);
  }
});

test("secret: generator and constant-time compare", () => {
  const s = makeSecret(new Uint8Array(24).map((_, i) => i * 37));
  assert.equal(s.length, 24);
  assert.match(s, /^[A-Za-z0-9_-]+$/);
  assert.equal(secretMatches(SECRET, SECRET), true);
  for (const bad of ["", SECRET.slice(0, -1), SECRET + "x", SECRET.toUpperCase(), null, 5]) assert.equal(secretMatches(bad, SECRET), false);
  assert.equal(secretMatches("", ""), false);
});

test("parseMessage: only small JSON objects with a string t", () => {
  assert.deepEqual(parseMessage('{"t":"pong"}'), { t: "pong" });
  assert.deepEqual(parseMessage(Buffer.from('{"t":"auth","secret":"s"}')), { t: "auth", secret: "s" });
  for (const bad of ["", "nope", "[1]", '{"x":1}', '{"t":5}', "null", `{"t":"a","p":"${"x".repeat(MAX_MESSAGE)}"}`, undefined])
    assert.equal(parseMessage(bad), null, String(bad).slice(0, 20));
});

test("gate: auth within 3 s, wrong secret / wrong first message closes", () => {
  let g = new ClientGate({ secret: SECRET, now: 0 });
  assert.equal(g.tick(AUTH_TIMEOUT_MS - 1), null);
  assert.deepEqual(g.tick(AUTH_TIMEOUT_MS), { action: "close", code: CLOSE.AUTH_TIMEOUT, reason: "auth timeout" });
  g = new ClientGate({ secret: SECRET, now: 0 });
  assert.equal(g.onMessage('{"t":"auth","secret":"wrong-wrong-wrong"}', 10).code, CLOSE.BAD_SECRET);
  g = new ClientGate({ secret: SECRET, now: 0 });
  assert.equal(g.onMessage('{"t":"pong"}', 10).code, CLOSE.BAD_MESSAGE);
  g = new ClientGate({ secret: SECRET, now: 0 });
  assert.deepEqual(g.onMessage(JSON.stringify({ t: "auth", secret: SECRET }), 100), { action: "authed" });
  assert.equal(g.tick(AUTH_TIMEOUT_MS * 2), null, "authed clients have no auth deadline");
});

test("gate: heartbeat pings every 15 s, drops a silent client", () => {
  const g = new ClientGate({ secret: SECRET, now: 0 });
  g.onMessage(JSON.stringify({ t: "auth", secret: SECRET }), 0);
  assert.equal(g.tick(PING_MS - 1), null);
  assert.deepEqual(g.tick(PING_MS), { action: "ping" });
  assert.equal(g.tick(PING_MS + 1), null);
  assert.equal(g.onMessage('{"t":"pong"}', PING_MS + 50), null);
  assert.equal(g.tick(PING_MS + 50 + PONG_TIMEOUT_MS - 1)?.action, "ping");
  assert.equal(g.tick(PING_MS + 50 + PONG_TIMEOUT_MS).code, CLOSE.NO_PONG);
});

test("roster and speaking set: dedupe, clean, sorted", () => {
  const r = new Roster();
  assert.equal(r.set({ id: D2, name: "Zed", avatar: "https://cdn/a.png" }), true);
  assert.equal(r.set({ id: D2, name: "Zed", avatar: "https://cdn/a.png" }), false, "same data is no change");
  assert.equal(r.set({ id: D1, name: "Ann", avatar: "javascript:alert(1)" }), true);
  assert.equal(r.set({ id: "bot", name: "x" }), false);
  assert.deepEqual(r.list(), [{ id: D1, name: "Ann" }, { id: D2, name: "Zed", avatar: "https://cdn/a.png" }]);
  assert.equal(cleanMember({ id: D3, name: "" }).name, D3);
  const s = new SpeakingSet();
  assert.equal(s.start(D1), true); assert.equal(s.start(D1), false); assert.equal(s.start("x"), false);
  assert.equal(s.end(D2), false); s.start(D2);
  assert.deepEqual(s.clear().sort(), [D1, D2]);
  assert.deepEqual(s.list(), []);
});

test("frames and rejoin backoff", () => {
  assert.deepEqual(JSON.parse(msg.speaking(D1, 1)), { t: "speaking", id: D1, on: true });
  assert.deepEqual(JSON.parse(msg.hello([], "ready")), { t: "hello", members: [], discord: "ready" });
  assert.deepEqual([0, 1, 2, 5, 50].map(rejoinDelay), [2000, 4000, 8000, 60000, 60000]);
  assert.deepEqual([0, 1, 4, 5, 99].map(backoffMs), [1000, 2000, 16000, 30000, 30000]);
});

// ---------------------------------------------------------------- module mapping

const state = {
  order: ["e1", "e2", "e3", "e4"],
  entries: {
    e1: { id: "e1", actorUuid: "Actor.hero" },
    e2: { id: "e2", actorUuid: "Actor.npc" },
    e3: { id: "e3", actorUuid: "Actor.mage" },
    e4: { id: "e4", actorUuid: "Actor.hero" }
  }
};
const users = {
  uHero: { isGM: false, characterUuid: "Actor.hero" },
  uMage: { isGM: false, characterUuid: "Actor.mage" },
  uNoChar: { isGM: false, characterUuid: null },
  uGM: { isGM: true, characterUuid: null }
};
const ctx = (over = {}) => ({
  map: { [D1]: "uHero", [D2]: "uMage", [D3]: "uNoChar", [DGM]: "uGM" },
  user: (id) => users[id] ?? null,
  speakAs: () => null,
  state,
  ...over
});

test("player voice -> their character's entry (first in order)", () => {
  assert.equal(voiceEntryFor(D1, ctx()), "e1");
  assert.equal(voiceEntryFor(D2, ctx()), "e3");
  assert.equal(voiceEntryFor(D3, ctx()), null, "no character");
  assert.equal(voiceEntryFor("444444444444444444", ctx()), null, "unmapped");
  assert.equal(voiceEntryFor(D1, ctx({ state: { order: ["e3"], entries: { e3: state.entries.e3 } } })), null, "not on stage");
  assert.equal(voiceEntryFor(D1, ctx({ map: { [D1]: "gone" } })), null, "deleted user");
});

test("GM voice -> speak-as entry, else narrator (null)", () => {
  assert.equal(voiceEntryFor(DGM, ctx()), null);
  assert.equal(voiceEntryFor(DGM, ctx({ speakAs: (u) => (u === "uGM" ? "e2" : null) })), "e2");
  assert.equal(voiceEntryFor(DGM, ctx({ speakAs: () => "removed" })), null, "speak-as entry left the stage");
});

test("several speakers: most recent first, deduplicated", () => {
  assert.deepEqual(voiceEntries([D2, D1, D3], ctx()), ["e3", "e1"]);
  const sameChar = ctx({ map: { [D1]: "uHero", [D2]: "uHero" } });
  assert.deepEqual(voiceEntries([D1, D2], sameChar), ["e1"]);
});

test("activity: hold 300 ms after silence, newest first, no reshuffle on resume", () => {
  const a = new VoiceActivity({ holdMs: 300 });
  a.start(D1, 0); a.start(D2, 100);
  assert.deepEqual(a.active(150), [D2, D1]);
  a.end(D2, 200);
  assert.equal(a.nextChangeAt(), 500);
  assert.deepEqual(a.active(499), [D2, D1], "held");
  a.start(D2, 450); // talks again inside the hold: keeps its original start
  assert.equal(a.nextChangeAt(), null);
  a.start(D1, 460); // already on: no change of order
  assert.deepEqual(a.active(600), [D2, D1]);
  a.end(D1, 700); a.end(D1, 900); // a duplicate end does not extend the hold
  assert.deepEqual(a.active(1000), [D2]);
  a.drop(D2);
  assert.deepEqual(a.active(1001), []);
  a.start("not-a-snowflake", 0);
  assert.deepEqual(a.active(1002), []);
});

test("socket payload and stored map are sanitised", () => {
  assert.deepEqual(cleanVoiceIds({ ids: ["e1", "e1", 5, "<b>", "e2"] }), ["e1", "e2"]);
  assert.deepEqual(cleanVoiceIds({ ids: "e1" }), []);
  assert.deepEqual(cleanVoiceIds(null), []);
  assert.equal(cleanVoiceIds({ ids: Array.from({ length: 50 }, (_, i) => `e${i}`) }).length, 24);
  assert.deepEqual(cleanUserMap({ [D1]: "uHero", bad: "uX", [D2]: 5, [D3]: "a b" }), { [D1]: "uHero" });
  assert.deepEqual(cleanUserMap(null), {});
  assert.deepEqual(cleanMembers([{ id: D1, name: " Ann " }, { id: D1, name: "dup" }, { id: "x" }, null, { id: D2, avatar: "http://x" }]),
    [{ id: D1, name: "Ann" }, { id: D2, name: D2 }]);
  assert.equal(sameIds(["a", "b"], ["a", "b"]), true);
  assert.equal(sameIds(["a", "b"], ["b", "a"]), false);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
