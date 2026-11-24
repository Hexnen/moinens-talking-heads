// Spectacle phase 0 (plan dev/vs-screen-plan.md §7): sides, visibility, pictures, names, grouping, tiers, payload,
// show reducer, expect(), timeline, intro data. Run from the module folder: node dev/test-spectacle.mjs
import assert from "node:assert/strict";
import * as C from "../scripts/spectacle/cast-pure.mjs";
import * as S from "../scripts/spectacle/show-state.mjs";
import * as T from "../scripts/spectacle/timeline.mjs";
import * as I from "../scripts/spectacle/intro-data.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const D = C.DISP;
let seq = 0;
const rec = (o = {}) => ({ id: `c${++seq}`, type: "npc", owned: false, disposition: D.HOSTILE, hidden: false, tokenHidden: false, vsOut: false,
  combatantName: `Npc ${seq}`, tokenName: `Tok ${seq}`, actorName: "SECRET ACTOR", civilianName: "Mark Grayson", initiative: null,
  groupKey: `A${seq}`, members: 1, art: "", tokenSrc: `tokens/t${seq}.webp`, protoSrc: `tokens/t${seq}.webp`, actorImg: `actors/a${seq}.webp`, color: "", ...o });

/* ---------------- sides ---------------- */
test("fallback sides: every type x disposition x owner", () => {
  const types = ["superhero", "npc", "minions"];
  for (const type of types) for (const disposition of [D.FRIENDLY, D.NEUTRAL, D.HOSTILE]) for (const owned of [true, false]) {
    const want = owned || disposition === D.FRIENDLY ? "heroes" : "foes";
    assert.equal(C.fallbackSide({ type, disposition, owned }), want, `${type}/${disposition}/${owned}`);
  }
  assert.equal(C.fallbackSide({ type: "superhero", disposition: D.FRIENDLY, owned: false }), "heroes", "unowned FRIENDLY superhero = heroes");
  assert.equal(C.fallbackSide({ type: "superhero", disposition: D.HOSTILE, owned: false }), "foes", "unowned HOSTILE superhero (book villain) = foes");
  assert.equal(C.fallbackSide({ type: "challenge", disposition: D.FRIENDLY, owned: true }), null);
  assert.equal(C.fallbackSide({ type: "vehicle", disposition: D.FRIENDLY, owned: true }), null);
});

test("plus-ultra's side wins over the fallback; null = off screen", () => {
  assert.equal(C.sideOfRecord(rec({ side: "heroes", disposition: D.HOSTILE })), "heroes");
  assert.equal(C.sideOfRecord(rec({ side: "gm", disposition: D.FRIENDLY, owned: true })), "foes");
  assert.equal(C.sideOfRecord(rec({ side: null, type: "vehicle" })), null);
  assert.equal(C.sideOfRecord(rec({ disposition: D.FRIENDLY })), "heroes", "no side given: fallback");
  const cast = C.buildCast([rec({ side: null }), rec({ side: "heroes" }), rec({ side: "gm" })]);
  assert.equal(cast.heroes.length, 1); assert.equal(cast.foes.length, 1);
});

