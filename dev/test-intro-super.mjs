// Intro variant "super" (dev/intro-variant-super.md): the pure part (scripts/spectacle/intro-super.mjs): the beats, the
// score (flares, words, the quote), the camera path, the planes' parallax, the shake with intent, the held drawings, his
// pose, the light colours (never pink), the composition at every window size. The mount runs in dev/test-intro-variants.mjs.
// Run from the module folder: node dev/test-intro-super.mjs
import assert from "node:assert/strict";

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}

const SU = await import("../scripts/spectacle/intro-super.mjs");
const SC = await import("../scripts/spectacle/intro-score.mjs");
const IL = await import("../scripts/spectacle/intro-layout.mjs");
const T = await import("../scripts/spectacle/timeline.mjs");
const HS = 150;
const tlOf = (ms, reduced = false) => T.normalizeTimeline(IL.variantBeats("super", ms, reduced), ms, reduced);
const LENGTHS = [2500, 3000, 4500, 6000, 8000];

await test("beats: intro-score's row is the variant's own; the longest build of the variants, an exit shorter than it", () => {
  assert.deepEqual(SC.SCORE_BEATS.super, SU.SUPER_BEATS);
  for (const ms of LENGTHS) {
    const tl = tlOf(ms);
    assert.ok(tl.enterMs < tl.clashMs && tl.clashMs < tl.exitMs && tl.exitMs < tl.endMs, `${ms}: ${JSON.stringify(tl)}`);
    assert.ok(tl.clashMs >= 600, `${ms}: an anticipation that can be felt (${tl.clashMs})`);
    assert.ok(tl.endMs - tl.exitMs >= 400 && tl.endMs - tl.exitMs < tl.clashMs, `${ms}: the dolly is seen, shorter than the build`);
    for (const v of ["cut-in", "drop", "smash", "page"]) {
      const o = IL.variantBeats(v, ms);
      assert.notEqual(Math.round(o.clashMs), Math.round(tl.clashMs), `${ms}: its own hit time vs ${v}`);
      assert.notEqual(Math.round(o.endMs - o.exitMs), Math.round(tl.endMs - tl.exitMs), `${ms}: its own exit vs ${v}`);
    }
  }
});

await test("score: the rush before the hit; flares at most one per two seconds inside the hold; more when longer; none static", () => {
  for (const pose of [false, true]) {
    const n = (ms) => SU.superScore(tlOf(ms), { words: 5, pose }).accents.length;
    assert.ok(n(8000) > n(3000), `pose ${pose}: 8 s ${n(8000)} vs 3 s ${n(3000)}`);
    for (const ms of LENGTHS) {
      const tl = tlOf(ms), sc = SU.superScore(tl, { words: 5, pose });
      assert.ok(sc.rush >= tl.enterMs && sc.rush < tl.clashMs - 100, `${ms}: rush ${sc.rush}`);
      assert.deepEqual(sc.events, sc.accents);
      for (const [i, a] of sc.accents.entries()) {
        assert.ok(a >= tl.clashMs + 1500 && a <= tl.exitMs - SU.SUPER.accentEnd, `${ms}: flare ${a}`);
        if (i) assert.ok(a - sc.accents[i - 1] >= 2000, `${ms}: flares two seconds apart`);
      }
      assert.ok(sc.balloonAt > tl.clashMs, `${ms}: the balloon after the hit`);
      assert.ok(sc.full <= SC.quoteDue(tl, 5) + 1, `${ms}: the quote complete by its due time (${sc.full} vs ${SC.quoteDue(tl, 5)})`);
      assert.ok(sc.menace.length <= SU.SUPER.wordMax);
      sc.menace.forEach((t, i) => {
        assert.ok(t > tl.clashMs && sc.menaceEnd[i] <= tl.exitMs, `${ms}: word ${i} inside the hold`);
        assert.ok(sc.menaceEnd[i] - t >= SU.SUPER.wordMin, `${ms}: word ${i} stands long enough`);
        if (i) assert.ok(t >= sc.menaceEnd[i - 1], `${ms}: one word at a time`);
      });
      if (!pose) assert.ok(!sc.menaceKinds.includes("rumble"), "no rumble without a pose");
    }
    const st = SU.superScore(tlOf(8000, true), { words: 5, pose });
    assert.equal(st.accents.length + st.menace.length + st.events.length, 0, "static: nothing");
  }
  assert.ok(SU.superScore(tlOf(3000), { words: 4, pose: true }).menace.length >= 1, "a word at 3 s with a pose");
});

