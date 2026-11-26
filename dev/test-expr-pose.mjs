// Character intro pose (workshop), the pure parts: prompt, cost, reference, names, status, batch failures, art-flag writes.
// Run from the module folder: node dev/test-expr-pose.mjs
import assert from "node:assert/strict";
import {
  POSE_KEY, POSE_GEN, POSE_DIR, POSE_DEFAULTS, POSE_HISTORY, POSE_MEASURED, POSE_REF_MAX_EDGE, POSE_OUTFIT_CLAUSE, POSE_SHEET_CLAUSE, POSE_FRAMING_CLAUSE,
  posePrompt, poseCost, poseRefOf, poseRefPaths, poseStems, poseStatus, poseBatchFailures,
  POSE_OUTFIT_CLAUSE_REF, POSE_MEASURED_26, poseRefClause, posePromptOpts, pose26Cost, extraRefsUsd, fileLabel
} from "../scripts/expr/pose.mjs";
import { stripBatchFailures, STRIP_KEY } from "../scripts/expr/strip.mjs";
import { keyFooter } from "../scripts/expr/catalog.mjs";
import { normalizeArt, putPose, pickPose, clearPose, setPoseError, setPoseRef } from "../scripts/expr/art.mjs";
import { alphaCutout } from "../scripts/expr/chroma.mjs";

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

// ------------------------------------------------------------------------------------------------ pose reference (art.introPoseRef)

test("pose reference: no pose reference = the prompt is exactly the built-in one (with and without a sheet)", () => {
  for (const k of ["cyan", "green"]) {
    assert.equal(posePrompt(k, { pose: false }), posePrompt(k));
    assert.equal(posePrompt(k, { sheet: true, pose: false }), posePrompt(k, { sheet: true }));
    assert.equal(posePrompt(k, posePromptOpts(poseRefOf({}, "p.webp", k))), posePrompt(k));
  }
  assert.match(posePrompt("cyan"), /JoJo pose/);
});

