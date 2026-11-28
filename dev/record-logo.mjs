// Record the logo intro live: a headless GM seat on a lane (dev/record-player.mjs) clicks once (Foundry's audio context
// waits for a gesture), plays the intro for everyone (api.logo.play), and saves the show's start on the system clock plus
// the seat's sound start (logoDebug: the buffer source's start in context time). The clip is cut from the screencast
// frames 0.4 s before the start to 0.4 s after the end and encoded VP9 + Opus.
// Sound: the headless seat is muted (--mute-audio), so the clip's sound track is the soundtrack file itself placed at the
// show's start (the same file the seat started at that moment; the saved logoDebug says where the seat put it).
// Usage: node dev/record-logo.mjs --user <gm id> [--url http://127.0.0.11:30001] [--out dev/videos/logo-intro]
//          [--name logo-intro] [--logo <path>] (sets logoIntroImage for the take, then puts the old value back)
//          [--size 1920x1080] [--static] (spectacleMode "static" for the take) [--keep]
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const HERE = dirname(fileURLToPath(import.meta.url)), MOD = resolve(HERE, "..");
const URL0 = arg("url", "http://127.0.0.11:30001"), USER = arg("user");
const OUT = resolve(arg("out", join(HERE, "videos", "logo-intro"))), NAME = arg("name", "logo-intro");
const SIZE = arg("size", "1920x1080"), LOGO = arg("logo", null), STATIC = process.argv.includes("--static");
const SOUND = join(MOD, "assets", "sounds", "logo-intro", "logo-intro.ogg");
if (!USER) { console.error("need --user"); process.exit(2); }
mkdirSync(OUT, { recursive: true });

const playJs = `(async () => {
  const M = "moinens-talking-heads", api = game.modules.get(M).api;
  if (!document.getElementById("mth-rec-css")) { const s = document.createElement("style"); s.id = "mth-rec-css"; s.textContent = "#notifications{display:none!important}"; document.head.append(s); }
  const old = { img: game.settings.get(M, "logoIntroImage"), mode: game.settings.get(M, "spectacleMode") };
  ${LOGO ? `await game.settings.set(M, "logoIntroImage", ${JSON.stringify(LOGO)});` : ""}
  ${STATIC ? `await game.settings.set(M, "spectacleMode", "static");` : ""}
  await new Promise((r) => setTimeout(r, 400));
  const audio = { state: game.audio?.interface?.state ?? "none" };
  const res = await api.logo.play();
  let run = null;
  for (let i = 0; i < 150 && !run; i++) { await new Promise((r) => setTimeout(r, 20)); run = api.spectacle.current().find((r) => r.kind === "logo"); }
  const start = run ? (Date.now() + run.untilMs - 23000) / 1000 : null;
  await new Promise((r) => setTimeout(r, 23600 + (run?.untilMs ? Math.max(0, run.untilMs - 23000) : 1200)));
  const D = await import("/modules/" + M + "/scripts/spectacle/logo-intro.mjs");
  const dbg = D.logoDebug();
  ${LOGO ? `await game.settings.set(M, "logoIntroImage", old.img);` : ""}
  ${STATIC ? `await game.settings.set(M, "spectacleMode", old.mode);` : ""}
  const errors = (globalThis.__mthErr ?? []).slice(0, 8);
  return { res, start, audio, dbg, errors };
})()`;
const errJs = `(() => { globalThis.__mthErr = []; addEventListener("error", (e) => __mthErr.push(String(e.message))); const o = console.error; console.error = (...a) => { __mthErr.push(a.map(String).join(" ").slice(0, 300)); o(...a); }; return 1; })()`;

const rec = join(OUT, `_rec-${NAME}`);
rmSync(rec, { recursive: true, force: true }); mkdirSync(rec, { recursive: true });
const steps = [{ t: 1, eval: errJs }, { t: 1.5, click: [8, 300] }, { t: 3, eval: playJs, save: "take" }];
writeFileSync(join(rec, "actions.json"), JSON.stringify(steps));
const SECONDS = 3 + 1.5 + 10 + 3;
console.log(`${NAME}: recording ${SECONDS} s`);
const r = spawnSync("node", [join(HERE, "record-player.mjs"), "--url", URL0, "--user", USER, "--seconds", String(SECONDS), "--out", rec, "--actions", join(rec, "actions.json"), "--size", SIZE], { stdio: "inherit" });
if (r.status) { console.error("recorder failed"); process.exit(1); }

const take = existsSync(join(rec, "take.json")) ? JSON.parse(readFileSync(join(rec, "take.json"), "utf8")) : null;
console.log(JSON.stringify(take, null, 1));
if (!take?.start) { console.error("no start"); process.exit(1); }
const frames = JSON.parse(readFileSync(join(rec, "frames.json"), "utf8"));
const PRE = 0.4, a = take.start - PRE, b = take.start + 10 + 0.4;
const idx = frames.findIndex((fr) => fr.t > a), list = [];
for (let k = Math.max(0, idx - 1); k < frames.length && frames[k].t < b; k++) {
  const t0 = Math.max(a, frames[k].t), t1 = Math.min(b, frames[k + 1]?.t ?? b);
  if (t1 > t0) list.push({ path: join(rec, "frames", frames[k].f), d: t1 - t0 });
}
if (!list.length) { console.error("no frames"); process.exit(1); }
const lines = [];
for (const fr of list) lines.push(`file '${fr.path.replace(/\\/g, "/")}'`, `duration ${fr.d.toFixed(4)}`);
lines.push(`file '${list.at(-1).path.replace(/\\/g, "/")}'`);
const txt = join(rec, "list.txt"); writeFileSync(txt, lines.join("\n") + "\n");
const file = join(OUT, `${NAME}.webm`), ms = Math.round(PRE * 1000);
const e = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", txt, "-i", SOUND,
  "-filter_complex", `[0:v]fps=30,scale=${SIZE.replace("x", ":")}[v];[1:a]adelay=${ms}|${ms},apad[a]`, "-map", "[v]", "-map", "[a]", "-t", (b - a).toFixed(3),
  "-c:v", "libvpx-vp9", "-crf", "32", "-b:v", "0", "-row-mt", "1", "-c:a", "libopus", "-b:a", "160k", file], { stdio: "inherit" });
if (e.status) { console.error("ffmpeg failed"); process.exit(1); }
writeFileSync(join(OUT, `${NAME}.json`), JSON.stringify({ ...take, frames: list.length, fps: list.length / (b - a) }, null, 1));
if (!process.argv.includes("--keep")) rmSync(rec, { recursive: true, force: true });
console.log(`${file}: ${list.length} frames (${(list.length / (b - a)).toFixed(1)} fps captured)`);
