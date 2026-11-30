// Wave-2 M2 (dev/reviews/wave2-stage.md): a GM who loses the stage-writer role while someone talks on Discord stops
// broadcasting (no keepalive forever), closes its list once, and receivers take voice lists only from the writer.
// Mocked Foundry globals and a fake clock (no real waiting). Run from the module folder: node dev/test-voice-handover.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";

let passed = 0;
const queue = [];
const test = (name, fn) => queue.push([name, fn]);

/* ---------------- fake clock ---------------- */
let now = 1_000_000, timers = [], tid = 0;
Date.now = () => now;
globalThis.setTimeout = (fn, ms = 0) => { const id = ++tid; timers.push({ id, at: now + Math.max(0, ms), fn }); return id; };
globalThis.clearTimeout = (id) => { timers = timers.filter((t) => t.id !== id); };
globalThis.requestAnimationFrame = () => 0;
/** Advance the clock by `ms`, running every timer that comes due (in time order). */
function advance(ms) {
  const end = now + ms;
  for (;;) {
    timers.sort((a, b) => a.at - b.at || a.id - b.id);
    const t = timers[0];
    if (!t || t.at > end) break;
    timers.shift(); now = t.at; t.fn();
  }
  now = end;
}

/* ---------------- Foundry fakes ---------------- */
const hooks = new Map();
globalThis.Hooks = {
  on: (n, f) => { (hooks.get(n) ?? hooks.set(n, []).get(n)).push(f); return f; },
  once: (n, f) => Hooks.on(n, f), off() {},
  callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); }
};
class Field { constructor(o) { this.initial = o?.initial; } }
globalThis.foundry = { applications: { api: { ApplicationV2: class {} } }, utils: { escapeHTML: (s) => s }, data: { fields: { BooleanField: Field, NumberField: Field, StringField: Field } } };
const users = {
  A: { id: "A", isGM: true, role: 3, active: true, hasPermission: () => true },
  B: { id: "B", isGM: true, role: 4, active: false, hasPermission: () => true },
  P1: { id: "P1", isGM: false, role: 1, active: true, hasPermission: () => false, character: { uuid: "Actor.x" } }
};
const store = {
  voiceEnabled: true, voiceSecret: "0123456789abcdef0123", voicePort: 47321,
  discordUsers: { "123456789012345678": "P1" },
  stage: { v: 1, rev: 1, order: ["e1"], entries: { e1: { id: "e1", actorUuid: "Actor.x", tokenUuid: "", name: "X", img: "a.webp" } }, pin: null, combatView: "thumbs", slots: {} }
};
const emitted = [];   // voice lists only
const others = [];    // every other socket message (speakAs, speakAsAsk)
let onSocket = null, busN = 0;
const voiceHook = [];
globalThis.game = {
  user: users.A,
  users: { get: (id) => users[id], contents: Object.values(users),
    getDesignatedUser: (fn) => Object.values(users).filter(fn).sort((a, b) => b.role - a.role || a.id.localeCompare(b.id))[0] ?? null },
  settings: { register() {}, registerMenu() {}, get: (_m, k) => store[k], set: async (_m, k, v) => { store[k] = v; } },
  // the module socket carries moinen-sync bus envelopes {ms:"bus", t, page, n, body} (TH-5); the tests speak {t, ...fields}
  socket: { on: (_c, f) => { onSocket = (p, sender) => f({ ms: "bus", t: p.t, page: "other-page", boot: 0, n: ++busN, body: p }, sender); },
    emit: (_ch, e) => { const p = e?.ms === "bus" ? { t: e.t, ...e.body } : e; (p.t === "voice" ? emitted : others).push({ at: now, ...p }); } },
  modules: { get: () => (globalThis.__mod ??= { api: { setVoice() {} } }) },
  i18n: { localize: (k) => k, format: (k) => k }
};
globalThis.document = { querySelectorAll: () => [] };
globalThis.ui = { notifications: { warn() {} } };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { permissions: { query: async () => ({ state: "granted", addEventListener() {} }) } } });
let sock = null;
globalThis.WebSocket = class { static OPEN = 1; constructor(u) { this.url = u; this.readyState = 1; sock = this; } send() {} close() {} };
Hooks.on("moinensTalkingHeads.voice", (ids) => voiceHook.push(ids));

const { registerVoice } = await import("../scripts/voice.mjs");
const { stageWriter } = await import("../scripts/writer.mjs");
registerVoice();
Hooks.callAll("ready");
await new Promise((r) => queueMicrotask(r)); await Promise.resolve(); await Promise.resolve(); // connect(): permission query

