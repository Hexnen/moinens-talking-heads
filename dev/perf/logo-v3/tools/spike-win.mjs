// node tools/spike-win.mjs <spikes-runN.json>: per spike, the events over 1.5 ms per thread in the 24 ms before it ends, and the
// main thread's animation-frame starts (show ms). Reads the windows dev/perf/logo-v3/tools/run.mjs keeps round each spike.
import { readFileSync } from "node:fs";
const J = JSON.parse(readFileSync(process.argv[2], "utf8")), ev = J.traceEvents, s0 = J.show0;
const names = new Map(); for (const e of ev) if (e.ph === "M" && e.name === "thread_name") names.set(`${e.pid}:${e.tid}`, e.args?.name);
const ms = (ts) => +((ts - s0) / 1000).toFixed(1);
for (const s of J.spikes) {
  const a = s0 + (s.ms - 24) * 1000, b = s0 + (s.ms + 1) * 1000;
  console.log(`== spike ${s.d} ms ending at show ${s.ms}`);
  const raf = ev.filter((e) => e.name === "FireAnimationFrame" && e.ts >= a && e.ts <= b).map((e) => `${ms(e.ts)}(${(e.dur / 1000).toFixed(1)})`);
  console.log("  rAF starts:", raf.join(" "));
  const vs = ev.filter((e) => /BeginFrame|GpuVSync|Graphics.Pipeline.DrawAndSwap|DisplayScheduler::DrawAndSwap|SwapBuffers|Present/.test(e.name) && e.ts >= a && e.ts <= b && (e.dur ?? 0) > 1500).map((e) => `${names.get(`${e.pid}:${e.tid}`)}|${e.name}@${ms(e.ts)}(${(e.dur / 1000).toFixed(1)})`);
  if (vs.length) console.log("  swaps>1.5ms:", vs.join(" "));
  const long = ev.filter((e) => e.ph === "X" && e.dur > 1500 && e.ts < b && e.ts + e.dur > a && !/RunTask|ThreadControllerImpl|Scheduler::RunTask|AsyncTask|v8.callFunction|FunctionCall/.test(e.name));
  const byT = new Map();
  for (const e of long) { const t = names.get(`${e.pid}:${e.tid}`) ?? e.tid; (byT.get(t) ?? byT.set(t, []).get(t)).push(`${e.name}@${ms(e.ts)}(${(e.dur / 1000).toFixed(1)})`); }
  for (const [t, l] of byT) console.log(`  ${t}: ${l.slice(0, 10).join(" ")}`);
}
