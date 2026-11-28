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
const wsrc = `const bm = new Map();
onmessage = (ev) => { const m = ev.data; const t0 = performance.now();
  const c = new OffscreenCanvas(m.w, m.h); const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(...m.base);
  for (const op of m.ops) { const [k, v, set] = op; if (set) x[k] = v; else x[k](...v.map((a) => (a && a.__src !== undefined ? m.srcs[a.__src] : a))); }
  x.getImageData(0, 0, 1, 1); const t1 = performance.now();
  const b = c.transferToImageBitmap(); postMessage({ id: m.id, b, ms: t1 - t0 }, [b]); };`;
const W0 = new Worker(URL.createObjectURL(new Blob([wsrc], { type: 'text/javascript' })));
const pend = new Map(); let nid = 0; W0.onmessage = (ev) => { pend.get(ev.data.id)(ev.data); pend.delete(ev.data.id); };
const I0 = NEW.createImpact(L, tools());
const rows = [];
for (const [sn, sub] of [['stand', subjects.stand]]) for (const [pn, sp0] of [['intro', specs.intro], ['crit', specs.crit]]) {
  const a = I0.prepare({ ...sp0, subject: sub }, { steps: true });
  while (a.step(50));
  const e = a.env;
  for (const [fi, f] of a.plan.frames.entries()) {
    if (f.type === 'rest' || !f.cv || !['shadow','fig'].includes(f.type)) continue;
    const cw = f.cv.width, ch = f.cv.height;
    const c0 = document.createElement('canvas'); c0.width = cw; c0.height = ch; const x0 = c0.getContext('2d', { willReadFrequently: true }); x0.setTransform(cw / e.W, 0, 0, ch / e.H, 0, 0);
    const r = D.deferCtx(x0); D.paintFrame(r.ctx, e, f); c0.width = 0;
    const srcList = [], srcIdx = new Map(), ops = [];
    for (let k = 0; k < r.ops.length; k += 3) { const n = r.ops[k], v = r.ops[k + 1], set = r.ops[k + 2]; if (set) { ops.push([n, v, 1]); continue; } ops.push([n, v.map((y) => { if (y && typeof y === 'object' && (y.getContext || y instanceof ImageBitmap || y instanceof HTMLImageElement || y instanceof HTMLVideoElement)) { if (!srcIdx.has(y)) { srcIdx.set(y, srcList.length); srcList.push(y); } return { __src: srcIdx.get(y) }; } return y; }), 0]); }
    const t0 = performance.now();
    const srcs = await Promise.all(srcList.map((y) => createImageBitmap(y)));
    const tB = performance.now() - t0;
    const id = ++nid;
    const res = await new Promise((ok) => { pend.set(id, ok); W0.postMessage({ id, w: cw, h: ch, base: [cw / e.W, 0, 0, ch / e.H, 0, 0], ops, srcs }); });
    const tAll = performance.now() - t0;
    const cc = document.createElement('canvas'); cc.width = cw; cc.height = ch; const cx = cc.getContext('2d', { willReadFrequently: true }); cx.drawImage(res.b, 0, 0);
    const wd = cx.getImageData(0, 0, cw, ch).data; const h = fnv(wd); cc.width = 0; res.b.close(); srcs.forEach((b) => b.close());
    const rd = f.cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, cw, ch).data;
    // main variant: read after every drawImage
    const c2 = document.createElement('canvas'); c2.width = cw; c2.height = ch; const x2 = c2.getContext('2d', { willReadFrequently: true }); x2.setTransform(cw / e.W, 0, 0, ch / e.H, 0, 0);
    for (let k = 0; k < r.ops.length; k += 3) { const n = r.ops[k]; if (r.ops[k + 2]) x2[n] = r.ops[k + 1]; else { x2[n](...r.ops[k + 1]); if (n === 'drawImage') x2.getImageData(0, 0, 1, 1); } }
    const md = x2.getImageData(0, 0, cw, ch).data; c2.width = 0;
    let dn = 0, dm = 0, wm = 0; for (let q = 0; q < rd.length; q++) { const d = Math.abs(rd[q] - wd[q]); if (d) { dn++; if (d > dm) dm = d; } if (md[q] !== wd[q]) wm++; }
    rows.push(`   diff bytes ${dn} max ${dm} | worker vs main-read-each-drawImage differ bytes ${wm} | main-each vs ref ${fnv(md) === fnv(rd)}`);
    const ref = read(f.cv).split(':')[1];
    rows.push(`${h === ref ? 'EQ' : 'DIFF'} ${sn}/${pn}#${fi} ${f.type} srcs ${srcList.length} bitmaps ${tB.toFixed(1)} worker ${res.ms.toFixed(1)} round ${tAll.toFixed(1)}`);
  }
  free(a);
}
return { eq: rows.filter((r) => r.startsWith('EQ')).length, diff: rows.filter((r) => r.startsWith('DIFF')).length, rows };
