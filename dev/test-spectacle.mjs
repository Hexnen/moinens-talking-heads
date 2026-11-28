// Spectacle phase 0 (plan dev/vs-screen-plan.md §7): sides, visibility, pictures, names, grouping, tiers, payload,
// show reducer, expect(), timeline, intro data. Run from the module folder: node dev/test-spectacle.mjs
import assert from "node:assert/strict";
import * as C from "../scripts/spectacle/cast-pure.mjs";
import * as S from "../scripts/spectacle/show-state.mjs";
import * as T from "../scripts/spectacle/timeline.mjs";
import * as I from "../scripts/spectacle/intro-data.mjs";
import * as V from "../scripts/spectacle/vs-layout.mjs";
import * as L from "../scripts/spectacle/intro-layout.mjs";
import { bakeBudget } from "../scripts/spectacle/bake-budget.mjs";
import { readFileSync } from "node:fs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const D = C.DISP;
let seq = 0;
// combatantName = tokenName unless a test says otherwise: core's Combatant#name falls back to the token's name, so a
// difference means the GM renamed the combatant (cast-pure renamed / masked).
const rec = (o = {}) => ({ id: `c${++seq}`, type: "npc", owned: false, disposition: D.HOSTILE, hidden: false, tokenHidden: false, vsOut: false,
  combatantName: `Npc ${seq}`, tokenName: o.combatantName ?? `Npc ${seq}`, actorName: "SECRET ACTOR", civilianName: "Mark Grayson", initiative: null,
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
  const raw = { layout: "auto", uuid: "Actor.abc", combatantId: "x", sides: { heroes: [{ name: "A", img: "a.webp", strip: "s/a.webp", count: 2, color: "#AABBCC", tier: "pc", uuid: "Actor.x", actorId: "y", tokenUuid: "Scene.s.Token.t" }], foes: [], extra: [{ name: "Z" }] },
    more: { heroes: 1, foes: 0, ids: ["x"] }, secret: "yes" };
  const p = C.sanitizePayload("vs", raw);
  assert.deepEqual(p, { layout: "auto", names: true, sides: { heroes: [{ name: "A", img: "a.webp", strip: "s/a.webp", count: 2, color: "#aabbcc", tier: "pc" }], foes: [] }, more: { heroes: 1, foes: 0 } });
  const i = C.sanitizePayload("intro", { name: "N", img: "x.webp", title: "T", quote: "Q", color: "red", actorUuid: "Actor.a", sound: "s.ogg" });
  assert.deepEqual(i, { name: "N", img: "x.webp", pose: "", title: "T", quote: "Q", color: "", color2: "", variant: "" });
  assert.equal(C.sanitizePayload("boss", {}), null);
  assert.equal(C.sanitizePayload("vs", { sides: { heroes: [{ name: "A", img: "javascript:alert(1)" }, { name: "B", img: "data:image/png;base64,xx" }, { name: "C", img: "x.webm" }, { name: "D", img: "t/*.webp" }] } }).sides.heroes.map((c) => c.img).join(""), "");
  assert.equal(C.sanitizePayload("vs", { sides: { heroes: [{ name: "A", strip: "javascript:alert(1)" }, { name: "B", strip: "x.webm" }, { name: "C", strip: "t/*.webp" }] } }).sides.heroes.map((c) => c.strip).join(""), "");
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
  assert.deepEqual(show.payload.sides.heroes[0], { name: "H", img: "", strip: "", count: 1, color: "", tier: "named" });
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
  assert.equal(i.color, "#abcdef"); assert.deepEqual(Object.keys(i), ["title", "quote", "color", "color2", "variant"]);
  for (const c of ["red", "#abc", "#abcdefg", "url(x)", 7, null]) assert.equal(I.cleanIntro({ color: c }).color, "");
  assert.equal(I.cleanIntro({ title: "t".repeat(100) }).title.length, 60);
  assert.equal(I.isEmptyIntro(I.cleanIntro({})), true);
});

test("intro: token fields win over the actor's; payload uses the VS name and disguise rules", () => {
  assert.deepEqual(I.mergeIntro({ title: "A", quote: "Qa", color: "#111111" }, { quote: "Qt" }), { title: "A", quote: "Qt", color: "#111111", color2: "", variant: "" });
  const r = rec({ displayName: "", combatantName: "", tokenName: "Masked", art: "art/real.webp", tokenSrc: "t/mask.webp", protoSrc: "t/real.webp" });
  const p = I.introPayload(r, { title: "Real Title", quote: "real quote", color: "#123456" }, { quote: "<i>hi</i>" });
  assert.deepEqual(p, { name: "Masked", img: "t/mask.webp", pose: "", title: "Masked", quote: "<i>hi</i>", color: "", color2: "", variant: "" }, "masked: only the token's own intro");
  assert.ok(!JSON.stringify(p).includes("SECRET ACTOR") && !JSON.stringify(p).includes("real"));
});

test("intro pose: art.introPose rides on the payload, never for a disguised token, loaded first; bad paths dropped", () => {
  const r = rec({ displayName: "Eve", art: "art/eve.webp", pose: "poses/eve.png" });
  const p = I.introPayload(r, { title: "Atom Eve" });
  assert.equal(p.pose, "poses/eve.png"); assert.equal(p.img, "art/eve.webp");
  assert.deepEqual(C.payloadImages("intro", p), ["poses/eve.png", "art/eve.webp"]);
  const masked = rec({ displayName: "", tokenName: "Masked", art: "art/real.webp", pose: "poses/real.png", tokenSrc: "t/mask.webp", protoSrc: "t/real.webp" });
  const m = I.introPayload(masked, {});
  assert.equal(m.pose, ""); assert.ok(!JSON.stringify(m).includes("real"));
  assert.deepEqual(C.payloadImages("intro", m), ["t/mask.webp"]);
  for (const bad of ["javascript:alert(1)", "x.webm", "t/*.png", "data:image/png;base64,xx"]) assert.equal(C.sanitizePayload("intro", { name: "N", pose: bad }).pose, "", bad);
  assert.deepEqual(C.payloadImages("intro", C.sanitizePayload("intro", { name: "N", img: "a.png", pose: "a.png" })), ["a.png"]);
});

