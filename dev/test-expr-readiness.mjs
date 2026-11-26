// ai-gen UX phase 4 (I-3, I-4): Talking Heads on the "Gotowość" board and recipes. Pure parts: the recipe <-> workshop
// prefs mapping (scripts/expr/recipe.mjs, incl. the "Własny" migration) and the board's cells
// (scripts/expr/readiness-status.mjs). Uses ai-gen's real recipes store from the sibling folder for the round trip.
// Run from the module folder: node dev/test-expr-readiness.mjs
import assert from "node:assert/strict";
import { normalizeArt, putAnchor, putExpression, putStrip, putPose, setEyes, setStripError, SET } from "../scripts/expr/art.mjs";
import { GENERATED_KEYS } from "../scripts/expr/catalog.mjs";
import {
  TH_ID, CUSTOM_ID, TH_TIERS, prefsFromRecipe, recipeFromPrefs, levelsOf, recipeKeys, filterSelection, fitPrefsWith, wantsPart, MODEL_FIELDS, SETTING_FIELDS, customBase
} from "../scripts/expr/recipe.mjs";
import { anchorCell, exprCell, stripCell, poseCell, eyesCell, introCell, exprToMake, onTheWay } from "../scripts/expr/readiness-status.mjs";
import { kindBatchFailures } from "../scripts/expr/strip.mjs";
import { normalizeStore, mergeCustom, getRecipe, STARTERS } from "../../moinens-ai-gen/scripts/readiness/recipes.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

const PREFS = { provider: "openai", model: "gpt-image-2.5-flare", mode: "batch", quality: "medium", anchorQuality: "high", cap: 1, keyColor: "magenta",
  depthEngine: "generative", depthMode: "now", depthV: 2, stripProvider: "openai", stripModel: "gpt-image-2.5-sunburst", stripQuality: "medium",
  poseProvider: "openai", poseModel: "gpt-image-2.6-sunburst", poseQuality: "low" };

// ------------------------------------------------------------------------------------------------ recipes

test("recipeFromPrefs: Własny keeps every workshop choice; prefsFromRecipe gives them back", () => {
  const r = recipeFromPrefs(PREFS);
  assert.equal(r.id, CUSTOM_ID);
  assert.equal(r.mode, "batch");
  assert.deepEqual(Object.keys(r.assets), ["anchor", "expressions", "strip", "pose"]);
  assert.ok(Object.values(r.assets).every((a) => a.on && a.tier === "type"));
  const o = r.options[TH_ID];
  assert.equal(o.keyColor, "magenta");
  assert.equal(o.depthChoice, "now");
  assert.ok(GENERATED_KEYS.every((k) => o.levels[k] === 2));
  const back = prefsFromRecipe(r, { cap: 3 });
  for (const f of [...MODEL_FIELDS, "mode", "keyColor", "depthEngine", "depthMode"]) assert.equal(back[f], PREFS[f], f);
  assert.equal(back.cap, 3, "the cap is no recipe field: the base's stays");
  assert.equal(prefsFromRecipe(recipeFromPrefs({ ...PREFS, mode: "now", depthEngine: "browser" }), {}).mode, "now");
  assert.equal(prefsFromRecipe(recipeFromPrefs({ ...PREFS, depthEngine: "browser" }), {}).depthEngine, "browser");
});

test("migration: Własny goes through ai-gen's store unchanged (JSON-safe, options kept)", () => {
  const store = mergeCustom(normalizeStore(null), recipeFromPrefs(PREFS, { smile: 3, sad: 0 }));
  const c = getRecipe(store, CUSTOM_ID);
  const back = prefsFromRecipe(c, {});
  for (const f of MODEL_FIELDS) assert.equal(back[f], PREFS[f], f);
  assert.equal(levelsOf(c).smile, 3);
  assert.equal(levelsOf(c).sad, 0);
  assert.equal(recipeKeys(c).includes("sad"), false);
  assert.equal(c.assets.portrait.on, true, "ai-gen's own assets get defaults the first time");
});