/* ---------------- visibility and leaks ---------------- */
test("hidden combatant, hidden token, SECRET, out of VS: absent from the payload (names, pictures, ids)", () => {
  const secret = [rec({ hidden: true, combatantName: "HIDDEN-A", art: "art/hidA.webp" }), rec({ tokenHidden: true, combatantName: "HIDDEN-B", tokenSrc: "t/hidB.webp", protoSrc: "t/hidB.webp" }),
    rec({ disposition: D.SECRET, combatantName: "HIDDEN-C", actorImg: "a/hidC.webp" }), rec({ vsOut: true, combatantName: "HIDDEN-D" })];
  const shown = [rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Hero" }), rec({ combatantName: "Villain" })];
  const p = C.vsPayload([...secret, ...shown]);
  const json = JSON.stringify(p);
  for (const bad of ["HIDDEN", "hidA", "hidB", "hidC", ...secret.map((r) => r.id), ...shown.map((r) => r.id), "SECRET ACTOR", "Mark Grayson", "A1", "Actor.", "Scene."]) assert.ok(!json.includes(bad), `leaked ${bad}: ${json}`);
  assert.deepEqual(p.sides.heroes.map((c) => c.name), ["Hero"]);
  assert.deepEqual(p.sides.foes.map((c) => c.name), ["Villain"]);
  assert.deepEqual(p.more, { heroes: 0, foes: 0 }, "a hidden one is not counted in +N either");
});

test("sanitizePayload keeps only the closed list of fields", () => {
  const raw = { layout: "auto", uuid: "Actor.abc", combatantId: "x", sides: { heroes: [{ name: "A", img: "a.webp", count: 2, color: "#AABBCC", tier: "pc", uuid: "Actor.x", actorId: "y", tokenUuid: "Scene.s.Token.t" }], foes: [], extra: [{ name: "Z" }] },
    more: { heroes: 1, foes: 0, ids: ["x"] }, secret: "yes" };
  const p = C.sanitizePayload("vs", raw);
  assert.deepEqual(p, { layout: "auto", sides: { heroes: [{ name: "A", img: "a.webp", count: 2, color: "#aabbcc", tier: "pc" }], foes: [] }, more: { heroes: 1, foes: 0 } });
  const i = C.sanitizePayload("intro", { name: "N", img: "x.webp", title: "T", quote: "Q", color: "red", actorUuid: "Actor.a", sound: "s.ogg" });
  assert.deepEqual(i, { name: "N", img: "x.webp", title: "T", quote: "Q", color: "" });
  assert.equal(C.sanitizePayload("boss", {}), null);
  assert.equal(C.sanitizePayload("vs", { sides: { heroes: [{ name: "A", img: "javascript:alert(1)" }, { name: "B", img: "data:image/png;base64,xx" }, { name: "C", img: "x.webm" }, { name: "D", img: "t/*.webp" }] } }).sides.heroes.map((c) => c.img).join(""), "");
});

test("payload cap: 30 cards -> 24 + the rest counted in +N (nobody vanishes)", () => {
  const many = Array.from({ length: 30 }, (_, k) => rec({ combatantName: `Foe ${String(k).padStart(2, "0")}`, type: k === 29 ? "minions" : "npc", members: 5 }));
  const p = C.vsPayload(many);
  assert.equal(p.sides.foes.length, 24);
  assert.equal(C.headcount(p.sides.foes) + p.more.foes, 29 + 5);
  const fit = C.fitSide(C.buildCast(many).foes, 5);
  assert.equal(fit.cards.length, 5); assert.equal(C.headcount(fit.cards) + fit.more, 34);
});

/* ---------------- pictures ---------------- */
test("disguise: a token texture unlike the prototype's shows only the token texture (no art, no actor.img)", () => {
  const r = rec({ art: "art/real-face.webp", tokenSrc: "tokens/disguise.webp", protoSrc: "tokens/real.webp", actorImg: "actors/real.webp" });
  assert.equal(C.disguised(r), true);
  assert.equal(C.pictureOf(r), "tokens/disguise.webp");
  assert.equal(C.pictureOf({ ...r, tokenSrc: "tokens/disguise.webm" }), "", "a disguise that is a video: silhouette, still not the art");
  const wild = rec({ art: "art/thug.webp", tokenSrc: "tokens/thug-3.webp", protoSrc: "tokens/thug-*.webp" });
  assert.equal(C.disguised(wild), false, "a texture matching the prototype wildcard is no disguise");
  assert.equal(C.pictureOf(wild), "art/thug.webp");
});

test("picture order art -> token -> actor.img -> silhouette; wildcards and videos skipped", () => {
  assert.equal(C.pictureOf(rec({ art: "art/a.webp" })), "art/a.webp");
  const r = rec({ art: "", tokenSrc: "t/x-*.webp", protoSrc: "t/x-*.webp", actorImg: "a/b.webp" });
  assert.equal(C.pictureOf(r), "a/b.webp");
  assert.equal(C.pictureOf(rec({ art: "art/v.mp4", tokenSrc: "t/v.webm", protoSrc: "t/v.webm", actorImg: "" })), "");
});

/* ---------------- names ---------------- */
test("name: displayName -> combatant name -> token name; never the actor's name or civilianName", () => {
  assert.equal(C.nameOf(rec({ displayName: "Omni-Man" })), "Omni-Man");
  assert.equal(C.nameOf(rec({ displayName: "", combatantName: "Stranger" })), "Stranger");
  assert.equal(C.nameOf(rec({ displayName: "", combatantName: "", tokenName: "Masked" })), "Masked");
  assert.equal(C.nameOf(rec({ displayName: "", combatantName: "", tokenName: "" })), "?");
  const json = JSON.stringify(C.vsPayload([rec({ displayName: "", combatantName: "", tokenName: "" })]));
  assert.ok(!json.includes("SECRET ACTOR") && !json.includes("Mark Grayson"));
});

/* ---------------- grouping, order, tiers ---------------- */
test("minion group = one card xN from its head count; an empty group leaves; unknown count = 1", () => {
  const cast = C.buildCast([rec({ type: "minions", members: 6, combatantName: "Thugs" }), rec({ type: "minions", members: 0, combatantName: "Gone" }), rec({ type: "minions", members: undefined, combatantName: "Unknown" })]);
  assert.deepEqual(cast.foes.map((c) => [c.name, c.count, c.tier]), [["Thugs", 6, "group"], ["Unknown", 1, "group"]]);
});

test("several tokens of one actor with the same name and picture = one card xN (group tier); a renamed one stays apart", () => {
  const g = { groupKey: "Aguard", combatantName: "Guard", tokenSrc: "t/g.webp", protoSrc: "t/g.webp", art: "" };
  const cast = C.buildCast([rec(g), rec(g), rec(g), rec({ ...g, combatantName: "Guard Captain" })]);
  assert.deepEqual(cast.foes.map((c) => [c.name, c.count, c.tier]), [["Guard Captain", 1, "named"], ["Guard", 3, "group"]]);
});

test("order: PCs, named, groups; initiative high first; name breaks ties and a fight without initiative", () => {
  const cast = C.buildCast([
    rec({ type: "minions", members: 3, combatantName: "Mob", initiative: 99 }),
    rec({ combatantName: "Beta", initiative: 5 }), rec({ combatantName: "Alpha", initiative: 5 }), rec({ combatantName: "Gamma", initiative: 9 }),
    rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Zed", initiative: 1 }), rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Amy", initiative: 1 })]);
  assert.deepEqual(cast.foes.map((c) => c.name), ["Gamma", "Alpha", "Beta", "Mob"]);
  assert.deepEqual(cast.heroes.map((c) => [c.name, c.tier]), [["Amy", "pc"], ["Zed", "pc"]]);
  const none = C.buildCast([rec({ combatantName: "B" }), rec({ combatantName: "A" }), rec({ combatantName: "C" })]);
  assert.deepEqual(none.foes.map((c) => c.name), ["A", "B", "C"]);
});

