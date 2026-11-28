// Intro variant "page" v3: READING (dev/intro-variants-v3.md; score: intro-score.mjs pageScore). A whole comic page and a
// camera that READS it, panel by panel, in reading order: the show cuts to the page close on P1 (the character's EYES in a
// paper duotone, the panel slamming in), then the camera pans to P2 as the big panel slams in with the whole figure and
// the page is struck there (an ink flash, a cut, cracks: the reveal); the ribbon wipes across P2's foot with the NAME, the
// plate stamps; then the camera moves down to P3 (a detail of the figure in an accent duotone: never an empty panel, judge
// D5) where the narration caption stamps and its words are lettered one after another in reading order (judge D6); then
// it pulls out to the whole page and, with time, an inset panel P4 (the face again, grey on accent) is stamped onto it.
// With the pose a sound word stands in P2 while the camera is there and one in the inset. Between moves the camera never
// stops (a slow push and drift on each stop; the eyes pan inside P1). The exit turns the page: it swings away round its
// left edge, darkening, and the scene is behind it.
// Motion, one track per layer: cam = the reading (stops, holds, the pull-out at the exit); each panel group = its slam;
// its jolt wrapper = the strike; the close-up = a slow pan; the figure = its push; ribbon slide / wipe = the mask sweep
// (counter-moving); name = a pop; plate = a stamp; caption card = a stamp, its words = a fade each; inset = a stamp;
// stage = the clash shake and the page turn; shade = the turn's darkening.
import { pageViews, viewTransform, PUSH_MAX } from "./intro-layout.mjs";
import { el, px, poly, anim, track, once, EASE_OUT, EASE_IN, edgeSvg, edgeWidth, smearEdge, smearPlay, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  figureCanvas, figureLayers, figureFx, contactKeys, impactAlong, HITSTOP, breathKeys, surfaceCanvas, mouthOf, ghostCanvases, INK, panelSpec, halftone, dotPitch, silhouette, drop, onFonts, layerEl, captionEls, layCaption, eyesOf } from "./intro-kit.mjs";

/** v8: the push k on a LEFT-held view of scale s that keeps x = nameR (the name's right end, plus a margin) on a W-wide
 *  screen: k as asked, or less (never under a 1:1 view); no name (nameR <= 0) leaves k alone. */
export function leftHeldPush(k, s, W, nameR) {
  return nameR > 0 ? Math.min(k, Math.max(1, W / nameR) / s) : k;
}
/** v8: the close-ups' sharpness cap (screen px per picture px). */
export const CLOSE_MAX = 1.7;
/** v8: where P3's face sits down its panel (a share of the panel's height). */
export const P3_AY = 0.64;
/** v12: the figure's breath in the hold (scaleY share from his feet). */
export const BREATH = 0.02;

/** v11: the caption's beat as a TWO-SHOT (v10 framed P3 alone, and the strip of P2 it showed was a cropped piece of cape:
 *  the figure must read in every panel it is seen in). The view holds the page's bottom and takes P3 with the caption at
 *  its left and, across the gutter, his head and shoulders at its right: as close as the head allows (its top `headR`
 *  margins inside), its top edge never cutting the name's ribbon (below `ribBottom(x)` over the ribbon's visible stretch,
 *  ribL = its left end), the caption pushed right by x0 at most `maxX0`. Pure. -> { s, cx, cy, x0, mast } | null (no
 *  clean shot: the old P3 view stays)
 *  v12 (judge v11: the cut-out's hair was cropped by the top edge): the it2 fallback that let the top edge come down to the
 *  hair is gone. His head (the full margin, plus `rise`: how far his breathing lifts it during the beat) is always whole.
 *  When it does not fit under the ribbon (a head right under the name), the shot is the MASTHEAD two-shot instead: the view
 *  holds the page's TOP, the name's ribbon and title (its right end `nameR`, a margin inside, at the push's end too) with
 *  the caption at the left and his head between; `push` = the beat's push on top of the view (its end must still hold
 *  the name). Without `nameR` there is no masthead shot (null). */
export function p3TwoShot(W, H, P, g, ribBottom, ribL, { maxX0 = 0.12 * W, smin = 1.12, smax = 1.6, rise = 0, nameR = 0, push = 1.035, dx = 0.012 * W } = {}) {
  if (!P?.p3 || !g) return null;
  const f = g.face ?? g.head, headR = (g.kind === "frame" ? 0.15 : 0.085) * g.h;
  const topMax = f.y - 1.35 * headR - rise, want = Math.max(P.gy(0), P.meet.y) - 0.01 * H;
  for (let top = Math.min(topMax, want); top > 0; top -= 0.01 * H) {
    const s = H / (H - top);
    if (s < smin) break;
    if (s > smax) continue;
    const vw = W / s, x0 = Math.max(0, f.x + 1.5 * headR - vw);
    if (x0 > maxX0) continue;
    if (top < ribBottom(Math.max(x0, ribL)) + 0.012 * H) break;   // the top edge would cut the ribbon: no higher
    return { s, cx: x0 + vw / 2, cy: top + H / s / 2, x0, mast: false };
  }
  if (!(nameR > 0)) return null;
  // the masthead two-shot: the largest view (at the push's end) whose right edge keeps the name's end and his face in
  // while its left edge stays within the caption's column
  const needR = Math.max(nameR + 0.015 * W, f.x + 1.5 * headR);
  const sEnd = Math.min(smax, Math.max(1, W / Math.max(1, needR - maxX0)));     // s x push at the end
  const s = Math.max(1, sEnd / push), vwEnd = W / (s * push);
  // the end view is centred dx / s right of the start (the plan's drift toward him): x0 is the START view's left edge
  // (x0 = the further right of the start's and the end's left edges: the caption stays inside both)
  const x0End = Math.min(maxX0, Math.max(0, needR - vwEnd)), cx = x0End + vwEnd / 2 - dx / s, x0 = Math.max(0, cx - W / s / 2, x0End);
  return { s, cx, cy: H / (2 * s * push), x0, mast: true };
}

