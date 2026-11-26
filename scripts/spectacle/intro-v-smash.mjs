// Intro variant "smash" v3: HEARTBEAT (dev/intro-variants-v3.md; score: intro-score.mjs smashScore). Tension, then the
// release, then tension again: the screen cuts to black and a letterbox SLIT opens on the character's eyes (an extreme
// close-up); a HEARTBEAT accelerates into the hit (the score's `heart`: every beat thumps the camera and the slit narrows a
// notch, like eyes narrowing; a low growl stands big in the lower bar; a glint crosses the slit); on the hit the bars fly
// apart and the camera SMASH-ZOOMS out to the full splash page, focus lines all round a face kept clear (judge D7); the
// NAME crashes in from huge on a ribbon that rises into place, the plate stamps, the balloon bursts out (squash and
// stretch) and letters fast. The hold is the slow heart: lub-dub pulses (`pulses`: the camera thumps twice, the focus
// lines change and flare), the sound words land on the lubs (kept off the ribbon and the figure, judge D10); and, when
// there is time, the EYE-CATCH again (`inserts`): the shutter snaps back to the slit on the eyes for a moment, then the
// splash smashes back. The exit closes on the eyes: the camera pushes back in as the bars close to the slit, one last
// beat, black, the scene fades back.
// Motion, one track per layer: bars = the shutter (the slit's notches, the bursts, the inserts, the close; opacity at
// the very end); cam = the close-up, the heart's thumps, the smash, the pulses, the inserts, the return (one track,
// transform + opacity); stage = the clash shake; slide = the ribbon's rise; name = the crash, then a bump per lub; plate =
// a stamp; balloon = hidden during the inserts and the return (its pop is the pop layer's); words layer = the same;
// lines = one set shown per pulse; speeds box = a flare per lub; figure = a slow drift.
import { lengthShare } from "./vs-layout.mjs";
import { MODULE_ID } from "../constants.mjs";
import { el, svgEl, px, anim, track, once, EASE_OUT, EASE_IN, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, mouthOf, layerEl } from "./intro-kit.mjs";

const SMASH = "cubic-bezier(.08,.82,.17,1)";   // the zoom out: almost all of it in the first frames
const SLIT = 0.2;

/** The low growl in the lower bar before the hit: one LETR rumble word, big and solid enough to read at table distance
 *  (judge D8); prepare measures it, the mount plays it; the bars fly at clash - 70. -> { key, w, t, opts } | null */
export function barWord(L, seed, H, tl) {
  if (!L?.word || !tl || tl.reduced) return null;
  const fly = Math.max(1, tl.clashMs - 70), t = Math.max(160, fly - 640);
  if (fly - t < 320) return null;
  const key = `bar:${seed}`;
  try {
    const w = L.word("rumble", { lang: "en", seed: key, loud: 0.65, long: 0.5 });
    return { key, w, t, opts: { lang: "en", seed: key, magnitude: 0.7, space: "screen", size: H * 0.07, fit: "exact", keepInView: false, flash: false, alt: " ", rotation: 0, hold: Math.max(200, fly - t - 200) } };
  } catch { return null; }
}