test("the same input gives the same plan (pure; any record order)", () => {
  const list = [rec({ combatantName: "X", initiative: 3 }), rec({ owned: true, disposition: 1, combatantName: "H" }), rec({ type: "minions", members: 4, combatantName: "M" }), rec({ combatantName: "Y", initiative: 3 })];
  const a = JSON.stringify(C.vsPayload(list)), b = JSON.stringify(C.vsPayload([...list].reverse())), c = JSON.stringify(C.vsPayload(list));
  assert.equal(a, b); assert.equal(a, c);
});

test("intro colour of a star rides on its card; a bad colour is dropped", () => {
  const cast = C.buildCast([rec({ color: "#FF8800" }), rec({ color: "orange" })]);
  assert.deepEqual(cast.foes.map((c) => c.color).sort(), ["", "#ff8800"]);
});

/* ---------------- show reducer ---------------- */
const req = (o = {}) => ({ kind: "vs", combatId: "cmb1", sceneId: "scn1", payload: { sides: { heroes: [{ name: "H" }], foes: [{ name: "F" }] } }, tableMs: 4000, ...o });
let ids = 0;
const ctx = (now, lead = 1200) => ({ now, lead, newId: () => `id${++ids}` });

test("start: at = now + lead, until = at + length, payload cleaned, rev grows", () => {
  const { show } = S.startShow(null, req(), ctx(10000));
  assert.equal(show.at, 11200); assert.equal(show.until, 15200); assert.equal(show.rev, 1); assert.equal(show.kind, "vs");
  assert.deepEqual(show.payload.sides.heroes[0], { name: "H", img: "", count: 1, color: "", tier: "named" });
  assert.equal(S.normalizeShow(show).until, 15200);
});

