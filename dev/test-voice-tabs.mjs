// Bughunt r5: the writer GM on two pages. Only the acting page (moinen-sync page election) connects to the Discord bot and
// broadcasts; a "speak as" picked on the other page reaches the acting page (one choice per user); when the acting page
// goes, the other page takes over. The page election is a stub whose result the test sets (dev/sync-stub.mjs; the writer
// role is the real moinen-sync role over the mocked users). Run from the module folder: node dev/test-voice-tabs.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };
const flush = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

const timers = [];
globalThis.setTimeout = (fn, ms = 0) => { timers.push({ fn, ms }); return timers.length; };
globalThis.clearTimeout = () => {};
globalThis.requestAnimationFrame = () => 0;
const hooks = new Map();
globalThis.Hooks = { on: (n, f) => { (hooks.get(n) ?? hooks.set(n, []).get(n)).push(f); return f; }, once: (n, f) => Hooks.on(n, f), off() {},
  callAll: (n, ...a) => { for (const f of hooks.get(n) ?? []) f(...a); } };
class Field { constructor(o) { this.initial = o?.initial; } }
globalThis.foundry = { applications: { api: { ApplicationV2: class {} } }, utils: { escapeHTML: (s) => s }, data: { fields: { BooleanField: Field, NumberField: Field, StringField: Field } } };
const A = { id: "A", isGM: true, role: 4, active: true, hasPermission: () => true };
const store = { voiceEnabled: true, voiceSecret: "0123456789abcdef0123", voicePort: 47321, discordUsers: {},
  stage: { v: 1, rev: 1, order: ["e1"], entries: { e1: { id: "e1", actorUuid: "Actor.x", tokenUuid: "", name: "X", img: "a.webp" } }, pin: null, combatView: "thumbs", slots: {} } };
const out = [];
let onSocket = null, busN = 0;
globalThis.game = {
  user: A, users: { get: (id) => (id === "A" ? A : null), contents: [A], getDesignatedUser: (fn) => (fn(A) ? A : null) },
  settings: { register() {}, registerMenu() {}, get: (_m, k) => store[k], set: async (_m, k, v) => { store[k] = v; } },
  // the module socket carries moinen-sync bus envelopes {ms:"bus", t, page, n, body} (TH-5); the tests speak {t, ...fields}
  socket: { on: (_c, f) => { onSocket = (p, sender) => f({ ms: "bus", t: p.t, page: "other-page", boot: 0, n: ++busN, body: p }, sender); },
    emit: (_ch, p) => out.push(p?.ms === "bus" ? { t: p.t, ...p.body } : p) },
  modules: { get: () => (globalThis.__mod ??= { api: { setVoice() {} } }) },
  i18n: { localize: (k) => k, format: (k) => k }
};
globalThis.document = { querySelectorAll: () => [] };
globalThis.ui = { notifications: { warn() {} } };
Object.defineProperty(globalThis, "navigator", { configurable: true, value: { permissions: { query: async () => ({ state: "granted", addEventListener() {} }) } } });
let sock = null;
globalThis.WebSocket = class { static OPEN = 1; constructor(u) { this.url = u; this.readyState = 1; sock = this; } send() {} close() {} };

// this page is the writer user's SECOND page: the election says another page acts
globalThis.__acting = false;
const { registerVoice } = await import("../scripts/voice.mjs");
registerVoice();
Hooks.callAll("ready");
await flush();
const api = game.modules.get().api;

await test("a page of the writer user that does not act never connects to the bot nor broadcasts", () => {
  assert.equal(sock, null);
  assert.equal(api.voice.status(), "off");
  assert.ok(!out.some((p) => p.t === "voice"));
  assert.ok(!out.some((p) => p.t === "speakAsAsk"), "only the acting page collects choices");
  // stage 6b (cleanup TH-4): no 10 s re-check timer any more; the library's role change event (page election, users, every 2 s
  // in Foundry) tells this page when it becomes the writer page (the last test)
  assert.ok(!timers.some((t) => t.ms === 10000), "no polling timer");
});

