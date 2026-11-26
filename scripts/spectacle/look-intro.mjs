// CHARACTER INTRO LOOK (dev/vs-screen-plan.md §4.1, variants: dev/intro-variants.md; the VS look's sibling, look-vs.mjs).
// One look, several VARIANTS (intro-variants.mjs): the payload names the variant the writer chose (every seat plays the
// same one; an unknown id plays the default). Every variant is the same show in a different treatment (layout, camera,
// reveal, typography motion), built from the shared kit (intro-kit.mjs) in the same language: a flat panel in the
// character's colour with sunburst rays from the head and halftone dots, the character with a thick baked ink outline and
// an accent duplicate (pose, else portrait / cutout, else a silhouette), paper-and-ink panel edges, the yellow ribbon with
// the NAME and the title (origin, epithet) on a small black plate read before it (the user 2026-11-25), the catchphrase
// as a speech balloon lettered word by word, the LETR impact frame and the intro sound at the title hit, rumble words with
// the JoJo pose, Titles lettering, ink and Invincible yellow.
//   cut-in  intro-v-cutin.mjs  a slanted band across the screen, the character cuts in from the left (the original)
//   drop    intro-v-drop.mjs   a tall panel falls from above on the right, the character rises into it, the name lands
//                              letter by letter on a ribbon from the left
//   smash   intro-v-smash.mjs  the eyes in a letterbox slit, then a smash zoom out to a full splash page
//   page    intro-v-page.mjs   a comic page assembles: a close-up panel, the figure panel, the ribbon wipes across, the
//                              balloon gets its own panel
// Every variant: the length setting (more motion when longer: intro-layout introExtras), pose / portrait / silhouette,
// long names and titles fitted, no title (no plate), no quote (no balloon), any window down to 1366 x 768, the static
// version (the finished composition, no motion), late joiners (WAAPI delay = beat - offsetMs), skip (player.mjs).
//
// Sync probe: with localStorage "mth.spectacleProbe" = "1" a 12 px magenta square (.mth-intro-probe) cuts in at the
// show's start, top-left (dev/spectacle-sync.mjs reads x 10, y 10).
import { normalizeTimeline } from "./timeline.mjs";
import { introExtras, introPalette, introText, introComposition, ribbonAt, variantBeats } from "./intro-layout.mjs";
import { playable } from "./intro-variants.mjs";
import { el, picOf, probeOn, figureGeom, figureCanvas, surfaceStep, claimSurface, releaseSurfaces, titleHit, titleBoxAhead, hitSpec, hitKey,
  ahead, menace, menaceOpts, menaceWord, fontSpecs, idle, drop } from "./intro-kit.mjs";
import { callBeforeStart } from "./impact-ahead.mjs";
import { cutIn } from "./intro-v-cutin.mjs";
import { dropIn } from "./intro-v-drop.mjs";
import { smash } from "./intro-v-smash.mjs";
import { page } from "./intro-v-page.mjs";

/** The variants' looks by id (intro-variants.mjs INTRO_VARIANTS). */
export const VARIANT_LOOKS = Object.freeze({ "cut-in": cutIn, drop: dropIn, smash, page });
const variantOf = (p) => VARIANT_LOOKS[playable(p?.variant)] ?? cutIn;
const wordsOf = (p) => (p?.quote ? p.quote.split(/\s+/).filter(Boolean) : []);

