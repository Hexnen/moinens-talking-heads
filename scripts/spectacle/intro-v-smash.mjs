// Intro variant "smash" (dev/intro-variants.md): the anime eye-catch. The screen cuts to black and a letterbox SLIT opens
// across its middle: an extreme close-up of the character's eyes (the camera at ~2.5x on the head) slowly pushing in;
// at the title hit the black bars fly apart and the camera SMASH-ZOOMS out to a full splash page (no scene: the panel's
// rays fill the screen, the character centred and big), the NAME crashes in from huge to its size on a ribbon that rises
// into place, the title plate stamps after it; the balloon pops beside the head. The hold pushes in, a kick per beat. The
// exit is the opening reversed: the shutter closes to black and fades to the scene.
// v2 (judge 2026-11-26): the slit ESCALATES (an accelerating push on the eyes, the slit narrows like eyes narrowing just
// before it bursts open, a gleam sweeps across it, a low rumble word growls in the lower bar), the hit is the variant's
// own (an ink flash and an ink splash from the eyes), the balloon pops with squash and stretch and letters fast, the
// rumble words live inside the composition (gone with it when the shutter closes).
// Motion, one kind per layer: bars = the shutter (vertical travel, opacity at the very end); cam = the close-up, the smash
// zoom, the hold push (one track); stage = the clash shake; ribbon = a rise along its normal; name = the crash (scale);
// plate = a stamp; balloon = a pop; figure = a slow drift.
import { INTRO_HOLD } from "./intro-layout.mjs";
import { lengthShare } from "./vs-layout.mjs";
import { MODULE_ID } from "../constants.mjs";
import { el, svgEl, px, anim, track, once, smooth, EASE_OUT, EASE_IN, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, mouthOf, layerEl } from "./intro-kit.mjs";

const SMASH = "cubic-bezier(.08,.82,.17,1)";   // the zoom out: almost all of it in the first frames

/** The close-up's zoom: the head (an eye band) fills the slit; capped so the picture is not blown up past ~2x. */
/** The low growl in the lower bar before the hit: one LETR rumble word (prepare measures it, the mount plays it); the
 *  bars fly at clash - 70. -> { key, w, t, opts } | null */
const SLIT = 0.2;
export function barWord(L, seed, H, tl) {
  if (!L?.word || !tl || tl.reduced) return null;
  const fly = Math.max(1, tl.clashMs - 70), t = Math.max(220, fly - 560);
  if (fly - t < 300) return null;
  const key = `bar:${seed}`;
  try {
    const w = L.word("rumble", { lang: "en", seed: key, loud: 0.3, long: 0.6 });
    return { key, w, t, opts: { lang: "en", seed: key, magnitude: 0.35, space: "screen", size: H * 0.046, fit: "exact", keepInView: false, flash: false, alt: " ", rotation: 0, hold: Math.max(200, fly - t - 260) } };
  } catch { return null; }
}

/** The splash's speed lines: `sets` layers of thin wedges radiating from (cx, cy), from r0 out past the window, each
 *  layer different (a deterministic random per show); the look flips between them (a boil: anime action lines). */
function speedLines(W, H, cx, cy, r0, seed, sets = 3, n = 34) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const r = () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
  const R = Math.hypot(W, H) * 1.1, out = [];
  for (let k = 0; k < sets; k++) {
    const svg = svgEl("svg", { class: "mth-in-speed", width: String(W), height: String(H), viewBox: `0 0 ${W} ${H}` });
    let d = "";
    for (let i = 0; i < n; i++) {
      const a = ((i + r() * 0.8) / n) * Math.PI * 2, w = (0.3 + r() * 1.1) * (Math.PI / 180), a0 = r0 * (1 + r() * 0.6);
      const p = (rr, aa) => `${(cx + Math.cos(aa) * rr).toFixed(1)} ${(cy + Math.sin(aa) * rr).toFixed(1)}`;
      d += `M ${p(a0, a)} L ${p(R, a - w)} L ${p(R, a + w)} Z `;
    }
    svg.append(svgEl("path", { d, fill: "#fff6dc" }));
    out.push(svg);
  }
  return out;
}

