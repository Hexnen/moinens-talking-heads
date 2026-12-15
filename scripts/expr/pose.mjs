// Character intro POSE (art.introPose): planning, pure (no Foundry; tested in dev/test-expr-pose.mjs).
// Port of the 2026-11-25 prototype (task scratchpad intro-look/poses/gen.mjs; results the user liked:
// Data/moinens-talking-heads/poses/omni-man_*.png): gpt-image-2.5-sunburst, /v1/images/edits, 1024x1536 portrait, ONE
// reference (the anchor's keyed picture, else the portrait), on a flat key colour (catalog.mjs keyColor / keyFooter); the
// result is cut out by chroma (chroma.mjs) into a WebP with exact alpha (webp.mjs D260). The raw picture (provider bytes) is kept.
// Optional second reference: the CHARACTER REFERENCE SHEET (art.refSheet, a full-body sheet; nothing makes it yet): when
// set, the prompt takes the whole outfit from it (a bust-only portrait makes the model invent the lower half).
// Optional POSE REFERENCE (art.introPoseRef, a picture the GM picks in the workshop, per actor): when set it is sent as
// the LAST reference and the prompt copies only the body pose from it (stance, limbs, camera angle) instead of the
// built-in dramatic pose; face, identity, outfit, colours and art style still come from the character's references.
// With two or more references OpenAI returns an already transparent RGBA PNG: chroma.mjs alphaCutout takes it as it is.
//
// Known model flaw (user 2026-11-25): some poses get an extra limb (Szara got three legs at every quality). Not solved
// here on purpose: regeneration is one click and the history keeps the last versions, so the GM picks a good one.

