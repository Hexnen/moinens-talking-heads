// CHARACTER INTRO LOOK (dev/vs-screen-plan.md §4.1, variants: dev/intro-variants.md; the VS look's sibling, look-vs.mjs).
// One look, several VARIANTS (intro-variants.mjs): the payload names the variant the writer chose (every seat plays the
// same one; an unknown id plays the default). Every variant is the same show in a different treatment (layout, camera,
// reveal, typography motion), built from the shared kit (intro-kit.mjs) in the same language: a flat panel in the
// character's colour with sunburst rays from the head and halftone dots, the character with a thick baked ink outline and
// an accent duplicate (pose, else portrait / cutout, else a silhouette), paper-and-ink panel edges, the yellow ribbon with
// the NAME and the title (origin, epithet) on a small black plate read before it (the user 2026-11-25), the catchphrase
// as a speech balloon lettered word by word, the LETR impact frame and the intro sound at the title hit, rumble words with
// the JoJo pose, Titles lettering, ink and Invincible yellow.
//   cut-in  intro-v-cutin.mjs  FLIGHT: a slanted band, the character dashes in trailing afterimages, a lateral tracking
//                              shot through the hold, dashes out (v3)
//   drop    intro-v-drop.mjs   GRAVITY: things fall and land: pillar, figure, the name letter by letter on a ledge,
//                              aftershocks through the hold, the floor gives way (v3)
//   smash   intro-v-smash.mjs  HEARTBEAT: the eyes in a slit, an accelerating heartbeat, the smash out to a splash page,
//                              lub-dub pulses and eye-catch inserts, the shutter closes on the eyes (v3)
//   page    intro-v-page.mjs   READING: a camera reads a comic page P1, P2 (the hit), P3 (the caption), the whole
//                              page (and an inset), the page turns (v3)
// v3 (dev/intro-variants-v3.md): nothing of the hold is shared any more: each variant has its own SCORE
// (intro-score.mjs: its beats, its events over the hold, its text timing, the pose's words in its rhythm, its exit),
// the static version (reduced) is the finished composition with no motion, late joiners get WAAPI delay = beat - offsetMs,
// skip is player.mjs's.
//
// Sync probe: with localStorage "mth.spectacleProbe" = "1" a 12 px magenta square (.mth-intro-probe) cuts in at the
// show's start, top-left (dev/spectacle-sync.mjs reads x 10, y 10).
import { normalizeTimeline } from "./timeline.mjs";
import { introPalette, separatePanel, introText, introComposition, ribbonAt, variantBeats, wordColors, impactColors } from "./intro-layout.mjs";
import { scoreOf } from "./intro-score.mjs";
import { playable } from "./intro-variants.mjs";
import { el, picOf, probeOn, figureGeom, figureCanvas, surfaceStep, claimSurface, releaseSurfaces, titleHit, titleBoxAhead, hitSpec, struckBy, hitKey, hitPoint,
  ahead, menace, menaceOpts, figureTones, standIn, standAt, nameBitmap, showClock, deferAnimations, drainAnimations, rumbleWords, silhouette, wordBox, wordBoxes, wordSpots, figureCover, faceZone, alphaOf, fontSpecs, idle, drop, afterFrames, HIT_HOUSE,
  fitWarmSizes, fitWarmStep, fitScalesOf, liftMount, landMount } from "./intro-kit.mjs";
import { callBeforeStart } from "./impact-ahead.mjs";
import { drawnOn, bendShow, cutMs, HIT_CUT, aheadWave } from "./anime-hit.mjs";
import { runSteps, idleStep } from "./stand-warm.mjs";
import { leadV16On } from "./player.mjs";
import { cutIn } from "./intro-v-cutin.mjs";
import { dropIn } from "./intro-v-drop.mjs";
import { smash } from "./intro-v-smash.mjs";
import { page } from "./intro-v-page.mjs";
import { superMove } from "./intro-v-super.mjs";
import { collage } from "./intro-v-collage.mjs";
import { press } from "./intro-v-press.mjs";

