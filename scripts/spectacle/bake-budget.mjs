// A byte budget for the looks' baked canvases (review S11). Pure, no Foundry, no DOM: a canvas is anything with
// width / height. The looks keep their baked figures in a WeakMap(bitmap -> Map(key -> canvas)); a count per bitmap
// alone let every warmed bitmap hold several window-sized copies. put() stores a canvas in such a Map and evicts the
// least recently used canvases (any Map) until the total (w x h x 4) fits; get() marks a hit as recently used. Evicted
// canvases are shrunk to 0 x 0 so their backing store goes at once, not at the next GC; a canvas that is on screen right
// now (busy(canvas), default: an element in the document) only leaves the budget, it is not shrunk (wave 1 perf P5: the
// looks show their cached figure canvases directly instead of a copy per show).

const bytesOf = (c) => Math.max(0, Math.round(Number(c?.width) || 0)) * Math.max(0, Math.round(Number(c?.height) || 0)) * 4;

/** { put(map, key, canvas), get(map, key), clear(), stats() }. perMap: most canvases one Map keeps. */
export function bakeBudget({ maxBytes = 96 * 1024 * 1024, perMap = 6, busy = (c) => c?.isConnected === true } = {}) {
  const order = new Set();              // entries, least recently used first
  const byMap = new WeakMap();          // map -> Map(key -> entry)
  let total = 0;
  const release = (e) => {
    order.delete(e); e.em.delete(e.key); total -= e.bytes;
    if (e.map.get(e.key) === e.canvas) e.map.delete(e.key);
    if (busy(e.canvas)) return;
    try { e.canvas.width = 0; e.canvas.height = 0; } catch { /* a read-only test double */ }
  };
  return {
    put(map, key, canvas) {
      let em = byMap.get(map);
      if (!em) { em = new Map(); byMap.set(map, em); }
      const prev = em.get(key);
      if (prev) release(prev);
      while (em.size >= Math.max(1, perMap)) release(em.values().next().value);
      const e = { map, em, key, canvas, bytes: bytesOf(canvas) };
      em.set(key, e); map.set(key, canvas); order.add(e); total += e.bytes;
      for (const o of [...order]) { if (total <= maxBytes) break; if (o !== e) release(o); }
      return canvas;
    },
    get(map, key) {
      const e = byMap.get(map)?.get(key);
      if (!e) return map?.get?.(key) ?? null;
      order.delete(e); order.add(e);
      return e.canvas;
    },
    /** Release every canvas (all Maps): e.g. after the show ended. */
    clear() { for (const e of [...order]) release(e); },
    stats: () => ({ count: order.size, bytes: total })
  };
}

/** Which shows baked which ahead-of-time canvas (the looks' window-sized panels; wave 2 T7). claim(key, showId) when a
 *  prepare bakes it, forget(key) when a mount takes it or the cap evicts it; release(showId) -> the keys no other show
 *  still wants, for the look to shrink and delete (a show skipped, stopped, replaced or filtered before its mount). */
export function bakeOwners() {
  const owners = new Map();             // key -> Set(showId)
  return {
    claim(key, showId) {
      if (showId == null || key == null) return;
      let s = owners.get(key);
      if (!s) { s = new Set(); owners.set(key, s); }
      s.add(String(showId));
    },
    forget(key) { owners.delete(key); },
    release(showId) {
      const out = [];
      for (const [k, s] of owners) if (s.delete(String(showId)) && !s.size) { owners.delete(k); out.push(k); }
      return out;
    },
    size: () => owners.size
  };
}

/** The idle slot a prepare waits for before each bake step (wave 2 T8). Nothing on screen: requestIdleCallback with a
 *  100 ms timeout (the lead is short). A show ON SCREEN (a queued show baking during the one playing): no timeout, and
 *  only a slot with at least `minMs` left, so a bake step never forces itself into a frame of the show playing; if the
 *  show leaves no such slot, the bakes wait for its end (and the mount bakes what the lead could not). No
 *  requestIdleCallback: a 16 ms timer. -> () => Promise<void> */
export function bakeIdle({ onScreen = () => !!globalThis.document?.querySelector?.(".mth-spectacle"), minMs = 8, timeout = 100 } = {}) {
  return () => new Promise((resolve) => {
    const ric = globalThis.requestIdleCallback;
    if (typeof ric !== "function") { setTimeout(resolve, 16); return; }
    let busy = false;
    try { busy = !!onScreen(); } catch { busy = false; }
    if (!busy) { ric(() => resolve(), { timeout }); return; }
    const step = (dl) => {
      let still = true;
      try { still = !!onScreen(); } catch { still = false; }
      if (!still || (Number(dl?.timeRemaining?.()) || 0) >= minMs) resolve();
      else ric(step);
    };
    ric(step);
  });
}

/** A panel bake split into horizontal stripes (wave 2 perf): a window-size layer rastered in one idle slot cost 8.5-15 ms
 *  (a frame and a half at 165 Hz); a stripe of it costs a fraction. Stripe `i` of `n` of a canvas `rows` px high, k canvas
 *  px per CSS px -> [y0, y1] in CSS px, on whole canvas rows (an axis-aligned clip there has no edge blending, so the
 *  stripes meet without a seam and the picture is the same as one pass). */
export function stripeRows(rows, k, n, i) {
  const r0 = Math.round((rows * i) / n), r1 = Math.round((rows * (i + 1)) / n);
  return [r0 / k, r1 / k];
}

/** The next bake step of a striped panel (pure): `step` = stripes done so far, `n` stripes per layer, `layers` layers;
 *  every stripe of a layer before the next layer. -> { layer, from, to } (stripes from..to-1 of `layer`), null when done.
 *  (Tried live and dropped: switching to whole layers after a slow step. The slow part is the read-back waiting for the
 *  GPU process, not raster area; in a same-session A/B at 165 Hz whole layers / that switch cost 1-2 missed vsyncs per VS
 *  in the lead, one stripe per step 0 in 10 of 10.) */
export function stripeStep(step, n, layers) {
  if (step >= n * layers) return null;
  const layer = Math.floor(step / n), from = step % n;
  return { layer, from, to: from + 1 };
}
