// How the output tokens of an OpenAI image follow its size, for the figures TH measured at ONE size (expressions 944x1680,
// generative depth maps 720x1280, intro poses 1024x1536). Pure, no Foundry.
//
// The curve is ai-gen's (providers/models.mjs outputShape, fitted 2026-12-09 to billed calls: the short side drives the
// count, a long thin picture costs less than its area says). It is used from ai-gen at run time (useOutputShape, set by
// generate.mjs when ai-gen's scripts load), never copied: before bughunt 6 three copies of ai-gen's OLD rule (flat up to
// 2.4 MP, +90 % by 4K) lived here, and after ai-gen changed its rule they underpriced a big portrait by about a third.
// Without ai-gen (nothing is generated then anyway) the old rule stays as the fallback.

let shape = null;
/** ai-gen's outputShape(width, height) (tokens relative to a 1024 square), or null to fall back. */
export function useOutputShape(fn) { shape = typeof fn === "function" ? fn : null; }
export const outputShapeInUse = () => !!shape;

const PX_FLAT = 2_400_000, PX_4K = 3840 * 2160, GROWTH_4K = 1.9;
const oldRule = (w, h) => { const px = w * h; return px > PX_FLAT ? 1 + (GROWTH_4K - 1) * Math.min(1, (px - PX_FLAT) / (PX_4K - PX_FLAT)) : 1; };

/**
 * Output tokens of a w x h picture relative to the same picture at the measured size `at` ({w, h}). No size (0 x 0) = 1.
 * With ai-gen's curve the ratio also goes below 1 (a smaller picture costs less); the fallback never does.
 */
export function outputGrowth(w, h, at) {
  w = Number(w) || 0; h = Number(h) || 0;
  if (!(w > 0 && h > 0)) return 1;
  if (shape && at?.w > 0 && at?.h > 0) {
    const r = shape(w, h) / shape(at.w, at.h);
    if (Number.isFinite(r) && r > 0) return r;
  }
  return oldRule(w, h);
}
