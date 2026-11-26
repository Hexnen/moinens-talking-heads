// Intro variant "cut-in" (the original, dev/vs-screen-plan.md §4.1): a slanted comic panel band crosses the screen with the
// scene still visible above and below it; the character cuts in from the left and stands in it, cut by its lower edge
// and breaking out over its upper edge (a full-frame portrait stays inside the band, soft toward the rays); a yellow
// ribbon with the NAME slams across at the clash (the "title hit"), the title on a small black plate over its left end;
// the catchphrase follows as a speech balloon, its tail at the head.
//
// Motion, one kind per layer, all WAAPI on the shared timeline: dim = opacity; band, figure layer and front edge = one
// horizontal travel (in from the left, out to the right after a wind-up); figure = its own cut-in inside the band and a
// slow push through the hold; panel rays = a slow zoom; ribbon = a slam along its own axis at the clash and out the other
// way; name / title plate = a stamp (scale); balloon = a pop from its tail; stage = the clash shake; cam = a slow push
// toward the head with a kick at each beat, the name re-stamping. Static: the finished composition, no motion.
import { bandGeom } from "./intro-layout.mjs";
import { INTRO_HOLD } from "./intro-layout.mjs";
import { lengthShare } from "./vs-layout.mjs";
import { el, px, poly, anim, track, once, smooth, EASE_OUT, EASE_IN, edgeSvg, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec } from "./intro-kit.mjs";

