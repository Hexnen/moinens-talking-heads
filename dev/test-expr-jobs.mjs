// ai-gen Pracownia (UX phase 3, I-1): Talking Heads' job rows (scripts/expr/jobs-source.mjs) and the feature-detected
// registration. Fake game/foundry; no network. Run from the module folder: node dev/test-expr-jobs.mjs
import assert from "node:assert/strict";

const actors = new Map();
const flags = new Map();
const hooks = [];
globalThis.Hooks = { on: (n, f) => hooks.push([n, f]), callAll() {} };
globalThis.foundry = { utils: { fromUuidSync: (u) => actors.get(u) ?? null } };
const L = { "MTH.Gen.Status.processing": "wycina…", "MTH.Gen.Status.depth": "mapa głębi…", "MTH.Gen.Status.failed": "błąd",
  "MTH.Gen.StatusM.refused": "odrzucony (moderacja)", "MTH.Gen.Status.refused": "odrzucona (moderacja)",
  "MTH.Gen.Status.unprocessed": "opłacona, nieprzetworzona", "MTH.Gen.Notify.OpenWorkshop": "Otwórz pracownię min" };
globalThis.game = {
  i18n: { has: (k) => k in L, localize: (k) => L[k] ?? k },
  modules: new Map([["moinens-talking-heads", { title: "Talking Heads" }]]),
  get actors() { return [...actors.values()]; }
};
const mkActor = (id, name, art) => {
  const a = { id, uuid: `Actor.${id}`, name, img: `${id}.webp`, getFlag: (m, k) => (k === "art" ? flags.get(id) : undefined) };
  actors.set(a.uuid, a);
  if (art) flags.set(id, art);
  return a;
};

const { thJobRows, registerJobSource } = await import("../scripts/expr/jobs-source.mjs");
const labelOf = ({ kind, key }) => (kind === "anchor" ? "Wzorzec" : kind === "expr" ? `Mina: ${key}` : kind);

let n = 0;
const test = (name, fn) => { fn(); n++; console.log(`ok   ${name}`); };

mkActor("bb", "Battle Beast");
mkActor("om", "Omni-Man", { v: 2, sets: { base: { id: "s1", items: {}, unprocessed: { happy: { raw: "talking-heads/expr/s1/happy.ab_raw.png", kind: "expr", r: "ab", at: 1000, error: "HTTP 500" } } } } });

test("progress states become rows: running, processing (with the word), error, refused (masculine for the anchor)", () => {
  const progress = new Map([["Actor.bb", new Map([["neutral", "refused"], ["smile", "generating"], ["sad", "processing"], ["angry", "depth"], ["calm", "failed"], ["x", "weird"]])]]);
  const rows = thJobRows(progress, labelOf);
  const by = Object.fromEntries(rows.filter((r) => r.uuid === "Actor.bb").map((r) => [r.what, r]));
  assert.equal(by["Wzorzec"].state, "refused");
  assert.equal(by["Wzorzec"].detail, "odrzucony (moderacja)");
  assert.equal(by["Mina: smile"].state, "running");
  assert.equal(by["Mina: smile"].detail, "");
  assert.equal(by["Mina: sad"].state, "processing");
  assert.equal(by["Mina: sad"].detail, "wycina…");
  assert.equal(by["Mina: angry"].detail, "mapa głębi…");
  assert.equal(by["Mina: calm"].state, "error");
  assert.equal(Object.keys(by).length, 5);
  assert.equal(by["Mina: sad"].name, "Battle Beast");
  assert.equal(by["Mina: sad"].img, "bb.webp");
  assert.equal(by["Mina: sad"].actionLabel, "Otwórz pracownię min");
});

test("paid unprocessed pictures are rows to finish (retry) with the reason; not twice when already in progress", () => {
  let rows = thJobRows(new Map(), labelOf);
  const un = rows.find((r) => r.uuid === "Actor.om");
  assert.equal(un.state, "retry");
  assert.match(un.detail, /opłacona, nieprzetworzona: HTTP 500/);
  assert.equal(un.at, 1000);
  rows = thJobRows(new Map([["Actor.om", new Map([["happy", "processing"]])]]), labelOf);
  assert.equal(rows.filter((r) => r.uuid === "Actor.om").length, 1);
  assert.equal(rows.find((r) => r.uuid === "Actor.om").state, "processing");
});

test("bugfix H-11: a failure from a partia says so and folds ai-gen's partia row for the character", () => {
  const progress = new Map([["Actor.bb", new Map([["angry", "refused"], ["calm", "failed"], ["sad", "failed"], ["smile", "generating"]])]]);
  const from = new Map([["Actor.bb|angry", { batchId: "B7", at: 5000 }], ["Actor.bb|smile", { batchId: "B7", at: 5000 }], ["Actor.bb|calm", { batchId: "B8", at: 6000, error: "No key background." }]]);
  const by = Object.fromEntries(thJobRows(progress, labelOf, from).filter((r) => r.uuid === "Actor.bb").map((r) => [r.what, r]));
  assert.equal(by["Mina: angry"].mode, "batch");
  assert.deepEqual(by["Mina: angry"].fold, { uuid: "Actor.bb", since: 5000, batchId: "B7" });
  assert.equal(by["Mina: calm"].mode, "batch");
  assert.match(by["Mina: calm"].detail, /No key background\.$/, "bugfix H-12: the reason is on the row");
  assert.equal(by["Mina: angry"].detail, "odrzucona (moderacja)", "a refusal keeps its word");
  assert.equal(by["Mina: smile"].fold, undefined, "only failures fold");
  assert.equal(by["Mina: sad"].mode, undefined, "a Now failure stays Now");
});

test("registration is feature-detected; the action opens the character's workshop; owns its Now rows", () => {
  assert.equal(registerJobSource({}, { progress: new Map(), labelOf, openWorkshopFor: () => {} }), null);
  let reg = null;
  const opened = [];
  const api = { jobs: { register: (src) => { reg = src; return () => {}; }, changed() {} } };
  const off = registerJobSource(api, { progress: new Map(), labelOf, openWorkshopFor: (u) => opened.push(u) });
  assert.equal(typeof off, "function");
  assert.equal(reg.id, "moinens-talking-heads");
  assert.equal(reg.ownsNow, true);
  assert.ok(Array.isArray(reg.list()));
  reg.act("Actor.bb|smile");
  assert.deepEqual(opened, ["Actor.bb"]);
  registerJobSource(api, { progress: new Map(), labelOf, openWorkshopFor: () => {} });
  assert.equal(hooks.filter(([h]) => h === "moinens-talking-heads.genProgress").length, 1);   // hooked once
});

console.log(`\n${n} passed`);
