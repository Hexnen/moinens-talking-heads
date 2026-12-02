// WebP for the pictures this module saves (owner 2026-12-02: "everything should be WebP unless we really need PNG").
// Pure, no Foundry (the encoder takes an injectable canvas; tested in dev/test-expr-webp.mjs).
//
// What is saved how (decisions D260-D267; D264-D265 = the migration below):
//   cut   expression / anchor cutout, intro pose cutout (RGBA)   lossy WebP q0.95 + losslessly coded alpha (D260). Measured
//         on the six real pose cutouts (Data/moinens-talking-heads/poses): 9-10 % of the PNG, alpha bit-exact on every
//         pixel, colour over grey mean 1.4-1.9 / 255; 4:2:0 chroma softens the hue of 1-px semi-transparent fringes (seen
//         only at 10x). Same quality as ai-gen's cutouts (cutout-core.mjs CUTOUT_WEBP_QUALITY, D195).
//   band  the VS eye strip band (opaque RGB)                     lossy WebP q0.95 (D262): 16-18 % of the PNG.
//   keyed the picture on the key colour (opaque RGB)            LOSSLESS WebP (VP8L, D261): it is a processing input (the
//         anchor's one is the edit source of every expression, every depth map is computed from a keyed picture, the pose
//         uses it as reference), so its pixels stay exact; only 6-12 % smaller than the PNG, checked as VP8L before upload.
//   raw   the provider's bytes                                   kept as returned (PNG; D263), never re-encoded here: it is
//         the lossless source the chroma key cuts (again: reprocess, strip re-crop) and its path identifies a batch
//         result (replay checks compare raw paths).
//   The reference sent with a strip / pose request (gen-strip-pose.mjs stripRefBlob) stays an in-memory PNG (D266): it
//   is never saved, and the paid request's body is not changed without a paid test. Depth maps are ai-gen's 16-bit PNG
//   (D267): WebP has 8 bits per channel; Talking Heads never writes them.
// A browser that cannot make the WebP (no OffscreenCanvas, an encoder that hands back PNG, a "lossless" WebP that is not
// VP8L) gets the old lossless PNG instead: nothing is lost, only space.

/** Lossy WebP quality of cutouts and strip bands (D260 / D262). */
export const WEBP_QUALITY = 0.95;
/** Chromium encodes canvas WebP at quality 1 as LOSSLESS (VP8L). */
export const WEBP_LOSSLESS = 1;
/** WebP's largest side. */
export const WEBP_MAX_SIDE = 16383;
/** Which encoding each kind of picture gets. */
export const KIND_ENCODING = Object.freeze({ cut: "lossy", band: "lossy", keyed: "lossless" });

const ascii = (b, i, n) => String.fromCharCode(...b.subarray(i, i + n));
const u32le = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;

/** The chunk names of a WebP file (RIFF....WEBP), [] when it is not one. */
export function webpChunks(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  if (b.length < 20 || ascii(b, 0, 4) !== "RIFF" || ascii(b, 8, 4) !== "WEBP") return [];
  const out = [];
  for (let i = 12; i + 8 <= b.length;) {
    const n = u32le(b, i + 4);
    out.push(ascii(b, i, 4));
    i += 8 + n + (n & 1);
  }
  return out;
}
export const isWebp = (bytes) => webpChunks(bytes).length > 0;
/** Lossless = the picture is a VP8L bitstream (simple or inside VP8X); a VP8 (lossy) chunk anywhere = not lossless. */
export function isLosslessWebp(bytes) {
  const c = webpChunks(bytes);
  return c.includes("VP8L") && !c.includes("VP8 ");
}
export const isPng = (bytes) => {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes ?? []);
  return b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47;
};

