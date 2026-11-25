// Expressions phase 2, the pure parts: catalogue + prompts, sizing, cost, art-flag writes, chroma cutout, lossless PNG.
// Run from the module folder: node dev/test-expr-gen.mjs
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { CATALOG, GENERATED_KEYS, clauseFor, cleanLevel, anchorPrompt, expressionPrompt, keyFooter, KEY_COLORS, DEFAULT_KEY } from "../scripts/expr/catalog.mjs";
import { stems, itemId, rnd, setDir, fitRect, planJobs, missingKeys, estimateRun, overCap, calibrated, MEASURED_25, runSetId, runCost, runCostOf, RUN_PARTS } from "../scripts/expr/gen-plan.mjs";
import { genDepthCost } from "../scripts/expr/depth-plan.mjs";
import { normalizeArt, putAnchor, putExpression, revertExpression, setExpressionDepth, expressionStatus, resolveExpression, EMOTIONS, SET, MAX_HISTORY } from "../scripts/expr/art.mjs";
import { chromaCutout } from "../scripts/expr/chroma.mjs";
import { encodePng } from "../../moinens-ai-gen/scripts/depth/post.mjs";

let passed = 0;
const pending = [];
const test = (name, fn) => {
  const done = () => { passed++; console.log(`ok   ${name}`); };
  const fail = (e) => { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; };
  try { const r = fn(); if (r?.then) pending.push(r.then(done, fail)); else done(); } catch (e) { fail(e); }
};

// ---------------------------------------------------------------- catalogue + prompts
test("catalogue = the user's 9 (8 basic + determined), 3 levels each, level 2 by default; neutral is the anchor", () => {
  assert.deepEqual(Object.keys(CATALOG), [...EMOTIONS]);
  for (const k of EMOTIONS) assert.equal(CATALOG[k].length, 3, k);
  assert.deepEqual(GENERATED_KEYS, EMOTIONS.filter((k) => k !== "neutral"));
  assert.equal(GENERATED_KEYS.length, 8);
  assert.equal(clauseFor("angry"), "irritated, furrowed brows, firm scowl, hard eyes");
  assert.equal(clauseFor("angry", 3), "openly angry, deeply furrowed brows, gritted teeth, fierce glare");
  assert.equal(clauseFor("angry", 7), clauseFor("angry", 2));
  assert.equal(clauseFor("nope"), "");
  assert.equal(cleanLevel("3"), 3); assert.equal(cleanLevel(0), 2);
});

