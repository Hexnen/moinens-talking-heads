// Expression preloading (plan §6.3, phase 1b): the FILE BYTES of every expression of the busts on stage, fetched in
// the background on every client, kept in memory as blob URLs.
//
// Why bytes and not decoded pictures or textures: Foundry serves every file with `Cache-Control: no-store`, so the
// browser cache never helps and each swap would fetch its picture (and map) again; over a remote host (Cloudflare) that
// fetch is most of the swap delay. Bytes are small (a 941x1672 webp expression + map is ~0.3 MB; a whole set of 9 about
// 2.7 MB), while the GPU textures of ONE expression take ~13 MB: preloading textures for a whole stage would not fit the
// texture budget (expr/lru.mjs, depth renderers). So: bytes for everything on stage, textures only when shown.
//
// - urlFor(path): the blob URL when the bytes are here, else the path itself. Every loader of a look uses it (the
//   <img> layers and probe in stage.mjs, both depth renderers), so a preloaded swap never touches the network.
// - preload(paths): the wish list (most wanted first); fetched one at a time, after the stage has been quiet for a
//   moment, never more than the byte budget. A new wish list replaces the old one.
// - What a bust shows or loads now is never evicted (the caller passes inUse()), so a blob URL an <img> is showing is
//   never revoked under it.
import { SizedLru, MB } from "./lru.mjs";

export const PRELOAD_BUDGET = 48 * MB;

let inUse = () => [];
const cache = new SizedLru({ budget: PRELOAD_BUDGET, onEvict: (_k, v) => { if (v?.url) URL.revokeObjectURL(v.url); } });
let wish = [];      // paths, most wanted first
let running = false;
let stats = { fetched: 0, bytes: 0, failed: 0, ms: 0 };

const routeOf = (p) => (/^(https?:|data:|blob:)/i.test(p) ? p : foundry.utils.getRoute(String(p).replace(/^\/+/, "")));

/** The URL to load `path` from: the preloaded blob when it is here. */
export function urlFor(path) {
  const v = path ? cache.peek(path) : null;
  if (v?.status !== "ready") return path;
  cache.touch(path);
  return v.url;
}

/** Fetch one file into the cache (deduplicated). Resolves true when it is here. */
export function fetchInto(path) {
  const have = cache.peek(path);
  if (have) return have.promise;
  const v = { status: "loading", url: "", promise: null };
  cache.set(path, v, 0);
  const t0 = performance.now();
  v.promise = (async () => {
    const res = await fetch(routeOf(path));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (cache.peek(path) !== v) return false; // evicted / cleared meanwhile
    v.url = URL.createObjectURL(blob); v.status = "ready";
    cache.resize(path, blob.size);
    stats.fetched++; stats.bytes += blob.size; stats.ms += performance.now() - t0;
    return true;
  })().catch((err) => {
    v.status = "error"; stats.failed++;
    console.debug("moinens-talking-heads | preload", path, err);
    return false;
  });
  return v.promise;
}

/** Paths the caches must keep (what the busts show or load now). */
export function setInUse(fn) { inUse = typeof fn === "function" ? fn : () => []; }

const isProtected = (key) => wish.includes(key) || inUse().includes(key);

/** Replace the wish list and fetch it in the background, one file at a time, within the budget. */
export function preload(paths) {
  wish = [...new Set((paths ?? []).filter((p) => typeof p === "string" && p))];
  // drop failed entries from earlier lists so a file that comes back (regenerated) can be fetched again
  for (const k of cache.keys()) if (cache.peek(k)?.status === "error" && !wish.includes(k)) cache.delete(k);
  if (!running) run();
}

async function run() {
  running = true;
  try {
    for (;;) {
      const next = wish.find((p) => !cache.has(p));
      if (!next) break;
      cache.trim(isProtected);
      if (cache.bytes >= cache.budget) break; // full of what is wanted / shown: the rest loads on demand
      await fetchInto(next);
      cache.trim(isProtected);
    }
  } finally { running = false; }
}

/** Dev / measurement: what is preloaded. */
export function preloadStats() {
  const keys = cache.keys();
  return { budgetMB: cache.budget / MB, MB: +(cache.bytes / MB).toFixed(2), files: keys.length,
    ready: keys.filter((k) => cache.peek(k)?.status === "ready").length, wish: wish.length, running, ...stats };
}

/** Dev: forget everything (A/B measurements without preloading). */
export function clearPreload() { wish = []; cache.clear(); stats = { fetched: 0, bytes: 0, failed: 0, ms: 0 }; }
