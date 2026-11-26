// v8 intro pins (dev/intro-variants-v8.md): the owner's notes (no pebbles, the ECG ends, the page's T joint, live edges in
// transitions) and the judge's v7 items that are pure logic. Run: node dev/test-intro-v8.mjs
import assert from "node:assert/strict";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
// a minimal DOM for the kit's svg helpers
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.style = {}; this.dataset = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...c) { this.children.push(...c); }
  animate(keyframes, opts) { (this.anims ??= []).push({ keyframes, opts }); return {}; }
}
globalThis.document ??= { createElementNS: (_, t) => new El(t), createElement: (t) => new El(t) };

const SC = await import("../scripts/spectacle/intro-score.mjs");
const IL = await import("../scripts/spectacle/intro-layout.mjs");
const T = await import("../scripts/spectacle/timeline.mjs");
const K = await import("../scripts/spectacle/intro-kit.mjs");
const SM = await import("../scripts/spectacle/intro-v-smash.mjs");
const tlOf = (v, ms) => T.normalizeTimeline(IL.variantBeats(v, ms, false), ms, false);

await test("live edges: the teeth cover the whole edge, reach out along the motion only, and the dashes lie beyond them", () => {
  for (const [a, b, d] of [[[0, 100], [0, 400], [1, 0]], [[50, 900], [1650, 900], [0, 1]], [[10, 0], [1610, 0], [0, -1]]]) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), reach = 120;
    const g = K.smearGeom(a, b, d, { reach, n: 9, inset: 6, seed: 5 });
    assert.equal(g.teeth.length, 9);
    const ex = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const along = (p) => (p[0] - a[0]) * ex[0] + (p[1] - a[1]) * ex[1], out = (p) => (p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1];
    // the bases (first two points of each tooth) cover [0, len] with no gap
    const spans = g.teeth.map((t) => [Math.min(along(t[0]), along(t[1])), Math.max(along(t[0]), along(t[1]))]).sort((p, q) => p[0] - q[0]);
    assert.ok(spans[0][0] <= 1 && spans.at(-1)[1] >= len - 1, `ends covered ${spans[0][0]} .. ${spans.at(-1)[1]} of ${len}`);
    spans.slice(1).forEach((s, i) => assert.ok(s[0] <= spans[i][1] + 0.5, `no gap between teeth ${i}`));
    for (const t of g.teeth) for (const p of t) assert.ok(out(p) >= -6.01 && out(p) <= reach * 1.16, `a tooth point stays between the inset and the reach (${out(p)})`);
    for (const [p, q] of g.dashes) assert.ok(out(p) > 0 && out(q) > out(p), "the dashes fly off beyond the teeth");
  }
});

await test("live edges: smearEdge is hidden at rest (CSS opacity 0, no track before its window) and keeps its turn for the stretch", () => {
  const s = K.smearEdge([0, 0], [0, 300], [1, 0], { reach: 100, fill: "#123456" });
  assert.equal(s.attrs.class, "mth-in-smear");
  assert.equal(Number(s.dataset.deg), 0);
  assert.ok(s.children.filter((c) => c.tag === "polygon").every((c) => c.attrs.fill === "#123456"));
  const v = K.smearEdge([0, 0], [300, 0], [0, -1], { reach: 100, fill: "#000" });
  assert.equal(Number(v.dataset.deg), -90);
});

await test("live edges: a smear window from the show's very start still plays (v8 live bug: a window at 0 was skipped)", () => {
  const s = K.smearEdge([0, 0], [0, 300], [1, 0], { reach: 100, fill: "#000" });
  K.smearPlay(s, 0, 500, 0, "lead", 400);
  assert.equal(s.anims?.length, 1, "one track");
  const f = s.anims[0].keyframes;
  assert.ok(f.some((k) => k.opacity === 1), "it shows");
  assert.equal(f.at(-1).opacity, 0, "and is gone by its end (a resting edge stays clean)");
  const t = K.smearEdge([0, 0], [0, 300], [1, 0], { reach: 100, fill: "#000" });
  K.smearTrack(t, [{ t0: 0, t1: 300, mode: "lead" }, { t0: 2000, t1: 2600, mode: "flick" }, { t0: 4000, t1: 4499, mode: "trail" }], 4500, 0);
  assert.equal(t.anims[0].keyframes.filter((k) => k.opacity === 1).length >= 5, true, "all three windows");
});

await test("page T joint: a gutter's ink can end before its paper (edgeSvg third point)", () => {
  const svg = K.edgeSvg(1600, 900, [[[0, 300], [700, 300], [690, 300]]], 10);
  const [ink, paper] = svg.children;
  assert.match(ink.attrs.d, /L 690\.0 300\.0$/, "the ink stops at the other gutter's paper edge");
  assert.match(paper.attrs.d, /L 700\.0 300\.0$/, "the paper runs into the joint");
  assert.equal(ink.attrs.stroke, K.INK);
});

