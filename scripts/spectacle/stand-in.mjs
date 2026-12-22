// STAND-INS: a picture given to LETR as a FIGURE (moved out of intro-kit.mjs, so the VS look can use them too): a hidden
// canvas of the figure at its rest box in window px, in a hidden fixed host on the body. LETR reads its picture for the
// silhouette and its box for the place.
//
// intro-perf v10 (dev/intro-perf-v10.md): it stays a plain (GPU) canvas, drawn as before: LETR's drawings that copy it (the
// old shadow frame's 24 enlarged outlines) then stay on the GPU too. A SOFTWARE stand-in was tried: no read-back waits, but
// it moved LETR's shadow drawing to the CPU (a steady 16-17 ms raster in the lead). The read-backs of it happen in the
// prepare's idle slots instead (look-intro: I.warmFor, I.warm), early and once per kept stand-in.
// It is KEPT per picture and rest box (standKey), not per show: LETR keeps the art it works out per picture element, so the
// next show of the same figure in the same window reads nothing again. At most STAND_MAX are kept (oldest out).
// Lead LETR (dev/intro-perf-lead-letr.md): the stand-in's PIXELS depend only on the picture, its crop and the canvas size (the
// long side is always the same, the box keeps the crop's aspect), never on the box's place: the key holds only those, and a
// kept stand-in is moved to the box asked for (standAt). So one stand-in (and LETR's art of it, 25-45 ms of pixel work on a
// real pose) serves every variant and window size, and stand-warm.mjs can make it at world load. A picture named with
// nameBitmap(pic, url) is keyed by its url, so the same file decoded again (cache trimmed) still finds it.
//
// `big` (anime-hit.mjs, LETR 1.9.46): for the hand-drawn cut, where the portrait is drawn as tall as the window: a finer
// canvas (STAND_BIG), and a picture without a cut-out (a framed portrait, an eye strip) or without a picture at all (`paint`
// draws it) is a figure as well: a panel, inked like the rest.
const px = (v) => `${Math.round(v * 10) / 10}px`;
export const STAND_SIDE = 256, STAND_BIG = 640;   // px of the long side: what the old frames read, what the drawn cut shows
export const STAND_MAX = 20;   // (a VS asks for up to eight of its own)
const stands = new Map();   // standKey -> host (insertion order = age)
const bitmapIds = new WeakMap();
const bitmapUrls = new WeakMap();
let bitmapSeq = 0;
/** The picture `pic` was decoded from `url` (decoding is deterministic: the same file gives the same pixels). */
export const nameBitmap = (pic, url) => { if (pic?.bitmap && typeof url === "string" && url) bitmapUrls.set(pic.bitmap, url); };
const standSize = (g, big = false) => { const k = Math.min(1, (big ? STAND_BIG : STAND_SIDE) / Math.max(1, g.w, g.h)); return [Math.max(2, Math.round(g.w * k)), Math.max(2, Math.round(g.h * k))]; };
export const standKey = (pic, g, big = false) => {
  let id = !pic?.bitmap ? `p:${g.paintKey ?? ""}` : bitmapUrls.has(pic.bitmap) ? `u:${bitmapUrls.get(pic.bitmap)}` : bitmapIds.get(pic.bitmap);
  if (!id) { id = ++bitmapSeq; bitmapIds.set(pic.bitmap, id); }
  return `${id}${g.slot ? `#${g.slot}` : ""}|${[g.sx, g.sy, g.sw, g.sh].map((v) => Math.round((v ?? 0) * 4) / 4).join(",")}|${standSize(g, big).join("x")}`;
};
/** Put a stand-in canvas at the box g (window px). */
export function standAt(c, g) {
  if (!c?.style || !g) return;
  Object.assign(c.style, { position: "absolute", left: px(g.x), top: px(g.y), width: px(g.w), height: px(g.h) });
}
/** Is a stand-in for this picture and crop kept already? */
export const hasStand = (pic, g, big = false) => { const h = pic?.bitmap && g ? stands.get(standKey(pic, g, big)) : null; return !!(h?.isConnected && h.firstChild?.width); };
/** The stand-in of picture `pic` at box g { kind, sx, sy, sw, sh, x, y, w, h }, or null (then the caller names a box).
 *  g.paint(w, h) -> a canvas (g.paintKey names it) stands in for a missing picture or a drawn one; `big` only. */
export function standIn(showId, pic, g, { big = false } = {}) {
  if (showId == null || !g || !globalThis.document?.body) return null;
  if (big ? !(pic?.bitmap || (g.paint && g.paintKey)) : g.kind !== "cut" || !pic?.bitmap) return null;
  const key = standKey(pic, g, big), had = stands.get(key);
  if (had?.isConnected && had.firstChild?.width) { stands.delete(key); stands.set(key, had); standAt(had.firstChild, g); return had.firstChild; }
  if (had) dropStand(key);
  try {
    const [cw, ch] = standSize(g, big), c = document.createElement("canvas");
    c.width = cw; c.height = ch;
    const x = c.getContext("2d");
    if (pic?.bitmap) x.drawImage(pic.bitmap, g.sx, g.sy, g.sw, g.sh, 0, 0, cw, ch);
    else { const p = g.paint(cw, ch); x.drawImage(p, 0, 0, cw, ch); p.width = 0; }
    c.mthPanel = !!pic?.bitmap && g.kind !== "cut";                       // a framed picture: a panel, not a body
    standAt(c, g);
    const host = document.createElement("div");
    host.className = "mth-in-standin";
    host.setAttribute("aria-hidden", "true");
    Object.assign(host.style, { position: "fixed", left: "0px", top: "0px", width: "0px", height: "0px", visibility: "hidden", pointerEvents: "none" });
    host.append(c); document.body.append(host);
    stands.set(key, host);
    while (stands.size > STAND_MAX) dropStand(stands.keys().next().value);
    return c;
  } catch { return null; }
}
function dropStand(key) { const h = stands.get(key); if (!h) return; stands.delete(key); try { h.firstChild.width = 0; h.remove(); } catch { /* gone */ } }
