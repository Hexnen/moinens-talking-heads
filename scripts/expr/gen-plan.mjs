// Expressions phase 2: planning a generation run (pure, no Foundry; tested in dev/test-expr-gen.mjs).
// Which images a run makes, their file names, the size fit back to the portrait, and the cost check before paying.
import { GENERATED_KEYS, clauseFor, cleanLevel, anchorPrompt, expressionPrompt, ANCHOR_KEY } from "./catalog.mjs";
import { expressionStatus, SET } from "./art.mjs";
import { STRIP_KEY, stripStatus, kindBatchFailures } from "./strip.mjs";
import { POSE_KEY, poseStatus } from "./pose.mjs";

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
 *   keyed `<key>.<rnd>_key`  fitted to the portrait's exact size, still on the key colour (lossless WebP, PNG before D261; the anchor's one is
 *                             the edit source of every expression, and every depth map is computed from a keyed picture)
 *   cut   `<key>.<rnd>`      the chroma cutout (WebP q0.95 with exact alpha, PNG before D260) = what the stage shows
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
/** The output-token part of MEASURED_25 (280 / 1162 tokens at the batch rate $15 / 1M); the rest is the input. */
export const MEASURED_25_OUT = Object.freeze({ medium: 280 * 15e-6, high: 1162 * 15e-6 });

// Output tokens of the gpt-image family do not grow with the area up to ~2.4 MP, then grow linearly to ~1.9x at the
// API's 8.3 MP limit (3840x2160): ai-gen providers/models.mjs scaleTokens / image-cost.mjs outputTokens, same numbers.
export const PX_FLAT = 2_400_000;
const PX_4K = 3840 * 2160, GROWTH_4K = 1.9;
/** Output-token growth factor of a w x h picture (1 up to PX_FLAT; no size = 1). */
export function outputGrowth(w, h) {
  const px = (Number(w) || 0) * (Number(h) || 0);
  if (!(px > PX_FLAT)) return 1;
  return 1 + (GROWTH_4K - 1) * Math.min(1, (px - PX_FLAT) / (PX_4K - PX_FLAT));
}

/**
 * Per-picture USD: ai-gen's `tableCost` unless it is a table guess for gpt-image-2.5 at a measured quality. The measured
 * figure was taken at 1.6 MP (flat zone); for a bigger picture (`width` x `height`, wave-1 L1) its output part grows
 * like ai-gen's table does, so a big portrait is never priced at the 1.6 MP figure.
 */
export function calibrated(tableCost, { model = "", quality, mode = "batch", source = "table", width = 0, height = 0 } = {}) {
  const m = MEASURED_25[quality];
  if (source !== "table" || !m || !/gpt-image-2\.5/i.test(String(model))) return { cost: tableCost, source };
  const out = MEASURED_25_OUT[quality];
  const batch = m - out + out * outputGrowth(width, height);
  return { cost: mode === "batch" ? batch : batch * 2, source: "measured" };
}

/**
 * Everything one workshop run pays for, part by part (UX N3): the anchor, the expressions, their depth maps through the
 * API, the VS strip, the intro pose. Each input is null (not in the run) or {n, per?, cost}. Returns {parts, total,
 * unknown}: parts in that order (only those in the run, n > 0), total = the sum of every part with a known price, and
 * `unknown` = the parts whose price is not a finite number (never silently counted as 0: the caller shows "+ ?").
 */
export const RUN_PARTS = Object.freeze(["anchor", "expressions", "depth", "strip", "pose"]);
export function runCost(input = {}) {
  const parts = [], unknown = [];
  let total = 0;
  for (const part of RUN_PARTS) {
    const p = input[part];
    if (!p) continue;
    const n = Math.max(0, Math.floor(Number(p.n ?? 1)) || 0);
    if (!n) continue;
    const cost = typeof p.cost === "number" ? p.cost : NaN;
    const per = typeof p.per === "number" ? p.per : n === 1 ? cost : NaN;
    parts.push({ part, n, per, cost });
    if (Number.isFinite(cost) && cost >= 0) total += cost; else unknown.push(part);
  }
  return { parts, total: Math.round(total * 1e6) / 1e6, unknown };
}

/**
 * runCost of a workshop estimate: `jobs` = {anchor, items, strip, pose}, `est` = estimateFor's {anchor, expressions,
 * perExpression} + depth (depth-plan genDepthCost {n, perMap, total}) + strip / pose ({cost}) when in the run.
 */
export function runCostOf(jobs = {}, est = {}) {
  const items = jobs.items?.length ?? 0;
  return runCost({
    anchor: jobs.anchor ? { n: 1, cost: est.anchor } : null,
    expressions: items ? { n: items, per: est.perExpression, cost: est.expressions } : null,
    depth: est.depth ? { n: est.depth.n, per: est.depth.perMap, cost: est.depth.total } : null,
    strip: jobs.strip && est.strip ? { n: 1, cost: est.strip.cost } : null,
    pose: jobs.pose && est.pose ? { n: 1, cost: est.pose.cost } : null
  });
}

