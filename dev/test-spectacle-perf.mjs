// Spectacle performance fixes (wave 1 perf review dev/reviews/wave1-perf.md P1, P2, P4, P5), the parts node can check:
// picture headers and decode sizes (P1), the baked VS panel against the old CSS (P2), the impact frame called in the lead
// (P4), canvases released / kept (P5). The live numbers are in the review's appendix. Run from the module folder:
//   node dev/test-spectacle-perf.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { imageSize, decodeSize } from "../scripts/spectacle/image-size.mjs";
import { jpegOrientation, swapsSides } from "../scripts/spectacle/exif-orient.mjs";
import { impactAhead, adoptLayer } from "../scripts/spectacle/impact-ahead.mjs";
import { bakeBudget } from "../scripts/spectacle/bake-budget.mjs";
import { tearPoints, TEAR } from "../scripts/spectacle/vs-layout.mjs";

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}

/* ---------------- P1: header sizes ---------------- */
const bytes = (arr, n = 64) => { const b = new Uint8Array(Math.max(n, arr.length)); b.set(arr); return b; };
const be32 = (v) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const le16 = (v) => [v & 255, (v >>> 8) & 255];
const le24 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255];
const asc = (s) => [...s].map((c) => c.charCodeAt(0));
const png = (w, h) => bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, ...asc("IHDR"), ...be32(w), ...be32(h), 8, 6, 0, 0, 0]);
const webpVp8x = (w, h) => bytes([...asc("RIFF"), 0, 0, 0, 0, ...asc("WEBP"), ...asc("VP8X"), 10, 0, 0, 0, 0x10, 0, 0, 0, ...le24(w - 1), ...le24(h - 1)]);
const webpVp8l = (w, h) => { const v = ((w - 1) & 0x3fff) | (((h - 1) & 0x3fff) << 14); return bytes([...asc("RIFF"), 0, 0, 0, 0, ...asc("WEBP"), ...asc("VP8L"), 0, 0, 0, 0, 0x2f, v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]); };
const webpVp8 = (w, h) => bytes([...asc("RIFF"), 0, 0, 0, 0, ...asc("WEBP"), ...asc("VP8 "), 0, 0, 0, 0, 0, 0, 0, 0x9d, 0x01, 0x2a, ...le16(w), ...le16(h)]);
const gif = (w, h) => bytes([...asc("GIF89a"), ...le16(w), ...le16(h)]);
const jpeg = (w, h) => bytes([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...asc("JFIF"), 0, 1, 1, 0, 0, 1, 0, 1, 0, 0,
  0xff, 0xdb, 0, 4, 0, 0, 0xff, 0xc2, 0, 17, 8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 3]);

await test("P1: picture size from the header (PNG, WebP VP8 / VP8L / VP8X, GIF, JPEG); garbage and short input -> null", () => {
  for (const [name, f] of [["png", png], ["vp8x", webpVp8x], ["vp8l", webpVp8l], ["vp8", webpVp8], ["gif", gif], ["jpeg", jpeg]]) {
    for (const [w, h] of [[941, 1672], [1, 1], [4000, 2250], [1536, 1536]]) assert.deepEqual(imageSize(f(w, h)), { w, h }, `${name} ${w}x${h}`);
  }
  assert.equal(imageSize(new Uint8Array(64)), null);
  assert.equal(imageSize(png(10, 10).subarray(0, 10)), null);
  assert.equal(imageSize(null), null);
  assert.equal(imageSize(bytes([0xff, 0xd8, 0xff, 0xda, 0, 4, 0, 0])), null, "scan data before a frame header");
});

