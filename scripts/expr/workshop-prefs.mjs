// Expressions workshop, part of workshop.mjs (cleanup TH-18): the workshop's saved settings (genPrefs) and the recipe "Własny" kept in step with them.
import { setting, MODULE_ID } from "../constants.mjs";
import { STRIP_DEFAULTS } from "./strip.mjs";
import { POSE_DEFAULTS } from "./pose.mjs";
import { DEFAULT_KEY } from "./catalog.mjs";
import { aigen } from "./generate.mjs";
import { DEPTH_PREFS_V, migrateDepthPrefs } from "./depth-plan.mjs";
import { CUSTOM_ID, recipeFromPrefs } from "./recipe.mjs";
import { writerPage } from "../th-sync.mjs";

const PREFS = "genPrefs";

// depthEngine: "generative" (image model through the API, paid; default) or "browser" (Depth Anything in this browser,
// free); depthMode for the API: "batch" (Batch API, half price, arrives later; default) or "now" (sync). User decision
// 2026-11-24 after the measured test (depth-plan.mjs): GPT Image 2.5 Sunburst low through the Batch API is the default.
// depthV: saved prefs from before that decision get the new default once (migrateDepthPrefs), later choices are kept.
const DEFAULT_PREFS = Object.freeze({ provider: "openai", model: "gpt-image-2.5-flare", mode: "batch", quality: "medium", anchorQuality: "high", cap: 1, keyColor: DEFAULT_KEY,
  depthEngine: "generative", depthMode: "batch", depthV: DEPTH_PREFS_V,
  // the VS eye strip has its own model / quality (default 2.5 Sunburst medium); the mode (batch / now) is shared
  stripProvider: STRIP_DEFAULTS.provider, stripModel: STRIP_DEFAULTS.model, stripQuality: STRIP_DEFAULTS.quality,
  // so has the character intro pose (default 2.5 Sunburst medium, user 2026-11-25); same shared mode
  poseProvider: POSE_DEFAULTS.provider, poseModel: POSE_DEFAULTS.model, poseQuality: POSE_DEFAULTS.quality });

const UNREAD = Symbol("unread");
function prefs() {
  const raw = setting(PREFS, UNREAD);
  if (raw === UNREAD) return { ...DEFAULT_PREFS };   // not registered yet
  const p = raw ?? {};
  const m = migrateDepthPrefs(p);
  const out = { ...DEFAULT_PREFS, ...m.prefs };
  if (m.changed && Object.keys(p).length) savePrefs(out);   // once: the old saved "browser" was the old default
  return out;
}
const savePrefs = (p) => { const r = game.settings.set(MODULE_ID, PREFS, p).catch(() => {}); syncCustomSoon(); return r; };

// ai-gen UX phase 4 (I-4): RECIPES. The workshop takes a recipe (client setting genRecipe; default "custom" = Własny = the
// workshop's own settings above, so nothing changes until the GM picks another). ai-gen keeps the recipes (world
// setting); the workshop keeps its "Własny" in step there. Feature-detected: without api.recipes the old settings show.
const RECIPE_PREF = "genRecipe";
/** ai-gen's recipes api (GM, ai-gen with apiVersion >= 3), or null. */
function recipesApi() {
  const r = aigen()?.recipes;
  return game.user?.isGM && r && typeof r.list === "function" && typeof r.saveCustom === "function" ? r : null;
}
const recipeId = () => setting(RECIPE_PREF, CUSTOM_ID) || CUSTOM_ID;
/** The recipe the workshop uses now (null without ai-gen recipes; Własny when the chosen one is gone). */
function currentRecipe() {
  const api = recipesApi();
  if (!api) return null;
  return api.get(recipeId()) ?? api.get(CUSTOM_ID) ?? null;
}
/** Keep ai-gen's "Własny" equal to the saved workshop settings (debounced: one write after a burst of changes). */
let customTimer = null;
function syncCustomSoon() {
  if (!recipesApi()) return;
  clearTimeout(customTimer);
  customTimer = setTimeout(() => {
    const api = recipesApi();
    if (api) api.saveCustom(recipeFromPrefs(prefs())).catch((e) => console.warn(`${MODULE_ID} | recipe Własny`, e));
  }, 800);
}
/** First start with an ai-gen that has recipes: "Własny" is created from the saved workshop settings (once). Exported for tests.
 *  One executor (cleanup TH-10): the stage writer user (as every other duty of the module), on its one acting page
 *  (th-sync.mjs) - two pages of that GM would each write ai-gen's recipes, from two different browsers' prefs. */
let migrating = null;
export function migrateCustom(api) {
  // the ready call and the writer duty may come at once: one run at a time (the second sees what the first saved)
  const run = (migrating ?? Promise.resolve()).then(() => migrateOnce(api));
  migrating = run.catch(() => {});
  return run;
}
async function migrateOnce(api) {
  const r = api?.recipes;
  if (!game.user?.isGM || !r?.saveCustom) return;
  // the writer PAGE (moinen-sync role "stage": writer user AND its acting page, re-checked after the settle window; stage 6b)
  if (game.users && !(await writerPage())) return;
  const cur = r.get(CUSTOM_ID);
  if (cur && Object.keys(cur.options?.[MODULE_ID] ?? {}).length) return;
  try { await r.saveCustom(recipeFromPrefs(prefs())); } catch (e) { console.warn(`${MODULE_ID} | recipe Własny`, e); }
}

// shared with the other parts of the workshop.mjs split (cleanup TH-18)
export { currentRecipe, prefs, recipesApi, RECIPE_PREF, recipeId, savePrefs, PREFS, DEFAULT_PREFS };
