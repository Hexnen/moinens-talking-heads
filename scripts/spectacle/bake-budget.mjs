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