/** The splash's focus lines: `sets` layers of thin wedges radiating from (cx, cy), from r0 (clear of the face) out past
 *  the window, each layer different (a deterministic random per show); the look shows one per pulse. */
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
  // the release: focus lines and a chromatic split round the face (a big subject box keeps the face itself clear: D7)
  impact: Object.freeze({ kind: "shock", tone: "volt", magnitude: 1.05,
    frames: [{ type: "lines", ticks: 2 }, { type: "chroma", ticks: 2 }, { type: "lines", ticks: 3 }] }),
  hitBox: { side: 0.3, mx: 0.2, my: 0.2 },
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
    const face = g.face ?? g.head;                                                // the slit's aim, the balloon's tail
    // the focus lines round the face (over the rays, under the figure): a set per pulse
    const lines = reduced ? [] : speedLines(W, H, face.x, face.y, 0.4 * H, `speed:${seed}`);
    const speeds = el("div", "mth-in-speeds");
    if (lines.length) { speeds.append(...lines); stage.append(speeds); }
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); stage.append(drift);
    drift.style.transformOrigin = `${px(g.head.x)} ${px(H)}`;
    const words = layerEl();                                                    // the sound words: inside the composition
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

    const bw = ribbonBw(H), lay = { words: { zones: [comp.menace(g)], parents: [words] }, keepOff: [] };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      // the whole ribbon band (not only the name) is off limits for the sound words (judge D10)
      const y0 = Math.min(rib.y(0), rib.y(W)) - t.rh / 2 / rib.cos - t.kh - 0.02 * H, y1 = Math.max(rib.y(0), rib.y(W)) + t.rh / 2 / rib.cos;
      lay.keepOff = [{ x: 0, y: y0, w: W, h: y1 - y0 }];
      if (!b) return;
      const gap = 0.025 * H + t.kh * 0.9, r = comp.balloon(g, face);
      lay.balloon = layBalloon(b, W, H, face, { ...r, bottom: (x) => rib.y(x) - t.rh / 2 / rib.cos - gap }, r.side, mouthOf(g));
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      const slit = SLIT * H, out = half + gEdge * 2;
      const fly = Math.max(1, C - 70);
      const ret = X + (E - X) * 0.36, last = X + (E - X) * 0.55, shutAt = X + (E - X) * 0.72;   // the exit: back on the eyes, a last beat, shut
      const open = Math.min(170, fly - 1);
      const heart = ex.heart.filter((t) => t > open + 20 && t < fly - 20);
      // the shutter: closed (a cut to black); the slit opens on the eyes and NARROWS a notch on every heartbeat; bursts apart
      // at the hit; snaps back to the slit for each insert; at the exit closes to the slit, then shut, then fades
      for (const [bar, d] of [[top, -1], [bot, 1]]) {
        const y = (k) => `translateY(${px(d * slit * k)})`;
        const keys = [
          { t: 0, transform: y(0), opacity: 1, easing: EASE_OUT },
          { t: open, transform: y(0.5), opacity: 1 }
        ];
        heart.forEach((t, i) => {
          const k = 0.5 - (0.19 * (i + 1)) / Math.max(1, heart.length);
          keys.push({ t, transform: y(0.5 - (0.19 * i) / Math.max(1, heart.length)), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t + 60, transform: y(k), opacity: 1 });
        });
        keys.push({ t: fly, transform: y(0.31), opacity: 1, easing: SMASH }, { t: fly + 210, transform: `translateY(${px(d * out)})`, opacity: 1 });
        for (const s of ex.inserts) keys.push(
          { t: s.t - 90, transform: `translateY(${px(d * out)})`, opacity: 1, easing: "cubic-bezier(.5,0,.9,.5)" },
          { t: s.t, transform: y(0.5), opacity: 1, easing: "linear" },
          { t: s.t + s.ms - 40, transform: y(0.42), opacity: 1, easing: SMASH },
          { t: s.t + s.ms + 170, transform: `translateY(${px(d * out)})`, opacity: 1 });
        keys.push({ t: X, transform: `translateY(${px(d * out)})`, opacity: 1, easing: EASE_IN },
          { t: ret, transform: y(0.5), opacity: 1, easing: "linear" },
          { t: last, transform: y(0.44), opacity: 1, easing: "cubic-bezier(.6,0,.9,.5)" },
          { t: shutAt, transform: y(0), opacity: 1, easing: "linear" },
          { t: shutAt + Math.min(40, (E - shutAt) * 0.3), transform: y(0), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: E, transform: y(0), opacity: 0 });
        track(bar, E, offsetMs, keys);
      }
      // the gleam: a glint sweeps across the slit before the last heartbeats
      once(gleam, [{ transform: `translateX(${px(-0.15 * W)}) skewX(-20deg)`, opacity: 0.9 }, { transform: `translateX(${px(1.1 * W)}) skewX(-20deg)`, opacity: 0.9 }], Math.max(open, fly - 420), 260, offsetMs, "cubic-bezier(.5,0,.5,1)");
      // the growl in the lower bar (LETR, on the shared clock; it leaves with the bar)
      const bwd = barWord(ctx.letters, seed, H, tl);
      if (bwd && ctx.letters?.play && offsetMs < bwd.t + bwd.opts.hold) {
        try { const h = ctx.letters.play(bwd.w.text, { ...bwd.w.play, ...bwd.opts, at: { x: W * 0.5, y: H / 2 + slit / 2 + 0.12 * H }, parent: barLayer, startAt: ctx.startPage + bwd.t }); if (h) (lay.handles ??= []).push(h); }
        catch (e) { console.warn(`${MODULE_ID} | intro bar word`, e); }
      }
      // the camera: one track. The eyes in the slit (the face zoomed, panning slowly), a thump on every heartbeat; the smash
      // out to the page at the hit; the hold's lub-dub thumps; the inserts (a cut back to the eyes, a slow push, the smash
      // out again); the exit pushes back onto the eyes; once shut the composition is hidden (the black fades to the scene)
      const Z = closeZoom(g, H), k = lengthShare("intro", E), cs = 1.04 + 0.04 * k;
      const fx = face.x, ty = H / 2 - face.y, tx = W / 2 - fx, pan = 0.035 * W;
      const close = (sc, dx = 0) => `translate(${px(tx + dx)}, ${px(ty)}) scale(${sc.toFixed(4)})`;
      const wide = (t) => { const v = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))); return 1 + (cs - 1) * v; };
      const ct = (sc) => `translate(0px, 0px) scale(${sc.toFixed(4)})`;
      const pre = (t) => { const v = Math.min(1, Math.max(0, t / Math.max(1, fly))); return { sc: Z * (1 + 0.2 * v * v), dx: pan * (1 - 2 * v) }; };
      cam.style.transformOrigin = `${px(fx)} ${px(face.y)}`;
      const ck = [{ t: 0, transform: close(Z, pan), opacity: 1 }];
      heart.forEach((t, i) => {
        const gap = (heart[i + 1] ?? fly) - t, a = pre(t), b2 = pre(t + Math.min(70, gap * 0.4)), c2 = pre(t + Math.min(220, gap - 10));
        ck.push({ t, transform: close(a.sc, a.dx), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" },
          { t: t + Math.min(70, gap * 0.4), transform: close(b2.sc * 1.05, b2.dx), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: t + Math.min(220, gap - 10), transform: close(c2.sc, c2.dx), opacity: 1, easing: "linear" });
      });
      const f = pre(fly);
      ck.push({ t: fly, transform: close(f.sc, f.dx), opacity: 1, easing: SMASH }, { t: C + 300, transform: ct(wide(C + 300)), opacity: 1, easing: "linear" });
      // a lub-dub: two thumps, squeezed when the next event (an insert, the exit) comes sooner than its 420 ms
      const thump = (t, amp, room) => {
        const q = Math.min(1, Math.max(0.3, (room - 10) / 420)), at = (u) => t + u * q;
        return [
          { t, transform: ct(wide(t)), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" },
          { t: at(70), transform: ct(wide(at(70)) * (1 + 0.03 * amp)), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: at(160), transform: ct(wide(at(160))), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" },
          { t: at(230), transform: ct(wide(at(230)) * (1 + 0.017 * amp)), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: at(420), transform: ct(wide(at(420))), opacity: 1, easing: "linear" }
        ];
      };
      for (const p of ex.pulses) {
        const next = Math.min(X, ...ex.inserts.filter((s) => s.t > p).map((s) => s.t - 90));
        ck.push(...thump(p, 1, next - p));
      }
      for (const s of ex.inserts) ck.push(
        { t: s.t - 90, transform: ct(wide(s.t - 90)), opacity: 1, easing: "steps(1, end)" },
        { t: s.t, transform: close(Z * 1.08, pan * 0.5), opacity: 1, easing: "linear" },
        { t: s.t + s.ms - 40, transform: close(Z * 1.2, -pan * 0.5), opacity: 1, easing: SMASH },
        { t: s.t + s.ms + 160, transform: ct(wide(s.t + s.ms + 160)), opacity: 1, easing: "linear" });
      ck.push({ t: X, transform: ct(wide(X)), opacity: 1, easing: "cubic-bezier(.6,0,.9,.4)" },
        { t: ret, transform: close(Z, 0), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" },
        { t: ret + (last - ret) * 0.4, transform: close(Z * 1.05, 0), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
        { t: shutAt, transform: close(Z * 1.02, 0), opacity: 1, easing: "steps(1, end)" },
        { t: Math.min(E, shutAt + 20), transform: close(Z * 1.02, 0), opacity: 0 },
        { t: E, transform: close(Z * 1.02, 0), opacity: 0 });
      track(cam, E, offsetMs, ck.sort((a, b) => a.t - b.t));
      track(ribbon, E, offsetMs, [{ t: 0, opacity: 1 }, { t: shutAt, opacity: 1, easing: "steps(1, end)" }, { t: Math.min(E, shutAt + 20), opacity: 0 }, { t: E, opacity: 0 }]);
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.1)" }], 0, E, offsetMs, "linear");
      // the balloon and the sound words: hidden while the camera is on the eyes (the inserts, the return)
      const hideKeys = () => {
        const keys = [{ t: 0, opacity: 1 }];
        for (const s of ex.inserts) keys.push({ t: s.t - 10, opacity: 1, easing: "steps(1, end)" }, { t: s.t, opacity: 0 }, { t: s.t + s.ms + 60, opacity: 0, easing: "linear" }, { t: s.t + s.ms + 200, opacity: 1 });
        keys.push({ t: X, opacity: 1, easing: "linear" }, { t: Math.min(E, X + 90), opacity: 0 }, { t: E, opacity: 0 });
        return keys;
      };
      if (b) track(b.balloon, E, offsetMs, hideKeys());
      track(words, E, offsetMs, hideKeys());
      // the focus lines: shown from the smash, one set per pulse (a new set on every lub), flaring on the lub
      if (lines.length) {
        const cuts = [C + 160, ...ex.pulses, X];
        lines.forEach((ln, i) => {
          const keys = [{ t: 0, opacity: 0, easing: "steps(1, end)" }];
          for (let j = 0; j + 1 < cuts.length; j++) keys.push({ t: cuts[j], opacity: j % lines.length === i ? 1 : 0, easing: "steps(1, end)" });
          keys.push({ t: X, opacity: 0 }, { t: E, opacity: 0 });
          track(ln, E, offsetMs, keys);
        });
        const sk = [{ t: 0, opacity: 0.5 }];
        for (const p of ex.pulses) sk.push({ t: p, opacity: 0.5, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: p + 60, opacity: 0.95, easing: "cubic-bezier(.4,0,.6,1)" }, { t: p + 360, opacity: 0.5 });
        sk.push({ t: E, opacity: 0.5 });
        track(speeds, E, offsetMs, sk);
      }
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(0.008 * W)}, ${px(-0.008 * H)}) scale(1.03)` }], C, Math.max(1, E - C), offsetMs, "linear");
      // the focus lines turn slowly round the face the whole hold (never a still frame between the beats)
      if (lines.length) { speeds.style.transformOrigin = `${px(face.x)} ${px(face.y)}`; anim(speeds, [{ transform: "rotate(0deg)" }, { transform: `rotate(${(4 + 0.8 * (E - C) / 1000).toFixed(2)}deg)` }], C, Math.max(1, E - C), offsetMs, "linear"); }
      // the ribbon rises into place at the hit (along its normal), the name crashes in from huge; a bump on every lub
      track(slide, E, offsetMs, [
        { t: 0, transform: `translateY(${px(0.4 * H)})` },
        { t: Math.max(1, C - 90), transform: `translateY(${px(0.4 * H)})`, easing: EASE_OUT },
        { t: C + 120, transform: `translateY(${px(-0.008 * H)})`, easing: "ease-out" },
        { t: C + 240, transform: "translateY(0px)" },
        { t: E, transform: "translateY(0px)" }
      ]);
      anim(titleEl, [{ transform: "scale(3.2)", opacity: 0 }, { transform: "scale(0.93)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C - 30, 300, offsetMs, "cubic-bezier(.2,.9,.25,1)");
      if (kick) anim(kick, [{ transform: "scale(1.7)", opacity: 0 }, { transform: "scale(0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], C + 190, 220, offsetMs);
      for (const p of ex.pulses) once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.05)", offset: 0.3 }, { transform: "scale(1)", offset: 0.55 }, { transform: "scale(1.025)", offset: 0.72 }, { transform: "scale(1)" }], p + 20, 330, offsetMs);
      if (b) {
        const at = Math.max(ex.balloonAt, C + 330);
        // squash and stretch: it bursts out flat, stretches up past its shape, settles; the words fly in fast
        anim(b.pop, [{ transform: "scale(0.2, 0.2)", opacity: 0 }, { transform: "scale(1.16, 0.84)", opacity: 1, offset: 0.42 }, { transform: "scale(0.94, 1.08)", opacity: 1, offset: 0.7 }, { transform: "scale(1, 1)", opacity: 1 }], at, 320, offsetMs);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], at + 120 + i * ex.wordMs, 90, offsetMs, "linear"));
      }
      // the clash shake (a heavy one: the zoom lands)
      const s = Math.max(4, Math.min(W, H) * 0.009);
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.6)})` }, { transform: `translate(${px(s * 0.8)}, ${px(-s * 0.5)})` }, { transform: `translate(${px(-s * 0.4)}, ${px(s * 0.3)})` }, { transform: "none" }], C + 40, 260, offsetMs, "linear");
    }
    return lay;
  }
};
