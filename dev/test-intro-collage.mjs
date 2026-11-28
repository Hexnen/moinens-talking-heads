// The "collage" intro variant's pure part (scripts/spectacle/intro-collage.mjs; dev/intro-variant-collage.md): its beats
// and score (the snap cuts, the words, the balloon), its composition at every window size, its two colours (never pink,
// never a saturated red field), the cut-letter plan (no two neighbours alike, deterministic, punctuation bare) and the fit.
// Run from the module folder: node dev/test-intro-collage.mjs
import assert from "node:assert/strict";
import { COLLAGE_BEATS, SNAP, snapCuts, collageScore, COLLAGE, shardX, shardGeom, nameRoom, collageComposition, collageColors,
  collageWordColors, collageImpactColors, pinkC, contrastOf, COLLAGE_DEFAULT, tilePlan, recut, stackWords, fitName, turnedBounds, TILE } from "../scripts/spectacle/intro-collage.mjs";
import { scoreBeats, scoreOf } from "../scripts/spectacle/intro-score.mjs";
import { introComposition, wordColors, impactColors, introPalette, redShare } from "../scripts/spectacle/intro-layout.mjs";
import { normalizeTimeline } from "../scripts/spectacle/timeline.mjs";
import { collage, nameInputs, nameAhead } from "../scripts/spectacle/intro-v-collage.mjs";
import { readFileSync } from "node:fs";

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}
const tlOf = (ms, reduced = false) => normalizeTimeline(scoreBeats("collage", ms, reduced), ms, reduced);
const SIZES = [[1920, 1080], [1280, 720], [2560, 1440], [1600, 900], [1024, 768]];

test("beats: the shortest build of all (the hit early), order kept over 2.5-8 s, wired through intro-score", () => {
  for (let ms = 2500; ms <= 8000; ms += 250) {
    const tl = tlOf(ms);
    assert.ok(tl.enterMs <= tl.clashMs && tl.clashMs < tl.exitMs && tl.exitMs < tl.endMs, `${ms}: ${JSON.stringify(tl)}`);
    assert.ok(tl.clashMs >= 300 && tl.clashMs <= 0.2 * ms + 1, `${ms}: the hit early, not at once`);
    assert.ok(tl.endMs - tl.exitMs >= 300, `${ms}: an exit that can be seen`);
    for (const v of ["cut-in", "drop", "smash", "page"]) assert.ok(tl.clashMs < scoreBeats(v, ms).clashMs, `${ms}: hits before ${v}`);
  }
  assert.deepEqual(scoreBeats("collage", 4500), scoreBeats("collage", 4500));
  assert.ok(COLLAGE_BEATS.enter[0] < COLLAGE_BEATS.clash[0]);
});

test("snap cuts: spaced (never a clock tick under 2 s), inside the hold, more when longer, at most four", () => {
  for (let ms = 2500; ms <= 8000; ms += 250) {
    const tl = tlOf(ms), cuts = snapCuts(tl.clashMs, tl.exitMs);
    assert.ok(cuts.length <= SNAP.max);
    cuts.forEach((t, i) => {
      assert.ok(t >= tl.clashMs + SNAP.first - 1 && t <= tl.exitMs - SNAP.end + 1, `${ms}: cut ${t} in the hold`);
      if (i) assert.ok(t - cuts[i - 1] >= 1500, `${ms}: cuts ${cuts} spaced`);
    });
  }
  assert.ok(snapCuts(tlOf(8000).clashMs, tlOf(8000).exitMs).length > snapCuts(tlOf(3000).clashMs, tlOf(3000).exitMs).length);
});

test("score: the balloon after the hit and whole by the quote's due time; words after the hit, gone by the exit, no rumble without a pose", () => {
  for (const ms of [2500, 3000, 4500, 6000, 8000]) for (const pose of [false, true]) for (const words of [0, 4, 18]) {
    const tl = tlOf(ms), s = scoreOf("collage", tl, { words, pose });
    assert.deepEqual(s, collageScore(tl, { words, pose }));
    assert.ok(s.balloonAt > tl.clashMs, `${ms}: balloon ${s.balloonAt} after the hit ${tl.clashMs}`);
    assert.equal(s.full, s.balloonAt + SNAP.pop);
    assert.deepEqual(s.events, s.cuts);
    assert.ok(s.menace.length <= SNAP.wordMax);
    s.menace.forEach((t, i) => {
      assert.ok(t > tl.clashMs && s.menaceEnd[i] <= tl.exitMs && s.menaceEnd[i] > t, `${ms}: word ${t}..${s.menaceEnd[i]}`);
      if (i) assert.ok(t - s.menace[i - 1] >= 900 && s.menaceEnd[i - 1] < t);
    });
    if (!pose) assert.ok(!s.menaceKinds.includes("rumble"), "no rumble without the pose");
  }
  const st = scoreOf("collage", tlOf(4500, true), { words: 4, pose: true });
  assert.equal(st.menace.length + st.cuts.length + st.events.length, 0, "static: none");
});