await test("camera: keys in order inside the show; the counter-move back, the rush in, the CUT to the rest at the hit held through the hit-stop, the dolly out", () => {
  for (const ms of LENGTHS) {
    const tl = tlOf(ms), sc = SU.superScore(tl, { words: 3, pose: true }), k = SU.superCamera(tl, sc, { hitstop: HS });
    for (let i = 1; i < k.length; i++) assert.ok(k[i].t >= k[i - 1].t, `${ms}: sorted`);
    assert.equal(k[0].t, 0); assert.equal(k.at(-1).t, tl.endMs);
    const at = (t) => k.find((x) => x.t === t);
    const pre = at(tl.clashMs - 1), cut = at(tl.clashMs), held = at(tl.clashMs + HS);
    assert.ok(pre.s > 1.3, `${ms}: rushed in before the hit`);
    for (const c of [cut, held]) assert.deepEqual([c.x, c.y, c.s, c.r], [0, 0, 1, 0], `${ms}: the hero framing is the rest (identity)`);
    assert.equal(cut.ease, "steps(1, end)", "held through the hit-stop");
    const back = k.find((x) => x.t > 0 && x.t < tl.clashMs - 1);
    assert.ok(back.s < k[0].s, `${ms}: the counter-move eases back before the rush`);
    assert.ok(k.at(-1).s > 1.5, "the dolly through him");
    for (const x of k) assert.ok(x.s >= 1 && x.s <= 2 && Math.abs(x.r) <= 8, `${ms}: sane key ${JSON.stringify(x)}`);
  }
});

await test("planes: parallax by depth (a far plane moves and rolls less, a near one more); the rest is identity on every plane", () => {
  const key = { x: 0.04, y: -0.02, s: 1.4, r: 4 };
  const parse = (tr) => { const m = tr.match(/translate\(([-\d.]+)px, ([-\d.]+)px\) rotate\(([-\d.]+)deg\) scale\(([-\d.]+)\)/); return m.slice(1).map(Number); };
  const f = parse(SU.planeTransform(key, SU.PLANES.stage.depth, 900, { roll: SU.PLANES.stage.roll }));
  const m = parse(SU.planeTransform(key, 1, 900));
  const n = parse(SU.planeTransform(key, SU.PLANES.rush.depth, 900, { roll: SU.PLANES.rush.roll }));
  assert.ok(Math.abs(f[0]) < Math.abs(m[0]) && Math.abs(m[0]) < Math.abs(n[0]), "shift by depth");
  assert.ok(f[3] < m[3] && m[3] < n[3], "zoom by depth");
  assert.ok(Math.abs(f[2]) < Math.abs(m[2]) && Math.abs(m[2]) < Math.abs(n[2]), "roll by depth");
  for (const [name, P] of Object.entries(SU.PLANES)) {
    const r = parse(SU.planeTransform({ x: 0, y: 0, s: 1, r: 0 }, P.depth, 900, { roll: P.roll ?? 1 }));
    assert.deepEqual(r, [0, 0, 0, 1], `${name}: rest`);
  }
  assert.ok(SU.PLANES.stage.base > 1, "the stage overscans");
});

await test("shake: kicks along the blow's line, decaying, held on whole frames, back at rest; a smaller one on each flare", () => {
  const tl = tlOf(8000), sc = SU.superScore(tl, { words: 3, pose: true }), dir = 200;
  const k = SU.superShake(tl, sc, { hitstop: HS, dir });
  const ux = Math.cos((dir * Math.PI) / 180), uy = Math.sin((dir * Math.PI) / 180);
  for (const x of k) assert.ok(Math.abs(x.dx * uy - x.dy * ux) < 1e-9, "along the line only");
  const main = k.filter((x) => x.t >= tl.clashMs + HS && x.t < tl.clashMs + HS + 300).map((x) => Math.hypot(x.dx, x.dy));
  for (let i = 1; i < main.length; i++) assert.ok(main[i] <= main[i - 1] + 1e-12, "decaying");
  assert.ok(main[0] > 0.01 && main.at(-1) === 0, "a felt kick, then rest");
  const flareMax = Math.max(0, ...k.filter((x) => x.t > tl.clashMs + 1000).map((x) => Math.hypot(x.dx, x.dy)));
  assert.ok(flareMax > 0 && flareMax < main[0] * 0.5, "flares shake less");
  assert.ok(k.every((x) => x.t <= tl.endMs) && k.at(-1).dx === 0);
});

await test("held drawings: on twos = 12 a second, on threes = 8, stepped, ending exactly at the end", () => {
  for (const fps of [12, 8]) {
    const keys = SU.onTwos(1000, 2000, (u) => ({ u }), fps), step = 1000 / fps;
    assert.equal(keys[0].t, 1000); assert.equal(keys.at(-1).t, 2000); assert.equal(keys.at(-1).u, 1);
    for (let i = 1; i < keys.length - 1; i++) assert.ok(Math.abs(keys[i].t - keys[i - 1].t - step) < 0.11, `${fps}: even steps`);
    assert.ok(keys.every((k) => k.easing === "steps(1, end)"));
    assert.ok(keys.length >= Math.floor(fps) && keys.length <= fps + 2, `${fps}: ${keys.length} drawings`);
  }
});

