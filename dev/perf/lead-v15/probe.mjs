// Lead-LETR measuring probe (dev/intro-perf-lead-letr.md "Measured"): what the stand-in warm-up did on this page before
// the measured play: its passes and pieces (stand-warm.mjs standWarmStats), LETR's warmFor stats, and the long animation
// frames of the load (buffered LoAF, up to 200) with their scripts, so the warm-up's own frames can be told apart.
export async function probe() {
  const SW = await import("/modules/moinens-talking-heads/scripts/spectacle/stand-warm.mjs");
  const I = (await import("/modules/moinens-talking-heads/scripts/spectacle/player.mjs")).letters()?.impact ?? globalThis.MoinenLetters?.impact;
  const loafs = await new Promise((res) => {
    const out = [];
    try {
      const o = new PerformanceObserver((l) => { for (const e of l.getEntries()) out.push(e); });
      o.observe({ type: "long-animation-frame", buffered: true });
      setTimeout(() => { for (const e of o.takeRecords()) out.push(e); o.disconnect(); res(out); }, 300);
    } catch { res(out); }
  });
  const st = SW.standWarmStats();
  return {
    now: Math.round(performance.now()),
    warm: { done: st.done.map((u) => u.split("/").pop()), running: st.running, passes: st.passes, log: st.log },
    letr: I?.stats ? { warmFor: I.stats.warmFor ?? 0, warmForMs: +(I.stats.warmForMs ?? 0).toFixed(1), warmForMax: +(I.stats.warmForMax ?? 0).toFixed(1), rehearsed: !!I.stats.rehearsed, gpuKicks: I.stats.gpuKicks ?? 0, stepMax: +(I.stats.stepMax ?? 0).toFixed(2) } : null,
    letrPaint: (() => { try { return localStorage.getItem("mth.letrPaint"); } catch { return null; } })(), gpuWarm: (() => { try { return localStorage.getItem("mth.gpuWarm"); } catch { return null; } })(),
    loafs: loafs.filter((e) => e.duration > 16).map((e) => ({ at: Math.round(e.startTime), dur: Math.round(e.duration), scripts: (e.scripts ?? []).map((s) => `${Math.round(s.duration)} ${s.invoker ?? ""} ${String(s.sourceURL ?? "").split("/").pop()}:${s.sourceFunctionName ?? ""}`).slice(0, 3) }))
  };
}
