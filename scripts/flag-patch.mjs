// Path writes for a document flag (cleanup TH-6, pattern P2 in dev-shared/sync-primitives.md). Writing the WHOLE flag
// (ForcedReplacement) from one page's copy drops what another page (a second tab of the GM, another GM) wrote meanwhile:
// both read, both change a different key, the later whole-flag write puts the earlier one's key back. patchUpdate()
// names only the leaves whose value changed between the stored flag and the next one (dot paths, merged by the server)
// and deletes, as ForcedDeletion, the keys the next value no longer has. After the update the stored flag is exactly
// `next`, as with a whole-flag write; a concurrent write to OTHER keys survives. Arrays and other non-plain values are
// written whole at their path. Pure (only the deletion operator comes from Foundry); tested in dev/test-flag-patch.mjs.

const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

/** Deep equality of JSON-like values (undefined members count as absent). */
export function same(a, b) {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((v, i) => same(v, b[i]));
  const ka = Object.keys(a).filter((k) => a[k] !== undefined), kb = Object.keys(b).filter((k) => b[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}

/** A key that can stand in a dot path (no dot, no "-=" / "==" operator prefix, not empty). */
const pathSafe = (k) => typeof k === "string" && k.length > 0 && !k.includes(".") && !k.startsWith("-=") && !k.startsWith("==");

function deletion() {
  const Del = globalThis.foundry?.data?.operators?.ForcedDeletion;
  return Del ? new Del() : null;
}
function addDeletion(upd, path) {
  const d = deletion();
  if (d) upd[path] = d;
  else upd[path.replace(/\.([^.]+)$/, ".-=$1")] = null;   // pre-operator syntax (fallback only)
}

/** The value to write at a path over `stored` so the result is exactly `next` (a plain object merges: keys `next` lacks are deleted). */
function replacing(stored, next) {
  if (!plain(next)) return next;
  const out = {};
  for (const [k, v] of Object.entries(next)) if (v !== undefined) out[k] = replacing(plain(stored) ? stored[k] : undefined, v);
  if (!plain(stored)) return out;
  for (const k of Object.keys(stored)) {
    if (k in out || stored[k] === undefined) continue;
    const d = deletion();
    if (d) out[k] = d; else out[`-=${k}`] = null;
  }
  return out;
}

function walk(upd, path, stored, next) {
  // a key that cannot be a dot path (art keys never are one; legacy data might): this level is replaced whole, as the
  // whole flag was before (the server would split such a key inside a merged object too)
  if (![...Object.keys(stored), ...Object.keys(next)].every(pathSafe)) {
    const Rep = globalThis.foundry?.data?.operators?.ForcedReplacement;
    upd[path] = Rep ? Rep.create(next) : replacing(stored, next);
    return;
  }
  for (const [k, v] of Object.entries(next)) {
    if (v === undefined || same(stored[k], v)) continue;
    if (plain(stored[k]) && plain(v)) walk(upd, `${path}.${k}`, stored[k], v);
    else upd[`${path}.${k}`] = replacing(stored[k], v);
  }
  for (const k of Object.keys(stored)) if (stored[k] !== undefined && (!Object.hasOwn(next, k) || next[k] === undefined)) addDeletion(upd, `${path}.${k}`);
}

/**
 * The update that turns the stored value at `path` (e.g. "flags.<module>.art") into `next`, naming only what changed.
 * Empty object = nothing to write.
 */
export function patchUpdate(path, stored, next) {
  const upd = {};
  if (same(stored, next)) return upd;
  if (plain(stored) && plain(next)) walk(upd, path, stored, next);
  else upd[path] = replacing(stored, next);
  return upd;
}