import { keyColor, keyFooter, cleanKeyId } from "./catalog.mjs";
import { kindBatchFailures } from "./strip.mjs";
import { outputGrowth } from "./output-growth.mjs";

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
 * Measured sync cost per pose of GPT Image 2.6 Sunburst (2026-11-25, OpenAI usage, 1024x1536, ONE reference): low
 * $0.0327, medium $0.0463 (ai-gen's table said ~$0.038 for low). Split into tokens so it scales: the input is one
 * reference at the 512 tier (~576 image tokens) + the pose prompt (~420 text tokens) = ~$0.0067 sync, the rest is output
 * (low ~866, medium ~1320 tokens). Each further reference (the reference sheet) adds its image tokens; output grows above
 * 2.4 MP like ai-gen's table. 2.6 has no Batch API; a batch figure would be half.
 */
export const POSE_MEASURED_26 = Object.freeze({ low: 0.0327, medium: 0.0463 });
export const POSE_26_INPUT = Object.freeze({ refTokens: 576, textTokens: 420 });
const RATES = Object.freeze({ sync: { textIn: 5, imageIn: 8, imageOut: 30 }, batch: { textIn: 2.5, imageIn: 4, imageOut: 15 } });
// output tokens from the measured 1024x1536 like ai-gen's curve (output-growth.mjs, bughunt 6 TH-1)
const growth = (w, h) => outputGrowth(w, h, POSE_GEN);

/** Sync USD of the references beyond the first (each at the 512 tier, like the measured one). */
export const extraRefsUsd = (refs) => Math.max(0, Math.round(Number(refs) || 1) - 1) * POSE_26_INPUT.refTokens * RATES.sync.imageIn / 1e6;

/** 2.6 Sunburst pose cost from the measured tokens: `refs` references, `width` x `height`, mode "batch" | sync. */
export function pose26Cost(quality, { refs = 1, mode = "sync", width = POSE_GEN.w, height = POSE_GEN.h } = {}) {
  const total = POSE_MEASURED_26[quality];
  if (!total) return null;
  const s = RATES.sync, inUsd = (POSE_26_INPUT.refTokens * s.imageIn + POSE_26_INPUT.textTokens * s.textIn) / 1e6;
  const outUsd = total - inUsd;
  const sync = inUsd + extraRefsUsd(refs) + outUsd * growth(width, height);
  return Math.round((mode === "batch" ? sync / 2 : sync) * 1e6) / 1e6;
}

/**
 * Per-pose USD while ai-gen has only its table guess (source "table"): the measured figure for gpt-image-2.5-sunburst
 * (POSE_MEASURED) and for gpt-image-2.6-sunburst (pose26Cost, `refs` references), else `fallback` (gen-plan
 * calibrated(): {cost, source}) or ai-gen's own figure.
 */
export function poseCost(tableCost, { model = "", quality, mode = "batch", source = "table", refs = 1 } = {}, fallback = null) {
  const m = POSE_MEASURED[quality];
  if (source === "table" && m && /gpt-image-2\.5-sunburst/i.test(String(model))) {
    // measured with ONE reference; each further one (sheet, pose reference) adds its image tokens (2.5 = 2.6 token rates)
    const sync = m + extraRefsUsd(refs);
    return { cost: Math.round((mode === "batch" ? sync / 2 : sync) * 1e6) / 1e6, source: "measured" };
  }
  if (source === "table" && /gpt-image-2\.6-sunburst/i.test(String(model))) {
    const c = pose26Cost(quality, { refs, mode: mode === "batch" ? "batch" : "sync" });
    if (c !== null) return { cost: c, source: "measured" };
  }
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
 * With a POSE REFERENCE (art.introPoseRef, sent as the LAST reference): which picture gives what; only the body pose is
 * copied from the last one. `sheet` = the reference sheet is the middle one (three pictures).
 */
export function poseRefClause({ sheet = false } = {}) {
  return `There are ${sheet ? "THREE" : "TWO"} reference images. The FIRST is the character as drawn for this game: take the face, ` +
    "the identity, the body type, the hairstyle, the outfit, the colours and the art style from it. " +
    (sheet ? "The SECOND is the character's full-body reference sheet: take the COMPLETE outfit from it, from head to toe, including " +
      "everything the first image does not show (the lower half of the outfit, legs and footwear); never invent any part of the outfit. " : "") +
    `The ${sheet ? "THIRD" : "SECOND"} is the POSE REFERENCE: copy ONLY the body pose from it - the stance, the angle of the torso, ` +
    "head and hips, the position of the arms, hands, legs and feet, the weight and balance, and the camera angle and " +
    "foreshortening. Take NOTHING else from the pose reference: not its face, identity, body type, hair, clothing, colours, " +
    "props, background, lighting or drawing style; whoever it shows is only a pose model. If it shows several figures, use the " +
    "most prominent one; if it does not show the whole body, continue the pose naturally for the parts it hides. ";
}

/** The outfit + anatomy clause when a pose reference is sent: the outfit comes from the character, never from the pose. */
export const POSE_OUTFIT_CLAUSE_REF = POSE_OUTFIT_CLAUSE.replace("as designed in the reference:",
  "as designed in the character's own reference (never from the pose reference):");

/**
 * The pose prompt: the prototype's text for key colour `keyId`, with the user's whole-figure framing and outfit + anatomy
 * clauses (2026-11-25); `sheet` = a character reference sheet is sent as the second reference (POSE_SHEET_CLAUSE before
 * the outfit clause); `pose` = a POSE REFERENCE is sent as the last reference: its body pose replaces the built-in
 * dramatic pose, everything else stays the character's (poseRefClause). Without `pose` the text is exactly as before.
 */
export function posePrompt(keyId, { sheet = false, pose = false } = {}) {
  const k = keyColor(keyId);
  if (pose) {
    return "Using the reference images, draw this SAME character in EXACTLY the body pose of the pose reference, as the " +
      "opening splash page of their comic introduction. " + poseRefClause({ sheet }) +
      "Draw it in the first reference's OWN comic art style (the same line work, colouring, shading and rendering), never in " +
      "the pose reference's style. Keep the same face, identity, age, body type, hairstyle, outfit and colours as the " +
      "character's own reference. " + POSE_OUTFIT_CLAUSE_REF +
      POSE_FRAMING_CLAUSE + "No text, no speech bubbles, no motion lines, no effects, no props that are not in the " +
      "character's own reference (ignore anything held in the pose reference), no floor, no cast shadow. " +
      `BACKGROUND: a single completely uniform flat pure ${k.name} (${k.hex}) filling the entire background edge-to-edge, ` +
      "no gradients, no texture, no shading, no vignettes; clean even lighting." + keyFooter(keyId);
  }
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
 * `sheet` (art.refSheet, the character reference sheet, optional) rides along as the second reference; `pose`
 * (art.introPoseRef, the GM's pose reference, optional) as the last one.
 * {path, source: "anchor"|"portrait", keyColor, sheet?, pose?}
 */
export function poseRefOf(set, portrait, prefKey, sheet = "", pose = "") {
  const main = set?.anchor?.keyed ? { path: set.anchor.keyed, source: "anchor", keyColor: cleanKeyId(set.anchor.keyColor) }
    : portrait ? { path: portrait, source: "portrait", keyColor: cleanKeyId(prefKey) } : null;
  if (main && typeof sheet === "string" && sheet && sheet !== main.path) main.sheet = sheet;
  if (main && typeof pose === "string" && pose && pose !== main.path && pose !== main.sheet) main.pose = pose;
  return main;
}

/** The references sent with a pose, in this order: [the main one, the reference sheet?, the pose reference?]. */
export const poseRefPaths = (ref) => (ref ? [ref.path, ...(ref.sheet ? [ref.sheet] : []), ...(ref.pose ? [ref.pose] : [])] : []);

/** The prompt options of a resolved reference (poseRefOf): {sheet, pose}. */
export const posePromptOpts = (ref) => ({ sheet: !!ref?.sheet, pose: !!ref?.pose });

/** A short name of a picture path for the GM ("…/poses/jojo%20run.webp" -> "jojo run.webp"). */
export function fileLabel(path) {
  const s = String(path ?? "").split(/[?#]/)[0].split("/").pop() ?? "";
  try { return decodeURIComponent(s); } catch { return s; }
}

/** File stems: raw `<base>.<r>_raw` (provider bytes), cutout `<base>.<r>` (WebP q0.95 with exact alpha; PNG before D260). */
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
