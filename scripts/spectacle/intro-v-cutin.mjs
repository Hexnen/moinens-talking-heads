// Intro variant "cut-in" v4: FLIGHT, a RISING SLIPSTREAM (dev/intro-variants-v4.md; v3: dev/intro-variants-v3.md; score:
// intro-score.mjs cutInScore). One long flight with no beats: a FLIGHT PATH climbs steeply across the screen to the upper
// right (the scene still visible above and below it); the character DASHES up it from the lower left trailing accent
// afterimages, skids, leans back and snaps forward on the hit, where the afterimages catch up with him; on the hit his NAME
// UNFURLS from him down the path on a yellow STREAMER (right-aligned: the name ends at him; a swallow-tail at its far end),
// the title plate slides in after it. After the hit the frame is his own: he rides the upper right end of the path, broken
// out of its upper edge and BANKING into the climb; the streamer trails down the path behind him, swaying a beat after his
// bank; the balloon floats OUTSIDE the path over the map, top left, following his bob a beat late. The hold is the climb:
// speed streaks and the hollow name stream down the path, GUSTS (the score's `passes`, irregular: a light band runs down
// the path, he surges, the streamer snaps, the balloon flutters) and, from 4.5 s, BOOSTS (`boosts`, v5: real events, one
// to three by length: he crouches and shoots up the path, a sonic boom's cone of air bursts behind him, his afterimages
// flash out, the streamer cracks, the camera kicks, and a boom word goes off and streams down the path, with or without a
// pose); the pose's sound words are born where they stand and are swept down the path. v5 (judge v4): the name ends clear
// of him (it never slides under a bank), the balloon flies in already lettered (read at once), the hit follows the path. The exit: he winds
// back and shoots off the top right, the path, the streamer and the balloon dragged after him (the shortest exit).
// Motion, one track per layer: dim = opacity; band / cast / front = the path's travel; figIn = the dash and the surges
// (translate along the path); drift = the bank and the bob; ghosts = the trailing copies; push = the panel's slow pan;
// streaks = a loop; ghost rows = a scroll each; pass = a sweep per gust; slide = the unfurl, the sway, the snaps, the wake;
// name / plate = the stretch; balloon = the skid in, the bob, the flutters, the wake; pop = the type-on's words; stage =
// the clash shake (along the path); cam = the truck and the boosts' kicks. Static: the finished composition, no motion.
import { flightBandGeom } from "./intro-layout.mjs";
import { wordDrift } from "./intro-score.mjs";
import { el, svgEl, px, poly, anim, track, once, EASE_OUT, edgeSvg, edgeWidth, smearEdge, smearPlay, smearTrack, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, mouthOf, layerEl, ghostRows, ghostCanvases, driftAt, INK, waapi } from "./intro-kit.mjs";

const DASH = "cubic-bezier(.12,.9,.2,1)";    // in fast, skidding to a stop
const GO = "cubic-bezier(.55,0,.95,.4)";     // accelerating away
const SWAY = "cubic-bezier(.45,0,.55,1)";

