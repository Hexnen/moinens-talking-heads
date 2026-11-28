// Lead LETR pins (dev/intro-perf-lead-letr.md): one stand-in per picture and crop serves every box (the key holds no
// place), a picture named by its url keeps its key across decodes, the stand-in warm-up picks unique pictures in order,
// and look-intro names the pictures and moves the stand-in to its box before the early call. Run: node dev/test-intro-lead-letr.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
const K = await import("../scripts/spectacle/intro-kit.mjs");
const SW = await import("../scripts/spectacle/stand-warm.mjs");
const src = (f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8");

const crop = { sx: 12, sy: 3, sw: 980, sh: 1500 };
const box = (x, y, h) => ({ kind: "cut", ...crop, x, y, w: (h * crop.sw) / crop.sh, h });

await test("standKey: the same picture and crop give one key at every place and window size (aspect kept)", () => {
  const pic = { bitmap: {} };
  const keys = new Set([box(0, 0, 900), box(310.4, -20, 1080 * 1.12), box(-40, 12, 720 * 0.95), box(800, 100, 1440 * 1.1), box(5, 5, 300)].map((g) => K.standKey(pic, g)));
  assert.equal(keys.size, 1);
});
await test("standKey: another crop, another canvas size or another picture is another key", () => {
  const pic = { bitmap: {} }, other = { bitmap: {} };
  const k0 = K.standKey(pic, box(0, 0, 900));
  assert.notEqual(K.standKey(pic, { ...box(0, 0, 900), sx: 40 }), k0);
  assert.notEqual(K.standKey(pic, { ...box(0, 0, 900), w: 900 }), k0);           // another aspect: another pixel size
  assert.notEqual(K.standKey(pic, box(0, 0, 200)), k0);                          // a box under 256 px: its own size
  assert.notEqual(K.standKey(other, box(0, 0, 900)), k0);
});
await test("nameBitmap: two decodes of one file share the key; an unnamed bitmap keeps its own", () => {
  const a = { bitmap: {} }, b = { bitmap: {} }, c = { bitmap: {} };
  K.nameBitmap(a, "poses/x.png"); K.nameBitmap(b, "poses/x.png");
  assert.equal(K.standKey(a, box(0, 0, 900)), K.standKey(b, box(10, 0, 1000)));
  assert.notEqual(K.standKey(c, box(0, 0, 900)), K.standKey(a, box(0, 0, 900)));
  K.nameBitmap(null, "y"); K.nameBitmap({ bitmap: {} }, "");                       // no throw
});
await test("warmList: pose before portrait, unique, no svg, nothing done, capped", () => {
  const c = [{ pose: "p1.png", img: "i1.png" }, { pose: "", img: "i2.png" }, { pose: "p1.png", img: "i3.png" }, { pose: "", img: "a.svg" }, { pose: "", img: "" }, { pose: "p4.png" }];
  assert.deepEqual(SW.warmList(c), ["p1.png", "i2.png", "p4.png"]);
  assert.deepEqual(SW.warmList(c, new Set(["p1.png"])), ["i2.png", "p4.png"]);
  assert.deepEqual(SW.warmList(c, new Set(), 2), ["p1.png", "i2.png"]);
  assert.deepEqual(SW.warmList(c, new Set(["a", "b"]), 3), ["p1.png"]);
});
await test("candidateOrder: scene poses, then actor poses, then scene portraits; a crowd of tokens never pushes a pose out", () => {
  const crowd = Array.from({ length: 40 }, (_, i) => ({ pose: "", img: `tok${i % 5}.png` }));
  const order = SW.candidateOrder([...crowd, { pose: "scene.png", img: "s.png" }], [{ pose: "pc.png", img: "a.png" }, { pose: "", img: "x.png" }]);
  assert.deepEqual(order.slice(0, 2).map((c) => c.pose), ["scene.png", "pc.png"]);
  assert.deepEqual(SW.warmList(order, new Set(), 4), ["scene.png", "pc.png", "tok0.png", "tok1.png"]);
  assert.ok(!SW.warmList(order).includes("x.png"));
});
await test("look-intro names its pictures and puts the stand-in at this show's box before the early call", () => {
  const s = src("look-intro.mjs");
  assert.match(s, /nameBitmap\(posePic, payload\.pose\); if \(!posePic\) nameBitmap\(pic, payload\.img\);/);
  assert.match(s, /nameBitmap\(posePic, p\.pose\); if \(!posePic\) nameBitmap\(pic, p\.img\);/);
  assert.match(s, /if \(spec\.subject !== box\) standAt\(spec\.subject, V\.standGeom \? V\.standGeom\(g, W, H, comp\) : g\);\s*\/\/[^\n]*\n\s*ahead\.call\(showId, I, spec/);
  assert.match(src("index.mjs"), /warmAfterLoad\(\)\.finally\(\(\) => \{ warmStands\(\);/);
});

await test("stand-warm waits for LETR's queued pieces before the next piece and stays off a show and 1.5 s after it", () => {
  const s = src("stand-warm.mjs");
  assert.match(s, /const before = letrDone\(I\);[\s\S]*I\.warmFor\?\.\([\s\S]*await letrDrained\(I, before \+ n\);\s*if \(busy\(\)\) return;/);
  assert.match(s, /const AFTER_MS = 1500;/);
  assert.match(s, /if \(showing\(\) \|\| busyMs\(\) > 0\) \{ busyAt = performance\.now\(\); return true; \} return performance\.now\(\) - busyAt < AFTER_MS;/);
  assert.match(s, /\.then\(\(r\) => \{ running = null;/);          // a pass that ends before its first await does not stay "running"
});

console.log(failed ? `\n${failed} failed` : "\nall passed");
process.exit(failed ? 1 : 0);
