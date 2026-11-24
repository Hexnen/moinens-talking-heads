// Spectacle timeline: the beats of a show on its own clock (ms from `at`). Pure, no Foundry.
// The framework (scripts/spectacle/player.mjs) fires the hook phases and the sound from these beats; a look (the
// placeholder now, the designed look in phase 2) may give its own beats through `look.timeline()`; the result always
// goes through normalizeTimeline so a look cannot break the contract:
//   0 <= enterMs <= clashMs <= exitMs <= endMs = tableMs.
// Reduced motion / the "static" spectacle mode: the same clash and the same end (so every seat ends together, plan
// §7 phase 2: static ends within 3 frames of full), but the composition cuts in at 0 and cuts out at the end.
const fin = (v, d) => (typeof v === "number" && Number.isFinite(v) ? v : d);

/** Default beats: VS = slide in, clash ~0.9 s, hold, exit 450 ms; intro = cut-in, title hit at 0.6 s, exit 400 ms. */
export function defaultTimeline(kind, tableMs, { reduced = false } = {}) {
  const T = Math.max(0, fin(tableMs, 0));
  const clash = Math.min(kind === "intro" ? 600 : 900, T * 0.3);
  const exitLen = Math.min(kind === "intro" ? 400 : 450, T * 0.2);
  return normalizeTimeline({ enterMs: reduced ? 0 : clash, clashMs: clash, exitMs: reduced ? T : T - exitLen, endMs: T }, T, reduced);
}

/** Any beats -> beats that keep the order and end exactly at tableMs. */
export function normalizeTimeline(raw, tableMs, reduced = false) {
  const T = Math.max(0, fin(tableMs, 0));
  const c = (v, lo, d) => Math.min(T, Math.max(lo, fin(v, d)));
  const enterMs = c(raw?.enterMs, 0, 0);
  const clashMs = c(raw?.clashMs, enterMs, enterMs);
  const exitMs = reduced ? T : c(raw?.exitMs, clashMs, T);
  return { enterMs: reduced ? 0 : enterMs, clashMs, exitMs, endMs: T, tableMs: T, reduced: !!reduced };
}

/** "before" | "enter" | "hold" | "exit" | "after" at time t (ms from `at`). */
export function phaseAt(tl, t) {
  if (t < 0) return "before";
  if (t >= tl.endMs) return "after";
  if (t < tl.enterMs) return "enter";
  if (t < tl.exitMs) return "hold";
  return "exit";
}

/** Beats still ahead at offset t, in order: [{name, inMs}] ("clash", "end"). A late joiner past the clash gets only
 *  "end" (its sound and the clash hook are not replayed out of time). */
export function beatsAhead(tl, t) {
  const out = [];
  if (tl.clashMs >= t) out.push({ name: "clash", inMs: tl.clashMs - t });
  out.push({ name: "end", inMs: Math.max(0, tl.endMs - t) });
  return out;
}
