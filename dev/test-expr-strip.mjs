// VS eye strip (workshop), the pure parts: prompt, crop maths, names, errors, status, batch failures, art-flag writes.
// Run from the module folder: node dev/test-expr-strip.mjs
import assert from "node:assert/strict";
import {
  STRIP_KEY, STRIP_RATIO, STRIP_GEN, DEFAULT_CROP, STRIP_DEFAULTS, stripPrompt, cleanCrop, stripRect, cropRange, refSize, stripStems,
  stripErrorCode, stripRefOf, stripStatus, stripBatchFailures
} from "../scripts/expr/strip.mjs";
import { normalizeArt, putStrip, recropStrip, revertStrip, setStripError, MAX_HISTORY } from "../scripts/expr/art.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

test("prompt: the prototype's text (reference's own comic style, eyes on the midline, no bars, no text)", () => {
  const p = stripPrompt();
  assert.match(p, /^Using the reference image, draw a single wide horizontal strip in the SAME art style as the reference/);
  assert.match(p, /keep both eyes exactly on the horizontal midline/);
  assert.match(p, /NO letterbox bars/);
  assert.match(p, /Do not add: the word "VS", any text/);
  assert.ok(!/anime/i.test(p), "not the roleplay app's anime style");
  assert.equal(STRIP_RATIO, 4);
  assert.deepEqual({ ...STRIP_GEN }, { w: 1536, h: 1024 });
  assert.deepEqual({ ...STRIP_DEFAULTS }, { provider: "openai", model: "gpt-image-2.5-sunburst", quality: "medium" });
});

test("cleanCrop: 0..1, numbers and slider strings, else the default", () => {
  assert.equal(cleanCrop(0.3), 0.3);
  assert.equal(cleanCrop("0.52"), 0.52);
  assert.equal(cleanCrop(-1), 0); assert.equal(cleanCrop(7), 1);
  for (const v of [undefined, null, "", "x", NaN, Infinity, {}]) assert.equal(cleanCrop(v), DEFAULT_CROP, String(v));
});

test("stripRect: full width, width/4 high, centred on crop, clamped inside the picture", () => {
  const r = stripRect(1536, 1024, 0.5);
  assert.deepEqual(r, { sx: 0, sy: 320, sw: 1536, sh: 384, center: 0.5 });
  assert.equal(stripRect(1536, 1024, 0.35).sy, Math.round(0.35 * 1024 - 192));
  const top = stripRect(1536, 1024, 0);
  assert.equal(top.sy, 0); assert.equal(top.center, 192 / 1024);
  const bottom = stripRect(1536, 1024, 1);
  assert.equal(bottom.sy, 1024 - 384); assert.equal(bottom.sh, 384);
  const wide = stripRect(2000, 300, 0.5);   // already wider than 4 : 1: the whole height
  assert.equal(wide.sh, 300); assert.equal(wide.sy, 0);
  const d = stripRect(1536, 1024);
  assert.ok(Math.abs(d.center - DEFAULT_CROP) < 1 / 1024 + 1e-9);
  assert.equal(d.sw / d.sh, 4);
});

test("cropRange: the slider keeps the band inside the picture", () => {
  const r = cropRange(1536, 1024);
  assert.equal(r.band, 0.375);
  assert.equal(r.min, 0.1875); assert.equal(r.max, 0.8125);
  assert.ok(DEFAULT_CROP >= r.min && DEFAULT_CROP <= r.max);
  assert.deepEqual(cropRange(2000, 300), { min: 0.5, max: 0.5, band: 1 });
});

test("refSize: longest side 1024, never enlarged", () => {
  assert.deepEqual(refSize(944, 1680), { w: 575, h: 1024 });
  assert.deepEqual(refSize(512, 768), { w: 512, h: 768 });
});

test("stripStems: raw keeps the provider bytes, each band centre gets its own name", () => {
  const s = stripStems("atom-eve-abc123", "x1y2z3", 0.4375);
  assert.deepEqual(s, { raw: "atom-eve-abc123.x1y2z3_raw", band: "atom-eve-abc123.x1y2z3.c438" });
  assert.notEqual(stripStems("a", "r", 0.4).band, stripStems("a", "r", 0.41).band);
  assert.equal(stripStems("bad/name: x", "r").raw, "bad-name--x.r_raw");
  assert.equal(stripStems("", "r").raw, "strip.r_raw");
});

