// Intro variant "smash" (dev/intro-variants.md): the anime eye-catch. The screen cuts to black and a letterbox SLIT opens
// across its middle: an extreme close-up of the character's eyes (the camera at ~2.5x on the head) slowly pushing in;
// at the title hit the black bars fly apart and the camera SMASH-ZOOMS out to a full splash page (no scene: the panel's
// rays fill the screen, the character centred and big), the NAME crashes in from huge to its size on a ribbon that rises
// into place, the title plate stamps after it; the balloon pops beside the head. The hold pushes in, a kick per beat. The
// exit is the opening reversed: the shutter closes to black and fades to the scene.
// Motion, one kind per layer: bars = the shutter (vertical travel, opacity at the very end); cam = the close-up, the smash
// zoom, the hold push (one track); stage = the clash shake; ribbon = a rise along its normal; name = the crash (scale);
// plate = a stamp; balloon = a pop; figure = a slow drift.
import { INTRO_HOLD } from "./intro-layout.mjs";
import { lengthShare } from "./vs-layout.mjs";
import { el, px, anim, track, once, smooth, EASE_OUT, EASE_IN, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec } from "./intro-kit.mjs";

const SMASH = "cubic-bezier(.08,.82,.17,1)";   // the zoom out: almost all of it in the first frames

/** The close-up's zoom: the head (an eye band) fills the slit; capped so the picture is not blown up past ~2x. */
export const closeZoom = (g, H) => Math.min(2.8, Math.max(1.8, (0.5 * H) / Math.max(1, g.h * (g.kind === "frame" ? 0.3 : 0.15))));

