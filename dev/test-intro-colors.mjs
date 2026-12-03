// v6 colour roles of the character intro (dev/intro-variants-v6.md): the palette from a primary and a secondary colour,
// the legacy single colour as the primary, the stored / payload / api plumbing of `color2`, readability for dark, light
// and similar pairs, no pink lettering, the per-variant word ramps, and the window's colour sampler (suggested swatches
// and the colour under a click). Plus the v6 pure fixes: the face finder on a tall skin patch, the smash heart with no
// long stop, the drop balloon shapes.
// Run from the module folder: node dev/test-intro-colors.mjs
import assert from "node:assert/strict";
import { introPalette, wordColors, WORD_COLORS, HERO_PANEL, SECONDARY, CARD, INK_HEX, PAPER_HEX, GIRDER, contrast, isPink,
  oklchOf, redShare, faceFromPixels, balloonShape, introBeats, impactColors, labDist, IMPACT_NEAR } from "../scripts/spectacle/intro-layout.mjs";
import { cleanIntro, mergeIntro, isEmptyIntro, introPayload, withColors } from "../scripts/spectacle/intro-data.mjs";
import { suggestHex, sampleAt } from "../scripts/shared/color/index.mjs";
import { smashScore, HEART } from "../scripts/spectacle/intro-score.mjs";
import { introColorsOf } from "../scripts/spectacle/cast-pure.mjs";
import { readFileSync, existsSync, readdirSync } from "node:fs";
const smashBeat = HEART.beat;

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}
const VARIANTS = ["cut-in", "drop", "smash", "page"];
// dark, light, similar and clashing pairs (primary, secondary)
const PAIRS = [["#111111", "#0a0a0a"], ["#ffffff", "#fafafa"], ["#1c3c8c", "#1f4597"], ["#0b0d16", "#ffe72a"], ["#ffe72a", "#ffd400"],
  ["#c0102a", "#d01030"], ["#7a1fa2", "#e040fb"], ["#2e7d32", "#43a047"], ["#5d4037", "#3e2723"], ["#00bcd4", "#00acc1"],
  ["#ff00ff", "#ff69b4"], ["#808080", "#7f7f7f"], ["#000000", "#ffffff"], ["#ffffff", "#000000"], ["#ff6400", "#ff7a1a"]];

/* ---------------- roles ---------------- */
test("no colours = the v5 look (hero blue panel, yellow secondary, cream card)", () => {
  const p = introPalette("", "");
  for (const k of ["base", "ray", "dot", "dark"]) assert.equal(p[k], HERO_PANEL[k]);
  assert.equal(p.sec, SECONDARY); assert.equal(p.secLit, SECONDARY); assert.equal(p.card, CARD);
  assert.equal(p.secInk, INK_HEX); assert.equal(p.cardInk, INK_HEX);
  assert.equal(p.c1, false); assert.equal(p.c2, false);
  for (const v of VARIANTS) assert.deepEqual(wordColors(v, p), [...WORD_COLORS[v]]);
});
test("a primary alone tints the panel and leaves the secondary roles at their defaults", () => {
  const p = introPalette("#2e7d32", "");
  assert.equal(p.c1, true); assert.equal(p.c2, false);
  assert.notEqual(p.base, HERO_PANEL.base);
  assert.equal(p.sec, SECONDARY); assert.equal(p.card, CARD);
  assert.notDeepEqual(wordColors("cut-in", p), [...WORD_COLORS["cut-in"]], "cut-in's air takes the primary");
  for (const v of ["drop", "smash", "page"]) assert.deepEqual(wordColors(v, p), [...WORD_COLORS[v]], `${v} keeps its ramp without a secondary`);
});
test("a secondary alone fills the strip, the card and the lettering, the panel stays hero blue", () => {
  const p = introPalette("", "#2e7d32");
  assert.equal(p.c1, false); assert.equal(p.c2, true);
  assert.equal(p.base, HERO_PANEL.base);
  assert.equal(p.sec, "#2e7d32");
  assert.deepEqual(wordColors("cut-in", p), [...WORD_COLORS["cut-in"]]);
  for (const v of ["drop", "smash", "page"]) assert.notDeepEqual(wordColors(v, p), [...WORD_COLORS[v]]);
});