await test("ECG: the window's mask fades the old end and stops at the head; the head rides the very points of the trace", () => {
  const m = SM.traceMask(400, 120);
  assert.match(m, /transparent 0px, #000 120px, #000 400px, transparent 401px/);
  const beats = [[500, 1], [1300, 0.5]], pts = SM.tracePoints(beats, 3000);
  const d = SM.tracePath(beats, 3000, 0.3, 400, 50, 20);
  assert.equal(d.split(/[ML]/).filter(Boolean).length, pts.length, "the path and the head follow the same points");
  assert.ok(pts.some(([, y]) => y === 1) && pts[0][1] === 0 && pts.at(-1)[1] === 0);
});

await test("drop: the words break out of his panel's edge (start at the breach, land on their spot) and never two at once", () => {
  const from = { dx: -300, dy: 80 };
  const a = SC.wordDrift("drop", 0, { W: 1600, H: 900, from }), b = SC.wordDrift("drop", SC.GRAVITY.wordFall, { W: 1600, H: 900, from });
  assert.ok(Math.abs(a.dx - from.dx) < 1e-9 && Math.abs(a.dy - from.dy) < 1e-9, "born at the breach");
  assert.ok(Math.abs(b.dx) < 1e-9 && Math.abs(b.dy) < 1, "landed on its spot");
  for (const ms of [3000, 4500, 6000, 8000]) for (const pose of [true, false]) {
    const s = SC.dropScore(tlOf("drop", ms), { words: 4, pose, letters: 8 });
    s.menace.slice(1).forEach((t, i) => assert.ok(s.menaceEnd[i] <= t - SC.GRAVITY.wordOut, `${ms}: word ${i} gone before ${t}`));
    assert.ok(s.menaceKinds.every((k, i) => k === (pose ? SC.DROP_KINDS.pose : SC.DROP_KINDS.plain)[i % 2]), `${ms}: alternating kinds ${s.menaceKinds}`);
  }
});

await test("cut-in: the drift never passes the word's room; at 8 s a rumble before the three booms; words never born on another", () => {
  for (const room of [0, 40, 300]) for (const u of [0, 500, 2000, 9000]) {
    const o = SC.wordDrift("cut-in", u, { W: 1600, H: 900, slope: 0.23, room });
    assert.ok(Math.hypot(o.dx, o.dy) <= room + 1e-6, `room ${room} at ${u}: ${Math.hypot(o.dx, o.dy)}`);
  }
  const s = SC.cutInScore(tlOf("cut-in", 8000), { words: 6, pose: true });
  assert.equal(s.menaceKinds[0], "rumble");
  assert.equal(s.menaceKinds.filter((k) => k === "sonicboom").length, 3);
  s.menace.slice(1).forEach((t, i) => assert.ok(s.menaceEnd[i] <= t - 140, `word ${i} gone 140 ms before the next`));
});

await test("smash: a word after the insert at 4.5 s, no word standing on the next, none too short to read", () => {
  for (const pose of [true, false]) {
    const s = SC.smashScore(tlOf("smash", 4500), { words: 4, pose });
    assert.ok(s.inserts.length === 1 && s.menace.some((t) => t > s.inserts[0].t), `a word after the insert ${s.menace}`);
  }
  for (const ms of [3000, 4500, 6000, 8000]) for (const pose of [true, false]) {
    const s = SC.smashScore(tlOf("smash", ms), { words: 4, pose });
    s.menace.forEach((t, i) => assert.ok(s.menaceEnd[i] - t >= SC.HEART.wordMinMs, `${ms}: word ${i} stands ${s.menaceEnd[i] - t}`));
    s.menace.slice(1).forEach((t, i) => assert.ok(s.menaceEnd[i] <= t - SC.HEART.wordOut, `${ms}: word ${i} gone before the next`));
  }
  // the slit's zoom never blows a small picture past 1.6 screen px per picture px (it floors at 1.25)
  assert.equal(SM.closeZoom({ h: 800, sh: 300, kind: "cut" }, 900), 1.25);
  assert.ok(SM.closeZoom({ h: 800, sh: 4000, kind: "cut" }, 900) >= 1.8);
});

await test("page: a left-held view's push keeps a long name's right end on screen (live: NIEZŁOMN cut at 3.7)", async () => {
  const PG = await import("../scripts/spectacle/intro-v-page.mjs");
  const W = 1600, f = PG.leftHeldPush;
  assert.equal(f(1.08, 1, W, 900), 1.08, "a short name: the push as asked");
  const k = f(1.08, 1, W, 1560);
  assert.ok(k < 1.08 && W / (1 * k) >= 1560 - 1e-6, "a long name: the push stops where the name's end stays in");
  assert.equal(f(1.08, 1.1, W, 1700), 1 / 1.1, "a name past the edge: never under a 1:1 view");
  assert.equal(f(1.08, 1, W, 0), 1.08, "no name: unchanged");
});

console.log(failed ? "FAILED" : "OK");
process.exitCode = failed ? 1 : 0;
