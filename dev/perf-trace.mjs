// Chrome trace summary for dev/perf-intro-run.mjs: per long frame (gaps over 9 ms between the renderer's
// FireAnimationFrame events), the renderer / GPU / compositor events by name inside it and the JS samples (v8 cpu profiler
// in the trace) with the most common caller chains. CLI: node dev/perf-trace.mjs <trace.json> [n]
import { readFileSync } from "node:fs";
/** Per long frame (the trace's own frame boundaries are unreliable across processes: use the renderer's
 *  "AnimationFrame" / BeginMainThreadFrame gaps): the top complete events by name in the window of each spike. */
export function summarise(events, r) {
  const X = events.filter((e) => e.ph === "X" && e.dur > 300);
  const names = new Map();
  for (const e of events) if (e.ph === "M" && e.name === "thread_name") names.set(`${e.pid}:${e.tid}`, e.args?.name);
  // align: the trace's microsecond clock vs performance.now(): the renderer's "TimerFire"/"FireAnimationFrame" events
  // carry no page time, so align by the biggest gaps between consecutive FireAnimationFrame on the main thread
  // the renderer's JS samples (v8 cpu profiler in the trace): self time per function in a window
  const nodes = new Map(), samples = [];
  for (const e of events) {
    if (e.name !== "ProfileChunk") continue;
    const d = e.args?.data, cp = d?.cpuProfile;
    for (const n of cp?.nodes ?? []) nodes.set(`${e.id}:${n.id}`, { ...n.callFrame, parent: n.parent != null ? `${e.id}:${n.parent}` : null });
    let t = e.ts;
    (d?.timeDeltas ?? []).forEach((dt, i) => { t += dt; const id = cp?.samples?.[i]; if (id != null) samples.push({ t, id: `${e.id}:${id}` }); });
  }
  const jsIn = (from, to) => {
    const by = new Map(), inWin = samples.filter((s) => s.t >= from && s.t <= to);
    for (const s of inWin) { const f = nodes.get(s.id); const k = f ? `${f.functionName || "(anon)"} ${String(f.url ?? "").split("/").slice(-1)[0]}:${f.lineNumber}` : "?"; by.set(k, (by.get(k) ?? 0) + 1); }
    const top = [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} x${v}`);
    // the callers of the heaviest native calls (getProgramParameter, getImageData, animate, ...): the most common chain
    const chains = new Map();
    for (const s of inWin) {
      const f = nodes.get(s.id);
      if (!f || /^\((program|idle|garbage collector)\)$/.test(f.functionName)) continue;
      const chain = []; let id = s.id;
      for (let k = 0; k < 7 && id; k++) { const n = nodes.get(id); if (!n) break; chain.push(`${n.functionName || "(anon)"}@${String(n.url ?? "").split("/").slice(-1)[0]}:${n.lineNumber}`); id = n.parent; }
      const key = chain.join(" < "); chains.set(key, (chains.get(key) ?? 0) + 1);
    }
    return [...top, ...[...chains.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `STACK x${v}: ${k}`)];
  };
  const raf = events.filter((e) => e.name === "FireAnimationFrame").map((e) => e.ts).sort((a, b) => a - b);
  const gaps = raf.slice(1).map((t, i) => ({ at: t, d: (t - raf[i]) / 1000 })).filter((g) => g.d > 9).sort((a, b) => b.d - a.d).slice(0, 8);
  // the show's 0 (perf-intro / perf-logo console.timeStamp "mth-show-0"): each gap also gets its show time
  const show0 = events.find((e) => e.name === "TimeStamp" && (e.args?.data?.message === "mth-show-0" || e.args?.data?.name === "mth-show-0"))?.ts ?? null;
  return gaps.map((g) => {
    const from = g.at - g.d * 1000, to = g.at;
    const inWin = X.filter((e) => e.ts < to && e.ts + e.dur > from);
    const by = new Map();
    for (const e of inWin) { const k = `${names.get(`${e.pid}:${e.tid}`) ?? e.tid}|${e.name}`; by.set(k, (by.get(k) ?? 0) + Math.min(e.ts + e.dur, to) - Math.max(e.ts, from)); }
    return { gapMs: +g.d.toFixed(1), showMs: show0 == null ? null : Math.round((g.at - show0) / 1000), top: [...by.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`), js: jsIn(from, to) };
  });
}


if (process.argv[1]?.endsWith("perf-trace.mjs") && process.argv[2]) {
  const ev = JSON.parse(readFileSync(process.argv[2], "utf8")).traceEvents;
  for (const f of summarise(ev).slice(0, Number(process.argv[3] ?? 8))) {
    console.log(`-- gap ${f.gapMs} ms${f.showMs != null ? ` (frame ends at show ${f.showMs} ms)` : ""}`);
    for (const t of f.top.filter((x) => !/RunTask|AsyncTask|Scheduler|v8.callFunction|BeginMainFrame|GpuVSync|ExecuteFrameCallbacks|serviceScripted|Animate.Update|FireAnimationFrame|FunctionCall|TimerBase|TimerFire|OnBeginFrameDeadline|Display::Draw|DisplayScheduler/.test(x)).slice(0, 5)) console.log("   ", t);
    for (const j of f.js ?? []) console.log("    JS", j.slice(0, 400));
  }
}
