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
const D = await import('/modules/moinen-maps/scripts/letters/impact/draw.mjs');
const I0 = NEW.createImpact(L, tools());
const res = { cases: [], tOps: new Set() };
const S = 1;
for (const [sn, sub] of Object.entries(subjects)) for (const [pn, sp0] of Object.entries(specs)) {
  const a = I0.prepare({ ...sp0, subject: sub }, { steps: true });
  while (a.step(50));
  const e = a.env;
  for (const [fi, f] of a.plan.frames.entries()) {
    if (f.type === 'rest') continue;
    const cw = f.cv.width, ch = f.cv.height, sx = cw / e.W, sy = ch / e.H;
    const recC = document.createElement('canvas'); recC.width = cw; recC.height = ch; const rx = recC.getContext('2d', { willReadFrequently: true }); rx.setTransform(sx, 0, 0, sy, 0, 0);
    const r = D.deferCtx(rx); D.paintFrame(r.ctx, e, f); const ops = r.ops.slice();
    for (let k = 0; k < ops.length; k += 3) if (/Transform|resetTransform/.test(ops[k])) res.tOps.add(ops[k]);
    const playInto = (x, y0) => { x.setTransform(sx, 0, 0, sy, 0, -y0); for (let k = 0; k < ops.length; k += 3) { const n = ops[k], v = ops[k + 1]; if (ops[k + 2]) x[n] = v; else if (n === 'setTransform') { const [A, B, C, Dd, E, F] = v.length === 1 ? [v[0].a, v[0].b, v[0].c, v[0].d, v[0].e, v[0].f] : v; x.setTransform(A, B, C, Dd, E, F - y0); } else if (n === 'resetTransform') x.setTransform(1, 0, 0, 1, 0, -y0); else x[n](...v); } };
    const ref = read(f.cv).split(':')[1];
    const play = (x) => { for (let k = 0; k < ops.length; k += 3) { const n = ops[k], v = ops[k + 1]; if (ops[k + 2]) x[n] = v; else x[n](...v); } };
    const t0 = performance.now(); const full = document.createElement('canvas'); full.width = cw; full.height = ch; const fx = full.getContext('2d', { willReadFrequently: true }); fx.setTransform(sx, 0, 0, sy, 0, 0); play(fx); const hb = fnv(fx.getImageData(0, 0, cw, ch).data); const tFull = performance.now() - t0;
    const strips = {};
    for (const N of [4, 8]) {
      const out = document.createElement('canvas'); out.width = cw; out.height = ch; const ox = out.getContext('2d', { willReadFrequently: true }); ox.setTransform(sx, 0, 0, sy, 0, 0);
      const h = Math.ceil(ch / N); let tmax = 0, tsum = 0;
      for (let k = 0; k < N; k++) { const y0 = k * h; const t1 = performance.now();
        ox.save(); ox.setTransform(1, 0, 0, 1, 0, 0); ox.beginPath(); ox.rect(0, y0, cw, Math.min(h, ch - y0)); ox.clip(); ox.beginPath(); ox.setTransform(sx, 0, 0, sy, 0, 0);
        play(ox); ox.restore(); ox.getImageData(0, 0, 1, 1); const d = performance.now() - t1; tmax = Math.max(tmax, d); tsum += d; }
      strips[N] = { eq: fnv(ox.getImageData(0, 0, cw, ch).data) === ref, tmax: +tmax.toFixed(2), tsum: +tsum.toFixed(1) };
      out.width = 0;
    }
    res.cases.push(`${sn}/${pn}#${fi} ${f.type} full=${hb === ref} t=${tFull.toFixed(1)} s4=${strips[4].eq}/${strips[4].tmax}/${strips[4].tsum} s8=${strips[8].eq}/${strips[8].tmax}/${strips[8].tsum}`);
    full.width = 0; recC.width = 0;
  }
  free(a);
}
res.tOps = [...res.tOps];
return res;