await test("P1: decode size: <= 1.125 x 1536 is kept as it is (no resize: the 941 x 1672 set pictures), larger scaled to 1536", () => {
  assert.deepEqual(decodeSize(941, 1672), { w: 941, h: 1672, resize: false });
  assert.deepEqual(decodeSize(1728, 900), { w: 1728, h: 900, resize: false });
  assert.deepEqual(decodeSize(2000, 3000), { w: 1024, h: 1536, resize: true });
  assert.deepEqual(decodeSize(4096, 2048), { w: 1536, h: 768, resize: true });
  const src = readFileSync(new URL("../scripts/spectacle/player.mjs", import.meta.url), "utf8");
  assert.match(src, /createImageBitmap\(blob, resizeOpts\(decodeSize\(/, "the blob is decoded and scaled in one call");
  assert.doesNotMatch(src.slice(src.indexOf("async function decodeBlob"), src.indexOf("async function decodeImg")), /new Image\(\)/, "the main path has no <img>");
});

/* ---------------- wave 2 T6: EXIF orientation of a JPEG ---------------- */
/** A JPEG with an APP1 Exif block (orientation o, byte order "II" or "MM") before its SOF0 of w x h. */
const exifJpeg = (w, h, o, le = false) => {
  const s16 = (v) => (le ? [v & 255, (v >> 8) & 255] : [(v >> 8) & 255, v & 255]);
  const s32 = (v) => (le ? [v & 255, (v >> 8) & 255, (v >> 16) & 255, (v >>> 24) & 255] : be32(v));
  const tiff = [...(le ? asc("II") : asc("MM")), ...s16(42), ...s32(8), ...s16(2),
    ...s16(0x010f), ...s16(2), ...s32(4), ...asc("Acme"),            // Make, then Orientation (SHORT, 1 value)
    ...s16(0x0112), ...s16(3), ...s32(1), ...s16(o), 0, 0, ...s32(0)];
  const app1 = [...asc("Exif"), 0, 0, ...tiff];
  return bytes([0xff, 0xd8, 0xff, 0xe1, ((app1.length + 2) >> 8) & 255, (app1.length + 2) & 255, ...app1,
    0xff, 0xc0, 0, 17, 8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 3], 200);
};

await test("wave 2 T6: the EXIF Orientation of a JPEG (both byte orders); none / not a JPEG / garbage = 1; 5-8 swap the sides", () => {
  for (const o of [1, 2, 3, 4, 5, 6, 7, 8]) for (const le of [false, true]) assert.equal(jpegOrientation(exifJpeg(4032, 3024, o, le)), o, `o ${o} le ${le}`);
  assert.deepEqual(imageSize(exifJpeg(4032, 3024, 6)), { w: 4032, h: 3024 }, "the header keeps the stored size");
  assert.equal(jpegOrientation(jpeg(4000, 3000)), 1, "JFIF, no EXIF");
  assert.equal(jpegOrientation(png(10, 10)), 1);
  assert.equal(jpegOrientation(exifJpeg(10, 10, 6).subarray(0, 30)), 1, "cut short");
  assert.equal(jpegOrientation(exifJpeg(10, 10, 9)), 1, "out of range");
  assert.equal(jpegOrientation(null), 1);
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8].map(swapsSides), [false, false, false, false, true, true, true, true]);
});

/* ---------------- P2: the baked VS panel ---------------- */
// look-vs.mjs touches DOM APIs only inside functions: a minimal global DOM lets node import it
globalThis.document ??= { createElement: () => ({ style: {}, getContext: () => null }) };
globalThis.DOMMatrix ??= class { scale(k) { this.k = k; return this; } };
const VS = await import("../scripts/spectacle/look-vs.mjs");

/** A recording 2D context: every call and every style set, in order. */
function recorder() {
  const log = [];
  const grad = (kind, args) => { const g = { kind, args, stops: [], addColorStop: (o, c) => g.stops.push([o, c]) }; log.push(["gradient", g]); return g; };
  const x = new Proxy({}, {
    get(_, k) {
      if (k === "log") return log;
      if (k === "createRadialGradient") return (...a) => grad("radial", a);
      if (k === "createLinearGradient") return (...a) => grad("linear", a);
      if (k === "createPattern") return (img, rep) => { const p = { img, rep, setTransform(m) { p.m = m; } }; log.push(["pattern", p]); return p; };
      return (...a) => log.push([k, ...a]);
    },
    set(_, k, v) { log.push(["set", k, v]); return true; }
  });
  return x;
}
const fakeCanvas = () => { const ctx = recorder(); return { width: 0, height: 0, getContext: () => ctx, ctx }; };

await test("P2: panel rays = the old CSS repeating conic (heroes from 3deg, 5 of every 12; foes from -4deg, 4 of every 13)", () => {
  const d = (r) => Math.round((r * 180) / Math.PI * 1000) / 1000 + 90;
  const h = VS.panelRays(VS.panelSpec("heroes", 1920, 1080, 500));
  assert.equal(h.length, 30);
  assert.deepEqual([d(h[0][0]), d(h[0][1]), d(h[1][0])], [3, 8, 15]);
  const f = VS.panelRays(VS.panelSpec("foes", 1920, 1080, 1400));
  assert.equal(f.length, 28, "360 / 13: 27 full periods and one more ray");
  assert.deepEqual([d(f[0][0]), d(f[0][1]), d(f[27][0]), d(f[27][1])], [-4, 0, 347, 351]);
  for (const r of [...h, ...f]) assert.ok(r[1] > r[0]);
});

await test("P2: the panel canvas covers every pixel the side's torn clip can show (any seed, any window)", () => {
  for (const [W, H] of [[1366, 768], [1904, 1065], [2560, 1440], [3840, 1600], [800, 1200]]) {
    for (let s = 0; s < 40; s++) {
      const pts = tearPoints(W, H, `seed${s}`);
      const hs = VS.panelSpec("heroes", W, H, W * 0.25), fs = VS.panelSpec("foes", W, H, W * 0.75);
      assert.equal(hs.x0, 0); assert.equal(fs.x1, W);
      for (const p of pts) { assert.ok(p.x <= hs.x1, `heroes ${W}x${H} ${s}: ${p.x} > ${hs.x1}`); assert.ok(p.x >= fs.x0, `foes ${W}x${H} ${s}`); }
      assert.ok(hs.x1 < W * 0.62 && fs.x0 > W * 0.38, "about half the window each, not two full windows");
    }
  }
  assert.ok(TEAR.jag > 0);
});

await test("P2: the panel paints the old CSS picture: base, rays, dots (stop share of the tile's half diagonal, from 0 0), vignette 18 % -> 78 %", () => {
  for (const side of ["heroes", "foes"]) {
    const spec = VS.panelSpec(side, 1904, 1065, 600, 1);
    const pitch = Math.max(7, 1065 * 0.011);
    assert.equal(spec.pitch, pitch); assert.equal(spec.fy, 1065 * 0.3);
    const x = recorder();
    for (let l = 0; l < 3; l++) VS.paintPanel(x, spec, l, () => fakeCanvas());
    const log = x.log;
    const fills = log.filter((e) => e[0] === "set" && e[1] === "fillStyle").map((e) => e[2]);
    assert.equal(fills[0], spec.base); assert.equal(fills[1], spec.rayC);
    assert.equal(log.filter((e) => e[0] === "arc").length, VS.panelRays(spec).length, "one wedge per ray");
    const pat = log.find((e) => e[0] === "pattern")[1];
    assert.equal(pat.rep, "repeat");
    const tileCtx = pat.img.ctx;
    const dots = tileCtx.log.filter((e) => e[0] === "arc");
    assert.equal(dots.length, 16);
    const n = pat.img.width || Math.round(pitch * 4), tp = n / 4;
    assert.ok(Math.abs(dots[0][3] - tp * Math.SQRT1_2 * VS.PANEL[side].dot) < 1e-9);
    assert.ok(Math.abs(pat.m.k - pitch / tp) < 1e-9, "tile scaled to the exact pitch");
    assert.ok(VS.PANEL[side].dot > (side === "heroes" ? 0.3 : 0.26) && VS.PANEL[side].dot < (side === "heroes" ? 0.33 : 0.29), "between the CSS stops");
    const g = log.find((e) => e[0] === "gradient" && e[1].kind === "radial")[1];
    const far = Math.max(Math.hypot(600, spec.fy), Math.hypot(1904 - 600, spec.fy), Math.hypot(600, 1065 - spec.fy), Math.hypot(1904 - 600, 1065 - spec.fy));
    assert.deepEqual(g.args, [600, spec.fy, 0, 600, spec.fy, far], "farthest corner of the window, like CSS");
    assert.deepEqual(g.stops.map((q) => q[0]), [0, 0.18, 0.78, 1]);
    assert.equal(g.stops[2][1], `rgba(0,0,0,${VS.PANEL[side].vig})`);
    const tr = log.filter((e) => e[0] === "setTransform");
    assert.deepEqual(tr[0].slice(1), [1, 0, 0, 1, -spec.x0, 0], "window x 0 = the CSS box's 0");
  }
  const css = readFileSync(new URL("../styles/spectacle.css", import.meta.url), "utf8");
  const bgRules = css.split("}").filter((r) => /\.mth-vs-bg\s*\{/.test(r) || /\.mth-vs-foes \.mth-vs-bg/.test(r));
  assert.equal(bgRules.length, 0, "no CSS gradient rule for the VS panel any more");
  assert.doesNotMatch(css, /repeating-conic-gradient/);
});

/* ---------------- P4: the impact called in the lead ---------------- */
function fakeImpact() {
  const calls = [];
  return { calls, play(spec) { const h = { spec, alive: true, stopped: 0, stop() { h.stopped++; h.alive = false; } }; calls.push(h); return h; } };
}
const layer = () => { const kids = []; const l = { kids, removed: 0, get firstChild() { return kids[0] ?? null; }, append: (c) => kids.push(c), remove() { l.removed++; } }; return l; };

await test("P4: the early impact is adopted by its own mount only when window, place and blow instant match", () => {
  const A = impactAhead({ makeLayer: layer, slack: 6 }), I = fakeImpact();
  const h = A.call("s1", I, { kind: "hit", subject: { x: 1, y: 2, w: 3, h: 4 } }, { key: "k", blowAt: 5000 });
  assert.equal(I.calls.length, 1); assert.equal(h.spec.blowAt, 5000); assert.ok(h.spec.parent, "into a layer of its own");
  assert.equal(A.call("s1", I, {}, { key: "k", blowAt: 5000 }), h, "a re-delivered setting does not call it twice");
  assert.equal(I.calls.length, 1);
  assert.equal(A.take("other", "k", 5000), null, "another show's mount");
  const got = A.take("s1", "k", 5004);
  assert.equal(got.handle, h); assert.equal(h.stopped, 0);
  assert.equal(A.pending(), null);
  for (const [key, blow] of [["k2", 5000], ["k", 5010]]) {   // a moved place / a start moved past the slack: stopped, the mount plays fresh
    const A2 = impactAhead({ makeLayer: layer }), h2 = A2.call("s", I, {}, { key: "k", blowAt: 5000 });
    assert.equal(A2.take("s", key, blow), null); assert.equal(h2.stopped, 1);
  }
});

await test("P4: a show that ends before its mount drops its early impact; a newer show replaces an older early call", () => {
  const A = impactAhead({ makeLayer: layer }), I = fakeImpact();
  const h1 = A.call("a", I, {}, { key: "k", blowAt: 1 });
  A.drop("x"); assert.equal(h1.stopped, 0, "another show's release leaves it");
  const h2 = A.call("b", I, {}, { key: "k", blowAt: 2 });
  assert.equal(h1.stopped, 1, "replaced by the newer show"); assert.equal(A.pending().showId, "b");
  A.drop("b"); assert.equal(h2.stopped, 1); assert.equal(A.pending(), null);
  assert.equal(A.call(null, I, {}, { key: "k", blowAt: 3 }), null, "no show id: nothing called");
  const dead = { play: () => ({ alive: false, stop() {} }) };
  assert.equal(A.call("c", dead, {}, { key: "k", blowAt: 3 }), null, "a refused call (busy / off) is not kept");
  const from = layer(), into = layer(); from.append("w1"); from.kids.shift = Array.prototype.shift; into.kids.length = 0;
  const f2 = { kids: ["w1", "w2"], get firstChild() { return this.kids[0] ?? null; } };
  const into2 = { kids: [], append(c) { f2.kids.shift(); this.kids.push(c); } };
  adoptLayer(f2, into2); assert.deepEqual(into2.kids, ["w1", "w2"]);
  void from; void into;
});

await test("P4: the looks call the same impact spec in prepare and at the mount; the mount reuses the measured contact", () => {
  const vs = readFileSync(new URL("../scripts/spectacle/look-vs.mjs", import.meta.url), "utf8");
  const intro = ["look-intro.mjs", "intro-kit.mjs"].map((f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8")).join("\n");
  assert.match(vs, /ahead\.call\(showId, I, \{ \.\.\.vsImpact\(seed, I, payload, W, H, \(u\) => got\.get\(u\) \?\? null\), subject: vsAnchor\(place\) \}/);
  assert.match(vs, /I\.play\(\{ \.\.\.vsImpact\(seed, I, ctx\.payload, W, H, \(u\) => picOf\(ctx, u\)\), subject: anchor, parent: fx, blowAt: startPage \+ C \}\)/);
  // v2: each variant its own impact (V.impact, else the house one), round the same anchor box (hitBox) in prepare and mount
  // v7: the same impact colours (impactColors of the variant, palette and the figure's tones) in prepare and at the mount
  // v10 (critique A3): the struck FIGURE is the subject (the same stand-in, made by prepare and reused by the mount; the
  // anchor box when there is no cut-out); the key stays the anchor box
  // intro-perf v10: the spec is built in prepare's idle slots (the stand-in, LETR's warmFor) and the timed call only plays it
  assert.match(intro, /const spec = \{ \.\.\.hitSpec\(String\(showId\), V\.impact \?\? HIT_HOUSE, impactColors\(V\.id, pal, figureTones\(pic\)\), I\), \.\.\.struckBy\(fig, box\) \}/);
  assert.match(intro, /I\.warmFor\?\.\(spec\)/);
  assert.match(intro, /ahead\.call\(showId, I, spec, \{ key: hitKey\(W, H, box\), blowAt: startPage \+ tl\.clashMs \}\)/);
  assert.match(intro, /titleHit\(ctx, fx, hitBox\(V, comp, g, lay\.titleBox, W, H\), seed, W, H, V\.impact \?\? HIT_HOUSE, impactColors\(V\.id, pal, figureTones\(pic\)\), struck\(seed, pic, V, g, W, H, comp, pal, ctx\.letters\?\.impact\)\)/);
  assert.match(intro, /I\.play\(\{ \.\.\.hitSpec\(seed, impact, colors, I\), \.\.\.struckBy\(subject, anchor\), parent: fx, blowAt: startPage \+ tl\.clashMs \}\)/);
  // the palette: the same separation in prepare and at the mount (the surface keys match)
  assert.equal((intro.match(/separatePanel\(introPalette\(/g) ?? []).length, 2);
  assert.match(vs, /const contact = contactOf\(L, opts\)/);
  assert.match(vs, /contactOf\(L, vsWordOpts\(place, seed, tl, reduced\)\)/, "prepare measures the word with the mount's options");
  const player = readFileSync(new URL("../scripts/spectacle/player.mjs", import.meta.url), "utf8");
  assert.match(player, /lookOf\(run\.show\.kind\)\?\.release\?\.\(run\.show\.id\)/, "finish releases what prepare made");
});

await test("P4: vsPlace = the place the mount used before (names: the gutter's middle; strips: between the rows / on the gutter)", () => {
  const card = (n) => ({ name: `c${n}`, img: "", count: 1 });
  const p = VS.vsPlace({ sides: { heroes: [card(1)], foes: [card(2)] }, more: {} }, 1904, 1065, true);
  assert.equal(p.midY, 1065 * 0.5); assert.equal(p.size, Math.max(90, Math.min(1904 * 0.2, 1065 * 0.24)));
  const r = VS.vsPlace({ sides: { heroes: [card(1)], foes: [card(2)] }, more: {} }, 1904, 1065, false);
  assert.equal(r.midX, 1904 / 2); assert.equal(r.size, Math.max(80, Math.min(1904 * 0.15, 1065 * 0.2)));
  const c = VS.vsPlace({ sides: { heroes: [1, 2, 3].map(card), foes: [4, 5, 6].map(card) }, more: {} }, 1904, 1065, false);
  assert.equal(c.midY, 1065 * 0.5); assert.equal(c.size, Math.max(90, Math.min(1904 * 0.18, 1065 * 0.22)));
});

/* ---------------- P5: canvases ---------------- */
await test("P5: an evicted canvas that is on screen is not shrunk (the looks show the cached canvas itself)", () => {
  const B = bakeBudget({ maxBytes: 2 * 100 * 100 * 4, perMap: 4 });
  const m = new Map();
  const shown = { width: 100, height: 100, isConnected: true }, idle = { width: 100, height: 100, isConnected: false };
  B.put(m, "shown", shown); B.put(m, "idle", idle); B.put(m, "c", { width: 100, height: 100 }); B.put(m, "d", { width: 100, height: 100 });
  assert.equal(m.has("shown"), false, "it left the budget"); assert.equal(shown.width, 100, "but keeps its pixels while shown");
  assert.equal(m.has("idle"), false); assert.equal(idle.width, 0, "an idle one is released");
  assert.ok(B.stats().bytes <= 2 * 100 * 100 * 4);
  VS.drop(idle, { width: 5, height: 5 }); assert.equal(idle.width, 0);
});

await test("P4: a released show refuses its later timed early call", () => {
  const A = impactAhead({ makeLayer: () => ({ remove() {}, firstChild: null }) });
  let plays = 0; const I = { play: () => (plays++, { alive: true, stop() {} }) };
  A.drop("s1");   // its finish ran (skipped / replaced) before the timer
  assert.equal(A.call("s1", I, {}, { key: "k", blowAt: 10 }), null);
  assert.equal(plays, 0);
  assert.ok(A.call("s2", I, {}, { key: "k", blowAt: 10 }));
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
