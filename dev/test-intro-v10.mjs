// v10 intro pins (dev/intro-variants-v10.md, critique dev/intro-critique-impeccable.md A1-A7 + the drop redesign): the new
// pure logic: the shared impact grammar, the contact keys, the accent as an ink of the own hue, the panel's separation from
// the figure, the drop's dust plumes. Run: node dev/test-intro-v10.mjs
import assert from "node:assert/strict";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.style = {}; this.dataset = {}; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  append(...c) { this.children.push(...c); }
}
globalThis.document ??= { createElementNS: (_, t) => new El(t), createElement: (t) => new El(t) };

const K = await import("../scripts/spectacle/intro-kit.mjs");
const IL = await import("../scripts/spectacle/intro-layout.mjs");
const DR = await import("../scripts/spectacle/intro-v-drop.mjs");

await test("impact grammar: slam, the figure's shadow frame, lines (no puff residue); two flash drawings; LETR's own hit-stop / punch / figures off", () => {
  assert.deepEqual(K.IMPACT.frames.map((f) => f.type), ["slam", "shadow", "lines"], "no residue (its puffs read as pebbles)");
  const s = K.hitSpec("x", K.impactAlong(-13), ["#112233", "#445566"]);
  assert.equal(s.dir, -13); assert.deepEqual(s.colors, ["#112233", "#445566"]);
  assert.equal(s.hitstop, false); assert.equal(s.punch, false); assert.equal(s.figures, false);
  assert.equal(K.hitSpec("x", K.impactAlong(null)).dir, undefined, "radial without a direction");
  assert.notEqual(s.frames, K.IMPACT.frames, "a copy: LETR may not touch the shared frames");
  // the hit-stop covers the two flash drawings (1 + 2 ticks at 24 fps) and a frame of the scene
  const flash = K.IMPACT.frames.filter((f) => ["slam", "shadow"].includes(f.type)).reduce((n, f) => n + f.ticks, 0);
  assert.ok(K.HITSTOP >= flash * (1000 / 24) && K.HITSTOP <= 250, `hit-stop ${K.HITSTOP} vs ${flash} ticks`);
});

await test("contact keys: squashed at C, HELD through the hit-stop, past its shape, settled; in time order", () => {
  const k = K.contactKeys(1000, { pre: "translateY(2px)" });
  assert.deepEqual(k.map((x) => x.t), [1000, 1000 + K.HITSTOP, 1000 + K.HITSTOP + 105, 1000 + K.HITSTOP + 300]);
  assert.equal(k[0].transform, k[1].transform, "held");
  assert.match(k[0].transform, /^translateY\(2px\) scale\(1\.08, 0\.9\)$/);
  assert.equal(k.at(-1).transform, "translateY(2px) scale(1, 1)");
  assert.equal(k[0].easing, "steps(1, end)", "the contact is a cut, not a tween");
});

await test("accent: the own hue as an INK: reds deep (never salmon or pink), pink turned out, the rest kept; the panel keeps its hue", () => {
  for (const c of ["#c0202a", "#e03030", "#ff4060", "#ff8080", "#d060c0", "#c8102e"]) {
    const a = IL.inkAccent(c), [r, g, b] = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
    assert.ok(!IL.isPink(a), `${c} -> ${a} not pink`);
    assert.ok(IL.luminance(a) < 0.2, `${c} -> ${a} deep (no salmon)`);
    assert.ok(r > g && r > b || IL.oklchOf(a).h > 200, `${c} -> ${a} its own family`);
  }
  for (const c of ["#2a8a3a", "#3060c0", "#e8c020"]) assert.equal(IL.inkAccent(c), c, `${c} kept`);
  const p = IL.introPalette("#c8102e", "");
  assert.ok(!IL.isPink(p.accent) && IL.luminance(p.accent) < 0.2, `the palette's accent ${p.accent}`);
  assert.ok(IL.oklchOf(p.base).h < 40 || IL.oklchOf(p.base).h > 340, `the panel stays red ${p.base}`);
});

await test("separation: a panel near the figure's colours drops in value and saturation (same hue) until it clears; a far one is kept", () => {
  const red = IL.introPalette("#c8102e", ""), tones = ["#5a1a20", "#c02030", "#e8c8a0"];
  assert.ok(Math.min(...[red.base, red.ray].flatMap((c) => tones.map((t) => IL.labDist(c, t)))) < IL.SEPARATE_NEAR, "the case: a red hero on his maroon");
  const s = IL.separatePanel(red, tones);
  assert.ok(s.sep >= 1 && s !== red, "separated");
  assert.ok(IL.luminance(s.base) < IL.luminance(red.base) && IL.luminance(s.ray) < IL.luminance(red.ray), "darker");
  const hue = (c) => IL.oklchOf(c).h, dh = (a, b) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  assert.ok(dh(hue(s.ray), hue(red.ray)) < 25, `same hue ${hue(s.ray)} vs ${hue(red.ray)}`);
  assert.equal(s.accent, red.accent, "the accent kept");
  const green = IL.introPalette("#2a8a3a", "");
  assert.equal(IL.separatePanel(green, tones), green, "far: kept as it is");
  assert.equal(IL.separatePanel(red, []), red, "no tones: kept");
  assert.deepEqual(IL.separatePanel(red, tones), s, "pure: the same in prepare and at the mount");
});

await test("smear (A1): no repeating unit: one falloff band and three keylines whatever the edge length", () => {
  for (const len of [100, 1600, 4000]) {
    const g = K.smearGeom([0, 0], [len, 0], [0, 1], { reach: 80 });
    assert.equal(g.band.length, 4); assert.equal(g.lines.length, 3);
  }
});

await test("drop dust: two plumes thrown out of the contact, inside their box, one to each side", () => {
  const w = 800, h = 140, p = DR.dustPlumes(w, h);
  for (const [d, s] of [[p.left, -1], [p.right, 1]]) {
    const nums = d.match(/-?[\d.]+/g).map(Number), xs = nums.filter((_, i) => i % 2 === 0), ys = nums.filter((_, i) => i % 2 === 1);
    assert.ok(xs.every((x) => x >= -0.5 && x <= w + 0.5) && ys.every((y) => y >= -0.5 && y <= h + 0.5), "inside the box");
    assert.ok(xs.every((x) => s * (x - w / 2) >= 0), `on its side ${s}`);
    assert.match(d, /Z$/);
  }
});

await test("drop composition: the floor, the slab and the name sizes hold together", () => {
  const d = IL.introComposition("drop", 1600, 900);
  assert.ok(IL.DROP.slab > IL.DROP.floor && IL.DROP.slab < 1, "the slab under the floor line");
  assert.equal(d.floorY, IL.DROP.floor);
  assert.ok(Math.abs(d.hit({ x: 700, w: 200 }).x - 800) < 1e-9 && d.hit({ x: 0, w: 0 }).y === IL.DROP.floor * 900, "the blow at his feet on the floor");
  assert.ok(d.menace().bottom < IL.DROP.floor * 900, "the words above the floor");
});

if (failed) { console.log(`FAILED ${failed}`); process.exitCode = 1; } else console.log("OK");