test("writer A broadcasts the speaker list and repeats it every 5 s while it is the writer", () => {
  assert.equal(stageWriter()?.id, "A");
  assert.ok(sock, "A connected to the bot");
  sock.onopen(); sock.onmessage({ data: JSON.stringify({ t: "hello", members: [{ id: "123456789012345678", name: "p" }], discord: "ready" }) });
  sock.onmessage({ data: JSON.stringify({ t: "speaking", id: "123456789012345678", on: true }) });
  advance(200);
  assert.deepEqual(emitted.map((e) => e.ids), [["e1"]]);
  advance(10_000);
  assert.deepEqual(emitted.map((e) => e.ids), [["e1"], ["e1"], ["e1"]], "keepalive while writer");
});

test("A loses the role (higher GM B connects): one empty list, then silence; its own focus is cleared", () => {
  const n0 = emitted.length;
  users.B.active = true;
  Hooks.callAll("userConnected", users.B, true);
  assert.equal(stageWriter()?.id, "B");
  advance(60_000); // 12 keepalive periods
  const after = emitted.slice(n0);
  assert.deepEqual(after.map((e) => e.ids), [[]], "exactly one closing empty list, no keepalive");
  assert.deepEqual(voiceHook.at(-1), [], "A's own stage stops the nods");
  assert.equal(timers.length, 0, "no timer left armed on A");
});

test("receivers: a voice list only from the writer; an empty list from the sender currently shown is accepted", () => {
  voiceHook.length = 0;
  onSocket({ t: "voice", ids: ["e1"] }, "A"); // A is no longer the writer
  assert.deepEqual(voiceHook, [], "stale writer's list ignored");
  onSocket({ t: "voice", ids: ["e1"] }, "B");
  assert.deepEqual(voiceHook, [["e1"]], "the writer's list applies");
  onSocket({ t: "voice", ids: [] }, "A");
  assert.deepEqual(voiceHook, [["e1"]], "A cannot clear B's list");
  onSocket({ t: "voice", ids: [] }, "B");
  assert.deepEqual(voiceHook, [["e1"], []], "the shown sender closes its list");
  onSocket({ t: "voice", ids: ["e1"] }, "P1");
  assert.deepEqual(voiceHook.length, 2, "never from a player");
  advance(20_000); // no stale timer surprises
});

test("bughunt r4: a (new) writer asks every GM for its 'speak as' choice; a GM answers only the writer's ask", () => {
  assert.deepEqual(others[0], { at: others[0].at, t: "speakAsAsk" }, "A asked at ready (it was the writer)");
  const api = game.modules.get().api;
  others.length = 0;
  api.speakAs("e1");                        // A is not the writer now: it tells B
  assert.deepEqual(others.map((o) => [o.t, o.id]), [["speakAs", "e1"]]);
  onSocket({ t: "speakAsAsk" }, "B");       // B reloaded and asks once it listens
  assert.deepEqual(others.map((o) => [o.t, o.id]), [["speakAs", "e1"], ["speakAs", "e1"]], "A answers the writer");
  onSocket({ t: "speakAsAsk" }, "P1");
  assert.equal(others.length, 2, "not a player's ask");
  api.speakAs(null);
  onSocket({ t: "speakAsAsk" }, "B");
  assert.equal(others.length, 3, "nothing to answer with the narrator (only the speakAs(null) itself went out)");
  others.length = 0;
});

test("A becomes writer again (B leaves): it reconnects and broadcasts anew", async () => {
  const n0 = emitted.length;
  users.B.active = false;
  sock = null;
  Hooks.callAll("userConnected", users.B, false);
  await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
  assert.equal(stageWriter()?.id, "A");
  assert.ok(sock, "reconnected");
  sock.onopen(); sock.onmessage({ data: JSON.stringify({ t: "hello", members: [{ id: "123456789012345678", name: "p" }], discord: "ready" }) });
  sock.onmessage({ data: JSON.stringify({ t: "speaking", id: "123456789012345678", on: true }) });
  advance(200);
  assert.deepEqual(emitted.slice(n0).map((e) => e.ids), [["e1"]]);
  assert.ok(others.some((o) => o.t === "speakAsAsk"), "A, writer again, asks for the GMs' choices");
});

for (const [name, fn] of queue) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
}
console.log(`${passed} passed`);
process.exit(process.exitCode ?? 0);
