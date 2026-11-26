// VS eye strip (the no-names VS screen, art.vsStrip): planning, pure (no Foundry; tested in dev/test-expr-strip.mjs).
// Port of the roleplay app's workshop strip (dev/research/roleplay-expressions/all/workshopCatalog_extras.ts:
// workshopStripPrompt, WORKSHOP_STRIP_RATIO = 4) with the prompt adapted to the character's own comic style (the
// 2026-11-24 prototype: 5 strips, gpt-image-2.5-sunburst medium, 1536x1024 /v1/images/edits). The model cannot draw
// 4 : 1, so it draws 3 : 2 with the eyes on the midline and the band is cut here. The raw picture is kept, so the band
// can be cut again (another height) without a new call.
//
// Crop: the band is the full width, width / 4 high; its centre is `crop` (0..1 of the raw height). Hand-picked centres of
// the five prototype strips were 0.35-0.52 (the model does not keep the eyes exactly on the midline), so a fixed
// automatic value cannot be right for every picture: the workshop starts at DEFAULT_CROP and the GM moves the band on a
// preview of the raw picture (a slider), then "Apply" cuts it again from the raw (free).

export const STRIP_KEY = "strip";
export const STRIP_RATIO = 4;
/** What the model is asked for (3 : 2, the widest gpt-image-2.5 preset). */
export const STRIP_GEN = Object.freeze({ w: 1536, h: 1024 });
/** Default band centre (fraction of the raw height): the middle of the prototype's hand-picked 0.35-0.52. */
export const DEFAULT_CROP = 0.44;
export const STRIP_DIR = "moinens-talking-heads/strips";
/** Default model of a strip (user 2026-11-24): GPT Image 2.5 Sunburst, medium, through the Batch API. */
export const STRIP_DEFAULTS = Object.freeze({ provider: "openai", model: "gpt-image-2.5-sunburst", quality: "medium" });
/** Background the reference is flattened on (a cutout's transparent pixels would otherwise go black or be read as a mask). */
export const REF_BG = Object.freeze([46, 46, 52]);
export const REF_MAX_EDGE = 1024;

/** The strip prompt: the roleplay one, but in the reference's own comic style (the prototype's text, verbatim). */
export function stripPrompt() {
  return (
    "Using the reference image, draw a single wide horizontal strip in the SAME art style as the reference: an intense " +
    "close-up of the SAME character's eyes and upper face only. Match the character's features EXACTLY as in the reference: " +
    "eye shape, iris colour, eyebrows, skin tone, any mask or visor, and the hairstyle with its exact length and colour. " +
    "Do not add ANYTHING the character does not have in the reference, and do not make the hair any longer or shorter than " +
    "it is there. Do not copy the reference literally: render the character as a polished, high-end American superhero " +
    "comic-book panel drawn in the reference's own style (bold confident ink lines, flat cel colours with hard-edged " +
    "shadows, clean comic colouring). Composition: a very wide, low panoramic framing; both eyes fully visible; face frontal " +
    "or at a slight dynamic angle; framed from mid-forehead to the upper part of the nose; the gaze intense, focused and " +
    "confrontational; the character fills almost the entire width; no neck, no shoulders, none of the rest of the figure. " +
    "Compose for a band crop: keep both eyes exactly on the horizontal midline of the image - the top and bottom of the frame " +
    "will be cropped away to a wide strip centered on the eyes, so everything essential (eyes, eyebrows) must sit within that " +
    "central band. Fill the ENTIRE canvas edge-to-edge with the artwork: absolutely NO letterbox bars, NO black bands, NO " +
    "empty margins at the top or bottom - the wide-strip format is created by cropping afterwards, never by painting bars " +
    "into the image. Mood: a dramatic \"VS\" confrontation panel, bold light and shadow, subtle rim light, high contrast. " +
    "Background: simple, dark and abstract, faint streaks of light or energy, nothing distracting from the face. " +
    "Do not add: the word \"VS\", any text, speech balloons, frames, a second character, extra eyes, symbols, logos, or a split-screen."
  );
}

/** A crop centre from anything (slider string, stored value): 0..1, else the default. */
export function cleanCrop(v) {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : DEFAULT_CROP;
}

/**
 * The band of a raw picture w x h: the full width, round(w / ratio) high (the whole height when the picture is
 * wider than that), centred on `crop` and clamped inside the picture. `center` = the centre really used (0..1).
 */
