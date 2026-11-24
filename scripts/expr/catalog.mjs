// Expressions phase 2: the catalogue, key colours and prompts (pure, no Foundry; tested in dev/test-expr-gen.mjs).
//
// Ported from the roleplay workshop (dev/research/roleplay-expressions: workshopCatalog_expressions.ts, keyColors.ts) and
// from the live recipe that worked on gpt-image-2.5-flare (2026-11-24 test, report in the task scratchpad flare25-test):
//  - the ANCHOR is one repaint of the portrait on a flat key colour, same composition (user §14 Q1); it is the neutral
//    expression and the base of all others;
//  - an EXPRESSION is a whole-image edit of the anchor only (never of another expression); the head and gaze may move
//    (user §14: "mina to nie tylko wyraz twarzy"), so no head-patch and no "keep the head still" clause.
// Clauses are the roleplay's verbatim, three intensity levels each; level 2 is the default (user: undecided whether the
// subtle ones should default to 3, so the level is chosen per expression in the workshop).

/** The 9 emotions of the user's decision (8 roleplay "Basic" + determined). neutral = the anchor itself, not generated. */
export const CATALOG = Object.freeze({
  neutral: ["neutral, calm relaxed face, faintly soft eyes", "plain neutral, composed, steady even gaze", "stony neutral, impassive, cold flat stare"],
  smile: ["faint gentle smile, barely upturned lips, warm eyes", "clear pleasant smile, relaxed happy eyes", "broad happy smile, bright eyes, cheeks lifted"],
  laugh: ["light laugh, soft grin, crinkled eyes", "open laugh, wide smile, eyes bright and narrowed", "bursting into laughter, eyes squeezed shut, head tilted back, wide open mouth"],
  sad: ["quietly sad, faint frown, slightly lowered gaze, wistful", "clearly sad, downturned mouth, sorrowful eyes, lowered head", "deeply sad, strong downturned mouth, drooping inner brows, glistening eyes"],
  angry: ["mildly annoyed, slight frown, narrowed eyes, tense jaw", "irritated, furrowed brows, firm scowl, hard eyes", "openly angry, deeply furrowed brows, gritted teeth, fierce glare"],
  surprise: ["mildly surprised, slightly raised eyebrows, subtly widened eyes", "surprised, raised eyebrows, widened eyes, parted lips", "shocked, eyes wide open, eyebrows shot up, mouth open in a gasp"],
  shy: ["faintly embarrassed, light blush, small awkward smile", "embarrassed, clear blush, shy smile, eyes glancing aside", "deeply embarrassed, strong blush across cheeks, eyes darting away, flustered"],
  worry: ["slightly uneasy, faint worry, tense brows", "worried, uneasy frown, furrowed brows, tense look", "very anxious, deep worried frown, a bead of sweat, restless fearful eyes"],
  determined: ["quietly resolved, steady focused eyes, slight brow tension", "determined, focused gaze, set brows, firm mouth", "fiercely determined, furrowed brows, firm clenched jaw, burning eyes"]
});
export const LEVELS = Object.freeze([1, 2, 3]);
export const DEFAULT_LEVEL = 2;
/** The anchor is the neutral expression (user §14): the set generates every other one. */
export const ANCHOR_KEY = "neutral";
export const GENERATED_KEYS = Object.freeze(Object.keys(CATALOG).filter((k) => k !== ANCHOR_KEY));

/** Clause of a catalogue emotion at level 1..3 (anything else = level 2); "" for a key outside the catalogue. */
export function clauseFor(key, level = DEFAULT_LEVEL) {
  const c = CATALOG[key];
  if (!c) return "";
  const l = LEVELS.includes(Number(level)) ? Number(level) : DEFAULT_LEVEL;
  return c[l - 1];
}
export const cleanLevel = (v) => (LEVELS.includes(Number(v)) ? Number(v) : DEFAULT_LEVEL);

