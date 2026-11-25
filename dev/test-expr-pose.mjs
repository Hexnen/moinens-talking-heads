// Character intro pose (workshop), the pure parts: prompt, cost, reference, names, status, batch failures, art-flag writes.
// Run from the module folder: node dev/test-expr-pose.mjs
import assert from "node:assert/strict";
import {
  POSE_KEY, POSE_GEN, POSE_DIR, POSE_DEFAULTS, POSE_HISTORY, POSE_MEASURED, POSE_REF_MAX_EDGE, POSE_OUTFIT_CLAUSE, POSE_SHEET_CLAUSE, POSE_FRAMING_CLAUSE,
  posePrompt, poseCost, poseRefOf, poseRefPaths, poseStems, poseStatus, poseBatchFailures
} from "../scripts/expr/pose.mjs";
import { stripBatchFailures, STRIP_KEY } from "../scripts/expr/strip.mjs";
import { keyFooter } from "../scripts/expr/catalog.mjs";
import { normalizeArt, putPose, pickPose, clearPose, setPoseError } from "../scripts/expr/art.mjs";

const RAW = "moinens-talking-heads/poses/omni-1.aaaaaa_raw.png";
const CUT = "moinens-talking-heads/poses/omni-1.aaaaaa.png";
const gen = (over = {}) => ({ img: CUT, raw: RAW, keyColor: "green", model: "gpt-image-2.5-sunburst", quality: "medium", cost: 0.0115, at: 100, ...over });

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

test("constants: the prototype's size, folder and the user's defaults (2.6 Sunburst low: no Batch API, so Now)", () => {
  assert.equal(POSE_KEY, "pose");
  assert.deepEqual({ ...POSE_GEN }, { w: 1024, h: 1536 });
  assert.equal(POSE_DIR, "moinens-talking-heads/poses");
  assert.deepEqual({ ...POSE_DEFAULTS }, { provider: "openai", model: "gpt-image-2.6-sunburst", quality: "medium" });
  assert.ok(POSE_HISTORY >= 3);
  assert.ok(POSE_REF_MAX_EDGE >= 1536, "the prototype sent the 864x1536 anchor at full size");
});

