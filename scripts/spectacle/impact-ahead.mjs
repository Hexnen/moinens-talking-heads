// A LETR impact frame called in the show's lead instead of at its mount (wave 1 perf P4). No Foundry; the DOM only through
// the `makeLayer` it is given.
//
// Why: the looks called L.impact.play in the mount's one task (7.9 ms, 5 of them the raster read-back of its first
// drawing), and the engine then painted and rastered its drawings in the show's first frames (3-4 frames of 9-13 ms at every
// VS / intro start). Called in prepare() with the same spec and the blow at the same instant, the engine paints them ahead,
// between frames of the lead, into a layer that is not in the document yet; the mount adopts the handle and moves the layer's
// content into its own fx layer. The subject is a box { x, y, w, h } in window px equal to the mount's anchor element (for
// the engine a box and an element without a picture are the same subject: centre and half the longer side).
//
// The mount adopts only when nothing differs: the same show, the same key (window size and place), the blow within `slack`
// ms of its own instant, the handle still alive. Anything else stops the early handle and the look plays a fresh one exactly
// as before. A show that ends without its mount (skipped, filtered, replaced) drops it (player.mjs finish -> look.release).

/** -> { call(showId, I, spec, { key, blowAt }), take(showId, key, blowAt) -> { handle, layer } | null, drop(showId?), pending() } */
export function impactAhead({ makeLayer = () => document.createElement("div"), slack = 6 } = {}) {
  let ahead = null;   // { showId, key, blowAt, layer, handle }
  const ended = [];   // shows released before their (timed) early call ran: the call is refused for them
  const stop = (a) => { try { a?.handle?.stop?.(); } catch { /* gone */ } try { a?.layer?.remove?.(); } catch { /* detached */ } };
  return {
    /** Call the impact now for a show that starts later. One at a time (a newer show replaces an older early call). */
    call(showId, I, spec, { key, blowAt }) {
      if (showId == null || typeof I?.play !== "function" || !Number.isFinite(blowAt) || ended.includes(showId)) return null;
      if (ahead?.showId === showId && ahead.handle?.alive !== false) return ahead.handle;   // prepared twice (a re-delivered setting)
      if (ahead) { stop(ahead); ahead = null; }
      const layer = makeLayer();
      const handle = I.play({ ...spec, parent: layer, blowAt });
      if (!handle || handle.alive === false) { stop({ handle, layer }); return null; }
      ahead = { showId, key, blowAt, layer, handle };
      return handle;
    },
    /** The early handle for this mount, or null (then any early handle is stopped: the mount plays its own). */
    take(showId, key, blowAt) {
      const a = ahead;
      if (!a || a.showId !== showId) return null;
      ahead = null;
      if (a.key === key && Math.abs(a.blowAt - blowAt) <= slack && a.handle?.alive !== false) return { handle: a.handle, layer: a.layer };
      stop(a);
      return null;
    },
    /** Stop the early handle (of this show only, when given). */
    drop(showId = null) {
      if (showId != null) { ended.push(showId); if (ended.length > 16) ended.shift(); }
      if (ahead && (showId == null || ahead.showId === showId)) { stop(ahead); ahead = null; }
    },
    pending: () => (ahead ? { showId: ahead.showId, key: ahead.key, blowAt: ahead.blowAt } : null)
  };
}

/** Move what the early layer holds into the mount's own layer (the impact's wrap keeps working where it lands). */
export function adoptLayer(from, into) {
  while (from?.firstChild) into.append(from.firstChild);
}

/** How long before the show's start the early call is made (ms). The engine paints the drawings of an impact that waits for
 *  its start in the frames after the call, so the call is not made earlier than needed: a show queued behind one on screen
 *  would otherwise paint into that show's frames. */
export const AHEAD_LEAD = 1000;
/** Run `fn` AHEAD_LEAD ms before `startPage` (at once when that is past) unless a show is on screen then (its frames are not
 *  to be loaded: the mount plays its impact as before) or the start is too close. -> a timer id (0 = not scheduled). */
export function callBeforeStart(startPage, fn, { lead = AHEAD_LEAD, onScreen = () => !!globalThis.document?.querySelector?.(".mth-spectacle") } = {}) {
  if (!Number.isFinite(startPage)) return 0;
  const wait = Math.max(0, startPage - lead - performance.now());
  return setTimeout(() => {
    if (performance.now() > startPage - 100 || onScreen()) return;
    try { fn(); } catch (e) { console.warn("moinens-talking-heads | impact ahead", e); }
  }, wait) || 1;
}
