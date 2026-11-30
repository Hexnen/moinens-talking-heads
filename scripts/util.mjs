// Small shared helpers of Talking Heads (cleanup TH-13/14): one copy instead of one per file. Pure, no Foundry access at import.
/** v limited to [lo, hi] (all three given: no defaults, same as the per-file copies it replaces). */
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
/** resolves after ms */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** HTML-escaped text of any value (null/undefined -> "") */
export const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
/** i18n with a key prefix: t(k) localizes prefix+k, t(k, data) formats it */
export const makeT = (prefix = "") => (k, data) => (data ? game.i18n.format(`${prefix}${k}`, data) : game.i18n.localize(`${prefix}${k}`));
