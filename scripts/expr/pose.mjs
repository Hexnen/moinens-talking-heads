// Character intro POSE (art.introPose): planning, pure (no Foundry; tested in dev/test-expr-pose.mjs).
// Port of the 2026-11-25 prototype (task scratchpad intro-look/poses/gen.mjs; results the user liked:
// Data/moinens-talking-heads/poses/omni-man_*.png): gpt-image-2.5-sunburst, /v1/images/edits, 1024x1536 portrait, ONE
// reference (the anchor's keyed picture, else the portrait), on a flat key colour (catalog.mjs keyColor / keyFooter); the
// result is cut out by chroma (chroma.mjs) into a lossless RGBA PNG. The raw picture (provider bytes) is kept.
// Optional second reference: the CHARACTER REFERENCE SHEET (art.refSheet, a full-body sheet; nothing makes it yet): when
// set, the prompt takes the whole outfit from it (a bust-only portrait makes the model invent the lower half).
//
// Known model flaw (user 2026-11-25): some poses get an extra limb (Szara got three legs at every quality). Not solved
// here on purpose: regeneration is one click and the history keeps the last versions, so the GM picks a good one.

import { keyColor, keyFooter, cleanKeyId } from "./catalog.mjs";
import { kindBatchFailures } from "./strip.mjs";

export const POSE_KEY = "pose";
/** What the model is asked for (2 : 3 portrait, as in the prototype). */
export const POSE_GEN = Object.freeze({ w: 1024, h: 1536 });
export const POSE_DIR = "moinens-talking-heads/poses";
/**
 * Default model of a pose (user 2026-11-25, second decision): GPT Image 2.6 Sunburst, medium (third decision 2026-11-25; was low). 2.6 has no Batch API, so a pose
 * is made Now by default; with a batch-capable model the workshop's mode (Batch / Now) applies again.
 */
export const POSE_DEFAULTS = Object.freeze({ provider: "openai", model: "gpt-image-2.6-sunburst", quality: "medium" });
/** The reference is sent at most this big (the prototype sent the anchor's keyed picture at full size, 864x1536). */
export const POSE_REF_MAX_EDGE = 1536;
/** Versions kept behind the current pose (more than the strip's 3: the GM picks among tries, see the flaw above). */
export const POSE_HISTORY = 5;

/**
 * Measured sync cost per pose (2026-11-25, OpenAI usage, gpt-image-2.5-sunburst, 1024x1536, one 864x1536 reference),
 * the top of each measured range: low $0.012-0.017, medium $0.018-0.023, high $0.049-0.053. Batch = half.
 */
export const POSE_MEASURED = Object.freeze({ low: 0.017, medium: 0.023, high: 0.053 });

/**
 * Per-pose USD: the measured figure for gpt-image-2.5-sunburst while ai-gen has only its table guess (source "table"),
 * else `fallback` (gen-plan calibrated(): {cost, source}) or ai-gen's own figure.
 */
export function poseCost(tableCost, { model = "", quality, mode = "batch", source = "table" } = {}, fallback = null) {
  const m = POSE_MEASURED[quality];
  if (source === "table" && m && /gpt-image-2\.5-sunburst/i.test(String(model))) return { cost: mode === "batch" ? m / 2 : m, source: "measured" };
  return fallback ?? { cost: tableCost, source };
}

/** Framing (user 2026-11-25: the prototype's "down to at least the knees" cut the feet off): the whole figure, head to feet. */
export const POSE_FRAMING_CLAUSE = "Framing: the WHOLE figure from the top of the head to the soles of both feet, entirely inside the " +
  "frame, with clear empty background on every side, including a margin below the feet; nothing cut by any edge. ";

/** The user's outfit + anatomy clause (2026-11-25: it fixed an extra leg on 2.5 in a test), right after "Keep the same face...". */
export const POSE_OUTFIT_CLAUSE = "Copy the outfit EXACTLY as designed in the reference: the same cut, the same coverage and the same areas of " +
  "bare skin, every seam, panel and pattern in the same place; do not add, extend or remove any piece of clothing and do not " +
  "change how much skin shows. Correct anatomy: exactly two arms and two legs, each limb clearly attached to the body; no " +
  "extra or duplicated limbs. ";

