// The stage's soft outline highlight (apiVersion 3: api.stage.has / api.stage.highlight). Another module (Moinen's Hover
// Portraits) asks "does this character stand on the stage on THIS screen?" and, instead of its own picture, lights the
// bust's outline while its token is hovered. Local only: nothing is written or sent, every screen lights its own.
//
// The glow is one extra layer under the picture (.mth-glow in .mth-breath, so it breathes, rises and flips with the bust):
//   .mth-glow       the bust's own soft bottom / side edges (the same mask as .mth-img) and the fade in / out
//   .mth-glow-ring  drop-shadows of the silhouette, with the silhouette itself cut out (only the ring around it shows)
//   .mth-glow-fill  the silhouette: the picture's alpha as a mask over the colour
// It sits under the <img> and under the depth canvas, so it works for flat and depth-drawn busts alike.
import { MODULE_ID, STAGE_SETTING } from "./constants.mjs";
import { stagedFor } from "./state.mjs";
import { readStage } from "./writer.mjs";
import { nodes, live, root } from "./stage.mjs";
import { docsOf } from "./spectacle/adapter.mjs";

const HOOK = "moinensTalkingHeads";
const COLOR = /^#[0-9a-f]{6}$/i;
const lit = new Map();   // entry id -> colour ("" = the stage's default)

/** {actorUuid, tokenUuid, linked} of a Token / TokenDocument / Actor (an Actor alone: its own entry). */
function who(target) {
  const { token, actor, base } = docsOf(target);
  if (!actor) return null;
  return { actorUuid: (base ?? actor).uuid, tokenUuid: token?.uuid ?? "", linked: !token || !!token.actorLink };
}

/** The bust node standing for this character and SHOWN on this screen (not hidden, not entering / leaving), or null. */
function shownNode(target) {
  if (!root || root.classList.contains("is-hidden")) return null;
  const q = who(target);
  const e = q ? stagedFor(readStage(), q) : null;
  const n = e ? nodes.get(e.id) : null;
  return n && live(n) ? n : null;
}

/** Does this character stand on the stage, visible on this screen? */
export const onStage = (target) => !!shownNode(target);

function glowOf(n) {
  let g = n.breath.querySelector(":scope > .mth-glow");
  if (!g) {
    g = document.createElement("div");
    g.className = "mth-glow";
    g.setAttribute("aria-hidden", "true");
    g.innerHTML = '<div class="mth-glow-ring"><div class="mth-glow-fill"></div></div>';
    n.breath.prepend(g);
  }
  return g;
}

/** The silhouette follows the picture the bust shows now (an expression swap changes it). */
function paint(n, color) {
  const g = glowOf(n);
  const src = n.img.currentSrc || n.img.src;
  if (src) g.style.setProperty("--mth-glow-src", `url("${src.replace(/["\\\n\r]/g, (c) => `\\${c}`)}")`);
  if (color) g.style.setProperty("--mth-glow-color", color); else g.style.removeProperty("--mth-glow-color");
}

/**
 * Light (on) or unlight the outline of the character's bust on this screen. `color` "#rrggbb" (default: the stage's warm
 * accent). @returns {boolean} whether a shown bust is lit now
 */
export function highlight(target, on = true, { color = "" } = {}) {
  const n = shownNode(target);
  if (!on) {
    for (const [id] of lit) if (!n || nodes.get(id) === n) unlight(id);
    return false;
  }
  if (!n) return false;
  const c = COLOR.test(String(color)) ? String(color).toLowerCase() : "";
  for (const [id] of lit) if (nodes.get(id) !== n) unlight(id);   // one lit bust at a time
  lit.set(n.el.dataset.entry, c);
  paint(n, c);
  n.el.classList.add("is-highlight");
  return true;
}

function unlight(id) {
  lit.delete(id);
  nodes.get(id)?.el.classList.remove("is-highlight");
}

/** Every lit outline off (the hovering module lost its hover). */
export function clearHighlights() { for (const [id] of lit) unlight(id); }

export const highlighted = () => [...lit.keys()];

export function registerHighlight() {
  // an expression swap on a lit bust: the outline follows the new picture
  Hooks.on(`${HOOK}.look`, ({ id, phase }) => {
    if (phase !== "done" || !lit.has(id)) return;
    const n = nodes.get(id);
    if (n) paint(n, lit.get(id)); else lit.delete(id);
  });
  // a lit bust left the stage
  Hooks.on("updateSetting", (s) => {
    if (s?.key !== `${MODULE_ID}.${STAGE_SETTING}`) return;
    for (const [id] of lit) if (!nodes.get(id) || !readStage().entries[id]) unlight(id);
  });
}
