// How Talking Heads' batch items look in moinens-ai-gen (its batches window and batch notices) and the fallback failure
// toasts for an older ai-gen without notices. Pure: the labels come in through `L`, so it runs in Node.

/** Order of the failure parts in one toast: the anchor first (it names the expressions that were not sent). */
const KIND_ORDER = ["anchor", "expr", "depth", "strip", "pose"];

/**
 * The people-facing kind of one batch item ("Mina: Uśmiech", "Wzorzec, potem miny: 6", "Mapa głębi: Smutek").
 * @param {object} payload  the item's meta.payload ({kind, key, then})
 * @param {{kind:(k:string)=>string, key:(k:string)=>string, anchorThen:(label:string, n:number)=>string}} L
 * @returns {string} "" for a payload that is not ours
 */
export function batchKindLabel(payload, L) {
  const p = payload && typeof payload === "object" ? payload : {};
  const kind = String(p.kind ?? "");
  if (!kind) return "";
  const base = L.kind(kind) || kind;
  if (kind === "anchor") {
    const n = (p.then?.items ?? []).filter((t) => t?.key).length;
    return n ? L.anchorThen(base, n) : base;
  }
  if ((kind === "expr" || kind === "depth") && p.key) return `${base}: ${L.key(String(p.key)) || p.key}`;
  return base;
}

/**
 * Failures of one finished batch grouped per character (one toast each, so it can open that character's workshop).
 * @param {Array<{actorUuid:string, kind:string}>} fails
 * @returns {Array<{actorUuid:string, fails:object[]}>} in first-seen order, anchors first inside a group
 */
export function failuresByActor(fails) {
  const map = new Map();
  for (const f of fails ?? []) {
    const id = String(f?.actorUuid ?? "");
    if (!map.has(id)) map.set(id, []);
    map.get(id).push(f);
  }
  const rank = (k) => { const i = KIND_ORDER.indexOf(k); return i < 0 ? KIND_ORDER.length : i; };
  return [...map].map(([actorUuid, list]) => ({ actorUuid, fails: [...list].sort((a, b) => rank(a.kind) - rank(b.kind)) }));
}

/** Identical parts once with a count ("Mina: Uśmiech (HTTP 500) ×2": two versions of one expression), order kept. */
export function countParts(parts) {
  const map = new Map();
  for (const p of parts ?? []) map.set(p, (map.get(p) ?? 0) + 1);
  return [...map].map(([p, n]) => (n > 1 ? `${p} ×${n}` : p));
}
