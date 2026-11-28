// lead v16 in-page breakdown of the premount mount: V.mount wall time, the forced layouts inside it (offsetWidth/Height
// getters timed: a read that has to lay out first is slow), and the long frames of the lead and the show's start.
// Prefix: window.__VARS (list), __ACTOR, __N (plays per variant).
await new Promise(r => setTimeout(r, 20000));
await game.settings.set('moinen-maps', 'framePacing', 'display');
const ACTOR = window.__ACTOR, VARS = window.__VARS;
const P = await import('/modules/moinens-talking-heads/scripts/spectacle/player.mjs');
const look = P.lookOf('intro');
let inV = false, reads = [];
for (const k of ['offsetWidth', 'offsetHeight']) {
  const d = Object.getOwnPropertyDescriptor(HTMLElement.prototype, k);
  Object.defineProperty(HTMLElement.prototype, k, { configurable: true, get() { if (!inV) return d.get.call(this); const t = performance.now(); const v = d.get.call(this); reads.push(+(performance.now() - t).toFixed(2)); return v; } });
}
let fno = 0; const perF = new Map(); const bump = (k, ms) => { const o = perF.get(fno) ?? {}; o[k] = +((o[k] ?? 0) + ms).toFixed(2); perF.set(fno, o); };
const an0 = Element.prototype.animate; Element.prototype.animate = function (...a) { const t = performance.now(); try { return an0.apply(this, a); } finally { bump('anim', performance.now() - t); bump('n', 1); } };
const m0 = look.mount; let mt = null;
look.mount = function (ctx) { const t = performance.now(); try { return m0.call(this, ctx); } finally { mt = { at: Math.round(t - ctx.startPage), ms: +(performance.now() - t).toFixed(2) }; bump('mount', performance.now() - t); } };
const vt = {};
for (const [id, V] of Object.entries(look.variants)) { const f = V.mount; V.mount = function (...a) { inV = true; reads = []; const t = performance.now(); try { return f.apply(this, a); } finally { inV = false; vt[id] = { ms: +(performance.now() - t).toFixed(2), n: reads.length, readMs: +reads.reduce((s, x) => s + x, 0).toFixed(2), reads: reads.filter(x => x > 0.05) }; } }; }
const out = [];
for (const VAR of VARS) for (let k = 0; k < (window.__N ?? 2); k++) {
  const fr = []; let last = 0, stop = false;
  const loop = (t) => { if (stop) return; fno++; if (last) fr.push([+(t - last).toFixed(1), t, fno]); last = t; requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  await new Promise(r => setTimeout(r, 300));
  await game.modules.get('moinens-talking-heads').api.intro.play(ACTOR, { variant: VAR });
  let show = null; for (let i = 0; i < 80 && !show; i++) { await new Promise(r => setTimeout(r, 25)); show = P.currentRuns().find(r => r.kind === 'intro'); }
  const len = game.settings.get('moinens-talking-heads', 'introLength');
  const start = performance.now() + show.untilMs - len;
  await new Promise(r => setTimeout(r, Math.max(0, start - performance.now() + 400)));
  stop = true;
  out.push({ VAR, k, mount: mt, v: vt[VAR], long: fr.filter(f => f[0] > 9 && f[1] > start - 1500).map(f => `${f[0]}@${Math.round(f[1] - start)}`).join(' '), lead: fr.filter(f => f[1] > start - 340 && f[1] < start + 40).map(f => `${f[0]}@${Math.round(f[1] - start)}${perF.has(f[2] - 1) ? JSON.stringify(perF.get(f[2] - 1)) : ''}`).join(' ') });
  await new Promise(r => setTimeout(r, len + 2500));
  await game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {});
  await new Promise(r => setTimeout(r, 800));
}
return out;