test("queue: a new show starts at max(now + lead, previous.until); a stopped or ended one does not hold it", () => {
  const a = S.startShow(null, req(), ctx(10000)).show;                     // 11200..15200
  const b = S.startShow(a, req({ kind: "intro", payload: { name: "I" } }), ctx(11000)).show;
  assert.equal(b.at, 15200, "waits for the previous end");
  const c = S.startShow(a, req(), ctx(20000)).show;
  assert.equal(c.at, 21200, "previous already over");
  const stopped = S.stopShow(a, 12000);
  assert.equal(stopped.stop, true); assert.equal(stopped.until, 12000);
  assert.equal(S.startShow(stopped, req(), ctx(12100)).show.at, 13300);
  assert.equal(S.stopShow(c, 99999), null, "nothing live: nothing to stop");
});

test("late joiner window: joins mid-show with an offset, not in the last frames, not after a stop or a skip", () => {
  const { show } = S.startShow(null, req(), ctx(0)); // 1200..5200
  assert.deepEqual(S.joinPlan(show, 0), { offset: -1200, remaining: 5200 });
  assert.deepEqual(S.joinPlan(show, 3000), { offset: 1800, remaining: 2200 });
  assert.equal(S.joinPlan(show, 5200 - S.LATE_TAIL + 1), null);
  assert.equal(S.joinPlan(show, 6000), null);
  assert.equal(S.joinPlan(S.stopShow(show, 2000), 2100), null);
  const sk = S.startShow(null, req({ skip: true }), ctx(500)).show;
  assert.equal(sk.skip, true); assert.equal(sk.until, 500); assert.equal(S.joinPlan(sk, 500), null); assert.equal(S.phaseOf(sk, 500), "skipped");
});

test("clock backwards / clock nonsense: a seat behind waits; a start more than a minute ahead is refused", () => {
  const { show } = S.startShow(null, req(), ctx(100000)); // 101200..105200
  assert.equal(S.phaseOf(show, 90000), "pending");
  assert.equal(S.joinPlan(show, 90000).offset, -11200);
  assert.equal(S.joinPlan(show, 100000 - S.FUTURE_MAX - 5000), null);
  const next = S.startShow(show, req(), ctx(95000)).show;   // the writer's clock jumped back: still after the previous end
  assert.ok(next.at >= show.until);
});

test("normalize: garbage, unknown kind, bad ids -> no show; phases", () => {
  for (const raw of [null, 4, "x", [], { kind: "boss", id: "a" }, { kind: "vs", id: "bad id!", payload: {} }]) assert.equal(S.normalizeShow(raw).kind, null);
  const { show } = S.startShow(null, req(), ctx(0));
  assert.equal(S.phaseOf(show, 1199), "pending"); assert.equal(S.phaseOf(show, 1200), "playing"); assert.equal(S.phaseOf(show, 5200), "over");
  assert.equal(S.busyMs(show, 2000), 3200); assert.equal(S.busyMs(show, 2000, false), 0); assert.equal(S.busyMs(show, 6000), 0);
  assert.equal(S.normalizeShow({ ...show, tableMs: 99999 }).tableMs, S.LENGTH.vs.max);
});

test("scene filter: scene shows play on that scene; scene-less on the same combat; neither = everyone", () => {
  const { show } = S.startShow(null, req(), ctx(0));
  assert.equal(S.showIsMine(show, { sceneId: "scn1" }), true);
  assert.equal(S.showIsMine(show, { sceneId: "other", combatId: "cmb1" }), false);
  const noScene = { ...show, sceneId: null };
  assert.equal(S.showIsMine(noScene, { combatId: "cmb1" }), true); assert.equal(S.showIsMine(noScene, { combatId: "x" }), false);
  assert.equal(S.showIsMine({ ...show, sceneId: null, combatId: null }, {}), true);
});