/** The variants' looks by id (intro-variants.mjs INTRO_VARIANTS). */
export const VARIANT_LOOKS = Object.freeze({ "cut-in": cutIn, drop: dropIn, smash, page, collage, super: superMove, press });
const variantOf = (p) => VARIANT_LOOKS[playable(p?.variant)] ?? cutIn;
const wordsOf = (p) => (p?.quote ? p.quote.split(/\s+/).filter(Boolean) : []);
/** The variant's own score (intro-score.mjs): its events over the whole show, from the timeline and the texts. */
/** v6: the variant's word look in this show's colours (intro-layout wordColors: its own default when the colour that
 *  feeds it was not picked); the id carries the colours (the spot search's box memo). */
const lookFor = (V, pal) => { if (!V.wordLook) return null; const colors = wordColors(V.id, pal); return { ...V.wordLook, colors, id: `${V.wordLook.id}:${colors.join("")}` }; };
const scoreFor = (V, tl, p, pose) => scoreOf(V.id, tl, { words: wordsOf(p).length, pose, quote: wordsOf(p).length > 0, letters: introText(p).main.replace(/\s+/g, "").length });

/* ---------------- the look ---------------- */
/* lead v13 (dev/intro-perf-lead-v13.md): `split` (a premount) leaves the rumble words' spot search and their LETR calls to
   `later` (comicIntro.mount runs it two frames on, still well before the start: the words wait for their own start on the
   show's clock), so the mount's one task is shorter; -> { handles, later } (later() -> the words' handles). Unsplit: one
   list as before. */
function mountIntro(ctx, W, H, dpr, seed, split = false) {
  const { root, payload: p, timeline: tl } = ctx;
  showClock(ctx.startPage);                                                  // v7 perf: every animation on the show's clock
  const V = variantOf(p);
  const posePic = picOf(ctx, p.pose), pic = posePic ?? picOf(ctx, p.img);     // ctx.picture may wrap anew per call
  nameBitmap(posePic, p.pose); if (!posePic) nameBitmap(pic, p.img);            // the stand-in kept by file (dev/intro-perf-lead-letr.md)
  // v10 (critique A5): the panel in the own colour, deepened until the figure separates from it (prepare: the same)
  const pal = separatePanel(introPalette(p.color, p.color2), figureTones(pic));
  const { main, kicker } = introText(p);                                     // the name big, the title on the plate
  root.classList.add("mth-in", `mth-in-v-${V.id}`);
  root.dataset.variant = V.id;
  // v6: the secondary's roles too (styles/spectacle.css: the strip, the letters on black, the card, the text on them)
  for (const [k, v] of Object.entries({ base: pal.base, ray: pal.ray, dot: pal.dot, dark: pal.dark, accent: pal.accent, sec: pal.sec, "sec-ink": pal.secInk,
    "sec-lit": pal.secLit, card: pal.card, "card-ink": pal.cardInk })) root.style.setProperty(`--in-${k}`, v);
  if (probeOn()) root.append(el("div", "mth-intro-probe"));
  // layers: dim (the scene behind), cam > stage (the composition), over (a variant's own layer over it), fx (the impact
  // frame), letters (LETR words)
  const dim = el("div", "mth-in-dim"), cam = el("div", "mth-in-cam"), stage = el("div", "mth-in-stage"), over = el("div", "mth-in-over"), fx = el("div", "mth-in-fx"), letters = el("div", "mth-in-letters");
  cam.append(stage);
  root.append(dim, cam, over, fx, letters);

  const quoteWords = wordsOf(p);
  const ex = scoreFor(V, tl, p, !!posePic);
  const comp = introComposition(V.id, W, H, { quote: quoteWords.length > 0 });
  const g = figureGeom(pic, W, H, comp);
  const S = { W, H, dpr, pal, comp, g, pic, posed: !!posePic, main, kicker, quoteWords, ex, rib: ribbonAt(W, H, comp.ribbon), seed, look: lookFor(V, pal), layers: { root, dim, cam, stage, over, fx, letters } };
  // lead v16 (dev/intro-perf-lead-v16.md): a premount builds with its tree out of style and layout; the text is fitted
  // outside it (intro-kit lifted), the tree is styled and laid out once in the next frame
  const lift = split && leadV16On();
  if (lift) liftMount(root);
  let lay;
  try { lay = V.mount(ctx, S) ?? {}; } finally { if (lift) landMount(root); }
  // v10 (critique A3): the struck figure is LETR's subject (the stand-in prepare made, or made now)
  const hit = lay.titleBox ? titleHit(ctx, fx, hitBox(V, comp, g, lay.titleBox, W, H), seed, W, H, V.impact ?? HIT_HOUSE, impactColors(V.id, pal, figureTones(pic)), struck(seed, pic, V, g, W, H, comp, pal, ctx.letters?.impact)) : null;
  // the drawn cut's wave: the composition gives round the blow once the last drawing has gone (the LETR words stay as they are)
  const b = hit ? hitBox(V, comp, g, lay.titleBox, W, H) : null;
  const wave = hit ? bendShow(root, over.childElementCount ? [cam, over] : [cam], { at: { x: b.x + b.w / 2, y: b.y + b.h / 2 }, W, H, from: ctx.startPage + tl.clashMs + cutMs(HIT_CUT), hit }) : null;
  if (split) return { handles: [...(hit ? [hit, wave] : []), ...(lay.handles ?? [])], later: () => rumble(ctx, S, lay, seed) };
  return [...(hit ? [hit, wave] : []), ...rumble(ctx, S, lay, seed), ...(lay.handles ?? [])];
}
/** The struck figure for LETR (stand-in.mjs), or null (the anchor box is the subject). Where the drawn cut plays, a framed
 *  portrait and the silhouette of a missing picture are figures too. */
