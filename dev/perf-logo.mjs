// Logo intro frame-time measurement, page side (driven by dev/perf-intro-run.mjs --module perf-logo.mjs, which opens a
// FRESH visible Chrome per session = a cold browser; run 1 is the cold first play). By hand from the console:
//   const P = await import("/modules/moinens-talking-heads/dev/perf-logo.mjs?v=1"); P.run().then(console.log)
// run() plays the logo intro (GM: for everyone through api.logo.play; here: this seat only through api.logo.preview, the
// way a player seat plays it), samples rAF intervals from the call to the end + 400 ms, long animation frames, the
// renderer's own CPU time per frame (render() wrapped), and where the seat put the sound (logoDebug).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
export const stats = (a, drop = 9) => ({ n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), p99: q(a, 0.99), max: a.length ? +Math.max(...a).toFixed(2) : null, drops: a.filter((x) => x > drop).length });
const B = "/modules/moinens-talking-heads/scripts/spectacle/";

export async function run(_uuid = null, _variant = "logo", { tail = 400, here = false, gpu = false } = {}) {
  const api = game.modules.get("moinens-talking-heads").api;
  const D = await import(B + "logo-intro.mjs"), SC = await import(B + "logo-score.mjs");
  const before = D.logoDebug();
  const raf = [], loafs = [], cpu = [];
  let last = 0, stop = false;
  const loop = (t) => { if (stop) return; if (last) raf.push({ d: t - last, at: t }); last = t; requestAnimationFrame(loop); };
  let obs = null;
  try {
    obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) loafs.push({ at: e.startTime, dur: e.duration, scripts: (e.scripts ?? []).map((s) => ({ d: +s.duration.toFixed(1), src: `${s.invoker ?? ""} ${String(s.sourceURL ?? "").split("/").slice(-1)[0]}:${s.sourceFunctionName ?? ""}`.trim() })).sort((a, b) => b.d - a.d).slice(0, 3) }); });
    obs.observe({ type: "long-animation-frame", buffered: false });
  } catch { obs = null; }
  // the renderer's CPU time per call (made by the warm-up already, or wrapped as soon as the show makes it)
  // gpu: the film's own GPU time per frame (EXT_disjoint_timer_query_webgl2 round render(); null when the browser hides it)
  let R = null, orig = null, TQ = null;
  const gpuT = [], pendQ = [];
  let disjoint = 0;
  const pollQ = () => {
    const gl = R?.gl;
    while (TQ && pendQ.length) {
      const [q, at] = pendQ[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      pendQ.shift();
      if (gl.getParameter(TQ.GPU_DISJOINT_EXT)) disjoint++;
      else gpuT.push({ d: gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6, at });
      gl.deleteQuery(q);
    }
  };
  const wrap = () => {
    R = D.logoRenderer(); if (!R || orig) return;
    orig = R.render;
    if (gpu) TQ = R.gl.getExtension("EXT_disjoint_timer_query_webgl2");
    R.render = function (t, o) {
      const a = performance.now();
      let q = null;
      if (TQ) { pollQ(); q = R.gl.createQuery(); R.gl.beginQuery(TQ.TIME_ELAPSED_EXT, q); }
      const r = orig.call(this, t, o);
      if (q) { R.gl.endQuery(TQ.TIME_ELAPSED_EXT); pendQ.push([q, a]); }
      cpu.push({ d: performance.now() - a, at: a });
      return r;
    };
  };
  wrap();
  requestAnimationFrame(loop);
  await sleep(300);
  const t0 = performance.now();
  if (here) await api.logo.preview();
  else await api.logo.play();
  let show = null;
  for (let i = 0; i < 120 && !show; i++) { await sleep(20); wrap(); show = api.spectacle.current?.()?.find?.((r) => r?.kind === "logo") ?? null; }
  const endMs = SC.LOGO_MS;
  const start = show ? performance.now() + show.untilMs - endMs : t0;
  for (const [n, at] of [["mth-show-0", start], ["mth-show-end", start + endMs]]) setTimeout(() => console.timeStamp(n), Math.max(0, at - performance.now()));
  while (performance.now() < start + endMs + tail) { await sleep(100); wrap(); }
  stop = true;
  await sleep(120);
  try { for (const e of obs?.takeRecords?.() ?? []) loafs.push({ at: e.startTime, dur: e.duration, scripts: [] }); } catch {}
  obs?.disconnect();
  for (let i = 0; i < 20 && pendQ.length; i++) { pollQ(); await sleep(30); }
  if (R && orig) R.render = orig;
  const Bt = SC.BEATS;
  const phase = (ms) => ms < 0 ? "lead" : ms < Bt.impact * 1000 - 250 ? "dark" : ms <= Bt.impact * 1000 + 250 ? "impact" : ms < Bt.hit * 1000 - 250 ? "rally" : ms <= Bt.hit * 1000 + 250 ? "hit" : ms < Bt.exit[0] * 1000 ? "hold" : ms <= endMs ? "exit" : "after";
  const tagged = raf.filter((r) => r.at >= t0 - 50).map((r) => ({ d: +r.d.toFixed(2), ms: Math.round(r.at - start), ph: phase(r.at - start) }));
  const byPhase = {};
  for (const r of tagged) (byPhase[r.ph] ??= []).push(r.d);
  const dbg = D.logoDebug(), ls = dbg.lastSound;
  // the sound: where the source started vs the picture's 0 (ms; + = the sound late), from the stamps the seat saved
  const ctx = game.audio?.interface;
  let soundLagMs = null;
  if (ls && ctx) { const ts = ctx.getOutputTimestamp?.(); if (ts?.contextTime) soundLagMs = +(((ls.when - ls.offset - ts.contextTime) * 1000 + ts.performanceTime) - ls.startPage).toFixed(1); }
  return {
    variant: "logo", here, endMs, before: { warmed: before.warmed, made: !!before.size },
    all: stats(tagged.filter((r) => r.ms >= 0 && r.ms <= endMs).map((r) => r.d)),
    phases: Object.fromEntries(Object.entries(byPhase).map(([k, v]) => [k, stats(v)])),
    renderCpu: stats(cpu.filter((c) => c.at >= start).map((c) => c.d), 3),
    renderGpu: gpu ? (TQ ? { ...stats(gpuT.filter((c) => c.at >= start).map((c) => c.d), 6.06), disjoint, hist: Object.fromEntries([0.5, 1, 2, 3, 4, 5, 6.06, 1e9].map((b, i, a) => [`<${b === 1e9 ? "inf" : b}`, gpuT.filter((c) => c.at >= start && c.d < b && c.d >= (i ? a[i - 1] : 0)).length])), phases: Object.fromEntries(Object.entries(gpuT.filter((c) => c.at >= start).reduce((o, c) => { (o[phase(c.at - start)] ??= []).push(c.d); return o; }, {})).map(([k, v]) => [k, stats(v, 6.06)])), top: gpuT.filter((c) => c.at >= start).sort((x, y) => y.d - x.d).slice(0, 8).map((c) => ({ d: +c.d.toFixed(2), ms: Math.round(c.at - start) })) } : "no timer query") : null,
    spikes: tagged.filter((r) => r.d > 9).sort((a, b) => b.d - a.d).slice(0, 12),
    loafs: loafs.filter((l) => l.at >= t0 - 50).map((l) => ({ ms: Math.round(l.at - start), dur: +l.dur.toFixed(1), scripts: l.scripts })).sort((a, b) => b.dur - a.dur).slice(0, 10),
    sound: { lastSound: ls, soundLagMs, ctxState: ctx?.state ?? "none", outputLatency: ctx?.outputLatency ?? null },
    gl: { floatRT: dbg.floatRT, size: dbg.size, lost: dbg.lost }
  };
}