test("intro look: beats in order, reduced keeps the clash and the end, palette never a saturated red field", () => {
  for (const T of [2500, 3000, 3500]) for (const red of [false, true]) {
    const b = L.introBeats(T, red);
    assert.ok(b.enterMs <= b.clashMs && b.clashMs <= b.exitMs && b.exitMs <= b.endMs && b.endMs === T, JSON.stringify(b));
    if (red) assert.equal(b.exitMs, T);
  }
  assert.equal(L.introBeats(3000, true).clashMs, L.introBeats(3000, false).clashMs);
  for (const c of ["", "#ff0000", "#e0457b", "#ffe72a", "#3465a3", "#00ff00", "#808080", "#ff7a2e", "#b00020", "bad"]) {
    const pal = L.introPalette(c);
    for (const k of ["base", "ray", "dot", "dark", "accent"]) assert.match(pal[k], /^#[0-9a-f]{6}$/, `${c} ${k}`);
    for (const k of ["base", "ray", "dot"]) assert.ok(L.redShare(pal[k]) < 0.66, `${c} ${k} ${pal[k]}`);
  }
  assert.equal(L.introPalette("#ffe72a").base, L.HERO_PANEL.base, "a yellow character gets the hero blue panel");
});

test("intro look: geometry inside the window from 1366 x 768 to 4K and ultrawide; fitting and the balloon", () => {
  for (const [W, H] of [[1366, 768], [1920, 1080], [3840, 2160], [2560, 1080], [1280, 1024]]) {
    const b = L.bandGeom(W, H), r = L.ribbonGeom(W, H);
    assert.ok(b.top(0) > 0 && b.top(W) > 0 && b.bottom(0) < H && b.bottom(W) < H, `band ${W}x${H}`);
    assert.ok(b.top(0) > b.top(W) && r.y(0) > r.y(W), "both rise to the right");
    assert.ok(r.y(W) - r.y(0) >= -0.28 * H && r.y(0) < H, `ribbon ${W}x${H}`);
  }
  assert.deepEqual(L.fitTitle(400, 800, 100, 40), { size: 100, wrap: false });
  const f = L.fitTitle(1600, 800, 100, 40); assert.equal(f.size, 50); assert.equal(f.wrap, false);
  assert.equal(L.fitTitle(4000, 800, 100, 40).wrap, true);
  const q = L.fitQuote((s) => ({ w: 300, h: s * 6 }), { w: 400, h: 200 }, 40, 20);
  assert.ok(q.fits && q.size <= 33.4, JSON.stringify(q));
  assert.equal(L.fitQuote((s) => ({ w: 900, h: s }), { w: 400, h: 200 }, 40, 20).fits, false);
  const room = { left: 600, right: 1800, top: 50, bottom: () => 600 };
  const bl = L.placeBalloon(500, 200, { x: 500, y: 150 }, room);
  assert.ok(bl.x >= room.left && bl.x + bl.w <= room.right && bl.y >= room.top && bl.y + bl.h <= 600, JSON.stringify(bl));
  assert.match(L.balloonBody(300, 80), /^M /); assert.match(L.balloonTail(300, 80, -100, 40), /^M .* Z$/);
  assert.equal(L.nameDiffers("Mark Grayson", "Invincible"), true); assert.equal(L.nameDiffers("Conquest", "CONQUEST"), false);
  // the ribbon's text (the user 2026-11-25, "viltrumite omni man"): the name big, the title on the small plate before it
  assert.deepEqual(L.introText({ name: "Omni-Man", title: "Viltrumite" }), { main: "Omni-Man", kicker: "Viltrumite" });
  assert.deepEqual(L.introText({ name: "Omni-Man", title: "omni-man " }), { main: "Omni-Man", kicker: "" });
  assert.deepEqual(L.introText({ name: "Omni-Man", title: "" }), { main: "Omni-Man", kicker: "" });
  assert.deepEqual(L.introText({ name: "", title: "Viltrumite" }), { main: "Viltrumite", kicker: "" });
  assert.deepEqual(L.introText({}), { main: "?", kicker: "" });
  assert.deepEqual(L.fitKicker(200, 800, 30), { size: 30, wrap: false });
  assert.deepEqual(L.fitKicker(1600, 800, 30), { size: 15, wrap: false });
  assert.deepEqual(L.fitKicker(4000, 800, 30), { size: 12, wrap: true });
});

/* ---------------- VS eye strips (the no-names VS) ---------------- */
test("eye strip: art.vsStrip rides on the card, never for a disguised token, counted in the pictures to load", () => {
  const r = rec({ side: "heroes", combatantName: "Eve", art: "art/eve.webp", strip: "strips/eve.webp" });
  const p = C.vsPayload([r, rec({ combatantName: "Foe" })]);
  assert.equal(p.sides.heroes[0].strip, "strips/eve.webp");
  const imgs = C.payloadImages("vs", p);
  assert.ok(imgs.includes("art/eve.webp") && imgs.includes("strips/eve.webp"), imgs.join());
  const masked = rec({ side: "heroes", combatantName: "Masked", art: "art/real.webp", strip: "strips/real.webp", tokenSrc: "t/mask.webp", protoSrc: "t/real.webp" });
  const q = C.vsPayload([masked, rec({ combatantName: "Foe" })]);
  assert.equal(q.sides.heroes[0].strip, ""); assert.ok(!JSON.stringify(q).includes("real"));
  assert.equal(C.stripOf(rec({ strip: "a/*.webp" })), ""); assert.equal(C.stripOf(rec({})), "");
});

/* ---------------- VS look layout (phase 2) ---------------- */
test("VS layout: shown + \"+N\" = the side's whole headcount for 1, 2, 3, 5, 8, 14, 30 participants (figures and strips)", () => {
  for (const n of [1, 2, 3, 5, 8, 14, 30]) {
    const cards = Array.from({ length: n }, (_, k) => ({ name: `C${k}`, count: k % 4 === 3 ? 6 : 1 }));
    const total = C.headcount(cards);
    for (const pay of [C.vsPayload(cards.map((c, k) => rec({ combatantName: c.name, type: c.count > 1 ? "minions" : "npc", members: c.count })))]) {
      const side = pay.sides.foes, more = pay.more.foes;
      const s = V.sideCast(side, more);
      assert.equal(C.headcount([...s.front, ...s.back]) + s.more, total, `figures n=${n}`);
      const t = V.stripCast(side, more, V.stripMode(n, n));
      assert.equal(C.headcount(t.shown) + t.more, total, `strips n=${n}`);
      assert.ok(s.front.length <= V.VS_ROWS.front && s.back.length <= V.VS_ROWS.back);
    }
  }
});

test("VS layout: slots inside the side, names big enough at 1366x768, beats ordered, accent never saturated red", () => {
  const W = 1366, H = 768;
  for (const [f, b] of [[1, 0], [2, 0], [3, 0], [3, 2], [3, 5]]) for (const side of ["heroes", "foes"]) {
    const sl = V.sideSlots(f, b, side, W, H);
    assert.equal(sl.length, f + b);
    // cropped by the bottom edge, never pushed off the top half (a crowd's front row stands lower, under its roster: CROWD tests)
    for (const q of sl) assert.ok(q.cx > 0 && q.cx < W && q.h > 0 && q.bottom <= H * 1.15 && q.bottom - q.h < H * (b > 0 && q.row === "front" ? 0.62 : 0.5), JSON.stringify(q));
    const lead = sl.find((q) => q.row === "front" && q.i === 0);
    assert.ok(sl.every((q) => q.h <= lead.h), "the lead is the biggest");
  }
  const z = V.nameSizes(768); assert.ok(z.lead >= 26 && z.front >= 26 && z.more >= 20 && z.back >= 20);
  for (const ms of [3500, 4000, 4500]) for (const red of [false, true]) {
    const tl = T.normalizeTimeline(V.vsBeats(ms, red), ms, red);
    assert.ok(tl.enterMs <= tl.clashMs && tl.clashMs <= tl.exitMs && tl.exitMs <= tl.endMs && tl.endMs === ms);
    assert.equal(tl.clashMs, V.vsBeats(ms, !red).clashMs, "static clashes with full");
  }
  for (const c of ["#ff0000", "#e01010", "#c4182f"]) { const a = V.safeAccent(c); const [r, g, b] = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16)); assert.ok(r / (r + g + b) < 0.7, a); }
  assert.equal(V.safeAccent("#3465a3"), "#3465a3"); assert.equal(V.safeAccent("red"), "");
  const boxes = V.settleBoxes([{ x: 10, y: 700, w: 300, h: 40 }, { x: 100, y: 700, w: 300, h: 40 }, { x: 1300, y: 760, w: 200, h: 40 }], W, H);
  for (let i = 0; i < boxes.length; i++) { const a = boxes[i]; assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= W && a.y + a.h <= H); for (let j = 0; j < i; j++) { const o = boxes[j]; assert.ok(!(a.x < o.x + o.w && o.x < a.x + a.w && a.y < o.y + o.h && o.y < a.y + a.h), "boxes overlap"); } }
  assert.deepEqual(V.tearPoints(W, H, "abc"), V.tearPoints(W, H, "abc"), "same seed, same gutter");
});

