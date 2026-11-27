// v10b intro pins (dev/intro-v10b-fit.md; owner 2026-11-27: "the name runs onto the notch in the strip"): the cut-in's
// name starts clear of the streamer's swallow-tail at every size and name length, the slam keeps it clear, and a long
// epithet never runs past the name's stretch. Run: node dev/test-intro-v10b.mjs
import assert from "node:assert/strict";

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
const IL = await import("../scripts/spectacle/intro-layout.mjs");
const SIZES = [[1920, 1080], [1280, 720], [2560, 1440], [1600, 900], [1366, 768], [1440, 900], [1024, 768], [3440, 1440], [1280, 1024]];

await test("notch depth: the V reaches at most STREAMER.notch x W, shallower on a thin strip", () => {
  for (const [W] of SIZES) {
    assert.equal(IL.notchDepth(10000, W), IL.STREAMER.notch * W);
    assert.ok(Math.abs(IL.notchDepth(50, W) - 31) < 1e-9);
  }
});

await test("cut-in: the name's start (local, along the strip) clears the deepest V by the gap, for every size, figure and name width", () => {
  for (const [W, H] of SIZES) {
    const comp = IL.introComposition("cut-in", W, H), rib = IL.ribbonAt(W, H, comp.ribbon);
    // the strip's local x 0 is its far (swallow-tail) end at STREAMER.xl on screen
    const span = rib.span, end0 = rib.cx - (span / 2) * rib.cos;
    assert.ok(Math.abs(end0 - IL.STREAMER.xl * W) < 1e-6, `${W}x${H}: the strip starts at xl`);
    for (const gx of [0.3 * W, 0.45 * W, 0.6 * W, 0.8 * W]) {
      const st = comp.text({ x: gx });
      const s0 = span / 2 + (st.from - rib.cx) / rib.cos, avail = (st.to - st.from) / rib.cos;
      assert.ok(avail > 0.2 * W, `${W}x${H} gx ${gx}: room for the name`);
      for (const k of [0.05, 0.3, 0.7, 1]) {                          // name widths: short .. filling the stretch
        const tw = k * avail, left = s0 + avail - tw;                  // right-aligned (layRibbon)
        for (const rh of [0.05 * H, 0.12 * H, 0.3 * H]) {
          const nd = IL.notchDepth(rh, W), bw = Math.max(3, H * 0.0055);
          assert.ok(left - nd - bw >= IL.STREAMER.gap * W - bw - 1e-6, `${W}x${H}: name at ${left.toFixed(1)} vs V ${nd.toFixed(1)}`);
        }
      }
    }
  }
});

await test("slam origin: the slammed name's first letter stays within the room; it stamps out of him (100 %) when there is room", () => {
  for (const tw of [120, 600, 1100]) for (const th of [40, 120]) for (const room of [0, 10, 35, 400]) {
    const o = IL.slamOrigin(room, tw, th, 1.12, 5);
    assert.ok(o >= 0 && o <= tw);
    const lean = Math.tan((5 * Math.PI) / 180) * 0.4 * th * 1.12;
    assert.ok(o * 0.12 + lean <= Math.max(room, lean) + 1e-6, `room ${room}: left moves ${(o * 0.12 + lean).toFixed(1)}`);
  }
  assert.equal(IL.slamOrigin(1e6, 500, 100), 500, "plenty of room: about its right end, as before");
});

await test("kicker: starts by the name, shifted left to end by the stretch's end, never before the stretch's start", () => {
  assert.equal(IL.kickLeft(500, 100, 0, 800), 500, "fits: by the name");
  assert.equal(IL.kickLeft(500, 400, 0, 800), 400, "too long: shifted left to end at the stretch's end");
  assert.equal(IL.kickLeft(500, 900, 0, 800), 0, "longer than the stretch (wraps): at its start");
  assert.equal(IL.kickLeft(-20, 50, -20, 800), -20, "left-aligned name: unchanged");
});

if (failed) { console.log(`FAILED ${failed}`); process.exitCode = 1; } else console.log("OK");
