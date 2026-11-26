// Intro variant "drop" (dev/intro-variants.md): the vertical one, mirrored. A tall panel (a pillar leaning right, the
// scene still visible on both sides of it) FALLS from above onto the right half and lands with a jolt; the character
// RISES into it from below the screen and breaks out over its left edge; the ribbon slams in from the LEFT, rising to the
// left, and the NAME lands on it letter by letter (each letter drops in, a cascade), the title plate drops after it; the
// catchphrase balloon stands left of the head. The hold tilts the camera up the figure; each beat ripples the letters.
// The exit winds up (the pillar lifts) and everything falls through the bottom of the screen.
// Motion, one kind per layer: dim = opacity; pillar = vertical travel (falls in, falls out); figure = its own rise and the
// fall out with the pillar; drift = a slow push; ribbon = a slam along its axis; letters = a drop each; plate = a drop;
// balloon = a pop; stage = the landing and clash shakes; cam = the tilt with a kick per beat.
import { INTRO_HOLD } from "./intro-layout.mjs";
import { lengthShare } from "./vs-layout.mjs";
import { el, px, poly, anim, track, once, smooth, EASE_OUT, EASE_IN, edgeSvg, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec } from "./intro-kit.mjs";

const FALL = "cubic-bezier(.55,0,.9,.45)";   // accelerating: a fall, not a slide