test("VS strips layout: bands inside the window, no overlap, rows for small fights, columns for big ones", () => {
  for (const [W, H] of [[1366, 768], [1920, 1080], [3840, 2160]]) for (const [h, f] of [[1, 1], [2, 2], [2, 3], [1, 8], [5, 5], [8, 8]]) {
    const mode = V.stripMode(h, f);
    assert.equal(mode, h <= 2 && f <= 2 ? "rows" : "cols");
    const L = V.stripBands(Math.min(h, V.STRIP_MAX[mode]), Math.min(f, V.STRIP_MAX[mode]), mode, W, H);
    for (const b of L) assert.ok(b.x >= -1 && b.y >= -1 && b.x + b.w <= W + 1 && b.y + b.h <= H + 1 && b.w / b.h >= V.STRIP_EYES.ratio - 1e-9, JSON.stringify(b));
    for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) { const a = L[i], o = L[j]; assert.ok(!(a.x < o.x + o.w - 1 && o.x < a.x + a.w - 1 && a.y < o.y + o.h - 1 && o.y < a.y + a.h - 1), "bands overlap"); }
  }
});

test("VS strips are eyes only: no band taller than width / 4 at any count or window, a lone band no taller than a full side's", () => {
  assert.equal(V.STRIP_EYES.ratio, 4, "the strip's own 4 : 1 (expr/strip.mjs STRIP_RATIO)");
  const screens = [[1366, 768], [1920, 1080], [2560, 1440], [3840, 2160], [2560, 1080], [1280, 1024], [1024, 768], [900, 1200]];
  for (const [W, H] of screens) for (const [h, f] of [[1, 1], [1, 2], [2, 2], [1, 3], [3, 1], [2, 5], [5, 5], [1, 8], [8, 8]]) {
    const mode = V.stripMode(h, f);
    const L = V.stripBands(Math.min(h, V.STRIP_MAX[mode]), Math.min(f, V.STRIP_MAX[mode]), mode, W, H);
    for (const b of L) assert.ok(b.w / b.h >= V.STRIP_EYES.ratio - 1e-9, `${W}x${H} ${h}v${f} ${mode}: band ${b.w.toFixed(0)}x${b.h.toFixed(0)}`);
    // the 1v1 case of the report: a lone band per side is a strip, not a head (1v3: the lone hero's band = a foe's)
    if (mode === "cols" && h === 1 && f <= 3) { const one = L.find((b) => b.side === "heroes"); assert.ok(one.h <= one.w / V.STRIP_EYES.ratio + 1e-9); }
  }
  const one = V.stripBands(1, 3, "cols", 1920, 1080), hero = one.find((b) => b.side === "heroes"), foe = one.find((b) => b.side === "foes");
  assert.ok(Math.abs(hero.h - foe.h) < 2, "1v3: the lone hero's band is as tall as each foe's, not grown to show a head");
});

test("VS strips: a band cut from a picture spans brows to under the eyes (0.42 head), never forehead to chin, at any ratio", () => {
  const whole = { w: 600, h: 1400, alpha: true, top: 20, bottom: 1380, left: 120, right: 480, footW: 0.12, headX: 330 };
  const bust = { w: 800, h: 900, alpha: true, top: 30, bottom: 900, left: 40, right: 760, footW: 0.9 };
  const frame = { w: 1000, h: 1000, alpha: false, top: 0, bottom: 1000, left: 0, right: 1000, footW: 1 };
  const heads = [[whole, 1360 / 7.5, 20 + (1360 / 7.5) * 0.62], [bust, Math.min(720 * 0.44, 870 * 0.3), 30 + Math.min(870 * 0.15, 720 * 0.27)], [frame, 210 / 0.55, 210]];
  for (const [p, head, eyeY] of heads) for (const ratio of [1.5, 2.3, 4, 4.2, 8.7]) {
    const b = V.faceBand(p, ratio);
    assert.ok(b.sw / b.sh >= V.STRIP_EYES.ratio - 1e-9, `ratio ${ratio}: cut ${b.sw.toFixed(0)}x${b.sh.toFixed(0)}`);
    assert.ok(b.sh <= head * V.STRIP_EYES.band + 1e-6, `ratio ${ratio}: ${b.sh.toFixed(0)} px high, head ${head.toFixed(0)}`);
    assert.ok(b.sy <= eyeY && b.sy + b.sh >= eyeY, "the eye line inside the cut");
    assert.ok(b.sx >= 0 && b.sy >= 0 && b.sx + b.sw <= p.w + 1e-6 && b.sy + b.sh <= p.h + 1e-6, "inside the picture");
  }
});

/* ---------------- VS crowd tier (user feedback 2026-11-25: crowded, use the space higher up) ---------------- */
// look-vs.mjs touches DOM APIs only inside functions: a minimal global DOM lets node import it (as dev/test-spectacle-perf.mjs)
globalThis.document ??= { createElement: () => ({ style: {}, getContext: () => null }) };
globalThis.DOMMatrix ??= class { scale(k) { this.k = k; return this; } };
const VS = await import("../scripts/spectacle/look-vs.mjs");
const SCREENS = [[1366, 768], [1920, 1080], [2560, 1440], [3840, 2160], [2560, 1080], [1280, 1024]];
test("VS crowd: a side of 1-3 cards keeps the approved stage (slots of the lead / pair / trio as before), 4+ use the roster", () => {
  const cards = (n) => Array.from({ length: n }, (_, k) => ({ name: `C${k}`, count: 1 }));
  for (const n of [1, 2, 3]) { const s = V.sideCast(cards(n), 3); assert.equal(s.crowd, false); assert.equal(s.plus, false); assert.equal(s.back.length, 0); assert.equal(s.more, 3); }
  for (const n of [4, 5, 9, 12]) assert.equal(V.sideCast(cards(n)).crowd, true, `n=${n}`);
  // the stage numbers at 1366x768 (pinned from the approved wave 1 layout)
  assert.deepEqual(V.sideSlots(2, 0, "heroes", 1366, 768).map((q) => [Math.round(q.cx), Math.round(q.h)]), [[426, 691], [172, 591]]);
  assert.deepEqual(V.sideSlots(1, 0, "foes", 1366, 768).map((q) => [Math.round(q.cx), Math.round(q.h), q.solo]), [[949, 829, true]]);
  const p = V.sideSlots(3, 0, "foes", 1366, 768, { plus: false });
  assert.equal(p.length, 3); assert.ok(p.every((q) => !q.cell));
});

