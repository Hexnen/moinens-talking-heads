// Intro variant "page" (dev/intro-variants.md, v2: dev/intro-variants-v2.md): a comic PAGE assembles over the scene.
// Panel 1 (left, top) slams in from the left: a tight close-up of the character's EYES in a duotone (ink and a pale
// accent, halftone: a detail, not a second copy of the figure); panel 2 (right, big) slams in from the right carrying the
// whole figure (it breaks out over the gutter); panel 3 (left, bottom) rises from below right after, a dark halftone
// panel: the narration CAPTION lands in it after the hit and its text is wiped on (a caption, not a balloon: no tail).
// At the title hit the page is STRUCK at the gutters' junction (cracks and an ink flash) and every panel jolts away from
// it; the ribbon wipes across the page (a mask sweeping left to right uncovers the NAME, which pops), the title plate
// stamps. Without a quote the close-up takes the whole left column (no P3). The hold: the close-up drifts (Ken Burns,
// never stopping), the figure pushes, each beat jolts the panels one after another like a page being slapped and re-stamps
// the name; the rumble words stand in P2's free space and in P3 under the caption, each inside its panel. The exit
// scatters the panels back the way they came (their words with them) and the ribbon wipes off.
// Motion, one kind per layer: each panel group = its travel (track), its jolt wrapper = the hit and the beats; the
// close-up = a slow pan; the figure = its push; ribbon slide / wipe = the mask sweep (counter-moving); name = a pop; plate =
// a stamp; caption card = a stamp, its cover = the wipe; stage = the clash shake.
import { lengthShare } from "./vs-layout.mjs";
import { el, px, poly, anim, track, once, EASE_OUT, EASE_IN, edgeSvg, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  figureCanvas, surfaceCanvas, panelSpec, halftone, dotPitch, silhouette, drop, onFonts, layerEl, captionEls, layCaption } from "./intro-kit.mjs";

/** The close-up panel (P1): its box on screen, where the eyes go in it and how big (the head's width fills most of the
 *  panel: the eyes, not the whole face; not blown up past ~3x the figure's own scale). */
export function closeUpGeom(W, H, comp, g) {
  const P = comp.page;
  const w = P.gx(0) + 2, h = P.gy ? Math.max(P.gy(0), P.meet.y) + 2 : H;
  const f = g.face ?? g.head, headSrc = { x: g.sx + ((f.x - g.x) / Math.max(1, g.w)) * g.sw, y: g.sy + ((f.y - g.y) / Math.max(1, g.h)) * g.sh };
  const headH = g.sh * (g.kind === "frame" ? 0.32 : 0.14);
  const scale = Math.min((g.h / Math.max(1, g.sh)) * 3, (0.95 * w) / Math.max(1, headH * 0.85));
  return { x: 0, y: 0, w, h, scale, headSrc, at: { x: w * 0.5, y: h * (P.gy ? 0.5 : 0.36) } };
}

/** The surfaces of the page: the window's panel (P2), the close-up (P1: the eyes in a duotone, halftone) and, with a
 *  quote, the caption's panel (P3: dark + halftone). */
