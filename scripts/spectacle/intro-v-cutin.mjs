// Intro variant "cut-in" v3: FLIGHT (dev/intro-variants-v3.md; score: intro-score.mjs cutInScore). One long lateral glide
// with no beats at all: a slanted comic panel band crosses the screen (the scene still visible above and below it), the
// character DASHES in from the left trailing accent afterimages, skids, leans back and snaps forward on the hit, where the
// afterimages catch up with him; the yellow ribbon slams in from the right against him with the NAME (stretched by its
// speed), the title plate slides in after it. The hold is a tracking shot of a flight: speed streaks stream past behind
// him, the name scrolls huge and hollow in two rows at two speeds, light bands sweep through the band (the score's
// `passes`, irregular), the figure hovers, the camera trucks with him; the balloon skids in from the side and is typed
// word by word; the pose's sound words whoosh in from the right and drift with the flow. The exit: he winds back and
// dashes out of frame to the right, his afterimages trailing, and the band, the ribbon and the balloon are dragged after
// him in his wake (the shortest exit of the four).
// Motion, one kind per layer, all WAAPI on the shared timeline: dim = opacity; band / cast / front = the band's travel;
// figIn = the dash (in, skid, lean, snap, hover, out); ghosts = the trailing copies; push = the panel's slow pan; streaks =
// a loop; ghost rows = a scroll each; pass = a sweep per pass; slide = the ribbon's slam and wake; name / plate = the
// stretch; balloon = the skid in and the wake; pop = the type-on's words; stage = the clash shake (sideways); cam = the
// truck. Static: the finished composition, no motion.
import { bandGeom } from "./intro-layout.mjs";
import { wordDrift } from "./intro-score.mjs";
import { el, svgEl, px, poly, anim, track, once, EASE_OUT, EASE_IN, edgeSvg, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, mouthOf, layerEl, ghostRows, ghostCanvases, driftAt } from "./intro-kit.mjs";

const DASH = "cubic-bezier(.12,.9,.2,1)";    // in fast, skidding to a stop
const GO = "cubic-bezier(.55,0,.95,.4)";     // accelerating away

