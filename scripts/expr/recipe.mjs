// ai-gen UX phase 4 (I-4): Talking Heads and Moinens AI Gen's RECIPES. Pure (no Foundry; tested in dev/test-expr-readiness.mjs).
//
// A recipe (ai-gen readiness/recipes.mjs) says which pictures to make and at which tier. For Talking Heads it carries:
//   assets.anchor / .expressions / .strip / .pose  {on, tier: "type"|"draft"|"good"|"best"}
//   options["moinens-talking-heads"] = { keyColor, depthChoice: "batch"|"now"|"browser", levels: {smile: 0..3, ...},
//                                        models?: {the workshop's explicit model / quality fields} (only "Własny") }
// The workshop's own settings (client setting genPrefs) ARE the "Własny" recipe: recipeFromPrefs builds it, so nothing
// the GM set there is lost; prefsFromRecipe turns any recipe back into workshop prefs (the same shape runNow/runBatch use).
import { GENERATED_KEYS, KEY_COLORS, cleanKeyId, DEFAULT_LEVEL } from "./catalog.mjs";
import { DEPTH_CHOICES, depthChoiceOf, depthPrefsOf } from "./depth-plan.mjs";

export const TH_ID = "moinens-talking-heads";
export const CUSTOM_ID = "custom";
export const TH_COLUMNS = Object.freeze(["anchor", "expressions", "strip", "pose"]);
/** The explicit model fields of the workshop that "Własny" keeps (everything but the per-run cap and the depth fields). */
export const MODEL_FIELDS = Object.freeze(["provider", "model", "quality", "anchorQuality", "stripProvider", "stripModel", "stripQuality", "poseProvider", "poseModel", "poseQuality"]);

/**
 * What a tier means for Talking Heads (provisional, phase 4): the QUALITY of each part; the model stays the workshop's own
 * (a tier never switches the model or provider, like ai-gen's tiers never switch provider). "good" = today's defaults.
 */
export const TH_TIERS = Object.freeze({
  anchor: Object.freeze({ draft: "medium", good: "high", best: "high" }),
  expressions: Object.freeze({ draft: "low", good: "medium", best: "high" }),
  strip: Object.freeze({ draft: "low", good: "medium", best: "high" }),
  pose: Object.freeze({ draft: "low", good: "medium", best: "high" })
});
const QUALITY_FIELD = { anchor: "anchorQuality", expressions: "quality", strip: "stripQuality", pose: "poseQuality" };

const isObj = (o) => !!o && typeof o === "object" && !Array.isArray(o);
export const thOptions = (recipe) => (isObj(recipe?.options?.[TH_ID]) ? recipe.options[TH_ID] : {});
const tierOf = (recipe, col) => recipe?.assets?.[col]?.tier ?? "type";
export const wantsPart = (recipe, col) => !!recipe?.assets?.[col]?.on;

/** Expression levels of a recipe: {key: 0..3} for every catalogue expression (0 = not in the set; missing = level 2). */
export function levelsOf(recipe) {
  const l = thOptions(recipe).levels;
  return Object.fromEntries(GENERATED_KEYS.map((k) => {
    const v = Number(isObj(l) ? l[k] : NaN);
    return [k, Number.isInteger(v) && v >= 0 && v <= 3 ? v : DEFAULT_LEVEL];
  }));
}

/** The expressions a recipe makes (level > 0), in catalogue order. */
export const recipeKeys = (recipe) => { const l = levelsOf(recipe); return GENERATED_KEYS.filter((k) => l[k] > 0); };

/**
 * Workshop prefs for a recipe, on top of `base` (the saved prefs: the cap and anything a recipe does not hold stay).
 * Mode: the recipe's (fast = "now"); key colour and depth from its options; each part's quality from its tier
 * ("type" = Własne: the explicit `models` of the recipe, else base's own).
 */
export function prefsFromRecipe(recipe, base = {}) {
  const o = thOptions(recipe);
  const p = { ...base };
  if (isObj(o.models)) for (const f of MODEL_FIELDS) if (typeof o.models[f] === "string" && o.models[f]) p[f] = o.models[f];
  if (recipe?.mode) p.mode = recipe.mode === "fast" ? "now" : "batch";
  if (KEY_COLORS[o.keyColor]) p.keyColor = o.keyColor;
  if (DEPTH_CHOICES.includes(o.depthChoice)) Object.assign(p, depthPrefsOf(o.depthChoice));
  for (const col of TH_COLUMNS) {
    const t = tierOf(recipe, col);
    if (t !== "type" && TH_TIERS[col][t]) p[QUALITY_FIELD[col]] = TH_TIERS[col][t];
  }
  return p;
}