test("pose reference prompt (two pictures): copy ONLY the body pose from the second, everything else from the character", () => {
  const p = posePrompt("green", { pose: true });
  assert.match(p, /^Using the reference images, draw this SAME character in EXACTLY the body pose of the pose reference/);
  assert.ok(p.includes(poseRefClause({ sheet: false })));
  assert.match(p, /There are TWO reference images\. The FIRST is the character/);
  assert.match(p, /The SECOND is the POSE REFERENCE: copy ONLY the body pose from it/);
  assert.match(p, /stance.*arms, hands, legs and feet.*camera angle and foreshortening/);
  assert.match(p, /Take NOTHING else from the pose reference: not its face, identity, body type, hair, clothing, colours/);
  assert.match(p, /never in the pose reference's style/);
  assert.ok(!/JoJo/.test(p), "the built-in dramatic pose is replaced");
  assert.ok(!p.includes(POSE_SHEET_CLAUSE), "no sheet clause without a sheet");
  assert.ok(p.includes(POSE_OUTFIT_CLAUSE_REF), "outfit + anatomy clause, outfit from the character");
  assert.match(POSE_OUTFIT_CLAUSE_REF, /as designed in the character's own reference \(never from the pose reference\):/);
  assert.match(POSE_OUTFIT_CLAUSE_REF, /exactly two arms and two legs/);
  assert.ok(p.includes(POSE_FRAMING_CLAUSE), "whole figure, head to feet");
  assert.match(p, /ignore anything held in the pose reference/);
  assert.match(p, /flat pure green \(#00FF00\)/);
  assert.ok(p.endsWith(keyFooter("green")), "the key-colour guard is still last");
});

test("pose reference prompt (three pictures): character, then the sheet (outfit), then the pose reference", () => {
  const p = posePrompt("cyan", { sheet: true, pose: true });
  assert.match(p, /There are THREE reference images\. The FIRST is the character/);
  assert.match(p, /The SECOND is the character's full-body reference sheet: take the COMPLETE outfit/);
  assert.match(p, /The THIRD is the POSE REFERENCE: copy ONLY the body pose/);
  assert.ok(!/There are TWO/.test(p), "the two-picture sheet clause is not mixed in");
  assert.ok(p.indexOf("SECOND is the character's full-body") < p.indexOf("THIRD is the POSE REFERENCE"));
  assert.ok(p.endsWith(keyFooter("cyan")));
});

test("poseRefOf + poseRefPaths: the pose reference is always the LAST reference; never sent twice", () => {
  const set = { anchor: { img: "s/a.png", keyed: "s/a_key.png", keyColor: "magenta" } };
  const r1 = poseRefOf(set, "p.webp", "cyan", "", "refs/jojo.webp");
  assert.deepEqual(r1, { path: "s/a_key.png", source: "anchor", keyColor: "magenta", pose: "refs/jojo.webp" });
  assert.deepEqual(poseRefPaths(r1), ["s/a_key.png", "refs/jojo.webp"]);
  assert.deepEqual(posePromptOpts(r1), { sheet: false, pose: true });
  const r3 = poseRefOf(set, "p.webp", "cyan", "sheets/sz.png", "refs/jojo.webp");
  assert.deepEqual(poseRefPaths(r3), ["s/a_key.png", "sheets/sz.png", "refs/jojo.webp"], "three references: character, sheet, pose");
  assert.deepEqual(posePromptOpts(r3), { sheet: true, pose: true });
  assert.deepEqual(poseRefPaths(poseRefOf({}, "p.webp", "cyan", "", "refs/x.png")), ["p.webp", "refs/x.png"], "portrait + pose reference");
  assert.equal(poseRefOf(set, "p.webp", "cyan", "", "s/a_key.png").pose, undefined, "the main picture is not a pose reference");
  assert.equal(poseRefOf(set, "p.webp", "cyan", "sh.png", "sh.png").pose, undefined, "the sheet is not a pose reference");
  assert.equal(poseRefOf({}, "", "cyan", "", "refs/x.png"), null, "a pose reference alone is not enough");
  for (const bad of [7, null, {}]) assert.equal(poseRefOf(set, "p.webp", "cyan", "", bad).pose, undefined);
  assert.deepEqual(posePromptOpts(null), { sheet: false, pose: false });
});

test("cost: a pose reference is one more reference picture (2.6 tokens; 2.5 measured + the same input rate; batch half)", () => {
  const one = 576 * 8 / 1e6;   // one reference at the 512 tier, image input $8 / M tokens (sync)
  assert.equal(extraRefsUsd(1), 0);
  assert.ok(Math.abs(extraRefsUsd(2) - one) < 1e-9);
  assert.ok(Math.abs(extraRefsUsd(3) - 2 * one) < 1e-9);
  for (const q of ["low", "medium"]) {
    const c1 = pose26Cost(q, { refs: 1 }), c2 = pose26Cost(q, { refs: 2 }), c3 = pose26Cost(q, { refs: 3 });
    assert.ok(Math.abs(c1 - POSE_MEASURED_26[q]) < 1e-6, "one reference = the measured figure");
    assert.ok(Math.abs(c2 - c1 - one) < 2e-6 && Math.abs(c3 - c2 - one) < 2e-6, `${q}: +1 reference each`);
    const b2 = pose26Cost(q, { refs: 2, mode: "batch" });
    assert.ok(Math.abs(b2 - c2 / 2) < 2e-6);
    const via = poseCost(0.9, { model: "gpt-image-2.6-sunburst", quality: q, mode: "now", refs: 2 });
    assert.deepEqual(via, { cost: c2, source: "measured" });
  }
  const m1 = poseCost(0.5, { model: "gpt-image-2.5-sunburst", quality: "medium", mode: "now", refs: 1 }).cost;
  const m2 = poseCost(0.5, { model: "gpt-image-2.5-sunburst", quality: "medium", mode: "now", refs: 2 }).cost;
  const m3b = poseCost(0.5, { model: "gpt-image-2.5-sunburst", quality: "medium", mode: "batch", refs: 3 }).cost;
  assert.equal(m1, POSE_MEASURED.medium);
  assert.ok(Math.abs(m2 - (POSE_MEASURED.medium + one)) < 2e-6);
  assert.ok(Math.abs(m3b - (POSE_MEASURED.medium + 2 * one) / 2) < 2e-6);
  // ai-gen's own (learned) figure is not touched
  assert.deepEqual(poseCost(0.03, { model: "gpt-image-2.6-sunburst", quality: "medium", source: "learned", refs: 3 }), { cost: 0.03, source: "learned" });
});

test("art flag: introPoseRef is stored, cleaned, set and cleared; poses made so far keep theirs", () => {
  assert.equal(normalizeArt({ v: 2, sets: {}, introPoseRef: "worlds/x/poses/jojo.webp" }).introPoseRef, "worlds/x/poses/jojo.webp");
  for (const bad of ["javascript:x", "data:image/png;base64,AA", "", 3, null, { a: 1 }, "a\"><img src=x>"]) {
    assert.equal(normalizeArt({ introPoseRef: bad }).introPoseRef, undefined, String(bad));
  }
  let a = setPoseRef(normalizeArt({}), "refs/jojo.webp");
  assert.equal(a.introPoseRef, "refs/jojo.webp");
  assert.equal(setPoseRef(a, "javascript:alert(1)"), null, "a bad path is refused (null = nothing written)");
  a = putPose(a, gen({ poseRef: "refs/jojo.webp" }));
  assert.equal(a.introPoseRef, "refs/jojo.webp", "the setting survives a new pose");
  assert.equal(a.introPoseGen.poseRef, "refs/jojo.webp", "the version remembers the pose reference it used");
  a = setPoseRef(a, null);
  assert.equal(a.introPoseRef, undefined);
  assert.equal(a.introPoseGen.poseRef, "refs/jojo.webp", "clearing the setting does not rewrite history");
  assert.equal(setPoseRef(a, "").introPoseRef, undefined);
  a = putPose(a, gen({ img: "p/n.png", raw: "p/n_raw.png" }));
  assert.equal(a.introPoseGen.poseRef, undefined, "made without a pose reference");
  assert.equal(a.introPoseGen.history[0].poseRef, "refs/jojo.webp", "the older version keeps its pose reference in the history");
  const back = pickPose(a, 0);
  assert.equal(back.introPoseGen.poseRef, "refs/jojo.webp", "picking it back restores it");
  assert.equal(back.introPoseGen.history[0].poseRef, undefined);
  assert.equal(normalizeArt({ introPoseGen: { poseRef: "refs/x.png" } }).introPoseGen, undefined, "no poseRef without a raw picture");
});

test("fileLabel: the GM sees the file name, decoded", () => {
  assert.equal(fileLabel("worlds/x/poses/jojo%20run.webp"), "jojo run.webp");
  assert.equal(fileLabel("https://h/a/b.png?x=1"), "b.png");
  assert.equal(fileLabel(""), "");
  assert.equal(fileLabel("bad%zz.png"), "bad%zz.png");
});

test("native alpha: a pose sent with 2 or 3 references comes back transparent -> its own alpha is used, not chroma", () => {
  // a 2.6 edit with several references returns RGBA already transparent (looks black in RGB): figure in the middle
  const w = 60, h = 90, src = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4, fig = x >= 20 && x < 40 && y >= 15 && y < 80;
    src[o] = fig ? 200 : 0; src[o + 1] = fig ? 120 : 0; src[o + 2] = fig ? 40 : 0; src[o + 3] = fig ? 255 : 0;
  }
  const cut = alphaCutout(src, w, h, { key: [0, 255, 0] });
  assert.ok(cut && cut.stats.native, "taken as already cut out");
  assert.equal(cut.rgba[(50 * w + 30) * 4 + 3], 255);
  assert.equal(cut.rgba[(2 * w + 2) * 4 + 3], 0);
  assert.deepEqual([...cut.keyed.slice((2 * w + 2) * 4, (2 * w + 2) * 4 + 4)], [0, 255, 0, 255], "keyed picture on the key colour");
  // the usual flat key colour (one reference) is NOT native alpha: chroma handles it
  const flat = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { flat[i * 4 + 1] = 255; flat[i * 4 + 3] = 255; }
  assert.equal(alphaCutout(flat, w, h), null);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
