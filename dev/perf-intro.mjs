// Intro frame-time measurement (v7 perf: the cold first-show spikes and the warm hit spikes of v6).
// Page side: runs IN the GM page of a real, visible browser window (a hidden page does not tick rAF). Driven by
// dev/perf-intro-run.mjs (fresh visible Chrome per variant = a cold browser), or by hand from the console:
//   const P = await import("/modules/moinens-talking-heads/dev/perf-intro.mjs?v=1");
//   window.__r = null; P.run("Actor.xxx", "cut-in").then((r) => (window.__r = r));
// run() plays the intro for everyone (api.intro.play), samples rAF intervals from the play call to the end + 400 ms,
// and the long animation frames (> 9 ms) with their scripts; every interval is tagged with the show time it ended at
// (ms from the show's page start) and the phase (enter, clash = the hit +-250 ms, hold, exit).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const q = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(2); };
export const stats = (a, drop = 9) => ({ n: a.length, p50: q(a, 0.5), p95: q(a, 0.95), p99: q(a, 0.99), max: a.length ? +Math.max(...a).toFixed(2) : null, drops: a.filter((x) => x > drop).length });

/** v9: the show on THIS seat only, the way a player seat gets it (the writer's payload, the world's lead, prepare() in the
 *  lead, the same player.mjs run), for a player client that cannot write the world setting. Nothing is written. */
async function playHere(uuid, variant, color, color2, endMs) {
  const B = "/modules/moinens-talking-heads/scripts/spectacle/";
  const [P, S, D, A] = await Promise.all(["player.mjs", "show-state.mjs", "intro-data.mjs", "adapter.mjs"].map((f) => import(B + f)));
  const doc = await fromUuid(uuid), { token, actor } = A.docsOf(doc), t = token ?? actor;
  const tint = { color, color2 };
  const payload = D.introPayload(A.recordOf(t), D.withColors(A.introOf(t), tint), D.withColors(A.ownIntroOf(t), tint), variant);
  const { show } = S.startShow(null, { kind: "intro", payload, tableMs: S.clampLength("intro", endMs) },
    { now: P.tableNow(), lead: S.clampLead(game.settings.get("moinens-talking-heads", "spectacleLead")), newId: () => `p${foundry.utils.randomID(10)}` });
  P.lookOf("intro")?.prepare?.(show.payload, { warm: P.warm, startPage: P.toPage(show.at), letters: P.letters(), showId: show.id, tableMs: show.tableMs, reduced: P.seatReduced() })?.catch?.(() => {});
  P.playLocal(show);
}

/** v9: the GPU warm-up's state on this seat (scripts/spectacle/gpu-warm.mjs: the signature it ran for, "off", or null). */
export function warmState() { try { return localStorage.getItem("mth.gpuWarm"); } catch { return "no storage"; } }