/**
 * The "Własny" recipe from the workshop's prefs: every Talking Heads part on at "Własne", the prefs' mode, key colour,
 * depth choice and explicit models. `levels` (optional) = {key: 0..3}; default level 2 for all.
 */
export function recipeFromPrefs(prefs = {}, levels = null) {
  const models = {};
  for (const f of MODEL_FIELDS) if (typeof prefs[f] === "string" && prefs[f]) models[f] = prefs[f];
  const lv = Object.fromEntries(GENERATED_KEYS.map((k) => [k, isObj(levels) && Number.isInteger(levels[k]) ? Math.max(0, Math.min(3, levels[k])) : DEFAULT_LEVEL]));
  return {
    id: CUSTOM_ID, name: "", mode: prefs.mode === "now" ? "fast" : "batch",
    assets: Object.fromEntries(TH_COLUMNS.map((c) => [c, { on: true, tier: "type" }])),
    options: { [TH_ID]: { keyColor: cleanKeyId(prefs.keyColor), depthChoice: depthChoiceOf(prefs), levels: lv, models } }
  };
}

/**
 * The workshop's default selection under a recipe: the expressions the recipe does not make (level 0) and the strip / pose
 * when the recipe has them off are taken out. "Własny" (custom) changes nothing (the workshop's own rule stays).
 */
export function filterSelection(sel, recipe) {
  if (!recipe || recipe.id === CUSTOM_ID) return sel;
  const out = new Set(sel);
  const l = levelsOf(recipe);
  for (const k of GENERATED_KEYS) if (!(l[k] > 0) || !wantsPart(recipe, "expressions")) out.delete(k);
  if (!wantsPart(recipe, "strip")) out.delete("strip");
  if (!wantsPart(recipe, "pose")) out.delete("pose");
  return out;
}

/**
 * Same fit as the workshop's own: a model without a Batch API runs "now", a quality the model lacks falls back to its
 * default, an unknown strip / pose model to its default. `providers` = ai-gen's api.providers. Returns a new object.
 */
export function fitPrefsWith(prefs, providers, { stripDefaults, poseDefaults } = {}) {
  const p = { ...prefs };
  if (!providers?.listModels) return p;
  const m = providers.listModels(p.provider).find((x) => x.id === p.model);
  if (!providers.supportsBatchFor(p.provider, p.model)) p.mode = "now";
  if (m?.qualities) for (const k of ["quality", "anchorQuality"]) if (!m.qualities.includes(p[k])) p[k] = m.defaultQuality ?? "medium";
  for (const [pre, def] of [["strip", stripDefaults], ["pose", poseDefaults]]) {
    const pm = providers.listModels(p[`${pre}Provider`]).find((x) => x.id === p[`${pre}Model`]);
    if (!pm && def) Object.assign(p, { [`${pre}Provider`]: def.provider, [`${pre}Model`]: def.model });
    else if (pm?.qualities && !pm.qualities.includes(p[`${pre}Quality`])) p[`${pre}Quality`] = pm.defaultQuality ?? "medium";
  }
  return p;
}

/** The workshop's settings controls that a recipe sets (changing one under a recipe asks what "Własny" gets; R-07). */
export const SETTING_FIELDS = Object.freeze(["model", "mode", "quality", "anchorQuality", "keyColor", "depthChoice", "stripModel", "stripQuality", "poseModel", "poseQuality"]);

/**
 * ai-gen UX phase 4 fix R-07: what "Własny" starts from when the GM changes a setting under another recipe. "mine" =
 * the GM's own saved settings (nothing of theirs is lost; the default), "recipe" = the recipe's values the GM sees now.
 * The cap is never a recipe field: it is always the GM's own.
 */
export function customBase(how, { shown = {}, own = {} } = {}) {
  return how === "recipe" ? { ...shown, cap: own.cap ?? shown.cap } : { ...own };
}