/** A deterministic random for a show (every seat draws the same streaks). */
function rand(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
/** Speed streaks: strokes along the path over a strip 2L long that repeats every L (the loop moves it by L), hb tall. */
function streaksSvg(L, hb, colors, r) {
  const svg = svgEl("svg", { class: "mth-in-hstreaks", width: String(2 * L), height: String(hb), viewBox: `0 0 ${(2 * L).toFixed(0)} ${hb.toFixed(0)}` });
  for (let i = 0; i < 38; i++) {
    const y = r() * hb, x = r() * L, len = L * (0.06 + 0.28 * r()), sw = 1.5 + 5 * r() * r(), c = colors[i % colors.length];
    for (const dx of [0, L]) svg.append(svgEl("line", { x1: (x + dx).toFixed(1), y1: y.toFixed(1), x2: (x + dx + len).toFixed(1), y2: y.toFixed(1), stroke: c, "stroke-width": sw.toFixed(1), "stroke-linecap": "round" }));
  }
  return svg;
}
/** Keyframes of a hold: the base points (every `gap` ms, alternating) dropped where an event's own keys stand (within
 *  `clear` ms), the events' keys added; sorted. base(i) / ev(t) -> [{ t, ... }] */
function holdKeys(from, to, gaps, base, events, clear = 300) {
  const ev = events.flatMap(({ t, keys }) => keys(t).map((k) => ({ ...k, ev: t })));
  const out = [];
  for (let t = from, i = 0; t < to; t += gaps[i % gaps.length], i++) if (!events.some((e) => t > e.t - clear && t < e.t + e.span + clear)) out.push({ t, ...base(i) });
  return [...out, ...ev.map(({ ev: _e, ...k }) => k)].filter((k) => k.t > from - 1 && k.t < to).sort((a, b) => a.t - b.t);
}

export const cutIn = {
  id: "cut-in",
  dupDir: -1,
  letters: false,
  // the clash comes up the path: speed lines, a cut through the frame, a chromatic split, all along the climb (v5, judge
  // v4 D14: the cut was a horizontal band across a 13 deg picture; dir = the path's rise)
  impact: Object.freeze({ kind: "hit", tone: "hero", magnitude: 1.0, dir: -13,
    // v8 (judge v7 C1: the rip held 3 frames): the cut is ONE drawing, the speed lines carry the rest; the chroma split is
    // smash's now (the four hits share no frame type)
    frames: [{ type: "lines", ticks: 2 }, { type: "rip", ticks: 1 }, { type: "lines", ticks: 3 }] }),
  // v5 (judge v4 shared item 4): the words are air: pale sky colours, zipping in and out, buzzing, tilted with the climb
  wordLook: Object.freeze({ id: "cut-in", colors: ["#f2fcff", "#aee8ff", "#58b9ea"], in: "zip", holdKind: "buzz", out: "zipout", rotation: (i) => (i % 2 ? -9 : -15), size: 1.05 }),
  /** The surfaces prepare bakes ahead and the mount shows: the window's panel. */
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  /** prepare: the afterimages (two flat accent copies of the baked figure). */
  warm: (fig, pal) => ghostCanvases(fig.canvas, pal.accent, 2),
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, seed, layers: { dim, cam, stage, fx } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const band = flightBandGeom(W, H, 40);
    const gEdge = edgeWidth(W, H);
    // the path's direction (up the climb) and its normal (down, across it)
    const ang = Math.atan(band.slope), ux = Math.cos(ang), uy = -Math.sin(ang), nx = Math.sin(ang), ny = Math.cos(ang);
    const along = (d, n = 0) => `translate(${px(d * ux + n * nx)}, ${px(d * uy + n * ny)})`;
    const bandDeg = band.deg;
    const midX = W / 2, midY = band.mid(midX);

    // the path: panel colour, rays from the head, halftone; the hollow name and the streaks streaming down it; a light
    // band for the gusts (both in a box turned to the path)
    const bandEl = el("div", "mth-in-band");
    const clip = el("div", "mth-in-clip");
    clip.style.clipPath = poly(band.poly);
    const push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    const ps = panelSpec(W, H, pal, comp, g);
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    push.append(bg); clip.append(push); bandEl.append(clip);
    const ghostSize = 0.2 * H, copyW = Math.max(4, main.length) * ghostSize * 0.5 + ghostSize;
    const rows = ghostRows(main, 2, ghostSize, pal.dot, Math.ceil((3 * W) / copyW) + 1);
    const ghost = el("div", "mth-in-ghosts");
    ghost.style.transform = `rotate(${bandDeg.toFixed(3)}deg)`;
    ghost.style.transformOrigin = `${px(midX)} ${px(midY)}`;
    rows.forEach((r, i) => { r.style.left = px(-0.45 * W); r.style.top = px(midY - 0.27 * H + i * ghostSize * 1.12); ghost.append(r); });
    clip.append(ghost);
    const L = (1.2 * W) / ux + 0.3 * H, hb = band.h * ny + 0.12 * H;              // the turned box covers the whole path
    const flow = el("div", "mth-in-flow");
    Object.assign(flow.style, { left: px(midX - L / 2), top: px(midY - hb / 2), width: px(L), height: px(hb), transform: `rotate(${bandDeg.toFixed(3)}deg)` });
    const r = rand(`flight:${seed}`);
    const streaks = reduced ? null : streaksSvg(L, hb, [pal.ray, "#fffdf3", pal.dot], r);
    if (streaks) { const sbox = el("div", "mth-in-hsbox"); sbox.append(streaks); flow.append(sbox); }
    const pass = el("div", "mth-in-pass");
    Object.assign(pass.style, { width: px(0.07 * W), height: px(hb), transform: `translateX(${px(-0.5 * L)}) skewX(-18deg)` });
    if (!reduced && ex.passes.length) flow.append(pass);
    clip.append(flow);

    // the figure, its afterimages behind it
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    const place = (n) => Object.assign(n.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    place(figEl);
    drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(g.y + g.h * 0.45)}`;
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
    // the sonic boom (v5): three arcs of air opening behind him, down the path, burst on every boost
    const boosts0 = reduced ? [] : ex.boosts ?? [];
    // v6 (judge v5: pale, half-transparent arcs read as a ripple): thick opaque arcs, paper inside and the secondary
    // colour outside, inked, bigger
    const boomR = 0.2 * H, boomAt = { x: g.x + g.w * 0.38, y: g.y + g.h * 0.42 };
    const boom = boosts0.length ? svgEl("svg", { class: "mth-in-boom", width: String(Math.round(boomR * 2)), height: String(Math.round(boomR * 2)), viewBox: "-100 -100 200 200" }) : null;
    if (boom) {
      for (const [rr, w, c] of [[38, 15, "#fffdf3"], [63, 13, pal.sec], [88, 10, "#fffdf3"]]) {
        const arc = (r0) => `M ${(-r0 * Math.cos(1.05)).toFixed(1)} ${(-r0 * Math.sin(1.05)).toFixed(1)} A ${r0} ${r0} 0 0 0 ${(-r0 * Math.cos(1.05)).toFixed(1)} ${(r0 * Math.sin(1.05)).toFixed(1)}`;
        boom.append(svgEl("path", { d: arc(rr), fill: "none", stroke: INK, "stroke-width": String(w + 9), "stroke-linecap": "round" }),
          svgEl("path", { d: arc(rr), fill: "none", stroke: c, "stroke-width": String(w), "stroke-linecap": "round" }));
      }
      Object.assign(boom.style, { left: px(boomAt.x - boomR), top: px(boomAt.y - boomR), width: px(boomR * 2), height: px(boomR * 2), transformOrigin: "50% 50%" });
    }
    const front = el("div", "mth-in-front");
    front.append(edgeSvg(W, H, [botLine], gEdge));
    const words = layerEl();                                                    // the sound words ride the path
    front.append(words);

    // the streamer: behind the figure (it trails from him), over the path
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, slide, titleEl, kick } = els;
    els.ribbon.classList.add("is-streamer");
    titleEl.style.transformOrigin = "100% 60%";
    slide.style.transformOrigin = "100% 50%";                                   // it unfurls from him and sways about his end
    const notch = svgEl("svg", { class: "mth-in-notch" });
    slide.append(notch);
    // v8 (owner: the edges were bare cuts sliding in): the path's ends are smeared air while it travels: its front end
    // streaks ahead as it shoots in and pulls back into the edge as it lands, its back end is dragged out in his wake
    const [x0, x1] = [band.poly[0][0], band.poly[1][0]];
    const sm = reduced ? null : {
      lead: smearEdge([x1, band.top(x1)], [x1, band.bottom(x1)], [ux, uy], { reach: 0.18 * W, n: 9, inset: 2 * gEdge, seed: 3, fill: pal.base, line: Math.max(3, gEdge * 0.45) }),
      trail: smearEdge([x0, band.top(x0)], [x0, band.bottom(x0)], [-ux, -uy], { reach: 0.22 * W, n: 9, inset: 2 * gEdge, seed: 7, fill: pal.base, line: Math.max(3, gEdge * 0.45) })
    };
    if (sm) bandEl.append(sm.lead, sm.trail);
    // v7 (judge v6: the arcs swept across the name strip): the boom opens UNDER the streamer (behind him, over the path)
    stage.append(bandEl);
    if (boom) stage.append(boom);
    stage.append(ribbon);
    if (cast) stage.append(cast);
    stage.append(front);
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) stage.append(b.balloon);

    const face = g.face ?? g.head;
    const bw = ribbonBw(H);
    const zone = comp.menace(g);
    // two spots up the path: one by him, the other further down the path (the words take turns between them)
    const wz = { ...zone, left: zone.left + 0.03 * W };
    const lay = { keepOff: [], words: { zones: [wz, wz], parents: [words, words], near: { x: Math.max(zone.left + 0.1 * W, g.x - 0.06 * W), y: band.top(g.x) + 0.14 * H },
      // v7 (judge v6: a new boom word was born on the old one, and the words spent 0.5 s half off the left edge): the
      // second spot further in from the edge
      near2: { x: 0.24 * W, y: rib.y(0.24 * W) - 0.18 * H },
      // v8 (judge v7 C3: words drifted half off the left edge): the drift down the path eases out before the word's left
      // end reaches the window's edge (its room along the path from its spot's box)
      motion: (i, rest, at, sp) => driftAt(rest, at, (u) => wordDrift("cut-in", u, { W, H, slope: band.slope,
        room: sp ? Math.max(0, (sp.x - 0.015 * W) * Math.hypot(1, band.slope)) : Infinity })) } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      // the swallow-tail at the streamer's far end (lower left): a notch cut into the yellow and its duplicate, inked
      const nd = Math.min(t.rh * 0.62, 0.05 * W);
      // (the polygon reaches far above the strip: the title plate standing over it is the face's child and must not be cut)
      const cut = `polygon(0px -400%, 100% -400%, 100% 100%, 0px 100%, ${px(nd)} 50%, 0px 0px)`;
      els.face.style.clipPath = cut; els.dupEl.style.clipPath = cut;
      Object.assign(notch.style, { left: "0px", top: "0px", width: px(nd + bw * 2), height: px(t.rh) });
      notch.setAttribute("viewBox", `0 0 ${(nd + bw * 2).toFixed(1)} ${t.rh.toFixed(1)}`);
      notch.replaceChildren(svgEl("path", { d: `M 0 ${bw.toFixed(1)} L ${nd.toFixed(1)} ${(t.rh / 2).toFixed(1)} L 0 ${(t.rh - bw).toFixed(1)}`, fill: "none", stroke: INK, "stroke-width": (bw * 2).toFixed(1), "stroke-linejoin": "miter" }));
      // the sound words stay in the path above the streamer (they may break out over its upper edge a little): the map
      // well above it and the streamer below are kept off (strips stepping along the slant)
      const top = (x) => rib.y(x) - t.rh / 2 / rib.cos - t.kh - 0.01 * H, step = 0.025 * W;
      lay.keepOff = [];
      for (let x = 0; x < W; x += step) {
        lay.keepOff.push({ x, y: 0, w: step, h: Math.max(0, band.top(x) - 0.06 * H) });     // at most a third of a word over the map
        lay.keepOff.push({ x, y: top(x + step), w: step, h: H - top(x + step) });
      }
      if (!b) return;
      // v6 (judge v5 shared item 1): the flight's own speech form, a slanted wedge of air with streaks trailing it
      lay.balloon = layBalloon(b, W, H, face, comp.balloon(g, face), "left", mouthOf(g), { shape: "slant", streaks: true });
    };
    layoutText();
    onFonts(H, root, layoutText);
    // v8 (owner: strips moving with bare ends): the streamer's tail end smears as it unfurls out of him and as it is
    // dragged off in his wake (the swallow-tail end streaks, pulled back when it stops)
    const rh = parseFloat(ribbon.style.height) || 0.1 * H;
    const ssm = reduced ? null : smearEdge([0, 0], [0, rh], [-1, 0], { reach: 0.1 * W, n: 5, inset: 2, seed: 61, fill: pal.sec, dash: "#fffdf3", line: Math.max(3, gEdge * 0.45) });
    if (ssm) slide.prepend(ssm);

    if (!reduced) {
      const land = ex.land, out = X + (E - X) * 0.55, wake = X + (E - X) * 0.3, whip = X + Math.min(70, (E - X) * 0.2);
      const gusts = ex.passes, boosts = boosts0;
      const events = (gk, bk) => [...gusts.map((t) => ({ t, span: 520, keys: gk })), ...boosts.map((t) => ({ t, span: 620, keys: bk }))];
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], wake, Math.max(1, E - wake), offsetMs, "linear");
      // the path: shoots in up its own line from the lower left, dragged off the top right in his wake
      for (const n of [bandEl, cast, front].filter(Boolean)) {
        track(n, E, offsetMs, [
          { t: 0, transform: along(-1.15 * W), easing: EASE_OUT },
          { t: land, transform: along(0), easing: "linear" },
          { t: wake, transform: along(0), easing: GO },
          { t: E, transform: along(1.25 * W) }
        ]);
      }
      if (ssm) smearTrack(ssm, [{ t0: Math.max(1, C - 20), t1: C + 260, mode: "lead", peak: C + 60 }, { t0: wake + 30, t1: E - 1, mode: "trail" }], E, offsetMs);
      if (sm) { smearPlay(sm.lead, 0, Math.min(E - 1, land + 90), offsetMs, "lead"); smearPlay(sm.trail, wake, E - 1, offsetMs, "trail"); }
      anim(words, [{ opacity: 1 }, { opacity: 0 }], X, Math.max(1, Math.min(140, E - X)), offsetMs, "linear");
      // the panel slides slowly down the path (the climb); the streaks stream down it the whole show (a seamless loop)
      anim(push, [{ transform: `${along(0)} scale(1.07)` }, { transform: `${along(-0.035 * W)} scale(1.07)` }], 0, E, offsetMs, "linear");
      if (streaks) {
        const it = Math.max(1, Math.round(E / 640));
        waapi(streaks, [{ transform: "translateX(0px)" }, { transform: `translateX(${px(-L)})` }], { duration: E / it, delay: 0, iterations: it, easing: "linear" }, offsetMs);
      }
      // the hollow name: both rows stream down the path at two speeds (parallax)
      const rowGo = Math.max(0.3 * W, Math.min(0.9 * W, E * 0.12));
      anim(rows[0], [{ transform: "translateX(0px)" }, { transform: `translateX(${px(-rowGo)})` }], 0, E, offsetMs, "linear");
      anim(rows[1], [{ transform: `translateX(${px(-0.2 * W)})` }, { transform: `translateX(${px(-0.2 * W - rowGo * 0.55)})` }], 0, E, offsetMs, "linear");
      // the gusts: a light band runs down the path
      for (const t of gusts) once(pass, [{ transform: `translateX(${px(1.02 * L)}) skewX(-18deg)` }, { transform: `translateX(${px(-0.12 * L)}) skewX(-18deg)` }], t, 420, offsetMs, "cubic-bezier(.4,0,.6,1)");

      // the figure along the path: dashes in, skids, winds back, snaps on the hit; surges on every gust, hard on a boost;
      // winds back and shoots off the top right
      const hold0 = C + 170;
      const fk = [
        { t: 0, transform: along(-1.15 * W), easing: DASH },
        { t: land, transform: along(0.02 * W), easing: "cubic-bezier(.3,0,.4,1)" },
        { t: Math.min(land + 170, C - 120), transform: along(0), easing: "cubic-bezier(.5,0,.9,.5)" },
        { t: C - 90, transform: along(-0.016 * W), easing: EASE_OUT },
        { t: C, transform: along(0.016 * W), easing: "cubic-bezier(.3,0,.4,1)" },
        { t: hold0, transform: along(0), easing: SWAY },
        // v7 (judge v6: his own flight was not visible between the boosts): he works in the air: small surges forward and
        // drops back along the path on every sway
        ...holdKeys(hold0 + 700, X - 250, [800, 880], (i) => ({ transform: along((i % 2 ? 0.014 : -0.01) * W, (i % 2 ? -0.006 : 0.004) * H), easing: SWAY }), events(
          (t) => [{ t, transform: along(0), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t + 130, transform: along(0.024 * W, -0.006 * H), easing: SWAY }, { t: t + 520, transform: along(0), easing: SWAY }],
          (t) => [{ t: t - 180, transform: along(0), easing: "cubic-bezier(.5,0,.8,.4)" }, { t, transform: along(-0.022 * W, 0.006 * H), easing: "cubic-bezier(.1,.9,.2,1)" },
            { t: t + 150, transform: along(0.1 * W, -0.014 * H), easing: SWAY }, { t: t + 380, transform: along(0.075 * W, -0.01 * H), easing: SWAY }, { t: t + 660, transform: along(0), easing: SWAY }]), 260),
        { t: X, transform: along(0), easing: EASE_OUT },
        { t: whip, transform: along(-0.026 * W), easing: GO },
        { t: out, transform: along(1.35 * W), easing: "linear" },
        { t: E, transform: along(1.35 * W) }
      ];
      track(figIn, E, offsetMs, fk);
      // the bank and the bob (a portrait in the path only bobs: a turned frame would show its corners)
      const bank = g.kind === "frame" ? 0 : 1, rot = (d, y = 0) => `translateY(${px(y)}) rotate(${(d * bank).toFixed(2)}deg)`;
      track(drift, E, offsetMs, [
        { t: 0, transform: rot(7), easing: DASH },
        { t: land, transform: rot(-3), easing: SWAY },
        { t: C - 90, transform: rot(-5), easing: EASE_OUT },
        { t: C, transform: rot(6), easing: SWAY },
        { t: hold0 + 60, transform: rot(3), easing: SWAY },
        // v6 (judge v5: the bank was not visible at table distance): a deeper bank and bob
        // v7 (judge v6: still not visible): bank 10 / -4 degrees, bob 4 % of the height
        ...holdKeys(hold0 + 520, X - 250, [820, 940, 760], (i) => ({ transform: rot(i % 2 ? 10 : -4, (i % 2 ? 1 : -1) * 0.04 * H), easing: SWAY }), events(
          (t) => [{ t: t + 60, transform: rot(3), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t + 180, transform: rot(6.5, -0.008 * H), easing: SWAY }, { t: t + 560, transform: rot(3), easing: SWAY }],
          (t) => [{ t: t - 140, transform: rot(1), easing: "cubic-bezier(.5,0,.8,.4)" }, { t: t + 120, transform: rot(9, -0.012 * H), easing: SWAY }, { t: t + 640, transform: rot(3), easing: SWAY }]), 260),
        { t: X, transform: rot(-4), easing: GO },
        { t: out, transform: rot(9), easing: "linear" },
        { t: E, transform: rot(9) }
      ]);
      // the afterimages: trail the dash in, catch up on the hit, flash out behind him on a boost, trail the dash out
      ghosts.forEach((n, i) => {
        const k = i + 1, op = 0.62 - 0.22 * i;
        track(n, E, offsetMs, [
          { t: 0, transform: along(-1.15 * W - 0.07 * W * k), opacity: op, easing: DASH },
          { t: land + 40 * k, transform: along(0.02 * W - 0.06 * W * k), opacity: op, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: C - 90, transform: along(-0.016 * W - 0.035 * W * k), opacity: op, easing: "cubic-bezier(.7,0,.9,.6)" },
          { t: C, transform: along(0.016 * W), opacity: op, easing: "linear" },
          { t: C + 80, transform: along(0), opacity: 0, easing: "linear" },
          ...boosts.flatMap((t) => [
            { t: t - 10, transform: along(-0.014 * W), opacity: 0, easing: "steps(1, end)" },
            { t, transform: along(-0.014 * W - 0.05 * W * k, 0.004 * H), opacity: op, easing: "cubic-bezier(.2,.7,.3,1)" },
            { t: t + 380, transform: along(0.03 * W - 0.03 * W * k), opacity: 0, easing: "linear" },
            { t: t + 400, transform: along(0), opacity: 0, easing: "linear" }]),
          { t: X, transform: along(0), opacity: 0, easing: EASE_OUT },
          { t: whip, transform: along(-0.026 * W), opacity: op, easing: GO },
          { t: out + 40 * k, transform: along(1.35 * W), opacity: op * 0.6, easing: "linear" },
          { t: E, transform: along(1.35 * W), opacity: 0 }
        ]);
      });
      // the streamer: unfurls from him down the path on the hit, sways a beat after his bank, snaps on the gusts, cracks on a
      // boost; dragged off up the path in his wake
      const sw = (x, d, s = 1) => `translateX(${px(x)}) rotate(${d.toFixed(2)}deg) scaleX(${s.toFixed(3)})`;
      track(slide, E, offsetMs, [
        { t: 0, transform: sw(0, 0, 0.002) },
        { t: Math.max(1, C - 20), transform: sw(0, 0, 0.002), easing: "cubic-bezier(.1,.9,.2,1)" },
        { t: C + 170, transform: sw(0, -1.6, 1.04), easing: SWAY },
        { t: C + 330, transform: sw(0, 0.8, 1), easing: SWAY },
        ...holdKeys(C + 330 + 600, X - 200, [880, 760, 960], (i) => ({ transform: sw(0, i % 2 ? -1.1 : 1.1), easing: SWAY }), events(
          (t) => [{ t: t + 120, transform: sw(0, 0.4), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t + 220, transform: sw(0, -1.8, 1.012), easing: "cubic-bezier(.3,0,.3,1)" }, { t: t + 340, transform: sw(0, 0.9), easing: SWAY }, { t: t + 560, transform: sw(0, 0), easing: SWAY }],
          (t) => [{ t: t + 90, transform: sw(0, 0.6), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t + 200, transform: sw(0, -2.6, 1.025), easing: "cubic-bezier(.3,0,.3,1)" }, { t: t + 360, transform: sw(0, 1.4), easing: SWAY }, { t: t + 660, transform: sw(0, 0), easing: SWAY }]), 240),
        { t: wake + 30, transform: sw(0, 0), easing: GO },
        { t: E, transform: sw(1.15 * span, -3) }
      ]);
      anim(titleEl, [{ transform: "translateX(-0.6em) scaleX(1.6) skewX(14deg)", opacity: 0 }, { transform: "translateX(0.04em) scaleX(0.95) skewX(-4deg)", opacity: 1, offset: 0.5 }, { transform: "none", opacity: 1 }], C + 60, 260, offsetMs);
      if (kick) anim(kick, [{ transform: "translateX(-3em)", opacity: 0 }, { transform: "translateX(0.15em)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], C + 200, 240, offsetMs);
      if (b) {
        // skids out from behind his head into the open sky, bobs a beat after him, flutters on the gusts, blown off in the wake
        const at = ex.balloonAt, bt = (x, y, k) => `translate(${px(x)}, ${px(y)}) skewX(${k.toFixed(1)}deg)`;
        track(b.balloon, E, offsetMs, [
          { t: 0, transform: bt(0.16 * W, 0.03 * H, 14), opacity: 0 },
          { t: at, transform: bt(0.16 * W, 0.03 * H, 14), opacity: 0, easing: DASH },
          { t: at + 230, transform: bt(-0.012 * W, 0, -5), opacity: 1, easing: SWAY },
          { t: at + 380, transform: bt(0, 0, 0), opacity: 1, easing: SWAY },
          ...holdKeys(at + 380 + 520, X - 150, [820, 940, 760], (i) => ({ transform: bt(0, (i % 2 ? 1 : -1) * 0.008 * H, 0), opacity: 1, easing: SWAY }), [
            ...gusts.filter((t) => t > at + 500).map((t) => ({ t, span: 600, keys: (q) => [{ t: q + 200, transform: bt(-0.004 * W, -0.007 * H, -3), opacity: 1, easing: SWAY }, { t: q + 600, transform: bt(0, 0, 0), opacity: 1, easing: SWAY }] })),
            ...boosts.filter((t) => t > at + 500).map((t) => ({ t, span: 640, keys: (q) => [{ t: q + 160, transform: bt(-0.01 * W, 0.006 * H, -6), opacity: 1, easing: SWAY }, { t: q + 640, transform: bt(0, 0, 0), opacity: 1, easing: SWAY }] }))], 220),
          { t: X + 10, transform: bt(0, 0, 0), opacity: 1, easing: GO },
          { t: Math.min(E, X + 10 + Math.max(80, (E - X) * 0.5)), transform: bt(0.3 * W, -0.1 * H, -14), opacity: 0 },
          { t: E, transform: bt(0.3 * W, -0.1 * H, -14), opacity: 0 }
        ]);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], at + 200 + i * ex.wordMs, 110, offsetMs, "linear"));
      }
      // the sonic boom: the cone of air bursts open behind him and fades down the path
      if (boom) for (const t of boosts) once(boom, [{ transform: `rotate(${bandDeg.toFixed(2)}deg) translate(0px, 0px) scale(0.35)`, opacity: 1 },
        { transform: `rotate(${bandDeg.toFixed(2)}deg) translate(${px(-0.03 * W)}, 0px) scale(1.1)`, opacity: 1, offset: 0.3 },
        { transform: `rotate(${bandDeg.toFixed(2)}deg) translate(${px(-0.07 * W)}, 0px) scale(1.5)`, opacity: 1, offset: 0.7 },
        { transform: `rotate(${bandDeg.toFixed(2)}deg) translate(${px(-0.1 * W)}, 0px) scale(1.8)`, opacity: 0 }], t + 10, 620, offsetMs, "cubic-bezier(.15,.7,.3,1)");
      // v6 (judge v5: the rip was held still 5 frames while the path moved): the impact's layer rides down the path while
      // it plays (it moves with the flight, never a pasted sticker)
      // v7 (judge v6: it still barely moved, ~5 px at 1/5 scale): it is FLUNG down the path (9 % of the width in 150 ms,
      // growing), then drifts back as the frames end
      once(fx, [{ transform: "none" }, { transform: `${along(-0.09 * W, 0.01 * H)} scale(1.1)`, offset: 0.32 }, { transform: `${along(-0.11 * W, 0.012 * H)} scale(1.12)`, offset: 0.62 }, { transform: "none" }], C - 30, 470, offsetMs, "cubic-bezier(.15,.8,.35,1)");
      // the clash shake: along the path (the blow came up it)
      const s = Math.max(3, Math.min(W, H) * 0.008);
      anim(stage, [{ transform: "none" }, { transform: along(s * 1.4) }, { transform: along(-s) }, { transform: along(s * 0.5) }, { transform: "none" }], C, 230, offsetMs, "linear");
      // the camera climbs with him (a slow truck up the path and a push) and kicks on a boost
      // v8 (judge v7 C5: the kick on a boost pushed a long name and its title off the left edge): the camera scales about
      // the name's left end (x) at his head's height, so the name's start never moves out of the window
      const ox = Math.max(0.02 * W, Math.min(g.head.x, (lay.kickBox ? Math.min(lay.titleBox.x, lay.kickBox.x) : lay.titleBox?.x) ?? g.head.x));
      cam.style.transformOrigin = `${px(ox)} ${px(g.head.y)}`;
      const truck = Math.min(0.022 * W, Math.max(0, (ox - 0.015 * W) / Math.max(0.5, ux)));                  // (never past the name's start)
      const cv = (t) => { const v = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))); return { d: -truck * v, s: 1 + 0.035 * v }; };
      const ct = (t, k = 1) => { const c = cv(t); return `${along(c.d)} scale(${(c.s * k).toFixed(4)})`; };
      track(cam, E, offsetMs, [
        { t: 0, transform: ct(0) },
        { t: C, transform: ct(C), easing: "linear" },
        ...boosts.flatMap((t) => [{ t, transform: ct(t), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t + 110, transform: ct(t + 110, 1.055), easing: SWAY }, { t: t + 560, transform: ct(t + 560), easing: "linear" }]),
        { t: X, transform: ct(X) },
        { t: E, transform: ct(X) }
      ]);
    }
    return lay;
  }
};
