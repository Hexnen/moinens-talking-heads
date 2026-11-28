// The logo intro's pure parts (scripts/spectacle/logo-score.mjs) and its place in the show framework. Run from the
// module folder: node dev/test-logo-intro.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as S from "../scripts/spectacle/logo-score.mjs";
import { startShow, normalizeShow, KINDS, LENGTH, clampLength } from "../scripts/spectacle/show-state.mjs";
import { sanitizePayload, payloadImages } from "../scripts/spectacle/cast-pure.mjs";
import { normalizeTimeline } from "../scripts/spectacle/timeline.mjs";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };
const src = (f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8");

test("beats: in order, inside the show, the boom after the inhale, the exit before the fade", () => {
  const B = S.BEATS;
  const flat = [B.fadeIn[1], B.open, ...B.drift, ...B.farGlints, ...B.farZips, ...B.pass1, B.impact, ...B.thuds, ...B.rally, B.impact2, ...B.rally2, ...B.inhale, B.hit, B.focus, B.glint, ...B.back, B.glint2, ...B.hold, ...B.exit, ...B.fadeOut];
  for (const v of flat) assert.ok(v >= 0 && v <= S.LOGO_S, `${v} inside`);
  for (const r of [B.rally, B.rally2]) for (let i = 1; i < r.length; i++) assert.ok(r[i] > r[i - 1] && r[i] - r[i - 1] <= r[i - 1] - (r[i - 2] ?? -9) + 0.02, "a rally quickens (never a longer gap than the one before)");
  assert.ok(B.open < B.pass1[0] && B.pass1[1] < B.impact && B.impact < B.rally[0] && B.rally.at(-1) < B.impact2 && B.impact2 < B.rally2[0] && B.rally2.at(-1) < B.inhale[0], "the sections in order");
  assert.ok(B.inhale[1] < B.hit && B.hit < B.focus && B.focus < B.glint && B.glint < B.exit[0] && B.exit[1] < B.fadeOut[1]);
  assert.ok(B.sweep[1] <= B.glint + 0.05, "the sheen ends in the glint");
  assert.equal(S.LOGO_MS, 23000);
  // v3 (dev/logo-intro.md "v3: logo presence"): the pass behind the logo on the music's last loud beat, then the hold
  assert.ok(B.glint < B.back[0] && Math.abs((B.back[0] + B.back[1]) / 2 - 19.4) < 0.03, "the back pass on the last loud beat (19.39)");
  assert.ok(B.back[1] <= B.hold[0] && B.hold[0] < B.glint2 && B.glint2 < B.hold[1] && B.hold[1] === B.exit[0], "the hold between the back pass and the exit");
  assert.ok(B.exit[0] > 21.0, "the logo outlasts the music (its source ends at 21.0 s)");
  // laid on the music's accents (dev/logo-intro.md v2): its first boom, the section hits, the climax
  for (const [b, at] of [[B.open, 1.02], [(B.pass1[0] + B.pass1[1]) / 2, 5.85], [B.impact, 8.56], [B.impact2, 13.05], [B.hit, 17.85]]) assert.ok(Math.abs(b - at) < 0.03, `${b} on the music's ${at}`);
});

test("beats.json (the mixer's copy) matches the score", () => {
  const j = JSON.parse(readFileSync(new URL("./logo-intro/beats.json", import.meta.url), "utf8"));
  assert.equal(j.length, S.LOGO_S);
  for (const [k, v] of Object.entries(S.BEATS)) assert.deepEqual(j[k], v, `${k} (run node dev/logo-beats.mjs)`);
});

test("cover and bars: closed at both ends, open in the middle", () => {
  assert.equal(S.coverAt(0), 0); assert.equal(S.coverAt(S.LOGO_S), 0);
  assert.equal(S.coverAt(5), 1); assert.equal(S.barsAt(5), 1); assert.equal(S.coverAt(15), 1); assert.equal(S.barsAt(15), 1);
  assert.ok(S.breathAt(S.BEATS.hit - 0.04) < 0.05 && S.breathAt(S.BEATS.hit - 0.3) === 1 && S.breathAt(S.BEATS.hit + 0.1) === 1, "a breath of dark just before the boom");
});

test("fitLogo: wide logos by width, square ones by height, always inside the scope bars and the frame", () => {
  for (const A of [16 / 9, 16 / 10, 21 / 9, 4 / 3, 32 / 9]) {
    const band = Math.min(1, A / S.SCOPE) / 2;
    for (const [w, h] of [[898, 286], [1097, 349], [1000, 1000], [600, 900], [3000, 200], [1, 1]]) {
      const f = S.fitLogo(w, h, A);
      assert.ok(Math.abs(f.hw / f.hh - w / h) < 1e-6, "aspect kept");
      assert.ok(f.hh * 1.07 + Math.abs(f.cy) <= band + 1e-9, `${w}x${h} @${A.toFixed(2)} inside the bars`);
      assert.ok(f.hw * 1.07 <= A / 2, "inside the frame");
      assert.ok(f.hw > 0.08 && f.hh > 0.02, "not a speck");
    }
  }
  const wide = S.fitLogo(898, 286, 16 / 9), sq = S.fitLogo(1000, 1000, 16 / 9);
  assert.ok(wide.hw > sq.hw && sq.hh > wide.hh);
});

test("pickGlints: points on the upper edge, right and left", () => {
  const w = 40, h = 20, a = new Uint8Array(w * h);
  for (let y = 6; y < 16; y++) for (let x = 4; x < 36; x++) a[y * w + x] = 255;
  const [g1, g2] = S.pickGlints(a, w, h);
  assert.ok(g1[0] > 0.8 && Math.abs(g1[1] - 6 / 19) < 0.01, `right ${g1}`);
  assert.ok(g2[0] < 0.2 && Math.abs(g2[1] - 6 / 19) < 0.01, `left ${g2}`);
  assert.deepEqual(S.pickGlints(new Uint8Array(4), 2, 2), [[0.86, 0.12], [0.14, 0.12]], "empty: defaults");
});

test("frameLights: every frame finite, under the cap, lights where the beats say", () => {
  const out = new Float32Array(S.MAX_LIGHTS * S.STRIDE);
  let max = 0;
  for (let t = 0; t <= S.LOGO_S; t += 1 / 30) {
    const n = S.frameLights(t, 16 / 9, out);
    max = Math.max(max, n);
    for (let i = 0; i < n * S.STRIDE; i++) assert.ok(Number.isFinite(out[i]), `t ${t} finite`);
  }
  assert.ok(max < S.MAX_LIGHTS, `cap ${max}`);
  assert.ok(S.frameLights(S.BEATS.hit - 0.04, 16 / 9, out) < 140, "the breath of dark is calm");
  // the first pass is bright near the middle of its crossing
  const mid = (S.BEATS.pass1[0] + S.BEATS.pass1[1]) / 2, n = S.frameLights(mid, 16 / 9, out);
  let hot = 0; for (let i = 0; i < n; i++) hot = Math.max(hot, out[i * S.STRIDE + 5]);
  assert.ok(hot > 1.5, `pass 1 hot ${hot}`);   // v2: through frosted glass the head is wider and dimmer
});

test("frameLights: allocation-free score (fast enough for every frame)", () => {
  const out = new Float32Array(S.MAX_LIGHTS * S.STRIDE);
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) S.frameLights(i / 60, 16 / 9, out);
  assert.ok((performance.now() - t0) / 600 < 0.5, "under 0.5 ms a frame");
});

