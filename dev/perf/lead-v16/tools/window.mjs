// node window.mjs <trace.json> <fromMs> <toMs>: every renderer-main callback (FireAnimationFrame, TimerFire,
// FireIdleCallback, EventDispatch, ParseHTML, v8 FunctionCall ...) in the show-time window with its duration and its top
// JS chains (cpu profiler samples weighted by their deltas), plus GPU-main events over 0.5 ms. Lead-v13 tool.
import { readFileSync } from "node:fs";
const [file, a, b] = process.argv.slice(2);
const ev = JSON.parse(readFileSync(file, "utf8")).traceEvents;
const names = new Map();
for (const e of ev) if (e.ph === "M" && e.name === "thread_name") names.set(`${e.pid}:${e.tid}`, e.args?.name);
const th = (e) => names.get(`${e.pid}:${e.tid}`) ?? String(e.tid);
const show0 = ev.find((e) => e.name === "TimeStamp" && e.args?.data?.message === "mth-show-0").ts;
const from = show0 + Number(a) * 1000, to = show0 + Number(b) * 1000;
const mainPid = ev.find((e) => th(e) === "CrRendererMain")?.pid;
const nodes = new Map(), samples = [];
for (const e of ev) {
  if (e.name !== "ProfileChunk" || e.pid !== mainPid) continue;
  const d = e.args?.data, cp = d?.cpuProfile;
  for (const n of cp?.nodes ?? []) nodes.set(`${e.id}:${n.id}`, { ...n.callFrame, parent: n.parent != null ? `${e.id}:${n.parent}` : null });
  let t = e.ts;
  (d?.timeDeltas ?? []).forEach((dt, i) => { t += dt; const id = cp?.samples?.[i]; if (id != null) samples.push({ t, id: `${e.id}:${id}` }); });
}
samples.sort((x, y) => x.t - y.t);
function chains(s, e, n = 5) {
  const ch = new Map();
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i]; if (x.t < s || x.t > e) continue;
    const w = ((samples[i + 1]?.t ?? x.t) - x.t) / 1000; if (w > 5) continue;
    const c = []; let id = x.id;
    for (let k = 0; k < 8 && id; k++) { const nd = nodes.get(id); if (!nd || nd.functionName === "(root)") break; c.push(`${nd.functionName || "(anon)"}@${String(nd.url ?? "").split("/").slice(-1)[0]}:${nd.lineNumber}`); id = nd.parent; }
    const k = c.join(" < "); ch.set(k, (ch.get(k) ?? 0) + w);
  }
  return [...ch].sort((p, q) => q[1] - p[1]).slice(0, n).map(([k, v]) => `${v.toFixed(2)} ${k}`);
}
const ms = (t) => ((t - show0) / 1000).toFixed(1);
const CB = /^(FireAnimationFrame|TimerFire|FireIdleCallback|EventDispatch|FunctionCall|ParseHTML|ProxyMain::BeginMainFrame|MajorGC|MinorGC|UpdateLayoutTree|Layout|Paint|PrePaint|Commit|GetImageData|RasterImplementation::ReadbackImagePixels|Document::UpdateStyleAndLayout|v8.run|HandlePostMessage|XHRReadyStateChange|ResourceReceivedData)$/;
const main = ev.filter((e) => e.ph === "X" && th(e) === "CrRendererMain" && e.ts < to && e.ts + e.dur > from && CB.test(e.name) && e.dur > 250).sort((p, q) => p.ts - q.ts);
for (const e of main) {
  const deep = e.name === "FunctionCall" || e.name === "FireAnimationFrame" || e.name === "TimerFire" || e.name === "FireIdleCallback" || e.name === "HandlePostMessage";
  const src = e.args?.data?.functionName || e.args?.data?.url?.split("/").pop() || e.args?.data?.type || "";
  console.log(`${ms(e.ts).padStart(8)} ${(e.dur / 1000).toFixed(2).padStart(6)} ${e.name} ${src}`);
  if (deep && e.dur > 600) for (const c of chains(e.ts, e.ts + e.dur, 4)) console.log(`                 ${c.slice(0, 300)}`);
}
console.log("-- gpu");
for (const e of ev.filter((x) => x.ph === "X" && th(x) === "CrGpuMain" && x.ts < to && x.ts + x.dur > from && x.dur > 500 && /Decoder|Readback|WritePixels|Raster|Flush|Swap|Draw|Pipeline|Finish/.test(x.name)).sort((p, q) => p.ts - q.ts)) console.log(`${ms(e.ts).padStart(8)} ${(e.dur / 1000).toFixed(2).padStart(6)} ${e.name}`);
