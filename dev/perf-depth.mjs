// Frame-time measurement of the depth canvas (plan phase 1b, criterion 3). Runs IN the GM page (Browser pane, tab
// fronted and visible: a hidden page does not tick rAF):
//   const P = await import("/modules/moinens-talking-heads/dev/perf-depth.mjs?v=1");
//   window.__r = null; P.ab({ variants: ["base", "p1a", "cur"], seconds: 30 }).then((r) => (window.__r = r));
//   ... poll window.__r (tool calls time out after 45 s)
// ab(): the running stage's depth view is paused and each variant's renderer CLASS is instantiated fresh on the same
// stage and the same busts (nodes of stage.mjs), so only the renderer differs:
//   base = dev/ab/base/depth-aigen.mjs (the commit before phase 1a, a06315f~1), p1a = dev/ab/p1a (a06315f),
//   cur = scripts/depth-aigen.mjs (working tree), view = scripts/depth-view.mjs (the built-in fallback, no ai-gen).
// (dev/ab/* are copies made with `git show <rev>:scripts/... > dev/ab/<name>/...`; not part of the module.)
// Per phase (idle, then a synthetic pointer circling over the busts): rAF interval (what the screen gets) and the CPU
// time of draw() (what the depth canvas costs the main thread): p50 / p95 / p99 / max, frames over 16.7 ms.
// swaps(): the LIVE view while the GM switches expressions (8 busts x 3 by default): the same numbers, plus the swap
// windows alone, the ready/done times and the GPU memory (depth.memory()) after every swap.
const MOD = "/modules/moinens-talking-heads";
const URLS = {
  base: `${MOD}/dev/ab/base/depth-aigen.mjs`, p1a: `${MOD}/dev/ab/p1a/depth-aigen.mjs`, cur: `${MOD}/scripts/depth-aigen.mjs`,
  view: `${MOD}/scripts/depth-view.mjs`, viewBase: `${MOD}/dev/ab/base/depth-view.mjs`
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
export const stats = (a) => ({ n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), p99: q(a, 0.99), max: a.length ? +Math.max(...a).toFixed(2) : null, over16: a.filter((x) => x > 16.7).length });

async function stageNow() {
  const S = await import(`${MOD}/scripts/stage.mjs`);
  return S.stageDebug();
}

/** Synthetic pointer: a slow ellipse over the row of busts (the parallax springs and the GM hover hit test react). */
function pointerAt(t) {
  const r = document.getElementById("mth-stage").getBoundingClientRect();
  const x = r.left + r.width * (0.5 + 0.42 * Math.sin(t / 1900)), y = r.top + r.height * (0.62 + 0.18 * Math.cos(t / 1300));
  window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y, pointerId: 1, bubbles: true }));
}