/* ---------------- expect() ---------------- */
test("expect(): every condition alone turns it off", () => {
  const ok = { enabled: true, off: false, playedAt: 0, writer: true, relevant: true, breakActive: false, mode: "full", lead: 1200 };
  assert.deepEqual(S.expectVs(ok), { deadlineMs: 3200 });
  assert.deepEqual(S.expectVs({ ...ok, mode: "static" }), { deadlineMs: 3200 });
  for (const [k, v, why] of [["enabled", false, "disabled"], ["off", true, "off"], ["playedAt", 123, "played"], ["writer", false, "noWriter"], ["relevant", false, "notMine"], ["breakActive", true, "break"], ["mode", "off", "mode"]]) {
    assert.equal(S.expectVs({ ...ok, [k]: v }), null, k);
    assert.equal(S.expectWhy({ ...ok, [k]: v }), why);
  }
  assert.equal(S.expectVs(null), null);
});

/* ---------------- timeline ---------------- */
test("timeline: ordered beats ending at the length; static = same clash and end, cut in and out", () => {
  const full = T.defaultTimeline("vs", 4000), st = T.defaultTimeline("vs", 4000, { reduced: true });
  assert.ok(full.enterMs <= full.clashMs && full.clashMs <= full.exitMs && full.exitMs <= full.endMs);
  assert.equal(full.endMs, 4000); assert.equal(st.endMs, 4000); assert.equal(st.clashMs, full.clashMs);
  assert.equal(st.enterMs, 0); assert.equal(st.exitMs, 4000);
  const bad = T.normalizeTimeline({ enterMs: 3000, clashMs: 100, exitMs: -5 }, 2000);
  assert.ok(bad.enterMs <= bad.clashMs && bad.clashMs <= bad.exitMs && bad.exitMs <= bad.endMs && bad.endMs === 2000);
  assert.equal(T.phaseAt(full, -1), "before"); assert.equal(T.phaseAt(full, 4000), "after"); assert.equal(T.phaseAt(full, 3900), "exit");
  assert.deepEqual(T.beatsAhead(full, 2000).map((b) => b.name), ["end"], "a late joiner past the clash: no clash beat");
  assert.deepEqual(T.beatsAhead(full, -500).map((b) => [b.name, b.inMs]), [["clash", full.clashMs + 500], ["end", 4500]]);
});

/* ---------------- intro data ---------------- */
test("intro: markup stays text, javascript: is only text, long fields cut, bad colours dropped", () => {
  const i = I.cleanIntro({ title: "<b>Omni</b>\nMan", quote: `javascript:alert(1) ${"x".repeat(300)}`, color: "#ABCDEF", extra: "x" });
  assert.equal(i.title, "<b>Omni</b> Man"); assert.ok(i.quote.startsWith("javascript:alert(1)")); assert.equal(i.quote.length, 160);
  assert.equal(i.color, "#abcdef"); assert.deepEqual(Object.keys(i), ["title", "quote", "color"]);
  for (const c of ["red", "#abc", "#abcdefg", "url(x)", 7, null]) assert.equal(I.cleanIntro({ color: c }).color, "");
  assert.equal(I.cleanIntro({ title: "t".repeat(100) }).title.length, 60);
  assert.equal(I.isEmptyIntro(I.cleanIntro({})), true);
});

test("intro: token fields win over the actor's; payload uses the VS name and disguise rules", () => {
  assert.deepEqual(I.mergeIntro({ title: "A", quote: "Qa", color: "#111111" }, { quote: "Qt" }), { title: "A", quote: "Qt", color: "#111111" });
  const r = rec({ displayName: "", combatantName: "", tokenName: "Masked", art: "art/real.webp", tokenSrc: "t/mask.webp", protoSrc: "t/real.webp" });
  const p = I.introPayload(r, { quote: "<i>hi</i>" });
  assert.deepEqual(p, { name: "Masked", img: "t/mask.webp", title: "Masked", quote: "<i>hi</i>", color: "" });
  assert.ok(!JSON.stringify(p).includes("SECRET ACTOR") && !JSON.stringify(p).includes("real"));
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
