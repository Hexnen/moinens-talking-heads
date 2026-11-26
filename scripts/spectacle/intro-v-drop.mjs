// Intro variant "drop" (dev/intro-variants.md, v2: dev/intro-variants-v2.md): the vertical one. A tall panel (a pillar
// leaning right) FALLS from above onto the right half and lands with a jolt while the left of the screen fills with the
// variant's own dark FIELD (halftone, speed streaks falling through it the whole show: no bare map under the lettering);
// then the character DROPS out of the sky into the pillar and lands at the title hit (a landing: dust ring and cracks at
// the pillar's foot, the figure squashes and springs back); the NAME stands up a SPINE at the left edge, parallel to the
// pillar, read top to bottom, its letters cascading down it, the title plate at its top on the field side; the
// catchphrase balloon HANGS in from above on a pivot (a damped swing, the whole text at once) and sways through the
// hold; the rumble words stand in the field under it. The hold: the camera tilts up the figure (a kick per beat), the
// streaks fall, the balloon sways, each beat thumps the figure and ripples the letters. Exit: everything falls through the
// bottom of the screen, the field slides out to the left.
// Motion, one kind per layer: dim = opacity; field = horizontal travel; streaks = a fall each (linear, the whole show);
// pillar = vertical travel; figure (figIn) = the drop and the fall out; figEl = the landing squash; drift = a slow push;
// spine slide = a fall along its axis; letters = a slide each; plate = a slide; balloon = the swing + sway + fall (one
// track); stage = the landing and clash shakes; cam = the tilt with a kick per beat.
import { INTRO_HOLD } from "./intro-layout.mjs";
import { lengthShare } from "./vs-layout.mjs";
import { el, svgEl, px, poly, anim, track, once, smooth, EASE_OUT, EASE_IN, edgeSvg, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, halftone, dotPitch, mouthOf, layerEl } from "./intro-kit.mjs";

const FALL = "cubic-bezier(.55,0,.9,.45)";   // accelerating: a fall, not a slide

/** The field's picture: dark with the panel's dots, faint (a surface baked in the lead, like the panel). */
function fieldSpec(W, H, pal, comp) {
  const w = Math.ceil(comp.field(0) + 4), pitch = dotPitch(W, H);
  return { key: `dropfield|${W}x${H}|${pal.dark}${pal.base}`, w, h: H, stripes: 4,
    painters: [(x, w, h) => { x.fillStyle = pal.dark; x.fillRect(0, 0, w, h); }, (x, w, h) => { x.globalAlpha = 0.55; halftone(x, w, h, pal.base, pitch); x.globalAlpha = 1; }] };
}
/** A deterministic random for a show (every seat draws the same streaks). */
function rand(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
/** Speed streaks falling through the field: an SVG `tall` x H high with n vertical strokes, the look moves it down. */
function streaks(w, H, tall, n, colors, widths, r) {
  const svg = svgEl("svg", { class: "mth-in-streaks", width: w.toFixed(0), height: (tall * H).toFixed(0), viewBox: `0 0 ${w.toFixed(0)} ${(tall * H).toFixed(0)}` });
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * tall * H, len = H * (0.05 + 0.22 * r()), sw = widths[0] + (widths[1] - widths[0]) * r();
    svg.append(svgEl("line", { x1: x.toFixed(1), y1: y.toFixed(1), x2: x.toFixed(1), y2: (y + len).toFixed(1), stroke: colors[i % colors.length], "stroke-width": sw.toFixed(1), "stroke-linecap": "round" }));
  }
  return svg;
}