test("prompt: the prototype's text (JoJo-style pose in the reference's own style, flat key colour, key footer last)", () => {
  for (const k of ["cyan", "green", "magenta"]) {
    const p = posePrompt(k);
    assert.match(p, /^Using the reference image, draw this SAME character striking a dramatic, flamboyant pose/);
    assert.match(p, /never in a manga style/);
    assert.ok(p.includes(POSE_FRAMING_CLAUSE + "No text,"), "whole-figure framing, then the prototype's no-text list");
    assert.ok(!/at least the knees/.test(p), "the old knee framing is gone");
    assert.match(p, /no floor, no cast shadow\./);
    assert.ok(p.endsWith(keyFooter(k)), `${k}: the key-colour guard is the last part`);
  }
  assert.match(posePrompt("green"), /flat pure green \(#00FF00\)/);
  assert.match(posePrompt("nope"), /flat pure cyan \(#00FFFF\)/, "unknown key -> cyan");
});

test("prompt: the user's outfit + anatomy clause right after 'Keep the same face...'; the sheet clause only with a sheet", () => {
  const keep = "Keep the same face, identity, age, body type, hairstyle, outfit and colours as the reference. ";
  const p = posePrompt("cyan");
  assert.ok(p.includes(keep + POSE_OUTFIT_CLAUSE + POSE_FRAMING_CLAUSE), "outfit clause directly after the keep sentence");
  assert.equal(POSE_FRAMING_CLAUSE, "Framing: the WHOLE figure from the top of the head to the soles of both feet, entirely inside the frame, with clear empty background on every side, including a margin below the feet; nothing cut by any edge. ");
  assert.match(POSE_OUTFIT_CLAUSE, /^Copy the outfit EXACTLY as designed in the reference: the same cut, the same coverage/);
  assert.match(POSE_OUTFIT_CLAUSE, /exactly two arms and two legs, each limb clearly attached to the body; no extra or duplicated limbs\. $/);
  assert.ok(!p.includes(POSE_SHEET_CLAUSE));
  const s = posePrompt("green", { sheet: true });
  assert.ok(s.includes(keep + POSE_SHEET_CLAUSE + POSE_OUTFIT_CLAUSE), "with a sheet: the sheet clause, then the outfit clause");
  assert.match(POSE_SHEET_CLAUSE, /SECOND is the character's full-body reference sheet: take the COMPLETE outfit/);
  assert.ok(s.endsWith(keyFooter("green")));
});

test("poseCost: measured figures for 2.5 Sunburst while ai-gen only guesses (sync = top of range, batch = half)", () => {
  assert.deepEqual(poseCost(0.5, { model: "gpt-image-2.5-sunburst", quality: "medium", mode: "now", source: "table" }), { cost: POSE_MEASURED.medium, source: "measured" });
  assert.deepEqual(poseCost(0.5, { model: "gpt-image-2.5-sunburst", quality: "high", mode: "batch", source: "table" }), { cost: POSE_MEASURED.high / 2, source: "measured" });
  assert.equal(poseCost(0.5, { model: "gpt-image-2.5-sunburst", quality: "low", mode: "batch" }).cost, POSE_MEASURED.low / 2);
  assert.ok(POSE_MEASURED.low >= 0.012 && POSE_MEASURED.low <= 0.017);
  assert.ok(POSE_MEASURED.medium >= 0.018 && POSE_MEASURED.medium <= 0.023);
  assert.ok(POSE_MEASURED.high >= 0.049 && POSE_MEASURED.high <= 0.053);
  // ai-gen learned figures win; other models fall back (to calibrated() when given, else the table figure)
  assert.deepEqual(poseCost(0.03, { model: "gpt-image-2.5-sunburst", quality: "medium", source: "learned" }), { cost: 0.03, source: "learned" });
  assert.deepEqual(poseCost(0.03, { model: "gpt-image-2.5-flare", quality: "medium", source: "table" }, { cost: 0.0106, source: "measured" }), { cost: 0.0106, source: "measured" });
  assert.deepEqual(poseCost(0.04, { model: "gemini-x", quality: "auto" }), { cost: 0.04, source: "table" });
});

test("poseRefOf: the anchor's KEYED picture with its key colour, else the portrait with the workshop's colour, else null", () => {
  const set = { anchor: { img: "s/anchor.png", keyed: "s/anchor_key.png", keyColor: "green" } };
  assert.deepEqual(poseRefOf(set, "p.webp", "cyan"), { path: "s/anchor_key.png", source: "anchor", keyColor: "green" });
  assert.deepEqual(poseRefOf({ anchor: null }, "p.webp", "magenta"), { path: "p.webp", source: "portrait", keyColor: "magenta" });
  assert.deepEqual(poseRefOf({}, "p.webp", "weird"), { path: "p.webp", source: "portrait", keyColor: "cyan" });
  assert.equal(poseRefOf({}, "", "cyan"), null);
});

test("poseRefOf + poseRefPaths: the reference sheet (art.refSheet) rides along as the second reference", () => {
  const set = { anchor: { img: "s/anchor.png", keyed: "s/anchor_key.png", keyColor: "cyan" } };
  const r = poseRefOf(set, "p.webp", "cyan", "sheets/szara.png");
  assert.equal(r.sheet, "sheets/szara.png");
  assert.deepEqual(poseRefPaths(r), ["s/anchor_key.png", "sheets/szara.png"]);
  assert.deepEqual(poseRefPaths(poseRefOf({}, "p.webp", "cyan", "sheets/x.png")), ["p.webp", "sheets/x.png"]);
  assert.deepEqual(poseRefPaths(poseRefOf(set, "p.webp", "cyan")), ["s/anchor_key.png"], "no sheet = one reference");
  assert.equal(poseRefOf(set, "p.webp", "cyan", "s/anchor_key.png").sheet, undefined, "never the same picture twice");
  assert.equal(poseRefOf({}, "", "cyan", "sheets/x.png"), null, "a sheet alone is not enough");
  assert.deepEqual(poseRefPaths(null), []);
});

test("art flag: refSheet (the character reference sheet) survives normalizeArt and every write; bad paths go", () => {
  assert.equal(normalizeArt({ v: 2, sets: {}, refSheet: "moinens-talking-heads/sheets/szara.png" }).refSheet, "moinens-talking-heads/sheets/szara.png");
  assert.equal(normalizeArt({ cutout: "a.png", refSheet: "s.png" }).refSheet, "s.png", "v1 flags keep it too");
  for (const bad of ["javascript:x", "", 7, null, { a: 1 }]) assert.equal(normalizeArt({ v: 2, sets: {}, refSheet: bad }).refSheet, undefined, String(bad));
  const a = putPose(normalizeArt({ refSheet: "s.png" }), gen());
  assert.equal(a.refSheet, "s.png");
  assert.equal(clearPose(a).refSheet, "s.png");
});

test("poseStems: raw keeps the provider bytes, the cutout its own name; unsafe characters go", () => {
  assert.deepEqual(poseStems("omni-man-abc123", "x1y2z3"), { raw: "omni-man-abc123.x1y2z3_raw", cut: "omni-man-abc123.x1y2z3" });
  assert.equal(poseStems("bad/name: x", "r").raw, "bad-name--x.r_raw");
  assert.equal(poseStems("", "r").cut, "pose.r");
});

test("poseBatchFailures: only our pose items; the strip helper still sees only strips", () => {
  const APPLY = "moinens-talking-heads.expr";
  const item = (id, kind, uuid) => ({ id, meta: { apply: APPLY, payload: { kind, actorUuid: uuid } } });
  const rec = {
    status: "done",
    items: [item("pose-a", POSE_KEY, "Actor.a"), item("pose-b", POSE_KEY, "Actor.b"), item("strip-c", STRIP_KEY, "Actor.c"), { id: "o", meta: { apply: "other", payload: { kind: POSE_KEY } } }],
    failed: [{ id: "pose-a", error: "Your request was rejected by the safety system." }, { id: "strip-c", error: "HTTP 500" }, { id: "o", error: "y" }],
    ingest: { ids: ["pose-b"] }
  };
  assert.deepEqual(poseBatchFailures(rec, APPLY), [{ actorUuid: "Actor.a", error: "Your request was rejected by the safety system.", code: "moderation" }]);
  assert.deepEqual(stripBatchFailures(rec, APPLY), [{ actorUuid: "Actor.c", error: "HTTP 500", code: "failed" }]);
  assert.deepEqual(poseBatchFailures({ ...rec, status: "pending" }, APPLY), []);
  assert.deepEqual(poseBatchFailures({ status: "cancelled", items: [item("pose-z", POSE_KEY, "Actor.z")], failed: [] }, APPLY), [{ actorUuid: "Actor.z", error: "cancelled", code: "failed" }]);
});

test("art flag: introPoseGen survives normalizeArt cleaned; garbage and bad paths go", () => {
  const a = normalizeArt({ v: 2, sets: {}, introPose: CUT, introPoseGen: { raw: RAW, keyColor: "green", model: "m<x>", quality: "nope", cost: -1, at: 5, crop: 0.3,
    error: { code: "moderation", text: "x".repeat(400), at: 7 }, history: [{ img: "data:x" }, { img: "a.png", raw: "javascript:x", keyColor: "green" }, { img: "b.png", raw: "b_raw.png", keyColor: "pink" }] } });
  assert.equal(a.introPose, CUT);
  assert.equal(a.introPoseGen.raw, RAW);
  assert.equal(a.introPoseGen.keyColor, "green");
  assert.equal(a.introPoseGen.model, "mx");
  assert.equal(a.introPoseGen.quality, undefined);
  assert.equal(a.introPoseGen.cost, undefined);
  assert.equal(a.introPoseGen.crop, undefined, "no strip fields");
  assert.equal(a.introPoseGen.error.text.length, 300);
  assert.deepEqual(a.introPoseGen.history, [{ img: "a.png" }, { img: "b.png", raw: "b_raw.png" }], "keyColor only with a raw picture, only known colours");
  assert.equal(normalizeArt({ introPoseGen: "x" }).introPoseGen, undefined);
  assert.equal(normalizeArt({ introPoseGen: {} }).introPoseGen, undefined);
  assert.equal(normalizeArt({ introPoseGen: { error: { code: "weird" } } }).introPoseGen, undefined);
  const many = normalizeArt({ introPoseGen: { history: Array.from({ length: 9 }, (_, i) => ({ img: `h${i}.png` })) } });
  assert.equal(many.introPoseGen.history.length, POSE_HISTORY);
});

test("putPose: sets art.introPose + the raw picture, the old pose goes to the front of the history (POSE_HISTORY), the error is cleared", () => {
  let a = normalizeArt({ v: 2, sets: {}, introPose: "worlds/x/hand.webp", introPoseGen: { error: { code: "failed", text: "boom", at: 1 } } });
  a = putPose(a, gen());
  assert.equal(a.introPose, CUT);
  assert.equal(a.introPoseGen.raw, RAW);
  assert.equal(a.introPoseGen.keyColor, "green");
  assert.equal(a.introPoseGen.error, undefined);
  assert.deepEqual(a.introPoseGen.history, [{ img: "worlds/x/hand.webp" }]);
  for (let i = 2; i < 10; i++) a = putPose(a, gen({ img: `p/c${i}.png`, raw: `p/r${i}.png`, at: i }));
  assert.equal(a.introPose, "p/c9.png");
  assert.equal(a.introPoseGen.history.length, POSE_HISTORY);
  assert.equal(a.introPoseGen.history[0].img, "p/c8.png");
  assert.equal(a.introPoseGen.history[0].raw, "p/r8.png");
  assert.ok(!a.introPoseGen.history.some((h) => h.history || h.error), "no nested history or errors");
});

test("pickPose: any history version becomes the pose (free), the current one goes to the front; null when out of range", () => {
  let a = putPose(normalizeArt({}), gen({ img: "p/1.png", raw: "p/1_raw.png", quality: "low" }));
  assert.equal(pickPose(a, 0), null);
  a = putPose(a, gen({ img: "p/2.png", raw: "p/2_raw.png" }));
  a = putPose(a, gen({ img: "p/3.png", raw: "p/3_raw.png", quality: "high" }));
  assert.deepEqual(a.introPoseGen.history.map((h) => h.img), ["p/2.png", "p/1.png"]);
  const b = pickPose(a, 1);   // the three-legged ones are skipped: back to the first try
  assert.equal(b.introPose, "p/1.png");
  assert.equal(b.introPoseGen.raw, "p/1_raw.png");
  assert.equal(b.introPoseGen.quality, "low");
  assert.deepEqual(b.introPoseGen.history.map((h) => h.img), ["p/3.png", "p/2.png"]);
  const back = pickPose(b, 0);   // "back" swaps the two newest
  assert.equal(back.introPose, "p/3.png");
  assert.equal(back.introPoseGen.quality, "high");
  for (const bad of [-1, 2, 1.5, "0", NaN]) assert.equal(pickPose(a, bad), null, String(bad));
});

test("clearPose: the intro falls back to the portrait, the pose stays first in the history and can be picked again", () => {
  assert.equal(clearPose(normalizeArt({})), null);
  let a = putPose(normalizeArt({}), gen());
  a = clearPose(a);
  assert.equal(a.introPose, undefined);
  assert.equal(poseStatus(a), "missing");
  assert.equal(a.introPoseGen.raw, undefined);
  assert.equal(a.introPoseGen.history[0].img, CUT);
  const again = pickPose(a, 0);
  assert.equal(again.introPose, CUT);
  assert.equal(again.introPoseGen.raw, RAW);
  assert.equal(again.introPoseGen.history, undefined);
});

test("setPoseError + poseStatus: a refusal is remembered, an existing pose stays usable", () => {
  let a = normalizeArt({});
  assert.equal(poseStatus(a), "missing");
  a = setPoseError(a, { code: "moderation", text: "rejected by the safety system", at: 3 });
  assert.equal(poseStatus(a), "refused");
  assert.equal(a.introPose, undefined);
  assert.equal(poseStatus(setPoseError(normalizeArt({}), { code: "x", text: "500" })), "failed");
  const made = putPose(normalizeArt({}), gen());
  assert.equal(poseStatus(made), "ok");
  const refusedAfter = setPoseError(made, { code: "moderation", text: "no" });
  assert.equal(poseStatus(refusedAfter), "ok");
  assert.equal(refusedAfter.introPose, CUT);
  assert.equal(refusedAfter.introPoseGen.error.code, "moderation");
  assert.equal(setPoseError(refusedAfter, null).introPoseGen.error, undefined);
  assert.equal(poseStatus(normalizeArt({ introPose: "worlds/x/hand.webp" })), "manual");
  assert.equal(putPose(refusedAfter, gen({ img: "p/n.png" })).introPoseGen.error, undefined, "a new pose clears the error");
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