/**
 * Key colours (roleplay keyColors.ts, measured there: cyan has the flattest background, so it is the default). `shift` =
 * where the model moves a character element that would come out in the key colour (chosen per colour, not computed).
 */
export const KEY_COLORS = Object.freeze({
  cyan: { hex: "#00FFFF", rgb: [0, 255, 255], name: "cyan", shift: "toward deep blue (more violet, darker) or toward pure green (more yellow)" },
  magenta: { hex: "#FF00FF", rgb: [255, 0, 255], name: "magenta", shift: "toward violet-purple (more blue, less red) or toward warm rose-red (more red, less blue)" },
  green: { hex: "#00FF00", rgb: [0, 255, 0], name: "green", shift: "toward cyan (more blue) or olive (more yellow)" }
});
export const DEFAULT_KEY = "cyan";
export const keyColor = (id) => KEY_COLORS[id] ?? KEY_COLORS[DEFAULT_KEY];
export const cleanKeyId = (id) => (KEY_COLORS[id] ? id : DEFAULT_KEY);

/** The key-colour guard, always the LAST part of the anchor prompt (roleplay anchorKeyFooter). */
export function keyFooter(id) {
  const k = keyColor(id);
  return "\n--- TECHNICAL CONSTRAINT ---\n" +
    "This image will be processed by a chroma-key pipeline that REMOVES every pixel " +
    `close to ${k.hex}. The character must not contain that color or anything close to ` +
    `it — no ${k.name} clothing, eyes, jewelry, highlights or reflections; shift any ${k.name} ` +
    `element ${k.shift}. Pure ${k.name} is RESERVED ` +
    `for the background only. No ${k.name} light spill on the character, hair or outfit.`;
}

/** Anchor: repaint of the EXISTING portrait on a flat key colour, same composition (the recipe of the live test). */
export function anchorPrompt(id = DEFAULT_KEY) {
  const k = keyColor(id);
  return "Using the reference image, repaint this exact character portrait of the SAME character for a visual novel, illustration. " +
    `BACKGROUND: a single completely uniform flat pure ${k.name} (${k.hex}) filling the ` +
    "entire background behind the character edge-to-edge, no gradients, no texture, " +
    "no shading, no vignettes; clean even lighting with a soft key from the left. " +
    "Subject: the character from the reference image, with exactly the same composition, crop, framing, camera angle, " +
    "camera distance, pose and position in the frame as the reference. " +
    "Neutral calm expression with a relaxed mouth. " +
    "Details: same art style, line work, colours, rendering and lighting as the reference; clean line, consistent character design; " +
    "subtle natural facial asymmetry, lively expressive eyes. " +
    "Constraints: keep the same facial identity and likeness as the reference image; keep the same hairstyle, outfit and every " +
    "detail of the character; keep proportions natural; avoid caricature; " +
    "no puffy or bloated face, no plastic airbrushed skin, no flat emotionless eyes; " +
    "no text, no watermark, no logo, no extra characters." +
    keyFooter(id);
}

/**
 * Expression: a whole-image edit of the anchor (the roleplay expression tail without its 15° allowance and without
 * forbidding head movement: the head and gaze may move with the emotion; the user's §14). `clause` = a catalogue clause
 * or the GM's own text for a custom expression.
 */
export function expressionPrompt(clause) {
  const c = String(clause ?? "").trim().replace(/\.+$/, "");
  return `Using the reference image, change the facial expression to: ${c}. ` +
    "The head and the gaze may move naturally with the emotion. " +
    "Keep the face, identity, hairstyle, outfit, camera distance, framing, " +
    "lighting, background and art style exactly as in the base portrait — change " +
    "nothing except the expression, the head and gaze movement that goes with it, and any hand gesture " +
    "explicitly named in the expression description. Keep facial proportions natural " +
    "and consistent with the reference; no caricature, no exaggeration.";
}