export const smash = {
  id: "smash",
  dupDir: -1,
  letters: false,
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage, over } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    dim.style.display = "none";                                                    // the splash covers the scene

    // the splash: the panel over the whole window, the character centred in it
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    const ps = panelSpec(W, H, pal, comp, g);
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    push.append(bg); stage.append(push);
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); stage.append(drift);
    drift.style.transformOrigin = `${px(g.head.x)} ${px(H)}`;
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) stage.append(b.balloon);

    // the ribbon over the camera (the name crashes in at its rest, not inside the zoom), under the shutter
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, slide, titleEl, kick } = els;
    titleEl.style.transformOrigin = "50% 55%";
    over.append(ribbon);

    // the shutter: two ink bars with a paper keyline on their inner edges
    const gEdge = edgeWidth(W, H), half = H / 2 + 2;
    const bars = el("div", "mth-in-bars");
    const top = el("div", "mth-in-bar is-top"), bot = el("div", "mth-in-bar is-bot");
    Object.assign(top.style, { left: "0px", top: "0px", width: px(W), height: px(half) });
    Object.assign(bot.style, { left: "0px", top: px(H - half), width: px(W), height: px(half) });
    for (const bar of [top, bot]) { const line = el("div", "mth-in-barline"); line.style.height = px(gEdge); bar.append(line); }
    bars.append(top, bot);
    if (!reduced) over.append(bars);

    const face = g.face ?? g.head;                                                // the slit's aim, the balloon's tail
    const bw = ribbonBw(H), lay = {};
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!b) return;
      const gap = 0.025 * H + t.kh * 0.9, r = comp.balloon(g, face);
      lay.balloon = layBalloon(b, W, H, face, { ...r, bottom: (x) => rib.y(x) - t.rh / 2 / rib.cos - gap }, r.side);
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      const slit = 0.2 * H, out = half + gEdge * 2;
      const fly = Math.max(1, C - 70), closeAt = X + Math.min(280, (E - X) * 0.55);
      // the shutter: closed (a cut to black), the slit opens, widens a little over the eyes, flies apart at the hit; at the
      // exit it closes again and fades to the scene
      for (const [bar, d] of [[top, -1], [bot, 1]]) {
        track(bar, E, offsetMs, [
          { t: 0, transform: "translateY(0px)", opacity: 1, easing: EASE_OUT },
          { t: Math.min(170, fly - 1), transform: `translateY(${px(d * slit / 2)})`, opacity: 1, easing: "linear" },
          { t: fly, transform: `translateY(${px(d * slit * 0.58)})`, opacity: 1, easing: EASE_OUT },
          { t: fly + 230, transform: `translateY(${px(d * out)})`, opacity: 1, easing: "linear" },
          { t: X, transform: `translateY(${px(d * out)})`, opacity: 1, easing: EASE_IN },
          { t: closeAt, transform: "translateY(0px)", opacity: 1, easing: "linear" },
          { t: closeAt + 40, transform: "translateY(0px)", opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: E, transform: "translateY(0px)", opacity: 0 }
        ]);
      }
      // the camera: the eyes (the face in the middle of the slit, zoomed), a slow push in; the smash out to the page at the
      // hit; the hold pushes in with a kick per beat; the moment the shutter has closed the composition is hidden (the
      // black then fades to the scene): one track, transform + opacity
      const Z = closeZoom(g, H), k = lengthShare("intro", E), cs = 1.025 + 0.035 * k;
      // the eyes in the slit (the face), the camera panning slowly across them (held, never a still frame)
      const fx = face.x, ty = H / 2 - face.y, tx = W / 2 - fx, pan = 0.035 * W;
      const close = (sc, dx = 0) => `translate(${px(tx + dx)}, ${px(ty)}) scale(${sc.toFixed(4)})`;
      const camAt = (t) => { const v = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))), u = 0.6 * v + 0.4 * smooth(v); return 1 + (cs - 1) * u; };
      const ct = (sc) => `translate(0px, 0px) scale(${sc.toFixed(4)})`;
      cam.style.transformOrigin = `${px(fx)} ${px(face.y)}`;
      const settle = C + 300;
      const ck = [
        { t: 0, transform: close(Z, pan), easing: "cubic-bezier(.3,0,.6,1)" },
        { t: fly, transform: close(Z * 1.1, -pan), easing: SMASH },
        { t: settle, transform: ct(camAt(settle)), easing: "linear" }
      ];
      for (const bt of ex.beats) {
        if (bt < settle + 20) continue;
        ck.push({ t: bt, transform: ct(camAt(bt)), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: bt + 80, transform: ct(camAt(bt + 80) * 1.035), easing: "cubic-bezier(.3,0,.2,1)" }, { t: bt + INTRO_HOLD.beatMs, transform: ct(camAt(bt + INTRO_HOLD.beatMs)), easing: "linear" });
      }
      const rest = ct(camAt(X));
      ck.push({ t: X, transform: rest }, { t: closeAt, transform: rest, easing: "steps(1, end)" }, { t: Math.min(E, closeAt + 20), transform: rest, hide: true }, { t: E, transform: rest, hide: true });
      track(cam, E, offsetMs, ck.map(({ hide, ...f }) => ({ ...f, opacity: hide ? 0 : 1 })));
      track(ribbon, E, offsetMs, [{ t: 0, opacity: 1 }, { t: closeAt, opacity: 1, easing: "steps(1, end)" }, { t: Math.min(E, closeAt + 20), opacity: 0 }, { t: E, opacity: 0 }]);
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.06)" }], 0, E, offsetMs, "cubic-bezier(.25,.1,.25,1)");
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(0.006 * W)}, ${px(-0.006 * H)}) scale(1.02)` }], C, Math.max(1, X - C), offsetMs, "cubic-bezier(.3,.05,.6,1)");
      // the ribbon rises into place at the hit (along its normal), the name crashes in from huge
      track(slide, E, offsetMs, [
        { t: 0, transform: `translateY(${px(0.4 * H)})` },
        { t: Math.max(1, C - 90), transform: `translateY(${px(0.4 * H)})`, easing: EASE_OUT },
        { t: C + 120, transform: `translateY(${px(-0.008 * H)})`, easing: "ease-out" },
        { t: C + 240, transform: "translateY(0px)" },
        { t: E, transform: "translateY(0px)" }
      ]);
      anim(titleEl, [{ transform: "scale(3.2)", opacity: 0 }, { transform: "scale(0.93)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C - 30, 300, offsetMs, "cubic-bezier(.2,.9,.25,1)");
      if (kick) anim(kick, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 190, 220, offsetMs);
      if (b) {
        const at = Math.max(ex.balloonAt, C + 330);
        anim(b.pop, [{ transform: "scale(0.25)", opacity: 0 }, { transform: "scale(1.06)", opacity: 1, offset: 0.6 }, { transform: "scale(1)", opacity: 1 }], at, 280, offsetMs);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], at + 110 + i * ex.wordMs, 130, offsetMs, "linear"));
      }
      // the clash shake (a heavier one: the zoom lands), then a small one per beat with the name's re-stamp
      const s = Math.max(4, Math.min(W, H) * 0.009);
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.6)})` }, { transform: `translate(${px(s * 0.8)}, ${px(-s * 0.5)})` }, { transform: `translate(${px(-s * 0.4)}, ${px(s * 0.3)})` }, { transform: "none" }], C + 40, 260, offsetMs, "linear");
      for (const bt of ex.beats) {
        if (bt < C + 320) continue;
        once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.09)", offset: 0.3 }, { transform: "scale(1)" }], bt + 30, 340, offsetMs);
        if (kick) once(kick, [{ transform: "scale(1)" }, { transform: "scale(1.1)", offset: 0.35 }, { transform: "scale(1)" }], bt + 110, 300, offsetMs);
        once(stage, [{ transform: "none" }, { transform: `translate(${px(s * 0.5)}, ${px(-s * 0.3)})` }, { transform: `translate(${px(-s * 0.3)}, ${px(s * 0.2)})` }, { transform: "none" }], bt + 60, 200, offsetMs, "linear");
      }
    }
    return lay;
  }
};
