// Record the intro variant clips (v7; v6 recorded the same set by hand). One headless recording per variant through
// dev/record-player.mjs (a GM seat on a lane): an action per clip sets the length, plays the intro and returns the
// show's start on the system clock; the clips are cut from the screencast frames by those times (0.3 s before the start
// to 0.4 s after the end) and encoded to 30 fps VP9 WebM. Then the reels: the four 4.5 s clips, and the eight colour clips.
// Usage: node dev/record-intros.mjs --url http://127.0.0.11:30001 --user <gm id> --out <dir> --pose Actor.a --nopose Actor.b
//          --long Actor.c [--variants cut-in,drop,smash,page] [--only <clip name substring>] [--keep] [--encode-only]
//          [--size 1920x1080] (the seat's window; the clips keep it, names get a -WxH suffix) [--extra 2.5,6.0] (more pose
//          clips at these lengths) [--no-reels]
// The world's introLength is the caller's to restore (each clip sets it).
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const HERE = dirname(fileURLToPath(import.meta.url));
const URL0 = arg("url", "http://127.0.0.11:30001"), USER = arg("user"), OUT = arg("out") && resolve(arg("out"));   // absolute: ffmpeg reads concat paths from the list's folder
const A = { pose: arg("pose"), nopose: arg("nopose"), long: arg("long") };
const VARIANTS = arg("variants", "cut-in,drop,smash,page").split(","), ONLY = arg("only", "");
const SIZE = arg("size", ""), TAG = SIZE ? `-${SIZE}` : "", SCALE = SIZE ? SIZE.replace("x", ":") : "1600:900";
const EXTRA = arg("extra", "").split(",").filter(Boolean).map(Number);
if (!USER || !OUT || !A.pose || !A.nopose || !A.long) { console.error("need --user --out --pose --nopose --long"); process.exit(2); }
mkdirSync(OUT, { recursive: true });

const clipsOf = (v) => [
  { name: `${v}-3.0`, actor: A.pose, ms: 3000 },
  { name: `${v}-4.5`, actor: A.pose, ms: 4500 },
  { name: `${v}-8.0`, actor: A.pose, ms: 8000 },
  { name: `${v}-nopose-4.5`, actor: A.nopose, ms: 4500 },
  { name: `${v}-long-name-nopose-4.5`, actor: A.long, ms: 4500 },
  { name: `${v}-colors-a-4.5`, actor: A.pose, ms: 4500, color: "#123524", color2: "#ffb000" },
  { name: `${v}-colors-b-4.5`, actor: A.nopose, ms: 4500, color: "#e65100", color2: "#4dd0e1" }
  , ...EXTRA.map((l) => ({ name: `${v}-${l.toFixed(1)}`, actor: A.pose, ms: Math.round(l * 1000) }))
].map((c) => ({ ...c, name: c.name + TAG })).filter((c) => !ONLY || c.name.includes(ONLY));

const playJs = (v, c) => `(async () => {
  const M = "moinens-talking-heads", api = game.modules.get(M).api;
  // the seat's own notices (a persistent "while you were away" card) are not part of the show: hidden while recording
  if (!document.getElementById("mth-rec-css")) { const s = document.createElement("style"); s.id = "mth-rec-css"; s.textContent = "#notifications{display:none!important}"; document.head.append(s); }
  await game.settings.set(M, "introLength", ${c.ms});
  await new Promise((r) => setTimeout(r, 250));
  await api.intro.play(${JSON.stringify(c.actor)}, { variant: ${JSON.stringify(v)}, color: ${JSON.stringify(c.color ?? "")}, color2: ${JSON.stringify(c.color2 ?? "")} });
  let run = null;
  for (let i = 0; i < 120 && !run; i++) { await new Promise((r) => setTimeout(r, 20)); run = api.spectacle.current().find((r) => r.kind === "intro"); }
  return run ? { start: (Date.now() + run.untilMs - ${c.ms}) / 1000, ms: ${c.ms} } : { error: "no show" };
})()`;

