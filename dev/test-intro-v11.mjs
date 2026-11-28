// v11 intro pins (dev/intro-variants-v11.md): the moving hold (holdU / glideKeys / breathKeys), drop's dry-brush dust,
// page's caption two-shot and cut-in's unfurl bound. Run: node dev/test-intro-v11.mjs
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
const PG = await import("../scripts/spectacle/intro-v-page.mjs");
const CI = await import("../scripts/spectacle/intro-v-cutin.mjs");

await test("moving hold: the travel goes 0 -> 1, faster out of the hit, and never stops before the exit", () => {
  const a = 1000, b = 4000;
  assert.equal(K.holdU(a, a, b), 0); assert.equal(K.holdU(b, a, b), 1); assert.equal(K.holdU(0, a, b), 0); assert.equal(K.holdU(9e9, a, b), 1);
  let last = -1, v0 = null, vMin = Infinity;
  for (let t = a; t <= b; t += 50) {
    const u = K.holdU(t, a, b);
    assert.ok(u > last, "monotone"); if (last >= 0) { const v = u - last; v0 ??= v; vMin = Math.min(vMin, v); }
    last = u;
  }
  assert.ok(vMin > 0.5 * (50 / (b - a)), `never near still (min speed ${vMin})`);
  assert.ok(v0 > vMin * 1.4, "faster out of the hit than at the exit");
  assert.deepEqual(K.glideKeys(5, 5, () => ""), [], "no hold, no keys");
  const g = K.glideKeys(a, b, (u) => `x${u.toFixed(3)}`, 240);
  assert.equal(g[0].t, a); assert.equal(g.at(-1).t, b); assert.equal(g[0].transform, "x0.000"); assert.equal(g.at(-1).transform, "x1.000");
  assert.ok(g.every((k, i) => !i || k.t - g[i - 1].t <= 240 + 1e-9), "sampled at least every step");
});

await test("breathing: rest at both ends, in and out every half period, the glide share rising", () => {
  const ks = K.breathKeys(1000, 5000, (u, p, t) => ({ u, p, t }), 2000);
  assert.equal(ks[0].t, 1000); assert.equal(ks[0].transform.p, 0); assert.equal(ks.at(-1).t, 5000); assert.equal(ks.at(-1).transform.p, 0);
  const mid = ks.slice(1, -1);
  assert.ok(mid.length >= 2 && mid.every((k, i) => k.transform.p === (i % 2 ? 0 : 1)), "in, out, in ...");
  assert.ok(mid.every((k, i) => !i || k.t - mid[i - 1].t === 1000), "every half period");
  assert.ok(ks.every((k, i) => !i || k.transform.u >= ks[i - 1].transform.u), "the glide only goes on");
  assert.deepEqual(K.breathKeys(10, 10, () => ""), []);
});

await test("drop dust: dry-brush streaks, not blobs: thin, tapered, inside the box, out of his feet to both sides, seeded", () => {
  const w = 800, h = 144, n = 5, ds = DR.dustStrokes(w, h, "seed-a", n);
  assert.equal(ds.length, 2 * n);
  assert.deepEqual(DR.dustStrokes(w, h, "seed-a", n), ds, "every seat draws the same");
  assert.notDeepEqual(DR.dustStrokes(w, h, "seed-b", n), ds);
  const lens = [];
  ds.forEach((d, i) => {
    const nums = d.match(/-?[\d.]+/g).map(Number), xs = nums.filter((_, j) => j % 2 === 0), ys = nums.filter((_, j) => j % 2 === 1);
    assert.ok(xs.every((x) => x >= -0.5 && x <= w + 0.5) && ys.every((y) => y >= -0.5 && y <= h + 0.5), "inside the box");
    const side = i < n ? -1 : 1;
    assert.ok(xs.every((x) => side * (x - w / 2) >= 0), `on its side ${side}`);
    const len = Math.max(...xs) - Math.min(...xs), thick = Math.abs(ys[0] - ys.at(-1));
    assert.ok(len > 6 * thick, `a streak, not an oval (len ${len.toFixed(0)}, root ${thick.toFixed(1)})`);
    // the tip (the curve's end point) is one point: tapered to a hairline
    assert.match(d, /^M [\d.]+ [\d.]+ Q [\d.]+ [\d.]+ [\d.]+ [\d.]+ Q [\d.]+ [\d.]+ [\d.]+ [\d.]+ Z$/);
    lens.push(len);
  });
  assert.ok(Math.max(...lens) > 2 * Math.min(...lens), "irregular lengths (no repeating unit)");
});

