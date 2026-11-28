// node sum.mjs [prefix...]: one row per trial dir in dev/perf/lead-v16 (cold play): worst lead frame, lead frames over 9 ms, show max / drops
import { readdirSync, readFileSync, existsSync } from "node:fs";
const R = new URL("..", import.meta.url).pathname.replace(/^\/([A-Z]:)/, "$1");
const pre = process.argv.slice(2), rows = [];
for (const d of readdirSync(R).sort()) {
  if (pre.length && !pre.some((p) => d.startsWith(p))) continue;
  if (!existsSync(`${R}/${d}/trial.log`)) continue;
  const js = readdirSync(`${R}/${d}`).filter((f) => f.endsWith(".json") && !/summary|trace/.test(f));
  if (!js.length) { rows.push(`${d.padEnd(26)} ERROR (no json)`); continue; }
  const o = JSON.parse(readFileSync(`${R}/${d}/${js[0]}`, "utf8")), r = o.runs?.[0];
  if (!r) { rows.push(`${d.padEnd(26)} ERROR`); continue; }
  const lead = r.spikes.filter((s) => s.ph === "lead").sort((a, b) => a.ms - b.ms), mx = lead.reduce((m, s) => Math.max(m, s.d), 0);
  rows.push(`${d.padEnd(26)} ${o.info.w}x${o.info.h} len ${o.info.len} | lead max ${String(mx || "-").padStart(5)} | lead ${lead.map((s) => `${s.d}@${s.ms}`).join(" ") || "none"} | show max ${r.all.max} drops ${r.all.drops}${r.all.drops ? " (" + r.spikes.filter((s) => s.ph !== "lead" && s.d > 9).map((s) => `${s.d}@${s.ms}`).join(" ") + ")" : ""} | early ${r.spikes.filter((s) => s.ph !== "lead" && s.d > 9 && s.ms >= 0 && s.ms <= 200).map((s) => `${s.d}@+${s.ms}`).join(" ") || "none"}`);
}
console.log(rows.join("\n"));