test("VS crowd: shown + \"+N\" = the headcount for 4..30 cards with and without extra; the \"+N\" is the roster's last panel", () => {
  for (let n = 4; n <= 30; n++) for (const extra of [0, 7]) {
    const cards = Array.from({ length: n }, (_, k) => ({ name: `C${k}`, count: k % 3 === 2 ? 5 : 1 }));
    const s = V.sideCast(cards, extra);
    assert.equal(C.headcount([...s.front, ...s.back]) + s.more, C.headcount(cards) + extra, `n=${n} extra=${extra}`);
    assert.equal(s.front.length, V.CROWD.front);
    assert.equal(s.plus, s.more > 0);
    assert.ok(s.back.length + (s.plus ? 1 : 0) <= V.CROWD.cols * V.CROWD.rows, `n=${n}: the roster holds the cards and the "+N"`);
    assert.ok(s.back.length >= 1);
    if (n <= V.CROWD.front + V.CROWD.cols * V.CROWD.rows && !extra) assert.equal(s.more, 0, "everyone fits: no +N");
  }
});

test("VS crowd: roster panels sit up top, inside the window, apart, clear of the torn gutter; the front row stands under them", () => {
  for (const [W, H] of SCREENS) for (const side of ["heroes", "foes"]) for (let m = 1; m <= V.CROWD.cols * V.CROWD.rows; m++) for (const nF of [1, 2, 3]) {
    const nBack = m - 1, plus = true;
    const sl = nBack > 0 ? V.sideSlots(nF, nBack, side, W, H, { plus }) : V.sideSlots(nF, 0, side, W, H, { plus });
    const cells = sl.filter((q) => q.cell).map((q) => q.cell), front = sl.filter((q) => q.row === "front");
    const tag = `${W}x${H} ${side} m=${m} f=${nF}`;
    assert.equal(cells.length, m, tag); assert.equal(front.length, nF, tag);
    assert.equal(sl.filter((q) => q.row === "more").length, 1, tag);
    const z = V.nameSizes(H);
    for (const c of cells) {
      assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.w <= W && c.y + c.h <= H * 0.45, `${tag} inside, up top ${JSON.stringify(c)}`);
      assert.ok(c.w / c.h >= 0.75 && c.w / c.h <= 2.6, `${tag} panel shape ${c.w / c.h}`);
      const nz = V.cellNameSize(c, H);
      assert.ok(nz >= 20 && nz <= z.back && c.h >= nz * 4 && c.w >= nz * 6.5, `${tag} a name fits on a panel (${Math.round(c.w)}x${Math.round(c.h)}, font ${z.back})`);
      const edge = (y) => V.tearX(W, H, y);
      const reach = V.TEAR.jag * W + 4;
      if (side === "heroes") assert.ok(c.x + c.w < Math.min(edge(c.y), edge(c.y + c.h)) - reach, `${tag} clear of the gutter`);
      else assert.ok(c.x > Math.max(edge(c.y), edge(c.y + c.h)) + reach, `${tag} clear of the gutter`);
    }
    for (let i = 0; i < cells.length; i++) for (let j = 0; j < i; j++) { const a = cells[i], o = cells[j]; assert.ok(!(a.x < o.x + o.w && o.x < a.x + a.w && a.y < o.y + o.h && o.y < a.y + a.h), `${tag} panels overlap`); }
    const lead = front.find((q) => q.i === 0);
    for (const q of front) {
      assert.ok(q.bottom - q.h * 0.93 >= Math.max(...cells.map((c) => c.y + c.h)) - 0.5, `${tag} heads under the roster`);
      assert.ok(q.bottom >= H && q.bottom <= H * 1.15, `${tag} cropped by the bottom edge`);
      assert.ok(q.h <= lead.h);
    }
    assert.ok(lead.h >= H * 0.5, `${tag} the lead still stands tall (${lead.h / H})`);
  }
});

test("VS crowd: \"VS\" sits below the rosters on the gutter; a 1v1 / 2v3 keeps its place", () => {
  const card = (n) => ({ name: `c${n}`, img: "", count: 1 });
  for (const [W, H] of SCREENS) for (const [h, f] of [[4, 4], [6, 8], [1, 9], [9, 2]]) {
    const pay = { sides: { heroes: Array.from({ length: h }, (_, k) => card(k)), foes: Array.from({ length: f }, (_, k) => card(k + 20)) }, more: {} };
    const place = VS.vsPlace(pay, W, H, true);
    const fr = V.rosterFrame(V.CROWD.cols * V.CROWD.rows, H);
    assert.ok(place.midY - place.size * 0.6 > fr.bottom, `${W}x${H} ${h}v${f}: VS clear of the roster`);
    assert.ok(place.midY + place.size * 0.6 < H, "VS inside the window");
    assert.equal(place.midX, V.tearX(W, H, place.midY), "on the gutter");
  }
  for (const [h, f] of [[1, 1], [2, 3], [3, 3]]) {
    const pay = { sides: { heroes: Array.from({ length: h }, (_, k) => card(k)), foes: Array.from({ length: f }, (_, k) => card(k + 20)) }, more: {} };
    assert.equal(VS.vsPlace(pay, 1904, 1065, true).midY, 1065 * 0.5);
  }
});

test("VS eye strips are one set (user 2026-11-25): every band on a screen one height, at every count, window and mode", () => {
  for (const [W, H] of SCREENS) for (let h = 1; h <= 7; h++) for (let f = 1; f <= 7; f++) {
    const mode = V.stripMode(h, f);
    const L = V.stripBands(Math.min(h, V.STRIP_MAX[mode]), Math.min(f, V.STRIP_MAX[mode]), mode, W, H);
    const h0 = L[0].h;
    for (const b of L) assert.ok(Math.abs(b.h - h0) < 1e-9, `${W}x${H} ${h}v${f} ${mode}: ${b.side} ${b.i} ${b.h} vs ${h0}`);
    for (const b of L) assert.ok(b.y >= -0.5 && b.y + b.h <= H + 0.5 && b.w / b.h >= V.STRIP_EYES.ratio - 1e-9, `${W}x${H} ${h}v${f} inside, eyes only`);
    for (const side of ["heroes", "foes"]) {
      const b = L.filter((v) => v.side === side);
      for (let i = 1; i < b.length; i++) assert.ok(b[i].y >= b[i - 1].y + b[i - 1].h + 6, "bands apart");
      // one width per side too: the eyes (drawn at the band's width) are one scale on a side
      assert.ok(b.every((v) => Math.abs(v.w - b[0].w) < 1e-9), `${W}x${H} ${h}v${f} ${side}: one width`);
    }
  }
  // the 5v5 of the report: no taller lead band any more
  const L5 = V.stripBands(5, 5, "cols", 1600, 900);
  assert.ok(Math.max(...L5.map((b) => b.h)) - Math.min(...L5.map((b) => b.h)) < 1e-9, "5v5 one height");
  assert.equal(V.STRIP_CROWD.lead, undefined, "no lead weight");
});

test("VS eye strips: what fills a band = generated strip > manual eye frame > the default (never a guess from the outline)", () => {
  const strip = { w: 1536, h: 384 }, pic = { w: 941, h: 1672 }, eyes = [0.2, 0.15, 0.6, 0.0844];
  assert.equal(V.bandSource({ strip, pic, eyes }).from, "strip", "a strip beats a frame");
  assert.equal(V.bandSource({ strip: null, pic, eyes }).from, "frame", "no strip: the frame");
  assert.equal(V.bandSource({ strip: { w: 900, h: 1500 }, pic, eyes }).from, "frame", "a portrait set as the strip is not a band");
  assert.equal(V.bandSource({ strip: null, pic, eyes: null }).from, "default", "a picture alone: the default, not a face guess");
  assert.equal(V.bandSource({ strip: null, pic: null, eyes }).from, "default", "a frame without its picture (failed load)");
  assert.equal(V.bandSource({ strip: null, pic, eyes: [0, 0, "x", 1] }).from, "default", "a broken frame");
  assert.equal(V.bandSource({}).from, "default");
});

