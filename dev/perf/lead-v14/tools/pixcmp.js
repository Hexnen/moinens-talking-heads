// lead v14: pixel identity of LETR's impact drawings. The same calls painted by the old engine (1.9.29, a copy in dev/perf/lead-v14/letr-1.9.29),
// by the new one plainly (I.prepare(spec)) and by the new one in small steps (I.prepare(spec, { steps: true }) + step(0.3)), on the
// intro's own stand-in of the real Omni-Man pose (made and placed as the intro does), a visible token and a point. Each drawing's canvas and
// figure layers are read back whole and hashed (FNV-1a over every byte), with their sizes and clip paths. -> per case: drawings, equal or not.
const B = '/modules/moinens-talking-heads/scripts/spectacle/';
const [K, P, IL] = await Promise.all(['intro-kit.mjs', 'player.mjs', 'intro-layout.mjs'].map(f => import(B + f)));
const OLD = await import('/modules/moinens-talking-heads/dev/perf/lead-v14/letr-1.9.29/impact/index.mjs?v=' + Date.now());
const NEW = await import('/modules/moinen-maps/scripts/letters/impact/index.mjs');
const L = globalThis.MoinenLetters;
const tools = () => ({ state: { flashLog: [] } });
const Io = OLD.createImpact(L, tools()), In = NEW.createImpact(L, tools()), Is = NEW.createImpact(L, tools());
const url = 'moinens-talking-heads/poses/zz-leadv14-omni.png';
const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
const a = await P.decodeOnce(url);
const g = K.figureGeom(a.pic, W, H, IL.introComposition('cut-in', W, H, { quote: false }));
const stand = K.standIn('pixcmp', a.pic, g);
K.standAt(stand, g);
const fnv = (d) => { let h = 0x811c9dc5; for (let i = 0; i < d.length; i++) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; } return h.toString(16); };
const read = (c) => { if (!c) return 'none'; const x = c.getContext('2d', { willReadFrequently: true }); return `${c.width}x${c.height}:${fnv(x.getImageData(0, 0, c.width, c.height).data)}`; };
const sig = (arm) => arm.plan.frames.map((f) => [f.type, read(f.cv), f.clip ?? '', ...(f.figEls ?? []).map((L0) => `${read(L0.el)}@${L0.el.style.left},${L0.el.style.top},${L0.el.style.width}`)].join(' '));
const free = (arm) => { for (const f of arm.plan.frames) { if (f.cv) { f.cv.width = 0; f.cv.height = 0; f.cv = null; } for (const L0 of f.figEls ?? []) { L0.el.width = 0; L0.el.height = 0; } f.figEls = null; } };
const tok = canvas?.tokens?.placeables?.find((t) => t.visible);
const subjects = { stand, point: { x: Math.round(W * 0.55), y: Math.round(H * 0.45) }, ...(tok ? { token: tok } : {}) };
const specs = {
  intro: { ...K.hitSpec('pixcmp') },
  crit: { kind: 'crit', magnitude: 1.9, seed: 'pix-crit', dir: 0.4 },
  hit: { kind: 'hit', magnitude: 1.1, seed: 'pix-hit' },
  blast: { kind: 'blast', magnitude: 1.5, seed: 'pix-blast' },
  ko: { kind: 'ko', magnitude: 2, seed: 'pix-ko' }
};
const out = { W, H, dpr: devicePixelRatio, version: L?.version ?? L?.VERSION, cases: [] };
let steps = 0, stepMax = 0;
for (const [sn, sub] of Object.entries(subjects)) for (const [pn, sp0] of Object.entries(specs)) {
  const sp = { ...sp0, subject: sub };
  const ao = Io.prepare(sp), so = sig(ao); free(ao);
  const an = In.prepare(sp), sn2 = sig(an); free(an);
  const as = Is.prepare(sp, { steps: true });
  let k = 0; for (; k < 20000; k++) { const t = performance.now(); const more = as.step(0.3); const d = performance.now() - t; if (d > stepMax) stepMax = d; if (!more) break; }
  steps += k + 1;
  const ss = sig(as); free(as);
  const eqOld = so.length === sn2.length && so.every((v, i) => v === sn2[i]);
  const eqStep = ss.length === sn2.length && ss.every((v, i) => v === sn2[i]);
  const figs = sn2.reduce((n, s) => n + s.split(' ').length - 3, 0);
  out.cases.push({ subject: sn, spec: pn, drawings: sn2.length, figLayers: figs, eqOld, eqStep, ...(eqOld && eqStep ? {} : { old: so, new: sn2, step: ss }) });
}
out.allEqual = out.cases.every((c) => c.eqOld && c.eqStep);
out.steps = steps; out.stepMaxMs = +stepMax.toFixed(2);
out.newStats = { stepMax: +(Is.stats.stepMax ?? 0).toFixed(2), steps: Is.stats.steps ?? 0 };
return out;
