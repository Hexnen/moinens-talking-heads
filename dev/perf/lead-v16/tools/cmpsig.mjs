// (lead v16: also the DOM at +1200 ms)
// node cmpsig.mjs <tagA> <tagB>: compare the look signatures (sig.js) per variant: DOM, WAAPI animations (start within
// 2 ms: the two clocks are read at different instants), canvas pixel hashes, the stand-in, the LETR word calls.
import { readFileSync } from "node:fs";
const [A, B] = process.argv.slice(2);
const dir = new URL("../sig/", import.meta.url);
const load = (t, v) => JSON.parse(readFileSync(new URL(`${t}-${v}.json`, dir), "utf8"));
const near = (x, y) => (x == null && y == null) || (x != null && y != null && Math.abs(x - y) <= 2);
let bad = 0;
for (const v of ["cut-in", "drop", "smash", "page", "collage", "super", "press"]) {
  let a, b;
  try { a = load(A, v); b = load(B, v); } catch (e) { console.log(`${v}: missing (${e.message.slice(0, 80)})`); bad++; continue; }
  const out = [];
  const domDiff = a.dom.length !== b.dom.length ? `length ${a.dom.length}/${b.dom.length}` : a.dom.map((x, i) => (x === b.dom[i] ? null : i)).filter((i) => i != null);
  if (domDiff.length || typeof domDiff === "string") out.push(`dom differs: ${typeof domDiff === "string" ? domDiff : domDiff.slice(0, 3).map((i) => `\n   A ${a.dom[i].slice(0, 160)}\n   B ${b.dom[i].slice(0, 160)}`).join("")}`);
  const d2 = (a.dom2 ?? []).length !== (b.dom2 ?? []).length ? 1 : (a.dom2 ?? []).filter((x, i) => x !== b.dom2[i]).length;
  if (d2) out.push(`dom at +1200 differs (${d2})`);
  const key = (x) => `${x.target}|${x.kf}|${x.timing}`;
  const sa = [...a.anims].sort((p, q) => key(p).localeCompare(key(q))), sb = [...b.anims].sort((p, q) => key(p).localeCompare(key(q)));
  if (sa.length !== sb.length) out.push(`animations ${sa.length}/${sb.length}`);
  else { const d = sa.filter((x, i) => key(x) !== key(sb[i]) || !near(x.start, sb[i].start)); if (d.length) out.push(`animations differ: ${d.length} (${key(d[0]).slice(0, 120)} start ${d[0].start})`); }
  const ca = [...a.canv].sort(), cb = [...b.canv].sort();
  if (JSON.stringify(ca) !== JSON.stringify(cb)) out.push(`canvases differ:\n   A ${ca.join(" ; ")}\n   B ${cb.join(" ; ")}`);
  if (JSON.stringify(a.stand) !== JSON.stringify(b.stand)) out.push(`stand-in ${a.stand} / ${b.stand}`);
  const wk = (w) => `${w.text}|${w.at?.x},${w.at?.y}|${w.size}|${w.parent}`;
  if (a.words.length !== b.words.length || a.words.some((w, i) => wk(w) !== wk(b.words[i]) || !near(w.startIn, b.words[i].startIn))) out.push(`words differ:\n   A ${a.words.map((w) => wk(w) + "@" + w.startIn).join(" ; ")}\n   B ${b.words.map((w) => wk(w) + "@" + w.startIn).join(" ; ")}`);
  console.log(`${v.padEnd(8)} ${a.w}x${a.h} dom ${a.dom.length} anims ${a.anims.length} canvases ${a.canv.length} words ${a.words.length}: ${out.length ? "DIFFERENT\n  " + out.join("\n  ") : "identical"}`);
  if (out.length) bad++;
}
process.exit(bad ? 1 : 0);
