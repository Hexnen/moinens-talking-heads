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
const res = {};
for (const [sn, pn, fi] of [['stand', 'crit', 4], ['stand', 'intro', 1], ['token', 'crit', 4]]) {
  if (!subjects[sn]) continue;
  const a = I0.prepare({ ...specs[pn], subject: subjects[sn] }, { steps: true });
  while (a.step(50));
  const e = a.env, f = a.plan.frames[fi];
  const c0 = document.createElement('canvas'); c0.width = f.cv.width; c0.height = f.cv.height; const x0 = c0.getContext('2d', { willReadFrequently: true });
  const r = D.deferCtx(x0); D.paintFrame(r.ctx, e, f); c0.width = 0;
  const srcs = new Set(); for (let k = 0; k < r.ops.length; k += 3) if (r.ops[k] === 'drawImage') srcs.add(r.ops[k + 1][0]);
  res[`${sn}/${pn}#${fi}`] = [...srcs].map((y) => { let attrs = null, ctype = null; try { const cx = y.getContext && (y.getContext('2d')); attrs = cx?.getContextAttributes?.(); ctype = cx ? '2d' : null; } catch (err) { ctype = 'other:' + err.message; }
    let same = null; try { const t = document.createElement('canvas'); t.width = y.width; t.height = y.height; const tx = t.getContext('2d', { willReadFrequently: true }); tx.drawImage(y, 0, 0); const h1 = fnv(tx.getImageData(0, 0, t.width, t.height).data); const t2 = document.createElement('canvas'); t2.width = y.width; t2.height = y.height; const tx2 = t2.getContext('2d', { willReadFrequently: true }); tx2.drawImage(y, 0, 0); const h2 = fnv(tx2.getImageData(0, 0, t.width, t.height).data); same = h1 === h2; } catch {}
    return { kind: y.constructor.name, w: y.width, h: y.height, isStand: y === subjects.stand, wrf: attrs?.willReadFrequently, ctype, stableCopy: same, inDom: !!y.isConnected }; });
  free(a);
}
return res;