await test("page two-shot: the caption's beat shows his head across the gutter and never cuts the name's ribbon", () => {
  for (const [W, H] of [[1600, 900], [1920, 1080], [1280, 720], [2560, 1440]]) {
    const P = IL.pageGeom(W, H, true);
    const g = { kind: "cut", x: 0.5 * W, y: 0.235 * H, w: 0.45 * W, h: H, head: { x: 0.72 * W, y: 0.4 * H }, face: { x: 0.72 * W, y: 0.4 * H } };
    const rb = () => 0.24 * H;
    const v = PG.p3TwoShot(W, H, P, g, rb, 0.39 * W);
    assert.ok(v, `a two-shot at ${W}x${H}`);
    const top = v.cy - H / v.s / 2, right = v.cx + W / v.s / 2, left = v.cx - W / v.s / 2;
    assert.ok(Math.abs(top + H / v.s - H) < 1e-6, "the page's bottom held");
    assert.ok(top >= rb() + 0.012 * H - 1e-6, "under the ribbon");
    assert.ok(top <= g.face.y - 1.35 * 0.085 * g.h + 1e-6, "his head inside");
    assert.ok(right >= g.face.x + 1.5 * 0.085 * g.h - 1e-6, "his face inside the right edge");
    assert.ok(left >= 0 && left <= 0.12 * W + 1e-6 && Math.abs(left - v.x0) < 1e-6, "the caption's column kept");
    assert.ok(v.s >= 1.12 && v.s <= 1.6);
    // a ribbon reaching under his head: no clean shot, the old view stays
    assert.equal(PG.p3TwoShot(W, H, P, g, () => 0.36 * H, 0.39 * W), null);
    // it2: a head high on the page (the cutout face just under the ribbon). v12 (dev/intro-variants-v12.md): the hair is
    // never cropped any more: no clean shot under the ribbon -> null without the name's end, the masthead two-shot with it
    // (dev/test-intro-v12.mjs covers that shot)
    const hi = { ...g, head: { x: 0.727 * W, y: 0.347 * H }, face: { x: 0.727 * W, y: 0.347 * H } }, rh = () => 0.28 * H;
    assert.equal(PG.p3TwoShot(W, H, P, hi, rh, 0.39 * W), null, `no hair-cropping shot for a high head at ${W}x${H}`);
    const u = PG.p3TwoShot(W, H, P, hi, rh, 0.39 * W, { nameR: 0.9 * W });
    assert.ok(u?.mast && Math.abs(u.cy - H / (2 * u.s * 1.035)) < 1e-6, "the masthead shot holds the page's top");
  }
  assert.equal(PG.p3TwoShot(1600, 900, IL.pageGeom(1600, 900, false), { h: 900, head: { x: 1, y: 1 } }, () => 0, 0), null, "no quote, no P3");
});

await test("cut-in unfurl: the name's first letter never left of its rest start (the swallow-tail stays clear)", () => {
  for (const ox of [0, 40, 300, 900]) for (const th of [40, 90, 160]) {
    const d = CI.unfurlShift(ox, th);
    const t = Math.tan((CI.UNFURL_SKEW * Math.PI) / 180);
    // the first letter's left edge, top to foot, under translateX(d) scale(sx, 1) skewX(k) about (ox, 0.6 th)
    for (let y = 0; y <= th; y += th / 10) {
      const x = d + ox + CI.UNFURL * (0 - ox + t * (y - 0.6 * th));
      assert.ok(x >= -1e-9, `ox ${ox} th ${th} y ${y}: ${x}`);
    }
    assert.ok(d >= 0);
  }
});

if (failed) { console.log(`FAILED ${failed}`); process.exitCode = 1; } else console.log("OK");
