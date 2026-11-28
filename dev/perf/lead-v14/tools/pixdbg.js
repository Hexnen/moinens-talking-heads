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
const mk = () => NEW.createImpact(L, tools());
const runStep = (I, sp, ms) => { const a = I.prepare(sp, { steps: true }); for (let k = 0; k < 20000 && a.step(ms); k++); const r = sig(a); free(a); return r; };
const plainOf = (I, sp) => { const a = I.prepare(sp); const r = sig(a); free(a); return r; };
const res = {};
for (const [sn, pn] of [['stand', 'crit'], ['token', 'intro'], ['token', 'ko']]) {
  if (!subjects[sn]) continue;
  const sp = { ...specs[pn], subject: subjects[sn] };
  const p1 = plainOf(mk(), sp), p2 = plainOf(mk(), sp), sInf = runStep(mk(), sp, Infinity), s03 = runStep(mk(), sp, 0.3), s03b = runStep(mk(), sp, 0.3), s5 = runStep(mk(), sp, 5);
  const d = (x) => x.map((v, i) => (v === p1[i] ? '.' : 'X')).join('');
  res[`${sn}/${pn}`] = { types: p1.map((v) => v.split(' ')[0]).join(','), plain2: d(p2), stepInf: d(sInf), step03: d(s03), step03b: d(s03b), step5: d(s5), s03vs03b: s03.map((v, i) => (v === s03b[i] ? '.' : 'X')).join('') };
}
return res;