function pageSurfaces(W, H, pal, comp, g, pic) {
  const main = panelSpec(W, H, pal, comp, g), pitch = dotPitch(W, H);
  const cu = closeUpGeom(W, H, comp, g);
  const src = pic?.bitmap ?? null;
  let face = null;   // the picture at the close-up's scale, drawn once (its first stripe)
  const makeFace = (w, h) => {
    if (face) return face;
    const c = new OffscreenCanvas(w, h), x = c.getContext("2d");
    const s = cu.scale;
    if (src) x.drawImage(src, cu.at.x - cu.headSrc.x * s, cu.at.y - cu.headSrc.y * s, src.width * s, src.height * s);
    else { const sil = silhouette(g.w * 2.6, g.h * 2.6, pal.accent); x.drawImage(sil, cu.at.x - sil.width * 0.5, cu.at.y - sil.height * 0.27); drop(sil); }
    face = c;
    return face;
  };
  const p1 = {
    key: `page1|${W}x${H}|${pal.dark}${pal.accent}|${g.kind}|${Math.round(g.sx)},${Math.round(g.sy)},${Math.round(g.sw)}|${src ? `${src.width}x${src.height}` : "sil"}`,
    w: cu.w, h: cu.h, stripes: 3,                                   // a fifth of the window: fewer, smaller read-backs
    painters: [
      (x, w, h) => { x.fillStyle = pal.dark; x.fillRect(0, 0, w, h); x.drawImage(makeFace(w, h), 0, 0); },
      // the duotone: grey, then multiplied by old paper (the lights), screened with the dark (the shadows): a print, not a copy
      (x, w, h) => {
        x.globalCompositeOperation = "saturation"; x.fillStyle = "#808080"; x.fillRect(0, 0, w, h);
        x.globalCompositeOperation = "multiply"; x.fillStyle = "#efe2bf"; x.fillRect(0, 0, w, h);
        x.globalCompositeOperation = "screen"; x.fillStyle = pal.dark; x.fillRect(0, 0, w, h);
        x.globalCompositeOperation = "source-over";
      },
      (x, w, h) => { x.globalAlpha = 0.4; halftone(x, w, h, pal.dark, pitch * 0.8); x.globalAlpha = 1; drop(face); face = null; }
    ]
  };
  const out = [main, p1];
  if (comp.page.p3) {
    const top = Math.min(comp.page.meet.y, comp.page.gy(0)) - 2;
    out.push({ key: `page3|${W}x${H}|${pal.dark}${pal.base}`, w: comp.page.gx(top) + 2, h: H - top, top, stripes: 2,
      painters: [(x, w, h) => { x.fillStyle = pal.dark; x.fillRect(0, 0, w, h); }, (x, w, h) => halftone(x, w, h, pal.base, pitch)] });
  }
  return out;
}

