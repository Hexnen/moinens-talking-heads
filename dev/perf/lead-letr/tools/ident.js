const B = '/modules/moinens-talking-heads/scripts/spectacle/';
const [K, P, IL, SW] = await Promise.all(['intro-kit.mjs', 'player.mjs', 'intro-layout.mjs', 'stand-warm.mjs'].map(f => import(B + f)));
for (let i = 0; i < 60 && (SW.standWarmStats().running || !SW.standWarmStats().passes.length); i++) await new Promise(r => setTimeout(r, 500));
const st = SW.standWarmStats();
const url = 'moinens-talking-heads/poses/zz-leadperf-omni.png';
const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
const a = await P.decodeOnce(url), b = await P.decodeOnce(url);
K.nameBitmap(a.pic, url);
const g = K.figureGeom(a.pic, W, H, IL.introComposition('cut-in', W, H, { quote: false }));
const warmedBefore = K.hasStand(a.pic, g);
const keyOf = (v, w, h, q) => { const comp = IL.introComposition(v, w, h, { quote: q }); const gg = K.figureGeom(a.pic, w, h, comp); return K.standKey(a.pic, gg); };
const keys = {};
for (const v of ['cut-in', 'collage', 'press', 'drop', 'smash', 'super', 'page']) for (const [w, h] of [[W, H], [1920, 1080], [1280, 720], [2560, 1440]]) for (const q of [false, true]) keys[`${v} ${w}x${h} q${+q}`] = keyOf(v, w, h, q);
const distinct = [...new Set(Object.values(keys))];
const c1 = K.standIn('ident-load', a.pic, g);              // the kept one (made by the warm-up at load) if warmedBefore
const c2 = K.standIn('ident-now', b.pic, g);               // b is unnamed: its own key -> a stand-in made right now
const d1 = c1.getContext('2d').getImageData(0, 0, c1.width, c1.height).data, d2 = c2.getContext('2d').getImageData(0, 0, c2.width, c2.height).data;
let diff = 0, maxd = 0; for (let i = 0; i < d1.length; i++) { const d = Math.abs(d1[i] - d2[i]); if (d) { diff++; if (d > maxd) maxd = d; } }
let opaque = 0; for (let i = 3; i < d1.length; i += 4) if (d1[i] > 0) opaque++;
const res = { warmedBefore, same: c1 !== c2, size1: [c1.width, c1.height], size2: [c2.width, c2.height], bytes: d1.length, diffBytes: diff, maxDelta: maxd, opaqueFrac: +(opaque / (d1.length / 4)).toFixed(3), distinctKeys: distinct.length, keySample: distinct, warmDone: st.done.map(u => u.split('/').pop()), passes: st.passes };
try { b.own && b.pic.bitmap.close(); } catch {}
return res;