function struck(showId, pic, V, g, W, H, comp, pal, I) {
  const at = V.standGeom ? V.standGeom(g, W, H, comp) : g;
  if (!drawnOn(I)) return standIn(showId, pic, at);
  return standIn(showId, pic, pic?.bitmap ? at : { ...at, paint: (w, h) => silhouette(w, h, pal.accent), paintKey: `sil:${pal.accent}` }, { big: true });
}
/** The impact's anchor: a small box at the variant's point (comp.hit), held inside the window's middle. */
const hitBox = (V, comp, g, titleBox, W, H) => { const p = comp.hit ? comp.hit(g, titleBox) : { x: titleBox.x + titleBox.w / 2, y: titleBox.y + titleBox.h / 2 }; return hitPoint(p.x, p.y, W, H, V.hitBox); };
/** The rumble words (with the pose): two spots in the variant's word zones (lay.words { zones, parents, near, near2 }), in
 *  free space: off the figure's pixels, its face and neck, the balloon, the name, the plate and the variant's own
 *  keep-offs, away from the window's edges by what the camera's push adds. The words alternate between the spots (the old
 *  one leaves while the new one lands); each spot is searched for the biggest word that will stand there (L.measure's
 *  standing ink), a word too big for any spot is left out, and where only one spot is found a word never lands on the one
 *  still leaving. */