export const page = {
  id: "page",
  dupDir: 1,
  letters: false,
  impact: Object.freeze({ kind: "hit", tone: "hero", magnitude: 1.0,
    frames: [{ type: "ink", ticks: 1 }, { type: "cracks", ticks: 3 }, { type: "dots", ticks: 2 }, { type: "fade", ticks: 3 }] }),
  surfaces: pageSurfaces,
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const P = comp.page, pad = 60, gEdge = edgeWidth(W, H);
    const [s2, s1, s3] = pageSurfaces(W, H, pal, comp, g, pic);
    const padded = (pts) => pts.map(([x, y]) => [x <= 0 ? -pad : x >= W ? W + pad : x, y <= 0 ? -pad : y >= H ? H + pad : y]);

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
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl);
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
    if (P.gy) e1.push([[-pad, P.gy(-pad)], [P.meet.x + gEdge, P.gy(P.meet.x + gEdge)]]);
    j1.append(edgeSvg(W, H, e1, gEdge));
    p1.append(j1);

    // P3: the caption's panel (with a quote)
    let p3 = null, j3 = null, w3 = null, c = null;
    if (P.p3 && quoteWords.length) {
      c = captionEls(quoteWords);
      p3 = el("div", "mth-in-panel is-p3"); j3 = el("div", "mth-in-jolt");
      const clip3 = el("div", "mth-in-clip is-dark"), c3 = surfaceCanvas(s3.key, s3.w, s3.h, s3.painters, s3.stripes);
      clip3.style.clipPath = poly(padded(P.p3));
      Object.assign(c3.style, { left: "0px", top: px(s3.top), width: px(s3.w), height: px(s3.h) });
      c3.className = "mth-in-closeup";
      clip3.append(c3); j3.append(clip3);
      j3.append(edgeSvg(W, H, [[[-pad, P.gy(-pad)], [P.meet.x + gEdge, P.gy(P.meet.x + gEdge)]], [[P.gx(P.meet.y - gEdge), P.meet.y - gEdge], [P.gx(H + pad), H + pad]]], gEdge));
      w3 = layerEl();
      j3.append(c.caption, w3);
      p3.append(j3);
    }
    stage.append(p1, p2);
    if (p3) stage.append(p3);

    // the ribbon: wiped on by a mask (the slide is clipped to its own length and moves; the face counter-moves)
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, slide, dupEl, face, titleEl, kick } = els;
    const wipe = el("div", "mth-in-wipe");
    wipe.append(dupEl, face); slide.append(wipe);
    slide.classList.add("is-masked");
    stage.append(ribbon);

    const bw = ribbonBw(H);
    const lay = { words: { zones: [comp.menace(g), null], parents: [w2, w3 ?? w2], near: { x: P.gx(0.35 * H) + 0.1 * W, y: 0.36 * H }, near2: { x: 0.18 * W, y: 0.7 * H } } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!c) return;
      // the caption: at the top of P3, left of the column gutter, above the ribbon and its plate
      const top = Math.max(P.gy(0), P.meet.y) + 0.045 * H, left = 0.035 * W;
      const bottom = Math.min(rib.y(left) - t.rh / 2 / rib.cos - t.kh - 0.03 * H, 0.9 * H);
      const room = { left, right: P.gx(bottom) - 0.04 * W, top, bottom };
      lay.balloon = layCaption(c, W, H, room);
      // the second rumble word: in P3 under the caption
      const m3 = comp.menace3?.();
      lay.words.zones[1] = m3 ? { ...m3, top: Math.max(m3.top, lay.balloon.y + lay.balloon.h + 0.02 * H), bottom: Math.min(m3.bottom, bottom) } : null;
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], X + 140, Math.max(1, E - X - 140), offsetMs, "linear");
      const ent = tl.enterMs, land1 = Math.max(1, Math.round(ent * 0.55)), land2 = Math.max(land1 + 60, ent);
      const land3 = Math.max(land2 + 40, Math.min(land2 + 110, C - 60));
      const exitLen = Math.max(1, E - X), out = (i) => X + Math.min(60 * i, exitLen * 0.25);
      const panelTrack = (n, axis, from, land, i) => track(n, E, offsetMs, [
        { t: 0, transform: `${axis}(${px(from)})` },
        { t: Math.max(0, land - 260), transform: `${axis}(${px(from)})`, easing: EASE_OUT },
        { t: land, transform: `${axis}(${px(-Math.sign(from) * 0.007 * (axis === "translateX" ? W : H))})`, easing: "ease-out" },
        { t: land + 120, transform: `${axis}(0px)`, easing: "linear" },
        { t: out(i), transform: `${axis}(0px)`, easing: EASE_IN },
        { t: Math.min(E, out(i) + exitLen * 0.72), transform: `${axis}(${px(from)})` },
        { t: E, transform: `${axis}(${px(from)})` }
      ]);
      panelTrack(p1, "translateX", -0.62 * W, land1, 1);
      panelTrack(p2, "translateX", 0.72 * W, land2, 2);
      if (p3) panelTrack(p3, "translateY", 0.75 * H, land3, 0);
      // the hold never stops: the rays push, the eyes pan (Ken Burns), the figure pushes, all linear to the end
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.13)" }], 0, E, offsetMs, "linear");
      anim(pan, [{ transform: `translate(${px(0.02 * W)}, 0px) scale(1.04)` }, { transform: `translate(${px(-0.03 * W)}, ${px(0.008 * H)}) scale(1.22)` }], land1, Math.max(1, E - land1), offsetMs, "linear");
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(-0.016 * W)}, ${px(-0.01 * H)}) scale(1.05)` }], land2, Math.max(1, E - land2), offsetMs, "linear");
      // the ribbon wipe: the mask (slide) sweeps from the left, the strip under it (wipe) counter-moves so it stands still
      const w0 = Math.max(1, C - 90), w1 = C + 150, o0 = Math.min(E - 1, X + 40), o1 = Math.min(E, o0 + Math.max(120, exitLen * 0.6));
      track(slide, E, offsetMs, [
        { t: 0, transform: `translateX(${px(-span)})` }, { t: w0, transform: `translateX(${px(-span)})`, easing: "cubic-bezier(.3,.7,.2,1)" },
        { t: w1, transform: "translateX(0px)" }, { t: o0, transform: "translateX(0px)", easing: EASE_IN }, { t: o1, transform: `translateX(${px(span)})` }, { t: E, transform: `translateX(${px(span)})` }
      ]);
      track(wipe, E, offsetMs, [
        { t: 0, transform: `translateX(${px(span)})` }, { t: w0, transform: `translateX(${px(span)})`, easing: "cubic-bezier(.3,.7,.2,1)" },
        { t: w1, transform: "translateX(0px)" }, { t: o0, transform: "translateX(0px)", easing: EASE_IN }, { t: o1, transform: `translateX(${px(-span)})` }, { t: E, transform: `translateX(${px(-span)})` }
      ]);
      anim(titleEl, [{ transform: "scale(1.16)" }, { transform: "scale(0.97)", offset: 0.5 }, { transform: "scale(1)" }], C + 20, 260, offsetMs);
      if (kick) anim(kick, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 170, 220, offsetMs);
      // the caption: the card stamps into P3, then its text is wiped on (a cover strip sliding off to the right)
      if (c) {
        const at = Math.max(ex.balloonAt, land3 + 160);
        anim(c.card, [{ transform: "rotate(-7deg) scale(1.3)", opacity: 0 }, { transform: "rotate(-0.6deg) scale(0.97)", opacity: 1, offset: 0.6 }, { transform: "rotate(-1.5deg) scale(1)", opacity: 1 }], at, 260, offsetMs);
        const typeMs = ex.wordMs ? ex.wordMs * Math.max(1, quoteWords.length - 1) : 220;
        anim(c.cover, [{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], at + 150, Math.max(200, typeMs), offsetMs, "linear");
      }
      // the hit: the page is struck at the gutters' junction, every panel jolts away from it; the clash shake
      const s = Math.max(3, Math.min(W, H) * 0.007);
      const kickP = (n, dx, dy, at, ms = 220) => n && once(n, [{ transform: "none" }, { transform: `translate(${px(dx)}, ${px(dy)})`, offset: 0.3 }, { transform: "none" }], at, ms, offsetMs);
      kickP(j1, -s * 2.2, -s * 1.4, C, 300); kickP(j2, s * 2.4, -s * 1.2, C, 300); kickP(j3, -s * 1.6, s * 2.2, C, 300);
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.5)})` }, { transform: `translate(${px(s * 0.7)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(-s * 0.3)}, ${px(s * 0.2)})` }, { transform: "none" }], C, 240, offsetMs, "linear");
      // the camera: a gentle push over the whole page, to the end
      const k = lengthShare("intro", E), cs = 1.03 + 0.03 * k;
      cam.style.transformOrigin = `${px(W * 0.5)} ${px(H * 0.45)}`;
      anim(cam, [{ transform: "scale(1)" }, { transform: `scale(${cs.toFixed(4)})` }], C, Math.max(1, E - C), offsetMs, "linear");
      // the beats: the panels jolt one after another (P1, P2, P3), the name re-stamps
      for (const bt of ex.beats) {
        kickP(j1, -s * 1.2, -s * 0.4, bt); kickP(j2, s * 1.2, -s * 0.4, bt + 70); kickP(j3, -s * 0.6, s * 1.1, bt + 140);
        once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.07)", offset: 0.3 }, { transform: "scale(1)" }], bt + 150, 340, offsetMs);
        if (kick) once(kick, [{ transform: "scale(1)" }, { transform: "scale(1.1)", offset: 0.35 }, { transform: "scale(1)" }], bt + 230, 300, offsetMs);
      }
    }
    return lay;
  }
};
