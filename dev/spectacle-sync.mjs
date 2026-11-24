// Spectacle start sync from two recordings of one machine (plan dev/vs-screen-plan.md §7 phase 1): when did the
// PLACEHOLDER tag (magenta, top-left, cut in at the show's start) first appear in each recording? Frame times are the
// screencast timestamps (system clock) that dev/record-player.mjs writes to frames.json.
// Usage: node dev/spectacle-sync.mjs <dirA> <dirB> [--x 10 --y 10]   (needs ffmpeg on PATH)
// Prints the onsets of each recording, the pairs and their differences in ms and in 60 fps frames.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const [A, B] = process.argv.slice(2).filter((x, i, a) => !x.startsWith("--") && !(a[i - 1] ?? "").startsWith("--"));
const X = Number(arg("x", 10)), Y = Number(arg("y", 10));

function onsets(dir) {
  const frames = JSON.parse(readFileSync(join(dir, "frames.json"), "utf8"));
  const r = spawnSync("ffmpeg", ["-v", "error", "-start_number", "0", "-i", join(dir, "frames", "f%05d.jpg"), "-vf", `crop=3:3:${X - 1}:${Y - 1},scale=1:1`, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { maxBuffer: 1 << 26 });
  if (r.status !== 0) throw new Error(String(r.stderr));
  const px = r.stdout, out = [];
  let was = false;
  for (let i = 0; i < frames.length && i * 3 + 2 < px.length; i++) {
    const [R, G, Bl] = [px[i * 3], px[i * 3 + 1], px[i * 3 + 2]];
    const magenta = R > 200 && Bl > 200 && G < 90;
    if (magenta && !was) out.push({ i, t: frames[i].t, gapMs: i ? Math.round((frames[i].t - frames[i - 1].t) * 1000) : 0 });
    was = magenta;
  }
  return { out, fps: frames.length / Math.max(0.001, frames.at(-1).t - frames[0].t) };
}

const a = onsets(A), b = onsets(B);
console.log(`A: ${a.out.length} onsets, ${a.fps.toFixed(1)} fps avg; B: ${b.out.length} onsets, ${b.fps.toFixed(1)} fps avg`);
const pairs = [];
for (const x of a.out) {
  const y = b.out.reduce((best, c) => (Math.abs(c.t - x.t) < Math.abs((best?.t ?? Infinity) - x.t) ? c : best), null);
  if (y && Math.abs(y.t - x.t) < 2) pairs.push({ a: x.t, b: y.t, ms: Math.round((y.t - x.t) * 1000), gapA: x.gapMs, gapB: y.gapMs });
}
for (const p of pairs) console.log(`pair: B-A ${p.ms} ms (${(p.ms / 16.67).toFixed(1)} frames)  frame gaps before onset A ${p.gapA} ms, B ${p.gapB} ms`);
const abs = pairs.map((p) => Math.abs(p.ms));
if (abs.length) console.log(`max |diff| ${Math.max(...abs)} ms = ${(Math.max(...abs) / 16.67).toFixed(1)} frames; median ${abs.sort((x, y) => x - y)[Math.floor(abs.length / 2)]} ms; pairs ${pairs.length}`);
console.log(JSON.stringify({ pairs }));
