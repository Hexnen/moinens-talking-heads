// The "press" intro variant's pure part (scripts/spectacle/intro-press.mjs): beats, score, registration steps on twos,
// composition, plate inks. Run: node dev/test-intro-press.mjs
import assert from "node:assert/strict";
const P = await import("../scripts/spectacle/intro-press.mjs");
const SC = await import("../scripts/spectacle/intro-score.mjs");
const IL = await import("../scripts/spectacle/intro-layout.mjs");
const VR = await import("../scripts/spectacle/intro-variants.mjs");

let failed = 0;
const test = async (name, fn) => { try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); } };
const LENGTHS = [2500, 3000, 4500, 6000, 8000];
const tlOf = (T) => ({ ...SC.scoreBeats("press", T), reduced: false });

await test("registry: press is a variant, its beats are intro-press's own", () => {
  assert.ok(VR.INTRO_VARIANTS.includes("press"));
  assert.deepEqual(SC.SCORE_BEATS.press, { ...P.PRESS_BEATS });
  for (const T of LENGTHS) {
    const b = SC.scoreBeats("press", T);
    assert.ok(b.enterMs < b.clashMs && b.clashMs < b.exitMs && b.exitMs < b.endMs, `${T}: ordered beats`);
    assert.ok(b.endMs - b.exitMs < b.clashMs, `${T}: the exit is shorter than the build`);
    for (const id of VR.INTRO_VARIANTS.filter((v) => v !== "press")) {
      const o = SC.scoreBeats(id, T);
      assert.ok(o.clashMs !== b.clashMs || o.exitMs !== b.exitMs, `${T}: press's beats differ from ${id}'s`);
    }
  }
});

await test("score: strikes every 2.4 s at most, none at 3 s, more when longer; the quote read before the exit", () => {
  const n = (T) => SC.scoreOf("press", tlOf(T), { words: 6, pose: true }).strikes.length;
  assert.equal(n(3000), 0); assert.equal(n(4500), 1); assert.ok(n(8000) >= 2);
  for (const T of LENGTHS) for (const pose of [true, false]) for (const words of [0, 3, 14]) {
    const tl = tlOf(T), s = SC.scoreOf("press", tl, { words, pose });
    assert.deepEqual(s.events, s.strikes);
    s.strikes.forEach((t, i) => {
      assert.ok(t >= tl.clashMs + P.PRESS.strikeFirst && t <= tl.exitMs - P.PRESS.strikeEnd, `${T}: strike in the hold`);
      if (i) assert.ok(t - s.strikes[i - 1] >= P.PRESS.strikeGap);
    });
    assert.ok(s.balloonAt > tl.clashMs && s.full <= Math.max(SC.quoteDue(tl, words), tl.clashMs + 220 + P.PRESS.pop), `${T}/${words}: the quote stands by its due time`);
    assert.ok(s.menace.length <= 4 && s.menace.length === s.menaceEnd.length && s.menace.length === s.menaceKinds.length);
    s.menace.forEach((t, i) => {
      assert.ok(t > tl.clashMs && s.menaceEnd[i] <= tl.exitMs, `${T}: a word between the hit and the exit`);
      assert.ok(s.menaceEnd[i] - t >= P.PRESS.wordMin, `${T}: a word stands long enough to read`);
      if (i) assert.ok(t >= s.menaceEnd[i - 1], `${T}: one word at a time`);
    });
    if (!pose) assert.ok(s.menaceKinds.every((k) => k === "slap"), "no pose: only the strikes' slaps");
    if (pose && T >= 3000) assert.ok(s.menace.length >= 1, `${T}: a word with the pose`);
  }
  const r = SC.scoreOf("press", { ...tlOf(4500), reduced: true }, { words: 4, pose: true });
  assert.equal(r.strikes.length + r.menace.length, 0, "the static version has no events");
});