test("stripErrorCode: OpenAI's moderation block (sync message, batch row) is 'moderation', anything else 'failed'", () => {
  assert.equal(stripErrorCode(new Error("OpenAI gpt-image-2.5-sunburst HTTP 400: Your request was rejected by the safety system. If you believe this is an error, contact us")), "moderation");
  assert.equal(stripErrorCode({ code: "moderation_block", message: "x" }), "moderation");
  assert.equal(stripErrorCode("moderation_block"), "moderation");
  assert.equal(stripErrorCode(new Error("OpenAI HTTP 500: server error")), "failed");
  assert.equal(stripErrorCode(new Error("Could not save the image")), "failed");
  assert.equal(stripErrorCode(null), "failed");
});

test("stripRefOf: the anchor cutout when the set has one, else the portrait, else null", () => {
  assert.deepEqual(stripRefOf({ anchor: { img: "s/anchor.png", keyed: "s/anchor_key.png" } }, "p.webp"), { path: "s/anchor.png", source: "anchor" });
  assert.deepEqual(stripRefOf({ anchor: null }, "p.webp"), { path: "p.webp", source: "portrait" });
  assert.equal(stripRefOf({}, ""), null);
});

const RAW = "moinens-talking-heads/strips/eve-1.aaaaaa_raw.png";
const BAND = "moinens-talking-heads/strips/eve-1.aaaaaa.c440.png";
const gen = (over = {}) => ({ img: BAND, raw: RAW, crop: 0.44, model: "gpt-image-2.5-sunburst", quality: "medium", cost: 0.0102, at: 100, ...over });

test("art flag: vsStripGen survives normalizeArt cleaned; garbage and bad paths go", () => {
  const a = normalizeArt({ v: 2, sets: {}, vsStrip: BAND, vsStripGen: { raw: RAW, crop: 9, model: "m<x>", quality: "nope", cost: -1, at: 5, error: { code: "moderation", text: "x".repeat(400), at: 7 }, history: [{ img: "data:x" }, { img: "a.png", raw: "javascript:x", crop: 0.3 }] } });
  assert.equal(a.vsStrip, BAND);
  assert.equal(a.vsStripGen.raw, RAW);
  assert.equal(a.vsStripGen.crop, 1);
  assert.equal(a.vsStripGen.model, "mx");
  assert.equal(a.vsStripGen.quality, undefined);
  assert.equal(a.vsStripGen.cost, undefined);
  assert.equal(a.vsStripGen.error.code, "moderation");
  assert.equal(a.vsStripGen.error.text.length, 300);
  assert.deepEqual(a.vsStripGen.history, [{ img: "a.png" }]);
  assert.equal(normalizeArt({ vsStripGen: "x" }).vsStripGen, undefined);
  assert.equal(normalizeArt({ vsStripGen: {} }).vsStripGen, undefined);
  assert.equal(normalizeArt({ vsStripGen: { error: { code: "weird" } } }).vsStripGen, undefined);
});

test("art flag: introPose (the intro's pose picture) survives normalizeArt; bad paths go", () => {
  assert.equal(normalizeArt({ v: 2, sets: {}, introPose: "moinens-talking-heads/poses/eve.png" }).introPose, "moinens-talking-heads/poses/eve.png");
  assert.equal(normalizeArt({ cutout: "a.png", introPose: "p.png" }).introPose, "p.png", "v1 flags keep it too");
  for (const bad of ["javascript:x", "", 7, null, { a: 1 }]) assert.equal(normalizeArt({ v: 2, sets: {}, introPose: bad }).introPose, undefined, String(bad));
});

test("putStrip: sets art.vsStrip + the raw picture, the old strip goes to the history (MAX_HISTORY), the error is cleared", () => {
  let a = normalizeArt({ v: 2, sets: {}, vsStrip: "worlds/x/manual.webp", vsStripGen: { error: { code: "failed", text: "boom", at: 1 } } });
  a = putStrip(a, gen());
  assert.equal(a.vsStrip, BAND);
  assert.equal(a.vsStripGen.raw, RAW);
  assert.equal(a.vsStripGen.error, undefined);
  assert.deepEqual(a.vsStripGen.history, [{ img: "worlds/x/manual.webp" }]);
  for (let i = 2; i < 7; i++) a = putStrip(a, gen({ img: `s/b${i}.png`, raw: `s/r${i}.png`, at: i }));
  assert.equal(a.vsStrip, "s/b6.png");
  assert.equal(a.vsStripGen.history.length, MAX_HISTORY);
  assert.equal(a.vsStripGen.history[0].img, "s/b5.png");
  assert.equal(a.vsStripGen.history[0].raw, "s/r5.png");
  assert.ok(!a.vsStripGen.history.some((h) => h.history), "no nested history");
});

