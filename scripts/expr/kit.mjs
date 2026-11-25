// UX phase 3 (ai-gen I-13): the workshop speaks ai-gen's "gen kit" (api.ui: status pill, cost chip, money meter) when a
// new enough Moinens AI Gen is active; otherwise every helper returns null and the workshop keeps its own markup.
// Pure except kit() (reads game.modules lazily): tested in dev/test-expr-kit.mjs.

const AIGEN = "moinens-ai-gen";
/** The oldest api.ui this module understands. */
export const KIT_MIN = 1;

/** ai-gen's gen kit, or null (ai-gen off, old, or a builder missing). `mod` = a module entry, for tests. */
export function kit(mod = globalThis.game?.modules?.get?.(AIGEN)) {
  const ui = mod?.active ? mod.api?.ui : null;
  if (!ui || !(Number(ui.version) >= KIT_MIN)) return null;
  for (const f of ["statusPillHTML", "costChipHTML", "moneyMeterHTML"]) if (typeof ui[f] !== "function") return null;
  return ui;
}

/**
 * Workshop statuses (art.mjs, strip.mjs, pose.mjs, the run's progress and pending batches) -> the kit's states.
 * Ready but lacking something (flat, not from the current anchor, paid but not processed) = "warn"; anything on its way
 * = "running"; refused / failed = "error".
 */
export const KIT_STATE = Object.freeze({
  ok: "ok",
  manual: "warn", // set by hand: the workshop marks it as a warning too
  missing: "missing",
  flat: "warn", oldAnchor: "warn", noAnchor: "warn", unprocessed: "warn",
  batch: "running", afterAnchor: "running", generating: "running", processing: "running", depth: "running", depthBatch: "running",
  failed: "error", refused: "error"
});
export const kitStateOf = (status) => KIT_STATE[status] ?? "none";

/** The pill for a workshop status with the workshop's own word (gendered Polish forms stay), or null without the kit. */
export function statusPillFor(ui, status, label) {
  if (!ui) return null;
  try { return ui.statusPillHTML(kitStateOf(status), { label }); } catch { return null; }
}

/** Cost source of a TH estimate in the kit's words: the measured/learned figure or ai-gen's price table. */
export const kitSource = (src) => (src === "table" ? "table" : src === "learned" || src === "measured" ? "learned" : "");

/**
 * The order the money meter shows for a workshop run: the run's known total, the dearest single image (for the
 * per-image limit) and the number of images. Batch size is not checked here: the run goes out as several batches.
 * @param {{total:number, parts:{n:number, per?:number, cost?:number}[]}} est  workshop estimate (#estimate)
 */
export function orderOf(est) {
  const parts = Array.isArray(est?.parts) ? est.parts : [];
  let count = 0, perImage = 0;
  for (const p of parts) {
    const n = Math.max(1, Math.floor(Number(p?.n) || 1));
    count += n;
    const unit = Number.isFinite(Number(p?.per)) && Number(p.per) > 0 ? Number(p.per) : (Number(p?.cost) || 0) / n;
    if (unit > perImage) perImage = unit;
  }
  return { cost: Math.max(0, Number(est?.total) || 0), perImage, count: Math.max(1, count) };
}
