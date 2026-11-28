// prof.mjs (from layers.mjs): a 25 us CPU profile of a cold local play's lead; the samples inside the premount's mount
// (stack through comicIntro.mount) by self function and by the variant's callee. node prof.mjs <url> <userId> <actor> <variant>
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
  await send("Profiler.enable"); await send("Profiler.setSamplingInterval", { interval: 25 });
  await send("Profiler.start");
  const start = await ev(`(async () => {
    const B = '/modules/moinens-talking-heads/scripts/spectacle/';
    const [P, S, D, A] = await Promise.all(['player.mjs', 'show-state.mjs', 'intro-data.mjs', 'adapter.mjs'].map(f => import(B + f)));
    const doc = await fromUuid(${JSON.stringify(ACTOR)}), { token, actor } = A.docsOf(doc), t = token ?? actor;
    const payload = D.introPayload(A.recordOf(t), A.introOf(t), A.ownIntroOf(t), ${JSON.stringify(VAR)});
    const len = game.settings.get('moinens-talking-heads', 'introLength');
    const { show } = S.startShow(null, { kind: 'intro', payload, tableMs: S.clampLength('intro', len) }, { now: P.tableNow(), lead: S.clampLead(game.settings.get('moinens-talking-heads', 'spectacleLead')), newId: () => 'pv16pr' });
    P.lookOf('intro')?.prepare?.(show.payload, { warm: P.warm, startPage: P.toPage(show.at), letters: P.letters(), showId: show.id, tableMs: show.tableMs, reduced: P.seatReduced() })?.catch?.(() => {});
    P.playLocal(show);
    return { startIn: P.toPage(show.at) - performance.now() };
  })()`);
  await sleep(start.startIn + 100);
  const { profile } = await send("Profiler.stop");
  const byId = new Map(profile.nodes.map((n) => [n.id, n])), parent = new Map();
  for (const n of profile.nodes) for (const c of n.children ?? []) parent.set(c, n.id);
  const stackOf = (id) => { const s = []; for (let x = id; x != null; x = parent.get(x)) s.push(byId.get(x).callFrame); return s; };
  const self = new Map(), callee = new Map(); let tot = 0;
  for (let i = 0; i < profile.samples.length; i++) {
    const st = stackOf(profile.samples[i]), dt = (profile.timeDeltas[i + 1] ?? 0) / 1000;
    const mi = st.findIndex((f) => f.functionName === "mountIntro");
    if (mi < 0) continue;
    tot += dt;
    const f = st[0], k = `${f.functionName || "(anon)"} ${f.url.split("/").pop()}:${f.lineNumber + 1}`;
    self.set(k, (self.get(k) ?? 0) + dt);
    const vm = st.findIndex((x) => x.functionName === "mount" && /intro-v-/.test(x.url));
    const c = vm > 0 ? st[vm - 1] : st[mi - 1] ?? st[mi];
    const ck = vm > 0 ? `V.mount> ${c.functionName || "(anon)"} ${c.url.split("/").pop()}:${c.lineNumber + 1}` : `mountIntro> ${c.functionName || "(anon)"} ${c.url.split("/").pop()}:${c.lineNumber + 1}`;
    callee.set(ck, (callee.get(ck) ?? 0) + dt);
  }
  const top = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 28).map(([k, v]) => `${v.toFixed(2).padStart(6)} ${k}`);
  out.total = +tot.toFixed(2); out.self = top(self); out.callee = top(callee);
  await sleep(6000);
  await ev(`import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs').then(P => game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {})).catch(()=>0)`);
  console.log(JSON.stringify(out, null, 1));
} catch (e) { console.error("ERR", e.message); process.exitCode = 1; }
finally { try { await Promise.race([send("Browser.close"), sleep(3000)]); } catch {} await sleep(1500); try { chrome.kill(); } catch {} await sleep(500); try { rmSync(profile, { recursive: true, force: true }); } catch {} }