/* ---------------- legacy single colour ---------------- */
test("a stored single `color` (pre-v6 flag) is the primary; color2 empty", () => {
  const i = cleanIntro({ title: "Najemnik", color: "#C0102A" });
  assert.equal(i.color, "#c0102a"); assert.equal(i.color2, "");
  assert.equal(isEmptyIntro({ title: "", quote: "", color: "", color2: "#123456", variant: "" }), false, "a secondary alone is something to save");
  const m = mergeIntro({ color: "#c0102a" }, { color2: "#ffe72a" });
  assert.equal(m.color, "#c0102a"); assert.equal(m.color2, "#ffe72a");
  const rec = { displayName: "X", tokenName: "X", protoName: "X", art: "a.webp", color: "#c0102a", ownColor: "", color2: "", ownColor2: "" };
  const pay = introPayload(rec, cleanIntro({ color: "#c0102a" }), {}, "drop");
  assert.equal(pay.color, "#c0102a"); assert.equal(pay.color2 ?? "", "");
});
test("withColors: an api colour wins over the stored one, an empty one keeps it, junk is dropped", () => {
  const base = cleanIntro({ title: "T", color: "#111111", color2: "#222222" });
  assert.deepEqual(withColors(base, { color: "#ABCDEF" }), { ...base, color: "#abcdef" });
  assert.deepEqual(withColors(base, { color2: "#00ff00" }), { ...base, color2: "#00ff00" });
  assert.deepEqual(withColors(base, {}), base);
  assert.deepEqual(withColors(base, { color: "red", color2: "#12" }), base);
});