/**
 * With a character reference sheet (art.refSheet, sent as the SECOND reference): the full outfit comes from the sheet.
 * A bust-only portrait otherwise makes the model invent the lower half of the outfit, differently every time.
 */
export const POSE_SHEET_CLAUSE = "There are TWO reference images. The FIRST is the character as drawn for this game: take the face, " +
  "the identity and the art style from it. The SECOND is the character's full-body reference sheet: take the COMPLETE outfit " +
  "from it, from head to toe, including everything the first image does not show (the lower half of the outfit, legs and " +
  "footwear); never invent any part of the outfit. ";

/**
 * The pose prompt: the prototype's text for key colour `keyId`, with the user's whole-figure framing and outfit + anatomy
 * clauses (2026-11-25); `sheet` = a
 * character reference sheet is sent as the second reference (POSE_SHEET_CLAUSE before the outfit clause).
 */
export function posePrompt(keyId, { sheet = false } = {}) {
  const k = keyColor(keyId);
  return "Using the reference image, draw this SAME character striking a dramatic, flamboyant pose for the opening splash " +
    "page of their comic introduction: an exaggerated, theatrical, twisted stance in the posing tradition of a 'JoJo pose' - " +
    "torso contorted and turned against the hips, sharp angular limbs, one hand raised in front of the face with spread " +
    "fingers framing an eye, the other arm bent sharply or thrown wide, weight on one leg, head tilted with a piercing look " +
    "at the viewer, strong foreshortening from a slightly low camera. Only the POSE is borrowed: draw it in the reference's " +
    "OWN comic art style (the same line work, colouring, shading and rendering as the reference), never in a manga style. " +
    "Keep the same face, identity, age, body type, hairstyle, outfit and colours as the reference. " +
    (sheet ? POSE_SHEET_CLAUSE : "") + POSE_OUTFIT_CLAUSE +
    POSE_FRAMING_CLAUSE + "No text, no speech bubbles, no motion lines, no " +
    "effects, no props that are not in the reference, no floor, no cast shadow. " +
    `BACKGROUND: a single completely uniform flat pure ${k.name} (${k.hex}) filling the entire background edge-to-edge, ` +
    "no gradients, no texture, no shading, no vignettes; clean even lighting." + keyFooter(keyId);
}

/**
 * The references and key colour of a pose: the anchor's KEYED picture (opaque, already on the character's key colour, as in
 * the prototype) with the anchor's key colour; else the portrait with the workshop's key colour. null without either.
 * `sheet` (art.refSheet, the character reference sheet, optional) rides along as the second reference.
 * {path, source: "anchor"|"portrait", keyColor, sheet?}
 */
export function poseRefOf(set, portrait, prefKey, sheet = "") {
  const main = set?.anchor?.keyed ? { path: set.anchor.keyed, source: "anchor", keyColor: cleanKeyId(set.anchor.keyColor) }
    : portrait ? { path: portrait, source: "portrait", keyColor: cleanKeyId(prefKey) } : null;
  if (main && typeof sheet === "string" && sheet && sheet !== main.path) main.sheet = sheet;
  return main;
}

/** The references sent with a pose: [the main one, the reference sheet when there is one]. */
export const poseRefPaths = (ref) => (ref ? [ref.path, ...(ref.sheet ? [ref.sheet] : [])] : []);

/** File stems: raw `<base>.<r>_raw` (provider bytes), cutout `<base>.<r>` (lossless RGBA PNG). */
export function poseStems(base, r) {
  const b = String(base || "pose").replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60) || "pose";
  return { raw: `${b}.${r}_raw`, cut: `${b}.${r}` };
}

/**
 * Workshop status of the pose: "missing", "ok" (made here, raw kept), "manual" (set by hand), "refused" (the provider
 * refused the last try: the intro shows the portrait), "failed". A pose that exists stays "ok"/"manual" after a failed try.
 */
export function poseStatus(art) {
  const g = art?.introPoseGen;
  if (art?.introPose) return g?.raw ? "ok" : "manual";
  if (g?.error) return g.error.code === "moderation" ? "refused" : "failed";
  return "missing";
}

/** Pose items of a finished batch that failed: [{actorUuid, error, code}]. */
export const poseBatchFailures = (rec, applyId) => kindBatchFailures(rec, applyId, POSE_KEY);