test("anchor prompt: the live-test recipe (same composition, flat key colour), key guard is the LAST part", () => {
  const p = anchorPrompt("cyan");
  assert.match(p, /^Using the reference image, repaint this exact character portrait/);
  assert.match(p, /exactly the same composition, crop, framing/);
  assert.match(p, /uniform flat pure cyan \(#00FFFF\)/);
  assert.ok(p.endsWith(keyFooter("cyan")));
  assert.match(keyFooter("cyan"), /shift any cyan element toward deep blue/);
  const m = anchorPrompt("magenta");
  assert.match(m, /#FF00FF/); assert.ok(!/cyan/.test(m), "no other key colour leaks in");
  assert.equal(anchorPrompt("bogus"), anchorPrompt(DEFAULT_KEY));
  assert.deepEqual(Object.keys(KEY_COLORS), ["cyan", "magenta", "green"]);
});

test("expression prompt: whole-image edit of the anchor, head and gaze may move (user §14), no 15° allowance, no head-patch wording", () => {
  const p = expressionPrompt(clauseFor("smile"));
  assert.ok(p.startsWith("Using the reference image, change the facial expression to: clear pleasant smile, relaxed happy eyes. "));
  assert.match(p, /The head and the gaze may move naturally with the emotion\./);
  assert.ok(!/15|degree/.test(p));
  assert.ok(!/patch|only the eyes/i.test(p));
  assert.equal(expressionPrompt("x."), expressionPrompt("x"), "no double full stop");
  for (const k of GENERATED_KEYS) for (const l of [1, 2, 3]) assert.ok(expressionPrompt(clauseFor(k, l)).includes(clauseFor(k, l)));
});

// ---------------------------------------------------------------- plan, names, sizing, cost
test("file names: raw / keyed / cutout stems, batch ids, random suffix", () => {
  assert.deepEqual(stems("smile", "ab12cd"), { raw: "smile.ab12cd_raw", keyed: "smile.ab12cd_key", cut: "smile.ab12cd" });
  assert.equal(itemId("smile", "ab12cd"), "smile-ab12cd");
  assert.match(itemId("anchor", rnd()), /^[A-Za-z0-9_-]{1,64}$/);
  let i = 0; const seq = () => [0, 0.5, 0.999][i++ % 3];
  assert.equal(rnd(3, seq), "as9");
  assert.equal(setDir("k3j9"), "moinens-talking-heads/sets/k3j9");
  for (const n of Object.values(stems("determined", rnd()))) assert.match(n, /^(?!\.)(?!.*\.\.)[A-Za-z0-9._-]{1,120}$/, "valid for ai-gen exactName");
});

test("fitRect: near-equal proportions are scaled whole (944x1680 -> 941x1672); different ones cover + centre cut", () => {
  const a = fitRect(944, 1680, 941, 1672);
  assert.deepEqual([a.sx, a.sy, a.sw, a.sh, a.stretch], [0, 0, 944, 1680, true]);
  assert.ok(a.diff < 0.002);
  const g = fitRect(864, 1536, 941, 1672);   // Gemini 9:16
  assert.equal(g.stretch, true);
  const wide = fitRect(1024, 1536, 941, 1672);  // 2:3 vs 0.563: too different -> crop the sides
  assert.equal(wide.stretch, false); assert.equal(wide.sy, 0); assert.equal(wide.sh, 1536);
  assert.ok(Math.abs(wide.sw / wide.sh - 941 / 1672) < 0.002); assert.equal(wide.sx, Math.round((1024 - wide.sw) / 2));
  const tall = fitRect(941, 2000, 941, 1672);
  assert.equal(tall.sx, 0); assert.equal(tall.sw, 941); assert.ok(Math.abs(tall.sh - 1672) <= 1);
});

test("planJobs: neutral is never an expression job (it is the anchor); levels and custom clauses", () => {
  const j = planJobs({ keys: ["neutral", "smile", "angry", "smile", "custom1"], levels: { angry: 3 }, clauses: { custom1: "winking" }, anchor: true, keyColor: "green" });
  assert.equal(j.anchor, true); assert.match(j.anchorPrompt, /#00FF00/);
  assert.deepEqual(j.items.map((i) => [i.key, i.level]), [["smile", 2], ["angry", 3], ["custom1", 2]]);
  assert.match(j.items[1].prompt, /openly angry/);
  assert.match(j.items[2].prompt, /change the facial expression to: winking\./);
  assert.equal(planJobs({ keys: ["unknownkey"] }).items.length, 0, "unknown key without a clause is skipped");
});

test("cost: anchor + N × per expression with the run's qualities; the per-run limit", () => {
  const calls = [];
  const est = ({ quality, count }) => { calls.push([quality, count]); return quality === "high" ? 0.0331 : 0.0131; };
  const r = estimateRun(planJobs({ keys: GENERATED_KEYS, anchor: true }), { anchorQuality: "high", quality: "medium" }, est);
  assert.equal(r.anchor, 0.0331); assert.equal(r.perExpression, 0.0131);
  assert.ok(Math.abs(r.expressions - 8 * 0.0131) < 1e-12); assert.ok(Math.abs(r.total - (0.0331 + 8 * 0.0131)) < 1e-12);
  assert.deepEqual(calls, [["high", 1], ["medium", 1]]);
  assert.equal(estimateRun(planJobs({ keys: [] }), {}, est).total, 0);
  assert.equal(overCap(0.14, 1), ""); assert.equal(overCap(1.2, 1), "cap"); assert.equal(overCap(5, 0), ""); assert.equal(overCap(5, ""), "");
});

// ---------------------------------------------------------------- art-flag writes
const anchorA = { img: "s/anchor.a1.png", depth: "s/anchor.a1_key-png-x.browser-1_depth.png", raw: "s/anchor.a1_raw.png", keyed: "s/anchor.a1_key.png", keyColor: "cyan", src: "w/p.webp", model: "gpt-image-2.5-flare", quality: "high", cost: 0.024, at: 1000 };
const expr = (k, r, extra = {}) => ({ img: `s/${k}.${r}.png`, depth: `s/${k}.${r}_d.png`, raw: `s/${k}.${r}_raw.png`, keyed: `s/${k}.${r}_key.png`, level: 2, model: "gpt-image-2.5-flare", quality: "medium", cost: 0.0105, at: 2000, anchorAt: 1000, ...extra });

test("putAnchor: the anchor becomes the neutral expression; set id + canvas; a v1 neutral goes to history", () => {
  const v1 = { cutout: "w/p_cut.webp", depth: "w/p_depth.webp", displayName: "Rudy" };
  const a = putAnchor(normalizeArt(v1), { setId: "k3j9x0pq", canvas: { w: 941, h: 1672 }, anchor: anchorA });
  const set = a.sets[SET];
  assert.equal(set.id, "k3j9x0pq"); assert.deepEqual(set.canvas, { w: 941, h: 1672 });
  assert.equal(set.anchor.keyed, anchorA.keyed); assert.equal(set.anchor.at, 1000);
  assert.equal(set.items.neutral.img, anchorA.img); assert.equal(set.items.neutral.depth, anchorA.depth); assert.equal(set.items.neutral.origin, "anchor");
  assert.equal(set.items.neutral.history[0].img, "w/p_cut.webp");
  assert.equal(set.default, "neutral"); assert.equal(a.displayName, "Rudy");
  assert.deepEqual(resolveExpression(a, null), { key: "neutral", img: anchorA.img, depth: anchorA.depth });
  // a second anchor keeps the first set id
  const b = putAnchor(a, { setId: "other", canvas: { w: 941, h: 1672 }, anchor: { ...anchorA, img: "s/anchor.b2.png", at: 3000 } });
  assert.equal(b.sets[SET].id, "k3j9x0pq"); assert.equal(b.sets[SET].items.neutral.history[0].img, anchorA.img);
});

test("putExpression: order follows the catalogue, history keeps MAX_HISTORY, fields survive normalizeArt", () => {
  let a = putAnchor(normalizeArt(null), { setId: "s1", canvas: { w: 941, h: 1672 }, anchor: anchorA });
  a = putExpression(a, "worry", expr("worry", "r1"));
  a = putExpression(a, "smile", expr("smile", "r1"));
  assert.deepEqual(a.sets[SET].order, ["neutral", "smile", "worry"]);
  for (const r of ["r2", "r3", "r4", "r5"]) a = putExpression(a, "smile", expr("smile", r, { level: 3 }));
  const it = a.sets[SET].items.smile;
  assert.equal(it.img, "s/smile.r5.png"); assert.equal(it.level, 3); assert.equal(it.origin, "gen"); assert.equal(it.cost, 0.0105);
  assert.equal(it.history.length, MAX_HISTORY);
  assert.deepEqual(it.history.map((h) => h.img), ["s/smile.r4.png", "s/smile.r3.png", "s/smile.r2.png"]);
  assert.ok(!("history" in it.history[0]), "history is flat");
  assert.throws(() => putExpression(a, "Bad Key", expr("x", "y")), /badKey/);
  const again = normalizeArt(JSON.parse(JSON.stringify(a)));
  assert.deepEqual(again, a, "a written flag reads back identically");
});

test("revertExpression: back to the previous files (free); the current one goes to the end of the history", () => {
  let a = putAnchor(normalizeArt(null), { setId: "s1", canvas: { w: 941, h: 1672 }, anchor: anchorA });
  a = putExpression(a, "sad", expr("sad", "r1"));
  a = putExpression(a, "sad", expr("sad", "r2", { level: 3 }));
  const b = revertExpression(a, "sad");
  assert.equal(b.sets[SET].items.sad.img, "s/sad.r1.png"); assert.equal(b.sets[SET].items.sad.level, 2);
  assert.deepEqual(b.sets[SET].items.sad.history.map((h) => h.img), ["s/sad.r2.png"]);
  assert.equal(revertExpression(putExpression(putAnchor(normalizeArt(null), { setId: "x", canvas: { w: 1, h: 1 }, anchor: anchorA }), "laugh", expr("laugh", "q")), "laugh"), null);
});

test("expressionStatus + setExpressionDepth: ok / flat / oldAnchor / missing / noAnchor", () => {
  let a = putAnchor(normalizeArt(null), { setId: "s1", canvas: { w: 941, h: 1672 }, anchor: anchorA });
  a = putExpression(a, "smile", expr("smile", "r1"));
  a = putExpression(a, "sad", expr("sad", "r1", { depth: "" }));
  assert.equal(expressionStatus(a, "neutral"), "ok");
  assert.equal(expressionStatus(a, "smile"), "ok");
  assert.equal(expressionStatus(a, "sad"), "flat");
  assert.equal(expressionStatus(a, "laugh"), "missing");
  a = setExpressionDepth(a, "sad", "s/sad_d.png");
  assert.equal(expressionStatus(a, "sad"), "ok");
  a = putAnchor(a, { canvas: { w: 941, h: 1672 }, anchor: { ...anchorA, img: "s/anchor.n.png", at: 5000 } });
  assert.equal(expressionStatus(a, "smile"), "oldAnchor");
  assert.equal(expressionStatus(a, "neutral"), "ok");
  const noAnchor = normalizeArt({ v: 2, sets: { base: { order: ["smile"], items: { smile: { img: "a.png", depth: "", origin: "gen" } } } } });
  assert.equal(expressionStatus(noAnchor, "smile"), "noAnchor");
  assert.equal(missingKeys(a).length, 6);
  const d0 = setExpressionDepth(a, "neutral", "");
  assert.equal(d0.sets[SET].anchor.depth, "", "the anchor's depth follows the neutral one");
});

test("an anchor without its keyed picture is not usable (dropped); bad values are filtered", () => {
  const a = normalizeArt({ v: 2, sets: { base: { anchor: { img: "x.png" }, order: ["smile"], items: { smile: { img: "a.png", level: 9, cost: -1, quality: "ultra", model: "<b>m</b>", history: "no" } } } } });
  assert.equal(a.sets[SET].anchor, null);
  const it = a.sets[SET].items.smile;
  assert.ok(!("level" in it) && !("cost" in it) && !("quality" in it) && !("history" in it));
  assert.equal(it.model, "bm/b", "only [\w.:/ -] kept (provider/model ids have a slash)");
});

// ---------------------------------------------------------------- chroma
/** w×h RGB image: key everywhere, a figure (disc + rectangle body to the bottom edge) in `fig` colour. */
function scene(w, h, key, fig, { hole = null, dark = false } = {}) {
  const px = new Uint8Array(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 3;
    const inHead = (x - w / 2) ** 2 + (y - h * 0.35) ** 2 < (w * 0.22) ** 2;
    const inBody = Math.abs(x - w / 2) < w * 0.3 && y > h * 0.5;
    let c = key;
    if (inHead || inBody) c = fig;
    if (hole && Math.abs(x - hole.x) <= hole.r && Math.abs(y - hole.y) <= hole.r) c = hole.c;
    if (dark && inBody && x % 7 === 0) c = [3, 3, 4];
    px.set(c, i);
  }
  return px;
}
const A = (r, w, x, y) => r.rgba[(y * w + x) * 4 + 3];

test("chroma: cyan key: background transparent, figure opaque, NO crop (output size = input size)", () => {
  const w = 120, h = 200, src = scene(w, h, [2, 252, 254], [200, 120, 90]);
  const r = chromaCutout(src, w, h, { channels: 3 });
  assert.ok(r);
  assert.equal(r.rgba.length, w * h * 4);
  assert.equal(A(r, w, 2, 2), 0); assert.equal(A(r, w, w - 3, h - 3), 0);
  assert.equal(A(r, w, w / 2, h * 0.35), 255); assert.equal(A(r, w, w / 2, h - 1), 255, "body touching the bottom edge stays");
  assert.deepEqual(r.stats.key.map(Math.round), [2, 252, 254]);
});

test("chroma: green key (24,240,20) from the roleplay cases, with the green hint; dark pixels inside the figure stay opaque", () => {
  const w = 100, h = 160, src = scene(w, h, [24, 240, 20], [180, 60, 150], { dark: true });
  const r = chromaCutout(src, w, h, { key: [0, 255, 0], channels: 3 });
  assert.ok(r);
  assert.equal(A(r, w, 1, 1), 0);
  for (let x = 0; x < w; x += 7) if (Math.abs(x - w / 2) < w * 0.28) assert.equal(A(r, w, x, h - 5), 255, `dark px at ${x}`);
});

test("chroma: holes: a key-coloured gap inside the figure stays transparent, a dark enclosed spot stays opaque", () => {
  const w = 120, h = 200;
  const gap = chromaCutout(scene(w, h, [0, 255, 255], [90, 60, 40], { hole: { x: 60, y: 70, r: 4, c: [0, 255, 255] } }), w, h, { channels: 3 });
  assert.equal(A(gap, w, 60, 70), 0, "hair gap shows the background");
  const spot = chromaCutout(scene(w, h, [0, 255, 255], [230, 200, 170], { hole: { x: 60, y: 70, r: 4, c: [0, 90, 90] } }), w, h, { channels: 3 });
  assert.equal(A(spot, w, 60, 70), 255, "an enclosed key-hued but much darker spot (luma off by > 30%) is part of the character, not a hole");
});

test("chroma: no key background -> null (the model ignored the key colour)", () => {
  const w = 60, h = 100, src = scene(w, h, [128, 128, 128], [200, 50, 50]);
  assert.equal(chromaCutout(src, w, h, { channels: 3 }), null);
  const noBg = new Uint8Array(w * h * 3).fill(0); for (let i = 0; i < w * h; i++) noBg.set([200, 30, 30], i * 3);
  assert.equal(chromaCutout(noBg, w, h, { channels: 3 }), null);
});

test("chroma: RGBA input (alpha ignored) gives the same result as RGB; transparent pixels carry the figure's bled colour, not the key", () => {
  const w = 80, h = 120, rgb = scene(w, h, [0, 255, 255], [200, 120, 90]);
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) { rgba.set(rgb.subarray(i * 3, i * 3 + 3), i * 4); rgba[i * 4 + 3] = 17; }
  const a = chromaCutout(rgb, w, h, { channels: 3 }), b = chromaCutout(rgba, w, h, { channels: 4 });
  assert.deepEqual([...a.rgba], [...b.rgba]);
  // a transparent pixel right next to the figure (bled) has the figure's colour, not cyan
  const y = Math.round(h * 0.75), xEdge = Math.round(w / 2 - w * 0.3) - 1;
  assert.equal(A(a, w, xEdge, y), 0);
  const i = (y * w + xEdge) * 4;
  assert.ok(a.rgba[i + 1] < 200 && a.rgba[i] > 100, `bled colour ${[...a.rgba.subarray(i, i + 3)]}`);
});

// ---------------------------------------------------------------- lossless PNG of a cutout
test("cutout PNG (ai-gen encodePng RGBA): decodes to the exact pixels; a=0 pixels keep their RGB", async () => {
  const w = 40, h = 64, r = chromaCutout(scene(w, h, [0, 255, 255], [200, 120, 90]), w, h, { channels: 3 });
  const png = Buffer.from(await encodePng({ width: w, height: h, colorType: 6, bitDepth: 8, raw: new Uint8Array(r.rgba.buffer) }));
  assert.equal(png[25], 6, "colour type RGBA");
  let o = 8; const idat = [];
  while (o < png.length) { const len = png.readUInt32BE(o), type = png.toString("latin1", o + 4, o + 8); if (type === "IDAT") idat.push(png.subarray(o + 8, o + 8 + len)); o += 12 + len; }
  const f = inflateSync(Buffer.concat(idat)), stride = w * 4, out = new Uint8Array(stride * h);
  const paeth = (a, b, c) => { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); return pa <= pb && pa <= pc ? a : pb <= pc ? b : c; };
  for (let y = 0; y < h; y++) for (let x = 0; x < stride; x++) {
    const a = x >= 4 ? out[y * stride + x - 4] : 0, b = y ? out[(y - 1) * stride + x] : 0, c = x >= 4 && y ? out[(y - 1) * stride + x - 4] : 0;
    out[y * stride + x] = (f[y * (stride + 1) + 1 + x] + paeth(a, b, c)) & 0xff;
  }
  assert.deepEqual([...out], [...r.rgba]);
  let zeroWithColour = 0;
  for (let i = 0; i < w * h; i++) if (out[i * 4 + 3] === 0 && (out[i * 4] || out[i * 4 + 1] || out[i * 4 + 2])) zeroWithColour++;
  assert.ok(zeroWithColour > 0, "transparent pixels kept their (bled) RGB");
});

// ---------------------------------------------------------------- measured 2.5 prices
test("calibrated: table guesses for gpt-image-2.5 use the measured batch prices; learned / other models untouched", () => {
  assert.deepEqual(calibrated(0.02, { model: "gpt-image-2.5-flare", quality: "medium", mode: "batch" }), { cost: MEASURED_25.medium, source: "measured" });
  assert.equal(calibrated(0.05, { model: "gpt-image-2.5-sunburst", quality: "high", mode: "sync" }).cost, MEASURED_25.high * 2);
  assert.deepEqual(calibrated(0.02, { model: "gpt-image-2.5-flare", quality: "medium", mode: "batch", source: "learned" }), { cost: 0.02, source: "learned" });
  assert.equal(calibrated(0.03, { model: "gpt-image-2.6-flare", quality: "medium" }).cost, 0.03);
  assert.equal(calibrated(0.01, { model: "gpt-image-2.5-flare", quality: "low" }).cost, 0.01);
  // the default run (anchor high + 8 medium, batch) at the measured prices
  const run = estimateRun(planJobs({ keys: GENERATED_KEYS, anchor: true }), {}, ({ quality, count }) => calibrated(1, { model: "gpt-image-2.5-flare", quality, mode: "batch" }).cost * count);
  assert.ok(Math.abs(run.total - (0.0243 + 8 * 0.0106)) < 1e-9 && run.total < 0.11);
});

// ---------------------------------------------------------------- run total (UX N3)
test("runCostOf: the total is everything the run pays for: pictures + depth maps + strip + pose, itemised", () => {
  // the live walkthrough's run: anchor high + 8 expressions medium, depth through the API for all 9, strip, pose
  const jobs = { ...planJobs({ keys: GENERATED_KEYS, anchor: true }), strip: true, pose: true };
  const est = { anchor: 0.0243, perExpression: 0.0106, expressions: 0.0106 * 8, depth: genDepthCost({ n: 9, perMap: 0.0102 }),
    strip: { cost: 0.011 }, pose: { cost: 0.046 } };
  const r = runCostOf(jobs, est);
  assert.deepEqual(r.parts.map((p) => p.part), [...RUN_PARTS]);
  assert.deepEqual(r.parts.map((p) => p.n), [1, 8, 9, 1, 1]);
  const sum = 0.0243 + 0.0848 + 0.0918 + 0.011 + 0.046;
  assert.ok(Math.abs(r.total - sum) < 1e-9, `${r.total} vs ${sum}`);
  assert.ok(r.total > est.anchor + est.expressions + 0.011 + 0.046 + 0.09, "the depth maps are in the total");
  assert.deepEqual(r.unknown, []);
  assert.equal(r.parts[2].per, 0.0102);
});
test("runCostOf: only what is in the run; strip / pose alone; no depth without the API engine", () => {
  const strip = runCostOf({ anchor: false, items: [], strip: true, pose: false }, { anchor: 0, expressions: 0, strip: { cost: 0.011 }, pose: { cost: 0.05 } });
  assert.deepEqual(strip.parts.map((p) => p.part), ["strip"]);
  assert.equal(strip.total, 0.011);
  const pics = runCostOf(planJobs({ keys: ["smile", "sad"] }), { anchor: 0, perExpression: 0.01, expressions: 0.02 });
  assert.deepEqual(pics.parts.map((p) => p.part), ["expressions"]);
  assert.equal(pics.total, 0.02);
  assert.equal(runCostOf({}, {}).total, 0);
});
test("runCost: a part without a price is never counted as 0 silently (listed in unknown)", () => {
  const noKey = genDepthCost({ n: 3, perMap: 0.01, hasKey: false });
  const r = runCostOf(planJobs({ keys: ["smile", "sad"], anchor: true }), { anchor: 0.024, perExpression: 0.01, expressions: 0.02, depth: noKey });
  assert.deepEqual(r.unknown, ["depth"]);
  assert.ok(Math.abs(r.total - 0.044) < 1e-9);
  assert.deepEqual(runCost({ strip: { n: 1, cost: undefined } }).unknown, ["strip"]);
  assert.deepEqual(runCost({ expressions: { n: 0, cost: 5 } }).parts, [], "an empty part is not shown");
});

// ---------------------------------------------------------------- set folder
test("runSetId / putAnchor: a set without an anchor (fixture, upload) gets a fresh folder with its first anchor", () => {
  assert.match(runSetId({ id: "fixture-x", items: {} }), /^[a-z0-9]{8}$/);
  assert.match(runSetId(null), /^[a-z0-9]{8}$/);
  assert.equal(runSetId({ id: "abc12345", anchor: { img: "a.png", keyed: "a_key.png" } }), "abc12345");
  const fixture = normalizeArt({ v: 2, sets: { base: { id: "fixture-x", canvas: { w: 10, h: 20 }, default: "neutral", order: ["neutral"],
    items: { neutral: { img: "f/neutral.webp", depth: "", origin: "fixture", at: 0 } } } } });
  const a1 = putAnchor(fixture, { setId: "newset01", canvas: { w: 10, h: 20 }, anchor: { img: "s/anchor.r.png", keyed: "s/anchor.r_key.png", at: 5 } });
  assert.equal(a1.sets.base.id, "newset01");
  const a2 = putAnchor(a1, { setId: "other002", canvas: { w: 10, h: 20 }, anchor: { img: "s/anchor.q.png", keyed: "s/anchor.q_key.png", at: 6 } });
  assert.equal(a2.sets.base.id, "newset01", "a set with an anchor keeps its folder");
});

await Promise.all(pending);
console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
