// lead v16: is the intro invisible during the lead? Fresh headful Chrome, GM seat, one local play (fixed show id); screen
// captures (CDP Page.captureScreenshot, png) at lead times before the show's 0 and one after it, each compared pixel by pixel
// (in the page, after the show) to the capture at -700 ms (before the premount). Prints per capture: requested time, time the
// capture returned, pixels that differ, max channel difference.
// node leadpix.mjs <url> <userId> <actorUuid> <variant> [--at -700,-250,-120,-60,-25,80] [--pre js]
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path"; import { tmpdir } from "node:os";
const [URL0, USER, ACTOR, VAR] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const AT = arg("at", "-700,-250,-120,-60,-25,80").split(",").map(Number);
const PORT = 9300 + Math.floor(Math.random() * 400), profile = join(tmpdir(), `mth-ly-${PORT}`);
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1600,987", "--window-position=0,0", "--no-first-run",
  "--no-default-browser-check", "--mute-audio", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, nid = 1; const pend = new Map(); 
const send = (method, params = {}) => new Promise((res, rej) => { const id = nid++; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
const out = { variant: VAR, shots: [] };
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
  const start = await ev(`(async () => {
    const B = '/modules/moinens-talking-heads/scripts/spectacle/';
    const [P, S, D, A] = await Promise.all(['player.mjs', 'show-state.mjs', 'intro-data.mjs', 'adapter.mjs'].map(f => import(B + f)));
    const doc = await fromUuid(${JSON.stringify(ACTOR)}), { token, actor } = A.docsOf(doc), t = token ?? actor;
    const payload = D.introPayload(A.recordOf(t), A.introOf(t), A.ownIntroOf(t), ${JSON.stringify(VAR)});
    const len = game.settings.get('moinens-talking-heads', 'introLength');
    const { show } = S.startShow(null, { kind: 'intro', payload, tableMs: S.clampLength('intro', len) }, { now: P.tableNow(), lead: S.clampLead(game.settings.get('moinens-talking-heads', 'spectacleLead')), newId: () => 'pv16px' });
    P.lookOf('intro')?.prepare?.(show.payload, { warm: P.warm, startPage: P.toPage(show.at), letters: P.letters(), showId: show.id, tableMs: show.tableMs, reduced: P.seatReduced() })?.catch?.(() => {});
    P.playLocal(show);
    return { startIn: P.toPage(show.at) - performance.now() };
  })()`);
  const t0 = Date.now() + start.startIn, caps = [];
  for (const at of AT) {
    await sleep(Math.max(0, t0 + at - Date.now()));
    const { data } = await send("Page.captureScreenshot", { format: "png" });
    caps.push({ at, got: Date.now() - t0, data });
  }
  await sleep(500);
  for (const c of caps) {
    c.diff = await ev(`(async () => {
      const img = async (u) => { const i = new Image(); i.src = u; await i.decode(); const cv = document.createElement('canvas'); cv.width = i.width; cv.height = i.height; const x = cv.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0); return x.getImageData(0, 0, i.width, i.height).data; };
      const a = await img('data:image/png;base64,${caps[0].data}'), b = await img('data:image/png;base64,${c.data}');
      let n = 0, mx = 0; for (let k = 0; k < a.length; k += 4) { const d = Math.max(Math.abs(a[k] - b[k]), Math.abs(a[k + 1] - b[k + 1]), Math.abs(a[k + 2] - b[k + 2])); if (d) { n++; if (d > mx) mx = d; } }
      return { px: n, max: mx };
    })()`);
    out.shots.push({ at: c.at, got: c.got, ...c.diff });
  }
  await sleep(6000);
  await ev(`import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs').then(P => game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {})).catch(()=>0)`);
  console.log(JSON.stringify(out, null, 1));
} catch (e) { console.error("ERR", e.message); process.exitCode = 1; }
finally { try { await Promise.race([send("Browser.close"), sleep(3000)]); } catch {} await sleep(1500); try { chrome.kill(); } catch {} await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