/** The GM's limit for one run (0 / empty = none). "" when within, else the reason. */
export function overCap(total, cap) {
  const c = Number(cap);
  if (!(c > 0)) return "";
  return total > c + 1e-9 ? "cap" : "";
}

// ------------------------------------------------------------------------------------------------ pending batches (wave 1)

/**
 * What our pending batch items (generate.mjs pendingBatches rows: {kind, key, then}) will still bring: `pics` = keys of
 * pictures ("neutral" for an anchor, the expressions, including the `then` keys a pending anchor will send, "strip",
 * "pose"), `depth` = keys whose depth map is in a depth batch.
 */
export function pendingKeys(pend = []) {
  const pics = new Set(), depth = new Set();
  for (const p of Array.isArray(pend) ? pend : []) {
    if (p?.kind === "depth") { if (p.key) depth.add(p.key); continue; }
    if (p?.key) pics.add(p.key);
    for (const k of p?.then ?? []) pics.add(k);
  }
  return { pics, depth };
}

/**
 * The workshop's default selection (wave-1 H2): what the set does not have, the anchor and everything when there is no
 * anchor, a missing strip / pose; never a key that a pending batch is already bringing (one click must not pay twice).
 */
export function defaultSelection(art, pend = []) {
  const set = art?.sets?.[SET] ?? { items: {} };
  const sel = new Set(GENERATED_KEYS.filter((k) => !set.items?.[k]));
  if (!set.anchor) { sel.add(ANCHOR_KEY); for (const k of GENERATED_KEYS) sel.add(k); }
  if (stripStatus(art) === "missing") sel.add(STRIP_KEY);   // a refused character is not asked again by default
  if (poseStatus(art) === "missing") sel.add(POSE_KEY);
  const { pics } = pendingKeys(pend);
  for (const k of pics) sel.delete(k);
  return sel;
}

/** "Select missing": missing or made from an older anchor, + anchor / strip / pose when missing; minus pending keys. */
export function missingSelection(art, pend = []) {
  const set = art?.sets?.[SET] ?? { items: {} };
  const sel = new Set(GENERATED_KEYS.filter((k) => !set.items?.[k] || expressionStatus(art, k) === "oldAnchor"));
  if (!set.anchor) sel.add(ANCHOR_KEY);
  if (stripStatus(art) === "missing") sel.add(STRIP_KEY);
  if (poseStatus(art) === "missing") sel.add(POSE_KEY);
  const { pics } = pendingKeys(pend);
  for (const k of pics) sel.delete(k);
  return sel;
}

/** Progress states of a picture being made right now in this browser (a Now run, a result being cut out, its map). */
export const BUSY_STATES = Object.freeze(["generating", "processing", "depth"]);

/**
 * Rows in the shape of pendingBatches for what is in flight here and not in a batch (wave-2 M1): keys whose progress
 * state (generate.mjs `progress`, actorUuid -> Map(key -> state)) is a BUSY_STATES one, and paid Now pictures kept
 * unprocessed (set.unprocessed: processed again for free from the tile, never paid again by default).
 */
export function inFlightRows(prog, art = null) {
  const out = [];
  for (const [key, state] of prog instanceof Map ? prog : []) if (BUSY_STATES.includes(state)) out.push({ kind: "now", key, then: [] });
  for (const key of Object.keys(art?.sets?.[SET]?.unprocessed ?? {})) out.push({ kind: "unprocessed", key, then: [] });
  return out;
}

/** Keys of a run's jobs ({anchor, items, strip, pose}) that a pending batch is already bringing (the confirm warns). */
export function pendingInJobs(jobs, pend = []) {
  const { pics } = pendingKeys(pend);
  const keys = [...(jobs?.anchor ? [ANCHOR_KEY] : []), ...(jobs?.items ?? []).map((i) => i.key), ...(jobs?.strip ? [STRIP_KEY] : []), ...(jobs?.pose ? [POSE_KEY] : [])];
  return keys.filter((k) => pics.has(k));
}

/**
 * Anchor and expression items of a finished batch that failed (wave-1 H1: refusals included):
 * [{actorUuid, kind: "anchor"|"expr", key, error, code, notSent}] - `notSent` = the expressions a failed anchor was to send.
 */
export function exprBatchFailures(rec, applyId) {
  const out = [];
  for (const kind of ["anchor", "expr"]) {
    for (const f of kindBatchFailures(rec, applyId, kind, { withPayload: true })) {
      const p = f.payload ?? {};
      out.push({ actorUuid: f.actorUuid, kind, key: kind === "anchor" ? ANCHOR_KEY : String(p.key ?? ""), error: f.error, code: f.code,
        notSent: kind === "anchor" ? [...(p.then?.items ?? []).map((t) => t?.key).filter(Boolean), ...[STRIP_KEY, POSE_KEY].filter((k) => p.then?.[k]?.opts)] : [] });
    }
  }
  return out;
}