test("tiers set quality only, never the model; Własne leaves the base", () => {
  const hero = normalizeStore(null).list.find((r) => r.id === "hero");
  const p = prefsFromRecipe(hero, PREFS);
  assert.equal(p.model, PREFS.model); assert.equal(p.provider, PREFS.provider);
  assert.equal(p.anchorQuality, TH_TIERS.anchor.best);
  assert.equal(p.quality, TH_TIERS.expressions.good);
  assert.equal(p.stripQuality, TH_TIERS.strip.good);
  assert.equal(p.poseQuality, TH_TIERS.pose.good);
  assert.equal(p.keyColor, "magenta", "a recipe without a key colour keeps the workshop's");
  const own = prefsFromRecipe({ id: "x", mode: "fast", assets: { anchor: { on: true, tier: "type" } }, options: {} }, PREFS);
  assert.equal(own.anchorQuality, PREFS.anchorQuality);
  assert.equal(own.mode, "now");
  const draft = prefsFromRecipe({ id: "d", mode: "batch", assets: { anchor: { on: true, tier: "draft" }, expressions: { on: true, tier: "draft" } } }, PREFS);
  assert.deepEqual([draft.anchorQuality, draft.quality], ["medium", "low"]);
});

test("levels and the workshop's default selection follow the recipe (Własny changes nothing)", () => {
  const villain = normalizeStore(null).list.find((r) => r.starter === "villain");
  assert.deepEqual(recipeKeys(villain), ["angry", "surprise", "determined"]);
  assert.equal(levelsOf(villain).angry, 3);
  assert.equal(levelsOf({ options: {} }).smile, 2, "no levels = level 2");
  const sel = new Set(["neutral", ...GENERATED_KEYS, "strip", "pose"]);
  const f = filterSelection(sel, villain);
  assert.deepEqual([...f].sort(), ["angry", "determined", "neutral", "pose", "strip", "surprise"]);
  const npc = normalizeStore(null).list.find((r) => r.id === "npc");
  assert.equal(filterSelection(sel, npc).has("pose"), false);
  assert.equal(filterSelection(sel, { id: CUSTOM_ID }), sel);
  assert.equal(filterSelection(sel, null), sel);
  assert.equal(wantsPart(npc, "strip"), true);
  assert.ok(STARTERS.length >= 4);
});

test("fitPrefsWith: no Batch API -> now; unknown quality / strip model -> defaults", () => {
  const providers = {
    listModels: (p) => p === "openai" ? [{ id: "m1", qualities: ["low", "high"], defaultQuality: "high" }, { id: "gpt-image-2.5-sunburst", qualities: ["low", "medium"] }] : [],
    supportsBatchFor: (_p, m) => m !== "m1"
  };
  const p = fitPrefsWith({ ...PREFS, model: "m1", quality: "medium", stripModel: "gone" }, providers, { stripDefaults: { provider: "openai", model: "gpt-image-2.5-sunburst" } });
  assert.equal(p.mode, "now");
  assert.equal(p.quality, "high");
  assert.equal(p.stripModel, "gpt-image-2.5-sunburst");
  assert.deepEqual(fitPrefsWith(PREFS, null), PREFS);
});

// ------------------------------------------------------------------------------------------------ cells

const anchor = (at, src = "p/hero.webp") => ({ img: "s/anchor.a.png", keyed: "s/anchor.a_keyed.png", src, at, keyColor: "cyan" });
const withAnchor = (at = 1000, src) => putAnchor(normalizeArt(null), { setId: "set1", canvas: { w: 100, h: 150 }, anchor: anchor(at, src) });
const expr = (art, key, anchorAt) => putExpression(art, key, { img: `s/${key}.png`, depth: `s/${key}_d.png`, origin: "gen", anchorAt, level: 2, at: anchorAt + 1 });

test("anchor cell: missing, running (batch / now), stale on another portrait, ready", () => {
  assert.equal(anchorCell(normalizeArt(null)).state, "missing");
  // bugfix H-12: a cut-out failure says so (not "the last try failed")
  assert.deepEqual(anchorCell(normalizeArt(null), { fail: { at: 1, code: "cut" } }), { state: "error", why: "cutFailed" });
  assert.deepEqual(anchorCell(normalizeArt(null), { pend: [{ kind: "anchor", key: "neutral", then: [] }] }), { state: "running", why: "batch" });
  assert.deepEqual(anchorCell(normalizeArt(null), { pend: [{ kind: "now", key: "neutral", then: [] }] }), { state: "running", why: "now" });
  const a = withAnchor(1000, "p/hero.webp");
  assert.equal(anchorCell(a, { src: "p/hero.webp" }).state, "ready");
  assert.deepEqual(anchorCell(a, { src: "p/hero-new.webp" }), { state: "stale", why: "oldPortrait" });
  // an unprocessed (paid) entry is not "running" (gen-plan kind "unprocessed" is skipped by onTheWay)
  assert.equal(onTheWay([{ kind: "unprocessed", key: "neutral" }]).pics.size, 0);
});

