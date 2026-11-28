// lead v15 film: before (LETR software paint) / after (graphics-card paint) of the intro's impact, same seeds, one GM recording.
// node rec-ab.mjs <outDir> [variants]  -> <out>/<v>-cpu.webm, <v>-gpu.webm (whole show), <v>-ab.webm (side by side, whole show at
// 1x then the impact moment 0.25 s before to 0.6 s after the blow at 1/4 speed), <out>/ab-reel.webm (all variants), <out>/impact/*.png
// (the frames of each impact moment, cpu | gpu). Needs the lane up and ids.sh.
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const HERE = dirname(fileURLToPath(import.meta.url)), MOD = resolve(HERE, "../../../..");
const OUT = resolve(process.argv[2]), VARS = (process.argv[3] ?? "cut-in,super,press,collage").split(",");
const ids = Object.fromEntries(readFileSync(join(HERE, "ids.sh"), "utf8").split("\n").filter(Boolean).map((l) => l.split("=")));
const body = readFileSync(join(HERE, "recplay.js"), "utf8");
mkdirSync(join(OUT, "impact"), { recursive: true });
const rec = join(OUT, "_rec"); rmSync(rec, { recursive: true, force: true }); mkdirSync(rec, { recursive: true });
const steps = []; let t = 30; const clips = [];
for (const v of VARS) for (const mode of ["cpu", "gpu"]) {
  const name = `${v}-${mode}`;
  steps.push({ t, eval: `(async () => { window.__VAR = ${JSON.stringify(v)}; window.__MODE = ${JSON.stringify(mode)}; window.__ACTOR = ${JSON.stringify(ids.ACTOR)}; window.__ID = ${JSON.stringify("pv15-" + v + "-" + mode)}; window.__SEED = ${JSON.stringify("pv15-" + v)}; ${body} })()`, save: name });
  clips.push({ v, mode, name }); t += 9;
}
writeFileSync(join(rec, "actions.json"), JSON.stringify(steps));
const r = spawnSync("node", [join(MOD, "dev/record-player.mjs"), "--url", "http://127.0.0.11:30001", "--user", ids.GMID, "--seconds", String(t + 4), "--out", rec, "--actions", join(rec, "actions.json"), "--size", "1600x900"], { stdio: "inherit" });
if (r.status) throw new Error("recorder failed");
const frames = JSON.parse(readFileSync(join(rec, "frames.json"), "utf8"));
const ff = (args) => { const x = spawnSync("ffmpeg", ["-loglevel", "error", "-y", ...args], { stdio: "inherit" }); if (x.status) throw new Error("ffmpeg " + args.join(" ")); };
function cut(a, b, file) {
  const idx = frames.findIndex((fr) => fr.t > a), list = [];
  for (let k = Math.max(0, idx - 1); k < frames.length && frames[k].t < b; k++) { const t0 = Math.max(a, frames[k].t), t1 = Math.min(b, frames[k + 1]?.t ?? b); if (t1 > t0) list.push({ p: join(rec, "frames", frames[k].f), d: t1 - t0 }); }
  const txt = file + ".txt";
  writeFileSync(txt, list.map((x) => `file '${x.p.replace(/\\/g, "/")}'\nduration ${x.d.toFixed(4)}`).join("\n") + `\nfile '${list.at(-1).p.replace(/\\/g, "/")}'\n`);
  ff(["-f", "concat", "-safe", "0", "-i", txt, "-vf", "fps=60,scale=800:450", "-c:v", "libvpx-vp9", "-crf", "30", "-b:v", "0", "-row-mt", "1", file]);
  rmSync(txt, { force: true });
}
const info = {};
for (const c of clips) info[c.name] = existsSync(join(rec, `${c.name}.json`)) ? JSON.parse(readFileSync(join(rec, `${c.name}.json`), "utf8")) : null;
writeFileSync(join(OUT, "rec-info.json"), JSON.stringify(info, null, 1));
const ab = [];
for (const v of VARS) {
  const A = info[`${v}-cpu`], B = info[`${v}-gpu`];
  if (!A?.start || !B?.start) { console.error(v, "no start", A, B); continue; }
  const L = A.ms / 1000 + 0.6;
  cut(A.start - 0.3, A.start + L, join(OUT, `${v}-cpu.webm`)); cut(B.start - 0.3, B.start + L, join(OUT, `${v}-gpu.webm`));
  const bl = A.blow ?? 0.5;
  cut(A.start + bl - 0.25, A.start + bl + 0.6, join(OUT, `_${v}-cpu-hit.webm`)); cut(B.start + bl - 0.25, B.start + bl + 0.6, join(OUT, `_${v}-gpu-hit.webm`));
  const dt = (s) => `drawtext=text='${s}':x=12:y=12:fontsize=26:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=6`, lab = (f, s) => `[${f}]${dt(s)}`;
  ff(["-i", join(OUT, `${v}-cpu.webm`), "-i", join(OUT, `${v}-gpu.webm`), "-i", join(OUT, `_${v}-cpu-hit.webm`), "-i", join(OUT, `_${v}-gpu-hit.webm`), "-filter_complex",
    `${lab(0, `${v} BEFORE (LETR software)`)}[a];${lab(1, "AFTER (LETR graphics card)")}[b];[a][b]hstack[w];` +
    `[2]setpts=4*PTS,${dt("impact 1/4 speed BEFORE")}[c];[3]setpts=4*PTS,${dt("AFTER")}[d];[c][d]hstack[s];[w][s]concat=n=2:v=1[o]`,
    "-map", "[o]", "-r", "30", "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", join(OUT, `${v}-ab.webm`)]);
  // the impact moment's frames, before over after, one PNG per 1/30 s
  ff(["-i", join(OUT, `_${v}-cpu-hit.webm`), "-i", join(OUT, `_${v}-gpu-hit.webm`), "-filter_complex", "[0]fps=30[a];[1]fps=30[b];[a][b]vstack,tile=6x1", "-frames:v", "4", join(OUT, "impact", `${v}-%d.png`)]);
  ab.push(join(OUT, `${v}-ab.webm`));
}
const txt = join(OUT, "_reel.txt");
writeFileSync(txt, ab.map((f) => `file '${f.replace(/\\/g, "/")}'`).join("\n") + "\n");
ff(["-f", "concat", "-safe", "0", "-i", txt, "-c", "copy", join(OUT, "ab-reel.webm")]);
rmSync(txt, { force: true });
for (const v of VARS) for (const m of ["cpu", "gpu"]) rmSync(join(OUT, `_${v}-${m}-hit.webm`), { force: true });
rmSync(join(rec, "frames"), { recursive: true, force: true });
console.log("made", ab.length, JSON.stringify(info));
