// Character intro VARIANTS (dev/intro-variants.md): several different treatments of the same show (layout, camera,
// reveal, typography motion), all in the one style (panel + rays + halftone, the yellow ribbon with the NAME, the title on
// the black plate, the accent duplicate, Titles lettering, the intro sound at the title hit). Pure, no Foundry.
//
// Which variant plays is decided ONCE, on the writer (a GM: show-writer.mjs opIntro), and travels in the payload
// (payload.variant), so every seat plays the same one. Order of choice: the variant asked for (api.intro.play(target,
// { variant }), "Show me"), else the character's own (the intro flag's `variant`), else a varied rotation that avoids the
// last ones played in this world (world setting `introRecent`, written by the writer).
// A seat that does not know a variant id (an older client) plays the default one: the id travels as any id-like string.

/** The variants, in the order the intro window lists them. */
export const INTRO_VARIANTS = Object.freeze(["cut-in", "drop", "smash", "page", "super", "collage", "press"]);
export const DEFAULT_VARIANT = "cut-in";
/** How many of the last played variants a random pick avoids: half of them, at least one (4 variants: the last two). */
export const avoidCount = (n) => (n <= 1 ? 0 : Math.max(1, Math.floor(n / 2)));
/** The rotation memory (world setting `introRecent`): this many ids, newest last. */
export const RECENT_MAX = 8;

/** Any id-like string (what a payload keeps; an unknown one plays the default variant). */
export const variantId = (v) => (typeof v === "string" && /^[a-z0-9-]{1,24}$/.test(v.trim()) ? v.trim() : "");
/** A known variant id, else "" (= random without repeats). */
export const cleanVariant = (v, ids = INTRO_VARIANTS) => { const s = variantId(v); return ids.includes(s) ? s : ""; };
/** The variant a seat plays for a payload's id: a known one, else the default. */
export const playable = (v, ids = INTRO_VARIANTS) => cleanVariant(v, ids) || DEFAULT_VARIANT;

/** The last `k` DIFFERENT variants of the history (newest first). */
export function lastDistinct(recent, k, ids = INTRO_VARIANTS) {
  const out = [];
  const list = Array.isArray(recent) ? recent : [];
  for (let i = list.length - 1; i >= 0 && out.length < k; i--) { const v = cleanVariant(list[i], ids); if (v && !out.includes(v)) out.push(v); }
  return out;
}

/** A random variant that is none of the last avoidCount() played (rand() in [0, 1)). */
export function pickVariant(recent, rand = Math.random, ids = INTRO_VARIANTS) {
  if (!ids.length) return DEFAULT_VARIANT;
  const last = lastDistinct(recent, avoidCount(ids.length), ids);
  const pool = ids.filter((v) => !last.includes(v));
  const list = pool.length ? pool : ids;
  const r = Number(rand());
  return list[Math.min(list.length - 1, Math.max(0, Math.floor((Number.isFinite(r) ? r : 0) * list.length)))];
}

/** The variant to play: asked for, else the character's own, else pickVariant. -> { variant, random } */
export function resolveVariant({ requested = "", own = "", recent = [], rand = Math.random, ids = INTRO_VARIANTS } = {}) {
  const fixed = cleanVariant(requested, ids) || cleanVariant(own, ids);
  return fixed ? { variant: fixed, random: false } : { variant: pickVariant(recent, rand, ids), random: true };
}

/** The history after playing `id` (bad entries dropped, at most RECENT_MAX, newest last). */
export const pushRecent = (recent, id) => [...(Array.isArray(recent) ? recent : []).map((v) => variantId(v)).filter(Boolean), variantId(id)].filter(Boolean).slice(-RECENT_MAX);
