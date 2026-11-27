// Workshop fit measurement driver: headless Chrome via CDP on lane 1 (GM "claude"), outside requests refused.
// node wsfit.mjs --tag before --sizes 1920x1080,2560x1440,1280x720 [--states a,b] [--shots]
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const URL0 = "http://127.0.0.11:30001";
const TAG = arg("tag", "x");
const SIZES = arg("sizes", "1920x1080,2560x1440,1280x720").split(",");
const ONLY = arg("states", "");
const OUT = process.env.WSOUT ?? "C:/Users/santa/AppData/Local/FoundryVTT/Data/modules/moinens-talking-heads/dev/screenshots/workshop-fit";
const BEFORE = process.argv.includes("--before");
const ORIG = process.env.WSORIG ?? "";  // a folder with the original workshop.mjs + module.css (for --before)
const OVERRIDE = { "/moinens-talking-heads/scripts/expr/workshop.mjs": [`${ORIG}/workshop.mjs`, "text/javascript"], "/moinens-talking-heads/styles/module.css": [`${ORIG}/module.css`, "text/css"] };
const SHOTS = !process.argv.includes("--noshots");
mkdirSync(OUT, { recursive: true });
const CHROME = "C:/Program Files/Google/Chrome/Application/chrome.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAGE = String.raw`
window.__ws = {
  async closeAll() { for (const a of [...foundry.applications.instances.values()]) { try { if (a.rendered && a.hasFrame) await a.close({ animate: false }); } catch {} } await new Promise(r => setTimeout(r, 300)); },
  actor(name) { return game.actors.find(a => a.name === name) ?? game.actors.find(a => a.name.startsWith(name)); },
  measureWs(app) {
    const el = app.element, body = el.querySelector(".mth-ws-body"), bar = el.querySelector(".mth-ws-bar");
    const r = el.getBoundingClientRect(), br = bar?.getBoundingClientRect();
    const last = body.lastElementChild.getBoundingClientRect();
    const content = Math.ceil(last.bottom - body.getBoundingClientRect().top + body.scrollTop);
    return { win: [Math.round(r.width), Math.round(r.height)], top: Math.round(r.top), view: body.clientHeight, content, scroll: Math.max(0, body.scrollHeight - body.clientHeight),
      barH: Math.round(br?.height ?? 0), onScreen: r.top >= 0 && r.bottom <= innerHeight + 1, bodyW: body.clientWidth };
  },
  async open(name, setup = {}) {
    await this.closeAll();
    const a = this.actor(name);
    if (!a) return { error: "no actor " + name };
    const mod = await import("/modules/moinens-talking-heads/scripts/expr/workshop.mjs");
    const C = mod.ExpressionWorkshop;
    if (!C.__orig) { C.__orig = C.prototype._prepareContext; C.prototype._prepareContext = async function (...x) { const c = await C.__orig.apply(this, x); try { window.__mut?.(this, c); } catch (e) { console.error(e); } return c; }; }
    window.__mut = (app, c) => {
      if (setup.more) app.moreOpen = true;
      if (setup.eyesOpen) app.eyesOpen ??= true;
      if (setup.errors) {
        c.strip.error = { code: "api", text: "test: dostawca nie odpowiedział (502)" }; c.strip.status = "failed";
        c.pose.error = { code: "moderation", text: "test: odmowa moderacji" }; c.pose.status = "refused";
      }
      if (setup.crop) { c.strip.raw = c.strip.img || c.src; }
    };
    const app = game.modules.get("moinens-talking-heads").api.openWorkshop(a, setup.focus ? { focus: setup.focus } : undefined);
    for (let i = 0; i < 40 && !app.rendered; i++) await new Promise(r => setTimeout(r, 200));
    await new Promise(r => setTimeout(r, 1500));
    if (setup.selectMissing) { app.element.querySelector("[data-action=selectMissing]")?.click(); await new Promise(r => setTimeout(r, 1500)); }
    if (setup.win) { app.setPosition({ width: setup.win[0], height: setup.win[1], left: 40, top: 20 }); await new Promise(r => setTimeout(r, 800)); }
    await new Promise(r => setTimeout(r, 1500));
    window.__app = app;
    return this.measureWs(app);
  },
  async other(kind) {
    await this.closeAll();
    let app;
    if (kind === "intro") {
      const m = await import("/modules/moinens-talking-heads/scripts/spectacle/intro-config.mjs");
      app = m.openIntroConfig(this.actor("Szara Wampirzyca"));
    } else {
      const cls = game.settings.menus.get("moinens-talking-heads.voiceConfig").type;
      app = new cls(); app.render({ force: true });
    }
    for (let i = 0; i < 40 && !app.rendered; i++) await new Promise(r => setTimeout(r, 200));
    await new Promise(r => setTimeout(r, 2000));
    window.__app = app;
    const el = app.element, wc = el.querySelector(".window-content"), r = el.getBoundingClientRect();
    return { win: [Math.round(r.width), Math.round(r.height)], top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight,
      scroll: Math.max(0, wc.scrollHeight - wc.clientHeight), clipped: r.bottom > innerHeight + 1 || r.top < 0 };
  },
  rect() { const r = window.__app.element.getBoundingClientRect(); return { x: Math.max(0, r.left), y: Math.max(0, r.top), width: Math.min(r.width, innerWidth), height: Math.min(r.height, innerHeight - Math.max(0, r.top)) }; },
  scrollBottom() { const b = window.__app.element.querySelector(".mth-ws-body"); if (b) b.scrollTop = b.scrollHeight; return b?.scrollTop ?? 0; }
};
true`;

const STATES = {
  full: ["Szara Wampirzyca", {}],
  "full-eyes": ["Szara Wampirzyca", { eyesOpen: true }],
  settings: ["Szara Wampirzyca", { more: true }],
  empty: ["Białowłosa", { selectMissing: true }],
  partial: ["Atom Eve", {}],
  errors: ["Kursk", { errors: true, selectMissing: true }],
  crop: ["Rudy", { crop: true }],
  "focus-eyes": ["Szara Wampirzyca", { focus: "eyes" }]
};

async function session(W, H) {
  const PORT = 9300 + Math.floor(Math.random() * 400);
  const profile = join(tmpdir(), `mth-wsfit-${PORT}`);
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H}`,
    "--no-first-run", "--no-default-browser-check", "--mute-audio", "--lang=pl", "about:blank"], { stdio: "ignore" });
  let ws, nextId = 1; const pending = new Map();
  const send = (method, params = {}) => new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
  const results = {};
  try {
    let target;
    for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch {} }
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    ws.onmessage = async (e) => {
      const m = JSON.parse(e.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
      else if (m.method === "Fetch.requestPaused") {
        const u = m.params.request.url;
        const local = u.startsWith(URL0) || u.startsWith("data:") || u.startsWith("blob:");
        const path = u.split("?")[0];
        const ov = BEFORE && Object.entries(OVERRIDE).find(([k]) => path.endsWith(k));
        if (ov) send("Fetch.fulfillRequest", { requestId: m.params.requestId, responseCode: 200, responseHeaders: [{ name: "Content-Type", value: ov[1][1] }], body: Buffer.from(readFileSync(ov[1][0])).toString("base64") }).catch(() => {});
        else if (local) send("Fetch.continueRequest", { requestId: m.params.requestId }).catch(() => {});
        else { console.log("BLOCKED", u.slice(0, 120)); send("Fetch.failRequest", { requestId: m.params.requestId, errorReason: "BlockedByClient" }).catch(() => {}); }
      }
    };
    await send("Page.enable"); await send("Runtime.enable");
    await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
    await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await send("Page.navigate", { url: `${URL0}/join` }); await sleep(3000);
    const users = await ev(`[...document.querySelectorAll('select[name=userid] option')].map(o => [o.value, o.textContent.trim()])`);
    const uid = users.find((u) => u[1] === "claude")?.[0];
    const joined = await ev(`fetch('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',userid:${JSON.stringify(uid)},password:''})}).then(r=>r.json()).then(j=>j.status)`);
    if (joined !== "success") throw new Error(`join: ${joined}`);
    await send("Page.navigate", { url: `${URL0}/game` });
    let ready = false;
    for (let i = 0; i < 120 && !ready; i++) { await sleep(1000); try { ready = await ev("!!(window.game?.ready)"); } catch {} }
    if (!ready) throw new Error("game not ready");
    await sleep(4000);
    if (await ev("game.i18n.lang") !== "pl") {
      await ev(`game.settings.set("core", "language", "pl").then(() => true)`);
      await send("Page.reload"); ready = false;
      for (let i = 0; i < 120 && !ready; i++) { await sleep(1000); try { ready = await ev("!!(window.game?.ready)"); } catch {} }
      await sleep(4000);
    }
    await sleep(4000);
    results.lang = await ev("game.i18n.lang");
    console.log("lang", results.lang);
    await ev(`(() => { const st = document.createElement("style"); st.textContent = "#notifications, .notifications, #ai-image-gen-toast, [class*=toast] { display: none !important; }"; document.head.append(st); return true; })()`);
    await ev(PAGE);
    const shot = async (name) => {
      if (!SHOTS) return;
      const clip = await ev("__ws.rect()");
      const r = await send("Page.captureScreenshot", { format: "jpeg", quality: 82, clip: { ...clip, scale: 1 } });
      writeFileSync(join(OUT, `${TAG}-${W}x${H}-${name}.jpg`), Buffer.from(r.data, "base64"));
    };
    const sizes = [[`${W}x${H}`, null]];
    if (W === 1920) sizes.push(["win760x640", [760, 640]]);
    for (const [label, win] of sizes) {
      for (const [st, [name, setup]] of Object.entries(STATES)) {
        if (ONLY && !ONLY.split(",").includes(st)) continue;
        try {
          const m = await ev(`__ws.open(${JSON.stringify(name)}, ${JSON.stringify({ ...setup, win })})`);
          results[`${label}/${st}`] = m;
          console.log(label, st, JSON.stringify(m));
          await shot(`${label === `${W}x${H}` ? "" : label + "-"}${st}`);
          if (m.scroll > 0) { await ev("__ws.scrollBottom()"); await sleep(300); await shot(`${label === `${W}x${H}` ? "" : label + "-"}${st}-bottom`); }
        } catch (e) { results[`${label}/${st}`] = { error: e.message }; console.log(label, st, "ERR", e.message); }
      }
    }
    if (!ONLY || ONLY.includes("other")) for (const k of ["intro", "voice"]) {
      try { const m = await ev(`__ws.other(${JSON.stringify(k)})`); results[`${W}x${H}/${k}`] = m; console.log(k, JSON.stringify(m)); await shot(k); }
      catch (e) { console.log(k, "ERR", e.message); }
    }
    await ev("__ws.closeAll()");
  } finally {
    try { await Promise.race([send("Browser.close"), sleep(3000)]); } catch {}
    await sleep(1500);
    try { ws?.close(); } catch {}
    try { chrome.kill(); } catch {}
    await sleep(800);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
  return results;
}

const all = {};
for (const s of SIZES) { const [W, H] = s.split("x").map(Number); try { Object.assign(all, await session(W, H)); } catch (e) { console.error(s, e.message); all[s] = { error: e.message }; } }
writeFileSync(join(OUT, `${TAG}-measure.json`), JSON.stringify(all, null, 1));
console.log("done");
