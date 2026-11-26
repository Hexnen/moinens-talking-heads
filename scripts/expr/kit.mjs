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
 * The order the money meter shows for a workshop run: the run's known total, the number of images and (ai-gen bugfix
 * L-7) the requests the run really sends, so ai-gen's meter checks the per-image and batch-size limits per request, as
 * the send does: in Partia every part goes out as its own partia ({cost, count: n, batch: true}; ai-gen checks one image
 * = cost / n and the partia's size), in Teraz every picture is its own request ({cost: one picture, count: 1}).
 * `perImage` (the dearest single image) stays for an ai-gen without `requests`.
 * @param {{total:number, parts:{part:string, n:number, per?:number, cost?:number}[], strip?:{mode?:string}, pose?:{mode?:string}}} est
 *   workshop estimate (#estimate)
 * @param {{batch?:boolean, depthBatch?:boolean}} [modes]  pictures (anchor + expressions) / depth maps sent as a partia;
 *   the strip and the pose use their own estimate's mode
 */
export function orderOf(est, { batch = false, depthBatch = false } = {}) {
  const parts = Array.isArray(est?.parts) ? est.parts : [];
  let count = 0, perImage = 0;
  const requests = [];
  for (const p of parts) {
    const n = Math.max(1, Math.floor(Number(p?.n) || 1));
    count += n;
    const unit = Number.isFinite(Number(p?.per)) && Number(p.per) > 0 ? Number(p.per) : (Number(p?.cost) || 0) / n;
    if (unit > perImage) perImage = unit;
    const cost = Number.isFinite(Number(p?.cost)) && Number(p.cost) >= 0 ? Number(p.cost) : unit * n;
    const own = p?.part === "strip" || p?.part === "pose" ? est?.[p.part]?.mode === "batch" : p?.part === "depth" ? depthBatch : batch;
    requests.push(own ? { cost, count: n, batch: true } : { cost: unit, count: 1, batch: false });
  }
  return { cost: Math.max(0, Number(est?.total) || 0), perImage, count: Math.max(1, count), requests };
}

/**
 * ai-gen bugfix H-13: the timing a run is labelled with. Pictures (anchor / expressions) set it (`picsBatch`); a run of
 * only a strip and / or a pose is a partia only when every one of them goes in a partia (gpt-image-2.6 has no Batch
 * API: a 2.6 pose always runs Teraz). -> "batch" | "now". Pure.
 */
export function runModeOf(est, picsBatch = false) {
  const parts = Array.isArray(est?.parts) ? est.parts : [];
  if (parts.some((p) => p?.part === "anchor" || p?.part === "expressions")) return picsBatch ? "batch" : "now";
  const extras = ["strip", "pose"].filter((k) => parts.some((p) => p?.part === k)).map((k) => est?.[k]);
  return extras.length && extras.every((e) => e?.mode === "batch") ? "batch" : "now";
}

/**
 * ai-gen bugfix H-03: which of ai-gen's limits stops the WHOLE run (null = it fits, or no kit / no live wallet). The
 * workshop checks this before anything is sent, so a run is never paid half and then cut by a limit.
 * @param {object|null} ui  the kit (api.ui, with the GM-only live `wallet`)
 * @param {object} order    orderOf(est, modes)
 */
export function runBlock(ui, order) {
  if (!ui || typeof ui.wallet !== "function" || !order) return null;
  try { return ui.wallet(order)?.block ?? null; } catch { return null; }
}
