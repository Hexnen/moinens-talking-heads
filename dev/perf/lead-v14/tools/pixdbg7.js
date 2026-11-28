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
const D = await import('/modules/moinen-maps/scripts/letters/impact/draw.mjs?x');
const D0 = await import('/modules/moinen-maps/scripts/letters/impact/draw.mjs');
const I0 = NEW.createImpact(L, tools());
const res = {};
for (const [sn, pn, fi] of [['stand', 'crit', 4]]) {
  const a = I0.prepare({ ...specs[pn], subject: subjects[sn] }, { steps: true });
  while (a.step(50));
  const e = a.env, f = a.plan.frames[fi];
  const ref = read(f.cv).split(':')[1];
  const mkc = () => { const c = document.createElement('canvas'); c.width = f.cv.width; c.height = f.cv.height; const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(c.width / e.W, 0, 0, c.height / e.H, 0, 0); return [c, x]; };
  // 1) direct paint again
  { const [c, x] = mkc(); D0.paintFrame(x, e, f); res.direct = fnv(x.getImageData(0, 0, c.width, c.height).data) === ref; }
  // 2) deferCtx, replay all
  { const [c, x] = mkc(); const r = D0.deferCtx(x); D0.paintFrame(r.ctx, e, f); const it = r.replayG(); while (!it.next().done); res.deferAll = fnv(x.getImageData(0, 0, c.width, c.height).data) === ref; res.ops = r.ops.length / 3; res.clean = r.clean.length; }
  // 3) deferCtx tiny steps; log boundaries
  { const [c, x] = mkc(); let cnt = 0; const marks = [];
    const w = new Proxy(x, { get(t, k) { const v = t[k]; if (typeof v === 'function') return (...aa) => { if (k === 'getImageData' && aa[2] === 1) marks.push(cnt); else cnt++; return v.apply(t, aa); }; return v; }, set(t, k, v) { cnt++; t[k] = v; return true; } });
    let T = 0; const pace = { until: Infinity }; const r = D0.deferCtx(w, pace, () => T); D0.paintFrame(r.ctx, e, f);
    const reads0 = marks.length;
    const it = r.replayG(); for (;;) { T += 1; pace.until = T + 0.0001; const z = it.next(); T += 1; if (z.done) break; }
    res.step = fnv(x.getImageData(0, 0, c.width, c.height).data) === ref; res.marks = marks.slice(0, 40); res.readsDuringRec = reads0;
    const opsL = r.ops; res.atMarks = marks.slice(0, 12).map((m) => { const names = []; let q = 0; for (let k = 0; k < opsL.length; k += 3) { if (q >= m - 3 && q < m + 2) names.push((q === m ? '|' : '') + opsL[k]); q++; } return names.join(' '); });
  }
  { const [c0, x0] = mkc(); const r = D0.deferCtx(x0); D0.paintFrame(r.ctx, e, f); const ops = r.ops.slice(); c0.width = 0;
    const play = (reads) => { const [c, x] = mkc(); let q = 0; for (let k = 0; k < ops.length; k += 3) { if (reads.has(q)) x.getImageData(0, 0, 1, 1); if (ops[k + 2]) x[ops[k]] = ops[k + 1]; else x[ops[k]](...ops[k + 1]); q++; } const h = fnv(x.getImageData(0, 0, c.width, c.height).data); c.width = 0; return h === ref; };
    const bad = []; for (let m = 1; m < ops.length / 3; m++) if (!play(new Set([m]))) bad.push(m); res.bad = bad; res.names = ops.filter((_, j) => j % 3 === 0).map((n, q) => (bad.includes(q) ? '|' : '') + n + (ops[q*3+2] ? '' : '()')).join(' ');
    res.list = ops.slice(0, 20 * 3).filter((_, j) => j % 3 === 0).join(' ');
    res.args = [0,1,2,3,4,5,6,7].map((q) => { const v = ops[q * 3 + 1]; return ops[q*3] + ':' + (ops[q * 3 + 2] ? String(v).slice(0, 30) : [...v].map((y) => typeof y === 'object' ? (y?.constructor?.name + (y?.width ? `[${y.width}x${y.height}]` : '')) : +(+y).toFixed?.(1)).join(',')); });
  }
  free(a);
}
return res;
