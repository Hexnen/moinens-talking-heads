// node table.mjs: before/after per variant and seat from before-summary.txt / after-summary.txt (rounds 1-3), counts of trials
// with an over-budget lead frame by cluster: P play call (-1100..-1250), L LETR shadow paint (-800..-1000), M mount (-250..-350),
// S (lead v16) an over-budget frame in the show's first 200 ms; clean = no over-budget lead frame; max
import { readFileSync } from "node:fs";
const parse = (f, p) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8").split("\n").filter((l) => new RegExp(`^${p}[123]-`).test(l)).map((l) => {
  const [n] = l.split(/\s+/), [, seat, ...v] = n.split("-"), fr = [...l.matchAll(/([\d.]+)@(-\d+)/g)].map((m) => [+m[1], +m[2]]).filter(([d]) => d > 9);
  const early = [...(l.split("| early ")[1] ?? "").matchAll(/([\d.]+)@\+(\d+)/g)].map((m) => [+m[1], +m[2]]);
  return { seat, v: v.join("-"), fr, early };
});
const B = parse("before-summary.txt", "b"), A = parse("after-summary.txt", "a");
const cell = (rows) => { const c = (lo, hi) => rows.filter((r) => r.fr.some(([, t]) => t <= hi && t >= lo)).length; const mx = Math.max(0, ...rows.flatMap((r) => r.fr.map(([d]) => d))); const clean = rows.filter((r) => !r.fr.length).length; const s = rows.filter((r) => r.early.length).length; return `P${c(-1250, -1100)} L${c(-1000, -800)} M${c(-350, -250)} S${s} clean ${clean}/${rows.length} max ${mx || "-"}`; };
console.log("| variant | seat | before (3 cold plays) | after (3 cold plays) |\n|---|---|---|---|");
for (const v of ["cut-in", "drop", "smash", "page", "collage", "super", "press"]) for (const s of ["gm", "pl"]) console.log(`| ${v} | ${s === "gm" ? "GM" : "player"} | ${cell(B.filter((r) => r.v === v && r.seat === s))} | ${cell(A.filter((r) => r.v === v && r.seat === s))} |`);
console.log(`| all | both | ${cell(B)} | ${cell(A)} |`);