test("composition: the shard leans, the name crosses the slash a little; the name's and the balloon's rooms on screen at every size", () => {
  for (const [W, H] of SIZES) {
    const c = introComposition("collage", W, H);
    assert.equal(c.id, "collage"); assert.equal(c.panel, "collage");
    assert.ok(shardX(W, H, 0) > shardX(W, H, H), "wider at the top");
    const sg = shardGeom(W, H, 60);
    assert.equal(sg.poly.length, 4); assert.ok(sg.deg > 90 && sg.deg < 135, "the edge runs down and to the left");
    const r = nameRoom(W, H);
    assert.ok(r.left > shardX(W, H, r.bottom) - 0.05 * W && r.left < shardX(W, H, r.bottom) && r.right <= W && r.right - r.left >= 0.3 * W, `${W}x${H}: name room ${JSON.stringify(r)}`);
    assert.ok(r.bottom <= H && r.top >= 0 && r.bottom - r.top >= 0.4 * H);
    const g = { x: 0.1 * W, y: 0.05 * H, w: 0.4 * W, h: 0.95 * H, head: { x: 0.3 * W, y: 0.2 * H } };
    const b = c.balloon(g, g.head, r.top);
    assert.ok(b.left >= shardX(W, H, 0.1 * H) && b.right <= W && b.top >= 0 && b.bottom() > b.top, `${W}x${H}: balloon room`);
    for (const z of [c.menace(g, r.top), c.menace2(g)]) assert.ok(z.left >= 0 && z.right <= W && z.top >= 0 && z.bottom <= H && z.right > z.left && z.bottom > z.top);
    const hit = c.hit(g);
    assert.ok(hit.x > g.x && hit.x < g.x + g.w && hit.y > g.y && hit.y < g.y + g.h, "the blow on him");
  }
});

test("colours: his own colour at full voice; never pink, never a saturated red field; legible ink/paper; the default our cobalt", () => {
  const pals = ["#c8102e", "#ff2a2a", "#e91e63", "#ff66cc", "#123524", "#e65100", "#ffd400", "#4dd0e1", "#808080", "#0b0d16", "#fffdf3", "#2448e0", "#6a1b9a"];
  for (const p1 of pals) for (const p2 of ["", "#ffb000", "#4dd0e1"]) {
    const pal = introPalette(p1, p2), c = collageColors(pal);
    for (const k of ["hot", "deep", "light", "lighter"]) assert.ok(!pinkC(c[k]), `${p1}: ${k} ${c[k]} pink`);
    assert.ok(redShare(c.hot) < 0.62 + 1e-9, `${p1}: field ${c.hot} red share ${redShare(c.hot)}`);
    assert.ok(contrastOf(c.hot, c.hotInk) >= 3, `${p1}: letters on the field ${c.hot}/${c.hotInk}`);
    if (c.sec) assert.ok(contrastOf(c.sec, c.secInk) >= 3);
    assert.equal(!!c.sec, !!pal.c2);
    const w = wordColors("collage", pal);
    assert.deepEqual(w, collageWordColors(pal)); assert.equal(w.length, 3);
    for (const x of w) assert.ok(contrastOf(x, "#0b0d16") >= 7, `${p1}: word colour ${x} reads with an ink outline`);
    const im = impactColors("collage", pal, ["#c8102e", "#f2c9a0"]);
    assert.deepEqual(im, collageImpactColors(pal, ["#c8102e", "#f2c9a0"]));
    assert.equal(im.length, 2); assert.notEqual(im[0], im[1]);
  }
  assert.equal(collageColors(introPalette("", "")).hot, collageColors({ accent: COLLAGE_DEFAULT, c1: true }).hot);
  assert.notEqual(collageColors(introPalette("#123524")).hot, collageColors(introPalette("#e65100")).hot, "each character his own field");
});