function rumble(ctx, S, lay, seed) {
  const { W, H, g, pic, ex } = S;
  const L = ctx.letters, wl = lay.words;
  if (!wl || ctx.reduced || !ex.menace.length || !L?.word) return [];
  const look = S.look ?? null;
  const boxes = wordBoxes(L, seed, ex, H, look), n = boxes.length;
  if (!n) return [];
  const grow = (r, kx, ky) => r && { x: r.x - kx, y: r.y - ky, w: r.w + 2 * kx, h: r.h + 2 * ky };
  const keepOff = [faceZone(g, H), grow(lay.titleBox, W * 0.02, H * 0.03), grow(lay.kickBox, W * 0.01, H * 0.02), grow(lay.balloon, W * 0.01, H * 0.015), ...(lay.keepOff ?? [])];
  const cover = wl.cover ?? ((r) => figureCover(pic, g, r, Math.max(4, g.h * 0.022)));   // a variant whose word zone shows another view of the figure gives its own
  const near = wl.near ?? { x: g.x + g.w / 2, y: g.y + g.h * 0.55 };
  const mx = wl.mx ?? Math.max(6, W * 0.07), my = wl.my ?? Math.max(6, H * 0.05);       // a zone drawn under a camera gives its own margins
  const [z0, z1] = wl.zones;
  // one spot for the words of one parity: tried at the biggest of them, then smaller (the bigger ones dropped)
  const spotFor = (zone, idx, extra, nr) => {
    const sizes = [...new Set(idx.map((i) => i))].sort((a, b) => boxes[b].w * boxes[b].h - boxes[a].w * boxes[a].h);
    for (const i of sizes) {
      const fit = idx.filter((j) => boxes[j].w <= boxes[i].w + 0.5 && boxes[j].h <= boxes[i].h + 0.5);
      const r = wordSpots({ W, H, zone, wordW: boxes[i].w, wordH: boxes[i].h, keepOff: [...keepOff, ...extra], cover, near: nr, mx, my })[0];
      if (r) return { r, fit: new Set(fit) };
    }
    return null;
  };
  const even = boxes.map((_, i) => i).filter((i) => i % 2 === 0), odd = boxes.map((_, i) => i).filter((i) => i % 2 === 1);
  const A = z0 ? spotFor(z0, even, [], near) : null;
  const B = odd.length ? spotFor(z1 ?? z0, odd, A ? [A.r] : [], z1 ? (wl.near2 ?? near) : near) : null;
  const pA = wl.parents[0], pB = z1 ? (wl.parents[1] ?? wl.parents[0]) : wl.parents[0];
  const spots = [], parents = [], busy = new Map();                         // spot -> the time its last word has left
  const fits = (sp, i) => sp && (sp.fit.has(i) || (boxes[i].w <= sp.r.w + 0.5 && boxes[i].h <= sp.r.h + 0.5));
  for (let i = 0; i < n; i++) {
    const pref = i % 2 ? [[B, pB], [A, pA]] : [[A, pA], [B, pB]];                 // its own spot first, else the other one
    const free = (sp) => sp && ex.menace[i] >= (busy.get(sp) ?? -Infinity);
    const got = pref.find(([sp]) => fits(sp, i) && free(sp));
    // v7 (judge v6: live, cut-in's third boom word was wider than its spot and got none): a free spot takes a word too big
    // for it lettered smaller, down to two thirds of its size
    const kOf = (sp) => Math.min(1, sp.r.w / Math.max(1, boxes[i].w), sp.r.h / Math.max(1, boxes[i].h));
    const shrunk = got ? null : pref.find(([sp]) => free(sp) && kOf(sp) >= 0.66);
    const pick = got ?? shrunk;
    spots.push(got ? got[0].r : shrunk ? { ...shrunk[0].r, k: kOf(shrunk[0]) } : null); parents.push(pick ? pick[1] : pA);
    if (shrunk) busy.set(shrunk[0], ex.menaceEnd[i] ?? ex.menace[i] + 1000);
    if (got) busy.set(got[0], ex.menaceEnd[i] ?? ex.menace[i] + 1000);
  }
  // v6 (judge v5 D9: the cut-in's third boost brought no word): a word left without a spot (bigger than the spot of its
  // parity, or that spot still taken) gets a spot of its own at its own size, clear of every word standing with it
  for (let i = 0; i < n; i++) {
    if (spots[i]) continue;
    const t = ex.menace[i], e = ex.menaceEnd[i] ?? t + 1000;
    const alive = spots.filter((r, j) => r && j !== i && ex.menace[j] < e && (ex.menaceEnd[j] ?? ex.menace[j] + 1000) > t);
    // v6 (page, P3 beside the caption: no word at 3 or 4.5 s): a word too big for every free place there is lettered
    // smaller, down to two thirds of its size, before it is dropped
    fit: for (const k of [1, 0.82, 0.66]) for (const [zone, parent, nr] of [[z0, pA, near], [z1 ?? z0, pB, z1 ? (wl.near2 ?? near) : near]]) {
      if (!zone) continue;
      const r = wordSpots({ W, H, zone, wordW: boxes[i].w * k, wordH: boxes[i].h * k, keepOff: [...keepOff, ...alive], cover, near: nr, mx, my })[0];
      if (r) { spots[i] = k < 1 ? { ...r, k } : r; parents[i] = parent; break fit; }
    }
  }
  // v7: still none (live: cut-in's third boom word measured 484 x 260 px at 900 px tall, twice its spot): the spot of its
  // parity (or the other) that is free by then takes it at its own spot's size, down to half its size
  for (let i = 0; i < n; i++) {
    if (spots[i]) continue;
    const t = ex.menace[i];
    for (const [sp, parent] of i % 2 ? [[B, pB], [A, pA]] : [[A, pA], [B, pB]]) {
      if (!sp) continue;
      const busyTill = Math.max(-Infinity, ...spots.map((r, j) => (r && j !== i && (r === sp.r || (r.x === sp.r.x && r.y === sp.r.y)) ? (ex.menaceEnd[j] ?? ex.menace[j] + 1000) : -Infinity)));
      const k = Math.min(1, sp.r.w / Math.max(1, boxes[i].w), sp.r.h / Math.max(1, boxes[i].h));
      if (t >= busyTill && k >= 0.5) { spots[i] = { ...sp.r, k }; parents[i] = parent; break; }
    }
  }
  lay.spots = spots;
  return menace(ctx, H, seed, ex, spots, parents, wl.motion ?? null, look);
}

