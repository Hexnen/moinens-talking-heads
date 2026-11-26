// Intro variant "page" (dev/intro-variants.md): a comic PAGE assembles over the scene. Panel 1 (left, top) slams in from
// the left: a close-up of the character's face in its own rays; panel 2 (right, big) slams in from the right with the
// whole figure, which breaks out over the gutter; at the title hit the ribbon WIPES across the page (a mask sweeping left
// to right uncovers the NAME, which pops), the title plate stamps; panel 3 (left, bottom) rises from below with the speech
// balloon in it. Without a quote the close-up takes the whole left column. The hold: the close-up drifts (Ken Burns), the
// figure pushes, each beat jolts the panels one after another like a page being slapped. The exit scatters the panels
// back the way they came and the ribbon wipes off.
// Motion, one kind per layer: each panel group = its travel (track), its jolt wrapper = the beats; the close-up = a slow
// pan; the figure = its own entrance and push; ribbon slide / wipe = the mask sweep (counter-moving); name = a pop; plate =
// a stamp; balloon = a pop; stage = the clash shake.
import { lengthShare } from "./vs-layout.mjs";
import { el, px, poly, anim, track, once, EASE_OUT, EASE_IN, INK, edgeSvg, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, paintPanel, halftone, dotPitch, silhouette, tinted, drop } from "./intro-kit.mjs";

/** The close-up panel (P1): its box on screen, where the face goes in it and how big (the head band fills ~55 % of it). */
export function closeUpGeom(W, H, comp, g) {
  const P = comp.page;
  const w = P.gx(0) + 2, h = P.gy ? Math.max(P.gy(0), P.meet.y) + 2 : H;
  const f = g.face ?? g.head, headSrc = { x: g.sx + ((f.x - g.x) / Math.max(1, g.w)) * g.sw, y: g.sy + ((f.y - g.y) / Math.max(1, g.h)) * g.sh };
  const headH = g.sh * (g.kind === "frame" ? 0.32 : 0.14);
  const scale = Math.min((g.h / Math.max(1, g.sh)) * 2.3, (0.5 * h) / Math.max(1, headH));     // not blown up past ~2.3x the figure
  return { x: 0, y: 0, w, h, scale, headSrc, at: { x: w * 0.52, y: h * (P.gy ? 0.5 : 0.36) } };
}

/** The surfaces of the page: the window's panel (P2), the close-up (P1: rays + halftone + the face with an ink rim) and,
 *  with a quote, the balloon's panel (P3: dark + halftone). */