/** The close-up panel (P1): its box on screen, where the eyes go in it and how big (the head's width fills most of the
 *  panel: the eyes, not the whole face; not blown up past ~3x the figure's own scale). */
export function closeUpGeom(W, H, comp, g, eyes = null) {
  const P = comp.page;
  const w = P.gx(0) + 2, h = P.gy ? Math.max(P.gy(0), P.meet.y) + 2 : H;
  const f = g.face ?? g.head, headSrc = { x: g.sx + ((f.x - g.x) / Math.max(1, g.w)) * g.sw, y: g.sy + ((f.y - g.y) / Math.max(1, g.h)) * g.sh };
  const headH = g.sh * (g.kind === "frame" ? 0.32 : 0.14);
  // v8 (judge v7 P7: the no-pose close-up was soft): never more than CLOSE_MAX screen px per picture px
  const scale = Math.min((g.h / Math.max(1, g.sh)) * 3, (0.95 * w) / Math.max(1, headH * 0.85), CLOSE_MAX);
  const at = { x: w * 0.5, y: h * (P.gy ? 0.5 : 0.36) };
  // v12 (defect 1): without a pose P1 aims at the picture's eyes (eyes: source px, kit eyesOf), a little over the middle (the brows to
  // the nose), and shows at least EYE_SPAN of the picture's height: the eye line's few-percent error stays inside.
  // eyeSrc / eyeScale are P1's only: P3 keeps headSrc / scale.
  if (g.kind === "sil" || !eyes) return { x: 0, y: 0, w, h, scale, headSrc, at };
  const eyeSrc = { x: Math.min(g.sx + g.sw, Math.max(g.sx, eyes.x)), y: Math.min(g.sy + g.sh, Math.max(g.sy, eyes.y + EYE_AIM * g.sh)) };
  const eyeScale = Math.min(scale, (P.gy ? h : 0.5 * h) / Math.max(1, EYE_SPAN * g.sh));
  return { x: 0, y: 0, w, h, scale, headSrc, at, eyeSrc, eyeScale };
}
/** v12: a portrait's eye close-up: the share of its height it shows at least, and how far under the eye line it aims. */
export const EYE_SPAN = 0.14, EYE_AIM = 0.035;

/** A duotone print of a crop of the picture: grey, multiplied by `light` (the lights), screened with `dark` (the shadows). */
function duotone(x, w, h, light, dark) {
  x.globalCompositeOperation = "saturation"; x.fillStyle = "#808080"; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "multiply"; x.fillStyle = light; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "screen"; x.fillStyle = dark; x.fillRect(0, 0, w, h);
  x.globalCompositeOperation = "source-over";
}

/** The surfaces of the page: the window's panel (P2), the close-up (P1: the eyes in a paper duotone, halftone) and, with a
 *  quote, the caption's panel (P3: a detail of the figure, the chest, in an accent duotone, halftone). */
function pageSurfaces(W, H, pal, comp, g, pic, posed = true) {
  const main = panelSpec(W, H, pal, comp, g), pitch = dotPitch(W, H);
  // v12 (defect 1): without a pose the close-up aims at the portrait's (or its cutout's) eyes; a pose keeps its face point
  // (the poses' faces read right; a raised hand over a pose's face reads as an eye line too low)
  const eyes = !posed && g.kind !== "sil" ? eyesOf(pic) : null;
  const cu = closeUpGeom(W, H, comp, g, eyes ? { x: eyes.u * pic.w, y: eyes.v * pic.h } : null);
  const src = pic?.bitmap ?? null;
  const crop = (w, h, s, sx, sy, ax, ay) => {
    // v7 perf (v6: 30 ms frames all through the lead, every show): a SOFTWARE crop. A GPU one was read back from the GPU
    // each time a stripe of the (software) surface drew it
    const c = new OffscreenCanvas(w, h), x = c.getContext("2d", { willReadFrequently: true });
    if (src) x.drawImage(src, ax - sx * s, ay - sy * s, src.width * s, src.height * s);
    else { const sil = silhouette(g.w * 2.6, g.h * 2.6, pal.accent); x.drawImage(sil, ax - sil.width * 0.5, ay - sil.height * 0.27); drop(sil); }
    return c;
  };
  let face = null;   // the picture at the close-up's scale, drawn once (its first stripe)
  const srcKey = `${g.kind}|${Math.round(g.sx)},${Math.round(g.sy)},${Math.round(g.sw)}|${src ? `${src.width}x${src.height}` : "sil"}`;
  const p1 = {
    key: `page1|${W}x${H}|${pal.dark}${pal.accent}|${srcKey}${cu.eyeSrc ? `|e${Math.round(cu.eyeSrc.x)},${Math.round(cu.eyeSrc.y)}` : ""}`,
    w: cu.w, h: cu.h, stripes: 3,                                   // a fifth of the window: fewer, smaller read-backs
    painters: [
      (x, w, h) => { x.fillStyle = pal.dark; x.fillRect(0, 0, w, h); face ??= crop(w, h, cu.eyeScale ?? cu.scale, (cu.eyeSrc ?? cu.headSrc).x, (cu.eyeSrc ?? cu.headSrc).y, cu.at.x, cu.at.y); x.drawImage(face, 0, 0); },
      (x, w, h) => duotone(x, w, h, "#efe2bf", pal.dark),
      (x, w, h) => { x.globalAlpha = 0.4; halftone(x, w, h, pal.dark, pitch * 0.8); x.globalAlpha = 1; drop(face); face = null; }
    ]
  };
  const out = [main, p1];
  if (comp.page.p3) {
    const top = Math.min(comp.page.meet.y, comp.page.gy(0)) - 2, w3 = comp.page.gx(top) + 2, h3 = H - top;
    // v5 (judge v4 D11: the quote was read with the speaker off frame, a chest crop): HIS FACE, the mouth that speaks the
    // caption, at two thirds of the close-up's scale, toward the panel's right (the caption takes its top left)
    // v8 (judge v7 P3: the caption covered his head in the pulled-back view): the face sits lower in the panel (P3_AY)
    const s3 = cu.scale * 0.62;
    let body = null;
    out.push({ key: `page3v8|${W}x${H}|${pal.dark}${pal.accent}${pal.base}|${srcKey}`, w: w3, h: h3, top, stripes: 3,
      painters: [
        (x, w, h) => { x.fillStyle = pal.dark; x.fillRect(0, 0, w, h); body ??= crop(w, h, s3, cu.headSrc.x, cu.headSrc.y + g.sh * 0.03, w * 0.68, h * P3_AY); x.drawImage(body, 0, 0); },
        (x, w, h) => duotone(x, w, h, pal.accent, pal.dark),
        (x, w, h) => { x.globalAlpha = 0.5; halftone(x, w, h, pal.dark, pitch); x.globalAlpha = 1; drop(body); body = null; }
      ] });
  }
  return out;
}