/**
 * WebP of RGBA pixels (straight alpha, as getImageData gives them), or null when this browser cannot make the asked one.
 * kind: "cut" | "band" (lossy q0.95) | "keyed" (lossless; null unless the result really is VP8L).
 * A 2D canvas keeps colour premultiplied: alpha is exact, colour under fully transparent pixels is not kept (nothing reads
 * it: every consumer draws or uploads the picture premultiplied).
 * @returns {Promise<Blob|null>}
 */
export async function encodeWebp(rgba, w, h, kind, { makeCanvas, makeImageData, quality } = {}) {
  try {
    const enc = KIND_ENCODING[kind];
    if (!enc || !(w > 0 && h > 0) || w > WEBP_MAX_SIDE || h > WEBP_MAX_SIDE) return null;
    const px = rgba instanceof Uint8ClampedArray ? rgba : new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.byteLength);
    if (px.length !== w * h * 4) return null;
    const mk = makeCanvas ?? ((cw, ch) => new OffscreenCanvas(cw, ch));
    const id = makeImageData ?? ((d, iw, ih) => new ImageData(d, iw, ih));
    const c = mk(w, h);
    c.getContext("2d").putImageData(id(px, w, h), 0, 0);
    const q = enc === "lossless" ? WEBP_LOSSLESS : (quality ?? WEBP_QUALITY);
    const b = await c.convertToBlob({ type: "image/webp", quality: q });
    if (!b || b.type !== "image/webp" || !(b.size > 0)) return null;
    const head = new Uint8Array(await b.arrayBuffer());
    if (!isWebp(head)) return null;
    if (enc === "lossless" && !isLosslessWebp(head)) return null;   // e.g. a browser whose quality 1 is still lossy
    return b;
  } catch { return null; }
}

// ------------------------------------------------------------------------------------------------ migration plan (D264)
// Old characters: the PNG pictures this module made, referenced from the actor's art flag, get a WebP twin next to them
// and the flag is rewritten to it. Only files in this module's own folders; never a raw (provider bytes), never a depth
// map (16-bit PNG, ai-gen's), never a file the GM picked from elsewhere. The old PNG stays (no delete; the owner decides).

/** Data folders this module writes pictures to (gen-plan SETS_ROOT, strip.mjs STRIP_DIR, pose.mjs POSE_DIR). */
export const OWN_ROOTS = Object.freeze(["moinens-talking-heads/sets/", "moinens-talking-heads/strips/", "moinens-talking-heads/poses/"]);
/** Version of the one-time migration; a world setting remembers the last finished one. */
export const MIGRATION_VERSION = 1;
/** A run that could not finish (busy actor, network) is tried again at the next start-up, at most this many times. */
export const MIGRATION_MAX_TRIES = 5;

const normPath = (p) => String(p ?? "").replace(/^\/+/, "");