export const dropIn = {
  id: "drop",
  dupDir: 1,          // the accent duplicate trails right: the figure faces the ribbon coming from the left
  letters: true,
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const P = comp.pillar, pad = 60;
    const gEdge = edgeWidth(W, H);

    // the pillar: panel colour, rays from the head, halftone; its two edges
    const pillar = el("div", "mth-in-band mth-in-pillar");
    const clip = el("div", "mth-in-clip");
    clip.style.clipPath = poly([[P.left(-pad), -pad], [P.right(-pad), -pad], [P.right(H + pad), H + pad], [P.left(H + pad), H + pad]]);
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    const ps = panelSpec(W, H, pal, comp, g);
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    push.append(bg); clip.append(push); pillar.append(clip);
    pillar.append(edgeSvg(W, H, [[[P.left(-pad), -pad], [P.left(H + pad), H + pad]], [[P.right(-pad), -pad], [P.right(H + pad), H + pad]]], gEdge));
    stage.append(pillar);

    // the figure: rises from below; a full-frame portrait inside the pillar, a cut-out free of it (it breaks out)
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); figIn.append(drift);
    drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(H)}`;
    if (g.kind === "frame") clip.append(figIn); else stage.append(figIn);

    // ribbon from the left, the name letter by letter
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker, { letters: true }), { ribbon, slide, titleEl, kick } = els;
    stage.append(ribbon);
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) stage.append(b.balloon);

    const bw = ribbonBw(H), lay = {};
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!b) return;
      const gap = 0.025 * H + t.kh * 0.9, face = g.face ?? g.head, r = comp.balloon(g, face);
      lay.balloon = layBalloon(b, W, H, face, { ...r, bottom: (x) => rib.y(x) - t.rh / 2 / rib.cos - gap }, r.side);
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], X + 140, Math.max(1, E - X - 140), offsetMs, "linear");
      const land = Math.max(1, Math.min(tl.enterMs, C - 160));
      const wind = X + Math.min(140, (E - X) * 0.26);
      // the pillar falls (accelerating), lands with a small give, holds, lifts a little and falls through
      track(pillar, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-1.18 * H)})`, easing: FALL },
        { t: land, transform: `translateY(${px(0.016 * H)})`, easing: EASE_OUT },
        { t: land + 130, transform: "translateY(0px)", easing: "linear" },
        { t: X, transform: "translateY(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: wind, transform: `translateY(${px(-0.022 * H)})`, easing: FALL },
        { t: E, transform: `translateY(${px(1.2 * H)})` }
      ]);
      anim(push, [{ transform: "scale(1.02)" }, { transform: "scale(1.09)" }], 0, E, offsetMs, "cubic-bezier(.25,.1,.25,1)");
      // the figure rises after the landing (lands just before the hit, a small overshoot) and falls out with the pillar
      const rise0 = Math.min(land + 20, C - 200);
      track(figIn, E, offsetMs, [
        { t: 0, transform: `translateY(${px(1.05 * H)})` },
        { t: rise0, transform: `translateY(${px(1.05 * H)})`, easing: EASE_OUT },
        { t: Math.max(rise0 + 120, C - 50), transform: `translateY(${px(-0.014 * H)})`, easing: "ease-out" },
        { t: C + 130, transform: "translateY(0px)" },
        { t: X, transform: "translateY(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: wind, transform: `translateY(${px(-0.022 * H)})`, easing: FALL },
        { t: E, transform: `translateY(${px(1.2 * H)})` }
      ]);
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(-0.01 * W)}, ${px(-0.01 * H)}) scale(1.035)` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,.05,.6,1)");
      // ribbon: waits off the left, slams in along its axis at the clash, leaves to the right
      track(slide, E, offsetMs, [
        { t: 0, transform: `translateX(${px(-span)})` },
        { t: Math.max(1, C - 150), transform: `translateX(${px(-span)})`, easing: EASE_IN },
        { t: C, transform: `translateX(${px(0.018 * W)})`, easing: EASE_OUT },
        { t: C + 170, transform: "translateX(0px)" },
        { t: Math.min(E - 1, X + 20), transform: "translateX(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: Math.min(E - 1, X + 20 + Math.min(140, (E - X) * 0.26)), transform: `translateX(${px(-0.012 * W)})`, easing: EASE_IN },
        { t: E, transform: `translateX(${px(span)})` }
      ]);
      // the name: letter by letter, each dropping onto the ribbon (a cascade over at most ~0.4 s), the plate after it
      const chars = [...titleEl.querySelectorAll(".mth-in-ch")];
      const n = chars.length, spread = Math.min(420, 34 * Math.max(0, n - 1)), step = n > 1 ? spread / (n - 1) : 0;
      chars.forEach((c, i) => anim(c, [{ transform: "translateY(-0.95em) scale(1.25)", opacity: 0 }, { transform: "translateY(0.06em) scale(0.97)", opacity: 1, offset: 0.62 }, { transform: "none", opacity: 1 }], C - 40 + i * step, 230, offsetMs));
      if (kick) anim(kick, [{ transform: "translateY(-1.4em)", opacity: 0 }, { transform: "translateY(0.08em)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], C + 90 + spread * 0.5, 240, offsetMs);
      if (b) {
        anim(b.pop, [{ transform: "scale(0.25)", opacity: 0 }, { transform: "scale(1.06)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], Math.max(ex.balloonAt, C + spread + 120), 280, offsetMs);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], Math.max(ex.balloonAt, C + spread + 120) + 110 + i * ex.wordMs, 130, offsetMs, "linear"));
        anim(b.balloon, [{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.86)", opacity: 0 }], X + 40, Math.max(1, Math.min(200, E - X - 40)), offsetMs, EASE_IN);
      }
      // the stage: a short vertical jolt at the landing, the clash shake at the hit
      const s = Math.max(3, Math.min(W, H) * 0.007);
      // (the clash shake fills; the landing jolt is a one-off made after it, so it is not hidden under the shake's fill)
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(s)}, ${px(s * 0.5)})` }, { transform: `translate(${px(-s * 0.7)}, ${px(-s * 0.4)})` }, { transform: `translate(${px(s * 0.3)}, ${px(s * 0.2)})` }, { transform: "none" }], Math.max(C, land + 180), 240, offsetMs, "linear");
      once(stage, [{ transform: "none" }, { transform: `translateY(${px(s * 1.1)})` }, { transform: `translateY(${px(-s * 0.5)})` }, { transform: "none" }], land, 170, offsetMs, "linear");
      // the camera: tilts up the figure (the content sinks) with a slow push toward the head; a kick at each beat
      const k = lengthShare("intro", E), cs = 1.025 + 0.03 * k;
      const camAt = (t) => { const v = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))), u = 0.6 * v + 0.4 * smooth(v); return { x: 0.006 * W * u, y: 0.022 * H * u, s: 1 + (cs - 1) * u }; };
      const ct = (v) => `translate(${px(v.x)}, ${px(v.y)}) scale(${v.s.toFixed(4)})`;
      cam.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
      const ck = [{ t: 0, transform: "none" }, { t: C, transform: ct(camAt(C)), easing: "linear" }];
      for (const bt of ex.beats) {
        const a = camAt(bt), pk = camAt(bt + 80), z = camAt(bt + INTRO_HOLD.beatMs);
        ck.push({ t: bt, transform: ct(a), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: bt + 80, transform: ct({ ...pk, y: pk.y - 0.008 * H, s: pk.s * 1.015 }), easing: "cubic-bezier(.3,0,.2,1)" }, { t: bt + INTRO_HOLD.beatMs, transform: ct(z), easing: "linear" });
      }
      ck.push({ t: X, transform: ct(camAt(X)) }, { t: E, transform: ct(camAt(X)) });
      track(cam, E, offsetMs, ck);
      // the beats: a ripple runs through the letters (each hops), the plate after it
      for (const bt of ex.beats) {
        const rs = Math.min(22, 300 / Math.max(1, n));
        chars.forEach((c, i) => once(c, [{ transform: "none" }, { transform: "translateY(-0.16em) scale(1.06)", offset: 0.4 }, { transform: "none" }], bt + 30 + i * rs, 240, offsetMs));
        if (kick) once(kick, [{ transform: "none" }, { transform: "translateY(-0.2em)", offset: 0.4 }, { transform: "none" }], bt + 60 + n * rs, 240, offsetMs);
      }
    }
    return lay;
  }
};