test("expressions cell: n/8, running, stale from an older anchor, error after a failed then, ready", () => {
  let a = withAnchor(1000);
  assert.deepEqual(exprCell(a), { state: "missing", detail: "0/8" });
  for (const k of GENERATED_KEYS.slice(0, 6)) a = expr(a, k, 1000);
  assert.deepEqual(exprCell(a), { state: "missing", detail: "6/8" });
  assert.equal(exprCell(a, { pend: [{ kind: "expr", key: "shy", then: [] }] }).state, "running");
  assert.equal(exprCell(a, { pend: [{ kind: "anchor", key: "neutral", then: ["worry"] }] }).state, "running", "a pending anchor's then counts");
  for (const k of GENERATED_KEYS.slice(6)) a = expr(a, k, 1000);
  assert.deepEqual(exprCell(a), { state: "ready", detail: "8/8" });
  const b = putAnchor(a, { setId: "set1", canvas: { w: 100, h: 150 }, anchor: anchor(2000) });
  assert.deepEqual(exprCell(b), { state: "stale", detail: "8/8", why: "oldAnchor" });
  assert.deepEqual(exprCell(a, { keys: ["angry"] }), { state: "ready", detail: "1/1" });
  const raw = normalizeArt(withAnchor(1000));
  raw.sets[SET].anchor.thenFailed = { keys: ["smile"], error: "x", at: 1 };
  assert.equal(exprCell(normalizeArt(raw)).why, "thenFailed");
});

test("exprToMake: recipe keys that are missing or from an older anchor, minus pending", () => {
  let a = withAnchor(1000);
  a = expr(a, "smile", 1000);
  a = expr(a, "angry", 500);   // from an older anchor
  assert.deepEqual(exprToMake(a, ["smile", "angry", "sad"]), ["angry", "sad"]);
  assert.deepEqual(exprToMake(a, ["smile", "angry", "sad"], { pend: [{ kind: "expr", key: "sad", then: [] }] }), ["angry"]);
  assert.deepEqual(exprToMake(a, ["smile", "nope"], { anchorNew: true }), ["smile"]);
});

test("strip / pose cells: missing, error on a refused try, stale before the anchor, manual is ready", () => {
  let a = withAnchor(1000);
  assert.equal(stripCell(a).state, "missing");
  assert.deepEqual(stripCell(setStripError(a, { code: "moderation", text: "no", at: 1 })), { state: "error", why: "refused" });
  const s = putStrip(a, { img: "s/strip.png", raw: "s/strip_raw.png", crop: 0.4, model: "m", quality: "medium", cost: 0.01, at: 900 });
  assert.deepEqual(stripCell(s), { state: "stale", why: "oldAnchor" });
  const s2 = putStrip(a, { img: "s/strip.png", raw: "s/strip_raw.png", crop: 0.4, model: "m", quality: "medium", cost: 0.01, at: 1500 });
  assert.equal(stripCell(s2).state, "ready");
  assert.equal(stripCell(s2, { pend: [{ kind: "strip", key: "strip", then: [] }] }).state, "running");
  const manual = normalizeArt({ ...withAnchor(1000), vsStrip: "s/hand.png" });
  assert.deepEqual(stripCell(manual), { state: "ready", why: "manual" });
  assert.equal(poseCell(a).state, "missing");
  const p = putPose(a, { img: "s/pose.png", raw: "s/pose_raw.png", keyColor: "cyan", model: "m", quality: "low", cost: 0.02, at: 2000 });
  assert.equal(poseCell(p).state, "ready");
  assert.equal(poseCell(normalizeArt(null)).state, "missing");
});

test("eye frame and intro text cells (manual)", () => {
  const a = withAnchor(1000);
  assert.equal(eyesCell(a, { vsSrc: "p/hero.webp" }).state, "missing");
  assert.deepEqual(eyesCell(a, { vsSrc: "" }), { state: "n-a", why: "noPicture" });
  const e = setEyes(a, { src: "p/hero.webp", x: 0.3, y: 0.2, w: 0.4, h: 0.1 });
  assert.equal(eyesCell(e, { vsSrc: "p/hero.webp" }).state, "ready");
  assert.deepEqual(eyesCell(e, { vsSrc: "p/other.webp" }), { state: "stale", why: "otherPicture" });
  assert.deepEqual(eyesCell(normalizeArt({ ...e, vsStrip: "s/strip.png" }), { vsSrc: "p/hero.webp" }), { state: "n-a", why: "hasStrip" });
  assert.equal(introCell(null).state, "missing");
  assert.equal(introCell({ color: "#ff0000" }).state, "missing");
  assert.equal(introCell({ title: "  " , quote: "Hold the line." }).state, "ready");
});

