// lead v15: LETR's impact drawings on the software path (1.9.30, paint omitted) vs the graphics-card path (1.9.31 paint: "gpu"), the same
// calls (intro's own Omni-Man stand-in made and placed as the intro does; also a visible token and a point with other kinds, for the record).
// Per drawing: the step costs on the page's thread (each prepare step timed), and the pixels read back whole: mean |diff| per channel,
// share of pixels whose largest channel differs by > 8 / > 32, max. Drawings of the intro spec come back as PNG data URLs (cpu, gpu, diff x4)
// for side-by-side stills. Run with ev.mjs on a lane page (headful: the real graphics card).
const B = '/modules/moinens-talking-heads/scripts/spectacle/';
const [K, P, IL] = await Promise.all(['intro-kit.mjs', 'player.mjs', 'intro-layout.mjs'].map(f => import(B + f)));
const NEW = await import('/modules/moinen-maps/scripts/letters/impact/index.mjs');
const L = globalThis.MoinenLetters;
const tools = () => ({ state: { flashLog: [] } });
const url = 'moinens-talking-heads/poses/zz-leadv15-omni.png';
const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
const a0 = await P.decodeOnce(url);
const out = { W, H, dpr: devicePixelRatio, cases: [], png: {} };
const comps = ['cut-in', 'drop', 'smash', 'page', 'collage', 'super', 'press'];
const read = (c) => { const x = c.getContext('2d', { willReadFrequently: true }); return x.getImageData(0, 0, c.width, c.height).data; };
const frame = () => new Promise((r) => requestAnimationFrame(r));
async function run(I, spec, steps) {
  const a = I.prepare(spec, { steps: true });
  const t = [];
  while (!a.done) { await frame(); const t0 = performance.now(); const more = a.step(steps); t.push(performance.now() - t0); if (!more) break; }
  await new Promise((r) => setTimeout(r, 300));   // the card's snapshots settle
  return { a, t };
}
const tok = canvas?.tokens?.placeables?.find((t) => t.visible);
const extra = [
  ['token/crit', { kind: 'crit', magnitude: 1.9, seed: 'pix-crit', dir: 0.4 }, tok],
  ['token/hit', { kind: 'hit', magnitude: 1.1, seed: 'pix-hit' }, tok],
  ['point/blast', { kind: 'blast', magnitude: 1.5, seed: 'pix-blast' }, { x: Math.round(W * 0.55), y: Math.round(H * 0.45) }],
  ['token/ko', { kind: 'ko', magnitude: 2, seed: 'pix-ko' }, tok]
];
const jobs = comps.map((v) => {
  const g = K.figureGeom(a0.pic, W, H, IL.introComposition(v, W, H, { quote: true }));
  const stand = K.standIn('pixgpu', a0.pic, g); K.standAt(stand, g);
  return [`stand/${v}`, { ...K.hitSpec('pixgpu-' + v) }, stand, true];
}).concat(extra.filter((x) => x[2]));
for (const [name, sp0, sub, keepPng] of jobs) {
  if (name.startsWith('stand/')) { const v = name.slice(6); const g = K.figureGeom(a0.pic, W, H, IL.introComposition(v, W, H, { quote: true })); K.standAt(K.standIn('pixgpu', a0.pic, g), g); }
  const base = { ...sp0, subject: sub }; delete base.paint;
  const Ic = NEW.createImpact(L, tools()), Ig = NEW.createImpact(L, tools());
  const C = await run(Ic, base, 1.0), G = await run(Ig, { ...base, paint: 'gpu' }, 1.0);
  const row = { name, gpuEnv: !!G.a.env?.gpu, stepsCpu: C.t.length, maxCpu: +Math.max(...C.t).toFixed(2), stepsGpu: G.t.length, maxGpu: +Math.max(...G.t).toFixed(2), frames: [] };
  for (const [i, f] of C.a.plan.frames.entries()) {
    const g = G.a.plan.frames[i];
    if (!f.cv || !g?.cv || f.type === 'rest') continue;
    const A = read(f.cv), Bp = read(g.cv); let s = 0, n8 = 0, n32 = 0, mx = 0, n = 0;
    const diff = new Uint8ClampedArray(A.length);
    for (let k = 0; k < A.length; k += 4) { let m = 0; for (let c = 0; c < 4; c++) { const d = Math.abs(A[k + c] - Bp[k + c]); s += d; if (d > m) m = d; } if (m > 8) n8++; if (m > 32) n32++; if (m > mx) mx = m; n++; const v = Math.min(255, m * 4); diff[k] = v; diff[k + 1] = v; diff[k + 2] = v; diff[k + 3] = 255; }
    row.frames.push({ i, type: f.type, size: `${f.cv.width}x${f.cv.height}`, mean: +(s / (n * 4)).toFixed(3), p8: +(100 * n8 / n).toFixed(3), p32: +(100 * n32 / n).toFixed(3), max: mx });
    if (keepPng && (name === 'stand/cut-in' || name === 'stand/super' || name === 'stand/press')) {
      const dc = document.createElement('canvas'); dc.width = f.cv.width; dc.height = f.cv.height; dc.getContext('2d').putImageData(new ImageData(diff, dc.width, dc.height), 0, 0);
      const flat = (c) => { const o = document.createElement('canvas'); o.width = c.width; o.height = c.height; const x = o.getContext('2d'); x.fillStyle = '#3a4a5a'; x.fillRect(0, 0, o.width, o.height); x.drawImage(c, 0, 0); return o.toDataURL('image/png'); };
      out.png[`${name.replace('/', '-')}-${i}-${f.type}-cpu`] = flat(f.cv); out.png[`${name.replace('/', '-')}-${i}-${f.type}-gpu`] = flat(g.cv); out.png[`${name.replace('/', '-')}-${i}-${f.type}-diffx4`] = dc.toDataURL('image/png');
    }
  }
  for (const a of [C.a, G.a]) for (const f of a.plan.frames) { if (f.cv) { f.cv.width = 0; f.cv = null; } for (const L0 of f.figEls ?? []) { L0.el.width = 0; } f.figEls = null; }
  out.cases.push(row);
}
return out;