test("logoAt: hidden before the boom, sharp at focus, gone after the exit; the glint peaks at its beat", () => {
  const fit = S.fitLogo(898, 286, 16 / 9);
  assert.equal(S.logoAt(S.BEATS.hit - 0.1, fit).on, false);
  const atHit = S.logoAt(S.BEATS.hit + 0.01, fit);
  assert.ok(atHit.on && atHit.defocus > 0.01 && atHit.front < 0.3 && atHit.rimOmni > 0.9, "back-lit, soft, from all sides");
  const sharp = S.logoAt(S.BEATS.focus + 0.05, fit);
  assert.ok(sharp.defocus < 0.002 && sharp.front > 0.6);
  assert.ok(S.logoAt(S.BEATS.glint, fit).alpha === 1 && S.logoAt(S.BEATS.glint, fit).smearX === 0);
  // v3: on screen for at least 4 s, sharp (no defocus, no smear, full alpha) for at least 3.5 s
  let sharpS = 0, onS = 0;
  for (let t = S.BEATS.hit; t < S.LOGO_S; t += 0.01) { const L = S.logoAt(t, fit); if (L.alpha > 0.05) onS += 0.01; if (L.alpha > 0.99 && L.defocus < 0.001 && L.smearX < 0.01) sharpS += 0.01; }
  assert.ok(onS >= 4.0 && sharpS >= 3.5, `logo on ${onS.toFixed(2)} s, sharp ${sharpS.toFixed(2)} s`);
  const gone = S.logoAt(S.BEATS.exit[1] + 0.05, fit);
  assert.ok(gone.alpha < 0.01, "taken by the exit");
  assert.ok(S.logoAt(S.BEATS.glint + 0.04, fit).glint > 0.95);
  const ex = S.logoAt((S.BEATS.exit[0] + S.BEATS.exit[1]) / 2 + 0.05, fit);
  assert.ok(ex.smearX > 0 && ex.cx < fit.cx, "dragged to the left, smeared");
});