test("VS eye strips: the eye line is the middle of every band and the eyes keep one scale (strip, frame and default alike)", () => {
  // a band of any ratio >= 4 cuts its source round the source's middle, at the source's full width (eyes = a share of
  // the band's width, whatever the band's height): a strip, a 4 : 1 frame on a portrait
  for (const ratio of [4, 4.6, 6, 8.7]) {
    const s = V.bandCut({ x: 0, y: 0, w: 1536, h: 384 }, ratio, 1536, 384);
    assert.ok(Math.abs(s.sy + s.sh / 2 - 192) < 1e-9 && s.sw === 1536 && Math.abs(s.sw / s.sh - ratio) < 1e-9, `strip ${ratio}`);
    const box = { x: 200, y: 300, w: 480, h: 120 };
    const f = V.bandCut(box, ratio, 941, 1672);
    assert.ok(Math.abs(f.sy + f.sh / 2 - 360) < 1e-9 && f.sw === 480 && f.sh <= box.h + 1e-9, `frame ${ratio}`);
  }
  // never taller than the box (eyes only) and never under 4 : 1
  const tall = V.bandCut({ x: 0, y: 0, w: 400, h: 50 }, 4, 1000, 1000);
  assert.ok(tall.sh <= 50 + 1e-9 && tall.sw / tall.sh >= 4 - 1e-9);
  assert.ok(V.bandCut({ x: 0, y: 0, w: 400, h: 400 }, 2).sw / V.bandCut({ x: 0, y: 0, w: 400, h: 400 }, 2).sh >= 4 - 1e-9);
  // the default's eyes sit where the strips have theirs: on the eye line, about 0.35 / 0.65 across, about a sixth wide
  const G = V.EYE_GUIDE;
  assert.equal(G.y, 0.5);
  for (let i = 0; i < 200; i++) {
    const m = V.mysteryEyes(`heroes:${i}`);
    assert.ok(V.MYSTERY_SHAPES.includes(m.shape));
    assert.ok(Math.abs(m.dy) <= 0.0151, "eye line within 1.5 % of the strip's height");
    assert.ok(m.w >= G.w * 0.9 - 1e-9 && m.w <= G.w * 1.1 + 1e-9, "eye width");
    assert.ok(Math.abs(m.sep - (G.right - G.left)) <= (G.right - G.left) * 0.06 + 1e-9, "eye spacing");
    assert.ok(m.h > 0 && m.h < 0.5 && m.tilt > 0 && m.tilt < 0.35);
  }
});

