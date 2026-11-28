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
const rules = {
  open: (ops, q, st) => st.clean && ['beginPath', 'save'].includes(st.next),
  save: (ops, q, st) => st.clean && st.next === 'save',
  saveTop: (ops, q, st) => st.depth === 1 && st.next === 'save',
  restTop: (ops, q, st) => st.depth === 1 && st.prev === 'restore',
  anyTop: (ops, q, st) => st.depth === 1 && st.clean && (st.next === 'save' || st.prev === 'restore'),
};
const rows = []; const tally = Object.fromEntries(Object.keys(rules).map((k) => [k, { ok: 0, bad: 0, bounds: 0, badCases: [] }]));
const T0 = performance.now();
for (const [sn, sub] of Object.entries(subjects)) for (const [pn, sp0] of Object.entries(specs)) {
  if (performance.now() - T0 > 120000) break;
  const a = I0.prepare({ ...sp0, subject: sub }, { steps: true });
  while (a.step(50));
  const e = a.env;
  for (const [fi, f] of a.plan.frames.entries()) {
    if (f.type === 'rest' || !f.cv) continue;
    const cw = f.cv.width, ch = f.cv.height;
    const mkc = () => { const c = document.createElement('canvas'); c.width = cw; c.height = ch; const x = c.getContext('2d', { willReadFrequently: true }); x.setTransform(cw / e.W, 0, 0, ch / e.H, 0, 0); return [c, x]; };
    const [c0, x0] = mkc(); const r = D.deferCtx(x0); D.paintFrame(r.ctx, e, f); const ops = r.ops.slice(); c0.width = 0;
    const ref = read(f.cv).split(':')[1];
    // state per position q (before op q)
    const N = ops.length / 3, sts = []; let depth = 0; const dirty = [false]; let prev = null;
    for (let q = 0; q < N; q++) {
      let next = null; for (let j = q; j < N; j++) if (!ops[j * 3 + 2]) { next = ops[j * 3]; break; }
      sts.push({ depth: dirty.length - 1, clean: !dirty.includes(true), next, prev });
      const k = ops[q * 3]; if (!ops[q * 3 + 2]) { if (k === 'save') dirty.push(false); else if (k === 'restore') { if (dirty.length > 1) dirty.pop(); } else if (/^(translate|rotate|scale|transform|setTransform|resetTransform|clip)$/.test(k)) dirty[dirty.length - 1] = true; prev = k; }
    }
    const reads = new Set(); for (let q = 1; q < N; q++) if (rules.anyTop(ops, q, sts[q])) reads.add(q);
    const run = (rd) => { const [c, x] = mkc(); const g = []; let t = performance.now(); for (let q = 0; q < N; q++) { if (rd.has(q)) { x.getImageData(0, 0, 1, 1); const t2 = performance.now(); g.push(t2 - t); t = t2; } const k = ops[q * 3]; if (ops[q * 3 + 2]) x[k] = ops[q * 3 + 1]; else x[k](...ops[q * 3 + 1]); } x.getImageData(0, 0, 1, 1); g.push(performance.now() - t); c.width = 0; return g; };
    run(new Set()); // warm
    const one = run(new Set())[0], gs = run(reads);
    rows.push(`${sn}/${pn}#${fi} ${f.type} ops ${N} one ${one.toFixed(1)} groups ${gs.map((v) => v.toFixed(1)).join('+')}`);
  }
  free(a);
}
return rows;