export const closeZoom = (g, H) => Math.min(2.8, Math.max(1.8, (0.5 * H) / Math.max(1, g.h * (g.kind === "frame" ? 0.3 : 0.15))));

export const smash = {
  id: "smash",
  dupDir: -1,
  letters: false,
  impact: Object.freeze({ kind: "hit", tone: "hero", magnitude: 1.1,
    frames: [{ type: "lines", ticks: 1 }, { type: "ink", ticks: 1 }, { type: "splat", ticks: 3 }, { type: "dots", ticks: 2 }, { type: "fade", ticks: 3 }] }),
  /** Words prepare measures ahead (the bar's growl). */
  extraWords: (L, seed, H, tl) => { const v = barWord(L, seed, H, tl); return v ? [{ text: v.w.text, opts: { ...v.w.play, ...v.opts } }] : []; },
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, seed, layers: { dim, cam, stage, over } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    dim.style.display = "none";                                                    // the splash covers the scene

    // the splash: the panel over the whole window, the character centred in it
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    const ps = panelSpec(W, H, pal, comp, g);
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    push.append(bg); stage.append(push);
    // the speed lines round the figure (over the rays, under the figure), boiling through the hold
    const lines = reduced ? [] : speedLines(W, H, (g.face ?? g.head).x, (g.face ?? g.head).y, 0.4 * H, `speed:${seed}`);
    if (lines.length) { const box = el("div", "mth-in-speeds"); box.append(...lines); stage.append(box); }
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); stage.append(drift);
    drift.style.transformOrigin = `${px(g.head.x)} ${px(H)}`;
    const words = layerEl();                                                    // the rumble words: inside the composition
    stage.append(words);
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
    const barLayer = layerEl();                                                 // the growl rides the lower bar (window px inside it)
    Object.assign(barLayer.style, { inset: "auto", left: "0px", top: px(-(H - half)), width: px(W), height: px(H) });
    bot.append(barLayer);
    const gleam = el("div", "mth-in-gleam");
    Object.assign(gleam.style, { width: px(0.1 * W), height: px(H), transform: `translateX(${px(-0.4 * W)}) skewX(-20deg)` });
    if (!reduced) over.append(gleam, bars);

    const face = g.face ?? g.head;                                                // the slit's aim, the balloon's tail
    const bw = ribbonBw(H), lay = { words: { zones: [comp.menace(g)], parents: [words] } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!b) return;
      const gap = 0.025 * H + t.kh * 0.9, r = comp.balloon(g, face);
      lay.balloon = layBalloon(b, W, H, face, { ...r, bottom: (x) => rib.y(x) - t.rh / 2 / rib.cos - gap }, r.side, mouthOf(g));
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      const slit = SLIT * H, out = half + gEdge * 2;
      const fly = Math.max(1, C - 70), closeAt = X + Math.min(280, (E - X) * 0.55);
      // the shutter: closed (a cut to black), the slit opens on the eyes, NARROWS as the push accelerates (the eyes narrow:
      // the anticipation), bursts apart at the hit; at the exit it closes again and fades to the scene
      const open = Math.min(170, fly - 1), tight = Math.max(open + 1, fly - 150), shut = Math.max(tight + 1, fly - 25);
      for (const [bar, d] of [[top, -1], [bot, 1]]) {
        track(bar, E, offsetMs, [
          { t: 0, transform: "translateY(0px)", opacity: 1, easing: EASE_OUT },
          { t: open, transform: `translateY(${px(d * slit / 2)})`, opacity: 1, easing: "linear" },
          { t: tight, transform: `translateY(${px(d * slit * 0.47)})`, opacity: 1, easing: "cubic-bezier(.5,0,.9,.6)" },
          { t: shut, transform: `translateY(${px(d * slit * 0.31)})`, opacity: 1, easing: "cubic-bezier(.12,.8,.2,1)" },
          { t: fly + 210, transform: `translateY(${px(d * out)})`, opacity: 1, easing: "linear" },
          { t: X, transform: `translateY(${px(d * out)})`, opacity: 1, easing: EASE_IN },
          { t: closeAt, transform: "translateY(0px)", opacity: 1, easing: "linear" },
          { t: closeAt + 40, transform: "translateY(0px)", opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: E, transform: "translateY(0px)", opacity: 0 }
        ]);
      }
      // the gleam: a glint sweeps across the slit just before it narrows shut
      once(gleam, [{ transform: `translateX(${px(-0.15 * W)}) skewX(-20deg)`, opacity: 0.9 }, { transform: `translateX(${px(1.1 * W)}) skewX(-20deg)`, opacity: 0.9 }], Math.max(open, tight - 230), 260, offsetMs, "cubic-bezier(.5,0,.5,1)");
      // the growl in the lower bar (LETR, on the shared clock; it leaves with the bar)
      const bwd = barWord(ctx.letters, seed, H, tl);
      if (bwd && ctx.letters?.play && offsetMs < bwd.t + bwd.opts.hold) {
        try { const h = ctx.letters.play(bwd.w.text, { ...bwd.w.play, ...bwd.opts, at: { x: W * 0.5, y: H / 2 + 0.11 * H }, parent: barLayer, startAt: ctx.startPage + bwd.t }); if (h) (lay.handles ??= []).push(h); }
        catch (e) { console.warn(`${MODULE_ID} | intro bar word`, e); }
      }
      // the camera: the eyes (the face in the middle of the slit, zoomed), a slow push in; the smash out to the page at the
      // hit; the hold pushes in with a kick per beat; the moment the shutter has closed the composition is hidden (the
      // black then fades to the scene): one track, transform + opacity
      const Z = closeZoom(g, H), k = lengthShare("intro", E), cs = 1.045 + 0.05 * k;
      // the eyes in the slit (the face), the camera panning slowly across them (held, never a still frame)
      const fx = face.x, ty = H / 2 - face.y, tx = W / 2 - fx, pan = 0.035 * W;
      const close = (sc, dx = 0) => `translate(${px(tx + dx)}, ${px(ty)}) scale(${sc.toFixed(4)})`;
      const camAt = (t) => { const v = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))), u = 0.6 * v + 0.4 * smooth(v); return 1 + (cs - 1) * u; };
      const ct = (sc) => `translate(0px, 0px) scale(${sc.toFixed(4)})`;
      cam.style.transformOrigin = `${px(fx)} ${px(face.y)}`;
      const settle = C + 300;
      const ck = [
        { t: 0, transform: close(Z, pan), easing: "cubic-bezier(.45,0,.85,.55)" },              // the push accelerates into the hit
        { t: fly, transform: close(Z * 1.2, -pan), easing: SMASH },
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
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.14)" }], 0, E, offsetMs, "linear");
      // the speed lines boil: one set at a time, a new one every `step` ms from just after the smash to the exit
      const step = 110, from = C + 160, reps = Math.max(0, Math.floor((X - from) / (step * lines.length)));
      lines.forEach((ln, i) => {
        if (!reps) return;
        const on = (j) => (j === i ? 1 : 0);
        ln.animate([0, 1, 2].map((j) => ({ offset: j / 3, opacity: on(j), easing: "steps(1, end)" })).concat([{ offset: 1, opacity: on(0) }]),
          { duration: step * lines.length, delay: from - offsetMs, iterations: reps, easing: "linear" });
      });
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(0.008 * W)}, ${px(-0.008 * H)}) scale(1.03)` }], C, Math.max(1, E - C), offsetMs, "linear");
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
        // squash and stretch: it bursts out flat, stretches up past its shape, settles; the words fly in fast
        anim(b.pop, [{ transform: "scale(0.2, 0.2)", opacity: 0 }, { transform: "scale(1.16, 0.84)", opacity: 1, offset: 0.42 }, { transform: "scale(0.94, 1.08)", opacity: 1, offset: 0.7 }, { transform: "scale(1, 1)", opacity: 1 }], at, 320, offsetMs);
        const wm = Math.round(ex.wordMs * 0.55);
        if (wm) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], at + 120 + i * wm, 90, offsetMs, "linear"));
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