export function stripRect(w, h, crop = DEFAULT_CROP, ratio = STRIP_RATIO) {
  const sh = Math.max(1, Math.min(h, Math.round(w / ratio)));
  const want = cleanCrop(crop) * h - sh / 2;
  const sy = Math.round(Math.min(h - sh, Math.max(0, want)));
  return { sx: 0, sy, sw: w, sh, center: h ? (sy + sh / 2) / h : 0.5 };
}

/** The slider range: band centres that keep the band inside the picture ({min, max}, fractions of the height). */
export function cropRange(w, h, ratio = STRIP_RATIO) {
  const f = h ? Math.min(1, w / ratio / h) : 1;
  return { min: f / 2, max: 1 - f / 2, band: f };
}

/** Reference flattening: the longest side at most REF_MAX_EDGE (never enlarged). */
export function refSize(w, h, max = REF_MAX_EDGE) {
  const k = Math.min(1, max / Math.max(w, h, 1));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** File stems: raw `<base>.<r>_raw` (provider bytes), band `<base>.<r>.c<centre in 0.1 %>` (a new name per crop). */
export function stripStems(base, r, crop = DEFAULT_CROP) {
  const b = String(base || "strip").replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60) || "strip";
  return { raw: `${b}.${r}_raw`, band: `${b}.${r}.c${Math.round(cleanCrop(crop) * 1000)}` };
}

/** "moderation" when the provider's safety system refused the picture (OpenAI: moderation_block), else "failed". */
export function stripErrorCode(err) {
  const s = String(err?.code ?? "") + " " + String(err?.message ?? err ?? "");
  return /moderation|safety system|content[_ ]policy|safety_violation|rejected by the safety/i.test(s) ? "moderation" : "failed";
}

/**
 * The reference of a strip: the anchor (neutral expression, cutout) when the set has one, else the portrait.
 * {path, source: "anchor"|"portrait"} or null.
 */
export function stripRefOf(set, portrait) {
  if (set?.anchor?.img) return { path: set.anchor.img, source: "anchor" };
  return portrait ? { path: portrait, source: "portrait" } : null;
}

/**
 * Workshop status of the strip: "missing", "ok" (made here, raw kept), "manual" (a strip set by hand, no raw: no re-crop),
 * "refused" (the provider refused the last try: the VS uses the face band), "failed" (the last try failed otherwise).
 * A strip that exists stays "ok"/"manual" after a failed regeneration (the error is shown next to it).
 */
export function stripStatus(art) {
  const g = art?.vsStripGen;
  if (art?.vsStrip) return g?.raw ? "ok" : "manual";
  if (g?.error) return g.error.code === "moderation" ? "refused" : "failed";
  return "missing";
}

const BATCH_DONE = ["done", "error", "cancelled"];
/**
 * Items of payload kind `kind` (strip, pose, anchor, expr) of a finished batch that failed: [{actorUuid, error, code}]
 * (stripErrorCode); `withPayload` adds the item's payload (the anchor / expression report needs its key and `then`).
 */
export function kindBatchFailures(rec, applyId, kind, { withPayload = false } = {}) {
  if (!rec || !BATCH_DONE.includes(rec.status)) return [];
  const ours = (rec.items ?? []).filter((i) => i?.meta?.apply === applyId && i.meta?.payload?.kind === kind);
  if (!ours.length) return [];
  const failed = new Map((rec.failed ?? []).map((f) => [f.id, f]));
  const settled = new Set(rec.ingest?.ids ?? []);
  const out = [];
  for (const it of ours) {
    const p = it.meta.payload, f = failed.get(it.id);
    const raw = f ? String(f.error ?? "error") : (rec.status !== "done" && !settled.has(it.id) ? String(rec.error ?? rec.status) : "");
    if (!raw) continue;
    // bugfix H-12: our own handler's reason comes back as "[module:<code>] <text>" (ai-gen moduleErrorText)
    const own = /^\[module(?::([\w-]{1,40}))?\]\s*([\s\S]*)$/.exec(raw);
    const error = own ? own[2].trim() || raw : raw;
    const code = own?.[1] === "noKey" ? "cut" : stripErrorCode(error);
    out.push({ actorUuid: p.actorUuid, error, code, ...(withPayload ? { payload: p } : {}) });
  }
  return out;
}
/** Strip items of a finished batch that failed: [{actorUuid, error, code}] (code from stripErrorCode). */
export const stripBatchFailures = (rec, applyId) => kindBatchFailures(rec, applyId, STRIP_KEY);