test("ai-gen phase 4 fix R-04: a refused / failed anchor try is an error on the board, not a gap the plan sends again", () => {
  // the finished batch record's shape (ai-gen batch/apply.mjs): failures at the top level, ingest cleared
  const rec = { status: "done", createdAt: 5000, ingest: null,
    items: [{ id: "i1", meta: { apply: "moinens-talking-heads.expr", payload: { kind: "anchor", actorUuid: "Actor.a" } } }],
    failed: [{ id: "i1", error: "Rejected by the safety system (moderation_blocked)" }] };
  const f = kindBatchFailures(rec, "moinens-talking-heads.expr", "anchor")[0];
  assert.equal(f.code, "moderation");
  const fail = { at: rec.createdAt, code: f.code };
  assert.deepEqual(anchorCell(normalizeArt(null), { fail }), { state: "error", why: "refused" });
  assert.deepEqual(anchorCell(normalizeArt(null), { fail: { at: 1, code: "failed" } }), { state: "error", why: "failed" });
  // a re-make of a stale anchor that was refused: error too; an older failure than the anchor: the anchor's own state
  const a = withAnchor(1000, "p/hero.webp");
  assert.equal(anchorCell(a, { src: "p/new.webp", fail }).state, "error");
  assert.equal(anchorCell(a, { src: "p/new.webp", fail: { at: 500, code: "moderation" } }).state, "stale");
  assert.equal(anchorCell(a, { src: "p/hero.webp", fail }).state, "ready", "a current anchor is ready, whatever a later try did");
  // running wins (a new try is out)
  assert.equal(anchorCell(normalizeArt(null), { fail, pend: [{ kind: "anchor", key: "neutral", then: [] }] }).state, "running");
});

test("ai-gen phase 4 fix R-19: a stale anchor makes what was made from it stale too (not a hand-set strip / pose)", () => {
  let a = withAnchor(1000);
  for (const k of GENERATED_KEYS) a = expr(a, k, 1000);
  assert.equal(exprCell(a).state, "ready");
  assert.deepEqual(exprCell(a, { anchorStale: true }), { state: "stale", detail: "8/8", why: "anchorOld" });
  const s = putStrip(a, { img: "s/strip.png", raw: "s/strip_raw.png", crop: 0.4, model: "m", quality: "medium", cost: 0.01, at: 1500 });
  assert.deepEqual(stripCell(s, { anchorStale: true }), { state: "stale", why: "anchorOld" });
  const p = putPose(a, { img: "s/pose.png", raw: "s/pose_raw.png", keyColor: "cyan", model: "m", quality: "low", cost: 0.02, at: 2000 });
  assert.deepEqual(poseCell(p, { anchorStale: true }), { state: "stale", why: "anchorOld" });
  const manual = normalizeArt({ ...withAnchor(1000), vsStrip: "s/hand.png" });
  assert.deepEqual(stripCell(manual, { anchorStale: true }), { state: "ready", why: "manual" });
  // the planner makes every wanted expression again from the new anchor
  assert.deepEqual(exprToMake(a, ["smile", "angry"], { anchorNew: true }), ["smile", "angry"]);
  assert.equal(exprCell(withAnchor(1000), { anchorStale: true }).state, "missing", "a gap stays a gap");
});

test("ai-gen phase 4 fix R-07: a setting changed under a recipe never silently replaces the GM's own settings", () => {
  const own = { ...PREFS, quality: "low", anchorQuality: "medium", cap: 2 };
  const recipe = { id: "villain", options: { [TH_ID]: {} }, assets: { anchor: { on: true, tier: "best" }, expressions: { on: true, tier: "standard" } } };
  const shown = prefsFromRecipe(recipe, own);
  // default ("mine"): the GM's own saved settings are the base; the caller then applies only the one change
  assert.deepEqual(customBase("mine", { shown, own }), own);
  // "recipe" (asked, explicit): the recipe's values, but the cap stays the GM's own
  const r = customBase("recipe", { shown, own });
  assert.equal(r.cap, 2);
  assert.equal(r.anchorQuality, shown.anchorQuality);
  assert.ok(SETTING_FIELDS.includes("stripQuality") && !SETTING_FIELDS.includes("cap"), "the cap is no recipe field: never asks");
});

console.log(`\n${passed} passed${process.exitCode ? ", some FAILED" : ""}`);
