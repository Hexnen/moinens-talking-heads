// Intro perf driver (v7): for each variant a FRESH visible Chrome (new profile = a cold browser: no cached fonts, shaders,
// decoded images), joins a lane as a user, waits for the game, then plays the intro `--runs` times (run 1 = cold, the
// rest warm) through dev/perf-intro.mjs and writes <out>/<variant>.json. --trace: a Chrome performance trace of the cold
// run, summarised per long frame (the renderer / GPU / compositor events inside each frame over 9 ms, by name).
// Usage: node dev/perf-intro-run.mjs --url http://127.0.0.11:30001 --user <userId> --actor Actor.xxx --out <dir>
//          [--variants cut-in,drop,smash,page] [--runs 3] [--trace] [--trace-run 0] [--restart] [--settle 12000] [--size 1600x900]
// logo-v3 copy (dev/perf/logo-v3/tools/run.mjs): --fullscreen (Chrome --start-fullscreen, for 2560x1440 on the 2560x1440
// screen), --gpu (perf-logo's GPU timer query), --full-trace <file> (keep the raw trace outside the repo), --actor optional.
// The world settings (introLength, framePacing) are the caller's business (set before, restore after).
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { summarise } from "../../../perf-trace.mjs";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const has = (k) => process.argv.includes(`--${k}`);
const URL0 = arg("url", "http://127.0.0.11:30001"), USER = arg("user"), ACTOR = arg("actor"), OUT = arg("out");
const VARIANTS = arg("variants", "cut-in,drop,smash,page").split(","), RUNS = Number(arg("runs", 3)), TRACE = has("trace");
const [W, H] = arg("size", "1600x900").split("x").map(Number);
// JS run in the page after ready, before the runs (A/B switches); framePacing is a CLIENT setting: set it in every profile
const EXTRA = arg("eval", "game.settings.set('moinen-maps', 'framePacing', 'display').then(() => game.settings.get('moinen-maps', 'framePacing'))");
const RESTART = has("restart");                         // cold = a browser RESTART on a profile that played this intro before
const TRACE_RUN = Number(arg("trace-run", 0));          // which run of the session --trace records (0 = the cold one)
const HERE = has("here");                               // v9: the show on this seat only (a player seat: perf-intro playHere)
const KEEP_PROFILE = arg("profile", null);              // v9: run in this profile dir and keep it (a browser restart = run again)
const PRE = arg("pre", null);                           // v9: JS on the join page before the game loads (localStorage A/B switches)
const PAGE = arg("module", "perf-intro.mjs");               // the page-side module (dev/perf-logo.mjs for the logo intro)
const CHROME = process.env.PVFX_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
if (!USER || !OUT) { console.error("need --user, --actor and --out"); process.exit(2); }
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function session(variant, { profile = null, runs = RUNS, keep = false, trace = TRACE } = {}) {
  const PORT = 9300 + Math.floor(Math.random() * 400);
  profile ??= join(tmpdir(), `mth-perf-${PORT}`);
  const chrome = spawn(CHROME, [`--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, `--window-size=${W},${H + 87}`, "--window-position=0,0",
    "--no-first-run", "--no-default-browser-check", "--mute-audio", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding",
    "--disable-background-timer-throttling", "--new-window", ...(has("fullscreen") ? ["--start-fullscreen"] : []), "about:blank"], { stdio: "ignore" });
  let ws, nextId = 1; const pending = new Map(); const events = []; let traceDone = null;
  const send = (method, params = {}) => new Promise((res, rej) => { const id = nextId++; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })); });
  const evaluate = async (expr) => { const r = await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600)); return r.result.value; };
  try {
    let target;
    for (let i = 0; i < 40 && !target; i++) { await sleep(250); try { target = (await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json()).find((t) => t.type === "page"); } catch {} }
    if (!target) throw new Error("chrome did not start");
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
    ws.onmessage = (ev) => {
      const m = JSON.parse(ev.data);
      if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
      else if (m.method === "Tracing.dataCollected") events.push(...m.params.value);
      else if (m.method === "Tracing.tracingComplete") traceDone?.();
    };
    await send("Page.enable"); await send("Runtime.enable");
    await send("Page.navigate", { url: `${URL0}/join` }); await sleep(2500);
    const joined = await evaluate(`fetch('/join',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'join',userid:${JSON.stringify(USER)},password:''})}).then(r=>r.json()).then(j=>j.status)`);
    if (joined !== "success") throw new Error(`join: ${joined}`);
    if (PRE) console.log("pre", await evaluate(PRE));     // v9: on the join page (same origin): e.g. localStorage switches read at load
    await send("Page.navigate", { url: `${URL0}/game` });
    let ready = false;
    for (let i = 0; i < 90 && !ready; i++) { await sleep(1000); try { ready = await evaluate("!!(window.game?.ready && window.canvas?.ready)"); } catch {} }
    if (!ready) throw new Error("game not ready");
    // the load settles (as a player at the table; moinen-maps links its scene shaders in the background after a load)
    await sleep(Number(arg("settle", 12000)));
    await evaluate(`(async () => { for (const a of [...foundry.applications.instances.values()]) { try { if (a.rendered && a.hasFrame) await a.close(); } catch {} } return true; })()`);
    // --gesture: one real click first (Foundry makes its AudioContext on the first gesture: the show's sound is then measured too)
    if (has("gesture")) { for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x: 6, y: Math.round(H / 2), button: "left", clickCount: 1 }); await sleep(1500); }
    if (EXTRA) console.log("eval", await evaluate(EXTRA));
    await evaluate(`import("/modules/moinens-talking-heads/dev/${PAGE}?v=${Date.now()}").then((m) => { window.__P = m; return true; })`);
    const info = await evaluate(`({ w: innerWidth, h: innerHeight, dpr: devicePixelRatio, pacing: game.modules.get("moinen-maps")?.active ? game.settings.get("moinen-maps", "framePacing") : null, len: game.settings.get("moinens-talking-heads", "introLength") })`);
    const out = { variant, info, runs: [] };
    for (let k = 0; k < runs; k++) {
      const tr = trace && (k === TRACE_RUN || has("trace-all"));
      if (tr) await send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,blink,cc,gpu,v8,disabled-by-default-v8.gc,disabled-by-default-v8.cpu_profiler,viz,benchmark" + (arg("cats") ? "," + arg("cats") : ""), transferMode: "ReportEvents" });
      const r = await evaluate(`window.__P.run(${JSON.stringify(ACTOR)}, ${JSON.stringify(variant)}, { here: ${HERE}, gpu: ${has("gpu")} })`);
      if (tr) {
        const done = new Promise((res) => { traceDone = res; });
        await send("Tracing.end"); await done;
        r.trace = summarise(events, r);
        if (arg("full-trace")) writeFileSync(arg("full-trace"), JSON.stringify({ traceEvents: events }));
        // the raw events round each measured spike (show ms from perf-logo, aligned on the "mth-show-0" timeStamp): -40..+10 ms
        const show0 = events.find((e) => e.name === "TimeStamp" && (e.args?.data?.message === "mth-show-0" || e.args?.data?.name === "mth-show-0"))?.ts;
        if (show0 != null && r.spikes?.length) {
          const wins = r.spikes.map((s) => [show0 + (s.ms - 40) * 1000, show0 + (s.ms + 10) * 1000]);
          const keep = events.filter((e) => e.ph === "M" || wins.some(([a, b]) => e.ts <= b && e.ts + (e.dur ?? 0) >= a));
          writeFileSync(join(OUT, `spikes-run${k}.json`), JSON.stringify({ show0, spikes: r.spikes, traceEvents: keep }));
        }
        events.length = 0;
      }
      out.runs.push(r);
      console.log(variant, k ? "warm" : "cold", JSON.stringify(r.all), "spikes", JSON.stringify(r.spikes.slice(0, 5)));
      await sleep(2500);
    }
    writeFileSync(join(OUT, `${variant}.json`), JSON.stringify(out, null, 1));
    return out;
  } finally {
    try { await Promise.race([send("Browser.close"), sleep(3000)]); } catch {}   // a clean close: the disk caches are flushed
    await sleep(2500);
    try { ws?.close(); } catch {}
    try { chrome.kill(); } catch {}
    await sleep(800);
    if (!keep) try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

const all = [];
for (const v of VARIANTS) {
  try {
    if (RESTART) {
      // a profile that has played this intro once (its disk caches: shaders, fonts, images), then a real browser restart
      const profile = join(tmpdir(), `mth-perf-restart-${Date.now()}`);
      await session(v, { profile, runs: 1, keep: true, trace: false });
      all.push(await session(v, { profile }));
    } else if (KEEP_PROFILE) all.push(await session(v, { profile: KEEP_PROFILE, keep: true }));
    else all.push(await session(v));
  } catch (e) { console.error(v, e.message); all.push({ variant: v, error: e.message }); }
}
writeFileSync(join(OUT, "summary.json"), JSON.stringify(all.map((o) => ({ variant: o.variant, error: o.error, runs: o.runs?.map((r, k) => ({ run: k ? "warm" : "cold", all: r.all, clash: r.phases?.clash, top: r.spikes?.slice(0, 4), trace: r.trace?.slice(0, 4) })) })), null, 1));
console.log("done");