test("cut letters: every letter a tile, no two neighbours alike, never two serifs side by side, first letter biggest, deterministic", () => {
  for (const name of ["Omni-Man", "Atom Eve", "Allen the Alien", "Żółć Gęślą Jaźń", "Mark Grayson", "X", "Battle Beast", "Dupli-Kate!", "Rex Splode"]) {
    for (const sec of [false, true]) {
      const plan = tilePlan(name, { sec, seed: "collage" });
      assert.deepEqual(plan, tilePlan(name, { sec, seed: "collage" }), "deterministic");
      assert.equal(plan.map((w) => w.map((t) => t.ch).join("")).join(" "), name.trim().split(/\s+/).join(" "), "the name itself");
      let prev = null;
      for (const word of plan) {
        const tiles = word.filter((t) => t.tile);
        if (tiles.length) assert.ok(tiles.every((t) => t.k <= tiles[0].k), `${name}: first letter biggest`);
        for (const t of word) {
          if (!t.tile) { assert.equal(t.style, "bare"); continue; }
          assert.ok(Math.abs(t.rot) >= TILE.rot[0] && Math.abs(t.rot) <= TILE.rot[1]);
          if (!sec) assert.notEqual(t.style, "sec");
          if (prev) { assert.notEqual(t.style, prev.style, `${name}: neighbours ${prev.ch}${t.ch}`); assert.ok(!(t.face === "serif" && prev.face === "serif")); }
          prev = t;
          for (let n = 1; n <= 4; n++) { const r = recut(t, n, "collage"); assert.ok(Math.abs(r) >= TILE.rot[0] && Math.abs(r) <= TILE.rot[1]); }
        }
      }
    }
  }
});

test("name fit: stacks two or three short words, flows the rest; fit shrinks to the room, never under the floor; turned bounds", () => {
  assert.ok(stackWords(["Omni-Man"]) === false && stackWords(["Atom", "Eve"]) && stackWords(["Allen", "the", "Alien"]));
  assert.ok(!stackWords(["A", "B", "C", "D"]) && !stackWords(["Supercalifragilistic", "X"]));
  assert.equal(fitName(500, 100, { w: 1000, h: 400 }, 120, 60), 120);
  assert.equal(fitName(2000, 100, { w: 1000, h: 400 }, 120, 60), 60);
  assert.equal(fitName(2000, 100, { w: 1000, h: 400 }, 120, 70), 70);
  const b = turnedBounds(100, 100, 400, 100, COLLAGE.tilt);
  assert.ok(b.w > 400 && b.h > 100 && Math.abs(b.x + b.w / 2 - 300) < 1e-6 && Math.abs(b.y + b.h / 2 - 150) < 1e-6);
});

test("perf (dev/intro-perf-collage.md): the name laid out ahead is keyed by everything its layout reads; prepare calls the opt-in hook", () => {
  const room = nameRoom(1600, 900), c0 = collageColors(introPalette("", "")), c1 = collageColors(introPalette("#e65100", "#4dd0e1"));
  const k = (main, kicker, W, H, r, c) => nameInputs(main, kicker, W, H, r, c).key;
  const base = k("Omni Man", "Viltrumite", 1600, 900, room, c0);
  assert.equal(base, k("Omni Man", "Viltrumite", 1600, 900, { ...room }, c0), "same inputs, same key");
  for (const other of [k("Omni Mann", "Viltrumite", 1600, 900, room, c0), k("Omni Man", "", 1600, 900, room, c0), k("Omni Man", "Viltrumite", 1601, 900, room, c0),
    k("Omni Man", "Viltrumite", 1600, 899, room, c0), k("Omni Man", "Viltrumite", 1600, 900, { ...room, left: room.left + 1 }, c0)]) assert.notEqual(other, base);
  if (!!c0.sec !== !!c1.sec) assert.notEqual(k("Omni Man", "Viltrumite", 1600, 900, room, c1), base, "the secondary changes the plan");
  const p = nameInputs("Atom Eve", "", 1600, 900, room, c0);
  assert.deepEqual(p.plan, tilePlan("Atom Eve", { sec: !!c0.sec, seed: "collage" }));
  assert.equal(p.stacked, stackWords(["Atom", "Eve"]));
  assert.equal(collage.ahead, nameAhead);
  assert.equal(nameAhead({ W: 1600, H: 900, payload: { name: "X" }, pal: introPalette("", ""), comp: collageComposition(1600, 900) }), null, "no page: nothing ahead");
  const src = readFileSync(new URL("../scripts/spectacle/look-intro.mjs", import.meta.url), "utf8");
  assert.match(src, /V\.ahead\(\{ W, H, payload, pal, comp \}\)/);
});

console.log(process.exitCode ? "FAILED" : `OK ${passed} tests`);