/** A deterministic random for a show (every seat draws the same streaks). */
function rand(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
/** Speed streaks: horizontal strokes over a strip 2W wide that repeats every W (the loop moves it by W), between y0 and y1. */
function streaksSvg(W, H, y0, y1, colors, r) {
  const svg = svgEl("svg", { class: "mth-in-hstreaks", width: String(2 * W), height: String(H), viewBox: `0 0 ${2 * W} ${H}` });
  for (let i = 0; i < 34; i++) {
    const y = y0 + r() * (y1 - y0), x = r() * W, len = W * (0.06 + 0.3 * r()), sw = 1.5 + 5 * r() * r(), c = colors[i % colors.length];
    for (const dx of [0, W]) svg.append(svgEl("line", { x1: (x + dx).toFixed(1), y1: y.toFixed(1), x2: (x + dx + len).toFixed(1), y2: y.toFixed(1), stroke: c, "stroke-width": sw.toFixed(1), "stroke-linecap": "round" }));
  }
  return svg;
}

export const cutIn = {
  id: "cut-in",
  dupDir: -1,
  letters: false,
  // the clash comes from the side: horizontal speed lines, a cut through the frame, a chromatic split along the blow
  impact: Object.freeze({ kind: "hit", tone: "hero", magnitude: 1.0, dir: 0,
    frames: [{ type: "lines", ticks: 2 }, { type: "rip", ticks: 3 }, { type: "chroma", ticks: 2 }, { type: "lines", ticks: 2 }] }),
  /** The surfaces prepare bakes ahead and the mount shows: the window's panel. */
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  /** prepare: the afterimages (two flat accent copies of the baked figure). */
  warm: (fig, pal) => ghostCanvases(fig.canvas, pal.accent, 2),
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs, startPage } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, seed, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const band = bandGeom(W, H, 40);
    const gEdge = edgeWidth(W, H);

    // band: panel colour, rays from the head, halftone; the streaks; the ghost name; a light band for the passes
    const bandEl = el("div", "mth-in-band");
    const clip = el("div", "mth-in-clip");
    clip.style.clipPath = poly(band.poly);
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    const ps = panelSpec(W, H, pal, comp, g);
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    push.append(bg); clip.append(push); bandEl.append(clip);
    const ghostSize = 0.2 * H, copyW = Math.max(4, main.length) * ghostSize * 0.5 + ghostSize;
    const rows = ghostRows(main, 2, ghostSize, pal.dot, Math.ceil((2.6 * W) / copyW) + 1);
    const ghost = el("div", "mth-in-ghosts");
    const bandDeg = (Math.atan2(band.top(W) - band.top(0), W) * 180) / Math.PI;
    ghost.style.transform = `rotate(${bandDeg.toFixed(3)}deg)`;
    ghost.style.transformOrigin = `${px(W / 2)} ${px(band.top(W / 2))}`;
    rows.forEach((r, i) => { r.style.left = "0px"; r.style.top = px(band.top(W / 2) + 0.035 * H + i * ghostSize * 1.12); ghost.append(r); });
    clip.append(ghost);
    const r = rand(`flight:${seed}`);
    const streaks = reduced ? null : streaksSvg(W, H, band.top(W) - 0.02 * H, band.bottom(0) + 0.02 * H, [pal.ray, "#fffdf3", pal.dot], r);
    if (streaks) { const sbox = el("div", "mth-in-hsbox"); sbox.append(streaks); clip.append(sbox); }
    const pass = el("div", "mth-in-pass");
    Object.assign(pass.style, { width: px(0.07 * W), height: px(H), transform: `translateX(${px(-0.5 * W)}) skewX(-18deg)` });
    if (!reduced && ex.passes.length) clip.append(pass);

    // the figure, its afterimages behind it
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    const place = (n) => Object.assign(n.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    place(figEl);
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); figIn.append(drift);
    const ghosts = reduced || g.kind === "frame" ? [] : ghostCanvases(fig.canvas, pal.accent, 2).map((c, i) => {
      const w = el("div", "mth-in-figin is-ghost"), e = el("div", `mth-in-fig is-${g.kind}`);
      place(e); c.className = "mth-in-pic"; e.append(c); w.append(e); w.style.opacity = "0"; w.dataset.i = String(i);
      return w;
    });
    const topLine = [[-40, band.top(-40)], [W + 40, band.top(W + 40)]], botLine = [[-40, band.bottom(-40)], [W + 40, band.bottom(W + 40)]];
    let cast = null;
    if (g.kind === "frame") { clip.append(figIn); bandEl.append(edgeSvg(W, H, [topLine], gEdge)); }
    else {
      bandEl.append(edgeSvg(W, H, [topLine], gEdge));
      cast = el("div", "mth-in-cast");                                           // above the lower edge only: it breaks out at the top
      cast.style.clipPath = `polygon(${px(-40)} ${px(-H)}, ${px(W + 40)} ${px(-H)}, ${px(W + 40)} ${px(band.bottom(W + 40))}, ${px(-40)} ${px(band.bottom(-40))})`;
      cast.append(...ghosts, figIn);
    }
    const front = el("div", "mth-in-front");
    front.append(edgeSvg(W, H, [botLine], gEdge));
    const words = layerEl();                                                    // the sound words ride the band
    front.append(words);
    stage.append(bandEl);
    if (cast) stage.append(cast);
    stage.append(front);

    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, slide, titleEl, kick } = els;
    titleEl.style.transformOrigin = "0% 60%";
    stage.append(ribbon);
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) stage.append(b.balloon);

    const face = g.face ?? g.head;
    const bw = ribbonBw(H);
    const lay = { words: { zones: [comp.menace(g)], parents: [words], near: { x: g.x + g.w * 0.85, y: g.y + g.h * 0.5 },
      motion: (i, rest, at) => driftAt(rest, at, (u) => wordDrift("cut-in", u, { W, H })) } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      if (!b) return;
      const gap = 0.025 * H + t.kh * 0.9, rr = comp.balloon(g, face);
      const bottom = (x) => Math.min(rib.y(x) - t.rh / 2 / rib.cos - gap, band.bottom(x) - 0.04 * H);
      lay.balloon = layBalloon(b, W, H, face, { ...rr, bottom }, rr.side, mouthOf(g));
    };
    layoutText();
    onFonts(H, root, layoutText);
    // the sound words drift left with the flow: keep their spots clear of the window's left by the drift they will make
    lay.words.zones[0] = { ...lay.words.zones[0], left: lay.words.zones[0].left + 0.04 * W };

    if (!reduced) {
      const land = ex.land, out = X + (E - X) * 0.55, wake = X + (E - X) * 0.3;
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], wake, Math.max(1, E - wake), offsetMs, "linear");
      // the band group: in from the left, dragged out to the right in the figure's wake
      for (const n of [bandEl, cast, front].filter(Boolean)) {
        track(n, E, offsetMs, [
          { t: 0, transform: `translateX(${px(-1.08 * W)})`, easing: EASE_OUT },
          { t: land, transform: "translateX(0px)", easing: "linear" },
          { t: wake, transform: "translateX(0px)", easing: GO },
          { t: E, transform: `translateX(${px(1.15 * W)})` }
        ]);
      }
      anim(words, [{ opacity: 1 }, { opacity: 0 }], X, Math.max(1, Math.min(140, E - X)), offsetMs, "linear");
      // the panel pans slowly against the flight; the streaks stream past the whole show (a seamless loop)
      anim(push, [{ transform: "translateX(0px) scale(1.06)" }, { transform: `translateX(${px(-0.03 * W)}) scale(1.06)` }], 0, E, offsetMs, "linear");
      if (streaks) {
        const it = Math.max(1, Math.round(E / 620));
        streaks.animate([{ transform: "translateX(0px)" }, { transform: `translateX(${px(-W)})` }], { duration: E / it, delay: -offsetMs, iterations: it, easing: "linear" });
      }
      // the ghost name: both rows stream left at two speeds (parallax)
      const rowGo = Math.max(0.3 * W, Math.min(0.9 * W, E * 0.12));
      anim(rows[0], [{ transform: `translateX(${px(-0.1 * W)})` }, { transform: `translateX(${px(-0.1 * W - rowGo)})` }], 0, E, offsetMs, "linear");
      anim(rows[1], [{ transform: `translateX(${px(-0.3 * W)})` }, { transform: `translateX(${px(-0.3 * W - rowGo * 0.55)})` }], 0, E, offsetMs, "linear");
      // the passes: a light band sweeps through, right to left
      for (const t of ex.passes) once(pass, [{ transform: `translateX(${px(1.12 * W)}) skewX(-18deg)` }, { transform: `translateX(${px(-0.3 * W)}) skewX(-18deg)` }], t, 420, offsetMs, "cubic-bezier(.4,0,.6,1)");
      // the figure: dashes in, skids, leans back (the build), snaps forward on the hit, hovers through the hold (never a still),
      // winds back and dashes out to the right
      const fk = [
        { t: 0, transform: `translate(${px(-0.62 * W)}, 0px)`, easing: DASH },
        { t: land, transform: `translate(${px(0.02 * W)}, 0px)`, easing: "cubic-bezier(.3,0,.4,1)" },
        { t: Math.min(land + 170, C - 120), transform: "translate(0px, 0px)", easing: "cubic-bezier(.5,0,.9,.5)" },
        { t: C - 90, transform: `translate(${px(-0.014 * W)}, 0px)`, easing: EASE_OUT },
        { t: C, transform: `translate(${px(0.014 * W)}, 0px)`, easing: "cubic-bezier(.3,0,.4,1)" },
        { t: C + 170, transform: "translate(0px, 0px)", easing: "cubic-bezier(.45,0,.55,1)" }
      ];
      for (let t = C + 170 + 820, i = 0; t < X - 200; t += 820, i++) fk.push({ t, transform: `translate(${px((i % 2 ? 1 : -1) * 0.006 * W)}, ${px((i % 2 ? 1 : -1) * 0.014 * H)})`, easing: "cubic-bezier(.45,0,.55,1)" });
      fk.push({ t: X, transform: "translate(0px, 0px)", easing: EASE_OUT }, { t: X + Math.min(70, (E - X) * 0.2), transform: `translate(${px(-0.022 * W)}, 0px)`, easing: GO },
        { t: out, transform: `translate(${px(1.3 * W)}, ${px(-0.02 * H)})`, easing: "linear" }, { t: E, transform: `translate(${px(1.3 * W)}, ${px(-0.02 * H)})` });
      track(figIn, E, offsetMs, fk);
      // the afterimages: trail the dash in, catch up on the hit (a flash of accent), gone through the hold, trail the dash out
      ghosts.forEach((n, i) => {
        const k = i + 1, op = 0.62 - 0.22 * i;
        track(n, E, offsetMs, [
          { t: 0, transform: `translateX(${px(-0.62 * W - 0.07 * W * k)})`, opacity: op, easing: DASH },
          { t: land + 40 * k, transform: `translateX(${px(0.02 * W - 0.06 * W * k)})`, opacity: op, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: C - 90, transform: `translateX(${px(-0.014 * W - 0.035 * W * k)})`, opacity: op, easing: "cubic-bezier(.7,0,.9,.6)" },
          { t: C, transform: `translateX(${px(0.014 * W)})`, opacity: op, easing: "linear" },
          { t: C + 90, transform: "translateX(0px)", opacity: 0, easing: "linear" },
          { t: X, transform: "translateX(0px)", opacity: 0, easing: EASE_OUT },
          { t: X + Math.min(70, (E - X) * 0.2), transform: `translateX(${px(-0.022 * W)})`, opacity: op, easing: GO },
          { t: out + 40 * k, transform: `translateX(${px(1.3 * W)})`, opacity: op * 0.6, easing: "linear" },
          { t: E, transform: `translateX(${px(1.3 * W)})`, opacity: 0 }
        ]);
      });
      // the ribbon: waits off the right, slams in against him on the hit, is dragged out to the right in his wake
      track(slide, E, offsetMs, [
        { t: 0, transform: `translateX(${px(span)})` },
        { t: Math.max(1, C - 140), transform: `translateX(${px(span)})`, easing: EASE_IN },
        { t: C, transform: `translateX(${px(-0.02 * W)})`, easing: EASE_OUT },
        { t: C + 180, transform: "translateX(0px)" },
        { t: wake + 30, transform: "translateX(0px)", easing: GO },
        { t: E, transform: `translateX(${px(span)})` }
      ]);
      anim(titleEl, [{ transform: "translateX(0.5em) scaleX(1.7) skewX(-14deg)", opacity: 0 }, { transform: "translateX(-0.04em) scaleX(0.95) skewX(4deg)", opacity: 1, offset: 0.5 }, { transform: "none", opacity: 1 }], C + 10, 260, offsetMs);
      if (kick) anim(kick, [{ transform: "translateX(4em)", opacity: 0 }, { transform: "translateX(-0.15em)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], C + 140, 240, offsetMs);
      if (b) {
        // skids in from the right (leaning into the stop), is typed word by word, blown off in the wake
        const at = ex.balloonAt;
        track(b.balloon, E, offsetMs, [
          { t: 0, transform: `translateX(${px(0.32 * W)}) skewX(-12deg)`, opacity: 0 },
          { t: at, transform: `translateX(${px(0.32 * W)}) skewX(-12deg)`, opacity: 0, easing: DASH },
          { t: at + 230, transform: `translateX(${px(-0.012 * W)}) skewX(5deg)`, opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: at + 380, transform: "translateX(0px) skewX(0deg)", opacity: 1 },
          { t: X + 10, transform: "translateX(0px) skewX(0deg)", opacity: 1, easing: GO },
          { t: Math.min(E, X + 10 + Math.max(80, (E - X) * 0.5)), transform: `translateX(${px(0.35 * W)}) skewX(-14deg)`, opacity: 0 },
          { t: E, transform: `translateX(${px(0.35 * W)}) skewX(-14deg)`, opacity: 0 }
        ]);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], at + 200 + i * ex.wordMs, 110, offsetMs, "linear"));
      }
      // the clash shake: sideways only (the blow came from the side)
      const s = Math.max(3, Math.min(W, H) * 0.008);
      anim(stage, [{ transform: "none" }, { transform: `translateX(${px(s * 1.4)})` }, { transform: `translateX(${px(-s)})` }, { transform: `translateX(${px(s * 0.5)})` }, { transform: "none" }], C, 230, offsetMs, "linear");
      // the camera trucks with him: a steady sideways drift and a slow push, no kicks
      cam.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
      track(cam, E, offsetMs, [
        { t: 0, transform: "translateX(0px) scale(1)" },
        { t: C, transform: "translateX(0px) scale(1)", easing: "linear" },
        { t: X, transform: `translateX(${px(-0.02 * W)}) scale(1.03)` },
        { t: E, transform: `translateX(${px(-0.02 * W)}) scale(1.03)` }
      ]);
      void startPage;
    }
    return lay;
  }
};