/** The inset P4's picture: the face cropped from the baked figure, grey, multiplied onto the accent (one filtered draw). */
function insetCanvas(fig, g, w, h, accent, dark, dpr) {
  const k = Math.min(1.5, dpr), c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k));
  const x = c.getContext("2d"), f = g.face ?? g.head;
  x.fillStyle = accent; x.fillRect(0, 0, c.width, c.height);
  const src = fig.canvas, sk = src.width / Math.max(1, fig.w);
  // v8 (judge v7 P5: the inset was a darker copy of the figure pasted on the figure): a DIFFERENT SHOT, the extreme
  // close-up of his mouth and jaw (the one who speaks the caption; P1 has the eyes, P3 the face), wide like a film strip
  const m = mouthOf(g), cs = g.h * (g.kind === "frame" ? 0.13 : 0.065);
  const sx = (m.x - fig.x - cs * (w / h) / 2) * sk, sy = (m.y - fig.y - cs * 0.5) * sk;
  try { x.filter = "grayscale(1) contrast(1.6) brightness(1.15)"; } catch { /* no canvas filters */ }
  x.globalCompositeOperation = "multiply";
  x.drawImage(src, sx, sy, cs * (w / h) * sk, cs * sk, 0, 0, c.width, c.height);
  x.filter = "none"; x.globalCompositeOperation = "source-over";
  x.globalAlpha = 0.3; halftone(x, c.width, c.height, dark, Math.max(6, c.height * 0.035), { gpu: true }); x.globalAlpha = 1;   // (a GPU canvas: intro-perf v10)
  return c;
}

