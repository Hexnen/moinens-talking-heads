// VS manual eye frame (art.vsEyes, the no-names VS screen): pure, no Foundry (tested in dev/test-expr-eyes.mjs).
// User 2026-11-25 ("ręczna ramka oczu"): in the workshop the GM drags a rectangle over the eyes on the character's VS
// picture (the picture its card shows: cast-pure pictureOf); it is saved on the actor and becomes the character's band
// when it has no generated strip. Precedence on the VS: generated strip > manual frame > the default mystery eyes.
// The frame keeps the strip's own 4 : 1 (STRIP_RATIO: eyes only, brows to under the eyes) and remembers the picture it
// was set on (src): a frame of another picture (the art changed, a disguise) is never used.
//
// art.vsEyes = { src, x, y, w, h }   x, y, w, h = shares 0..1 of the picture's width / height (top-left, size)
import { cleanPath } from "../state.mjs";
import { STRIP_RATIO } from "./strip.mjs";

export const EYES_RATIO = STRIP_RATIO;
/** The least frame width, a share of the picture's width (a smaller one is a mis-click). */
export const EYES_MIN_W = 0.04;

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : NaN);
const r4 = (v) => Math.round(v * 10000) / 10000;

/** A stored frame -> { src, x, y, w, h } clean (inside the picture, rounded), or null. */
export function cleanEyes(raw) {
  if (!raw || typeof raw !== "object") return null;
  const src = cleanPath(raw.src);
  let [x, y, w, h] = [raw.x, raw.y, raw.w, raw.h].map(num);
  if (!src || ![x, y, w, h].every(Number.isFinite)) return null;
  if (w < EYES_MIN_W * 0.5 || h <= 0 || w > 1.0001 || h > 1.0001) return null;
  w = Math.min(1, w); h = Math.min(1, h);
  x = Math.min(1 - w, Math.max(0, x)); y = Math.min(1 - h, Math.max(0, y));
  return { src, x: r4(x), y: r4(y), w: r4(w), h: r4(h) };
}

/** The frame as the payload carries it ([x, y, w, h]) when it belongs to `src`, else null. */
export function eyesRectFor(eyes, src) {
  const e = cleanEyes(eyes);
  return e && src && e.src === src ? [e.x, e.y, e.w, e.h] : null;
}

/** px frame { x, y, w, h } on a picture imgW x imgH -> shares (the stored form, without src). */
export const toShares = (f, imgW, imgH) => ({ x: r4(f.x / imgW), y: r4(f.y / imgH), w: r4(f.w / imgW), h: r4(f.h / imgH) });
/** Stored shares -> px frame on a picture imgW x imgH. */
export const fromShares = (e, imgW, imgH) => ({ x: e.x * imgW, y: e.y * imgH, w: e.w * imgW, h: e.h * imgH });

/** Keep a px frame of ratio `ratio` inside the picture: no wider than the picture (nor taller), then moved inside. */
export function fitInside(f, imgW, imgH, ratio = EYES_RATIO) {
  let w = Math.max(imgW * EYES_MIN_W, Math.min(f.w, imgW, imgH * ratio)), h = w / ratio;
  const cx = f.x + f.w / 2, cy = f.y + f.h / 2;
  const x = Math.min(imgW - w, Math.max(0, cx - w / 2)), y = Math.min(imgH - h, Math.max(0, cy - h / 2));
  return { x, y, w, h };
}

/**
 * A frame drawn by dragging from p0 to p1 (px on the picture): ratio fixed (width : height = `ratio`), the corner at
 * p0, growing toward p1; its width is the larger of the drag's width and its height x ratio (so a mostly vertical drag
 * still draws). Then kept inside the picture.
 */
export function dragFrame(p0, p1, imgW, imgH, ratio = EYES_RATIO) {
  const dx = p1.x - p0.x, dy = p1.y - p0.y;
  let w = Math.max(Math.abs(dx), Math.abs(dy) * ratio, imgW * EYES_MIN_W);
  w = Math.min(w, imgW, imgH * ratio);
  const h = w / ratio;
  let x = dx < 0 ? p0.x - w : p0.x, y = dy < 0 ? p0.y - h : p0.y;
  x = Math.min(imgW - w, Math.max(0, x)); y = Math.min(imgH - h, Math.max(0, y));
  return { x, y, w, h };
}

/** The frame moved by (dx, dy) px, kept inside the picture. */
export function moveFrame(f, dx, dy, imgW, imgH) {
  return { x: Math.min(imgW - f.w, Math.max(0, f.x + dx)), y: Math.min(imgH - f.h, Math.max(0, f.y + dy)), w: f.w, h: f.h };
}

/** The frame scaled round its middle by k (the wheel), ratio kept, kept inside the picture. */
export function scaleFrame(f, k, imgW, imgH, ratio = EYES_RATIO) {
  const w = f.w * k;
  return fitInside({ x: f.x + f.w / 2 - w / 2, y: f.y + f.h / 2 - w / ratio / 2, w, h: w / ratio }, imgW, imgH, ratio);
}

/** The first suggestion (no frame yet): a cut from the outline guess (faceBand's { sx, sy, sw, sh }), else the middle
 *  of the picture's upper part. px frame of ratio `ratio`. */
export function suggestFrame(band, imgW, imgH, ratio = EYES_RATIO) {
  if (band && [band.sx, band.sy, band.sw, band.sh].every(Number.isFinite) && band.sw > 0) {
    return fitInside({ x: band.sx, y: band.sy, w: band.sw, h: band.sw / ratio }, imgW, imgH, ratio);
  }
  const w = imgW * 0.6;
  return fitInside({ x: imgW * 0.2, y: imgH * 0.2, w, h: w / ratio }, imgW, imgH, ratio);
}
