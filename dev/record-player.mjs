// Record what a PLAYER sees: headless Chrome joins a lane as a user and screencasts the page for N seconds.
// Usage: node dev/record-player.mjs --url http://127.0.0.13:30001 --user <userId> --seconds 30 --out <dir> [--size 1600x900]
// Writes <out>/frames/*.jpg + frames.txt (ffmpeg concat with real durations) and <out>/ready.flag once recording runs.
// --actions <file.json>: timed steps during the recording, [{t: seconds, eval?: "js", move?: [x, y], click?: [x, y],
//   button?: "left"|"right", drag?: {from: [x, y], to: [x, y], ms}}] (eval runs in the page; move / click / drag are real
//   CDP mouse input). move / click / drag may also be a JS expression string evaluated in the page to that value (for
//   positions that depend on the layout). Steps run in order.
// --after <file>: the action clock starts when that file exists (e.g. another recorder's ready.flag), so two
//   recorders' steps share one timeline.
// --slow <rate>: slow motion for all CSS / Web Animations (see below).
// An action step may carry save: "<name>": its eval result is written in full to <out>/<name>.json (measurements).
// --net fast4g: DevTools-like "Fast 4G" throttling for the player (9 Mbit/s down, 1.5 Mbit/s up, 165 ms latency),
//   applied after login, before the recording starts. --net rtt150: 150 ms round trip (75 ms each way), no bandwidth cap
//   (the spectacle lead measurement, plan dev/vs-screen-plan.md §7 phase 1); every run has a fresh profile = a cold cache.
// Also writes <out>/frames.json: [{f, t}] with each screencast frame's system-clock timestamp (s), for timing checks
//   across two recorders on one machine (the spectacle start sync).
// Encode: ffmpeg -f concat -safe 0 -i frames.txt -vf fps=30 -c:v libvpx-vp9 -crf 32 -b:v 0 out.webm
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const URL0 = arg("url", "http://127.0.0.13:30001");
const USER = arg("user");
const SECONDS = Number(arg("seconds", 30));
const OUT = arg("out");
const [W, H] = arg("size", "1600x900").split("x").map(Number);
const PORT = 9300 + Math.floor(Math.random() * 400);
const CHROME = process.env.PVFX_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
if (!USER || !OUT) { console.error("need --user and --out"); process.exit(2); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = join(tmpdir(), `mth-rec-${PORT}`);
const chrome = spawn(CHROME, [`--headless=new`, `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`,
  "--hide-scrollbars", "--mute-audio", "--no-first-run", "--no-default-browser-check", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "about:blank"], { stdio: "ignore" });

let ws, nextId = 1; const pending = new Map(); const listeners = [];
const send = (method, params = {}) => new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; };

