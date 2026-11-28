// lead v16: does a layer at opacity 0.001 change any screen pixel? Fresh headful Chrome, GM seat, loaded game. Captures the
// screen (CDP png) with Foundry's canvas ticker stopped (a still screen), then with a full-window test layer over it at opacity
// 0.001 (white, black and the intro's dim gradient, in turn), then without it again; counts pixels that differ from the first.
// node pix001.mjs <url> <userId>
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path"; import { tmpdir } from "node:os";
const [URL0, USER] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const AT = arg("at", "-700,-250,-120,-60,-25,80").split(",").map(Number);
const PORT = 9300 + Math.floor(Math.random() * 400), profile = join(tmpdir(), `mth-ly-${PORT}`);
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1600,987", "--window-position=0,0", "--no-first-run",
  "--no-default-browser-check", "--mute-audio", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, nid = 1; const pend = new Map(); 
const send = (method, params = {}) => new Promise((res, rej) => { const id = nid++; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
const out = { shots: [] };
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === "page"); } catch {} }
  ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  await send("Page.enable"); await send("Runtime.enable"); await send("DOM.enable");
  await send("Page.navigate", { url: `${URL0}/join` }); await sleep(2500);
  const j = await ev(`fetch('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',userid:${JSON.stringify(USER)},password:''})}).then(r=>r.json()).then(j=>j.status)`);
  if (j !== "success") throw new Error("join " + j);
  if (arg("pre")) await ev(arg("pre"));
  await send("Page.navigate", { url: `${URL0}/game` });
  let ok = false; for (let i = 0; i < 90 && !ok; i++) { await sleep(1000); try { ok = await ev("!!(window.game?.ready && window.canvas?.ready)"); } catch {} }
  if (!ok) throw new Error("not ready");
  await sleep(20000);
  await ev(`(canvas.app.ticker.stop(), true)`); await sleep(800);
  const cap = async () => (await send("Page.captureScreenshot", { format: "png" })).data;
  const base = await cap(), shots = [];
  for (const bg of ["#ffffff", "#000000", "radial-gradient(circle at 50% 45%, rgba(255,240,180,.9), rgba(0,0,0,.95) 70%)", "repeating-linear-gradient(45deg,#fff 0 3px,#000 3px 6px)"]) {
    for (const op of ["0.001", "0.003"]) {
      await ev(`(() => { const d = document.createElement('div'); d.id = 'pv16t'; d.style.cssText = 'position:fixed;inset:0;z-index:99999;pointer-events:none;opacity:${op};background:' + ${JSON.stringify(bg)}; document.body.append(d); return true; })()`);
      await sleep(400); const a = await cap();
      await ev(`(document.getElementById('pv16t')?.remove(), true)`); await sleep(400); const b = await cap();
      shots.push({ bg: bg.slice(0, 40), op, on: a, off: b });
    }
  }
  for (const s of shots) {
    const d = async (x) => ev(`(async () => {
      const img = async (u) => { const i = new Image(); i.src = u; await i.decode(); const cv = document.createElement('canvas'); cv.width = i.width; cv.height = i.height; const c = cv.getContext('2d', { willReadFrequently: true }); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data; };
      const a = await img('data:image/png;base64,${base}'), b = await img('data:image/png;base64,' + ${JSON.stringify("X")}.replace('X', window.__pv16 ?? ''));
      let n = 0, mx = 0; for (let k = 0; k < a.length; k += 4) { const e = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2])); if (e) { n++; if (e > mx) mx = e; } }
      return { px: n, max: mx, of: a.length / 4 };
    })()`);
    await ev(`(window.__pv16 = ${JSON.stringify(s.on)}, true)`); const on = await d();
    await ev(`(window.__pv16 = ${JSON.stringify(s.off)}, true)`); const off = await d();
    out.shots.push({ bg: s.bg, op: s.op, withLayer: on, after: off });
  }
  await ev(`(canvas.app.ticker.start(), delete window.__pv16, true)`);
  await sleep(500);
  await ev(`import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs').then(P => game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {})).catch(()=>0)`);
  console.log(JSON.stringify(out, null, 1));
} catch (e) { console.error("ERR", e.message); process.exitCode = 1; }
finally { try { await Promise.race([send("Browser.close"), sleep(3000)]); } catch {} await sleep(1500); try { chrome.kill(); } catch {} await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
