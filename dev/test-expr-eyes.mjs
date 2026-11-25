// VS manual eye frame (art.vsEyes, the workshop's "ręczna ramka oczu"), the pure parts: cleaning, the drag / move / wheel
// maths (always 4 : 1, always inside the picture), the suggestion, persistence on the art flag and the way to the payload.
// Run from the module folder: node dev/test-expr-eyes.mjs
import assert from "node:assert/strict";
import * as E from "../scripts/expr/eyes.mjs";
import { normalizeArt, setEyes } from "../scripts/expr/art.mjs";
import { STRIP_RATIO } from "../scripts/expr/strip.mjs";
import * as C from "../scripts/spectacle/cast-pure.mjs";
import * as V from "../scripts/spectacle/vs-layout.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const near = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;
const inside = (f, W, H) => f.x >= -1e-9 && f.y >= -1e-9 && f.x + f.w <= W + 1e-6 && f.y + f.h <= H + 1e-6;

test("the frame is the strip's own 4 : 1 (eyes only)", () => {
  assert.equal(E.EYES_RATIO, STRIP_RATIO);
  assert.equal(E.EYES_RATIO, V.STRIP_EYES.ratio);
});

test("cleanEyes: src + four shares inside the picture, rounded; garbage = null", () => {
  assert.deepEqual(E.cleanEyes({ src: "art/a.webp", x: 0.1, y: 0.2, w: 0.5, h: 0.07, extra: 1 }), { src: "art/a.webp", x: 0.1, y: 0.2, w: 0.5, h: 0.07 });
  assert.deepEqual(E.cleanEyes({ src: "a.webp", x: 0.8, y: -1, w: 0.5, h: 0.07 }), { src: "a.webp", x: 0.5, y: 0, w: 0.5, h: 0.07 }, "moved inside");
  for (const bad of [null, 1, {}, { src: "", x: 0, y: 0, w: 0.5, h: 0.1 }, { src: "a.webp", x: 0, y: 0, w: "0.5", h: 0.1 },
    { src: "a.webp", x: 0, y: 0, w: 0.001, h: 0.1 }, { src: "a.webp", x: 0, y: 0, w: 2, h: 0.1 }, { src: "a.webp", x: NaN, y: 0, w: 0.5, h: 0.1 }]) {
    assert.equal(E.cleanEyes(bad), null, JSON.stringify(bad));
  }
});

test("dragFrame: 4 : 1 from the press point in any direction, a vertical drag still draws, never outside the picture", () => {
  const W = 941, H = 1672;
  for (const [p0, p1] of [[{ x: 100, y: 200 }, { x: 500, y: 260 }], [{ x: 500, y: 260 }, { x: 100, y: 200 }], [{ x: 300, y: 300 }, { x: 310, y: 400 }],
    [{ x: 900, y: 1650 }, { x: 2000, y: 2000 }], [{ x: 10, y: 10 }, { x: -500, y: -500 }], [{ x: 50, y: 50 }, { x: 51, y: 51 }]]) {
    const f = E.dragFrame(p0, p1, W, H);
    assert.ok(near(f.w / f.h, 4), `ratio ${JSON.stringify(f)}`);
    assert.ok(inside(f, W, H), `inside ${JSON.stringify(f)}`);
    assert.ok(f.w >= W * E.EYES_MIN_W - 1e-9, "least width");
  }
  const v = E.dragFrame({ x: 300, y: 300 }, { x: 310, y: 400 }, W, H);
  assert.ok(near(v.w, 400), "a mostly vertical drag: width = its height x 4");
  const l = E.dragFrame({ x: 500, y: 260 }, { x: 100, y: 200 }, W, H);
  assert.ok(near(l.x + l.w, 500) && near(l.y + l.h, 260), "dragged up-left: the press point is the lower-right corner");
  // a picture wider than tall: the frame is never taller than it
  const wide = E.dragFrame({ x: 0, y: 0 }, { x: 5000, y: 5000 }, 3000, 400);
  assert.ok(wide.h <= 400 + 1e-9 && near(wide.w / wide.h, 4));
});