test("VS default mystery eyes: deterministic from the band's place (every seat, a late joiner), varied, nothing of the character", () => {
  assert.deepEqual(V.mysteryEyes("foes:2"), V.mysteryEyes("foes:2"));
  const all = Array.from({ length: 5 }, (_, i) => JSON.stringify(V.mysteryEyes(`foes:${i}`)));
  assert.equal(new Set(all).size, 5, "a crowd is not clones");
  const shapes = new Set(Array.from({ length: 40 }, (_, i) => V.mysteryEyes(`heroes:${i}`).shape));
  assert.ok(shapes.size >= 3, [...shapes].join());
  // the look seeds it with side:index only (look-vs mountStrips), never the card's name, picture or colour
  const src = readFileSync(new URL("../scripts/spectacle/look-vs.mjs", import.meta.url), "utf8");
  assert.match(src, /bandCanvas\([^\n]*`\$\{b\.side\}:\$\{b\.i\}`/);
});

test("VS manual eye frame on the payload: only on the very picture the card shows, never for a disguise, clean shares", () => {
  const eyes = { src: "art/eve.webp", x: 0.2, y: 0.12, w: 0.6, h: 0.0844 };
  const r = rec({ side: "heroes", combatantName: "Eve", art: "art/eve.webp", eyes });
  const p = C.vsPayload([r, rec({ combatantName: "Foe" })], { names: false });
  assert.deepEqual(p.sides.heroes[0].eyes, [0.2, 0.12, 0.6, 0.0844]);
  assert.equal(p.sides.foes[0].eyes, undefined, "no frame, no field");
  assert.deepEqual(C.payloadImages("vs", p), ["art/eve.webp"], "names off: only the framed picture (no strips here, no outline guesses)");
  // a frame of another picture (the art changed since): not used
  assert.equal(C.eyesOf(rec({ art: "art/eve2.webp", eyes })), null);
  // a disguise: the card shows the token's texture; the frame (of the real face) never rides along
  const dis = rec({ side: "heroes", combatantName: "Eve", art: "art/eve.webp", eyes, tokenSrc: "t/mask.webp", protoSrc: "t/eve.webp" });
  assert.equal(C.eyesOf(dis), null);
  const q = C.vsPayload([dis, rec({ combatantName: "Foe" })], { names: false });
  assert.equal(q.sides.heroes[0].eyes, undefined); assert.ok(!JSON.stringify(q).includes("eve.webp"));
  // a disguise whose texture happens to be the framed picture's path still gets no frame
  assert.equal(C.eyesOf(rec({ art: "art/eve.webp", eyes: { ...eyes, src: "t/mask.webp" }, tokenSrc: "t/mask.webp", protoSrc: "t/eve.webp" })), null);
  // sanitize: four finite shares inside the picture, else dropped; no frame without a picture
  const clean = (e, img = "a.webp") => C.sanitizePayload("vs", { sides: { heroes: [{ name: "A", img, eyes: e }] } }).sides.heroes[0].eyes;
  assert.deepEqual(clean([0.9, 0.95, 0.5, 0.1]), [0.5, 0.9, 0.5, 0.1], "moved inside");
  for (const bad of [null, "x", [1, 2, 3], [0, 0, NaN, 0.1], [0, 0, 0.001, 0.1], [0, 0, 2, 0.5], { x: 0 }]) assert.equal(clean(bad), undefined, JSON.stringify(bad));
  assert.equal(clean([0.2, 0.1, 0.5, 0.1], ""), undefined, "no picture");
});

test("VS crowd: a roster panel zooms a whole standing figure to head and chest, a bust less, a full frame to cover", () => {
  const whole = { w: 600, h: 1400, alpha: true, top: 20, bottom: 1380, left: 120, right: 480, footW: 0.12, headX: 330 };
  const bust = { w: 800, h: 900, alpha: true, top: 30, bottom: 900, left: 40, right: 760, footW: 0.9 };
  const a = V.cellFit("cut", whole, 200, 140), b = V.cellFit("cut", bust, 200, 140), f = V.cellFit("frame", null, 200, 140);
  assert.ok(a.h > b.h * 1.6, "whole figures zoom in"); assert.equal(a.headU, 330 / 600); assert.equal(b.headU, null);
  assert.ok(f.h * 140 * 0.78 >= 200, "a full frame covers the panel's width");
  assert.ok(V.cellFit("sil").h > 1);
});

/* ---------------- wave 1 review fixes (dev/reviews/wave1-spectacle.md) ---------------- */
test("S1: a disguised token shows only the token-side name, no art displayName, no base-actor intro or colour", () => {
  const r = rec({ displayName: "Omni-Man", combatantName: "Mysterious Stranger", tokenName: "Mysterious Stranger", art: "art/omni.webp",
    tokenSrc: "tokens/stranger.webp", protoSrc: "tokens/omni.webp", color: "#aa0000", ownColor: "" });
  assert.equal(C.masked(r), true);
  assert.equal(C.nameOf(r), "Mysterious Stranger");
  const p = C.vsPayload([r, rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Mark" })]);
  const json = JSON.stringify(p);
  for (const bad of ["Omni", "omni", "#aa0000"]) assert.ok(!json.includes(bad), `VS leaked ${bad}: ${json}`);
  const i = I.introPayload(r, { title: "Viltrumite Envoy", quote: "Think, Mark!", color: "#aa0000" });
  assert.deepEqual(i, { name: "Mysterious Stranger", img: "tokens/stranger.webp", pose: "", title: "Mysterious Stranger", quote: "", color: "", color2: "", variant: "" });
  const own = I.introPayload({ ...r, ownColor: "#00ff00" }, { title: "Viltrumite Envoy" }, { title: "The Stranger", color: "#00ff00" });
  assert.equal(own.title, "The Stranger", "the unlinked token's own intro still counts"); assert.equal(own.color, "#00ff00");
  assert.equal(C.buildCast([{ ...r, ownColor: "#00ff00" }]).foes[0].color, "#00ff00");
});

test("S1: a combatant renamed in the tracker (same texture) wins over the art displayName; not renamed = displayName", () => {
  const r = rec({ displayName: "Omni-Man", combatantName: "Mysterious Stranger", tokenName: "Omni-Man", art: "art/omni.webp", color: "#aa0000" });
  assert.equal(C.renamed(r), true); assert.equal(C.nameOf(r), "Mysterious Stranger");
  assert.ok(!JSON.stringify(I.introPayload(r, { title: "Viltrumite Envoy", quote: "Think, Mark!" })).match(/Viltrum|Think|Omni-Man|aa0000/));
  assert.equal(C.nameOf(rec({ displayName: "Omni-Man", combatantName: "Nolan", tokenName: "Nolan" })), "Omni-Man", "same names: the art's name");
  assert.equal(C.nameOf(rec({ displayName: "Omni-Man", combatantName: "", tokenName: "Nolan" })), "Omni-Man", "no combatant (an intro): the art's name");
});

const pl = { name: "X" };
const vsPl = { layout: "auto", sides: { heroes: [{ name: "M", img: "", strip: "", count: 1, color: "", tier: "pc" }], foes: [{ name: "F", img: "", strip: "", count: 1, color: "", tier: "named" }] }, more: { heroes: 0, foes: 0 } };
const ctxAt = (now, id) => ({ now, lead: 1200, newId: () => id });

test("S3: skip for everyone stops the show ON SCREEN, not the one queued behind it", () => {
  const A = S.startShow(null, { kind: "intro", payload: pl, tableMs: 3000 }, ctxAt(1000, "introA")).show;          // 2200..5200
  const B = S.startShow(A, { kind: "vs", combatId: "C1", sceneId: "S1", payload: vsPl, tableMs: 4000 }, ctxAt(2500, "vsB")).show; // 5200..9200
  assert.deepEqual(B.queue, [{ id: "introA", at: 2200, until: 5200 }]);
  const st = S.normalizeShow(S.stopShow(B, 3000));
  assert.deepEqual(st.stopped, ["introA"]); assert.equal(st.stop, false, "B keeps playing"); assert.equal(st.until, 9200);
  assert.ok(S.joinPlan(st, 3000), "B still joinable"); assert.deepEqual(st.queue, []);
  const st2 = S.normalizeShow(S.stopShow(st, 6000));
  assert.deepEqual(st2.stopped, ["vsB"]); assert.equal(st2.stop, true); assert.equal(st2.until, 6000);
  assert.equal(S.stopShow(st2, 6100), null);
  const lead = S.normalizeShow(S.stopShow(A, 1500));
  assert.deepEqual(lead.stopped, ["introA"]); assert.equal(lead.stop, true, "nothing on screen yet: the next show stops");
  // the old setting shape (no queue / stopped) still reads
  const old = S.normalizeShow({ ...A, queue: undefined, stopped: undefined });
  assert.deepEqual([old.queue, old.stopped], [[], []]);
});

test("S4: a skip write keeps the queue: the next show still waits for the show on screen", () => {
  const A = S.startShow(null, { kind: "intro", payload: pl, tableMs: 3500 }, ctxAt(1000, "introA")).show;          // 2200..5700
  const K = S.startShow(A, { kind: "vs", combatId: "C2", sceneId: "S2", skip: true }, ctxAt(2500, "skipK")).show;
  assert.equal(K.skip, true); assert.deepEqual(K.queue.map((e) => e.id), ["introA"]);
  const C2 = S.startShow(K, { kind: "intro", payload: pl, tableMs: 3000 }, ctxAt(2600, "introC")).show;
  assert.ok(C2.at >= A.until, `overlap: C at ${C2.at}, A until ${A.until}`);
  assert.equal(S.tailOf(K, 2600), A.until);
  // a skip in the middle of a chain of three keeps all live entries
  const B = S.startShow(A, { kind: "vs", combatId: "C1", payload: vsPl, tableMs: 4000 }, ctxAt(1500, "vsB")).show;   // 5700..9700
  const K2 = S.startShow(B, { kind: "vs", combatId: "C3", skip: true }, ctxAt(3000, "skipK2")).show;
  assert.deepEqual(K2.queue.map((e) => e.id), ["introA", "vsB"]);
  assert.equal(S.startShow(K2, { kind: "intro", payload: pl }, ctxAt(3100, "introD")).show.at, 9700);
  // stop through a skip: the show on screen is still found
  assert.deepEqual(S.normalizeShow(S.stopShow(K2, 3200)).stopped, ["introA"]);
});

test("S5: expect()'s deadline covers the shows already running or queued", () => {
  const base = { enabled: true, off: false, playedAt: 0, writer: true, relevant: true, breakActive: false, mode: "full", lead: 1200 };
  assert.equal(S.expectVs(base).deadlineMs, 3200);
  assert.equal(S.expectVs({ ...base, busy: 3500 }).deadlineMs, 6700);
  assert.equal(S.expectVs({ ...base, busy: -5 }).deadlineMs, 3200);
  assert.equal(S.expectVs({ ...base, busy: NaN }).deadlineMs, 3200);
});

test("S6: a muted interface volume means no sound; only a missing value falls back to 0.5", () => {
  assert.equal(S.uiVolume(0), 0); assert.equal(S.uiVolume("0"), 0);
  assert.equal(S.uiVolume(0.3), 0.3); assert.equal(S.uiVolume(undefined), 0.5); assert.equal(S.uiVolume(null), 0.5);
  assert.equal(S.uiVolume("x"), 0.5); assert.equal(S.uiVolume(""), 0.5); assert.equal(S.uiVolume(4), 1);
});

test("S7: vsNames off -> no name reaches the payload (the setting is readable on every seat)", () => {
  const p = C.vsPayload([rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Hero Name" }), rec({ combatantName: "Villain Name", type: "minions", members: 3 })], { names: false });
  assert.ok(!JSON.stringify(p).includes("Name"), JSON.stringify(p));
  assert.deepEqual(p.sides.heroes.map((c) => c.name), ["?"]); assert.equal(p.sides.foes[0].count, 3);
});

test("S11: baked figures share a byte budget (LRU across bitmaps), a per-bitmap cap, evicted canvases shrink to 0", () => {
  const B = bakeBudget({ maxBytes: 3 * 100 * 100 * 4, perMap: 2 });
  const cv = () => ({ width: 100, height: 100 });
  const m1 = new Map(), m2 = new Map();
  const a = B.put(m1, "a", cv()); B.put(m1, "b", cv());
  const c = B.put(m1, "c", cv());
  assert.deepEqual([...m1.keys()], ["b", "c"], "per-map cap"); assert.equal(a.width, 0, "evicted canvas released");
  B.get(m1, "b");                                            // b is now the most recent
  B.put(m2, "x", cv()); B.put(m2, "y", cv());
  assert.ok(B.stats().bytes <= 3 * 100 * 100 * 4, JSON.stringify(B.stats()));
  assert.equal(m1.has("c"), false, "least recently used goes first"); assert.equal(m1.has("b"), true); assert.equal(c.width, 0);
  B.clear(); assert.deepEqual(B.stats(), { count: 0, bytes: 0 }); assert.equal(m2.size, 0);
  const vs = readFileSync(new URL("../scripts/spectacle/look-vs.mjs", import.meta.url), "utf8");
  // the intro look's pieces live in its kit since the variants (intro-kit.mjs; dev/intro-variants.md)
  const intro = ["look-intro.mjs", "intro-kit.mjs"].map((f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8")).join("\n");
  // wave 1 perf P5: the cached canvas is the one shown (no copy per show): put(cache, key, out), never a raw cache.set
  for (const src of [vs, intro]) { assert.match(src, /bakes\.put\(cache, key, out\)/); assert.match(src, /bakes\.get\(cache, key\)/); assert.doesNotMatch(src, /cache\.set\(key, (keep|out)\)/); }
  // window-sized panels (perf P2/P5): at most two baked ahead, the mount takes its own out of the map, destroy() shrinks it
  assert.match(intro, /while \(surfaces\.size > SURFACE_MAX\)/, "surfaces baked ahead are bounded");
  assert.match(intro, /const SURFACE_MAX = [1-6];/, "at most a few window-sized surfaces");
  assert.match(intro, /surfaces\.delete\(key\); surfaceOwners\.forget\(key\);\s*return b\.canvas;/, "the mount takes its surface (the show owns it)");
  assert.match(intro, /querySelectorAll\?\.\("\.mth-in-stage canvas"\)[^]*?drop\(c\)/, "its canvases released when the show ends");
  assert.match(vs, /querySelectorAll\?\.\("\.mth-vs-stage canvas"\)[^]*?drop\(c\)/, "VS canvases released when the show ends");
});

/* ---------------- wave 2 (dev/reviews/wave2-spectacle.md) ---------------- */
test("wave 2 T1: a token renamed away from its prototype name is masked (VS card); Foundry's \"(N)\" suffix and a player's own token are not", () => {
  const base = { type: "npc", disposition: D.HOSTILE, displayName: "Omni-Man", combatantName: "Mysterious Stranger", tokenName: "Mysterious Stranger", protoName: "Omni-Man",
    art: "art/omni.webp", tokenSrc: "tokens/omni.webp", protoSrc: "tokens/omni.webp", color: "#aa0000", ownColor: "" };
  const r = rec(base);
  assert.equal(C.tokenRenamed(r), true); assert.equal(C.masked(r), true);
  const card = C.vsPayload([rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Mark" }), r]).sides.foes[0];
  assert.equal(card.name, "Mysterious Stranger"); assert.equal(card.color, "");
  const thug = rec({ ...base, combatantName: "Omni-Man (2)", tokenName: "Omni-Man (2)" });
  assert.equal(C.masked(thug), false, "numbered copy keeps its art name");
  assert.equal(C.nameOf(thug), "Omni-Man");
  assert.equal(C.masked(rec({ ...base, owned: true })), false, "a player's own token named as they like");
  assert.equal(C.masked(rec({ ...base, protoName: undefined })), false, "no prototype name known: unchanged");
});

test("wave 2 T1: intro of a token whose combatant the GM renamed in the tracker shows only the token-side identity", () => {
  assert.equal(C.trackerName("Omni-Man", ["Omni-Man", "Mysterious Stranger"]), "Mysterious Stranger");
  assert.equal(C.trackerName("Omni-Man", ["Omni-Man"]), "");
  assert.equal(C.trackerName("Omni-Man", null), "");
  const tokRec = rec({ displayName: "Omni-Man", combatantName: C.trackerName("Omni-Man", ["Mysterious Stranger"]), tokenName: "Omni-Man", protoName: "Omni-Man",
    art: "art/omni.webp", tokenSrc: "tokens/omni.webp", protoSrc: "tokens/omni.webp", color: "#aa0000", ownColor: "" });
  const p = I.introPayload(tokRec, { title: "Viltrumite Envoy", quote: "Think, Mark!", color: "#aa0000" }, { title: "", quote: "", color: "" });
  assert.equal(p.name, "Mysterious Stranger"); assert.equal(p.title, "Mysterious Stranger");
  assert.equal(p.quote, ""); assert.equal(p.color, "");
});

test("wave 2 T2: a sixth show while five are live is refused (queueFull); skip for everyone then still hits the show on screen", () => {
  let show = null;
  for (let i = 1; i <= 5; i++) {
    const r = S.startShow(show, { kind: "intro", payload: pl, tableMs: 3000 }, { now: 100000 + i * 10, lead: 1200, newId: () => `show${i}` });
    assert.equal(r.error, null, `show ${i}`); show = r.show;
  }
  assert.deepEqual(show.queue.map((e) => e.id), ["show1", "show2", "show3", "show4"]);
  const six = S.startShow(show, { kind: "intro", payload: pl, tableMs: 3000 }, { now: 100060, lead: 1200, newId: () => "show6" });
  assert.equal(six.error, "queueFull"); assert.equal(six.show.id, "show5", "the setting stays as it was");
  assert.deepEqual(S.normalizeShow(S.stopShow(show, 102000)).stopped, ["show1"], "show1 is on screen and is the one stopped");
  // a skip adds no live show: it is written and carries all five on
  const k = S.startShow(show, { kind: "vs", combatId: "C1", skip: true }, { now: 100070, lead: 1200, newId: () => "skip1" });
  assert.equal(k.error, null); assert.deepEqual(S.normalizeShow(k.show).queue.map((e) => e.id), ["show1", "show2", "show3", "show4", "show5"]);
  // once show1 has ended there is room again
  assert.equal(S.startShow(show, { kind: "intro", payload: pl, tableMs: 3000 }, { now: 104300, lead: 1200, newId: () => "show6" }).error, null);
});

test("wave 2 T5: a disguised character joins the card of the people it is dressed as (public identity), not its base actor's", () => {
  const guard = (o = {}) => rec({ combatantName: "Guard", tokenName: "Guard", protoName: "Guard", tokenSrc: "tokens/guard.webp", protoSrc: "tokens/guard.webp", groupKey: "guardActor", initiative: 5, ...o });
  const hero = rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Mark" });
  const cards = (rs) => C.vsPayload([hero, ...rs]).sides.foes.map((c) => `${c.name} x${c.count} ${c.tier}`);
  assert.deepEqual(cards([guard(), guard(), guard()]), ["Guard x3 group"]);
  const villain = guard({ groupKey: "omniActor", displayName: "Omni-Man", art: "art/omni.webp", protoSrc: "tokens/omni.webp", protoName: "Omni-Man", initiative: 9, type: "superhero" });
  assert.equal(C.masked(villain), true);
  assert.deepEqual(cards([guard(), guard(), villain]), ["Guard x3 group"]);
  assert.deepEqual(cards([villain, guard(), guard()]), ["Guard x3 group"], "order of the records does not matter");
  // dressed as nobody else on the field: its own card; two such impostors share one
  assert.deepEqual(cards([villain]), ["Guard x1 named"]);
  assert.deepEqual(cards([villain, { ...villain, id: "v2" }]), ["Guard x2 group"]);
});

/* ---------------- wave 2 live QA F1: a server restart turns the table clock back ---------------- */
// Table time is the server's uptime: after a restart it starts near 0 while the setting keeps the old run's times.
const restartCase = () => {
  // the old server ran ~10 h: an intro on screen and a VS queued behind it
  const a = S.startShow(null, req({ kind: "intro", payload: { name: "I" }, tableMs: 3000 }), ctxAt(35800000, "oldA")).show;
  const b = S.startShow(a, req(), ctxAt(35800500, "oldB")).show;
  return { a, b, now: 202783 };                                                   // the new server's uptime
};

test("F1: a show written on the old server's clock is stale after a restart: nothing live, no tail, no join", () => {
  const { b, now } = restartCase();
  assert.equal(b.queue.length, 1, "the old VS carries the old intro in its queue");
  assert.equal(S.isStale(b, now), true);
  assert.equal(S.isLive(b, now), false);
  assert.deepEqual(S.liveEntries(b, now), [], "the stale queue goes with it");
  assert.equal(S.tailOf(b, now), -Infinity);
  assert.equal(S.joinPlan(b, now), null, "a late joiner / reload does not schedule it");
  assert.equal(S.busyMs(b, now), 0);
  assert.equal(S.phaseOf(b, now), "stale");
  assert.equal(S.stopShow(b, now), null, "nothing to stop");
  // the same show is live on its own clock
  assert.equal(S.isStale(b, 35801000), false); assert.equal(S.liveEntries(b, 35801000).length, 2);
});

test("F1: after a restart the next show is scheduled from now, carries no stale queue, and expect() has no stale tail", () => {
  const { b, now } = restartCase();
  const { show, error } = S.startShow(b, req({ kind: "intro", payload: { name: "New" }, tableMs: 3000 }), ctxAt(now, "fresh1"));
  assert.equal(error, null);
  assert.equal(show.at, now + 1200, "from now + lead, not hours ahead");
  assert.deepEqual(show.queue, [], "no stale entry rides along");
  assert.equal(S.isStale(show, now), false);
  assert.deepEqual(S.joinPlan(show, now), { offset: -1200, remaining: 4200 });
  // the expect() input: busy = tailOf(setting) - now
  const busy = Math.max(0, S.tailOf(b, now) - now);
  assert.equal(busy, 0);
  assert.deepEqual(S.expectVs({ enabled: true, writer: true, relevant: true, mode: "full", lead: 1200, busy }), { deadlineMs: 1200 + S.DEADLINE_PAD });
  // a skip after the restart does not carry the stale queue either
  const k = S.startShow(b, req({ skip: true }), ctxAt(now, "skipR")).show;
  assert.deepEqual(k.queue, []); assert.equal(k.at, now);
  // QUEUE_MAX stale shows do not make the queue "full"
  let full = null;
  for (let i = 1; i <= S.QUEUE_MAX; i++) full = S.startShow(full, req({ kind: "intro", payload: { name: `Q${i}` }, tableMs: 3000 }), ctxAt(35800000 + i, `q${i}`)).show;
  assert.equal(S.liveEntries(full, 35800010).length, S.QUEUE_MAX);
  assert.equal(S.startShow(full, req(), ctxAt(now, "afterFull")).error, null);
});

test("F1: absurd forward values are stale (start, end, a queue entry); a seat 10 s behind still waits", () => {
  const now = 50000;
  const base = S.startShow(null, req(), ctxAt(now, "base")).show;                // 51200..55200
  assert.equal(S.isStale({ ...base, at: now + S.FUTURE_MAX + 1, until: now + S.FUTURE_MAX + 4001 }, now), true);
  assert.equal(S.isStale(S.normalizeShow({ ...base, wrote: 1e15, at: 1e15, until: 1e15 + 4000 }), now), true);
  assert.equal(S.isStale(base, NaN), true, "no usable clock: nothing is judged live");
  // one queue entry with nonsense times is dropped, a sane one stays
  const withQ = S.normalizeShow({ ...base, queue: [{ id: "sane", at: now - 1000, until: now + 2000 }, { id: "wild", at: now + 1e9, until: now + 1e9 + 3000 }, { id: "long", at: now, until: now + 1e9 }] });
  assert.deepEqual(S.liveEntries(withQ, now).map((e) => e.id), ["sane", "base"]);
  // a seat whose clock is 10 s behind the writer's (inside CLOCK_SKEW): still pending, not stale
  assert.equal(S.isStale(base, now - 10000), false); assert.equal(S.phaseOf(base, now - 10000), "pending");
  assert.equal(S.isStale(base, now - S.CLOCK_SKEW - 1), true, "written beyond CLOCK_SKEW after now: another clock");
});

/* ---------------- wave 2 live QA F3: the VS's names / strips choice is frozen into the payload ---------------- */
test("F3: vsPayload carries names: true / false; sanitizePayload keeps it, a missing flag (older payload) = names", () => {
  const recs = [rec({ owned: true, disposition: D.FRIENDLY, combatantName: "Hero" }), rec({ combatantName: "Villain" })];
  assert.equal(C.vsPayload(recs).names, true);
  const off = C.vsPayload(recs, { names: false });
  assert.equal(off.names, false);
  assert.ok(!/Hero|Villain/.test(JSON.stringify(off)));
  // bughunt r4: no picture path either (it would name the card), except the one a manual eye frame draws from
  assert.ok(!/tokens\/|actors\//.test(JSON.stringify(off)), JSON.stringify(off));
  assert.ok(C.vsPayload(recs).sides.heroes[0].img, "names on: the picture stays");
  const framed = C.vsPayload([rec({ side: "heroes", combatantName: "Eve", art: "art/eve.webp", eyes: { src: "art/eve.webp", x: 0.2, y: 0.12, w: 0.6, h: 0.0844 } }), rec({ combatantName: "Foe" })], { names: false });
  assert.equal(framed.sides.heroes[0].img, "art/eve.webp"); assert.equal(framed.sides.foes[0].img, "");
  assert.equal(C.sanitizePayload("vs", { ...off }).names, false, "survives the sanitizer (every seat reads it back)");
  assert.equal(S.normalizeShow(S.startShow(null, req({ payload: off }), ctxAt(0, "f3")).show).payload.names, false, "and the show state");
  assert.equal(C.sanitizePayload("vs", { sides: {} }).names, true);
  assert.equal(C.sanitizePayload("vs", { names: "no", sides: {} }).names, true, "only false turns names off");
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