test("orbitAt: one round of the logo, outside its box", () => {
  const fit = S.fitLogo(898, 286, 16 / 9);
  const pts = Array.from({ length: 40 }, (_, i) => S.orbitAt(S.BEATS.orbit[0] + (i / 39) * (S.BEATS.orbit[1] - S.BEATS.orbit[0]), fit));
  for (const [x, y] of pts) assert.ok(((x - fit.cx) / (fit.hw * 1.16 + 0.03)) ** 2 + ((y - fit.cy) / (fit.hh * 1.9 + 0.05)) ** 2 > 0.98, "on the ellipse");
  let turn = 0;
  for (let i = 1; i < pts.length; i++) { let d = Math.atan2(pts[i][1] - fit.cy, pts[i][0]) - Math.atan2(pts[i - 1][1] - fit.cy, pts[i - 1][0]); d = ((d + Math.PI * 3) % (Math.PI * 2)) - Math.PI; turn += d; }
  assert.ok(Math.abs(Math.abs(turn) - Math.PI * 2) < 0.2, `one turn ${turn}`);
});

test("audioStart: the file's 0 meets the picture's 0; a late seat starts at its offset", () => {
  // context time 10 s at performance 5000 ms; the show starts at 6200 ms
  assert.deepEqual(S.audioStart({ contextTime: 10, performanceTime: 5000 }, 6200, 5000, 10), { when: 11.2, offset: 0 });
  // started 2 s ago: as soon as possible, 2 s (+ the lead) into the file
  const late = S.audioStart({ contextTime: 10, performanceTime: 5000 }, 3000, 5000, 10, { lead: 0.03 });
  assert.ok(Math.abs(late.when - 10.03) < 1e-9 && Math.abs(late.offset - 2.03) < 1e-9);
  // no output stamp: from currentTime and performance.now()
  assert.deepEqual(S.audioStart(null, 6000, 5000, 3), { when: 4, offset: 0 });
  assert.deepEqual(S.audioStart({ contextTime: 0, performanceTime: 0 }, 6000, 5000, 3), { when: 4, offset: 0 }, "a zero stamp (not started yet) is ignored");
});

test("show framework: a logo show is a third kind, 23 s fixed, plays for every scene, payload closed", () => {
  assert.ok(KINDS.includes("logo"));
  assert.equal(LENGTH.logo.min, LENGTH.logo.max);
  assert.equal(clampLength("logo", 4500), 23000);
  const { show, error } = startShow(null, { kind: "logo", payload: { img: "systems/invincible/assets/invincible-logo.webp", uuid: "Actor.x" }, tableMs: 3000 }, { now: 1000, lead: 1200, newId: () => "abcdef123456" });
  assert.equal(error, null);
  assert.equal(show.tableMs, 23000);
  assert.deepEqual(show.payload, { img: "systems/invincible/assets/invincible-logo.webp" }, "only the picture travels");
  assert.equal(normalizeShow(show).kind, "logo");
  assert.equal(show.sceneId, null); assert.equal(show.combatId, null);
  assert.deepEqual(sanitizePayload("logo", { img: "a/*.webp" }), { img: "" }, "a wildcard is no picture");
  assert.deepEqual(payloadImages("logo", show.payload), [], "the look loads its own picture");
  // the look's beats pass the framework's contract
  const tl = normalizeTimeline({ enterMs: 350, clashMs: S.BEATS.hit * 1000, exitMs: S.BEATS.fadeOut[0] * 1000 }, 23000, false);
  assert.equal(tl.clashMs, 17850); assert.equal(tl.endMs, 23000);
});

test("wiring: the player accepts the look and keeps the intro sound out of it; the writer has the op; strings in both languages", () => {
  assert.match(src("player.mjs"), /\["vs", "intro", "logo"\]\.includes\(kind\)/);
  assert.match(src("player.mjs"), /if \(kind === "logo"\) return;/);
  assert.match(src("show-writer.mjs"), /case "logo": return opLogo\(\);/);
  assert.match(src("index.mjs"), /P\.registerLook\("logo", logoLook\)/);
  assert.match(src("logo-intro.mjs"), /premountMs: \d{3}/, "premounted: the sound is scheduled ahead of the first frame");
  for (const f of ["en", "pl"]) {
    const L = JSON.parse(readFileSync(new URL(`../lang/${f}.json`, import.meta.url), "utf8"));
    for (const k of ["MTH.Show.Keys.logoPlay", "MTH.Show.Logo.Play", "MTH.Show.Settings.LogoImage.Name", "MTH.Show.Settings.LogoImage.Hint"]) assert.ok(L[k], `${f} ${k}`);
  }
});

console.log(`${passed} passed`);
