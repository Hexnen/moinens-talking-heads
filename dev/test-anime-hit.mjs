// The hand-drawn hit (scripts/spectacle/anime-hit.mjs, dev/impact-anime.md): an older engine, none, a calm seat get exactly
// the old frames; the drawn cut is as long as the looks' hit-stop; the wave starts, dies and cleans up; stand-ins for a cut-out,
// a framed portrait and no picture; the clash's figures. Run: node dev/test-anime-hit.mjs
import assert from "node:assert/strict";

let failed = 0, made = 0;
async function test(name, fn) { try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); } }
/* a page just big enough */
class El {
  constructor(tag) { this.tag = tag; this.style = {}; this.kids = []; this.at = {}; this.width = this.height = 300; this.isConnected = true; this.drawn = []; }
  setAttribute(k, v) { this.at[k] = v; }
  append(...c) { for (const k of c) { k.up = this; this.kids.push(k); } }
  get firstChild() { return this.kids[0] ?? null; }
  remove() { this.isConnected = false; if (this.up) this.up.kids = this.up.kids.filter((k) => k !== this); }
  getContext() { return { drawImage: (...a) => this.drawn.push(a), createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }; }
  toDataURL() { return "data:image/png;base64,"; }
}
globalThis.document = { body: new El("body"), createElement: (t) => new El(t), createElementNS: (_n, t) => new El(t) };
globalThis.ImageData = class { constructor(w, h) { made++; this.data = new Uint8ClampedArray(w * h * 4); } };
globalThis.requestAnimationFrame = (f) => setTimeout(f, 4); globalThis.cancelAnimationFrame = clearTimeout;

const A = await import("../scripts/spectacle/anime-hit.mjs");
const S = await import("../scripts/spectacle/stand-in.mjs");
const K = await import("../scripts/spectacle/intro-kit.mjs");
const V = await import("../scripts/spectacle/look-vs.mjs");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const NEW = { can: { above: true }, card: "ready", seatMode: () => "full" };
const drawnHandle = { plan: { frames: [{ type: "flare" }] } }, oldHandle = { plan: { frames: [{ type: "slam" }] } };