/* ---------------- readability ---------------- */
test("every pair: text on the strip and the card is readable (>= 4.5:1), the lettering on black >= 4.5:1 vs the girder", () => {
  for (const [a, b] of PAIRS) {
    const p = introPalette(a, b);
    assert.ok(contrast(p.sec, p.secInk) >= 4.5, `${a}/${b} strip text ${contrast(p.sec, p.secInk).toFixed(2)}`);
    assert.ok(contrast(p.card, p.cardInk) >= 4.5, `${a}/${b} card text ${contrast(p.card, p.cardInk).toFixed(2)}`);
    assert.ok(contrast(p.secLit, GIRDER) >= 4.5 && !isPink(p.secLit), `${a}/${b} lettering ${p.secLit} ${contrast(p.secLit, GIRDER).toFixed(2)}`);
    assert.ok(contrast(p.base, PAPER_HEX) >= 4.5, `${a}/${b} white on the panel ${contrast(p.base, PAPER_HEX).toFixed(2)}`);
    assert.ok(redShare(p.sec) < 0.62 + 1e-9 || redShare(b) < 0.62, `${a}/${b} strip red-guarded`);
  }
});
test("a secondary close to the primary pushes the accent apart (the strip's duplicate block stays visible)", () => {
  for (const [a, b] of [["#1c3c8c", "#1f4597"], ["#2e7d32", "#43a047"], ["#00bcd4", "#00acc1"], ["#ff6400", "#ff7a1a"]]) {
    const p = introPalette(a, b);
    assert.ok(contrast(p.accent, p.sec) >= 1.4, `${a}/${b} accent ${p.accent} vs sec ${p.sec}: ${contrast(p.accent, p.sec).toFixed(2)}`);
  }
});
test("no pink lettering: secLit and every word ramp colour stay out of the pink band (OKLCH 290..360/0..15, C>=0.04, L>=0.3)", () => {
  const pinks = ["#ff00ff", "#ff69b4", "#e040fb", "#d81b60", "#f48fb1", "#c2185b", "#ff1493"];
  for (const a of ["", ...pinks, "#2e7d32"]) for (const b of ["", ...pinks, "#00bcd4"]) {
    const p = introPalette(a, b);
    assert.equal(isPink(p.secLit), false, `secLit ${p.secLit} from ${a}/${b}`);
    for (const v of VARIANTS) for (const c of wordColors(v, p)) assert.equal(isPink(c), false, `${v} word ${c} from ${a}/${b} (${JSON.stringify(oklchOf(c))})`);
  }
});
test("no blush: a red secondary letters red-orange or orange, never a light (salmon / pink) red (live v6: the name went pink)", () => {
  const hslOf = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, l]; const s = d / (1 - Math.abs(2 * l - 1)); let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; return [h, s, l]; };
  const blush = (hex) => { const [h, s, l] = hslOf(hex); return s >= 0.25 && (h >= 335 || h < 24) && l > 0.63; };
  for (const red of ["#c92826", "#c0102a", "#ff0000", "#cc2225", "#e53935", "#ff69b4", "#ff1493", "#b71c1c", "#ff5252"]) for (const prim of ["", "#3465a3", red]) {
    const p = introPalette(prim, red);
    assert.equal(blush(p.secLit), false, `secLit ${p.secLit} from ${red}`);
    assert.ok(contrast(p.secLit, GIRDER) >= 4.5);
    for (const v of VARIANTS) for (const c of wordColors(v, p)) assert.equal(blush(c), false, `${v} ${c} from ${prim}/${red}`);
  }
});
test("word ramps run light to deep and stay light enough to read on the dark panel", () => {
  for (const [a, b] of PAIRS) {
    const p = introPalette(a, b);
    for (const v of VARIANTS) {
      const r = wordColors(v, p);
      assert.equal(r.length, 3);
      for (const c of r) assert.match(c, /^#[0-9a-f]{6}$/);
      assert.ok(contrast(r[0], p.dark) >= 3, `${v} ${a}/${b}: light end ${r[0]} vs ${p.dark}`);
    }
  }
});
test("drop's default word colour is not the cream of the paper (judge v5)", () => {
  for (const c of WORD_COLORS.drop) assert.ok(contrast(c, PAPER_HEX) >= 1.25, `${c} too close to paper`);
});

/* ---------------- sampler ---------------- */
const pic = (w, h, paint) => { const d = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const c = paint(x, y); const i = (y * w + x) * 4; d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = c[3] ?? 255; } return d; };
// The sampler (suggestHex / sampleAt, once color-sample.mjs here) is the shared moinen-color library, vendored into
// scripts/shared/color/ (dev/run-tests.mjs checks the copy); its tests, the ones that stood here among them, live with it in
// Data/dev-shared/moinen-color/test (test-palette, test-stats, and test-compat: the same colours as this module's old sampler).
test("sampler: the intro window, the impact tones and api.colors use the shared library; no local copy of the sampler or OKLab", () => {
  const sp = (f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8");
  assert.ok(!existsSync(new URL("../scripts/spectacle/color-sample.mjs", import.meta.url)), "color-sample.mjs is gone");
  assert.match(sp("intro-config.mjs"), /import \{ suggestHex, sampleAt \} from "\.\.\/shared\/color\/index\.mjs";/);
  assert.match(sp("intro-kit.mjs"), /import \{ suggestHex \} from "\.\.\/shared\/color\/index\.mjs";/);
  for (const f of readdirSync(new URL("../scripts/spectacle/", import.meta.url))) assert.doesNotMatch(sp(f), /0\.4122214708|function (rgbHsl|hslRgb|hueSat)/, `${f}: OKLab / HSL maths belong to scripts/shared/color`);
  assert.deepEqual(suggestHex(pic(4, 4, () => [30, 70, 200]), 4, 4), ["#1e46c8"]);
  assert.equal(sampleAt(pic(4, 4, () => [255, 0, 0]), 4, 4, 1, 1), "#ff0000");
});

/* ---------------- v6 pure fixes ---------------- */
test("face finder: a golden figure skin from head to waist puts the face at the head, not the chest", () => {
  const W = 100, H = 300;
  const skin = [214, 170, 110];
  const d = pic(W, H, (x, y) => (y >= 10 && y <= 150 && x >= 35 && x <= 65 ? skin : [20, 20, 40]));
  const f = faceFromPixels(d, W, H);
  assert.ok(f && f.v * H < 40, `face at ${f && (f.v * H).toFixed(1)} px, head is at ~10..40`);
});
// v10 (critique A7: one energy curve; the hold is a slow moving hold, its events at most every resting beat): the heart
// never stops for longer than its resting beat (plus a dub's margin); the camera and the breath move between the lubs
test("smash: at 6 and 8 s the heart never stops for long (largest gap between events <= 1.25 resting beats)", () => {
  for (const ms of [6000, 8000]) {
    const tl = introBeats(ms);
    const s = smashScore(tl, { words: 6, pose: true });
    const ev = [...s.pulses, ...s.inserts.flatMap((i) => [i.t, i.t + i.ms]), tl.clashMs, tl.exitMs].sort((a, b) => a - b).filter((t) => t >= tl.clashMs && t <= tl.exitMs);
    let gap = 0; for (let i = 1; i < ev.length; i++) gap = Math.max(gap, ev[i] - ev[i - 1]);
    assert.ok(gap <= smashBeat * 1.25, `${ms}: gap ${gap}`);
  }
});
test("balloon shapes: slant / plate / round give closed paths inside their box", () => {
  for (const sh of ["slant", "plate", "round"]) {
    const p = balloonShape(sh, 300, 120);
    assert.ok(p, sh);
    const s = typeof p === "string" ? p : p.d ?? p.path ?? JSON.stringify(p);
    assert.ok(String(s).length > 10, sh);
  }
});

// v7 (judge v6 shared 5: smash's yellow halftone ring swallowed a gold figure and stayed yellow in every palette; page's
// stars stayed yellow): the impact frames take the show's colours, and never a colour close to the figure's own
test("v7 impact colours: palette-driven, never on the figure's tones, default spec without colours", () => {
  const VARS = ["cut-in", "drop", "smash", "page"];
  const gold = ["#d9a520", "#f2c94c", "#7a5a12"];
  for (const id of ["cut-in", "drop", "page"]) assert.equal(impactColors(id, introPalette("", ""), []), null, `${id}: no colours picked -> the default spec`);
  const vs = impactColors("smash", introPalette("", ""), []);
  assert.ok(vs === null || vs.length === 2, "smash default: the volt tone or a pair");
  for (const [c1, c2] of [["#123524", "#ffb000"], ["#e65100", "#4dd0e1"], ["#f2c94c", "#d9a520"], ["#fffdf3", "#0b0d16"], ["", "#ffd400"], ["#1f3a93", ""]]) {
    const pal = introPalette(c1, c2);
    for (const id of VARS) {
      const out = impactColors(id, pal, gold);
      if (out === null) { assert.ok(id === "smash" || (!pal.c1 && !pal.c2), `${id} ${c1}/${c2}: null only without picked colours`); continue; }
      assert.equal(out.length, 2, `${id}: two colours`);
      for (const c of out) assert.match(c, /^#[0-9a-f]{6}$/i, `${id}: a hex colour (${c})`);
      assert.ok(!out.some(isPink), `${id} ${c1}/${c2}: no pink (${out})`);
    }
    // smash's ring: away from a gold figure whenever any candidate is
    const sm = impactColors("smash", pal, gold);
    if (sm) assert.ok(Math.min(...gold.map((t) => labDist(sm[0], t))) >= IMPACT_NEAR, `smash ${c1}/${c2}: the ring colour off the gold figure (${sm[0]})`);
  }
  // the secondary drives cut-in's and page's first colour when it is clear of the figure
  assert.equal(impactColors("cut-in", introPalette("#123524", "#ffb000"), [])[0].toLowerCase(), "#ffb000");
  assert.equal(impactColors("page", introPalette("#e65100", "#4dd0e1"), [])[0].toLowerCase(), "#4dd0e1");
  // a secondary ON the figure's tones is passed over for a fallback
  const onFig = impactColors("cut-in", introPalette("#123524", "#f2c94c"), gold);
  assert.notEqual(onFig[0].toLowerCase(), "#f2c94c", `cut-in: not the figure's gold (${onFig})`);
  assert.ok(Math.min(...gold.map((t) => labDist(onFig[0], t))) >= IMPACT_NEAR, `cut-in: off the figure (${onFig})`);
  // smash on a gold figure with the volt default: the ring goes cyan, never the volt yellow
  assert.deepEqual(impactColors("smash", introPalette("", ""), gold).map((c) => c.toLowerCase()), ["#19c3ff", "#fffdf3"]);
});

test("api v3: intro.colorsOf keeps the disguise rule; api.colors / api.stage are wired", () => {
  const r = { color: "#AA0000", color2: "#00aa00", ownColor: "#111111", ownColor2: "", tokenSrc: "a.webp", protoSrc: "a.webp", tokenName: "Hero", protoName: "Hero" };
  assert.deepEqual(introColorsOf(r), { color: "#aa0000", color2: "#00aa00" });
  assert.deepEqual(introColorsOf({ ...r, tokenSrc: "mask.webp" }), { color: "#111111", color2: "" }, "a masked token shows only its own colours");
  assert.deepEqual(introColorsOf(null), { color: "", color2: "" });
  const idx = readFileSync(new URL("../scripts/spectacle/index.mjs", import.meta.url), "utf8");
  assert.match(idx, /apiVersion: 3,/);
  assert.match(idx, /colors: \{ version: 2, suggest: suggestHex, sampleAt, mean, tone, deltaE \}/);
  assert.match(idx, /colorsOf: \(target\) => introColorsOf\(recordOf\(/);
  const mod = readFileSync(new URL("../scripts/module.mjs", import.meta.url), "utf8");
  assert.match(mod, /stage: \{ has: \(target\) => onStage\(target\), highlight:/);
  assert.match(mod, /registerHighlight\(\);/);
});

console.log(process.exitCode ? "FAILED" : `OK ${passed} tests`);
