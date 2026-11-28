// v12 intro pins (dev/intro-variants-v12.md): page's caption two-shot never crops his head (masthead shot when the head is
// right under the name), smash's balloon keeps off the top edge, press's living hold (on twos), page's portrait close-up
// aims at the eyes, cut-in's blow leaves no stray sliver of speed lines. Run: node dev/test-intro-v12.mjs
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

const IL = await import("../scripts/spectacle/intro-layout.mjs");
const PG = await import("../scripts/spectacle/intro-v-page.mjs");
const PR = await import("../scripts/spectacle/intro-press.mjs");
const SIZES = [[1600, 900], [1920, 1080], [1280, 720], [2560, 1440]];

await test("page two-shot: his head is never cropped; under the ribbon when it fits, else the masthead shot", () => {
  for (const [W, H] of SIZES) {
    const P = IL.pageGeom(W, H, true), headR = 0.085 * H;
    for (const fy of [0.3, 0.33, 0.347, 0.38, 0.42]) for (const rbY of [0.2, 0.24, 0.28]) for (const nameR of [0.6 * W, 0.97 * W]) {
      const g = { kind: "cut", x: 0.5 * W, y: 0.235 * H, w: 0.45 * W, h: H, head: { x: 0.72 * W, y: fy * H }, face: { x: 0.72 * W, y: fy * H } };
      const rise = PG.BREATH * (H - fy * H) + 2, rb = () => rbY * H;
      const v = PG.p3TwoShot(W, H, P, g, rb, 0.39 * W, { rise, nameR });
      const tag = `${W}x${H} face ${fy} ribbon ${rbY} name ${nameR / W}`;
      assert.ok(v, `${tag}: a shot`);
      const sk = v.mast ? 1.035 : 1;
      const top = v.cy - H / v.s / 2;
      if (!v.mast) {
        assert.ok(top <= fy * H - 1.35 * headR - rise + 1e-6, `${tag}: his head and its breath inside`);
        assert.ok(top >= rbY * H + 0.012 * H - 1e-6, `${tag}: under the ribbon`);
        assert.ok(Math.abs(top + H / v.s - H) < 1e-6, `${tag}: the page's bottom held`);
      } else {
        // the masthead shot: the page's top in at the push's end (the name and his head both whole), the name's end and his
        // face inside the right edge at the end, the caption's column at the left
        const T = IL.viewTransform({ s: v.s, cx: v.cx + 0.012 * W / v.s, cy: v.cy }, W, H, sk);
        assert.ok(Math.abs(T.ty) < 1e-6, `${tag}: the page's top at the push's end`);
        const right = (W - T.tx) / T.s, left = -T.tx / T.s;
        assert.ok(right >= nameR + 0.015 * W - 1, `${tag}: the name's end inside (${right.toFixed(0)} vs ${nameR.toFixed(0)})`);
        assert.ok(right >= 0.72 * W + 1.5 * headR - 1, `${tag}: his face inside`);
        assert.ok(left <= v.x0 + 1e-6 && v.x0 <= 0.12 * W + 1e-6, `${tag}: the caption's column (x0 ${v.x0.toFixed(0)} left ${left.toFixed(0)})`);
        const T0 = IL.viewTransform({ s: v.s, cx: v.cx, cy: v.cy }, W, H, 1), left0 = -T0.tx / T0.s;
        assert.ok(left0 <= v.x0 + 1e-6, `${tag}: the caption inside at the start too`);
        assert.ok(v.s >= 1 && v.s * sk <= 1.6 + 1e-6);
      }
    }
  }
});

await test("smash: the balloon's room keeps 5 % of the height clear above it at every size", () => {
  assert.equal(IL.SMASH_BALLOON_TOP, 0.05);
  for (const [W, H] of SIZES) {
    const c = IL.introComposition("smash", W, H);
    for (const hx of [0.3, 0.5, 0.7]) {
      const r = c.balloon({ h: H }, { x: hx * W, y: 0.3 * H });
      assert.ok(r.top >= 0.05 * H - 1e-9, `${W}x${H}: top ${r.top}`);
      // a tall (long-quote) balloon is placed at the room's top, never above it
      const b = IL.placeBalloonSide(0.3 * W, 0.2 * H, { x: hx * W, y: 0.05 * H }, r, r.side);
      assert.ok(b.y >= 0.05 * H - 1e-9, `${W}x${H}: placed at ${b.y}`);
    }
  }
});