/** Sample rAF intervals and draw() CPU time of `view` for `ms`; `pointer` moves the synthetic pointer every frame. */
async function sample(view, ms, { pointer = false, onFrame = null } = {}) {
  const raf = [], draw = [], gpu = [];
  const orig = view.draw;
  const r = view.r?.timerSupported ? view.r : null; // GPU time of the whole draw (EXT_disjoint_timer_query_webgl2)
  view.draw = function (...a) {
    const t0 = performance.now(); r?.timerBegin();
    try { return orig.apply(this, a); } finally { r?.timerEnd(); draw.push(performance.now() - t0); if (r) gpu.push(...r.timerPoll()); }
  };
  let last = 0, stop = false;
  const loop = (t) => { if (stop) return; if (last) raf.push(t - last); last = t; if (pointer) pointerAt(t); onFrame?.(t); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  await sleep(ms);
  stop = true; view.draw = orig;
  return { raf, draw, gpu };
}

function pause(live) {
  if (!live) return () => {};
  cancelAnimationFrame(live.raf); live.raf = 0;
  const wake = live.wake; live.wake = () => {};
  live.canvas.style.display = "none";
  return () => { live.wake = wake; live.canvas.style.display = ""; live.wake(); };
}

async function instantiate(name, root, getNodes) {
  const M = await import(URLS[name]);
  const v = M.AigenDepthView ? await M.AigenDepthView.create(root, getNodes) : M.DepthView.create(root, getNodes);
  if (!v) throw new Error(`${name}: no view`);
  v.wake();
  // wait until every bust is drawn in depth (its textures are on the GPU)
  for (let i = 0; i < 60; i++) {
    await sleep(250); v.wake();
    if ([...getNodes().values()].every((n) => n.el.classList.contains("depth-live"))) break;
  }
  await sleep(1000);
  return v;
}

function dispose(v) {
  v.wake = () => {}; cancelAnimationFrame(v.raf); v.raf = 0;
  v.canvas.remove();
  try { v.r ? v.r.destroy() : v.gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { /* gone */ }
}

/** A/B of the renderer classes on the current stage. */
export async function ab({ variants = ["base", "p1a", "cur"], seconds = 30, rounds = 1 } = {}) {
  const { depth: live, nodes } = await stageNow();
  const root = document.getElementById("mth-stage");
  const getNodes = () => nodes;
  const resume = pause(live);
  const out = { busts: nodes.size, depthBusts: [...nodes.values()].filter((n) => (n.look ?? n.entry).depth).length,
    viewport: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, seconds, rounds, at: new Date().toISOString(), variants: {} };
  try {
    for (let r = 0; r < rounds; r++) for (const name of variants) {
      const v = await instantiate(name, root, getNodes);
      try {
        const idle = await sample(v, seconds * 1000);
        const move = await sample(v, seconds * 1000, { pointer: true });
        const o = out.variants[name] ??= { idle: { raf: [], draw: [], gpu: [] }, move: { raf: [], draw: [], gpu: [] } };
        for (const [k, s] of [["idle", idle], ["move", move]]) for (const m of ["raf", "draw", "gpu"]) o[k][m].push(...s[m]);
      } finally { dispose(v); }
      await sleep(500);
    }
  } finally { resume(); }
  for (const o of Object.values(out.variants)) for (const k of ["idle", "move"]) o[k] = { raf: stats(o[k].raf), draw: stats(o[k].draw), gpu: stats(o[k].gpu) };
  return out;
}

/**
 * The LIVE view while expressions switch: `perBust` swaps on each bust with a set, one every `gapMs`, round robin.
 * Returns the whole window, the swap windows alone (from the call until the "done" hook + 100 ms), ready / done ms of
 * each swap (stage.mjs hook moinensTalkingHeads.look) and the GPU memory after each swap.
 */
export async function swaps({ perBust = 3, gapMs = 1100, pointer = true } = {}) {
  const { depth: live, nodes } = await stageNow();
  const api = game.modules.get("moinens-talking-heads").api;
  const plan = [];
  const lists = [];
  for (const id of api.getState().order) {
    const xs = await api.listExpressions(id).catch(() => []);
    if (xs.length > 1) lists.push([id, xs]);
  }
  for (let k = 0; k < perBust; k++) for (const [id, xs] of lists) {
    const cur = xs.findIndex((x) => x.active);
    plan.push([id, xs[(Math.max(0, cur) + 1 + k) % xs.length].key]);
  }
  const looks = [], mem = [], windows = [];
  const hook = Hooks.on("moinensTalkingHeads.look", (d) => looks.push({ ...d, t: performance.now() }));
  const frames = [];
  const run = sample(live, plan.length * gapMs + 1500, { pointer, onFrame: (t) => frames.push(t) });
  try {
    for (const [id, key] of plan) {
      const t0 = performance.now();
      api.setExpression(id, key).catch((e) => console.warn("perf swap", e));
      windows.push({ id, key, t0 });
      await sleep(gapMs);
      mem.push(live?.memory?.() ?? null);
    }
  } finally {
    const s = await run;
    Hooks.off("moinensTalkingHeads.look", hook);
    // per-frame samples in the swap windows: rAF intervals that END inside [call, done + 100 ms]
    for (const w of windows) { const d = looks.find((l) => l.id === w.id && l.phase === "done" && l.t >= w.t0); w.t1 = (d?.t ?? w.t0 + gapMs) + 100; }
    const inWin = (t) => windows.some((w) => t >= w.t0 && t <= w.t1);
    const rafIn = s.raf.filter((_, i) => inWin(frames[i + 1]));
    var result = {
      swaps: plan.length, all: { raf: stats(s.raf), draw: stats(s.draw), gpu: stats(s.gpu) }, inSwaps: { raf: stats(rafIn) },
      ready: stats(looks.filter((l) => l.phase === "ready").map((l) => l.ms)), done: stats(looks.filter((l) => l.phase === "done").map((l) => l.ms)),
      memMaxMB: Math.max(...mem.map((m) => m?.MB ?? 0)), memLast: mem.at(-1)
    };
  }
  return result;
}