export const dropIn = {
  id: "drop",
  dupDir: 1,          // the accent duplicate trails right: the figure faces the spine on the left
  letters: true,
  impact: Object.freeze({ kind: "landing", tone: "dust", magnitude: 1.0,
    frames: [{ type: "lines", ticks: 1 }, { type: "cracks", ticks: 3 }, { type: "ring", ticks: 3 }, { type: "dots", ticks: 2 }, { type: "fade", ticks: 3 }] }),
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g), fieldSpec(W, H, pal, comp)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, seed, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const P = comp.pillar, pad = 60;
    const gEdge = edgeWidth(W, H);

    // the field: the left of the screen up to the pillar, dark with dots and falling streaks; the rumble words' layer
    const field = el("div", "mth-in-field"), fclip = el("div", "mth-in-clip is-field");
    fclip.style.clipPath = poly([[-pad, -pad], [comp.field(-pad), -pad], [comp.field(H + pad), H + pad], [-pad, H + pad]]);
    const fs = fieldSpec(W, H, pal, comp), fc = surfaceCanvas(fs.key, fs.w, fs.h, fs.painters, fs.stripes);
    fc.className = "mth-in-closeup";
    Object.assign(fc.style, { left: "0px", top: "0px", width: px(fs.w), height: px(fs.h) });
    const r = rand(`drop:${seed}`);
    const far = streaks(fs.w, H, 2, 40, [pal.ray, pal.dot], [1.5, 3.5], r), near = streaks(fs.w, H, 3, 20, [pal.accent, "#fffdf3", pal.ray], [3, 7], r);
    far.style.opacity = "0.6"; near.style.opacity = "0.75";
    fclip.append(fc, far, near);
    const words = layerEl();
    field.append(fclip, words);
    stage.append(field);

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

    // the figure: drops in from above; a full-frame portrait inside the pillar, a cut-out free of it (it breaks out)
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h), transformOrigin: "50% 100%" });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); figIn.append(drift);
    drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(H)}`;
    if (g.kind === "frame") clip.append(figIn); else stage.append(figIn);

    // the spine: the ribbon standing up the left edge, the name letter by letter down it
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker, { letters: true }), { ribbon, slide, titleEl, kick } = els;
    stage.append(ribbon);
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) stage.append(b.balloon);

    const face = g.face ?? g.head;
    const bw = ribbonBw(H), lay = { words: { zones: [comp.menace(g)], parents: [words], near: { x: comp.field(0.62 * H) * 0.55, y: 0.66 * H } } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!b) return;
      // the balloon hangs in the field left of the face, clear of the spine and its plate
      const rr = comp.balloon(g, face), spineR = Math.max(t.titleBox.x + t.titleBox.w, t.kickBox ? t.kickBox.x + t.kickBox.w : 0);
      const room = { ...rr, left: Math.max(rr.left, spineR + 0.025 * W) };
      lay.balloon = layBalloon(b, W, H, face, room, rr.side, mouthOf(g));
      // the swing's pivot: above the balloon's middle (it hangs from the top of the frame)
      const o = `${px(lay.balloon.w / 2)} ${px(-0.14 * H)}`;
      b.balloon.style.transformOrigin = o;
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], X + 140, Math.max(1, E - X - 140), offsetMs, "linear");
      const land = Math.max(1, Math.min(tl.enterMs, C - 200));
      const wind = X + Math.min(140, (E - X) * 0.26);
      // the field: sweeps in from the left under the falling pillar, slides back out at the exit
      track(field, E, offsetMs, [
        { t: 0, transform: `translateX(${px(-0.62 * W)})`, easing: EASE_OUT },
        { t: Math.max(1, land - 40), transform: "translateX(0px)", easing: "linear" },
        { t: X + 40, transform: "translateX(0px)", easing: EASE_IN },
        { t: E, transform: `translateX(${px(-0.64 * W)})` }
      ]);
      anim(far, [{ transform: `translateY(${px(-H)})` }, { transform: "translateY(0px)" }], 0, E, offsetMs, "linear");
      anim(near, [{ transform: `translateY(${px(-2 * H)})` }, { transform: "translateY(0px)" }], 0, E, offsetMs, "linear");
      // the pillar falls (accelerating), lands with a small give, holds, lifts a little and falls through
      track(pillar, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-1.18 * H)})`, easing: FALL },
        { t: land, transform: `translateY(${px(0.016 * H)})`, easing: EASE_OUT },
        { t: land + 130, transform: "translateY(0px)", easing: "linear" },
        { t: X, transform: "translateY(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: wind, transform: `translateY(${px(-0.022 * H)})`, easing: FALL },
        { t: E, transform: `translateY(${px(1.2 * H)})` }
      ]);
      anim(push, [{ transform: "scale(1.02)" }, { transform: "scale(1.14)" }], 0, E, offsetMs, "linear");
      // the figure drops out of the sky after the pillar has landed and lands ON the hit, then falls out with the pillar
      const fall0 = Math.max(land + 40, C - 330);
      track(figIn, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-1.15 * H)})` },
        { t: fall0, transform: `translateY(${px(-1.15 * H)})`, easing: FALL },
        { t: C, transform: "translateY(0px)", easing: "linear" },
        { t: X, transform: "translateY(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: wind, transform: `translateY(${px(-0.022 * H)})`, easing: FALL },
        { t: E, transform: `translateY(${px(1.2 * H)})` }
      ]);
      // stretched in the fall, squashed on the landing, springing back (follow-through)
      // (its own window, fall to settle: the beats' thumps on the same node come after it)
      const sq = Math.max(1, C + 260 - fall0), at = (t) => Math.min(1, Math.max(0, (t - fall0) / sq));
      anim(figEl, [
        { offset: 0, transform: "scale(0.94, 1.08)" },
        { offset: at(C - 1), transform: "scale(0.94, 1.08)", easing: "steps(1, end)" },
        { offset: at(C), transform: "scale(1.06, 0.9)", easing: EASE_OUT },
        { offset: at(C + 120), transform: "scale(0.98, 1.03)", easing: "cubic-bezier(.4,0,.6,1)" },
        { offset: 1, transform: "scale(1, 1)" }
      ], fall0, sq, offsetMs, "linear");
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(-0.01 * W)}, ${px(-0.01 * H)}) scale(1.035)` }], C, Math.max(1, E - C), offsetMs, "linear");
      // the spine: falls down its own axis onto the screen just before the hit, falls on through at the exit
      const sp = 0.018 * H;
      track(slide, E, offsetMs, [
        { t: 0, transform: `translateX(${px(-span)})` },
        { t: Math.max(1, C - 230), transform: `translateX(${px(-span)})`, easing: FALL },
        { t: C - 40, transform: `translateX(${px(sp)})`, easing: EASE_OUT },
        { t: C + 120, transform: "translateX(0px)" },
        { t: Math.min(E - 1, X + 30), transform: "translateX(0px)", easing: "cubic-bezier(.3,0,.5,1)" },
        { t: Math.min(E - 1, X + 30 + Math.min(120, (E - X) * 0.22)), transform: `translateX(${px(-sp)})`, easing: FALL },
        { t: E, transform: `translateX(${px(span)})` }
      ]);
      // the name: letter by letter, each sliding down the spine onto its place (a cascade over at most ~0.4 s), the plate after it
      const chars = [...titleEl.querySelectorAll(".mth-in-ch")];
      const n = chars.length, spread = Math.min(420, 34 * Math.max(0, n - 1)), step = n > 1 ? spread / (n - 1) : 0;
      chars.forEach((c, i) => anim(c, [{ transform: "translateX(-2.2em) scale(1.25)", opacity: 0 }, { transform: "translateX(0.08em) scale(0.96)", opacity: 1, offset: 0.62 }, { transform: "none", opacity: 1 }], C - 40 + i * step, 230, offsetMs));
      if (kick) anim(kick, [{ transform: "translateX(-3em)", opacity: 0 }, { transform: "translateX(0.1em)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], C + 90 + spread * 0.5, 260, offsetMs);
      // the balloon: hangs in from above on its pivot (a damped swing), sways through the hold, falls at the exit
      if (b) {
        const at = Math.max(ex.balloonAt, C + spread + 100), up = `translateY(${px(-0.8 * H)})`;
        const bk = [
          { t: 0, transform: `${up} rotate(16deg)` },
          { t: at, transform: `${up} rotate(16deg)`, easing: "cubic-bezier(.5,0,.8,.6)" },
          { t: at + 220, transform: "translateY(0px) rotate(-7deg)", easing: "cubic-bezier(.3,0,.5,1)" },
          { t: at + 430, transform: "translateY(0px) rotate(4deg)", easing: "cubic-bezier(.4,0,.6,1)" },
          { t: at + 620, transform: "translateY(0px) rotate(-2deg)", easing: "cubic-bezier(.4,0,.6,1)" },
          { t: at + 800, transform: "translateY(0px) rotate(0.9deg)", easing: "cubic-bezier(.4,0,.6,1)" }
        ];
        for (let t = at + 1650, i = 0; t < X - 100; t += 850, i++) bk.push({ t, transform: `translateY(0px) rotate(${i % 2 ? 1.3 : -1.3}deg)`, easing: "cubic-bezier(.4,0,.6,1)" });
        // the fall: it fades as it drops (gone before the field has slid off what lies under it: no words over the scene)
        const f0 = Math.max(at + 801, X + 20), f1 = Math.min(E, f0 + Math.max(60, Math.min(170, (E - f0) * 0.4)));
        bk.push({ t: f0, transform: "translateY(0px) rotate(0deg)", easing: FALL },
          { t: f1, transform: `translateY(${px(0.22 * H)}) rotate(-3deg)`, opacity: 0, easing: "linear" },
          { t: E, transform: `translateY(${px(1.15 * H)}) rotate(-10deg)`, opacity: 0 });
        track(b.balloon, E, offsetMs, bk.map((k) => ({ opacity: 1, ...k })));
      }
      // the stage: a short vertical jolt at the pillar's landing, a heavier one at the figure's (the hit)
      const s = Math.max(3, Math.min(W, H) * 0.007);
      anim(stage, [{ transform: "none" }, { transform: `translateY(${px(s * 1.6)})` }, { transform: `translate(${px(-s * 0.5)}, ${px(-s * 0.8)})` }, { transform: `translate(${px(s * 0.3)}, ${px(s * 0.3)})` }, { transform: "none" }], C, 260, offsetMs, "linear");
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
      // the beats: the figure thumps (a small squash), a ripple runs down the letters (each hops off the spine), the plate after
      for (const bt of ex.beats) {
        once(figEl, [{ transform: "scale(1, 1)" }, { transform: "scale(1.025, 0.97)", offset: 0.25 }, { transform: "scale(0.995, 1.01)", offset: 0.6 }, { transform: "scale(1, 1)" }], bt, 300, offsetMs, "linear");
        const rs = Math.min(22, 300 / Math.max(1, n));
        chars.forEach((c, i) => once(c, [{ transform: "none" }, { transform: "translateY(-0.18em) scale(1.08)", offset: 0.4 }, { transform: "none" }], bt + 30 + i * rs, 240, offsetMs));
        if (kick) once(kick, [{ transform: "none" }, { transform: "translateY(-0.25em)", offset: 0.4 }, { transform: "none" }], bt + 60 + n * rs, 240, offsetMs);
      }
    }
    return lay;
  }
};
