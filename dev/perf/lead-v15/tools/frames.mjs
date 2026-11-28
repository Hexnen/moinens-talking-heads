// node frames.mjs <trace.json> [fromMs=-1400] [toMs=0] [minGap=9]
// Lead-v13 trace reader: every display frame (gap between FireAnimationFrame / BeginMainFrame on the renderer main thread)
// longer than minGap in the show-time window, with: the renderer main thread's top-level tasks in it (duration, what
// kind, nested events over 0.4 ms), JS self time per function and the most common JS chains (cpu profiler, weighted by
// the sample deltas), the GPU main thread's busiest events, and skia pipeline creations.
import { readFileSync } from "node:fs";
const [file, a = "-1400", b = "0", g = "9"] = process.argv.slice(2);
const ev = JSON.parse(readFileSync(file, "utf8")).traceEvents;
const names = new Map();
for (const e of ev) if (e.ph === "M" && e.name === "thread_name") names.set(`${e.pid}:${e.tid}`, e.args?.name);
const th = (e) => names.get(`${e.pid}:${e.tid}`) ?? String(e.tid);
const show0 = ev.find((e) => e.name === "TimeStamp" && (e.args?.data?.message === "mth-show-0"))?.ts;
if (show0 == null) { console.log("no mth-show-0 mark"); process.exit(1); }
const main = ev.filter((e) => th(e) === "CrRendererMain");
const mainPid = main[0]?.pid;
const raf = main.filter((e) => e.name === "ProxyMain::BeginMainFrame" && e.ph === "X").map((e) => e.ts).sort((x, y) => x - y);
const uniq = raf.filter((t, i) => i === 0 || t - raf[i - 1] > 1500);
const from = show0 + Number(a) * 1000, to = show0 + Number(b) * 1000;
const gaps = uniq.slice(1).map((t, i) => ({ s: uniq[i], e: t })).filter((x) => x.e > from && x.s < to && (x.e - x.s) / 1000 > Number(g));
// cpu profile samples (renderer main pid only)
const nodes = new Map(), samples = [];
for (const e of ev) {
  if (e.name !== "ProfileChunk" || e.pid !== mainPid) continue;
  const d = e.args?.data, cp = d?.cpuProfile;
  for (const n of cp?.nodes ?? []) nodes.set(`${e.id}:${n.id}`, { ...n.callFrame, parent: n.parent != null ? `${e.id}:${n.parent}` : null });
  let t = e.ts;
  (d?.timeDeltas ?? []).forEach((dt, i) => { t += dt; const id = cp?.samples?.[i]; if (id != null) samples.push({ t, id: `${e.id}:${id}` }); });
}
samples.sort((x, y) => x.t - y.t);
const fn = (f) => (f ? `${f.functionName || "(anon)"} ${String(f.url ?? "").split("/").slice(-1)[0]}:${f.lineNumber}` : "?");
function js(s, e) {
  const by = new Map(), ch = new Map();
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]; if (x.t < s || x.t > e) continue;
    const w = ((samples[i + 1]?.t ?? x.t) - x.t) / 1000;
    if (w > 5) continue;
    const f = nodes.get(x.id); by.set(fn(f), (by.get(fn(f)) ?? 0) + w);
    if (!f || /^\((program|idle|garbage collector|root)\)$/.test(f.functionName)) continue;
    const c = []; let id = x.id;
    for (let k = 0; k < 9 && id; k++) { const n = nodes.get(id); if (!n || n.functionName === "(root)") break; c.push(`${n.functionName || "(anon)"}@${String(n.url ?? "").split("/").slice(-1)[0]}:${n.lineNumber}`); id = n.parent; }
    const k = c.join(" < "); ch.set(k, (ch.get(k) ?? 0) + w);
  }
  return { self: [...by].sort((p, q) => q[1] - p[1]).slice(0, 10).map(([k, v]) => `${v.toFixed(1)} ${k}`), chains: [...ch].sort((p, q) => q[1] - p[1]).slice(0, 6).map(([k, v]) => `${v.toFixed(1)} ${k}`) };
}
const X = ev.filter((e) => e.ph === "X" && e.dur);
for (const gp of gaps) {
  const ms = (t) => Math.round((t - show0) / 1000);
  console.log(`\n=== frame ${((gp.e - gp.s) / 1000).toFixed(1)} ms  [${ms(gp.s)} .. ${ms(gp.e)}]`);
  const tasks = X.filter((e) => th(e) === "CrRendererMain" && (e.name === "ThreadControllerImpl::RunTask" || e.name === "RunTask") && e.ts < gp.e && e.ts + e.dur > gp.s && e.dur > 400);
  for (const t of tasks) {
    const kids = X.filter((e) => th(e) === "CrRendererMain" && e !== t && e.ts >= t.ts && e.ts + e.dur <= t.ts + t.dur + 1 && e.dur > 400 && !/RunTask|AsyncTask|v8.callFunction|FunctionCall|ThreadController|Scheduler/.test(e.name));
    const kk = new Map(); for (const k of kids) kk.set(k.name, (kk.get(k.name) ?? 0) + k.dur);
    console.log(`  task @${ms(t.ts)} ${(t.dur / 1000).toFixed(1)} ms: ${[...kk].sort((p, q) => q[1] - p[1]).slice(0, 9).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`).join(" | ")}`);
    const j = js(t.ts, t.ts + t.dur);
    for (const s of j.self.slice(0, 6)) console.log(`      self ${s}`);
    for (const c of j.chains.slice(0, 4)) console.log(`      chain ${c.slice(0, 330)}`);
  }
  const gpu = X.filter((e) => th(e) === "CrGpuMain" && e.ts < gp.e && e.ts + e.dur > gp.s && e.dur > 500 && !/RunTask|Scheduler|ThreadController/.test(e.name));
  const gg = new Map(); for (const e of gpu) gg.set(e.name, (gg.get(e.name) ?? 0) + Math.min(e.ts + e.dur, gp.e) - Math.max(e.ts, gp.s));
  console.log(`  gpu: ${[...gg].sort((p, q) => q[1] - p[1]).slice(0, 8).map(([k, v]) => `${k} ${(v / 1000).toFixed(1)}`).join(" | ")}`);
  const pip = ev.filter((e) => /createGraphicsPipeline|CreateGraphicsPipeline|compileShader|Pipeline::Create/i.test(e.name) && e.ts >= gp.s - 20000 && e.ts <= gp.e);
  if (pip.length) console.log(`  pipelines: ${pip.length} ${pip.slice(0, 4).map((p) => `${th(p)}:${p.name}${p.dur ? " " + (p.dur / 1000).toFixed(1) : ""}`).join(" ; ")}`);
  const other = X.filter((e) => th(e) === "Compositor" && e.ts < gp.e && e.ts + e.dur > gp.s && e.dur > 1500);
  if (other.length) console.log(`  compositor: ${other.slice(0, 4).map((e) => `${e.name} ${(e.dur / 1000).toFixed(1)}`).join(" | ")}`);
}