/* ---------------- the look ---------------- */
function mountIntro(ctx, W, H, dpr, seed) {
  const { root, payload: p, timeline: tl } = ctx;
  const V = variantOf(p);
  const pal = introPalette(p.color);
  const { main, kicker } = introText(p);                                     // the name big, the title on the plate
  root.classList.add("mth-in", `mth-in-v-${V.id}`);
  root.dataset.variant = V.id;
  for (const [k, v] of Object.entries({ base: pal.base, ray: pal.ray, dot: pal.dot, dark: pal.dark, accent: pal.accent })) root.style.setProperty(`--in-${k}`, v);
  if (probeOn()) root.append(el("div", "mth-intro-probe"));
  // layers: dim (the scene behind), cam > stage (the composition), over (a variant's own layer over it), fx (the impact
  // frame), letters (LETR words)
  const dim = el("div", "mth-in-dim"), cam = el("div", "mth-in-cam"), stage = el("div", "mth-in-stage"), over = el("div", "mth-in-over"), fx = el("div", "mth-in-fx"), letters = el("div", "mth-in-letters");
  cam.append(stage);
  root.append(dim, cam, over, fx, letters);

  const posePic = picOf(ctx, p.pose), pic = posePic ?? picOf(ctx, p.img);     // ctx.picture may wrap anew per call
  const quoteWords = wordsOf(p);
  const ex = introExtras(tl, { words: quoteWords.length, pose: !!posePic });
  const comp = introComposition(V.id, W, H, { quote: quoteWords.length > 0 });
  const g = figureGeom(pic, W, H, comp);
  const S = { W, H, dpr, pal, comp, g, pic, posed: !!posePic, main, kicker, quoteWords, ex, rib: ribbonAt(W, H, comp.ribbon), seed, layers: { root, dim, cam, stage, over, fx, letters } };
  const lay = V.mount(ctx, S) ?? {};
  const hit = lay.titleBox ? titleHit(ctx, fx, lay.titleBox, seed, W, H) : null;
  const face = g.face && { x: g.face.x - H * 0.09, y: g.face.y - H * 0.1, w: H * 0.18, h: H * 0.2 };   // never a word on the face
  const keepOff = [face, lay.titleBox, lay.kickBox, lay.balloon, ...(lay.keepOff ?? []), lay.titleBox && { x: lay.titleBox.x - W * 0.04, y: lay.titleBox.y - H * 0.08, w: lay.titleBox.w + W * 0.08, h: lay.titleBox.h + H * 0.1 }];
  return [...(hit ? [hit] : []), ...menace(ctx, letters, g, W, H, seed, ex, keepOff, comp.menace(g)), ...(lay.handles ?? [])];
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
  const comp = introComposition(V.id, W, H, { quote: wordsOf(payload).length > 0 });
  const g = figureGeom(pic, W, H, comp), pal = introPalette(payload.color);
  for (const s of V.surfaces(W, H, pal, comp, g, pic)) {
    for (let done = false; !done;) { await idle(); if (late()) return; done = surfaceStep(s.key, s.w, s.h, s.painters, s.stripes); claimSurface(s.key, showId); }
  }
  if (pic) {
    await idle();
    if (late()) return;
    figureCanvas(pic, g, pal.accent, dpr, null, V.dupDir);
  }
  const tl = normalizeTimeline(variantBeats(V.id, tableMs, reduced), tableMs, reduced);
  // the pose's rumble words: planned once here (the engine's settle memo serves the mount's play), one per idle slot
  if (posePic && !reduced && L?.word && L?.measure && showId != null) {
    const ex = introExtras(tl, { words: wordsOf(payload).length, pose: true });
    for (const [i, t] of ex.menace.entries()) {
      await idle();
      if (late()) return;
      try { const w = menaceWord(L, showId, i); L.measure(w.text, { ...w.play, ...menaceOpts(H, showId, i, t, tl.exitMs) }); } catch { /* the mount plans it */ }
    }
  }
  const I = L?.impact;
  if (!I?.play || reduced || showId == null || !Number.isFinite(startPage)) return;
  await Promise.all(fonts);
  callBeforeStart(startPage, () => {
    const { main, kicker } = introText(payload);
    const box = titleBoxAhead(W, H, ribbonAt(W, H, comp.ribbon), comp.text(g), main, kicker, { letters: V.letters });
    ahead.call(showId, I, { ...hitSpec(String(showId)), subject: box }, { key: hitKey(W, H, box), blowAt: startPage + tl.clashMs });
  });
}

export const comicIntro = {
  id: "comic-intro",
  variants: VARIANT_LOOKS,
  prepare,
  /** The show ended or was dropped before its mount: the impact called ahead for it goes (player.mjs finish). */
  release: (showId) => { ahead.drop(showId); releaseSurfaces(showId); },
  timeline: (payload, { tableMs, reduced }) => variantBeats(variantOf(payload).id, tableMs, reduced),
  mount(ctx) {
    const { root } = ctx;
    const W = root.clientWidth || innerWidth, H = root.clientHeight || innerHeight;
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    const seed = String(root.dataset.show ?? "intro");
    const handles = mountIntro(ctx, W, H, dpr, seed);
    return { destroy() {
      for (const h of handles) { try { h.stop?.(); } catch { /* gone */ } }
      // the show is over: its window-sized panel and other own canvases release their pixels now (wave 1 perf P5); the
      // cached figure stays for the next show; LETR's canvases (fx layer) are the engine's
      for (const c of root.querySelectorAll?.(".mth-in-stage canvas") ?? []) drop(c);
      for (const c of root.querySelectorAll?.(".mth-in-over canvas") ?? []) drop(c);
    } };
  }
};
