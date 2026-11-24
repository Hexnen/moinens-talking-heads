// Per-frame monitor of expression swaps on a client (plan phase 1a criterion 4, phase 1b mixed swaps). Import in the
// page (e.g. from a dev/record-player.mjs action: {"t": 1, "eval": "import('/modules/moinens-talking-heads/dev/expr-monitor.mjs').then(m => m.start())"},
// later {"t": 40, "eval": "import('/modules/moinens-talking-heads/dev/expr-monitor.mjs').then(m => m.report())", "save": "monitor"}).
// Every animation frame, for every bust that is not entering / leaving, it classifies what is on screen:
//   gl       the depth canvas draws it (depth-live) and no crossfade runs
//   flat     a flat look shown by its <img>, no crossfade
//   xf-*     a crossfade of that mode runs (gl / mix / dom)
//   FALLBACK the shown look HAS a depth map but the bust is not drawn in depth and no crossfade runs (= the parallax
//            bust dropped to its flat picture: a defect)
//   VANISH   no crossfade, not depth-live, and every <img> of the bust has computed opacity < .05 (= nothing drawn)
// Also records the moinensTalkingHeads.look hook (ready / done per swap) with the local time.
let rec = null;

export async function start() {
  const S = await import("/modules/moinens-talking-heads/scripts/stage.mjs");
  const { nodes } = S.stageDebug();
  rec = { frames: 0, counts: {}, bad: [], badBySec: {}, looks: [], t0: performance.now(), stop: false };
  const hook = Hooks.on("moinensTalkingHeads.look", (d) => rec.looks.push({ ...d, t: Math.round(performance.now() - rec.t0) }));
  rec.off = () => Hooks.off("moinensTalkingHeads.look", hook);
  const tick = () => {
    if (rec.stop) return;
    rec.frames++;
    const t = Math.round(performance.now() - rec.t0);
    for (const [id, n] of nodes) {
      if (n.waiting || n.exiting || !n.look) continue;
      const live = n.el.classList.contains("depth-live");
      let k;
      if (n.xf) k = `xf-${n.xf.mode}`;
      else if (n.look.depth && !live) k = "FALLBACK";
      else if (!live && [...n.el.querySelectorAll(".mth-img")].every((im) => Number(getComputedStyle(im).opacity) < 0.05)) k = "VANISH";
      else k = live ? "gl" : "flat";
      rec.counts[k] = (rec.counts[k] ?? 0) + 1;
      if (k === "FALLBACK" || k === "VANISH") {
        const sec = `${k}@${Math.floor(t / 1000)}s`; rec.badBySec[sec] = (rec.badBySec[sec] ?? 0) + 1;
        if (rec.bad.length < 200) rec.bad.push({ t, id, k, look: n.look.img.split("/").pop() });
      }
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return "monitor on";
}

export function report() {
  if (!rec) return null;
  rec.stop = true; rec.off?.();
  const { frames, counts, bad, badBySec, looks } = rec;
  return { frames, counts, badBySec, bad, looks };
}