test("moveFrame / scaleFrame / fitInside: kept inside, ratio and size kept (scale round the middle)", () => {
  const W = 941, H = 1672, f = { x: 200, y: 300, w: 400, h: 100 };
  assert.deepEqual(E.moveFrame(f, 10, -20, W, H), { x: 210, y: 280, w: 400, h: 100 });
  const far = E.moveFrame(f, 5000, 5000, W, H);
  assert.ok(inside(far, W, H) && far.w === 400);
  const s = E.scaleFrame(f, 1.5, W, H);
  assert.ok(near(s.w, 600) && near(s.w / s.h, 4) && near(s.x + s.w / 2, 400) && near(s.y + s.h / 2, 350));
  const huge = E.scaleFrame(f, 50, W, H);
  assert.ok(inside(huge, W, H) && near(huge.w, W));
  const tiny = E.scaleFrame(f, 0.001, W, H);
  assert.ok(near(tiny.w, W * E.EYES_MIN_W));
});

test("suggestFrame: from the outline guess (faceBand) when there is one, else the upper middle; always 4 : 1 inside", () => {
  const W = 941, H = 1672;
  const p = { w: W, h: H, alpha: true, top: 40, bottom: H, left: 60, right: 880, footW: 0.9 };
  const fb = V.faceBand(p);
  const s = E.suggestFrame(fb, W, H);
  assert.ok(near(s.x, fb.sx, 1e-6) && near(s.w, fb.sw, 1e-6) && near(s.w / s.h, 4));
  const d = E.suggestFrame(null, W, H);
  assert.ok(inside(d, W, H) && near(d.w / d.h, 4) && d.y < H / 2);
});

test("persistence: setEyes stores the frame on the art flag, survives normalizeArt (a reload), clears; bad frames refused", () => {
  const art = normalizeArt({ v: 2, vsStrip: "s.webp" });
  const W = 941, H = 1672, f = E.dragFrame({ x: 150, y: 260 }, { x: 790, y: 300 }, W, H);
  const next = setEyes(art, { src: "art/kursk.webp", ...E.toShares(f, W, H) });
  assert.ok(next.vsEyes && next.vsEyes.src === "art/kursk.webp");
  assert.equal(next.vsStrip, "s.webp", "the strip stays");
  const again = normalizeArt(JSON.parse(JSON.stringify(next)));
  assert.deepEqual(again.vsEyes, next.vsEyes, "round trip through the flag");
  const back = E.fromShares(again.vsEyes, W, H);
  assert.ok(near(back.x, f.x, 0.1) && near(back.w, f.w, 0.1) && near(back.w / back.h, 4, 0.01), "the same frame, within rounding");
  assert.equal(setEyes(next, null).vsEyes, undefined, "removed");
  assert.equal(setEyes(next, { src: "", x: 0, y: 0, w: 0.5, h: 0.1 }), null, "a bad frame is not written");
  assert.equal(normalizeArt({ vsEyes: "junk" }).vsEyes, undefined);
});

test("the way to the table: art.vsEyes -> record -> payload [x, y, w, h] on the card whose picture it was set on", () => {
  const W = 941, H = 1672, f = E.dragFrame({ x: 150, y: 260 }, { x: 790, y: 300 }, W, H);
  const art = setEyes(normalizeArt({}), { src: "art/bp.webp", ...E.toShares(f, W, H) });
  const r = { id: "c1", type: "superhero", owned: false, disposition: -1, hidden: false, tokenHidden: false, vsOut: false, combatantName: "Bulletproof",
    tokenName: "Bulletproof", art: "art/bp.webp", eyes: art.vsEyes, tokenSrc: "tokens/bp.webp", protoSrc: "tokens/bp.webp", actorImg: "" };
  const p = C.vsPayload([r, { ...r, id: "c2", combatantName: "Foe", tokenName: "Foe", art: "art/f.webp", eyes: null, groupKey: "B" }], { names: false });
  const card = p.sides.foes.find((c) => c.img === "art/bp.webp");
  assert.deepEqual(card.eyes, [art.vsEyes.x, art.vsEyes.y, art.vsEyes.w, art.vsEyes.h]);
  assert.equal(V.bandSource({ pic: { w: W, h: H }, eyes: card.eyes }).from, "frame");
  // the cut it gives: the frame's middle, the frame's width, never taller than the frame
  const box = { x: card.eyes[0] * W, y: card.eyes[1] * H, w: card.eyes[2] * W, h: card.eyes[3] * H };
  const cut = V.bandCut(box, 4.8, W, H);
  assert.ok(near(cut.sy + cut.sh / 2, box.y + box.h / 2, 1e-6) && near(cut.sw, box.w) && cut.sh <= box.h + 1e-9);
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
