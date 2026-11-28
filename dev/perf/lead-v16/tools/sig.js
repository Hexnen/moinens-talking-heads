// Look identity (lead v13, reused by lead v16 with a second DOM snapshot at +1200 ms): one intro played locally with a FIXED show id (so every seed is the same), and at the show's
// start + 40 ms its signature: the intro root's DOM (tags, classes, inline styles, text), every WAAPI animation (keyframes,
// timing, start relative to the show's 0), a pixel hash of every canvas under the root (the panel, the figure, LETR's impact
// drawings painted ahead) and of the stand-in, and the LETR word calls (text, place, start). Prefix: window.__VAR, __ACTOR.
await new Promise(r => setTimeout(r, 25000));
const VAR = window.__VAR, B = '/modules/moinens-talking-heads/scripts/spectacle/';
const [P, S, D, A] = await Promise.all(['player.mjs', 'show-state.mjs', 'intro-data.mjs', 'adapter.mjs'].map(f => import(B + f)));
const L = P.letters();
const words = [];
const play0 = L.play;
L.play = function (text, o = {}) { words.push({ text, at: o.at && { x: +(+o.at.x).toFixed(2), y: +(+o.at.y).toFixed(2) }, size: o.size && +(+o.size).toFixed(2), startIn: o.startAt != null ? Math.round(o.startAt - (window.__s0 ?? 0)) : null, parent: o.parent?.className ?? null }); return play0.apply(this, arguments); };
const doc = await fromUuid(window.__ACTOR), { token, actor } = A.docsOf(doc), t = token ?? actor;
const payload = D.introPayload(A.recordOf(t), A.introOf(t), A.ownIntroOf(t), VAR);
const len = game.settings.get('moinens-talking-heads', 'introLength');
const { show } = S.startShow(null, { kind: 'intro', payload, tableMs: S.clampLength('intro', len) }, { now: P.tableNow(), lead: S.clampLead(game.settings.get('moinens-talking-heads', 'spectacleLead')), newId: () => 'pv16sig' });
window.__s0 = P.toPage(show.at);
P.lookOf('intro')?.prepare?.(show.payload, { warm: P.warm, startPage: P.toPage(show.at), letters: L, showId: show.id, tableMs: show.tableMs, reduced: P.seatReduced() })?.catch?.(() => {});
P.playLocal(show);
await new Promise(r => setTimeout(r, Math.max(0, window.__s0 + 40 - performance.now())));
const root = document.querySelector('.mth-spectacle');
const hash = (c) => { try { const x = c.getContext('2d', { willReadFrequently: true }) ?? null; if (!x || !c.width || !c.height) return `${c.width}x${c.height}:-`; const d = x.getImageData(0, 0, c.width, c.height).data; let h = 2166136261 >>> 0; for (let i = 0; i < d.length; i += 1) { h ^= d[i]; h = Math.imul(h, 16777619) >>> 0; } return `${c.width}x${c.height}:${h.toString(16)}`; } catch (e) { return `${c.width}x${c.height}:err`; } };
const dom = [];
const walk = (n, depth) => { if (n.nodeType === 3) { if (n.textContent.trim()) dom.push(`${depth}#text ${n.textContent}`); return; } if (n.nodeType !== 1) return; const at = [...n.attributes].filter(a => a.name !== 'data-show').map(a => `${a.name}=${a.value}`).join(' '); dom.push(`${depth}<${n.tagName.toLowerCase()} ${at}>`); for (const c of n.childNodes) walk(c, depth + 1); };
walk(root, 0);
const s0 = window.__s0;
const anims = root.getAnimations({ subtree: true }).map(a => { const e = a.effect; const tg = e?.target; return { target: tg ? `${tg.tagName}.${tg.getAttribute('class') ?? ''}` : null, kf: JSON.stringify(e?.getKeyframes?.()), timing: JSON.stringify(e?.getTiming?.()), start: a.startTime == null ? null : +(a.startTime - s0).toFixed(1) }; });
const canv = [...root.querySelectorAll('canvas')].map(c => `${c.getAttribute('class') ?? ''} ${hash(c)}`);
const stand = [...document.querySelectorAll('.mth-in-standin canvas')].map(hash);
await new Promise(r => setTimeout(r, Math.max(0, s0 + 1200 - performance.now())));
const dom2 = []; { const keep = dom.splice(0); walk(document.querySelector('.mth-spectacle') ?? document.createElement('i'), 0); dom2.push(...dom.splice(0)); dom.push(...keep); }
const out = { var: VAR, w: innerWidth, h: innerHeight, lead16: localStorage.getItem('mth.leadV16'), dom, dom2, anims, canv, stand, words };
await new Promise(r => setTimeout(r, len + 1500));
await game.settings.set('moinens-talking-heads', P.SHOW_SETTING, {}).catch(() => {});
return out;
