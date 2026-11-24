// Expressions phase 2: planning a generation run (pure, no Foundry; tested in dev/test-expr-gen.mjs).
// Which images a run makes, their file names, the size fit back to the portrait, and the cost check before paying.
import { GENERATED_KEYS, clauseFor, cleanLevel, anchorPrompt, expressionPrompt, ANCHOR_KEY } from "./catalog.mjs";

/** Data folder of a set's files (shared by every world, like ai-gen's own folder). */
export const SETS_ROOT = "moinens-talking-heads/sets";
export const setDir = (setId) => `${SETS_ROOT}/${setId}`;

const ALPHA = "abcdefghijklmnopqrstuvwxyz0123456789";
/** Random [a-z0-9]{n}: a new name for every generation (Foundry overwrites on upload, and never deletes). */
export function rnd(n = 6, rng = Math.random) {
  let s = "";
  for (let i = 0; i < n; i++) s += ALPHA[Math.floor(rng() * ALPHA.length) % ALPHA.length];
  return s;
}

/** Folder id for a run: a set that already has an anchor keeps its folder; a set without one (fixtures, uploads, v1)
 *  starts a fresh folder with its first anchor, so generated files never land in a folder named after something else. */
export const runSetId = (set, rng = Math.random) => (set?.anchor && set?.id ? set.id : rnd(8, rng));

/**
 * File stems of one generated picture (key = expression key or "anchor"):
 *   raw   `<key>.<rnd>_raw`  the provider's bytes as returned (lossless; ai-gen saveTo.exactName + passthrough)
 *   keyed `<key>.<rnd>_key`  fitted to the portrait's exact size, still on the key colour (PNG RGB; the anchor's one is
 *                             the edit source of every expression, and every depth map is computed from a keyed picture)
 *   cut   `<key>.<rnd>`      the chroma cutout (PNG RGBA, straight alpha) = what the stage shows
 */
export function stems(key, r) {
  return { raw: `${key}.${r}_raw`, keyed: `${key}.${r}_key`, cut: `${key}.${r}` };
}
/** Batch item id (ai-gen: [A-Za-z0-9_-]{1,64}, unique in a batch). */
export const itemId = (key, r) => `${key}-${r}`.slice(0, 64);

/**
 * How the model's picture maps onto the portrait canvas. The user's rule (§14): the result is fitted to the portrait's
 * EXACT size. When the proportions agree within `tol` (OpenAI returns e.g. 944×1680 for 941×1672: 0.1%), the whole
 * picture is scaled (a tiny stretch nobody sees); otherwise it is scaled to cover and cut centrally, so nothing is
 * squashed. Returns the source rectangle to draw into (0, 0, dw, dh).
 */
export function fitRect(sw, sh, dw, dh, tol = 0.02) {
  const sa = sw / sh, da = dw / dh;
  const diff = Math.abs(sa / da - 1);
  if (diff <= tol) return { sx: 0, sy: 0, sw, sh, stretch: true, diff };
  if (sa > da) { const w = Math.round(sh * da); return { sx: Math.round((sw - w) / 2), sy: 0, sw: w, sh, stretch: false, diff }; }
  const h = Math.round(sw / da);
  return { sx: 0, sy: Math.round((sh - h) / 2), sw, sh: h, stretch: false, diff };
}

/**
 * The jobs of a run. `keys` = expressions to (re)generate (never "neutral": the anchor is the neutral one), `levels`
 * = {key: 1..3} (default 2), `anchor` = also (re)make the anchor first. Custom keys need `clauses[key]`.
 * @returns {{anchor:boolean, items:{key:string, level:number, clause:string, prompt:string}[]}}
 */
export function planJobs({ keys = [], levels = {}, clauses = {}, anchor = false, keyColor = "cyan" } = {}) {
  const items = [];
  const seen = new Set();
  for (const key of keys) {
    if (key === ANCHOR_KEY || seen.has(key)) continue;
    seen.add(key);
    const level = cleanLevel(levels[key]);
    const clause = String(clauses[key] ?? "").trim() || clauseFor(key, level);
    if (!clause) continue;
    items.push({ key, level, clause, prompt: expressionPrompt(clause) });
  }
  return { anchor: !!anchor, anchorPrompt: anchor ? anchorPrompt(keyColor) : "", items };
}

/** The catalogue keys a set does not have yet (the default "Generate missing" run). */
export const missingKeys = (art) => GENERATED_KEYS.filter((k) => !art?.sets?.base?.items?.[k]);

/**
 * Cost of a run before paying. `estimate({quality, count})` -> USD for `count` images (ai-gen's estimateGeneration with
 * the run's model and mode). Returns {anchor, expressions, total, perExpression}.
 */
export function estimateRun(jobs, { anchorQuality = "high", quality = "medium" } = {}, estimate) {
  const anchor = jobs.anchor ? estimate({ quality: anchorQuality, count: 1 }) : 0;
  const per = jobs.items.length ? estimate({ quality, count: 1 }) : 0;
  const expressions = per * jobs.items.length;
  return { anchor, expressions, perExpression: per, total: anchor + expressions };
}

/**
 * Real batch costs per picture measured 2026-11-24 (OpenAI usage, gpt-image-2.5-flare, 944x1680 portrait, one full-size
 * edit picture in): medium 280 output tokens = $0.0105, high 1162 = $0.0238 (anchor high with its longer prompt
 * $0.0243). ai-gen's 2.5 table (357 / 1383 tokens) is ~20-27% above that, so while ai-gen has no learned figures yet
 * (source "table") a 2.5 run is priced from these. Sync = batch x 2. Other qualities / models: ai-gen's own figure.
 */
export const MEASURED_25 = Object.freeze({ medium: 0.0106, high: 0.0243 });

/** Per-picture USD: ai-gen's `tableCost` unless it is a table guess for gpt-image-2.5 at a measured quality. */
export function calibrated(tableCost, { model = "", quality, mode = "batch", source = "table" } = {}) {
  const m = MEASURED_25[quality];
  if (source !== "table" || !m || !/gpt-image-2\.5/i.test(String(model))) return { cost: tableCost, source };
  return { cost: mode === "batch" ? m : m * 2, source: "measured" };
}

/** The GM's limit for one run (0 / empty = none). "" when within, else the reason. */
export function overCap(total, cap) {
  const c = Number(cap);
  if (!(c > 0)) return "";
  return total > c + 1e-9 ? "cap" : "";
}
