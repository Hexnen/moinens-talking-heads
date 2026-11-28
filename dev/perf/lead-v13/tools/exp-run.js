window.__VAR='super'; window.__ACTOR='Actor.2Es7N8jMWxcTJfo4'; window.__N=2;
// in-page experiment: per-frame LETR paint ms + mount timing in the lead, cold then warm (window.__VAR, __N plays)
await new Promise(r => setTimeout(r, 25000));
await game.settings.set('moinen-maps', 'framePacing', 'display');
const VAR = window.__VAR ?? 'cut-in', ACTOR = window.__ACTOR;
const P = await import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs');
const look = P.lookOf('intro');
const I = P.letters()?.impact;
const out = [];
const m0 = look.mount; const times = [];
look.mount = function (ctx) { const t = performance.now(); try { return m0.call(this, ctx); } finally { times.push({ at: t, ms: +(performance.now() - t).toFixed(2), start: ctx.startPage }); } };
const V = look.variants[VAR]; const vm0 = V.mount; const vt = [];
V.mount = function (...a) { const t = performance.now(); try { return vm0.apply(this, a); } finally { vt.push(+(performance.now() - t).toFixed(2)); } };
for (let k = 0; k < (window.__N ?? 2); k++) {
  const fr = []; let last = 0, stop = false, s0 = { ...I.stats };
  const loop = (t) => { if (stop) return; const st = I.stats; fr.push([+(t - last).toFixed(1), Math.round(t), st.painted - s0.painted, +(st.paintMs - s0.paintMs).toFixed(1)]); last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  await new Promise(r => setTimeout(r, 300));
  const t0 = performance.now();
  await game.modules.get('moinens-talking-heads').api.intro.play(ACTOR, { variant: VAR });
  let show = null; for (let i = 0; i < 80 && !show; i++) { await new Promise(r => setTimeout(r, 25)); show = P.currentRuns().find(r => r.kind === 'intro'); }
  const len = game.settings.get('moinens-talking-heads', 'introLength');
  const start = performance.now() + show.untilMs - len;
  await new Promise(r => setTimeout(r, Math.max(0, start - performance.now() + 300)));
  stop = true;
  const lead = fr.filter(f => f[1] > t0 - 20 && f[1] < start + 200).map(f => [f[0], Math.round(f[1] - start), f[2], f[3]]);
  out.push({ k, mount: times.at(-1) && { at: Math.round(times.at(-1).at - start), ms: times.at(-1).ms }, vmount: vt.at(-1), long: lead.filter(f => f[0] > 9), paints: lead.filter((f, i) => i && f[3] !== lead[i - 1][3]).map(f => [f[1], f[2], f[3]]), stats: { paintMax: +I.stats.paintMax.toFixed(1), warmFor: I.stats.warmFor }, T: globalThis.__mthT?.at(-1) });
  await new Promise(r => setTimeout(r, len + 3000));
  await game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {});
}
return out;