export const cutIn = {
  id: "cut-in",
  dupDir: -1,
  letters: false,
  /** The surfaces prepare bakes ahead and the mount shows: the window's panel. */
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const band = bandGeom(W, H, 40);
    const gEdge = edgeWidth(W, H);

    // band: panel colour, rays from the head, halftone; the portrait (frame) inside it; the upper edge
    const bandEl = el("div", "mth-in-band");
    const clip = el("div", "mth-in-clip");
    clip.style.clipPath = poly(band.poly);
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    const ps = panelSpec(W, H, pal, comp, g);
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    push.append(bg); clip.append(push); bandEl.append(clip);
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); figIn.append(drift);
    drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(H)}`;
    const topLine = [[-40, band.top(-40)], [W + 40, band.top(W + 40)]], botLine = [[-40, band.bottom(-40)], [W + 40, band.bottom(W + 40)]];
    let cast = null;
    if (g.kind === "frame") { clip.append(figIn); bandEl.append(edgeSvg(W, H, [topLine], gEdge)); }
    else {
      bandEl.append(edgeSvg(W, H, [topLine], gEdge));
      cast = el("div", "mth-in-cast");                                           // above the lower edge only: it breaks out at the top
      cast.style.clipPath = `polygon(${px(-40)} ${px(-H)}, ${px(W + 40)} ${px(-H)}, ${px(W + 40)} ${px(band.bottom(W + 40))}, ${px(-40)} ${px(band.bottom(-40))})`;
      cast.append(figIn);
    }
    const front = el("div", "mth-in-front");
    front.append(edgeSvg(W, H, [botLine], gEdge));
    stage.append(bandEl);
    if (cast) stage.append(cast);
    stage.append(front);

    // ribbon: yellow strip with the accent duplicate under it, steeper than the band, off both window sides
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, slide, titleEl, kick } = els;
    stage.append(ribbon);
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) stage.append(b.balloon);

    // text layout (measured; again once the fonts have loaded if they had not)
    const bw = ribbonBw(H), lay = {};
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!b) return;
      // balloon: right of the head, above the ribbon (and its title plate)
      const gap = 0.025 * H + t.kh * 0.9, r = comp.balloon(g, g.head);
      lay.balloon = layBalloon(b, W, H, g.head, { ...r, bottom: (x) => rib.y(x) - t.rh / 2 / rib.cos - gap }, r.side);
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 220, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], X + 120, Math.max(1, E - X - 120), offsetMs, "linear");
      // the band group: in from the left, out to the right after a short pull back (the exit winds up)
      const land = Math.max(1, Math.min(tl.enterMs, C - 120));
      const wind = X + Math.min(150, (E - X) * 0.28);
      for (const n of [bandEl, cast, front].filter(Boolean)) {
        track(n, E, offsetMs, [
          { t: 0, transform: `translateX(${px(-1.08 * W)})`, easing: EASE_OUT },
          { t: land, transform: "translateX(0px)", easing: "linear" },
          { t: X, transform: "translateX(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
          { t: wind, transform: `translateX(${px(-0.014 * W)})`, easing: EASE_IN },
          { t: E, transform: `translateX(${px(1.12 * W)})` }
        ]);
      }
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.08)" }], 0, E, offsetMs, "cubic-bezier(.25,.1,.25,1)");
      // the figure's own cut-in (lands just before the hit) and the push through the hold
      track(figIn, E, offsetMs, [
        { t: 0, transform: `translateX(${px(-0.36 * W)})`, easing: EASE_OUT },
        { t: Math.max(land + 60, C - 70), transform: `translateX(${px(0.008 * W)})`, easing: "ease-out" },
        { t: C + 110, transform: "translateX(0px)" },
        { t: E, transform: "translateX(0px)" }
      ]);
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(0.014 * W)}, ${px(-0.006 * H)}) scale(1.03)` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,.05,.6,1)");
      // ribbon: waits off the right, slams in along its axis at the clash, leaves to the left
      track(slide, E, offsetMs, [
        { t: 0, transform: `translateX(${px(span)})` },
        { t: Math.max(1, C - 150), transform: `translateX(${px(span)})`, easing: EASE_IN },
        { t: C, transform: `translateX(${px(-0.018 * W)})`, easing: EASE_OUT },
        { t: C + 170, transform: "translateX(0px)" },
        { t: Math.min(E - 1, X + 20), transform: "translateX(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: Math.min(E - 1, X + 20 + Math.min(140, (E - X) * 0.26)), transform: `translateX(${px(0.012 * W)})`, easing: EASE_IN },
        { t: E, transform: `translateX(${px(-span)})` }
      ]);
      anim(titleEl, [{ transform: "scale(1.5)", opacity: 0 }, { transform: "scale(0.95)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 10, 240, offsetMs);
      if (kick) anim(kick, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 120, 220, offsetMs);
      if (b) {
        anim(b.pop, [{ transform: "scale(0.25)", opacity: 0 }, { transform: "scale(1.06)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], ex.balloonAt, 280, offsetMs);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], ex.balloonAt + 110 + i * ex.wordMs, 130, offsetMs, "linear"));
        anim(b.balloon, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.86)", opacity: 0 }], X + 60, Math.max(1, Math.min(220, E - X - 60)), offsetMs, EASE_IN);
      }
      // the clash shake
      const s = Math.max(3, Math.min(W, H) * 0.007);
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.5)})` }, { transform: `translate(${px(s * 0.7)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(-s * 0.3)}, ${px(s * 0.2)})` }, { transform: "none" }], C, 240, offsetMs, "linear");
      // the camera: a slow push toward the head from the hit to the exit, a kick at each beat (one track: no two animations
      // on one node), held through the exit; mostly linear (a smoothstep alone stalls through the last part of a long hold)
      const k = lengthShare("intro", E), cs = 1.03 + 0.035 * k;
      const camAt = (t) => { const v = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))), u = 0.6 * v + 0.4 * smooth(v); return { x: -0.012 * W * u, y: 0.008 * H * u, s: 1 + (cs - 1) * u }; };
      const ct = (v) => `translate(${px(v.x)}, ${px(v.y)}) scale(${v.s.toFixed(4)})`;
      cam.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
      const ck = [{ t: 0, transform: "none" }, { t: C, transform: ct(camAt(C)), easing: "linear" }];
      for (const bt of ex.beats) {
        const a = camAt(bt), pk = camAt(bt + 80), z = camAt(bt + INTRO_HOLD.beatMs);
        ck.push({ t: bt, transform: ct(a), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: bt + 80, transform: ct({ ...pk, s: pk.s * 1.022 }), easing: "cubic-bezier(.3,0,.2,1)" }, { t: bt + INTRO_HOLD.beatMs, transform: ct(z), easing: "linear" });
      }
      ck.push({ t: X, transform: ct(camAt(X)) }, { t: E, transform: ct(camAt(X)) });
      track(cam, E, offsetMs, ck);
      // the beats: the name re-stamps (and the title plate after it), a small shake (one-off, no fill)
      for (const bt of ex.beats) {
        once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.07)", offset: 0.3 }, { transform: "scale(1)" }], bt + 30, 360, offsetMs);
        if (kick) once(kick, [{ transform: "scale(1)" }, { transform: "scale(1.1)", offset: 0.35 }, { transform: "scale(1)" }], bt + 110, 300, offsetMs);
        once(stage, [{ transform: "none" }, { transform: `translate(${px(s * 0.6)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(-s * 0.4)}, ${px(s * 0.3)})` }, { transform: "none" }], bt + 60, 200, offsetMs, "linear");
      }
    }
    return lay;
  }
};
