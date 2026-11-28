// lead v15 film: one intro played locally on this seat with a FIXED show id (so every seed is the same) in LETR's software paint
// ("cpu", the old path) or the graphics-card paint ("gpu"). Used as a record-player action: (async () => { ... })() with __VAR, __MODE,
// __ACTOR, __ID set first. Returns the show's start on the system clock (s) and what LETR painted.
const B = '/modules/moinens-talking-heads/scripts/spectacle/';
const [P, S, D, A] = await Promise.all(['player.mjs', 'show-state.mjs', 'intro-data.mjs', 'adapter.mjs'].map(f => import(B + f)));
if (!document.getElementById("mth-rec-css")) { const s = document.createElement("style"); s.id = "mth-rec-css"; s.textContent = "#notifications{display:none!important}"; document.head.append(s); }
if (window.__MODE === 'cpu') localStorage.setItem('mth.letrPaint', 'cpu'); else localStorage.removeItem('mth.letrPaint');
const L = P.letters(), I = L.impact, k0 = I.stats.gpuKicks ?? 0, p0 = I.stats.painted;
const play0 = I.play; let blowAt = null, paint = null; I.play = function (spec, ...r) { if (spec && Number.isFinite(spec.blowAt)) { blowAt = spec.blowAt; paint = spec.paint ?? null; } return play0.call(this, spec, ...r); };
const LK = P.lookOf('intro'), m0 = LK.mount; LK.mount = function (ctx, ...r) { try { if (ctx?.root?.dataset && window.__SEED) ctx.root.dataset.show = window.__SEED; } catch {} return m0.call(this, ctx, ...r); };   // one seed for both modes (a show id plays once per page)
const doc = await fromUuid(window.__ACTOR), { token, actor } = A.docsOf(doc), t = token ?? actor;
const payload = D.introPayload(A.recordOf(t), A.introOf(t), A.ownIntroOf(t), window.__VAR);
const len = game.settings.get('moinens-talking-heads', 'introLength');
const { show } = S.startShow(null, { kind: 'intro', payload, tableMs: S.clampLength('intro', len) }, { now: P.tableNow(), lead: S.clampLead(game.settings.get('moinens-talking-heads', 'spectacleLead')), newId: () => window.__ID });
const s0 = P.toPage(show.at);
P.lookOf('intro')?.prepare?.(show.payload, { warm: P.warm, startPage: s0, letters: L, showId: show.id, tableMs: show.tableMs, reduced: P.seatReduced() })?.catch?.(() => {});
P.playLocal(show);
await new Promise(r => setTimeout(r, Math.max(0, s0 + show.tableMs + 600 - performance.now())));
localStorage.removeItem('mth.letrPaint'); I.play = play0; LK.mount = m0;
return { blow: blowAt != null ? (blowAt - s0) / 1000 : null, paint, start: (Date.now() - (performance.now() - s0)) / 1000, ms: show.tableMs, mode: window.__MODE, kicks: (I.stats.gpuKicks ?? 0) - k0, painted: I.stats.painted - p0, gl: (() => { try { const g = document.createElement('canvas').getContext('webgl'); const x = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(x.UNMASKED_RENDERER_WEBGL); } catch { return null; } })() };