await test("'speak as' picked here goes out to the acting page; one picked on the acting page is adopted here", () => {
  out.length = 0;
  api.speakAs("e1");
  assert.deepEqual(out, [{ t: "speakAs", id: "e1" }]);
  out.length = 0;
  onSocket({ t: "speakAs", id: null }, "A");               // the acting page (same user) picked the narrator
  assert.equal(api.voice.speakingAs(), null);
  assert.deepEqual(out, [], "no echo");
  onSocket({ t: "speakAs", id: "nope" }, "A");             // not on the stage: the narrator
  assert.equal(api.voice.speakingAs(), null);
  onSocket({ t: "speakAs", id: "e1" }, "A");
  assert.equal(api.voice.speakingAs(), "e1");
});

await test("the acting page goes: this page takes over, connects and asks the GMs for their choices", async () => {
  globalThis.__acting = true;
  globalThis.__tabsChanged();
  await flush();
  assert.ok(sock, "connected");
  assert.ok(out.some((p) => p.t === "speakAsAsk"));
});

await test("the page stops acting again (a fresher sibling took over): it disconnects and closes its list, no second bridge", async () => {
  let closed = 0;
  sock.close = () => { closed++; };
  sock.onopen?.(); sock.onmessage?.({ data: JSON.stringify({ t: "hello", members: [], discord: "ready" }) });
  globalThis.__acting = false;
  globalThis.__tabsChanged();
  await flush();
  assert.equal(closed, 1, "the bot connection is closed");
  assert.equal(api.voice.status(), "off");
});

// stage 6b (sync-primitives.md §16): a page of the SAME user takes over / a page wakes up from a freeze
await test("taking over from a sibling page whose list the clients still show: that stale list is closed at once", async () => {
  onSocket({ t: "voice", ids: ["e1"] }, "A");              // the acting sibling (same user) was broadcasting, then went away
  assert.deepEqual(api.voice.speaking(), ["e1"]);
  out.length = 0;
  globalThis.__acting = true;
  globalThis.__tabsChanged();
  await flush();
  assert.deepEqual(out.filter((p) => p.t === "voice").map((p) => p.ids), [[]], "one closing empty list");
  assert.deepEqual(api.voice.speaking(), []);
});

await test("a page that wakes up from a freeze confirms before it re-sends; not confirmed = nothing sent, and its stop is silent", async () => {
  sock.onopen?.(); sock.onmessage?.({ data: JSON.stringify({ t: "hello", members: [{ id: "123456789012345678", name: "p" }], discord: "ready" }) });
  store.discordUsers = { "123456789012345678": "A" };
  api.speakAs("e1");
  sock.onmessage({ data: JSON.stringify({ t: "speaking", id: "123456789012345678", on: true }) });
  timers.filter((t) => t.ms === 0 || t.ms < 200).forEach((t) => t.fn()); // the throttled send
  await flush();
  const sent = out.filter((p) => p.t === "voice").map((p) => p.ids);
  assert.deepEqual(sent.at(-1), ["e1"], "the writer page broadcasts (no sibling: no confirmation needed)");
  // frozen: a sibling page exists and took over; this page does not know yet (still acting here), its confirmation fails
  globalThis.__peers = [{ id: "sibling", born: 1 }];
  globalThis.__confirm = false;
  out.length = 0;
  const keepalive = timers.filter((t) => t.ms === 5000).at(-1);
  const realNow = Date.now;
  Date.now = () => realNow() + 20000;   // the page slept 20 s: its keepalive fires late
  try { keepalive.fn(); await flush(); } finally { Date.now = realNow; }
  assert.deepEqual(out.filter((p) => p.t === "voice"), [], "the stale keepalive is not sent");
  // the election's "gone" arrives: the role is no longer here, but stays with this USER: no closing list from this page
  globalThis.__acting = false;
  globalThis.__tabsChanged();
  await flush();
  assert.deepEqual(out.filter((p) => p.t === "voice"), [], "silent: the new writer page owns the list now");
  assert.equal(api.voice.status(), "off");
  delete globalThis.__peers; delete globalThis.__confirm;
});

