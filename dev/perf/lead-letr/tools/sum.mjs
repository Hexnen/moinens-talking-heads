// node sum.mjs <glob-prefix...>: one line per trial dir in dev/perf/lead-letr
import { readdirSync, readFileSync, existsSync } from "node:fs";
const R = "C:/Users/santa/AppData/Local/FoundryVTT/Data/modules/moinens-talking-heads/dev/perf/lead-letr";
const pre = process.argv.slice(2);
const rows = [];
for (const d of readdirSync(R).sort()) {
  if (pre.length && !pre.some((p) => d.startsWith(p))) continue;
  const js = existsSync(`${R}/${d}/trial.log`) ? readdirSync(`${R}/${d}`).filter((f) => f.endsWith(".json") && !/summary|trace/.test(f)) : [];
  if (!js.length) continue;
  const o = JSON.parse(readFileSync(`${R}/${d}/${js[0]}`, "utf8")), r = o.runs?.[0];
  if (!r) { rows.push(`${d} ERROR`); continue; }
  let pr = null; try { const l = readFileSync(`${R}/${d}/trial.log`, "utf8").split("\n").find((x) => x.startsWith("eval ")); pr = JSON.parse(l.slice(5)); } catch {}
  const lead = r.spikes.filter((s) => s.ph === "lead"), win = lead.filter((s) => s.ms >= -1400 && s.ms <= -500);
  const leadMax = lead.reduce((m, s) => (s.d > m.d ? s : m), { d: 0 });
  const warmed = pr?.warm?.done?.includes("zz-leadperf-omni.png");
  rows.push(`${d.padEnd(22)} leadMax ${String(leadMax.d).padStart(6)}@${String(leadMax.ms).padStart(6)}  w(-1400..-500) ${win.map((s) => `${s.d}@${s.ms}`).join(" ") || "-"}  | show max ${r.all.max} drops ${r.all.drops} | lead spikes ${lead.map((s) => `${s.d}@${s.ms}`).join(" ")} | warmed ${warmed ? "Y" : "n"} passes ${JSON.stringify(pr?.warm?.passes?.map((p) => [p.result, p.end && p.end - p.at]))} letrWF ${pr?.letr?.warmFor}/${pr?.letr?.warmForMs}ms max ${pr?.letr?.warmForMax}`);
}
console.log(rows.join("\n"));
