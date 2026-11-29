// Bughunt r5: the writer GM on two pages. Only the acting page (tab-leader.mjs) connects to the Discord bot and
// broadcasts; a "speak as" picked on the other page reaches the acting page (one choice per user); when the acting page
// goes, the other page takes over. tab-leader.mjs is replaced by a stub whose election result the test sets (module
// loader hook). Run from the module folder: node dev/test-voice-tabs.mjs
import assert from "node:assert/strict";
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (/(^|\\/)tab-leader\\.mjs$/.test(spec) && ctx.parentURL && /\\/voice\\.mjs$/.test(ctx.parentURL)) return { url: "data:text/javascript," + encodeURIComponent(\`
    export const actingTab = async () => globalThis.__acting;
    export function onTabsChanged(fn) { globalThis.__tabsChanged = fn; }\`), shortCircuit: true };
  return next(spec, ctx);
}`));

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
let onSocket = null;
globalThis.game = {
  user: A, users: { get: (id) => (id === "A" ? A : null), contents: [A], getDesignatedUser: (fn) => (fn(A) ? A : null) },
  settings: { register() {}, registerMenu() {}, get: (_m, k) => store[k], set: async (_m, k, v) => { store[k] = v; } },
  socket: { on: (_c, f) => { onSocket = f; }, emit: (_ch, p) => out.push(p) },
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
  assert.ok(timers.some((t) => t.ms === 10000), "it asks the election again later");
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

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
process.exit(process.exitCode ?? 0);