await test("a confirmation that fails while this page stays the writer page does not lose the list: it is asked again shortly", async () => {
  globalThis.__peers = [{ id: "sibling", born: 1 }];   // a sibling (crashed, not yet dropped) makes send() confirm first
  globalThis.__acting = true;
  globalThis.__tabsChanged();
  await flush();
  sock.onopen?.(); sock.onmessage?.({ data: JSON.stringify({ t: "hello", members: [{ id: "123456789012345678", name: "p" }], discord: "ready" }) });
  globalThis.__confirm = false;                         // ...and this round fails (the round in which the silent sibling is dropped)
  out.length = 0;
  const before = timers.length;
  sock.onmessage({ data: JSON.stringify({ t: "speaking", id: "123456789012345678", on: true }) });
  const realNow = Date.now;
  Date.now = () => realNow() + 20000;   // the last confirmation is old
  try { for (const t of timers.slice(before).filter((t) => t.ms < 200)) t.fn(); await flush(); } finally { Date.now = realNow; } // the throttled send
  assert.deepEqual(out.filter((p) => p.t === "voice"), [], "not confirmed: nothing sent yet");
  const again = timers.slice(before).find((t) => t.ms === 500);
  assert.ok(again, "a retry is scheduled while the role stays here");
  globalThis.__confirm = true;
  again.fn(); await flush();
  assert.deepEqual(out.filter((p) => p.t === "voice").map((p) => p.ids).at(-1), ["e1"], "the list goes out after the retry");
  delete globalThis.__peers; delete globalThis.__confirm;
});

await test("the writer page that just lost its last sibling (a thaw: its own ping timers dropped them) waits one hello period before it broadcasts", async () => {
  globalThis.__peers = [{ id: "sibling", born: 1 }];
  globalThis.__tabsChanged(); await flush();            // this page sees a sibling
  globalThis.__peers = [];
  globalThis.__tabsChanged(); await flush();            // ...and drops it (no "gone" handled yet)
  out.length = 0;
  const before = timers.length;
  sock.onmessage({ data: JSON.stringify({ t: "speaking", id: "123456789012345678", on: false }) }); // the list changes: ["e1"] -> []
  const fired = new Set(), realNow = Date.now;
  Date.now = () => realNow() + 500;           // the speaking hold (300 ms) is over
  try {
    for (let round = 0; round < 5; round++) {   // the hold, then the throttled send
      for (const t of timers.slice(before).filter((t) => t.ms < 1000 && !fired.has(t))) { fired.add(t); t.fn(); }
      await flush();
    }
  } finally { Date.now = realNow; }
  assert.deepEqual(out.filter((p) => p.t === "voice"), [], "nothing sent right after losing the last sibling");
  const wait = timers.slice(before).find((t) => t.ms > 5000 && t.ms <= 7100);
  assert.ok(wait, "the send waits about one hello period");
  // the sibling's "gone" arrives meanwhile: the role leaves this page; the deferred list is dropped silently
  globalThis.__acting = false;
  globalThis.__tabsChanged(); await flush();
  wait.fn(); await flush();
  assert.deepEqual(out.filter((p) => p.t === "voice"), [], "nothing sent: the role stayed with this user, the new writer page owns the list");
  delete globalThis.__peers;
});

await test("a page that takes over from a crashed sibling (it was not the writer while it had it) broadcasts at once", async () => {
  // state from the previous test: this page does not act, its sibling does
  globalThis.__peers = [{ id: "sibling", born: 1 }];
  globalThis.__tabsChanged(); await flush();
  globalThis.__peers = [];                               // the sibling crashed and was dropped...
  globalThis.__acting = true;                            // ...and this page acts now; the role event may come first
  globalThis.__tabsChanged(); await flush();
  sock.onopen?.(); sock.onmessage?.({ data: JSON.stringify({ t: "hello", members: [{ id: "123456789012345678", name: "p" }], discord: "ready" }) });
  out.length = 0;
  const before = timers.length;
  sock.onmessage({ data: JSON.stringify({ t: "speaking", id: "123456789012345678", on: true }) });
  const fired = new Set();
  for (let round = 0; round < 5; round++) {
    for (const t of timers.slice(before).filter((t) => t.ms < 1000 && !fired.has(t))) { fired.add(t); t.fn(); }
    await flush();
  }
  assert.deepEqual(out.filter((p) => p.t === "voice").map((p) => p.ids).at(-1), ["e1"], "sent without the lonely wait");
  delete globalThis.__peers;
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
process.exit(process.exitCode ?? 0);