test("recropStrip: a new band from the same raw picture; nothing without a raw picture", () => {
  const a = putStrip(normalizeArt({}), gen());
  const b = recropStrip(a, { img: "s/eve.c350.png", crop: 0.35 });
  assert.equal(b.vsStrip, "s/eve.c350.png");
  assert.equal(b.vsStripGen.crop, 0.35);
  assert.equal(b.vsStripGen.raw, RAW);
  assert.equal(b.vsStripGen.history, undefined, "a re-crop is not a new version");
  assert.equal(recropStrip(normalizeArt({ vsStrip: "manual.webp" }), { img: "x.png", crop: 0.3 }), null);
});

test("revertStrip: back to the previous strip, the current one goes to the end of the history; null when none", () => {
  let a = putStrip(normalizeArt({}), gen());
  assert.equal(revertStrip(a), null);
  a = putStrip(a, gen({ img: "s/new.png", raw: "s/new_raw.png", crop: 0.5 }));
  const b = revertStrip(a);
  assert.equal(b.vsStrip, BAND);
  assert.equal(b.vsStripGen.raw, RAW);
  assert.equal(b.vsStripGen.crop, 0.44);
  assert.deepEqual(b.vsStripGen.history.map((h) => h.img), ["s/new.png"]);
  const c = revertStrip(b);
  assert.equal(c.vsStrip, "s/new.png");
  assert.equal(c.vsStripGen.crop, 0.5);
});

test("setStripError + stripStatus: a refusal is remembered, an existing strip stays usable", () => {
  let a = normalizeArt({});
  assert.equal(stripStatus(a), "missing");
  a = setStripError(a, { code: "moderation", text: "rejected by the safety system", at: 3 });
  assert.equal(stripStatus(a), "refused");
  assert.equal(a.vsStrip, undefined);
  assert.equal(stripStatus(setStripError(normalizeArt({}), { code: "x", text: "500" })), "failed");
  const made = putStrip(normalizeArt({}), gen());
  assert.equal(stripStatus(made), "ok");
  const refusedAfter = setStripError(made, { code: "moderation", text: "no" });
  assert.equal(stripStatus(refusedAfter), "ok");
  assert.equal(refusedAfter.vsStrip, BAND);
  assert.equal(refusedAfter.vsStripGen.error.code, "moderation");
  assert.equal(setStripError(refusedAfter, null).vsStripGen.error, undefined);
  assert.equal(stripStatus(normalizeArt({ vsStrip: "worlds/x/hand.webp" })), "manual");
});

test("stripBatchFailures: our strip items of a finished batch, with the moderation code", () => {
  const APPLY = "moinens-talking-heads.expr";
  const item = (id, kind, uuid) => ({ id, meta: { apply: APPLY, payload: { kind, actorUuid: uuid } } });
  const rec = {
    status: "done",
    items: [item("strip-a", STRIP_KEY, "Actor.a"), item("strip-b", STRIP_KEY, "Actor.b"), item("smile-c", "expr", "Actor.c"), { id: "o", meta: { apply: "other", payload: { kind: STRIP_KEY } } }],
    failed: [{ id: "strip-a", error: "Your request was rejected by the safety system." }, { id: "smile-c", error: "x" }, { id: "o", error: "y" }],
    ingest: { ids: ["strip-b"] }
  };
  assert.deepEqual(stripBatchFailures(rec, APPLY), [{ actorUuid: "Actor.a", error: "Your request was rejected by the safety system.", code: "moderation" }]);
  assert.deepEqual(stripBatchFailures({ ...rec, status: "pending" }, APPLY), []);
  const broken = { status: "error", error: "Batch expired", items: [item("strip-z", STRIP_KEY, "Actor.z")], failed: [] };
  assert.deepEqual(stripBatchFailures(broken, APPLY), [{ actorUuid: "Actor.z", error: "Batch expired", code: "failed" }]);
  assert.deepEqual(stripBatchFailures(null, APPLY), []);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