export async function run(uuid, variant, { color = "", color2 = "", tail = 400, here = false } = {}) {
  const api = game.modules.get("moinens-talking-heads").api;
  const raf = [], loafs = [];
  let last = 0, stop = false;
  const loop = (t) => { if (stop) return; if (last) raf.push({ d: t - last, at: t }); last = t; requestAnimationFrame(loop); };
  let obs = null;
  try {
    obs = new PerformanceObserver((l) => { for (const e of l.getEntries()) loafs.push({ at: e.startTime, dur: e.duration, render: e.renderStart ? e.startTime + e.duration - e.renderStart : 0, style: e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0, scripts: (e.scripts ?? []).map((s) => ({ d: +s.duration.toFixed(1), src: `${s.invoker ?? ""} ${String(s.sourceURL ?? "").split("/").slice(-1)[0]}:${s.sourceFunctionName ?? ""}`.trim() })).sort((a, b) => b.d - a.d).slice(0, 3) }); });
    obs.observe({ type: "long-animation-frame", buffered: false });
  } catch { obs = null; }
  // the canvas's slow GL calls during the run (a program linked on first use blocks in getProgramParameter): who called
  const glSlow = [], gl = canvas?.app?.renderer?.gl, wrapped = [];
  if (gl) for (const k of ["getProgramParameter", "linkProgram", "compileShader", "texImage2D", "texSubImage2D", "readPixels"]) {
    const f = gl[k]; if (typeof f !== "function") continue;
    gl[k] = function (...a) { const t = performance.now(); const r = f.apply(this, a); const d = performance.now() - t; if (d > 2) glSlow.push({ k, d: +d.toFixed(1), at: t, stack: String(new Error().stack).split("\n").slice(2, 9).map((l) => l.trim().replace(/^at /, "").replace(/\(?https?:\/\/[^/]+/, "(")).join(" < ") }); return r; };
    wrapped.push([k, f]);
  }
  requestAnimationFrame(loop);
  await sleep(300);
  const t0 = performance.now();
  if (here) await playHere(uuid, variant, color, color2, game.settings.get("moinens-talking-heads", "introLength"));
  else await api.intro.play(uuid, { variant, color, color2 });
  // the live show: its page start and timeline (player run state)
  let show = null;
  for (let i = 0; i < 80 && !show; i++) { await sleep(25); show = api.spectacle.current?.()?.find?.((r) => r?.kind === "intro") ?? null; }
  const endMs = game.settings.get("moinens-talking-heads", "introLength");
  const start = show ? performance.now() + show.untilMs - endMs : t0;
  // marks in a trace (devtools.timeline TimeStamp): show 0 and its end, to line trace events up with the show clock
  for (const [n, at] of [["mth-show-0", start], ["mth-show-end", start + endMs]]) setTimeout(() => console.timeStamp(n), Math.max(0, at - performance.now()));
  const IL = await import("/modules/moinens-talking-heads/scripts/spectacle/intro-layout.mjs");
  const T = await import("/modules/moinens-talking-heads/scripts/spectacle/timeline.mjs");
  const tl = T.normalizeTimeline(IL.variantBeats(variant, endMs, false), endMs, false);
  await sleep(Math.max(0, start + endMs + tail - performance.now()));
  stop = true;
  await sleep(120);                                                          // the observer delivers late
  try { for (const e of obs?.takeRecords?.() ?? []) loafs.push({ at: e.startTime, dur: e.duration, render: 0, style: 0, scripts: [] }); } catch {}
  obs?.disconnect();
  for (const [k, f] of wrapped) gl[k] = f;
  const phase = (ms) => (!tl ? "?" : ms < 0 ? "lead" : ms < tl.clashMs - 250 ? "enter" : ms <= tl.clashMs + 250 ? "clash" : ms < tl.exitMs ? "hold" : ms <= endMs ? "exit" : "after");
  const tagged = raf.filter((r) => r.at >= t0 - 50).map((r) => ({ d: +r.d.toFixed(2), ms: Math.round(r.at - start), ph: phase(r.at - start) }));
  const byPhase = {};
  for (const r of tagged) (byPhase[r.ph] ??= []).push(r.d);
  return {
    variant, endMs, tl: tl && { enter: tl.enterMs, clash: tl.clashMs, exit: tl.exitMs },
    all: stats(tagged.filter((r) => r.ms >= 0 && r.ms <= endMs).map((r) => r.d)),
    phases: Object.fromEntries(Object.entries(byPhase).map(([k, v]) => [k, stats(v)])),
    spikes: tagged.filter((r) => r.d > 9).sort((a, b) => b.d - a.d).slice(0, 12),
    gl: glSlow.filter((g) => g.at >= t0 - 50).map((g) => ({ ...g, at: Math.round(g.at - start) })).sort((a, b) => b.d - a.d).slice(0, 8),
    loafs: loafs.filter((l) => l.at >= t0 - 50).map((l) => ({ ms: Math.round(l.at - start), dur: +l.dur.toFixed(1), render: +l.render.toFixed(1), style: +l.style.toFixed(1), scripts: l.scripts })).sort((a, b) => b.dur - a.dur).slice(0, 10)
  };
}
