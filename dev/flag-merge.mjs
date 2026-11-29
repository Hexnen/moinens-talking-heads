// Test helper: apply a document update the way Foundry v14 merges it into the stored data (common/utils/helpers.mjs
// expandObject + mergeObject with deletions): dot-notation keys expand, plain objects merge key by key at every depth,
// arrays and other values replace, a ForcedDeletion value (or a "-=key" key) deletes, ForcedReplacement replaces whole.
// Used by the expression tests' fake actors since writeArt writes only changed paths (scripts/flag-patch.mjs, TH-6).

export class ForcedDeletion {}
export class ForcedReplacement { constructor(v) { this.value = v; } static create(v) { return new ForcedReplacement(v); } }

const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v) && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const clone = (v) => (v === undefined ? undefined : structuredClone(v));

function expand(obj) {
  if (!plain(obj)) return obj;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    const parts = k.split(".");
    let t = out;
    for (const p of parts.slice(0, -1)) t = plain(t[p]) ? t[p] : (t[p] = {});
    const last = parts.at(-1);
    const ev = expand(v);
    t[last] = plain(t[last]) && plain(ev) ? Object.assign(t[last], ev) : ev;
  }
  return out;
}

function merge(target, src) {
  for (const [k, v] of Object.entries(src)) {
    if (k.startsWith("-=")) { delete target[k.slice(2)]; continue; }
    if (v instanceof ForcedDeletion || v?.constructor?.name === "ForcedDeletion") { delete target[k]; continue; }
    if (v instanceof ForcedReplacement) { target[k] = clone(v.value); continue; }
    if (plain(v) && plain(target[k])) merge(target[k], v);
    else if (plain(v)) { target[k] = {}; merge(target[k], v); }
    else target[k] = clone(v);
  }
  return target;
}

/** Merge `changes` (as given to document.update) into `doc` in place. */
export function applyUpdate(doc, changes) { return merge(doc, expand(changes)); }