try {
  let target;
  for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch {} }
  if (!target) throw new Error("chrome did not start");
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); } else for (const l of listeners) l(m); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${URL0}/join` }); await sleep(2500);
  const joined = await evaluate(`fetch('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',userid:${JSON.stringify(USER)},password:''})}).then(r=>r.json()).then(j=>j.status)`);
  if (joined !== "success") throw new Error(`join: ${joined}`);
  await send("Page.navigate", { url: `${URL0}/game` });
  let ready = false;
  for (let i = 0; i < 90 && !ready; i++) { await sleep(1000); try { ready = await evaluate("!!(window.game?.ready && window.canvas?.ready)"); } catch {} }
  if (!ready) throw new Error("game not ready");
  await sleep(2500);
  // a clean player screen: close every window (a player without a character gets the user config popup) and toasts
  await evaluate(`(async () => {
    for (const a of [...foundry.applications.instances.values()]) { try { if (a.rendered && a.hasFrame) await a.close(); /* framed windows only: never the UI (controls, sidebar, hotbar) */ } catch {} }
    for (const a of Object.values(ui.windows ?? {})) { try { await a.close(); } catch {} }
    for (const el of document.querySelectorAll('body *')) {
      if (el.childElementCount < 8 && /end-of-session review/i.test(el.textContent ?? '')) {
        let p = el; while (p.parentElement && getComputedStyle(p).position !== 'fixed' && getComputedStyle(p).position !== 'absolute') p = p.parentElement;
        p.style.display = 'none';
      }
    }
    return true; })()`);
  await sleep(800);
  const dir = join(OUT, "frames"); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
  const frames = [];
  listeners.push((m) => {
    if (m.method !== "Page.screencastFrame") return;
    const { data, metadata, sessionId } = m.params;
    const f = `f${String(frames.length).padStart(5, "0")}.jpg`;
    writeFileSync(join(dir, f), Buffer.from(data, "base64"));
    frames.push({ f, t: metadata.timestamp });
    send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  // --slow <rate>: every CSS / Web Animation runs at this rate (CDP Animation.setPlaybackRate), so a loaded machine's
  // sparse screencast frames still show the in-between positions of short moves
  if (arg("net", "") === "fast4g") {
    await send("Network.enable");
    await send("Network.emulateNetworkConditions", { offline: false, latency: 165, downloadThroughput: 9e6 / 8, uploadThroughput: 1.5e6 / 8 });
    console.log("network: fast4g");
  }
  if (arg("net", "") === "rtt150") {
    await send("Network.enable");
    await send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: -1, uploadThroughput: -1 });
    console.log("network: rtt150");
  }
  const slow = Number(arg("slow", "1"));
  if (slow !== 1) { await send("Animation.enable"); await send("Animation.setPlaybackRate", { playbackRate: slow }); }
  await send("Page.startScreencast", { format: "jpeg", quality: 88, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const t0 = Date.now() / 1000;
  writeFileSync(join(OUT, "ready.flag"), String(Date.now()));
  console.log(`recording ${SECONDS}s as ${USER}`);
  // --sweep a,b : between second a and b the mouse wanders slowly over the lower half (a drawn dot stands for it,
  // headless screencasts have no cursor) so the depth parallax turn toward the pointer is visible
  const sweep = arg("sweep", "");
  const actionsFile = arg("actions", "");
  const cursorDot = `(() => { if (document.getElementById('rec-cursor')) return true; const d = document.createElement('div'); d.id = 'rec-cursor';
      Object.assign(d.style, {position:'fixed', width:'18px', height:'18px', margin:'-9px 0 0 -9px', borderRadius:'50%', background:'rgb(255 255 255 / .85)', boxShadow:'0 0 0 2px #000', zIndex: 99999, pointerEvents:'none', left:'-50px', top:'-50px'});
      document.body.append(d); addEventListener('pointermove', (e) => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; }, true); return true; })()`;
  if (actionsFile) {
    const { readFileSync } = await import("node:fs");
    const steps = JSON.parse(readFileSync(actionsFile, "utf8"));
    await evaluate(cursorDot);
    const after = arg("after", "");
    if (after) { const { existsSync } = await import("node:fs"); while (!existsSync(after)) await sleep(100); }
    const tStart = Date.now();
    const mouse = (type, x, y, extra = {}) => send("Input.dispatchMouseEvent", { type, x, y, ...extra }).catch((e) => console.warn("mouse", e.message));
    for (const st of steps) {
      await sleep(Math.max(0, st.t * 1000 - (Date.now() - tStart)));
      if (st.eval) {
        try {
          const v = await evaluate(st.eval);
          console.log("eval", JSON.stringify(v)?.slice(0, 200));
          if (st.save) writeFileSync(join(OUT, `${st.save}.json`), JSON.stringify(v, null, 1));
        } catch (e) { console.warn("eval failed", e.message); }
      }
      const val = async (v) => (typeof v === "string" ? evaluate(v).catch((e) => { console.warn("value", e.message); return null; }) : v);
      const move = await val(st.move), click = await val(st.click), drag = await val(st.drag);
      if (move) await mouse("mouseMoved", move[0], move[1]);
      if (click) {
        const button = st.button ?? "left";
        await mouse("mouseMoved", click[0], click[1]); await sleep(60);
        await mouse("mousePressed", click[0], click[1], { button, buttons: button === "right" ? 2 : 1, clickCount: 1 });
        await sleep(60);
        await mouse("mouseReleased", click[0], click[1], { button, buttons: 0, clickCount: 1 });
      }
      if (drag) {
        const { from, to, ms = 1500, button = "left" } = drag;
        await mouse("mouseMoved", from[0], from[1]); await sleep(80);
        await mouse("mousePressed", from[0], from[1], { button, buttons: 1, clickCount: 1 });
        const t1 = Date.now();
        while (Date.now() - t1 < ms) {
          const u = (Date.now() - t1) / ms, e = u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
          await mouse("mouseMoved", from[0] + (to[0] - from[0]) * e, from[1] + (to[1] - from[1]) * e, { button, buttons: 1 });
          await sleep(16);
        }
        await mouse("mouseMoved", to[0], to[1], { button, buttons: 1 });
        await sleep(250); // hold a moment before letting go
        await mouse("mouseReleased", to[0], to[1], { button, buttons: 0, clickCount: 1 });
      }
    }
    await sleep(Math.max(0, SECONDS * 1000 - (Date.now() - tStart)));
  } else if (sweep) {
    const [a, b] = sweep.split(",").map(Number);
    await evaluate(`(() => { const d = document.createElement('div'); d.id = 'rec-cursor';
      Object.assign(d.style, {position:'fixed', width:'18px', height:'18px', margin:'-9px 0 0 -9px', borderRadius:'50%', background:'rgb(255 255 255 / .85)', boxShadow:'0 0 0 2px #000', zIndex: 99999, pointerEvents:'none', left:'-50px', top:'-50px'});
      document.body.append(d); addEventListener('pointermove', (e) => { d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px'; }); return true; })()`);
    await sleep(a * 1000);
    const t1 = Date.now(), dur = (b - a) * 1000;
    while (Date.now() - t1 < dur) {
      const u = (Date.now() - t1) / dur;
      const x = W * (0.22 + 0.56 * (0.5 - 0.5 * Math.cos(u * Math.PI * 2))), y = H * (0.6 + 0.1 * Math.sin(u * Math.PI * 6));
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }).catch(() => {});
      await sleep(33);
    }
    await sleep(Math.max(0, SECONDS * 1000 - b * 1000));
  } else await sleep(SECONDS * 1000);
  await send("Page.stopScreencast");
  const end = Date.now() / 1000;
  const lines = [];
  frames.forEach((fr, i) => { const next = frames[i + 1]?.t ?? end; lines.push(`file 'frames/${fr.f}'`, `duration ${Math.max(0.001, next - fr.t).toFixed(4)}`); });
  if (frames.length) lines.push(`file 'frames/${frames.at(-1).f}'`);
  writeFileSync(join(OUT, "frames.txt"), lines.join("\n") + "\n");
  writeFileSync(join(OUT, "frames.json"), JSON.stringify(frames));
  console.log(`frames ${frames.length} over ${(end - t0).toFixed(1)}s`);
} catch (e) { console.error("FAILED", e.message); process.exitCode = 1; }
finally {
  try { ws?.close(); } catch {}
  chrome.kill();
  // the throwaway profile (100-250 MB each) must not pile up in the temp folder: it filled the disk on 2026-11-24
  await sleep(1500); try { rmSync(profile, { recursive: true, force: true }); } catch {}
}
