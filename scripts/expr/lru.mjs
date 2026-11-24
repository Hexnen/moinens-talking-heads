// A least-recently-used cache counted in BYTES (plan §6.2, phase 1b). Pure: no DOM, no WebGL, tested in Node
// (dev/test-expr-lru.mjs). Used for the GPU textures of both depth renderers (depth-aigen.mjs, depth-view.mjs) and for
// the preloaded file bytes (expr/preload.mjs).
//
// - Entries are kept in use order (a Map: re-inserting moves a key to the end, so the first key is the coldest).
// - Nothing is evicted on insert: the owner calls trim(isProtected) when it is safe (after a load lands, after a swap
//   commits), so a texture is never deleted between being picked for a frame and being drawn.
// - Protected entries (what a bust shows now, the look it is fading to or loading) are never evicted, even when they
//   alone are over the budget: the budget bounds everything that is NOT on screen; a full stage may exceed it.
// - onEvict(key, value) frees the real resource (gl.deleteTexture, URL.revokeObjectURL).

export const MB = 1048576;
/** GPU texture budget of a depth canvas (plan §6.2: 128 MB): what is NOT on screen is evicted beyond this. */
export const GPU_BUDGET = 128 * MB;

export class SizedLru {
  #map = new Map(); // key -> {value, bytes}
  #bytes = 0;

  /** @param {{budget: number, onEvict?: (key: string, value: any) => void}} o  budget in bytes */
  constructor({ budget, onEvict = () => {} }) {
    this.budget = budget;
    this.onEvict = onEvict;
  }

  get bytes() { return this.#bytes; }
  get size() { return this.#map.size; }
  has(key) { return this.#map.has(key); }
  keys() { return [...this.#map.keys()]; }

  /** The value without changing the use order. */
  peek(key) { return this.#map.get(key)?.value; }

  /** The value, marked as just used. */
  get(key) {
    const r = this.#map.get(key);
    if (!r) return undefined;
    this.#map.delete(key); this.#map.set(key, r);
    return r.value;
  }

  touch(key) { this.get(key); }

  /** Add or replace (a replaced value is NOT passed to onEvict: the caller swapped it on purpose). */
  set(key, value, bytes = 0) {
    const old = this.#map.get(key);
    if (old) { this.#bytes -= old.bytes; this.#map.delete(key); }
    const b = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
    this.#map.set(key, { value, bytes: b });
    this.#bytes += b;
    return value;
  }

  /** Change the counted size of an entry (a load finished: its real size is known now). Does not touch the order. */
  resize(key, bytes) {
    const r = this.#map.get(key);
    if (!r) return;
    const b = Number.isFinite(bytes) && bytes > 0 ? bytes : 0;
    this.#bytes += b - r.bytes; r.bytes = b;
  }

  /** Remove one entry and free it. */
  delete(key) {
    const r = this.#map.get(key);
    if (!r) return false;
    this.#map.delete(key); this.#bytes -= r.bytes;
    this.onEvict(key, r.value);
    return true;
  }

  /** Evict the coldest unprotected entries until the total fits the budget. Returns the evicted keys. */
  trim(isProtected = () => false) {
    const out = [];
    if (this.#bytes <= this.budget) return out;
    for (const [key, r] of [...this.#map]) {
      if (this.#bytes <= this.budget) break;
      if (isProtected(key, r.value)) continue;
      this.delete(key);
      out.push(key);
    }
    return out;
  }

  /** Free everything (context lost: the textures are gone anyway). */
  clear({ free = true } = {}) {
    const all = [...this.#map];
    this.#map.clear(); this.#bytes = 0;
    if (free) for (const [k, r] of all) this.onEvict(k, r.value);
  }
}

/** GPU bytes of an RGBA8 texture with a full mip chain (4 B per pixel, the chain adds a third). */
export const rgba8MipBytes = (w, h) => Math.round(w * h * 4 * 4 / 3);
/** GPU bytes of an RGBA16F texture without mips (the conditioned depth map of ai-gen). */
export const rgba16fBytes = (w, h) => w * h * 8;