await test("press hold: the figure breathes on twos (stepped, a drawing every 83 ms), at rest at both ends", () => {
  for (const [a, b] of [[1000, 3000], [900, 7200], [1500, 1600]]) {
    const k = PR.twosKeys(a, b, (t) => String(PR.holdBreath(t, a)));
    assert.ok(k.length >= 2 && k[0].t === Math.round(a) && k.at(-1).t === Math.round(b));
    for (let i = 1; i < k.length; i++) {
      assert.ok(k[i].t > k[i - 1].t, "time order");
      if (i < k.length - 1) assert.ok(Math.abs(k[i].t - k[i - 1].t - PR.ON2) <= 1, "on twos");
    }
    assert.ok(k.every((x) => x.easing === "steps(1, end)"), "stepped (drawings, not a tween)");
  }
  assert.equal(PR.holdBreath(1000, 1000), 0);
  assert.ok(Math.abs(PR.holdBreath(1000 + 950, 1000, 1900) - 1) < 1e-9, "full in at half the period");
  assert.ok(PR.holdBreath(1000 + 1900, 1000, 1900) < 1e-9, "out again at the period");
  assert.ok(PR.twosKeys(5, 5, String).length === 0);
});

await test("press hold: the camera keeps moving through the hold (roll, push, truck), the planes slide further", () => {
  const c0 = PR.holdCam(0), c1 = PR.holdCam(1), c1k = PR.holdCam(1, 1);
  assert.deepEqual([c0.x + 0, c0.y + 0, c0.deg + 0, c0.s], [0, 0, 0, 1.02], "the hit's framing at the release");
  assert.ok(c1.deg >= 1 && c1.s >= 1.07 && c1k.s > c1.s && Math.abs(c1.x) >= 0.02, "a move you see");
  // the sheet's overscan (4.5 % of the long side) covers the back plane's slide under the push and the roll
  for (const [W, H] of [...SIZES, [1024, 768], [2560, 1080]]) {
    const os = 0.045 * Math.max(W, H), [bx, by] = PR.HOLD_PLANES.back;
    assert.ok(bx * W + 0.022 * W < os + 0.03 * W && by * H < os, `${W}x${H}: the sheet's edge stays off screen`);
  }
});

await test("portrait eyes: the eye line, not the hair or the forehead or the mouth, on a drawn face at 192 px", () => {
  // a portrait 108 x 192: dark ground, light hair on top (it reads as skin), a skin face, two eyes, brows, a mouth under them
  const nw = 108, nh = 192, d = new Uint8ClampedArray(nw * nh * 4);
  const put = (x, y, [r, g, b]) => { const i = (y * nw + x) * 4; d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255; };
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) put(x, y, [40, 32, 36]);
  for (const [eyeY, faceX] of [[0.17, 0.5], [0.2, 0.6], [0.15, 0.42]]) {
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const fx = (x / nw - faceX) / 0.2, fy = (y / nh - (eyeY + 0.03)) / 0.11;
      if (fx * fx + fy * fy < 1) put(x, y, [214, 168, 140]);                                              // skin
      else if (y / nh < eyeY - 0.02 && Math.abs(x / nw - faceX) < 0.3 && y / nh > 0.02) put(x, y, [236, 226, 214]);   // white hair
      else put(x, y, [40, 32, 36]);
    }
    const dot = (cx, cy, rx, ry, c) => { for (let y = Math.round(cy - ry); y <= cy + ry; y++) for (let x = Math.round(cx - rx); x <= cx + rx; x++) put(x, y, c); };
    const ey = eyeY * nh;
    for (const s of [-1, 1]) { dot((faceX + s * 0.09) * nw, ey, 3, 1, [30, 24, 26]); dot((faceX + s * 0.09) * nw, ey - 5, 4, 0, [120, 80, 60]); }
    dot(faceX * nw, (eyeY + 0.1) * nh, 6, 0, [110, 50, 50]);
    const f = IL.faceFromPixels(d, nw, nh), e = IL.eyeLineFromPixels(d, nw, nh, f);
    assert.ok(e, `eyes at ${eyeY}`);
    assert.ok(Math.abs(e.v - eyeY) < 0.02, `eye line ${e.v.toFixed(3)} vs ${eyeY} (face point ${f?.v.toFixed(3)})`);
    assert.ok(Math.abs(e.u - faceX) < 0.04, `between the eyes ${e.u.toFixed(3)} vs ${faceX}`);
  }
  // a blank picture: no eyes, the face point stays
  assert.equal(IL.eyeLineFromPixels(new Uint8ClampedArray(nw * nh * 4), nw, nh, { u: 0.5, v: 0.2 }), null);
  assert.equal(IL.eyeLineFromPixels(d, nw, nh, null), null);
});

