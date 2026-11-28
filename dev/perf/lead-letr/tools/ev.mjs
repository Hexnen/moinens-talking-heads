// node ev.mjs <url> <userId> <jsfile> [--pre "js"] [--settle ms] [--headful]  -> prints JSON of the async body's return
import { spawn } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { join } from "node:path"; import { tmpdir } from "node:os";
const [URL0, USER, JSF] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const PORT = 9300 + Math.floor(Math.random() * 400), profile = join(tmpdir(), `mth-ev-${PORT}`);
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const chrome = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1600,987", "--window-position=0,0", "--no-first-run", "--no-default-browser-check", "--mute-audio",
  "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", ...(process.argv.includes("--headful") ? [] : ["--headless=new"]), "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, nid = 1; const pend = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const id = nid++; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 800)); return r.result.value; };
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === "page"); } catch {} }
  ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: `${URL0}/join` }); await sleep(2500);
  const j = await ev(`fetch('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',userid:${JSON.stringify(USER)},password:''})}).then(r=>r.json()).then(j=>j.status)`);
  if (j !== "success") throw new Error("join " + j);
  if (arg("pre")) await ev(arg("pre"));
  await send("Page.navigate", { url: `${URL0}/game` });
  let ok = false; for (let i = 0; i < 90 && !ok; i++) { await sleep(1000); try { ok = await ev("!!(window.game?.ready && window.canvas?.ready)"); } catch {} }
  if (!ok) throw new Error("not ready");
  await sleep(Number(arg("settle", 3000)));
  console.log(JSON.stringify(await ev(`(async () => { ${readFileSync(JSF, "utf8")} })()`), null, 1));
} catch (e) { console.error("ERR", e.message); process.exitCode = 1; }
finally { try { await Promise.race([send("Browser.close"), sleep(3000)]); } catch {} await sleep(1500); try { chrome.kill(); } catch {} await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
