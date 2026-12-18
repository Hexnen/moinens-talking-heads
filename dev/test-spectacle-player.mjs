// Spectacle playback and writer on a mocked Foundry seat (wave 1 review dev/reviews/wave1-spectacle.md S3, S4, S6-S11).
// The real player.mjs / show-writer.mjs / index.mjs run against a fake game, DOM and a virtual clock; stage.mjs (the bust
// stage: PIXI, canvas) is replaced by a stub through a module loader hook. Run from the module folder:
//   node dev/test-spectacle-player.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";
import { register } from "node:module";
import { applyUpdate } from "./flag-merge.mjs";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (/(^|\\/)stage\\.mjs$/.test(spec) && ctx.parentURL && /\\/scripts\\/spectacle\\//.test(ctx.parentURL))
    return { url: "data:text/javascript,export const stageDebug = () => null; export const depthView = () => globalThis.__depthView ?? null;", shortCircuit: true };
  return next(spec, ctx);
}`));

/* ---------------- virtual clock ---------------- */
let now = 100000, tid = 0;
// the server's clock (table time) = this page's clock + clockShift; a server restart moves it back by hours (wave 2 live QA F1)
let clockShift = 0;
const timers = new Map();
globalThis.setTimeout = (fn, ms = 0) => { const id = ++tid; timers.set(id, { at: now + Math.max(0, Number(ms) || 0), fn }); return id; };
globalThis.clearTimeout = (id) => { timers.delete(id); };
const advance = (ms) => {
  const end = now + ms;
  for (;;) {
    let next = null;
    for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
    if (!next) break;
    timers.delete(next[0]); now = next[1].at; next[1].fn();
  }
  now = end;
};
Object.defineProperty(globalThis.performance, "now", { value: () => now, configurable: true, writable: true });
globalThis.requestAnimationFrame = () => 0;
globalThis.cancelAnimationFrame = () => {};
globalThis.requestIdleCallback = undefined;

/* ---------------- DOM ---------------- */
class El {
  constructor(tag) { this.tagName = String(tag).toUpperCase(); this.children = []; this.dataset = {}; this.style = { setProperty() {} }; this.listeners = {}; this.parent = null; this.className = ""; }
  setAttribute() {} addEventListener(t, f) { (this.listeners[t] ??= []).push(f); }
  append(...c) { for (const x of c) { x.parent = this; this.children.push(x); } }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((x) => x !== this); this.parent = null; }
  get clientWidth() { return 1920; } get clientHeight() { return 1080; }
}
globalThis.HTMLElement = El;
const body = new El("body");
globalThis.document = { createElement: (t) => new El(t), body, documentElement: { clientWidth: 1920, clientHeight: 1080 }, fonts: { load: async () => {} } };
const winListeners = new Map();
globalThis.window = { addEventListener: (t, f) => winListeners.set(f, t), removeEventListener: (t, f) => winListeners.delete(f) };
globalThis.innerWidth = 1920; globalThis.innerHeight = 1080;
const pressEscape = () => { const ev = { key: "Escape", target: body, preventDefault() {}, stopImmediatePropagation() {} }; for (const [f, t] of [...winListeners]) if (t === "keydown") f(ev); };

/* pictures: every url decodes to a 1536 x 1536 bitmap (the largest the cache keeps) */
let closed = 0;
globalThis.Image = class { decode() { return Promise.resolve(); } get naturalWidth() { return 1536; } get naturalHeight() { return 1536; } };
globalThis.createImageBitmap = async () => ({ width: 1536, height: 1536, close() { closed++; } });

/* ---------------- game ---------------- */
const settings = new Map([["moinens-talking-heads.spectacleMode", "full"], ["moinens-talking-heads.vsAuto", true], ["moinens-talking-heads.vsNames", true],
  ["moinens-talking-heads.vsLength", 4000], ["moinens-talking-heads.introLength", 3000], ["moinens-talking-heads.spectacleLead", 1200],
  ["moinens-talking-heads.vsSound", "sounds/vs.ogg"], ["moinens-talking-heads.introSound", "sounds/intro.ogg"], ["core.globalInterfaceVolume", 0.5]]);
const writes = [];
let breakOn = false;
const me = { id: "gm1", isGM: true, active: true, hasPermission: () => true };
const hooks = new Map(); let hid = 0;
const hookLog = [];
globalThis.Hooks = { on(n, f) { const id = ++hid; hooks.set(id, { n, f }); return id; }, once(n, f) { return this.on(n, f); }, off(n, id) { hooks.delete(id); },
  callAll(n, e) { if (n === "moinensTalkingHeads.spectacle") hookLog.push(e); for (const h of [...hooks.values()]) if (h.n === n) h.f(e); } };
const played = [];
globalThis.foundry = {
  utils: { getRoute: (p) => `/${p}`, randomID: (n = 12) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, "x") },
  audio: { AudioHelper: { play: (o) => { played.push(o); } } },
  applications: { api: { ApplicationV2: class {}, HandlebarsApplicationMixin: (c) => c }, ux: {} },
  data: { fields: { BooleanField: class {}, NumberField: class {}, StringField: class {}, FilePathField: class {}, ArrayField: class {} } },
  documents: { Combatant: class {}, TokenDocument: class {}, Actor: class {} }
};
const combats = new Map();
/** combat.setFlag as Foundry does it: the key may be a dot path, objects merge into the stored flag (getFlag(m, k) = flags[k]). */
const flagSetter = (flags) => async (m, k, v) => { applyUpdate(flags, { [k]: v }); };
globalThis.game = {
  user: me,
  users: { getDesignatedUser: (fn) => (fn(me) ? me : null) },
  i18n: { localize: (k) => k, format: (k) => k },
  time: { get serverTime() { return now + clockShift; } },
  combat: null,
  combats: { get: (id) => combats.get(id), get contents() { return [...combats.values()]; }, find: (fn) => [...combats.values()].find(fn), [Symbol.iterator]: () => combats.values() },
  modules: { get: (id) => (id === "moinens-technical-break" ? { active: true } : id === "moinens-talking-heads" ? { api: null } : null) },
  settings: {
    get: (m, k) => { if (m === "moinens-technical-break" && k === "active") return breakOn; const key = `${m}.${k}`; if (!settings.has(key)) throw new Error(`no setting ${key}`); return settings.get(key); },
    set: async (m, k, v) => { settings.set(`${m}.${k}`, v); writes.push({ k, v }); },
    register: () => {}
  }
};
globalThis.canvas = { scene: { id: "S1" } };
globalThis.CONFIG = { queries: {} };
globalThis.CONST = { KEYBINDING_PRECEDENCE: { NORMAL: 0, PRIORITY: 1 }, USER_ROLES: { GAMEMASTER: 4 } };

const P = await import("../scripts/spectacle/player.mjs");
const S = await import("../scripts/spectacle/show-state.mjs");
const W = await import("../scripts/spectacle/show-writer.mjs");

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

const mounts = [];
const look = { id: "fake", mount: (ctx) => { const m = { id: ctx.root.dataset.show, destroyed: false }; mounts.push(m); return { destroy() { m.destroyed = true; } }; } };
P.registerLook("vs", look); P.registerLook("intro", look);

const intro = { name: "X", img: "", pose: "", title: "", quote: "", color: "" };
const vsPl = { layout: "auto", sides: { heroes: [{ name: "M", img: "", strip: "", count: 1, color: "", tier: "pc" }], foes: [{ name: "F", img: "", strip: "", count: 1, color: "", tier: "named" }] }, more: { heroes: 0, foes: 0 } };
const KEY = "moinens-talking-heads.spectacle";
let n = 0;
/** The writer writes the next show (the same reducer as show-writer, on the table clock), every seat's onChange runs syncFromSetting. */
const write = (req) => { const { show } = S.startShow(settings.get(KEY), { tableMs: req.kind === "vs" ? 4000 : 3000, ...req }, { now: P.tableNow(), lead: 1200, newId: () => `id${++n}` }); settings.set(KEY, show); P.syncFromSetting(); return show; };
const stopAll = () => { const next = S.stopShow(settings.get(KEY), P.tableNow()); if (next) { settings.set(KEY, next); P.syncFromSetting(); } return next; };
const ids = () => P.currentRuns().map((r) => `${r.id}:${r.mounted ? "on" : "wait"}`).sort();
const clean = () => { P.skipLocal(); advance(20000); settings.set(KEY, {}); played.length = 0; hookLog.length = 0; };

await test("S3: skip for everyone stops the intro on screen on this seat; the VS queued behind it still plays", () => {
  const A = write({ kind: "intro", sceneId: "S1", payload: intro });
  advance(1300);
  const B = write({ kind: "vs", sceneId: "S1", combatId: "C1", payload: vsPl });
  assert.deepEqual(ids(), [`${A.id}:on`, `${B.id}:wait`]);
  stopAll();
  assert.deepEqual(ids(), [`${B.id}:wait`], "A gone, B waits");
  advance(B.at - now + 1);
  assert.deepEqual(ids(), [`${B.id}:on`], "B plays at its start");
  clean();
});

await test("S4: a skip write neither cancels the queued show nor lets the next one overlap", () => {
  const A = write({ kind: "intro", sceneId: "S1", payload: intro });
  advance(1300);
  const B = write({ kind: "vs", sceneId: "S1", combatId: "C1", payload: vsPl });
  write({ kind: "vs", sceneId: "S2", combatId: "C2", skip: true });
  assert.deepEqual(ids(), [`${A.id}:on`, `${B.id}:wait`], "B still queued after the skip");
  const C = write({ kind: "intro", sceneId: "S1", payload: intro });
  assert.ok(C.at >= B.until, `C at ${C.at} overlaps B until ${B.until}`);
  assert.deepEqual(ids(), [`${A.id}:on`, `${B.id}:wait`, `${C.id}:wait`]);
  clean();
});

await test("S9: Escape and the skip key end only the show on screen, not the one queued behind it", () => {
  const A = write({ kind: "intro", sceneId: "S1", payload: intro });
  advance(1300);
  const B = write({ kind: "vs", sceneId: "S1", combatId: "C1", payload: vsPl });
  pressEscape();
  assert.deepEqual(ids(), [`${B.id}:wait`]);
  assert.ok(!hookLog.some((e) => e.phase === "end" && e.id === B.id), "no 'end' for the queued VS");
  advance(B.at - now + 1);
  assert.equal(P.skipLocal({ mountedOnly: true }), true);
  assert.deepEqual(ids(), []);
  clean();
});

await test("S8: a skipped show does not come back on a canvas redraw; a show left with the scene rejoins on return", () => {
  const A = write({ kind: "intro", sceneId: "S1", payload: intro, tableMs: 3500 });
  advance(1300);
  P.skipLocal({ mountedOnly: true });
  P.onSceneChange();                                       // the GM edits the grid: canvasReady on the same scene
  assert.deepEqual(ids(), [], "skipped stays skipped");
  canvas.scene = { id: "S9" }; P.onSceneChange(); canvas.scene = { id: "S1" }; P.onSceneChange();
  assert.deepEqual(ids(), [], "a round trip does not bring back a skipped show either");
  clean();
  const B = write({ kind: "intro", sceneId: "S1", payload: intro, tableMs: 3500 });
  advance(1300);
  canvas.scene = { id: "S9" }; P.onSceneChange();
  assert.deepEqual(ids(), []);
  canvas.scene = { id: "S1" }; P.onSceneChange(); advance(1);
  assert.deepEqual(ids(), [`${B.id}:on`], "left with the scene: rejoins");
  P.onSceneChange();
  assert.deepEqual(ids(), [`${B.id}:on`], "a redraw while it plays changes nothing");
  clean();
  const C = write({ kind: "intro", sceneId: "S2", payload: intro, tableMs: 3500 });   // another scene's show: dropped here
  assert.deepEqual(ids(), []);
  advance(1300); canvas.scene = { id: "S2" }; P.onSceneChange(); advance(1);
  assert.deepEqual(ids(), [`${C.id}:on`], "a show for the scene the seat moves to joins");
  canvas.scene = { id: "S1" };
  clean();
});

await test("S6 / wave 2 T4: a muted interface plays no show sound; a set volume plays at 1 on the interface channel (its gain is that volume)", () => {
  settings.set("core.globalInterfaceVolume", 0);
  write({ kind: "vs", sceneId: "S1", combatId: "C1", payload: vsPl });
  advance(6000);
  assert.equal(played.length, 0, "muted: nothing");
  settings.set("core.globalInterfaceVolume", 0.3);
  write({ kind: "vs", sceneId: "S1", combatId: "C1", payload: vsPl });
  advance(6000);
  assert.equal(played.length, 1); assert.equal(played[0].volume, 1, "not squared: the channel applies 0.3");
  assert.equal(played[0].channel ?? "interface", "interface");
  settings.set("core.globalInterfaceVolume", 0.5);
  clean();
});

await test("S11: the bitmap cache holds a byte budget, not just a count; evicted bitmaps are closed", async () => {
  const before = closed;
  for (let i = 0; i < 40; i++) await P.warm(`pics/p${i}.webp`);
  const st = P.cacheStats();
  assert.ok(st.bytes <= P.CACHE_BYTES, `${st.bytes} > ${P.CACHE_BYTES}`);
  assert.ok(st.count < 40 && st.count >= 1, `count ${st.count}`);
  assert.equal(closed - before, 40 - st.count, "every evicted bitmap closed");
});

await test("S10: the automatic VS during a technical break is not used up (no write, no playedAt)", async () => {
  W.registerShowWriter();
  const flags = {};
  const setFlag = flagSetter(flags);
  const combat = { id: "C7", round: 1, scene: { id: "S1" }, active: true, combatants: { contents: [] }, getFlag: (m, k) => flags[k], setFlag };
  combats.set(combat.id, combat);
  const upd = [...hooks.values()].filter((h) => h.n === "updateCombat").map((h) => h.f);
  const createC = [...hooks.values()].filter((h) => h.n === "createCombat").map((h) => h.f);
  for (const f of createC) f({ id: "C7", round: 0 });
  breakOn = true;
  const w0 = writes.length;
  for (const f of upd) f(combat, { round: 1 });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(writes.length, w0, "nothing written");
  assert.equal(flags.vs?.playedAt, undefined, "playedAt stays unset");
  breakOn = false;
});

await test("bughunt r3: the writer user on two pages: only the page that issued the round change writes the automatic VS", async () => {
  const flags = {};
  const combat = { id: "C10", round: 1, scene: { id: "S1" }, active: true, combatants: { contents: [] }, getFlag: (m, k) => flags[k], setFlag: flagSetter(flags) };
  combats.set(combat.id, combat);
  const of = (n) => [...hooks.values()].filter((h) => h.n === n).map((h) => h.f);
  for (const f of of("createCombat")) f({ id: "C10", round: 0 });
  const w0 = writes.length;
  for (const f of of("updateCombat")) f(combat, { round: 1 }, {}, me.id);          // issued on my other page: no preUpdate here
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(writes.length, w0, "the other page acts, this one writes nothing");
  assert.equal(flags.vs?.playedAt, undefined);
  for (const f of of("createCombat")) f({ id: "C10", round: 0 });
  for (const f of of("preUpdateCombat")) f(combat, { round: 1 }, {}, me.id);       // issued on this page
  for (const f of of("updateCombat")) f(combat, { round: 1 }, {}, me.id);
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(writes.length, w0 + 1, "this page writes it");
  clean();
});

await test("bughunt r4: a round change issued by another user is acted on by the writer's acting page (page election; one page here)", async () => {
  const flags = {};
  const combat = { id: "C11", round: 1, scene: { id: "S1" }, active: true, combatants: { contents: [] }, getFlag: (m, k) => flags[k], setFlag: flagSetter(flags) };
  combats.set(combat.id, combat);
  const of = (n) => [...hooks.values()].filter((h) => h.n === n).map((h) => h.f);
  for (const f of of("createCombat")) f({ id: "C11", round: 0 });
  const w0 = writes.length;
  for (const f of of("updateCombat")) f(combat, { round: 1 }, {}, "someOtherGM");
  for (let i = 0; i < 20; i++) await Promise.resolve();
  assert.equal(writes.length, w0 + 1, "written once");
  // the guard sits in the query handler (moinen-sync rpc: only the writer user's acting page answers) and the auto path
  const src = (await import("node:fs")).readFileSync(new URL("../scripts/spectacle/show-writer.mjs", import.meta.url), "utf8");
  assert.match(src, /handleWriter\("show", onShow/);
  // stage 6b: the writer page itself (role "stage": writer user AND acting page) instead of actingTab() after isWriterUser()
  assert.match(src, /userId === game\.user\.id \? Promise\.resolve\(mine\) : writerPage\(\)/);
  clean();
});

await test("bughunt r4: writer hand-over: showOp retries a 'notWriter' on the new writer; a queued op goes to the new writer", async () => {
  const keep = game.users.getDesignatedUser;
  let designated, calls = [];
  game.users.getDesignatedUser = () => designated;
  try {
    // our view was behind: B says notWriter, the role is ours now -> applied here (nothing live: the stop's own answer)
    const B = { id: "gmB", name: "B", query: async (q, p) => { calls.push(["B", p.data.type]); designated = me; throw new Error("notWriter"); } };
    designated = B;
    assert.deepEqual(await W.showOp({ type: "stop" }), { ok: false, reason: "nothingLive" });
    assert.deepEqual(calls, [["B", "stop"]]);
    // the role moves while the op waits in this writer's queue: it is forwarded, an automatic VS is dropped
    const C = { id: "gmC", name: "C", query: async (q, p) => { calls.push(["C", p.data.type]); return { ok: true, forwarded: true }; } };
    designated = me;
    const p = W.showOp({ type: "stop" });
    designated = C;
    assert.deepEqual(await p, { ok: true, forwarded: true });
    assert.deepEqual(calls.at(-1), ["C", "stop"]);
    // a third GM's notWriter that is not a hand-over (same writer) still rejects
    designated = { id: "gmD", name: "D", query: async () => { throw new Error("notWriter"); } };
    const d = assert.rejects(W.showOp({ type: "stop" }), /notWriter/);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    advance(1100);   // moinen-sync rpc waits 1 s for a hand-over to show before it gives up (HANDOVER_MS)
    await d;
  } finally { game.users.getDesignatedUser = keep; }
  clean();
});

await test("S7: with vsNames off the writer's payload carries no names", async () => {
  settings.set("moinens-talking-heads.vsNames", false);
  const Ct = foundry.documents.Combatant;
  const mk = (name, disposition, owned) => Object.assign(Object.create(Ct.prototype), { id: `cb${name}`, name, hidden: false, initiative: 1, token: { id: `t${name}`, name, disposition, hidden: false, texture: { src: "t.webp" }, actorLink: true, getFlag: () => null },
    actor: { id: `a${name}`, type: "npc", hasPlayerOwner: owned, img: "", prototypeToken: { texture: { src: "t.webp" }, name }, getFlag: () => null }, getFlag: () => null });
  const flags = {};
  const combat = { id: "C8", round: 0, scene: { id: "S1" }, active: true, combatants: { contents: [mk("Heroname", 1, true), mk("Villainname", -1, false)] }, getFlag: (m, k) => flags[k], setFlag: flagSetter(flags) };
  combats.set(combat.id, combat);
  const res = await W.showOp({ type: "vs", combatId: "C8", force: true });
  assert.ok(res.ok, JSON.stringify(res));
  const json = JSON.stringify(settings.get(KEY).payload);
  assert.ok(!/Heroname|Villainname/.test(json), json);
  settings.set("moinens-talking-heads.vsNames", true);
  clean();
});

await test("S1: through the real adapter and writer, a disguised combatant's art name, intro text and colour reach no payload", async () => {
  const { Combatant: Ct, TokenDocument: Td } = foundry.documents;
  const actorFlags = { art: { displayName: "Omni-Man" }, intro: { title: "Viltrumite Envoy", quote: "Think, Mark!", color: "#aa0000" } };
  const actor = { id: "aOmni", type: "superhero", hasPlayerOwner: false, img: "actors/omni.webp", prototypeToken: { texture: { src: "tokens/omni.webp" }, name: "Omni-Man", disposition: -1 },
    getFlag: (m, k) => actorFlags[k] ?? null };
  const token = Object.assign(Object.create(Td.prototype), { id: "tS", name: "Mysterious Stranger", disposition: -1, hidden: false, texture: { src: "tokens/stranger.webp" }, actorLink: false,
    actor, baseActor: actor, parent: { id: "S1" }, uuid: "Scene.S1.Token.tS", getFlag: () => null });
  const foe = Object.assign(Object.create(Ct.prototype), { id: "cbS", name: "Mysterious Stranger", hidden: false, initiative: 1, token, actor, getFlag: () => null });
  const hero = Object.assign(Object.create(Ct.prototype), { id: "cbH", name: "Mark", hidden: false, initiative: 2,
    token: { id: "tH", name: "Mark", disposition: 1, hidden: false, texture: { src: "t/m.webp" }, actorLink: true, getFlag: () => null },
    actor: { id: "aH", type: "superhero", hasPlayerOwner: true, img: "", prototypeToken: { texture: { src: "t/m.webp" }, name: "Mark" }, getFlag: () => null }, getFlag: () => null });
  const flags = {};
  combats.set("C9", { id: "C9", round: 0, scene: { id: "S1" }, active: true, combatants: { contents: [hero, foe] }, getFlag: (m, k) => flags[k], setFlag: flagSetter(flags) });
  await W.showOp({ type: "vs", combatId: "C9", force: true });
  const vsJson = JSON.stringify(settings.get(KEY).payload);
  assert.ok(vsJson.includes("Mysterious Stranger"), vsJson);
  assert.ok(!/Omni|omni|Viltrum|aa0000/.test(vsJson), vsJson);
  globalThis.fromUuid = async (u) => (u === token.uuid ? token : null);
  await W.showOp({ type: "intro", uuid: token.uuid });
  const inJson = JSON.stringify(settings.get(KEY).payload);
  assert.ok(!/Omni|omni|Viltrum|Think|aa0000/.test(inJson), inJson);
  assert.equal(settings.get(KEY).payload.title, "Mysterious Stranger");
  clean();
});

await test("wave 2 T1: a renamed TOKEN (same texture) masks the VS card; an intro from the token HUD of a combatant renamed in the tracker is masked", async () => {
  const { Combatant: Ct, TokenDocument: Td } = foundry.documents;
  const actorFlags = { art: { displayName: "Omni-Man" }, intro: { title: "Viltrumite Envoy", quote: "Think, Mark!", color: "#aa0000" } };
  const actor = { id: "aOm2", type: "superhero", hasPlayerOwner: false, img: "actors/omni.webp", prototypeToken: { texture: { src: "tokens/omni.webp" }, name: "Omni-Man", disposition: -1 },
    getFlag: (m, k) => actorFlags[k] ?? null };
  // A: Token Config rename; core copies the token's name into the combatant's, so both say "Mysterious Stranger"
  const token = Object.assign(Object.create(Td.prototype), { id: "tR", name: "Mysterious Stranger", disposition: -1, hidden: false, texture: { src: "tokens/omni.webp" }, actorLink: false,
    actor, baseActor: actor, parent: { id: "S1" }, uuid: "Scene.S1.Token.tR", getFlag: () => null });
  const foe = Object.assign(Object.create(Ct.prototype), { id: "cbR", name: "Mysterious Stranger", tokenId: "tR", hidden: false, initiative: 1, token, actor, getFlag: () => null });
  const hero = Object.assign(Object.create(Ct.prototype), { id: "cbH2", name: "Mark", tokenId: "tH2", hidden: false, initiative: 2,
    token: { id: "tH2", name: "Mark", disposition: 1, hidden: false, texture: { src: "t/m.webp" }, actorLink: true, getFlag: () => null },
    actor: { id: "aH2", type: "superhero", hasPlayerOwner: true, img: "", prototypeToken: { texture: { src: "t/m.webp" }, name: "Mark" }, getFlag: () => null }, getFlag: () => null });
  const flags = {};
  combats.set("C10", { id: "C10", round: 0, scene: { id: "S1" }, active: true, combatants: { contents: [hero, foe] }, getFlag: (m, k) => flags[k], setFlag: flagSetter(flags) });
  await W.showOp({ type: "vs", combatId: "C10", force: true });
  const vsJson = JSON.stringify(settings.get(KEY).payload);
  assert.ok(vsJson.includes("Mysterious Stranger"), vsJson);
  assert.ok(!/Omni-Man|aa0000/.test(vsJson), vsJson);
  // B: the token keeps its name, the GM renamed the COMBATANT in the tracker; the intro is played from the token HUD
  token.name = "Omni-Man"; foe.name = "Mysterious Stranger";
  globalThis.fromUuid = async (u) => (u === token.uuid ? token : null);
  advance(20000);
  await W.showOp({ type: "intro", uuid: token.uuid });
  const inJson = JSON.stringify(settings.get(KEY).payload);
  assert.ok(!/Omni|Viltrum|Think|aa0000/.test(inJson), inJson);
  assert.equal(settings.get(KEY).payload.name, "Mysterious Stranger");
  // a numbered copy of an unrenamed token ("Omni-Man (2)") is not masked: its art name and intro stay
  foe.name = token.name = "Omni-Man (2)";
  advance(20000);
  await W.showOp({ type: "intro", uuid: token.uuid });
  assert.equal(settings.get(KEY).payload.title, "Viltrumite Envoy");
  combats.delete("C10");
  clean();
});

await test("S7: a show for another scene is not prepared (no download of its cast) on this seat", async () => {
  const idx = await import("../scripts/spectacle/index.mjs");
  void idx;
  // prepareLook is the setting's onChange; drive it through the registered setting
  let onChange = null;
  game.settings.register = (m, k, o) => { if (k === "spectacle") onChange = o.onChange; };
  game.keybindings = { register: () => {} };
  idx.registerSpectacle();
  let prepared = 0;
  P.registerLook("intro", { ...look, prepare: async () => { prepared++; } });
  settings.set(KEY, S.startShow(null, { kind: "intro", sceneId: "S2", payload: intro }, { now, lead: 1200, newId: () => "off1" }).show);
  onChange();
  assert.equal(prepared, 0, "another scene: not prepared");
  settings.set(KEY, S.startShow(null, { kind: "intro", sceneId: "S1", payload: intro }, { now, lead: 1200, newId: () => "on1" }).show);
  onChange();
  assert.equal(prepared, 1, "this scene: prepared");
  breakOn = true;
  settings.set(KEY, S.startShow(null, { kind: "intro", sceneId: "S1", payload: intro }, { now, lead: 1200, newId: () => "on2" }).show);
  onChange();
  assert.equal(prepared, 1, "during a break: not prepared");
  breakOn = false;
  clean();
});

await test("perf P1: warm() decodes from a fetched Blob (off the main thread) with the size from the header; <img> only as the fallback", async () => {
  const png = (w, h) => { const b = new Uint8Array(64); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82]); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
  const files = { "blob/a.png": png(941, 1672), "blob/b.png": png(3000, 2000) };
  const calls = [];
  let imgs = 0;
  const OldImage = globalThis.Image, oldBitmap = globalThis.createImageBitmap, oldFetch = globalThis.fetch;
  globalThis.Image = class extends OldImage { constructor() { super(); imgs++; } };
  globalThis.fetch = async (u) => (u = String(u).replace(/^\//, ""), files[u] ? { ok: true, blob: async () => new Blob([files[u]]) } : { ok: false });
  globalThis.createImageBitmap = async (src, o = {}) => { calls.push({ blob: src instanceof Blob, o }); return { width: o.resizeWidth ?? 941, height: o.resizeHeight ?? 1672, close() {} }; };
  try {
    const a = await P.warm("blob/a.png"), b = await P.warm("blob/b.png");
    assert.equal(imgs, 0, "no <img> on the main path");
    assert.deepEqual(calls[0], { blob: true, o: {} }, "941 x 1672: decoded as it is, no resize");
    assert.deepEqual(calls[1], { blob: true, o: { resizeWidth: 1536, resizeHeight: 1024, resizeQuality: "high" } }, "decoded and scaled in one call");
    assert.deepEqual([a.w, a.h, b.w, b.h], [941, 1672, 1536, 1024]);
    await P.warm("blob/missing.png");
    assert.equal(imgs, 1, "a picture the fetch cannot read falls back to <img>");
  } finally { globalThis.Image = OldImage; globalThis.createImageBitmap = oldBitmap; globalThis.fetch = oldFetch; }
});

await test("wave 2 T6: a JPEG turned 90 degrees by EXIF (orientation 6) over 1728 px decodes whole and is scaled from the turned bitmap", async () => {
  // APP1 Exif (MM, IFD0: Orientation = 6) then SOF0 4032 x 3024 (the STORED size; the upright photo is 3024 x 4032)
  const tiff = [77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  const app1 = [69, 120, 105, 102, 0, 0, ...tiff];
  const b = new Uint8Array(200);
  b.set([0xff, 0xd8, 0xff, 0xe1, 0, app1.length + 2, ...app1, 0xff, 0xc0, 0, 17, 8, 3024 >> 8, 3024 & 255, 4032 >> 8, 4032 & 255, 3]);
  const calls = [];
  const oldBitmap = globalThis.createImageBitmap, oldFetch = globalThis.fetch;
  globalThis.fetch = async (u) => (String(u).endsWith("photo.jpg") ? { ok: true, blob: async () => new Blob([b]) } : { ok: false });
  // the browser turns the picture: the whole decode is 3024 x 4032 (portrait)
  globalThis.createImageBitmap = async (src, o = {}) => { calls.push({ blob: src instanceof Blob, o }); return { width: o.resizeWidth ?? 3024, height: o.resizeHeight ?? 4032, close() {} }; };
  try {
    const p = await P.warm("blob/photo.jpg");
    assert.deepEqual(calls[0], { blob: true, o: {} }, "no resize box from the stored (sideways) size");
    assert.deepEqual(calls[1].o, { resizeWidth: 1152, resizeHeight: 1536, resizeQuality: "high" }, "scaled from the turned bitmap");
    assert.deepEqual([p.w, p.h], [1152, 1536], "portrait, not stretched");
  } finally { globalThis.createImageBitmap = oldBitmap; globalThis.fetch = oldFetch; }
});

/* ---------------- wave 2 live QA F1: a server restart turns the table clock back ---------------- */
const restart = (uptime = 202783) => { clockShift = uptime - now; };   // the new server's clock starts near 0
const oldRun = (uptime = 35800000) => { clockShift = uptime - now; };  // the old server had run ~10 h

await test("F1: after a restart the writer schedules from now, the stale queue is gone, expect() has no stale tail, the new show plays", async () => {
  const idx = await import("../scripts/spectacle/index.mjs");
  const api = idx.spectacleApi();
  P.registerLook("vs", look); P.registerLook("intro", look);   // registerSpectacle (S7) put the real looks back
  const flags = {};
  const combat = { id: "C11", round: 0, scene: { id: "S1" }, active: true, combatants: combats.get("C8").combatants, getFlag: (m, k) => flags[k], setFlag: flagSetter(flags) };
  combats.set("C11", combat);
  oldRun();
  write({ kind: "intro", sceneId: "S1", payload: intro });
  write({ kind: "vs", sceneId: "S1", combatId: "CX", payload: vsPl });
  advance(1300);
  assert.equal(api.vs.expectWhy(combat), "");
  assert.ok(api.vs.expect(combat).deadlineMs > 6000, "on its own clock the queue counts");
  // the server restarts; every client reloads (nothing of the old runs is left on this seat)
  P.skipLocal(); hookLog.length = 0; mounts.length = 0;
  restart();
  const stale = settings.get(KEY);
  assert.ok(stale.until - P.tableNow() > 3.5e7, "the setting still holds the old run's times");
  assert.equal(S.isStale(stale, P.tableNow()), true);
  assert.deepEqual(api.vs.expect(combat), { deadlineMs: 1200 + S.DEADLINE_PAD }, "no 9.9 h deadline");
  assert.deepEqual(await W.showOp({ type: "stop" }), { ok: false, reason: "nothingLive" }, "nothing live to stop");
  const res = await W.showOp({ type: "vs", combatId: "C11", force: true });
  assert.ok(res.ok, JSON.stringify(res));
  assert.equal(res.at, P.tableNow() + 1200, "scheduled from now + lead");
  assert.deepEqual(settings.get(KEY).queue, [], "the stale entries are not queued ahead");
  P.syncFromSetting();
  assert.ok(P.busyMs() <= 5200, `busy ${P.busyMs()}`);
  advance(1200);
  assert.ok(mounts.some((m) => m.id === res.id), "the new VS is on screen at its start");
  assert.ok(hookLog.some((e) => e.phase === "start" && e.id === res.id));
  advance(4000);
  assert.ok(hookLog.some((e) => e.phase === "end" && e.id === res.id));
  combats.delete("C11");
  clockShift = 0; clean();
});

await test("F1: a late joiner / reload / scene change does not play a show from the old clock", () => {
  // the old server had run only ~31 s: its last show starts 20 s ahead of the new clock (under FUTURE_MAX), written after now
  const oldNow = 30000;
  const st = S.startShow(null, { kind: "intro", sceneId: "S1", payload: intro, tableMs: 3000 }, { now: oldNow, lead: 1200, newId: () => "oldShort" }).show;
  restart(oldNow - 18800);
  settings.set(KEY, st);
  P.syncFromSetting();                                    // ready / onChange on a fresh seat
  assert.deepEqual(P.currentRuns(), [], "not scheduled 20 s ahead");
  P.onSceneChange();
  assert.deepEqual(P.currentRuns(), []);
  // a show this seat left with its scene (rejoin), then the restart: coming back does not rejoin it
  clockShift = 0;
  canvas.scene = { id: "S2" };
  const R = write({ kind: "intro", sceneId: "S1", payload: intro });
  assert.deepEqual(P.currentRuns(), []);
  restart();
  canvas.scene = { id: "S1" };
  P.onSceneChange();
  assert.ok(!P.currentRuns().some((r) => r.id === R.id), "no rejoin of a stale show");
  clockShift = 0; clean();
});

await test("F1: a run already scheduled keeps its page time when the table clock jumps; busyMs() never reports the jump", () => {
  mounts.length = 0;
  const D = write({ kind: "intro", sceneId: "S1", payload: intro });
  restart(5000);                                           // the clock jumps back before the start
  assert.ok(P.busyMs() <= 4200, `busy ${P.busyMs()}`);
  assert.ok(P.currentRuns().every((r) => r.untilMs <= 4200));
  advance(1200);
  assert.ok(mounts.some((m) => m.id === D.id), "mounted at its page time");
  advance(3000);
  assert.equal(P.busyMs(), 0);
  clockShift = 0; clean();
});

await test("v7 perf: a look with premountMs mounts that early, invisible and click-through, start hook at the start; behind a show on screen it mounts at its start", () => {
  const seen = [];
  P.registerLook("intro", { ...look, premountMs: 300, mount: (ctx) => { seen.push({ id: ctx.root.dataset.show, at: now, offsetMs: ctx.offsetMs, premount: !!ctx.premount, pe: ctx.root.style.pointerEvents, start: ctx.startPage }); return { destroy() {} }; } });
  try {
    const A = write({ kind: "intro", sceneId: "S1", payload: intro });
    const startA = A.at - P.tableNow() + now;
    advance(startA - now - 301);
    assert.equal(seen.length, 0, "not before the premount");
    advance(2);
    assert.equal(seen.length, 1, "premounted");
    assert.ok(seen[0].premount && seen[0].offsetMs < -250 && seen[0].offsetMs >= -300, JSON.stringify(seen[0]));
    assert.equal(seen[0].pe, "none");
    assert.ok(!hookLog.some((e) => e.phase === "start" && e.id === A.id), "no start hook in the lead");
    advance(startA - now + 1);
    assert.ok(hookLog.some((e) => e.phase === "start" && e.id === A.id), "start hook at the start");
    assert.equal(P.currentRuns().find((r) => r.id === A.id)?.mounted, true);
    // a show queued right behind A: A is still on screen at B's premount time, so B mounts at its own start
    const B = write({ kind: "intro", sceneId: "S1", payload: intro });
    const startB = B.at - P.tableNow() + now;
    advance(startB - now - 100);
    assert.equal(seen.filter((x) => x.id === B.id).length, 0, "B waits while A is on screen");
    advance(101);
    const b = seen.find((x) => x.id === B.id);
    assert.ok(b && !b.premount && b.offsetMs >= 0, JSON.stringify(b));
  } finally { P.registerLook("intro", look); clean(); }
});

await test("bughunt r5: Escape / skip key in an invisible premount lead are not swallowed and do not skip the show", () => {
  P.registerLook("intro", { ...look, premountMs: 300 });
  try {
    const A = write({ kind: "intro", sceneId: "S1", payload: intro });
    const startA = A.at - P.tableNow() + now;
    advance(startA - now - 200);                           // premounted, still invisible
    assert.deepEqual(ids(), [`${A.id}:on`]);
    assert.equal(P.showing(), true, "busy for warm-ups");
    assert.equal(P.onScreen(), false, "not on screen yet");
    let swallowed = false;
    const ev = { key: "Escape", target: body, preventDefault() { swallowed = true; }, stopImmediatePropagation() { swallowed = true; } };
    for (const [f, t] of [...winListeners]) if (t === "keydown") f(ev);
    assert.equal(swallowed, false, "Escape reaches Foundry");
    assert.equal(P.skipLocal({ mountedOnly: true }), false, "the skip key leaves the premount alone");
    assert.deepEqual(ids(), [`${A.id}:on`]);
    advance(201);                                          // the start: on screen now
    assert.equal(P.onScreen(), true);
    pressEscape();
    assert.deepEqual(ids(), [], "Escape skips the visible show");
  } finally { P.registerLook("intro", look); clean(); }
});

await test("cleanup TH-7: the writer's playedAt write names only that key: an `off` another GM switched meanwhile survives", async () => {
  const Ct = foundry.documents.Combatant;
  const mk = (name, disposition, owned) => Object.assign(Object.create(Ct.prototype), { id: `cb${name}`, name, hidden: false, initiative: 1, token: { id: `t${name}`, name, disposition, hidden: false, texture: { src: "t.webp" }, actorLink: true, getFlag: () => null },
    actor: { id: `a${name}`, type: "npc", hasPlayerOwner: owned, img: "", prototypeToken: { texture: { src: "t.webp" }, name }, getFlag: () => null }, getFlag: () => null });
  const flags = { vs: { off: false } };
  const keys = [];
  const set = flagSetter(flags);
  const combat = { id: "C12", round: 0, scene: { id: "S1" }, active: true, combatants: { contents: [mk("H", 1, true), mk("V", -1, false)] }, getFlag: (m, k) => flags[k],
    setFlag: async (m, k, v) => { keys.push(k); return set(m, k, v); } };
  combats.set(combat.id, combat);
  const gs = game.settings.set;
  // another GM switches the automatic VS off while the writer writes the show (after the writer read the flag)
  game.settings.set = async (m, k, v) => { if (k === "spectacle") flags.vs.off = true; return gs(m, k, v); };
  try { assert.ok((await W.showOp({ type: "vs", combatId: "C12", force: true })).ok); } finally { game.settings.set = gs; }
  assert.deepEqual(keys, ["vs.playedAt"]);
  assert.ok(flags.vs.playedAt > 0);
  assert.equal(flags.vs.off, true, "the switch is not put back from the writer's old copy");
  // the tracker switch writes only `off`
  const src = (await import("node:fs")).readFileSync(new URL("../scripts/spectacle/vs-controls.mjs", import.meta.url), "utf8");
  assert.match(src, /combat\.setFlag\(MODULE_ID, "vs\.off", !\(vsFlag\(combat\)\.off === true\)\)/);
  assert.doesNotMatch(src, /setFlag\(MODULE_ID, "vs", \{/);
  clean();
});

await test("cleanup TH-9: the writer user on two pages: showOp on the page that does not act sends the op to the acting page, writes nothing", async () => {
  const sent = [];
  me.query = async (q, p) => { sent.push([q, p.data.type]); return { ok: true, via: "query" }; };
  const w0 = writes.length;
  globalThis.__acting = false;
  try {
    assert.deepEqual(await W.showOp({ type: "logo" }), { ok: true, via: "query" });
    assert.deepEqual(sent, [["moinens-talking-heads.show", "logo"]]);
    assert.equal(writes.length, w0, "no write of the spectacle setting on this page");
    // the acting page applies it itself
    globalThis.__acting = true;
    const r = await W.showOp({ type: "logo" });
    assert.ok(r.ok && r.id, JSON.stringify(r));
    assert.equal(sent.length, 1);
    assert.equal(writes.length, w0 + 1);
  } finally { globalThis.__acting = undefined; delete me.query; }
  clean();
});

await test("TH-3: a show mounted before the stage's depth view exists pauses that view when it arrives; resumed at the end", () => {
  globalThis.__depthView = null;
  const A = write({ kind: "intro", sceneId: "S1", payload: intro });
  advance(1300);
  assert.deepEqual(ids(), [`${A.id}:on`]);
  assert.equal(P.depthPaused(), false, "nothing to pause yet");
  let woke = 0;
  const view = new (class { raf = 7; wake() { woke++; } })();   // wake on the prototype, as the real views
  globalThis.__depthView = view;   // the stage's async create resolves mid-show
  P.onDepthView();
  assert.equal(P.depthPaused(), true, "paused when it arrives");
  view.wake(); assert.equal(woke, 0, "nothing schedules a frame while the show is up");
  clean();
  assert.equal(P.depthPaused(), false); assert.ok(woke >= 1, "woken at the end");
  // no show on screen: a view that arrives is left running
  P.onDepthView(); assert.equal(P.depthPaused(), false);
  globalThis.__depthView = null;
});

await test("a technical break starting ends the show on screen and the one queued behind it", () => {
  const A = write({ kind: "intro", sceneId: "S1", payload: intro });
  advance(1300);
  const B = write({ kind: "vs", sceneId: "S1", combatId: "C1", payload: vsPl });
  breakOn = true;
  P.onSettingChange({ key: "moinens-technical-break.active" });
  assert.deepEqual(ids(), []);
  assert.ok([A.id, B.id].every((id) => hookLog.some((e) => e.phase === "end" && e.id === id)), "'end' for both");
  breakOn = false;
  clean();
});

await test("the first break ever in a world (the setting is CREATED) ends the show too", () => {
  write({ kind: "intro", sceneId: "S1", payload: intro });
  advance(1300);
  breakOn = true;
  Hooks.callAll("createSetting", { key: "moinens-technical-break.active" });
  assert.deepEqual(ids(), []);
  breakOn = false;
  clean();
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