/** Bake ahead during the lead (never into the start): fonts, the picture, the variant's surfaces (one stripe per idle
 *  slot), the figure, the rumble words' plan, then the title hit's impact frame called with the blow at the clash (wave 1
 *  perf P4). opts (index.mjs prepareLook): warm, startPage, letters, showId, tableMs, reduced. */
async function prepare(payload, { warm, startPage = Infinity, letters: L = null, showId = null, tableMs = 0, reduced = false } = {}) {
  const late = () => performance.now() > startPage - 250;
  const W = document.documentElement.clientWidth || innerWidth, H = document.documentElement.clientHeight || innerHeight;
  const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
  const fonts = [];
  try { for (const s of fontSpecs(H)) fonts.push(document.fonts.load(s).catch(() => {})); } catch { /* no font API */ }
  if (!payload) return;
  const V = variantOf(payload);
  const load = async (url) => (!url || /\.svg([?#]|$)/i.test(url) ? null : await warm(url));
  const posePic = await load(payload.pose);
  const pic = posePic ?? (await load(payload.img));
  nameBitmap(posePic, payload.pose); if (!posePic) nameBitmap(pic, payload.img);   // the stand-in kept by file: stand-warm.mjs made it at load (dev/intro-perf-lead-letr.md)
  const comp = introComposition(V.id, W, H, { quote: wordsOf(payload).length > 0 });
  const g = figureGeom(pic, W, H, comp), pal = separatePanel(introPalette(payload.color, payload.color2), figureTones(pic));
  if (posePic) alphaOf(posePic);                                                // the rumble words' free-space mask
  if (pic) figureTones(pic);                                                    // v7: the impact's colours dodge the figure's
  for (const s of V.surfaces(W, H, pal, comp, g, pic, !!posePic)) {   // v12: + posed (page's eye close-up without a pose)
    for (let done = false; !done;) { await idle(); if (late()) return; done = surfaceStep(s.key, s.w, s.h, s.painters, s.stripes); claimSurface(s.key, showId); }
  }
  // lead v16 (dev/intro-perf-lead-v16.md): the quote's fit sizes this variant's mount will try, laid out on a hidden copy if
  // the load's warm-up (stand-warm warmFits) has not (a resized window, a show right after the load), one per idle slot
  const fits = leadV16On() && payload.quote ? fitWarmSizes(H, fitScalesOf(V.id)) : [];
  if (fits.length) {
    await Promise.all(fonts);
    for (const s of fits) { await idle(); if (late()) return; fitWarmStep(s, payload.quote); }
  }
  if (pic) {
    await idle();
    if (late()) return;
    const fig = figureCanvas(pic, g, pal.accent, dpr, null, V.dupDir);
    if (V.warm && !reduced) { await idle(); if (late()) return; V.warm(fig, pal); }   // a variant's own copies of the figure (cut-in: the afterimages)
  }
  // a variant's own layout made ahead (collage: its tile name on a hidden copy; dev/intro-perf-collage.md), opt-in
  if (V.ahead && !reduced) {
    await idle(); if (late()) return;
    let more = null;
    try { more = V.ahead({ W, H, payload, pal, comp }); } catch { /* the mount lays it out */ }
    if (typeof more === "function") { await idle(); try { more(!late()); } catch { /* the mount lays it out */ } if (late()) return; }
  }
  const tl = normalizeTimeline(variantBeats(V.id, tableMs, reduced), tableMs, reduced);
  // the sound words (the pose's, and v5 the variant's own without a pose: a boost's boom, a debris rock, a heartbeat):
  // planned once here (the engine's settle memo serves the mount's play), one per idle slot
  const ex = scoreFor(V, tl, payload, !!posePic), look = lookFor(V, pal);
  if (ex.menace.length && !reduced && L?.word && L?.measure && showId != null) {
    let words = [];
    try { words = rumbleWords(L, String(showId), ex.menace.length, ex.menaceKinds); } catch { /* the mount plans them */ }
    for (const [i, v] of words.entries()) {
      await idle();
      if (late()) return;
      try { L.measure(v.w.text, { ...v.w.play, ...menaceOpts(H, v.key, i, ex.menace[i], ex.menaceEnd[i], look) }); } catch { /* the mount plans it */ }
    }
    try { wordBox(L, String(showId), ex, H, look); } catch { /* the mount measures */ }    // the spot search's box, kept for the mount
  }
  // a variant's own words (smash: the growl in the bar), planned the same way
  if (!reduced && L?.word && L?.measure && showId != null && V.extraWords) {
    let more = [];
    try { more = V.extraWords(L, String(showId), H, tl); } catch { /* the mount plans them */ }
    for (const w of more) {
      await idle();
      if (late()) return;
      try { L.measure(w.text, w.opts); } catch { /* the mount plans it */ }
    }
  }
  const I = L?.impact;
  if (!I?.play || reduced || showId == null || !Number.isFinite(startPage)) return;
  await Promise.all(fonts);
  // intro-perf v10 (dev/intro-perf-v10.md): the early call's pieces, one per idle slot, so the call itself is only LETR's
  // play: the title's box (a hidden ribbon laid out: a forced layout), the stand-in (kept per figure),
  // and LETR's figure of it (I.warmFor: worked out in LETR's own idle moment, not in the call's task). Before, all of it
  // ran in the one task of the call, next to LETR painting its first drawing ahead (an 18-30 ms frame of the lead).
  const gone = () => performance.now() > startPage - 100;                         // (callBeforeStart's own cut-off)
  await idle();
  if (gone()) return;
  const { main, kicker } = introText(payload);
  const box = hitBox(V, comp, g, titleBoxAhead(W, H, ribbonAt(W, H, comp.ribbon), comp.text(g), main, kicker, { letters: V.letters }), W, H);
  await idle();
  if (gone()) return;
  const fig = struck(String(showId), pic, V, g, W, H, comp, pal, I);
  const spec = { ...hitSpec(String(showId), V.impact ?? HIT_HOUSE, impactColors(V.id, pal, figureTones(pic)), I), ...struckBy(fig, box) };
  // LETR's figure (warmFor: one piece in LETR's idle moment), then its own-colour art that the shadow frame shows
  // (I.warm: its picture's pixels, a slot of its own); both are kept with the stand-in, which is kept per figure. Their
  // read-backs of the (GPU) stand-in land here, in idle slots, not in LETR's first drawing ahead
  if (fig) {
    try { I.warmFor?.(spec); } catch { /* the play works it out */ }
    await idle();
    if (gone()) return;
    // (the drawn cut shows no such art: its one picture is warmFor's)
    // lead v14 (dev/intro-perf-lead-v14.md): in ~2 ms steps, one per idle slot (LETR 1.9.30 `{ steps: true }`; kept when done,
    // dropped half done when the start comes first: the play works it out); an older LETR does it in the call, as before
    let w = null;
    if (!spec.above) try { w = I.warm?.(fig, { steps: true }); } catch { /* the shadow frame works it out */ }
    await runSteps(w, { stop: gone, slot: idleStep });
    await idle();
  }
  callBeforeStart(startPage, () => {
    if (fig) standAt(fig, V.standGeom ? V.standGeom(g, W, H, comp) : g);   // one stand-in serves every box: this show's
    ahead.call(showId, I, spec, { key: hitKey(W, H, box), blowAt: startPage + tl.clashMs });
  });
  await aheadWave(I, late);
}

export const comicIntro = {
  id: "comic-intro",
  variants: VARIANT_LOOKS,
  prepare,
  /** The show ended or was dropped before its mount: the impact called ahead for it goes (player.mjs finish). */
  release: (showId) => { ahead.drop(showId); releaseSurfaces(showId); },
  timeline: (payload, { tableMs, reduced }) => variantBeats(variantOf(payload).id, tableMs, reduced),
  /** v7 perf: player.mjs mounts this look this long before its start (the root invisible), so its build is done in the lead. */
  premountMs: 320,
  /** lead v16 (dev/intro-perf-lead-v16.md): drawn at an invisible opacity for the lead's last 150 ms (player.mjs rasterPlan),
   *  so Chrome paints and rasters it there, after the mount's frames, not in the show's first frames. */
  rasterAheadMs: 150,
  mount(ctx) {
    const { root } = ctx;
    const W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const seed = String(root.dataset.show ?? "intro");
    // v7 perf: a premount (player.mjs, the root invisible until the start) queues the animations and creates them a few
    // per frame in the lead (intro-kit drainAnimations): v6's 13-16 ms mount task (85 % Element.animate) at the start
    showClock(ctx.startPage);                                                // before the queue opens (it queues only on a pinned clock)
    if (ctx.premount) deferAnimations();
    let handles, later = null, gone = false;
    const split = !!ctx.premount && ctx.startPage - performance.now() > 100;     // (a short premount keeps them in its task)
    try { if (split) ({ handles, later } = mountIntro(ctx, W, H, dpr, seed, true)); else handles = mountIntro(ctx, W, H, dpr, seed); }
    finally { if (ctx.premount) drainAnimations({ deadline: ctx.startPage - 12, alive: () => root.isConnected, defer: true }); }
    // lead v13: the premount's rumble words two frames on (the queued animations start one frame on: drainAnimations defer)
    if (later) afterFrames(2, () => { if (gone || !root.isConnected) return; try { handles.push(...later()); } catch (e) { console.warn("moinens-talking-heads | intro words", e); } });
    return { destroy() {
      gone = true;
      for (const h of handles) { try { h.stop?.(); } catch { /* gone */ } }
      // the show is over: its window-sized panel and other own canvases release their pixels now (wave 1 perf P5); the
      // cached figure stays for the next show; LETR's canvases (fx layer) are the engine's
      for (const c of root.querySelectorAll?.(".mth-in-stage canvas") ?? []) drop(c);
      for (const c of root.querySelectorAll?.(".mth-in-over canvas") ?? []) drop(c);
    } };
  }
};