function pageSurfaces(W, H, pal, comp, g, pic) {
  const main = panelSpec(W, H, pal, comp, g), pitch = dotPitch(W, H);
  const cu = closeUpGeom(W, H, comp, g);
  const src = pic?.bitmap ?? null;
  const rim = Math.max(2.5, H * 0.004);
  let face = null;   // the face, cut once (first stripe of its layer): { img, ink } canvases of the close-up's size
  const makeFace = (w, h) => {
    if (face) return face;
    const c = new OffscreenCanvas(w, h), x = c.getContext("2d");
    const s = cu.scale;
    if (src) x.drawImage(src, cu.at.x - cu.headSrc.x * s, cu.at.y - cu.headSrc.y * s, src.width * s, src.height * s);
    else { const sil = silhouette(g.w * 2.2, g.h * 2.2, pal.accent); x.drawImage(sil, cu.at.x - sil.width * 0.5, cu.at.y - sil.height * 0.27); drop(sil); }
    // the ink rim (the face drawn 8 times offset in ink) is baked under the face here once, not per stripe (perf
    // 2026-11-26: eight full-size draws in each of eight stripes cost a missed frame per stripe in the lead)
    if (g.kind !== "frame") {
      const ink = tinted(c, INK), out = new OffscreenCanvas(w, h), o = out.getContext("2d");
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; o.drawImage(ink, Math.cos(a) * rim, Math.sin(a) * rim); }
      o.drawImage(c, 0, 0);
      drop(ink); drop(c);
      face = { img: out };
    } else face = { img: c };
    return face;
  };
  const f = { x: cu.at.x, y: cu.at.y };
  const p1 = {
    key: `page1|${W}x${H}|${pal.base}${pal.accent}|${g.kind}|${Math.round(g.sx)},${Math.round(g.sy)},${Math.round(g.sw)}|${src ? `${src.width}x${src.height}` : "sil"}`,
    w: cu.w, h: cu.h, stripes: 3,                                   // a fifth of the window: fewer, smaller read-backs
    painters: [
      (x, w, h) => paintPanel(x, w, h, pal, f, 0, pitch),
      (x, w, h) => paintPanel(x, w, h, pal, f, 1, pitch),
      (x, w, h) => { x.drawImage(makeFace(w, h).img, 0, 0); paintPanel(x, w, h, pal, f, 2, pitch); }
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
  surfaces: pageSurfaces,
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const P = comp.page, pad = 60, gEdge = edgeWidth(W, H);
    const [s2, s1, s3] = pageSurfaces(W, H, pal, comp, g, pic);
    const padded = (pts) => pts.map(([x, y]) => [x <= 0 ? -pad : x >= W ? W + pad : x, y <= 0 ? -pad : y >= H ? H + pad : y]);

    // P2: the figure's panel (the window's panel clipped to it), its left gutter edge
    const p2 = el("div", "mth-in-panel is-p2"), j2 = el("div", "mth-in-jolt"), clip2 = el("div", "mth-in-clip");
    clip2.style.clipPath = poly(padded(P.p2));
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    bg.append(surfaceCanvas(s2.key, s2.w, s2.h, s2.painters));
    push.append(bg); clip2.append(push); j2.append(clip2);
    j2.append(edgeSvg(W, H, [[[P.gx(-pad), -pad], [P.gx(H + pad), H + pad]]], gEdge));
    p2.append(j2);
    // the figure: a full-frame portrait inside P2, a cut-out over it (it breaks out over the gutter)
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); figIn.append(drift);
    drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(H)}`;
    if (g.kind === "frame") clip2.append(figIn);

    // P1: the close-up, its gutter edges (right; bottom with a quote)
    const p1 = el("div", "mth-in-panel is-p1"), j1 = el("div", "mth-in-jolt"), clip1 = el("div", "mth-in-clip");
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

    // P3: the balloon's panel (with a quote)
    let p3 = null, j3 = null;
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (P.p3 && b) {
      p3 = el("div", "mth-in-panel is-p3"); j3 = el("div", "mth-in-jolt");
      const clip3 = el("div", "mth-in-clip"), c3 = surfaceCanvas(s3.key, s3.w, s3.h, s3.painters, s3.stripes);
      clip3.style.clipPath = poly(padded(P.p3));
      Object.assign(c3.style, { left: "0px", top: px(s3.top), width: px(s3.w), height: px(s3.h) });
      c3.className = "mth-in-closeup";
      clip3.append(c3); j3.append(clip3);
      j3.append(edgeSvg(W, H, [[[-pad, P.gy(-pad)], [P.meet.x + gEdge, P.gy(P.meet.x + gEdge)]], [[P.gx(P.meet.y - gEdge), P.meet.y - gEdge], [P.gx(H + pad), H + pad]]], gEdge));
      j3.append(b.balloon);
      p3.append(j3);
    }
    stage.append(p1, p2);
    if (p3) stage.append(p3);
    if (g.kind !== "frame") stage.append(figIn);

    // the ribbon: wiped on by a mask (the slide is clipped to its own length and moves; the face counter-moves)
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, slide, dupEl, face, titleEl, kick } = els;
    const wipe = el("div", "mth-in-wipe");
    wipe.append(dupEl, face); slide.append(wipe);
    slide.classList.add("is-masked");
    stage.append(ribbon);

    const bw = ribbonBw(H), lay = {};
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!b) return;
      const gap = 0.025 * H + t.kh * 0.9, r = comp.balloon(g, g.head);
      const room = { ...r, bottom: (x) => Math.min(rib.y(x) - t.rh / 2 / rib.cos - gap, H - 0.04 * H) };
      // in the panel: hugging its right side, aimed up toward the figure across the gutter
      lay.balloon = layBalloon(b, W, H, g.head, room, "right", { x: r.right + 0.08 * W, y: (r.top + room.bottom(r.right)) / 2 - 0.06 * H });
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], X + 140, Math.max(1, E - X - 140), offsetMs, "linear");
      const ent = tl.enterMs, land1 = Math.max(1, Math.round(ent * 0.55)), land2 = Math.max(land1 + 60, ent);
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
      if (g.kind !== "frame") panelTrack(figIn, "translateX", 0.9 * W, Math.max(land2 + 80, C - 70), 2);
      else anim(figIn, [{ transform: `translateX(${px(0.06 * W)})` }, { transform: "none" }], land2 - 200, Math.max(1, C - land2 + 130), offsetMs);
      const p3At = Math.max(ex.balloonAt - 120, C + 260);
      if (p3) panelTrack(p3, "translateY", 0.75 * H, p3At, 0);
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.07)" }], 0, E, offsetMs, "cubic-bezier(.25,.1,.25,1)");
      anim(pan, [{ transform: "translate(0px, 0px) scale(1.02)" }, { transform: `translate(${px(-0.018 * W)}, ${px(0.004 * H)}) scale(1.09)` }], land1, Math.max(1, X - land1), offsetMs, "cubic-bezier(.3,.05,.6,1)");
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(-0.01 * W)}, ${px(-0.006 * H)}) scale(1.03)` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,.05,.6,1)");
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
      if (b) {
        const at = Math.max(ex.balloonAt, p3At + 60);
        anim(b.pop, [{ transform: "scale(0.25)", opacity: 0 }, { transform: "scale(1.06)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], at, 280, offsetMs);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], at + 110 + i * ex.wordMs, 130, offsetMs, "linear"));
      }
      // the clash shake
      const s = Math.max(3, Math.min(W, H) * 0.007);
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.5)})` }, { transform: `translate(${px(s * 0.7)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(-s * 0.3)}, ${px(s * 0.2)})` }, { transform: "none" }], C, 240, offsetMs, "linear");
      // the camera: a gentle push over the whole page through the hold
      const k = lengthShare("intro", E), cs = 1.015 + 0.02 * k;
      cam.style.transformOrigin = `${px(W * 0.5)} ${px(H * 0.45)}`;
      anim(cam, [{ transform: "scale(1)" }, { transform: `scale(${cs.toFixed(4)})` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,.05,.6,1)");
      // the beats: the panels jolt one after another (P1, P2, P3), the name re-stamps
      for (const bt of ex.beats) {
        const kick2 = (n, dx, dy, i) => n && once(n, [{ transform: "none" }, { transform: `translate(${px(dx)}, ${px(dy)})`, offset: 0.3 }, { transform: "none" }], bt + i * 70, 220, offsetMs);
        kick2(j1, -s * 1.2, -s * 0.4, 0); kick2(j2, s * 1.2, -s * 0.4, 1); kick2(j3, -s * 0.6, s * 1.1, 2);
        once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.07)", offset: 0.3 }, { transform: "scale(1)" }], bt + 150, 340, offsetMs);
        if (kick) once(kick, [{ transform: "scale(1)" }, { transform: "scale(1.1)", offset: 0.35 }, { transform: "scale(1)" }], bt + 230, 300, offsetMs);
      }
    }
    return lay;
  }
};