/** "cut" | "keyed" | "band" for a PNG this module made, else null (not ours, not PNG, a raw, a depth map). */
export function migrationKind(path) {
  const p = normPath(path);
  if (!/\.png$/i.test(p) || /[?#]/.test(p)) return null;
  if (!OWN_ROOTS.some((r) => p.startsWith(r))) return null;
  const file = p.slice(p.lastIndexOf("/") + 1);
  if (/_raw\.png$/i.test(file) || /depth/i.test(file)) return null;
  if (/_key\.png$/i.test(file)) return "keyed";
  if (p.startsWith(OWN_ROOTS[1])) return "band";
  return "cut";
}
/** The WebP twin of a PNG path (same folder, same stem). */
export const webpPathOf = (path) => String(path).replace(/\.png$/i, ".webp");

/**
 * Every PNG of ours a (normalized, v2) art flag points at, from the fields that hold pictures: each set's anchor and
 * items (img, keyed, their history), the VS strip (+ its history) and the intro pose (+ its history).
 * @returns {{path:string, kind:string}[]}  unique paths
 */
export function pngTargets(art) {
  const seen = new Map();
  const add = (p) => { const k = typeof p === "string" ? migrationKind(p) : null; if (k && !seen.has(p)) seen.set(p, k); };
  const gen = (o) => { if (o && typeof o === "object") { add(o.img); add(o.keyed); } };
  for (const set of Object.values(art?.sets ?? {})) {
    gen(set?.anchor);
    for (const it of Object.values(set?.items ?? {})) { gen(it); for (const h of it?.history ?? []) gen(h); }
  }
  add(art?.vsStrip);
  for (const h of art?.vsStripGen?.history ?? []) gen(h);
  add(art?.introPose);
  for (const h of art?.introPoseGen?.history ?? []) gen(h);
  return [...seen].map(([path, kind]) => ({ path, kind }));
}

/**
 * Replace every string equal to a key of `map` (old path -> new path) anywhere in `art` (a deep copy is returned).
 * A path the GM also chose as pose reference (introPoseRef / history poseRef) follows the same picture.
 * @returns {{art:object, changed:number, keys:string[]}}  keys = expression keys whose shown picture (img) changed
 */
export function swapPaths(art, map) {
  let changed = 0;
  const walk = (v) => {
    if (typeof v === "string") { if (Object.hasOwn(map, v)) { changed++; return map[v]; } return v; }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = walk(x); return o; }
    return v;
  };
  const out = walk(art);
  const keys = [];
  for (const set of Object.values(art?.sets ?? {})) {
    for (const [k, it] of Object.entries(set?.items ?? {})) if (typeof it?.img === "string" && Object.hasOwn(map, it.img)) keys.push(k);
  }
  return { art: out, changed, keys };
}

/** Does this stored value (a flag, a setting) mention `path` anywhere? */
export function mentions(value, path) {
  if (typeof value === "string") return value === path;
  if (Array.isArray(value)) return value.some((v) => mentions(v, path));
  if (value && typeof value === "object") return Object.values(value).some((v) => mentions(v, path));
  return false;
}

/**
 * Check of a converted picture against its source (both decoded to straight RGBA of the same size). Alpha must be equal
 * on every pixel; colour is compared as composited (premultiplied: what any background shows), lossless = equal.
 * Limits for lossy (D265): mean <= 6 and p99 <= 48 levels over the visible pixels (a broken encode, a shifted colour,
 * another picture fail it); measured at q0.95 on the real files: cutouts mean 1.4-3.6, p99 11-26; bands mean 2.8-3.2, p99 24-31.
 * @returns {{ok:boolean, why?:string, alphaDiff:number, mean:number, p99:number, max:number}}
 */
export function verifyPixels(src, out, { lossless = false, maxMean = 6, maxP99 = 48 } = {}) {
  if (!src || !out || src.length !== out.length) return { ok: false, why: "size", alphaDiff: -1, mean: NaN, p99: NaN, max: NaN };
  const hist = new Uint32Array(256);
  let alphaDiff = 0, n = 0, sum = 0, max = 0;
  for (let i = 0; i < src.length; i += 4) {
    const a = src[i + 3];
    if (a !== out[i + 3]) { alphaDiff++; continue; }
    if (!a) continue;
    let e = 0;
    for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(src[i + c] - out[i + c]) * a / 255);
    const r = Math.min(255, Math.round(e));
    hist[r]++; n++; sum += e; if (e > max) max = e;
  }
  let p99 = 0;
  for (let k = 0, acc = 0; k < 256; k++) { acc += hist[k]; if (acc >= n * 0.99) { p99 = k; break; } }
  const mean = n ? sum / n : 0;
  const res = { alphaDiff, mean: Math.round(mean * 100) / 100, p99, max: Math.round(max) };
  if (alphaDiff) return { ok: false, why: "alpha", ...res };
  // lossless: a premultiplied canvas can move a semi-transparent pixel's colour by rounding (<= 1 level once composited)
  if (lossless ? max > 1 : (mean > maxMean || p99 > maxP99)) return { ok: false, why: "colour", ...res };
  return { ok: true, ...res };
}