await test("page close-up: a portrait's P1 aims just under the eye line and shows at least EYE_SPAN of it; P3 unchanged", () => {
  for (const [W, H] of SIZES) for (const quote of [true, false]) {
    const comp = IL.introComposition("page", W, H, { quote });
    const g = { kind: "frame", sx: 0, sy: 100, sw: 941, sh: 1500, x: 0, y: 0, w: W, h: H, head: { x: W / 2, y: 0.2 * H }, face: { x: W / 2, y: 0.08 * H } };
    const a = PG.closeUpGeom(W, H, comp, g), b = PG.closeUpGeom(W, H, comp, g, { x: 500, y: 330 });
    assert.deepEqual([b.scale, b.headSrc, b.at], [a.scale, a.headSrc, a.at], "P3's crop and the pan's pivot as before");
    assert.equal(b.eyeSrc.x, 500); assert.ok(Math.abs(b.eyeSrc.y - (330 + PG.EYE_AIM * 1500)) < 1e-9);
    const shown = (comp.page.gy ? b.h : 0.5 * b.h) / b.eyeScale;
    assert.ok(shown >= PG.EYE_SPAN * 1500 - 1e-6 && b.eyeScale <= a.scale + 1e-9, `${W}x${H} ${quote}: shows ${(shown / 1500).toFixed(3)}`);
    // a cutout of the portrait (no pose) aims at its eyes too; a silhouette, or no eyes given (a pose: pageSurfaces passes
    // none), keeps the face point
    assert.ok(PG.closeUpGeom(W, H, comp, { ...g, kind: "cut" }, { x: 500, y: 330 }).eyeSrc);
    assert.equal(PG.closeUpGeom(W, H, comp, { ...g, kind: "sil" }, { x: 500, y: 330 }).eyeSrc, undefined);
    assert.equal(PG.closeUpGeom(W, H, comp, { ...g, kind: "cut" }).eyeSrc, undefined);
  }
});

await test("cut-in: the level blow leaves no speed line on screen round the stand-in (no broken corner off the edge)", async () => {
  const CI = await import("../scripts/spectacle/intro-v-cutin.mjs");
  assert.equal(CI.cutIn.impact.dir, CI.CUTIN_BLOW);
  let G = null;
  try { G = await import("../../moinen-maps/scripts/letters/impact/shapes.mjs"); } catch { /* LETR not next to it: the geometry check alone */ }
  for (const [W, H] of [...SIZES, [2560, 1080], [1024, 768]]) for (const cyf of [0.3, 0.42, 0.5, 0.53, 0.58, 0.75]) for (const cxf of [0.55, 0.7, 0.8]) {
    const u = Math.min(W, H), R = 0.45 * u, gap = Math.max(R * 1.3, u * 0.08), a = (CI.CUTIN_BLOW * Math.PI) / 180;
    // his rest box (a big figure: LETR's R at its 0.45 cap), moved by cutinStand: LETR's centre is the stand-in's middle
    const g0 = { kind: "cut", x: cxf * W - 0.3 * H, y: cyf * H - 0.6 * H, w: 0.6 * H, h: 1.2 * H }, st = CI.cutinStand(g0, W, H);
    assert.equal(st.x, g0.x); assert.equal(st.h, g0.h);
    assert.ok(Math.abs(st.y - g0.y) <= Math.max(0, Math.abs(cyf - 0.5) * H - CI.CUTIN_MID * H) + 1e-6, "moved by the least");
    const cx = st.x + st.w / 2, cy = st.y + st.h / 2;
    assert.ok(Math.abs(cy / H - 0.5) <= CI.CUTIN_MID + 1e-9);
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) assert.ok(Math.abs(-(x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)) <= gap + 1e-6, `${W}x${H} ${cxf},${cyf}: the corner (${x},${y}) inside the channel`);
    if (!G) continue;
    for (const seed of [1, 77, 4242]) for (const poly of G.speedLines(seed, { cx, cy, ang: a, W, H, n: 67, gap, fat: 1.1 })) {
      const ys = poly.filter((_, i) => i % 2), xs = poly.filter((_, i) => !(i % 2));
      const out = Math.max(...ys) < 0 || Math.min(...ys) > H || Math.max(...xs) < 0 || Math.min(...xs) > W;
      assert.ok(out, `${W}x${H} seed ${seed}: a line on screen`);
    }
  }
});

if (failed) { console.log(`FAILED ${failed}`); process.exitCode = 1; } else console.log("OK");
