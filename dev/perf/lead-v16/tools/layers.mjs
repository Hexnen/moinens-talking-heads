// lead v16: which composited layers of an intro the GPU has to raster at the show's start. Fresh headful Chrome, GM seat, a
// local play (fixed show id); the layer tree (CDP LayerTree) just before the start and just after it: every layer under the
// intro root with its node's class, size, paint count, and its raster cost (LayerTree.makeSnapshot + profileSnapshot, the
// median of 5 replays, ms).
// node layers.mjs <url> <userId> <actorUuid> <variant> [--at -100,60] [--pre js]
import { spawn } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path"; import { tmpdir } from "node:os";
const [URL0, USER, ACTOR, VAR] = process.argv.slice(2);
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const AT = arg("at", "-100,60").split(",").map(Number);
const PORT = 9300 + Math.floor(Math.random() * 400), profile = join(tmpdir(), `mth-ly-${PORT}`);
const chrome = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, "--window-size=1600,987", "--window-position=0,0", "--no-first-run",
  "--no-default-browser-check", "--mute-audio", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", "--disable-background-timer-throttling", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws, nid = 1; const pend = new Map(); let layers = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const id = nid++; pend.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (e) => { const r = await send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
const out = { variant: VAR, shots: [] };
try {
  let t; for (let i = 0; i < 40 && !t; i++) { await sleep(250); try { t = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((x) => x.type === "page"); } catch {} }
  ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { const p = pend.get(d.id); pend.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } else if (d.method === "LayerTree.layerTreeDidChange" && d.params.layers) layers = new Map(d.params.layers.map((l) => [l.layerId, l])); };
  await send("Page.enable"); await send("Runtime.enable"); await send("DOM.enable");
  await send("Page.navigate", { url: `${URL0}/join` }); await sleep(2500);
  const j = await ev(`fetch('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',userid:${JSON.stringify(USER)},password:''})}).then(r=>r.json()).then(j=>j.status)`);
  if (j !== "success") throw new Error("join " + j);
  if (arg("pre")) await ev(arg("pre"));
  await send("Page.navigate", { url: `${URL0}/game` });
  let ok = false; for (let i = 0; i < 90 && !ok; i++) { await sleep(1000); try { ok = await ev("!!(window.game?.ready && window.canvas?.ready)"); } catch {} }
  if (!ok) throw new Error("not ready");
  await sleep(20000);
  await send("LayerTree.enable");
  const start = await ev(`(async () => {
    const B = '/modules/moinens-talking-heads/scripts/spectacle/';
    const [P, S, D, A] = await Promise.all(['player.mjs', 'show-state.mjs', 'intro-data.mjs', 'adapter.mjs'].map(f => import(B + f)));
    const doc = await fromUuid(${JSON.stringify(ACTOR)}), { token, actor } = A.docsOf(doc), t = token ?? actor;
    const payload = D.introPayload(A.recordOf(t), A.introOf(t), A.ownIntroOf(t), ${JSON.stringify(VAR)});
    const len = game.settings.get('moinens-talking-heads', 'introLength');
    const { show } = S.startShow(null, { kind: 'intro', payload, tableMs: S.clampLength('intro', len) }, { now: P.tableNow(), lead: S.clampLead(game.settings.get('moinens-talking-heads', 'spectacleLead')), newId: () => 'pv16ly' });
    P.lookOf('intro')?.prepare?.(show.payload, { warm: P.warm, startPage: P.toPage(show.at), letters: P.letters(), showId: show.id, tableMs: show.tableMs, reduced: P.seatReduced() })?.catch?.(() => {});
    P.playLocal(show);
    return { startIn: P.toPage(show.at) - performance.now() };
  })()`);
  const t0 = Date.now() + start.startIn;
  for (const at of AT) {
    await sleep(Math.max(0, t0 + at - Date.now()));
    const snap = [...layers.values()];
    const shot = { at, n: snap.length, layers: [] };
    for (const l of snap) {
      if (!l.backendNodeId || !l.drawsContent) continue;
      let cls = "?", inRoot = false;
      try {
        const { object } = await send("DOM.resolveNode", { backendNodeId: l.backendNodeId });
        const r = await send("Runtime.callFunctionOn", { objectId: object.objectId, functionDeclaration: "function(){ const e = this.nodeType === 1 ? this : this.parentElement; return [e?.tagName + '.' + (e?.getAttribute?.('class') ?? ''), !!e?.closest?.('.mth-spectacle'), e?.parentElement?.getAttribute?.('class') ?? '']; }", returnByValue: true });
        [cls, inRoot] = r.result.value; cls += ' < ' + r.result.value[2];
      } catch {}
      if (!inRoot) continue;
      let ms = null;
      try { const s = await send("LayerTree.makeSnapshot", { layerId: l.layerId }); const p = await send("LayerTree.profileSnapshot", { snapshotId: s.snapshotId, minRepeatCount: 5 }); const tot = p.timings.map((x) => x.reduce((a, b) => a + b, 0)).sort((a, b) => a - b); ms = +(tot[Math.floor(tot.length / 2)] * 1000).toFixed(2); await send("LayerTree.releaseSnapshot", { snapshotId: s.snapshotId }); } catch (e) { ms = String(e.message).slice(0, 40); }
      shot.layers.push({ id: l.layerId, cls: cls.slice(0, 110), w: Math.round(l.width), h: Math.round(l.height), paints: l.paintCount, ms });
    }
    shot.layers.sort((a, b) => (+b.ms || 0) - (+a.ms || 0));
    out.shots.push(shot);
  }
  await sleep(6000);
  await ev(`import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs').then(P => game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {})).catch(()=>0)`);
  console.log(JSON.stringify(out, null, 1));
} catch (e) { console.error("ERR", e.message); process.exitCode = 1; }
finally { try { await Promise.race([send("Browser.close"), sleep(3000)]); } catch {} await sleep(1500); try { chrome.kill(); } catch {} await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
