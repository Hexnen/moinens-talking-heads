// node tools/sum.mjs  -> one row per run of every trial dir (dev/perf/logo-v3/<trial>/logo.json)
import { readdirSync, existsSync, readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const D = join(dirname(fileURLToPath(import.meta.url)), "..");
for (const t of readdirSync(D).sort()) {
  const f = join(D, t, "logo.json"); if (!existsSync(f)) continue;
  const o = JSON.parse(readFileSync(f, "utf8"));
  o.runs.forEach((r, k) => {
    const g = r.renderGpu, h = g?.hist ?? {};
    const lead = r.phases.lead, sp = r.spikes.map((s) => `${s.d}@${s.ms}`).join(" ");
    console.log([t, k ? "warm" : "cold", `${o.info.w}x${o.info.h}`, `n${r.all.n}`, `p50 ${r.all.p50}`, `p99 ${r.all.p99}`, `max ${r.all.max}`, `drops ${r.all.drops}`,
      `lead max ${lead?.max} drops ${lead?.drops}`, `cpu p99 ${r.renderCpu.p99} max ${r.renderCpu.max}`,
      g && typeof g === "object" ? `gpu p50 ${g.p50} p95 ${g.p95} max ${g.max} hi(>3ms) ${(h["<4"] ?? 0) + (h["<5"] ?? 0) + (h["<6.06"] ?? 0) + (h["<inf"] ?? 0)}` : `gpu ${g}`,
      `warmed ${!!r.before.warmed}`, `lag ${r.sound.soundLagMs}`, sp ? `spikes ${sp}` : ""].join(" | "));
  });
}