await test("drawn only with an engine that can, its card ready, a full seat; never throws", () => {
  assert.equal(A.drawnOn(NEW), true);
  for (const I of [null, undefined, {}, { ...NEW, can: undefined }, { ...NEW, card: "off" }, { ...NEW, card: "compiling" }, { ...NEW, seatMode: () => "calm" }, { ...NEW, seatMode: undefined }, { ...NEW, seatMode() { throw new Error("x"); } }]) assert.equal(A.drawnOn(I), false);
  assert.equal(A.drawnSoon({ ...NEW, card: "compiling" }), true);
  for (const I of [null, {}, { card: "compiling" }, NEW, { ...NEW, card: "off" }]) assert.equal(A.drawnSoon(I), false);
});
await test("the wave's pictures: made ahead in short steps, only for the drawn cut, stoppable, kept", async () => {
  await A.aheadWave(null); await A.aheadWave({ ...NEW, card: "off" }); assert.equal(made, 0);
  let n = 0; await A.aheadWave(NEW, () => ++n > 3); assert.equal(n, 4); assert.equal(made, 1, "half done, kept");
  n = 0; await A.aheadWave(NEW, () => { n++; return false; }); assert.equal(made, 1); assert.ok(n >= 2 && n < 12);
  n = 0; await A.aheadWave(NEW, () => { n++; return false; }); assert.equal(n, 1, "nothing left to do");
});
await test("without it the intro's call is the one it always was", () => {
  const old = K.hitSpec("s", K.HIT_HOUSE, null);
  for (const I of [null, {}, { ...NEW, card: "off" }, { ...NEW, seatMode: () => "calm" }]) assert.deepEqual(K.hitSpec("s", K.HIT_HOUSE, null, I), old);
  assert.deepEqual(old.frames.map((f) => f.type), ["slam", "shadow", "lines"]);
  assert.ok(!("above" in old) && !("detail" in old));
});
await test("the drawn cuts: four ticks (the looks' hit-stop), over the show, no hit-stop or punch of LETR's own", () => {
  for (const s of [K.hitSpec("s", undefined, null, NEW), A.drawnClash("v")]) {
    assert.ok(s.above && s.detail === A.DETAIL && s.hitstop === false && s.punch === false);
    assert.equal(s.frames.reduce((n, f) => n + f.ticks, 0), 4);
  }
  for (const c of [A.HIT_CUT, A.CLASH_CUT]) assert.ok(Math.abs(A.cutMs(c) - 4000 / 24) < 1e-9);
});
await test("the wave: from nothing to nothing, runs outward, never bends past its own ring", () => {
  assert.equal(A.waveAt(-1, 1600, 900), null); assert.equal(A.waveAt(A.WAVE.ms, 1600, 900), null); assert.equal(A.waveAt(NaN, 1600, 900), null);
  let r = 0; for (let t = 0; t < A.WAVE.ms; t += 10) { const w = A.waveAt(t, 1600, 900); assert.ok(w.r >= r && w.a >= 0 && w.a <= w.r * 0.25 && w.half > w.r); r = w.r; }
  assert.ok(A.waveAt(A.WAVE.ms - 1, 1600, 900).a < 1, "dies before it is taken off");
  assert.ok(Math.abs(A.ringAt(0)) < 0.01 && Math.abs(A.ringAt(1)) < 0.01);
  for (let q = 0; q <= 1; q += 0.01) assert.ok(Math.abs(A.ringAt(q)) <= 1);
});
await test("bendShow: on only while the wave runs, gone afterwards, stopped at once, nothing without the drawn cut", async () => {
  const root = new El("div"), cam = new El("div"), o = (hit, from) => ({ at: { x: 800, y: 450 }, W: 1600, H: 900, from, hit });
  A.bendShow(root, [cam], o(oldHandle, performance.now())); A.bendShow(root, [cam], o(null, performance.now())); A.bendShow(root, [cam], o(drawnHandle, performance.now() - 5000));
  assert.equal(root.kids.length, 0, "an older cut, none, a late joiner: no filter");
  A.bendShow(root, [cam], o(drawnHandle, performance.now() + 60));
  assert.equal(root.kids.length, 1); assert.ok(!cam.style.filter);
  await wait(160); assert.match(cam.style.filter, /^url\(#mth-bend-/);
  await wait(A.WAVE.ms + 120); assert.equal(cam.style.filter, ""); assert.equal(root.kids.length, 0);
  const b = A.bendShow(root, [cam], o(drawnHandle, performance.now() - 5)); await wait(70); assert.ok(cam.style.filter);
  b.stop(); b.stop(); assert.equal(cam.style.filter, ""); assert.equal(root.kids.length, 0);
});
const crop = { sx: 0, sy: 0, sw: 600, sh: 900, x: 100, y: 0, w: 600, h: 900 };
await test("stand-ins: the old size and rules without `big`; `big`: finer, a framed portrait, a drawn one", () => {
  const pic = { bitmap: {}, w: 600, h: 900 };
  const a = S.standIn("x", pic, { ...crop, kind: "cut" }), b = S.standIn("x", pic, { ...crop, kind: "cut" }, { big: true });
  assert.equal(a.height, 256); assert.equal(b.height, 640); assert.notEqual(a, b); assert.ok(!b.mthPanel);
  assert.equal(S.standIn("x", pic, { ...crop, kind: "frame" }), null);
  assert.equal(S.standIn("x", null, { ...crop, kind: "sil" }), null);
  assert.equal(S.standIn("x", { bitmap: {} }, { ...crop, kind: "frame" }, { big: true }).mthPanel, true);
  assert.equal(S.standIn("x", null, { ...crop, kind: "sil" }, { big: true }), null, "nothing to draw it with");
  const paint = (w, h) => Object.assign(new El("canvas"), { width: w, height: h }), one = S.standIn("x", null, { ...crop, kind: "sil", paint, paintKey: "k" }, { big: true });
  assert.ok(one && one === S.standIn("y", null, { ...crop, x: 5, kind: "sil", paint, paintKey: "k" }, { big: true }), "kept by its key");
  assert.notEqual(S.standKey(pic, { ...crop, slot: 2 }), S.standKey(pic, crop));
});
await test("whom it strikes: the figure; a framed portrait is hit where a face is and stays flat; else the anchor", () => {
  const box = { x: 1, y: 2, w: 3, h: 4 }, fig = new El("canvas"), pan = Object.assign(new El("canvas"), { mthPanel: true, style: { left: "100px", top: "0px", width: "600px", height: "900px" } });
  assert.deepEqual(K.struckBy(null, box), { subject: box }); assert.deepEqual(K.struckBy(fig, box), { subject: fig });
  const p = K.struckBy(pan, box); assert.deepEqual(p.also, [pan]);
  assert.ok(p.subject.x > 100 && p.subject.x + p.subject.w < 700 && p.subject.y > 0 && p.subject.y + p.subject.h < 600);
});
await test("the clash's figures: leads first, side by side, at most eight, a picture still loading left out, none = a silhouette", () => {
  const card = (name, img = "") => ({ name, img, color: "" });
  const pay = (h, f) => ({ names: true, sides: { heroes: h, foes: f }, more: { heroes: 0, foes: 0 } });
  const two = V.clashFigures(pay([card("a")], [card("b")]), 1600, 900, () => null);
  assert.equal(two.length, 2); assert.ok(two[0].g.x + two[0].g.w / 2 < 800 && two[1].g.x + two[1].g.w / 2 > 800); assert.ok(two.every((q) => q.g.paint && q.g.paintKey));
  assert.equal(V.clashFigures(pay([card("a", "a.png")], [card("b")]), 1600, 900, () => null).length, 1);
  const many = Array.from({ length: 9 }, (_, i) => card(`c${i}`));
  const all = V.clashFigures(pay(many, many), 1600, 900, () => null); assert.ok(all.length > 2 && all.length <= V.CLASH_FIGS);
  const eyes = V.clashFigures({ ...pay([card("a")], [card("b"), card("c")]), names: false }, 1600, 900, () => null);
  assert.equal(eyes.length, 3); assert.ok(eyes.every((q) => q.g.kind === "band" && q.g.w > q.g.h));
});
await test("the clash's stand-ins are made one per idle slot before the call, which then finds them; stoppable", async () => {
  const card = (name, img) => ({ name, img, color: "" }), pics = Object.fromEntries(["w.png", "x.png", "y.png"].map((u) => [u, { bitmap: { u }, w: 600, h: 900 }]));
  const pay = { names: true, sides: { heroes: [card("a", "w.png")], foes: [card("b", "x.png"), card("c", "y.png")] }, more: { heroes: 0, foes: 0 } }, pic = (u) => pics[u];
  const kept = () => V.clashFigures(pay, 1600, 900, pic).filter((q) => S.hasStand(q.pic, q.g, true)).length;
  let n = 0; await V.aheadFigures(pay, 1600, 900, pic, () => ++n > 1); assert.equal(kept(), 1);
  n = 0; await V.aheadFigures(pay, 1600, 900, pic, () => { n++; return false; }); assert.equal(kept(), 3); assert.equal(n, 4);
});
console.log(failed ? `${failed} FAILED` : "OK"); process.exit(failed ? 1 : 0);