export const page = {
  id: "page",
  dupDir: 1,
  letters: false,
  // v10 (critique A3, owner 2026-11-27 item 4): the shared grammar (slam, the figure's shadow frame, lines) from the
  // left, like the hand turning the page; the home-made impact panel (hitDraw) and the LETR `rest` are gone
  impact: impactAlong(0),
  /** v10: where LETR's stand-in of the figure stands at the hit: his rest box seen through the camera's P2 view. */
  standGeom: (g, W, H, comp) => { const t = viewTransform(pageViews(W, H, comp.page, g).p2, W, H); return { ...g, x: t.tx + t.s * g.x, y: t.ty + t.s * g.y, w: t.s * g.w, h: t.s * g.h }; },
  // v5 (judge v4 shared item 4): the page's sound words are printed in its caption yellow, slammed onto the panel, boiling
  wordLook: Object.freeze({ id: "page", colors: ["#fff3b0", "#ffe072", "#f2c94c"], in: "slam", holdKind: "boil", out: "shrink", rotation: (i) => (i % 2 ? 4 : -4), size: 1.08 }),
  surfaces: pageSurfaces,
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const P = comp.page, pad = 60, gEdge = edgeWidth(W, H);
    const [s2, s1, s3] = pageSurfaces(W, H, pal, comp, g, pic, S.posed !== false);
    const padded = (pts) => pts.map(([x, y]) => [x <= 0 ? -pad : x >= W ? W + pad : x, y <= 0 ? -pad : y >= H ? H + pad : y]);
    const views = pageViews(W, H, P, g);
    if (!reduced) dim.style.display = "none";                                      // the page covers the scene (till it turns)

    // the paper the panels lie on (the gutters, a page being assembled)
    const paper = el("div", "mth-in-paper");
    stage.append(paper);

    // P2: the figure's panel (the window's panel clipped to it), its left gutter edge, the figure riding it
    const p2 = el("div", "mth-in-panel is-p2"), j2 = el("div", "mth-in-jolt"), clip2 = el("div", "mth-in-clip");
    clip2.style.clipPath = poly(padded(P.p2));
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    bg.append(surfaceCanvas(s2.key, s2.w, s2.h, s2.painters));
    push.append(bg); clip2.append(push); j2.append(clip2);
    j2.append(edgeSvg(W, H, [[[P.gx(-pad), -pad], [P.gx(H + pad), H + pad]]], gEdge));
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    const lean = el("div", "mth-in-drift");                                     // v10: the turn toward the reader (its own layer)
    figEl.append(...figureLayers(fig)); lean.append(figEl); drift.append(lean);
    const ffx = reduced ? null : figureFx(figEl, fig, pal, g);
    drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(H)}`;
    if (g.kind === "frame") clip2.append(drift); else j2.append(drift);       // a cut-out breaks out over the gutter
    const w2 = layerEl();
    j2.append(w2);
    p2.append(j2);

    // P1: the eyes, its gutter edges (right; bottom with a quote)
    const p1 = el("div", "mth-in-panel is-p1"), j1 = el("div", "mth-in-jolt"), clip1 = el("div", "mth-in-clip is-dark");
    clip1.style.clipPath = poly(padded(P.p1));
    const pan = el("div", "mth-in-pan"), c1 = surfaceCanvas(s1.key, s1.w, s1.h, s1.painters, s1.stripes);
    c1.className = "mth-in-closeup";
    Object.assign(c1.style, { left: "0px", top: "0px", width: px(s1.w), height: px(s1.h) });
    const cu = closeUpGeom(W, H, comp, g);
    pan.style.transformOrigin = `${px(cu.at.x)} ${px(cu.at.y)}`;
    pan.append(c1); clip1.append(pan); j1.append(clip1);
    const e1 = [[[P.gx(-pad), -pad], [P.gx(H + pad), H + pad]]];
    // v8 (owner on v7: «the dividing line between the top-left and bottom-left picture ugly runs out onto the right picture
    // instead of joining it»): the row gutter ENDS in the column gutter (a T): its paper reaches the column's middle, its ink
    // stops at the column's paper edge (P1's own paper pass covers its ink there); nothing of it crosses into P2
    const tee = P.gy ? { x: P.meet.x, y: P.meet.y, inkX: P.meet.x - 0.55 * gEdge } : null;
    if (tee) e1.push([[-pad, P.gy(-pad)], [tee.x, P.gy(tee.x)]]);
    j1.append(edgeSvg(W, H, e1, gEdge));
    p1.append(j1);

    // P3: the caption's panel (with a quote): the figure's detail, the caption stamped on it
    let p3 = null, j3 = null, c = null, pan3 = null, w3 = null;
    if (P.p3 && quoteWords.length) {
      c = captionEls(quoteWords);
      p3 = el("div", "mth-in-panel is-p3"); j3 = el("div", "mth-in-jolt");
      const clip3 = el("div", "mth-in-clip is-dark"), c3 = surfaceCanvas(s3.key, s3.w, s3.h, s3.painters, s3.stripes);
      clip3.style.clipPath = poly(padded(P.p3));
      Object.assign(c3.style, { left: "0px", top: px(s3.top), width: px(s3.w), height: px(s3.h) });
      c3.className = "mth-in-closeup";
      pan3 = el("div", "mth-in-pan");
      pan3.style.transformOrigin = `${px(s3.w * 0.68)} ${px(s3.top + s3.h * P3_AY)}`;
      pan3.append(c3); clip3.append(pan3); j3.append(clip3);
      // v8: P3 lies over P1 and P2: its row's ink stops at the column's paper edge (else it would paint over the column's
      // paper), its column piece starts below the row's paper (P1 draws the column through the joint)
      const y3 = P.meet.y + 0.3 * gEdge;                                         // inside the row paper (its own paper pass covers the butt)
      j3.append(edgeSvg(W, H, [[[-pad, P.gy(-pad)], [tee.x, P.gy(tee.x)], [tee.inkX, P.gy(tee.inkX)]], [[P.gx(y3), y3], [P.gx(H + pad), H + pad]]], gEdge));
      j3.append(c.caption);
      w3 = layerEl();
      j3.append(w3);
      p3.append(j3);
    }
    stage.append(p1, p2);
    if (p3) stage.append(p3);
    // v8 (owner: the panels slid in as bare cut sheets): each panel's leading gutter is smeared in the slam (paper teeth,
    // inked, ink speed dashes: the page's own pen), pulling back into the gutter as it lands; at the exit the page's free
    // edge is dragged out as it turns away (v8 live: the reach is small: the camera is 1.3-2.3x close on the page)
    const lw = Math.max(3, gEdge * 0.45), pen = { fill: "#fffdf3", dash: "#0b0d16", line: lw, inset: 0.5 * gEdge };
    const sm = reduced ? null : {
      p1: smearEdge([P.gx(-pad), -pad], tee ? [P.gx(tee.y), tee.y] : [P.gx(H + pad), H + pad], [1, 0], { ...pen, reach: 0.035 * W }),
      p2: smearEdge([P.gx(-pad), -pad], [P.gx(H + pad), H + pad], [-1, 0], { ...pen, reach: 0.06 * W }),
      p3: p3 ? smearEdge([-pad, P.gy(-pad)], [tee.x, P.gy(tee.x)], [0, -1], { ...pen, reach: 0.045 * H }) : null,
      turn: smearEdge([W + pad, -pad], [W + pad, H + pad], [1, 0], { ...pen, reach: 0.1 * W })
    };
    if (sm) { j1.append(sm.p1); j2.append(sm.p2, sm.turn); if (sm.p3) j3.append(sm.p3); }

    // the ribbon: P2's banner, wiped on by a mask (the slide is clipped to its own length and moves; the face counter-moves)
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, slide, dupEl, face, titleEl, kick } = els;
    const wipe = el("div", "mth-in-wipe");
    wipe.append(dupEl, face); slide.append(wipe);
    slide.classList.add("is-masked");
    stage.append(ribbon);

    // P4: the inset, stamped onto the whole page when there is time (with the pose its sound word stands in it)
    const inset = ex.inset && !reduced ? el("div", "mth-in-inset") : null;
    const w4 = layerEl();
    if (inset) stage.append(inset, w4);
    const shade = el("div", "mth-in-shade");
    if (!reduced) stage.append(shade);

    // the sound words: P2's free space as the camera sees it there, and the inset
    const seen = (v) => { const t = viewTransform(v, W, H); return { left: -t.tx / t.s, right: (W - t.tx) / t.s, top: -t.ty / t.s, bottom: (H - t.ty) / t.s }; };
    const s2v = seen(views.p2), m2 = comp.menace(g);
    const z2 = { left: Math.max(m2.left, s2v.left + 0.02 * W), right: Math.min(m2.right, s2v.right - 0.02 * W), top: Math.max(m2.top, s2v.top + 0.03 * H), bottom: Math.min(m2.bottom, s2v.bottom - 0.03 * H) };
    const bw = ribbonBw(H);
    // v5: a word with no room in P2 (a short intro) stands in P3 beside the caption (score `wordPanels`)
    // v6 (no word at 3 s without the pose): P3 shows the figure's dimmed close-up, not the figure the cover rule measures (it
    // refused every place there), and the screen margins of a word on the open page (7 % of the width) left no room left of
    // the face in P3's column, which the camera shows enlarged: the word stays off the caption and off P3's face (keepOff)
    const m3 = comp.menace3?.(g), inP3 = ex.wordPanels?.[0] === "p3" && m3 && w3;
    const lay = { words: inP3 ? { zones: [m3, null], parents: [w3, w4], near: { x: (m3.left + m3.right) / 2, y: m3.bottom - 0.12 * H }, near2: null, cover: () => 0, mx: 0.03 * W, my: 0.03 * H }
      : { zones: [z2, null], parents: [w2, w4], near: { x: (z2.left + z2.right) / 2 - 0.05 * W, y: 0.4 * H }, near2: null } };
    let box4 = null;
    // v6 (judge v5 D5: the sound word sat on his mouth while his line was read): P3's face (the crop's middle) is kept off
    const p3Face = (() => {
      if (!s3) return null;
      const hs = g.sh * (g.kind === "frame" ? 0.32 : 0.14) * cu.scale * 0.62, cx = s3.w * 0.68, cy = s3.top + s3.h * P3_AY;
      return { x: cx - hs * 0.75, y: cy - hs * 0.9, w: hs * 1.5, h: hs * 1.6 };
    })();
    let shot;                                                                    // v11: the caption's two-shot (the first layout's)
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      lay.keepOff = p3Face ? [p3Face] : [];
      let capBottom = 0;
      if (c) {
        if (shot === undefined) {
          // v12: his breath lifts the head by up to BREATH x his height over the feet (the push keeps the face's height)
          const nR = Math.max(t.titleBox ? t.titleBox.x + t.titleBox.w : 0, t.kickBox ? t.kickBox.x + t.kickBox.w : 0);
          shot = p3TwoShot(W, H, P, g, (x) => rib.y(x) + (0.7 * t.rh) / rib.cos + bw, rib.cx - (span / 2) * rib.cos,
            { rise: BREATH * (H - (g.face ?? g.head).y) + 2, nameR: nR });
          if (shot) { views.p3 = { s: shot.s, cx: shot.cx, cy: shot.cy }; if (inP3) m3.left = Math.max(m3.left, shot.x0 + 0.03 * W); }
        }
        // the caption: at the top of P3, left of the column gutter (v11: inside the two-shot's left edge)
        const top = Math.max(P.gy(0), P.meet.y) + 0.045 * H, left = Math.max(0.035 * W, (shot?.x0 ?? 0) + 0.03 * W), bottom = 0.6 * H;
        // v6 (judge v5 D12: 17 px letters in the whole-page view): the caption's lettering a third bigger
        lay.balloon = layCaption(c, W, H, { left, right: P.gx(bottom) - 0.04 * W, top, bottom }, 1.3);
        capBottom = lay.balloon.y + lay.balloon.h;
      }
      if (!inset) return;
      // v7 (judge v6 D6: the inset covered P3's face with a smaller copy of the same face): the inset is pasted over the
      // big panel's lower left (P2, over the figure's legs, right of the gutter), clear of P3 and its caption, and high enough
      // that the camera's view of it keeps the title box on screen
      const y1 = 0.82 * H, h4 = 0.27 * H, x0 = P.gx(y1) + 0.03 * W, w4w = Math.min(h4 * 1.45, 0.3 * W);
      box4 = { x: x0, y: y1 - h4, w: w4w, h: h4 };
      Object.assign(inset.style, { left: px(box4.x), top: px(box4.y), width: px(box4.w), height: px(box4.h) });
      inset.style.setProperty("--in-ibw", px(Math.max(3, H * 0.0045)));
      const m = 0.06 * box4.h;
      lay.words.zones[1] = { left: box4.x + m, right: box4.x + box4.w - m, top: box4.y + m, bottom: box4.y + box4.h - m };
      lay.words.near2 = { x: box4.x + box4.w / 2, y: box4.y + box4.h / 2 };
    };
    layoutText();
    onFonts(H, root, layoutText);
    // v8 (owner: a strip wiped on with a bare cut): the wipe's front is a smear of the banner (its colour, inked) riding the
    // mask's edge while it sweeps, pulled back into the banner as it stops
    const ride = reduced ? null : el("div", "mth-in-slide");
    const rh = parseFloat(ribbon.style.height) || 0.1 * H;
    const rsm = ride ? smearEdge([span, 0], [span, rh], [1, 0], { reach: 0.09 * W, inset: 2, fill: pal.sec, dash: "#0b0d16", line: lw }) : null;
    if (ride) { ride.append(rsm); ribbon.append(ride); }
    if (inset && box4) inset.append(insetCanvas(fig, g, box4.w, box4.h, pal.accent, pal.dark, dpr));

    if (!reduced) {
      const stop = (p) => ex.stops.find((s) => s.panel === p);
      const sP2 = stop("p2"), sP3 = stop("p3");
      const land1 = Math.max(90, Math.round(tl.enterMs * 0.35)), land2 = sP2.at, land3 = Math.max(land1 + 120, tl.enterMs);
      const exitLen = Math.max(1, E - X);
      const slam = (n, axis, from, land) => track(n, E, offsetMs, [
        { t: 0, transform: `${axis}(${px(from)})` },
        { t: Math.max(0, land - 200), transform: `${axis}(${px(from)})`, easing: EASE_OUT },
        { t: land, transform: `${axis}(${px(-Math.sign(from) * 0.007 * (axis === "translateX" ? W : H))})`, easing: "ease-out" },
        { t: land + 120, transform: `${axis}(0px)` },
        { t: E, transform: `${axis}(0px)` }
      ]);
      slam(p1, "translateX", -0.5 * W, land1);
      if (sm) {
        smearPlay(sm.p1, Math.max(0, land1 - 200), land1 + 70, offsetMs);
        smearPlay(sm.p2, Math.max(0, land2 - 200), land2 + 70, offsetMs);
        if (sm.p3) smearPlay(sm.p3, Math.max(0, land3 - 200), land3 + 70, offsetMs);
      }
      slam(p2, "translateX", 0.7 * W, land2);
      if (p3) slam(p3, "translateY", 0.7 * H, land3);
      // the hold never stops: the rays push, the eyes pan (Ken Burns), the figure pushes
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.12)" }], 0, E, offsetMs, "linear");
      anim(pan, [{ transform: `translate(${px(0.02 * W)}, 0px) scale(1.04)` }, { transform: `translate(${px(-0.03 * W)}, ${px(0.008 * H)}) scale(1.2)` }], land1, Math.max(1, E - land1), offsetMs, "linear");
      // v11 (critique A7, the moving hold): he breathes under the slow push (from his feet: the chest rises)
      const dv = (t) => Math.min(1, Math.max(0, (t - land2) / Math.max(1, E - land2)));
      // v12 (judge v11: the two-shot cropped his hair): the push grows him from the feet but keeps his FACE at its height
      // (the push lifted his head ~0.03 H through the hold, into the two-shot's top edge); only the breath lifts it
      const fy = (g.face ?? g.head).y;
      const dAt = (_u, p, t) => { const v = dv(t), k = 1 + 0.045 * v; return `translate(${px(-0.014 * W * v)}, ${px((k - 1) * (H - fy))}) scale(${(k * (1 - 0.006 * p)).toFixed(4)}, ${(k * (1 + BREATH * p)).toFixed(4)})`; };
      track(drift, E, offsetMs, [{ t: 0, transform: dAt(0, 0, 0) }, { t: land2, transform: dAt(0, 0, land2), easing: "linear" }, ...breathKeys(C + HITSTOP + 520, X, dAt, 2200), { t: E, transform: dAt(0, 0, E) }]);
      if (pan3) anim(pan3, [{ transform: `translate(${px(-0.02 * W)}, ${px(0.01 * H)}) scale(1.03)` }, { transform: `translate(${px(0.025 * W)}, ${px(-0.015 * H)}) scale(1.16)` }], land3, Math.max(1, E - land3), offsetMs, "linear");
      // the camera reads the page: a view per stop, a move between them, a slow push and drift through each stay; with an
      // inset it moves to it; the exit pulls out to the whole page while the page turns
      // v8 (judge v7 P1/P3: at 8 s the caption was cut by the left edge in the inset's view and off the frame in the title's;
      // in the pulled-back view it touched the edge): every view after P3 is held to the page's LEFT edge (the caption's
      // column) under its push: cx follows the push so the left edge never moves
      // v8 live (page-long-name-nopose-4.5 3.7: "NIEZŁOMN"): a left-held view's push also keeps the name's right end in
      // (the name and its title run toward the page's right edge; a long one ends near it)
      const nameR = Math.max(lay.titleBox ? lay.titleBox.x + lay.titleBox.w : 0, lay.kickBox ? lay.kickBox.x + lay.kickBox.w : 0) + 0.02 * W;
      const T = (v, k0 = 1, dx = 0) => {
        const k = v.left ? leftHeldPush(k0, v.s, W, nameR) : k0;
        const cx = v.left ? W / (2 * Math.max(1, v.s * k)) : v.cx + dx / v.s;
        const q = viewTransform({ ...v, cx }, W, H, k); return `translate(${px(q.tx)}, ${px(q.ty)}) scale(${q.s.toFixed(4)})`;
      };
      // v8 (judge v7 P1): the closing read is the whole page (left-held), not the title box's close-up that lost the caption
      const plan = ex.stops.map((s) => ({ ...s, v: s.panel === "title" ? { ...views.page, left: true } : s.panel === "page" ? { ...views.page, left: true } : views[s.panel] ?? views.page }));
      if (box4) plan.push({ at: ex.inset + 300, ms: 300, panel: "p4", v: { s: 1.1, left: true, cx: W / 2.2, cy: Math.min(box4.y + box4.h / 2 - 0.08 * H, H / (2 * 1.1 * PUSH_MAX)) } });
      plan.sort((a, b) => a.at - b.at);
      cam.style.transformOrigin = "0px 0px";
      const ck = [];
      plan.forEach((s, i) => {
        const next = plan[i + 1], end = next ? next.at - next.ms : X;
        const dir = i % 2 ? 1 : -1;
        // v5 (judge v4: the stops were held by a push too slow to see; P1 opened on a still): a push you see on every
        // stop (8 %, a drift of 2.5 % of the width), P1 opening from a wide push-in
        // v8 (judge v7 P4: P2 and P3 still read as slow stops at 8 s): their push goes to PUSH_MAX and their drift doubles
        // v11: the caption's two-shot gets a gentle push drifting toward him (a bigger one would cut his head or the caption)
        const two = s.panel === "p3" && !!shot, close = s.panel === "p2" || (s.panel === "p3" && !two);
        const k0 = i === 0 ? 0.9 : 1, k1 = i === 0 ? 1.1 : close ? PUSH_MAX : two ? 1.035 : 1.08;
        const dx = two ? 0.012 * W : dir * (close ? 0.05 : 0.025) * W;
        ck.push({ t: s.at, transform: T(s.v, k0, 0), easing: i === 0 ? "cubic-bezier(.2,.6,.3,1)" : "linear" }, { t: Math.max(s.at + 1, end), transform: T(s.v, k1, dx), easing: close || two ? "cubic-bezier(.3,0,.5,1)" : "cubic-bezier(.45,0,.2,1)" });
      });
      const back = X + exitLen * 0.4;
      ck.push({ t: back, transform: T(views.page) }, { t: E, transform: T(views.page) });
      track(cam, E, offsetMs, ck);
      // the ribbon wipe: the mask (slide) sweeps from the left, the strip under it (wipe) counter-moves so it stands still
      // v10 (critique A4/A7): the banner is wiped on INTO the hit (complete at C), the name slammed on it and held
      const w0 = Math.max(1, C - 240), w1 = C;
      track(slide, E, offsetMs, [{ t: 0, transform: `translateX(${px(-span)})` }, { t: w0, transform: `translateX(${px(-span)})`, easing: "cubic-bezier(.3,.7,.2,1)" }, { t: w1, transform: "translateX(0px)" }, { t: E, transform: "translateX(0px)" }]);
      track(wipe, E, offsetMs, [{ t: 0, transform: `translateX(${px(span)})` }, { t: w0, transform: `translateX(${px(span)})`, easing: "cubic-bezier(.3,.7,.2,1)" }, { t: w1, transform: "translateX(0px)" }, { t: E, transform: "translateX(0px)" }]);
      if (ride) {
        track(ride, E, offsetMs, [{ t: 0, transform: `translateX(${px(-span)})` }, { t: w0, transform: `translateX(${px(-span)})`, easing: "cubic-bezier(.3,.7,.2,1)" }, { t: w1, transform: "translateX(0px)" }, { t: E, transform: "translateX(0px)" }]);
        smearPlay(rsm, w0, w1 + 60, offsetMs);
      }
      track(titleEl, C + HITSTOP + 240, offsetMs, [{ t: 0, transform: "scale(1)" }, { t: Math.max(1, C - 1), transform: "scale(1)", easing: "steps(1, end)" },
        { t: C, transform: "scale(1.14)", easing: "steps(1, end)" }, { t: C + HITSTOP, transform: "scale(1.14)", easing: "cubic-bezier(.2,.9,.3,1)" },
        { t: C + HITSTOP + 110, transform: "scale(0.97)", easing: EASE_OUT }, { t: C + HITSTOP + 240, transform: "scale(1)" }]);
      if (kick) anim(kick, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + HITSTOP + 80, 220, offsetMs);
      // the caption: the card stamps into P3 as the camera comes down, its words lettered one after another
      if (c) {
        const at = ex.caption || (sP3 ? sP3.at - 80 : C + 400);
        anim(c.card, [{ transform: "rotate(-7deg) scale(1.3)", opacity: 0 }, { transform: "rotate(-0.6deg) scale(0.97)", opacity: 1, offset: 0.6 }, { transform: "rotate(-1.5deg) scale(1)", opacity: 1 }], at, 260, offsetMs);
        [...c.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], at + 180 + i * (ex.wordMs || 0), 100, offsetMs, "linear"));
      }
      // v7: the closing read of the title box (8 s): the camera arrives on it and the name is stamped again, the plate after it
      const sT = stop("title");
      if (sT) {
        once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.12) rotate(-1.5deg)", offset: 0.35 }, { transform: "scale(0.97)", offset: 0.65 }, { transform: "scale(1)" }], sT.at - 60, 360, offsetMs, "cubic-bezier(.2,.8,.3,1)");
        if (kick) once(kick, [{ transform: "none" }, { transform: "translateY(-12%) rotate(-3deg) scale(1.1)", offset: 0.4 }, { transform: "none" }], sT.at + 120, 320, offsetMs);
        once(paper, [{ transform: "none" }, { transform: `translate(${px(-0.004 * W)}, ${px(0.004 * H)})`, offset: 0.3 }, { transform: "none" }], sT.at - 40, 200, offsetMs, "linear");
      }
      // the inset: stamped onto the page (rotated a little, like a pasted panel)
      if (inset && box4) anim(inset, [{ transform: "rotate(-9deg) scale(1.35)", opacity: 0 }, { transform: "rotate(1deg) scale(0.96)", opacity: 1, offset: 0.6 }, { transform: "rotate(-2deg) scale(1)", opacity: 1 }], ex.inset, 280, offsetMs);
      // the hit: the page is struck in P2, the panels jolt away from it
      const s = Math.max(3, Math.min(W, H) * 0.007);
      const kickP = (n, dx, dy, at, ms = 300) => n && once(n, [{ transform: "none" }, { transform: `translate(${px(dx)}, ${px(dy)})`, offset: 0.3 }, { transform: "none" }], at, ms, offsetMs);
      // v8 (judge v7 P2): the panels are knocked harder away from the blow
      // v10: on the release of the hit-stop
      kickP(j1, -s * 3.6, -s * 2.2, C + HITSTOP, 360); kickP(j2, s * 4, -s * 2, C + HITSTOP, 360); kickP(j3, -s * 2.6, s * 3.6, C + HITSTOP, 360);
      // v6 (judge v5 shared item 4: the page's figure never acted): he is struck into the panel (a squash from his feet and
      // a lean back), and turns a little toward the reader when the camera pulls out to the page
      figEl.style.transformOrigin = "50% 100%";
      // v7 (judge v6 shared 1: not visible at table distance): a deeper squash, a recoil, and he settles into a lean
      // v8 (judge v7 P6: the figure barely acts): he is driven down into the panel, springs back UP out of it (a hop) and
      // lands with a give
      // v10 (critique A2): squashed ON the hit and HELD through the hit-stop, then the spring up out of the panel and the give
      track(figEl, E, offsetMs, [{ t: 0, transform: "translateY(0%) scale(1, 1) rotate(0deg)" }, { t: Math.max(1, C - 1), transform: "translateY(0%) scale(1, 1) rotate(0deg)", easing: "steps(1, end)" },
        { t: C, transform: "translateY(2%) scale(1.14, 0.84) rotate(-4deg)", easing: "steps(1, end)" }, { t: C + HITSTOP, transform: "translateY(2%) scale(1.14, 0.84) rotate(-4deg)", easing: "cubic-bezier(.2,.9,.3,1)" },
        { t: C + HITSTOP + 160, transform: "translateY(-5%) scale(0.94, 1.08) rotate(2.2deg)", easing: "cubic-bezier(.4,0,.6,1)" }, { t: C + HITSTOP + 320, transform: "translateY(0%) scale(1.05, 0.95) rotate(-0.8deg)", easing: EASE_OUT },
        { t: C + HITSTOP + 520, transform: "translateY(0%) scale(1, 1) rotate(0deg)" }, { t: E, transform: "translateY(0%) scale(1, 1) rotate(0deg)" }]);
      ffx?.play(C, E, offsetMs, this.dupDir);
      const pgStop = ex.stops.find((x) => x.panel === "page");
      lean.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(Math.min(H, g.y + g.h))}`;
      if (pgStop && pgStop.at - pgStop.ms >= C + 440) once(lean, [{ transform: "none" }, { transform: "rotate(3.2deg) scale(1.035) translateX(1.5%)", offset: 0.5 }, { transform: "none" }], pgStop.at - pgStop.ms, Math.max(400, Math.min(1400, X - pgStop.at)), offsetMs, "cubic-bezier(.45,0,.55,1)");
      // the stage: the clash shake; the page turn at the exit (round its left edge, swinging toward the viewer and away)
      const base = (x = 0, y = 0, r = 0) => `perspective(${px(2.2 * W)}) translate(${px(x)}, ${px(y)}) rotateY(${r}deg)`;
      stage.style.transformOrigin = `0px ${px(H / 2)}`;
      const t0 = X + exitLen * 0.12;
      track(stage, E, offsetMs, [
        { t: 0, transform: base() },
        { t: C + HITSTOP, transform: base(), easing: "linear" },
        { t: C + HITSTOP + 55, transform: base(-s * 1.2, s * 0.6), easing: "linear" },
        { t: C + HITSTOP + 120, transform: base(s * 0.5, -s * 0.3), easing: "linear" },
        { t: C + HITSTOP + 190, transform: base() },
        { t: t0, transform: base(), easing: "cubic-bezier(.5,0,.75,.3)" },
        { t: E, transform: base(0, 0, -98) }
      ]);
      if (sm) smearPlay(sm.turn, t0, E - 1, offsetMs, "trail");
      track(shade, E, offsetMs, [{ t: 0, opacity: 0 }, { t: t0, opacity: 0, easing: "cubic-bezier(.5,0,.75,.3)" }, { t: E, opacity: 0.7 }]);
    }
    return lay;
  }
};