function encode(list, file) {
  const lines = [];
  list.forEach((fr, i) => { lines.push(`file '${fr.path.replace(/\\/g, "/")}'`, `duration ${fr.d.toFixed(4)}`); });
  lines.push(`file '${list.at(-1).path.replace(/\\/g, "/")}'`);
  const txt = file.replace(/\.webm$/, ".txt");
  writeFileSync(txt, lines.join("\n") + "\n");
  const r = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", txt, "-vf", `fps=30,scale=${SCALE}`, "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", file], { stdio: "inherit" });
  rmSync(txt, { force: true });
  if (r.status) throw new Error(`ffmpeg ${file}`);
}

const made = [];
for (const v of VARIANTS) {
  const clips = clipsOf(v);
  if (!clips.length) continue;
  const rec = join(OUT, `_rec-${v}`);
  // --encode-only: cut the clips again from a kept recording (--keep, or a run that stopped in the encoding)
  const again = process.argv.includes("--encode-only") && existsSync(join(rec, "frames.json"));
  if (!again) { rmSync(rec, { recursive: true, force: true }); mkdirSync(rec, { recursive: true }); }
  const steps = []; let t = 2;
  clips.forEach((c, i) => { steps.push({ t, eval: playJs(v, c), save: `clip${i}` }); t += 1.6 + c.ms / 1000 + 1.6; });
  if (!again) {
    writeFileSync(join(rec, "actions.json"), JSON.stringify(steps));
    console.log(`${v}: recording ${clips.length} clips, ${Math.ceil(t + 2)} s`);
    const r = spawnSync("node", [join(HERE, "record-player.mjs"), "--url", URL0, "--user", USER, "--seconds", String(Math.ceil(t + 2)), "--out", rec, "--actions", join(rec, "actions.json"), ...(SIZE ? ["--size", SIZE] : [])], { stdio: "inherit" });
    if (r.status) { console.error(`${v}: recorder failed`); continue; }
  }
  const frames = JSON.parse(readFileSync(join(rec, "frames.json"), "utf8"));
  clips.forEach((c, i) => {
    const f = join(rec, `clip${i}.json`);
    const s = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
    if (!s?.start) { console.error(`${c.name}: no start`, s); return; }
    const a = s.start - 0.3, b = s.start + c.ms / 1000 + 0.4;
    // the frames covering [a, b] (the one showing at a included), each held until the next or b
    const idx = frames.findIndex((fr) => fr.t > a);
    const from = Math.max(0, idx - 1), list = [];
    for (let k = from; k < frames.length && frames[k].t < b; k++) {
      const t0 = Math.max(a, frames[k].t), t1 = Math.min(b, frames[k + 1]?.t ?? b);
      if (t1 > t0) list.push({ path: join(rec, "frames", frames[k].f), d: t1 - t0 });
    }
    if (!list.length) { console.error(`${c.name}: no frames`); return; }
    encode(list, join(OUT, `${c.name}.webm`));
    made.push(c.name);
    console.log(`${c.name}: ${list.length} frames`);
  });
  if (!process.argv.includes("--keep")) rmSync(join(rec, "frames"), { recursive: true, force: true });
}
// the reels: the clips one after another (each already trimmed to 0.3 s before / 0.4 s after its show)
const reel = (names, file) => {
  const have = names.filter((n) => existsSync(join(OUT, `${n}.webm`)));
  if (have.length < 2) return;
  const txt = join(OUT, "_reel.txt");
  writeFileSync(txt, have.map((n) => `file '${join(OUT, `${n}.webm`).replace(/\\/g, "/")}'`).join("\n") + "\n");
  spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", txt, "-c", "copy", join(OUT, file)], { stdio: "inherit" });
  rmSync(txt, { force: true });
  console.log(`${file}: ${have.length} clips`);
};
if (!ONLY && !SIZE && !process.argv.includes("--no-reels")) {
  reel(VARIANTS.map((v) => `${v}-4.5`), "reel.webm");
  reel(VARIANTS.flatMap((v) => [`${v}-colors-a-4.5`, `${v}-colors-b-4.5`]), "reel-colors.webm");
}
console.log("made", made.length);