await test("pose: coils, reaches into the hit, the rest held through the hit-stop, breathes in the hold, leans into the dolly; small", () => {
  for (const ms of [2500, 4500, 8000]) {
    const tl = tlOf(ms), sc = SU.superScore(tl, {}), P = (t) => SU.figurePose(t, tl, sc, { hitstop: HS });
    const coil = P(sc.rush - 1), reach = P(tl.clashMs - 1);
    assert.ok(coil.sy < 1 && reach.sy > 1, `${ms}: squash in the coil, stretch into the hit`);
    assert.deepEqual(P(tl.clashMs), { sx: 1, sy: 1, y: 0, r: 0 }); assert.deepEqual(P(tl.clashMs + HS - 1), { sx: 1, sy: 1, y: 0, r: 0 });
    for (let t = 0; t <= tl.endMs; t += 37) { const p = P(t); assert.ok(Math.abs(p.sx - 1) < 0.05 && Math.abs(p.sy - 1) < 0.06 && Math.abs(p.r) < 3, `${ms} ${t}: small`); }
    assert.match(SU.poseTransform(P(tl.exitMs + 200), 900), /^translateY\([-\d.]+px\) rotate\([-\d.]+deg\) scale\([\d.]+, [\d.]+\)$/);
  }
});

await test("light and words: the own hue, never pink, never a salmon red; a grey hero gets a steel light", () => {
  for (let h = 0; h < 360; h += 15) for (const [s, l] of [[0.9, 0.5], [0.5, 0.35], [0.7, 0.7]]) {
    const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    const hex = `#${[r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, "0")).join("")}`;
    const pal = IL.introPalette(hex, "");
    const lt = SU.superLight(pal);
    for (const k of ["light", "core"]) { assert.match(lt[k], /^#[0-9a-f]{6}$/); assert.ok(!IL.isPink(lt[k]), `${hex}: ${k} ${lt[k]} not pink`); }
    const w = IL.wordColors("super", pal);
    assert.equal(w.length, 3);
    for (const c2 of w) assert.ok(!IL.isPink(c2), `${hex}: word ${c2} not pink`);
    assert.ok(IL.oklchOf(w[0]).L > IL.oklchOf(w[2]).L, "light to deep");
  }
  assert.deepEqual(IL.wordColors("super", IL.introPalette("", "")), [...SU.SUPER_WORDS], "the default ramp without a colour");
  for (const c of SU.SUPER_WORDS) assert.ok(!IL.isPink(c));
  assert.deepEqual(SU.superWordColors({ c1: true, accent: "#808080" }), ["#f4f4f8", "#c9cbd6", "#9a9db0"]);
});

await test("composition: the figure left, the card lower right, the balloon upper right, word zones on screen and clear of the card, at every window size", () => {
  for (const [W, H] of [[1920, 1080], [1280, 720], [2560, 1440], [1366, 768], [1600, 900]]) {
    const c = IL.introComposition("super", W, H);
    assert.equal(c.id, "super"); assert.equal(c.panel, "stage");
    const rib = IL.ribbonAt(W, H, c.ribbon), tx = c.text();
    assert.ok(tx.from > c.fig.cx * W && tx.to <= W * 0.97 && tx.from < tx.to, "the name right of him, inside the window");
    assert.ok(rib.cy > 0.6 * H && rib.cy < 0.9 * H, "the card in the lower part");
    assert.ok(rib.deg > 0 && rib.deg < 6, `rises a hair toward him: its left end higher (${rib.deg})`);
    const g = { x: 0.1 * W, y: 0.05 * H, w: 0.4 * W, h: H, head: { x: 0.3 * W, y: 0.25 * H } };
    const b = c.balloon(g, g.head);
    assert.equal(b.side, "right"); assert.ok(b.left >= 0.5 * W && b.right <= W && b.top >= 0 && b.bottom() <= 0.55 * H, "balloon upper right");
    for (const z of [c.menace(g), c.menace2(g)]) {
      assert.ok(z.left >= 0 && z.right <= W && z.top >= 0 && z.bottom <= H && z.left < z.right && z.top < z.bottom, "zone on screen");
      assert.ok(z.bottom < rib.cy - 0.05 * H, "zone above the card");
    }
    const f = c.focus(g.head);
    assert.ok(f.x >= 0.12 * W && f.x <= 0.5 * W && f.y >= 0.25 * H && f.y <= 0.6 * H, "the backlight behind his chest");
    const hp = c.hit({ ...g, face: g.head });
    assert.ok(hp.y > g.head.y, "the blow lands on the chest");
  }
});

await test("real-figure pass: the head clears the top edge, the figure still fills the frame, the rush accelerates early", () => {
  for (const [W, H] of [[1280, 720], [1920, 1080], [2560, 1440]]) {
    const c = SU.superComposition(W, H);
    assert.ok(c.fig.top >= 0.08 && c.fig.top <= 0.14, `figure top ${c.fig.top} (crown on the edge below 0.08)`);
    assert.ok(c.fig.top + c.fig.h > 1.1, "the figure runs past the bottom edge");
  }
  const m = SU.RUSH_EASE.match(/cubic-bezier\(([^)]+)\)/)[1].split(",").map(Number);
  assert.ok(m[3] >= 0.4, `rush ease y2 ${m[3]}: the push must be felt before its last frames`);
  assert.ok(SU.CAMERA.peak.s >= 1.5, "the rush ends close on the face");
});

console.log(passed ? `${passed} passed` : "");
if (process.exitCode) console.log("FAILED");
