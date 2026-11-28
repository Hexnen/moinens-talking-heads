// Offline render of the logo intro (no Foundry): a tiny static server over the Foundry Data folder, headless Chrome on
// dev/logo-intro/render.html, the real renderer drawn at exact times (30 fps), the frames encoded to VP9 and muxed with
// the soundtrack. For looking at the picture frame by frame and at the mix against it; the live check is record-logo.mjs.
// Usage: node dev/render-logo.mjs --out <dir> [--size 1600x900] [--fps 30] [--from 0] [--to 10] [--logo /systems/..png]
//          [--times 1.8,5.52,7.1] (stills only, PNG) [--sheet] (a contact sheet of the clip) [--audio <file>] [--name logo-intro]
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdirSync, writeFileSync, rmSync, createReadStream, statSync, existsSync } from "node:fs";
import { join, resolve, extname, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const HERE = dirname(fileURLToPath(import.meta.url));
const DATA = resolve(HERE, "../../..");
const OUT = resolve(arg("out", join(HERE, "videos/logo-intro")));
const [W, H] = arg("size", "1600x900").split("x").map(Number);
const FPS = Number(arg("fps", 30)), FROM = Number(arg("from", 0)), TO = Number(arg("to", 23));
const NAME = arg("name", "logo-intro"), LOGO = arg("logo", "");
const TIMES = arg("times", "").split(",").filter(Boolean).map(Number);
const AUDIO = arg("audio", join(HERE, "../assets/sounds/logo-intro/logo-intro.ogg"));
const CHROME = process.env.PVFX_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript", ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".ogg": "audio/ogg", ".webm": "audio/webm", ".json": "application/json" };
const server = createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const f = resolve(DATA, "." + p);
  if (!f.startsWith(DATA) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "Content-Type": TYPES[extname(f)] ?? "application/octet-stream", "Cache-Control": "no-store" });
  createReadStream(f).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const SPORT = server.address().port;

const PORT = 9300 + Math.floor(Math.random() * 400);
const profile = join(tmpdir(), `mth-logo-render-${PORT}`);
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`, "--hide-scrollbars", "--mute-audio",
  "--no-first-run", "--no-default-browser-check", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--use-angle=d3d11", "about:blank"], { stdio: "ignore" });
let ws, nextId = 1; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 1500)); return r.result.value; };
try {
  let target;
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch {} }
  if (!target) throw new Error("chrome did not start");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  const logs = [];
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } else if (m.method === "Runtime.exceptionThrown") logs.push(JSON.stringify(m.params.exceptionDetails).slice(0, 2000)); else if (m.method === "Runtime.consoleAPICalled") logs.push(m.params.args.map((a) => a.value ?? a.description).join(" ")); };
  await send("Runtime.enable"); await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `http://127.0.0.1:${SPORT}/modules/moinens-talking-heads/dev/logo-intro/render.html?w=${W}&h=${H}${LOGO ? `&logo=${encodeURIComponent(LOGO)}` : ""}` });
  let ok = false;
  for (let i = 0; i < 60 && !ok; i++) { await sleep(250); try { ok = await evaluate("window.__ready === true"); } catch {} }
  if (!ok) throw new Error("rig not ready: " + logs.join("\n"));
  console.log("rig", JSON.stringify(await evaluate("window.__info")));
  const shot = async (t, file) => { const url = await evaluate(`window.renderAt(${t})`); writeFileSync(file, Buffer.from(url.split(",")[1], "base64")); };
  if (TIMES.length) {
    for (const t of TIMES) await shot(t, join(OUT, `${NAME}-t${t.toFixed(2)}.png`));
    console.log("stills", TIMES.length);
  } else {
    const dir = join(OUT, `_frames-${NAME}`); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const n = Math.round((TO - FROM) * FPS);
    for (let i = 0; i < n; i++) await shot(FROM + i / FPS, join(dir, `f${String(i).padStart(5, "0")}.png`));
    const file = join(OUT, `${NAME}.webm`);
    const withAudio = existsSync(AUDIO) && !process.argv.includes("--mute");
    const a = ["-loglevel", "error", "-y", "-framerate", String(FPS), "-i", join(dir, "f%05d.png")];
    if (withAudio) a.push("-ss", String(FROM), "-t", String(TO - FROM), "-i", AUDIO);
    a.push("-c:v", "libvpx-vp9", "-crf", arg("crf", "28"), "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuv420p");
    if (withAudio) a.push("-c:a", "libopus", "-b:a", "160k", "-shortest");
    a.push(file);
    const r = spawnSync("ffmpeg", a, { stdio: "inherit" });
    if (r.status) throw new Error("ffmpeg");
    if (process.argv.includes("--sheet")) spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(dir, "f%05d.png"), "-vf", `select='not(mod(n\\,${Math.round(FPS / 3)}))',scale=320:-1,tile=6x5`, "-frames:v", "1", join(OUT, `${NAME}-sheet.png`)], { stdio: "inherit" });
    if (!process.argv.includes("--keep")) rmSync(dir, { recursive: true, force: true });
    console.log("clip", file, n, "frames", withAudio ? "+ audio" : "(no audio)");
  }
  if (logs.length) console.log("page:", logs.slice(0, 10).join("\n"));
} catch (e) { console.error("FAILED", e.message); process.exitCode = 1; }
finally {
  try { ws?.close(); } catch {}
  chrome.kill(); server.close();
  await sleep(1200); try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