await test("registration on twos: stepped convergence with one pull-back, landing in register on the hit", () => {
  for (const [t0, t1, n] of [[100, 600, 6], [50, 400, 3], [0, 900, 10]]) {
    const s = P.convergeSteps(t0, t1, [40, -24], { n });
    assert.equal(s.length, n + 1);
    assert.deepEqual([s.at(-1).t, s.at(-1).x, s.at(-1).y], [t1, 0, 0], "in register on the hit");
    for (let i = 1; i < s.length; i++) assert.ok(s[i].t > s[i - 1].t, "keys in time order");
    const d = s.map((p) => Math.hypot(p.x, p.y));
    const backs = d.slice(1, -1).filter((v, i) => v > d[i]).length;
    assert.equal(backs, n >= 4 ? 1 : 0, `${n} drawings: one anticipation (three: it holds)`);
    assert.ok(d[0] >= Math.max(...d.slice(1)), "starts furthest out");
  }
  assert.ok(Math.abs((P.convergeSteps(0, 500, [10, 0], { n: 6 })[1].t) - 500 / 6) <= 1, "even drawings");
  const k = P.strikeSteps(1000, 10);
  assert.equal(k.length, 4); assert.deepEqual([k[3].x, k[3].y], [0, 0], "back in register after three drawings");
  assert.ok(Math.abs(k[1].t - k[0].t - P.ON2) <= 1, "a strike on twos");
  const a = P.apartSteps(2000, 300, [100, -50], 4);
  assert.equal(a.length, 5); assert.deepEqual([a[0].x, a.at(-1).x, a.at(-1).y], [0, 100, -50]);
  for (let i = 2; i < a.length; i++) assert.ok(a[i].x - a[i - 1].x >= a[i - 1].x - a[i - 2].x - 1e-9, "flying apart faster each drawing");
});

await test("composition: figure left, the name a masthead upper right, the balloon under it, at every window", () => {
  for (const [W, H] of [[1280, 720], [1366, 768], [1600, 900], [1920, 1080], [2560, 1440], [1280, 1024], [2560, 1080], [3840, 2160]]) {
    const c = IL.introComposition("press", W, H), g = { x: 0.29 * W - 0.2 * H, y: 0.06 * H, w: 0.4 * H, h: H, head: { x: 0.29 * W, y: 0.3 * H } };
    assert.equal(c.id, "press");
    const t = c.text(g);
    assert.ok(t.from >= 0.45 * W - 0.5 && t.from <= 0.55 * W + 0.5 && t.to <= W && t.to - t.from >= 0.38 * W, `${W}x${H}: the name's stretch`);
    assert.ok(c.ribbon.y < 0.4, "the name in the upper part");
    const b = c.balloon(g, g.head);
    assert.ok(b.left >= g.head.x && b.right <= W && b.top >= 0.4 * H && b.bottom() <= H, `${W}x${H}: the balloon right of the head, under the name`);
    const m = c.menace(g);
    assert.ok(m.left < m.right && m.top < m.bottom && m.right <= W && m.bottom <= H);
    const h = c.hit(g);
    assert.ok(h.x > g.x && h.x < g.x + g.w && h.y > g.y && h.y < g.y + g.h * 0.5, "the hit on his chest");
    const f = c.focus(g.head);
    assert.ok(f.x > 0.75 * W && f.y < 0.2 * H, "the light upper right");
  }
});

await test("plate inks: two inks apart from each other and from the panel, never pink; word and impact colours from them", () => {
  const cases = [["", ""], ["#123524", "#ffb000"], ["#e65100", "#4dd0e1"], ["#14b4e6", ""], ["#c62828", ""], ["#6a1b9a", ""], ["#2e7d32", ""], ["#888888", ""], ["#ffd600", ""], ["#ff69b4", "#ff00aa"], ["#c8102e", "#ffe72a"]];
  for (const [c1, c2] of cases) {
    const pal = IL.introPalette(c1, c2), { a, b } = P.plateInks(pal);
    for (const c of [a, b]) { assert.match(c, /^#[0-9a-f]{6}$/); assert.ok(!IL.isPink(c), `${c1}/${c2}: ${c} not pink`); }
    assert.ok(IL.labDist(a, b) >= 0.15, `${c1}/${c2}: the plates differ (${a} ${b})`);
    assert.ok(Math.min(...[pal.base, pal.dot].map((t) => IL.labDist(b, t))) >= 0.07, `${c1}/${c2}: the cool plate stands off the field`);
    if (c2) assert.equal(a, pal.secLit, "the picked secondary is the light plate");
    assert.deepEqual(IL.wordColors("press", pal), [IL.PAPER_HEX, a, b]);
    const ic = IL.impactColors("press", pal, [a]);
    assert.equal(ic.length, 2); assert.notEqual(ic[0], a, "the light plate dodged when the figure wears it");
  }
  assert.deepEqual(P.plateInks(IL.introPalette("", "")), P.plateInks(IL.introPalette("", "")), "pure");
  assert.ok(P.restReg(900) >= 2 && P.restReg(2160) > P.restReg(720));
});

if (failed) { console.log(`\n${failed} FAILED`); process.exit(1); }
console.log("\nall ok");
