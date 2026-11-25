// Stage frame-time measurement (wave-1 stage fixes: probe decode, depth-loop layout reads, empty-stage pointer wakes).
// Runs IN the GM page of a real, visible browser window (a hidden page does not tick rAF). Driven by a CDP script or by
// hand from the console:
//   const P = await import("/modules/moinens-talking-heads/dev/perf-stage.mjs?v=1");
//   window.__r = null; P.run("cold").then((r) => (window.__r = r));
// Scenarios (run(name, opts)):
//   cold    fresh page: show N depth actors at once, sample 4 s (the probe decodes land here)
//   steady  N depth busts on stage, `seconds` with Foundry's chat timestamp update forced every `every` ms (the layout it
//           dirties is what a layout read inside the depth rAF has to pay), depth.draw() CPU wrapped
//   empty   empty stage, a synthetic pointer moving every frame for `seconds`: depth frame() calls counted
//   swap    N busts standing: switch each to another expression (not preloaded), sample until all are done
// Every scenario returns rAF intervals (p50/p95/p99/max, drops over 9 ms at 165 Hz) and the long animation frames
// (> 9 ms) with their top script.
const MOD = "/modules/moinens-talking-heads";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
export const stats = (a, drop = 9) => ({ n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), p99: q(a, 0.99), max: a.length ? +Math.max(...a).toFixed(2) : null, drops: a.filter((x) => x > drop).length });

const api = () => game.modules.get("moinens-talking-heads").api;
async function stage() { return (await import(`${MOD}/scripts/stage.mjs`)).stageDebug(); }

/** Actors whose default expression has a depth map (the stage draws them in WebGL). */
export async function depthActors(n = 5) {
  const { artOf } = await import(`${MOD}/scripts/expr/expressions.mjs`);
  const { listExpressions } = await import(`${MOD}/scripts/expr/art.mjs`);
  const out = [];
  for (const a of game.actors) {
    const xs = listExpressions(artOf(a));
    const def = xs.find((x) => x.isDefault) ?? xs[0];
    if (def?.depth) out.push({ actor: a, xs });
    if (out.length >= n) break;
  }
  return out;
}

function sampler() {
  const raf = [], loafs = [];
  let last = 0, stop = false;
  const loop = (t) => { if (stop) return; if (last) raf.push(t - last); last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  let po = null;
  try {
    const take = (list) => {
      for (const e of list) {
        if (e.duration < 9) continue;
        const s = [...(e.scripts ?? [])].sort((a, b) => b.duration - a.duration)[0];
        loafs.push({ ms: +e.duration.toFixed(1), block: +(e.blockingDuration ?? 0).toFixed(1), layout: +((e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0)).toFixed(1),
          script: s ? `${s.invoker ?? ""} ${String(s.sourceURL ?? "").split("/").pop()}:${s.sourceFunctionName ?? ""} ${s.duration.toFixed(1)}ms forced ${(s.forcedStyleAndLayoutDuration ?? 0).toFixed(1)}` : "" });
      }
    };
    po = new PerformanceObserver((l) => take(l.getEntries()));
    po.observe({ type: "long-animation-frame", buffered: false });
    po.take = take;
  } catch { /* no LoAF */ }
  return { done: () => { stop = true; if (po) { po.take(po.takeRecords()); po.disconnect(); } return { frame: stats(raf), loafs: loafs.sort((a, b) => b.ms - a.ms).slice(0, 8) }; } };
}

function wrap(obj, name, into) {
  const orig = obj[name];
  obj[name] = function (...a) { const t0 = performance.now(); try { return orig.apply(this, a); } finally { into.push(performance.now() - t0); } };
  return () => { obj[name] = orig; };
}

async function clearStage() { await api().clear(); await sleep(1200); }

export async function run(name, { n = 5, seconds = 20, every = 1000 } = {}) {
  const S = await stage();
  const info = { scenario: name, hz: null, depth: S.depth?.constructor?.name ?? null };
  // display rate over 1 s
  { let c = 0; const t0 = performance.now(); await new Promise((r) => { const f = () => { c++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(); }; requestAnimationFrame(f); }); info.hz = c; }
  if (name === "cold" || name === "warm") {
    await clearStage();
    const list = await depthActors(n);
    const sm = sampler();
    await Promise.all(list.map(({ actor }) => api().show(actor)));
    await sleep(4000);
    return { ...info, busts: list.length, ...sm.done() };
  }
  if (name === "steady") {
    if (!S.nodes.size) { for (const { actor } of await depthActors(n)) await api().show(actor); await sleep(5000); }
    const draw = [];
    const unwrap = S.depth ? wrap(S.depth, "draw", draw) : () => {};
    const timer = setInterval(() => ui.chat?.updateTimestamps?.(), every);
    const sm = sampler();
    await sleep(seconds * 1000);
    clearInterval(timer); unwrap();
    return { ...info, busts: S.nodes.size, messages: document.querySelectorAll(".chat-message[data-message-id]").length, draw: stats(draw, 4), ...sm.done() };
  }
  if (name === "empty") {
    await clearStage();
    const frames = [];
    const unwrap = S.depth ? wrap(S.depth, "frame", frames) : () => {};
    let stop = false;
    const r = document.getElementById("mth-stage").getBoundingClientRect();
    const move = (t) => { if (stop) return; window.dispatchEvent(new PointerEvent("pointermove", { clientX: r.left + r.width * (0.5 + 0.4 * Math.sin(t / 700)), clientY: r.top + r.height * 0.7, pointerId: 1, bubbles: true })); requestAnimationFrame(move); };
    const sm = sampler();
    requestAnimationFrame(move);
    await sleep(seconds * 1000);
    stop = true; unwrap();
    return { ...info, depthFrames: frames.length, depthFrameMs: +frames.reduce((a, b) => a + b, 0).toFixed(1), ...sm.done() };
  }
  if (name === "swap") {
    await clearStage();
    const list = await depthActors(n);
    const ids = [];
    for (const { actor } of list) ids.push((await api().show(actor)).id);
    await sleep(5000);
    const done = new Set();
    const h = Hooks.on("moinensTalkingHeads.look", (x) => { if (x.phase === "done") done.add(x.id); });
    const sm = sampler();
    for (let i = 0; i < list.length; i++) {
      const cur = api().getState().entries[ids[i]]?.emotion;
      const to = list[i].xs.find((x) => x.key !== cur && x.depth);
      if (to) api().setExpression(ids[i], to.key).catch(() => {}); else done.add(ids[i]);
    }
    const t0 = performance.now();
    while (done.size < ids.length && performance.now() - t0 < 15000) await sleep(100);
    await sleep(600);
    Hooks.off("moinensTalkingHeads.look", h);
    return { ...info, busts: ids.length, swapped: done.size, ...sm.done() };
  }
  throw new Error(`unknown scenario ${name}`);
}
