// Intro variant "drop" v5: GRAVITY (dev/intro-variants-v5.md; v3: dev/intro-variants-v3.md; score: intro-score.mjs
// dropScore). Things fall and LAND, one after another, and the hold is the settling. v5 mirrors the v3 picture (judge v4: it
// settled into cut-in's): a tall panel (a pillar leaning LEFT) falls onto the left half while the right fills with the
// variant's own dark field (falling streaks the whole show); the character falls out of the sky into the pillar and lands
// on the hit together with a black steel GIRDER jutting from the pillar into the field (lower right); the NAME rains onto
// the girder letter by letter at once (yellow on the steel; each falls, squashes, settles: read left to right, never
// turned), the title plate drops on its left end, the balloon drops on a cord right after the hit and swings to rest. The
// hold: AFTERSHOCKS (the score's `shocks` / `amps` / `big`, the gaps capped: it keeps settling to the end): ROCKS fall out
// of the sky onto the girder and pile up there (inked stones, a big one every third shock), dust puffs, the stage jolts, a
// ripple runs through the letters from where it hit, the figure gives on a big one, the balloon swings on its cord; the
// sound words (with the pose; without it a debris word on a big rock) fall into the field and LAND on the shocks. The exit is the floor giving way: the cord snaps, the letters tumble off one by one, the
// plate, the ledge with its rubble, the figure, then the pillar and the field drop out of the bottom (the figure always
// ahead of its panel: no cut edge, judge D11).
// Motion, one track per layer: dim = opacity; field / pillar = the fall in and the fall out; streaks = a loop each; figIn
// = the figure's fall in and out; figEl = the landing squash; drift = a slow push; slide = the ledge's fall in and out;
// letters = a track each (fall, squash, the ripples, the tumble); plate = its own fall; balloon = the drop, the swings,
// the fall; cord = the snap; rubble / puffs = a track / a puff each; stage = the jolts (landings and shocks); cam = a slow
// tilt up the figure.
import { lengthShare } from "./vs-layout.mjs";
import { wordDrift, GRAVITY } from "./intro-score.mjs";
import { el, svgEl, px, poly, anim, track, once, EASE_OUT, edgeSvg, edgeWidth, ribbonEls, ribbonSpan, ribbonBw, layRibbon, INK,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, halftone, dotPitch, mouthOf, layerEl, driftAt, waapi } from "./intro-kit.mjs";

const FALL = "cubic-bezier(.55,0,.9,.45)";   // accelerating: a fall, not a slide
const BOUNCE = "cubic-bezier(.2,.8,.3,1)";

/** The field's picture: dark with the panel's dots, faint (a surface baked in the lead, like the panel); v5: right of the
 *  pillar, from x0 (its left edge at the top, where the pillar's right edge is nearest) to the window's right edge. */
function fieldSpec(W, H, pal, comp) {
  const x0 = Math.max(0, Math.floor(comp.field(0) - 4)), w = Math.ceil(W - x0), pitch = dotPitch(W, H);
  return { key: `dropfield|${W}x${H}|${x0}|${pal.dark}${pal.base}`, w, h: H, x0, stripes: 4,
    painters: [(x, w, h) => { x.fillStyle = pal.dark; x.fillRect(0, 0, w, h); }, (x, w, h) => { x.globalAlpha = 0.55; halftone(x, w, h, pal.base, pitch); x.globalAlpha = 1; }] };
}
/** A rock (v5, judge v4: the rubble was plain squares): an irregular inked stone with a lit facet, in a 100 x 100 box. */
function rockSvg(r, fill) {
  const n = 6 + Math.floor(r() * 3), pts = [];
  for (let i = 0; i < n; i++) { const a = ((i + (r() - 0.5) * 0.5) / n) * Math.PI * 2, rr = 34 + 14 * r(); pts.push([50 + Math.cos(a) * rr, 54 + Math.sin(a) * rr * 0.82]); }
  const P = (q) => q.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const k = Math.floor(r() * n), facet = [[50, 54], pts[k], pts[(k + 1) % n], pts[(k + 2) % n]].map(([x, y], i) => (i ? [50 + (x - 50) * 0.78, 54 + (y - 54) * 0.78] : [x - 4, y - 6]));
  const svg = svgEl("svg", { class: "mth-in-rock", viewBox: "0 0 100 100", preserveAspectRatio: "none" });
  svg.append(svgEl("polygon", { points: P(pts), fill, stroke: INK, "stroke-width": "7", "stroke-linejoin": "round" }),
    svgEl("polygon", { points: P(facet), fill: "#fffdf3", "fill-opacity": "0.32" }),
    svgEl("polyline", { points: P([pts[(k + 3) % n], [50 + (r() - 0.5) * 10, 58], pts[(k + 5) % n]]), fill: "none", stroke: INK, "stroke-width": "3", "stroke-linecap": "round" }));
  return svg;
}
/** A deterministic random for a show (every seat draws the same streaks and rubble). */
function rand(seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
}
/** Speed streaks falling through the field: vertical strokes over a strip 2H tall that repeats every H (a loop moves it by H). */
function streaks(w, H, n, colors, widths, r) {
  const svg = svgEl("svg", { class: "mth-in-streaks", width: w.toFixed(0), height: (2 * H).toFixed(0), viewBox: `0 0 ${w.toFixed(0)} ${(2 * H).toFixed(0)}` });
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * H, len = H * (0.05 + 0.22 * r()), sw = widths[0] + (widths[1] - widths[0]) * r(), c = colors[i % colors.length];
    for (const dy of [0, H]) svg.append(svgEl("line", { x1: x.toFixed(1), y1: (y + dy).toFixed(1), x2: x.toFixed(1), y2: (y + dy + len).toFixed(1), stroke: c, "stroke-width": sw.toFixed(1), "stroke-linecap": "round" }));
  }
  return svg;
}
/** Local x on the ribbon (from its left end) of a screen x. */
const toLocalX = (rib, span, sx) => span / 2 + (sx - rib.cx) / rib.cos;
const loopDown = (node, H, E, offsetMs, ms) => {
  const it = Math.max(1, Math.round(E / ms));
  waapi(node, [{ transform: `translateY(${px(-H)})` }, { transform: "translateY(0px)" }], { duration: E / it, delay: 0, iterations: it, easing: "linear" }, offsetMs);
};

export const dropIn = {
  id: "drop",
  dupDir: -1,         // v5 mirrored: the accent duplicate trails left, the figure faces the name on the right
  letters: true,
  // a landing from above: the ground shatters at his feet, cracks run out, the dust settles (v5, judge v4 shared item 2:
  // its cracks / ring were page's and smash's; no frame type any other variant uses); the blow travels down
  impact: Object.freeze({ kind: "landing", tone: "dust", magnitude: 1.0, dir: 90,
    // v6 (judge v5 shared item 2: drop's shards and page's star read as one burst family): the cracks alone, no star
    frames: [{ type: "cracks", ticks: 4 }, { type: "fade", ticks: 3 }] }),
  // v5 (judge v4 shared item 4): the sound words are stone: they drop, rattle where they land and fall away
  wordLook: Object.freeze({ id: "drop", colors: ["#ffc58a", "#f07a35", "#a8401a"], in: "drop", holdKind: "rattle", out: "fall", rotation: (i) => (i % 2 ? 3 : -3), size: 1.05 }),
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g), fieldSpec(W, H, pal, comp)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, seed, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const P = comp.pillar, pad = 60;
    const gEdge = edgeWidth(W, H);
    const r = rand(`drop:${seed}`);

    // the field: the right of the screen from the pillar, dark with dots and falling streaks; the sound words' layer
    const field = el("div", "mth-in-field"), fclip = el("div", "mth-in-clip is-field");
    fclip.style.clipPath = poly([[comp.field(-pad), -pad], [W + pad, -pad], [W + pad, H + pad], [comp.field(H + pad), H + pad]]);
    const fs = fieldSpec(W, H, pal, comp), fc = surfaceCanvas(fs.key, fs.w, fs.h, fs.painters, fs.stripes);
    fc.className = "mth-in-closeup";
    Object.assign(fc.style, { left: px(fs.x0), top: "0px", width: px(fs.w), height: px(fs.h) });
    const far = reduced ? null : streaks(fs.w, H, 30, [pal.ray, pal.dot], [1.5, 3.5], r), near = reduced ? null : streaks(fs.w, H, 16, [pal.accent, "#fffdf3", pal.ray], [3, 7], r);
    if (far) { far.style.opacity = "0.6"; near.style.opacity = "0.75"; far.style.left = near.style.left = px(fs.x0); }
    fclip.append(fc, ...(far ? [far, near] : []));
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

    // the figure: falls in from above; a full-frame portrait inside the pillar, a cut-out free of it (it breaks out)
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h), transformOrigin: "50% 100%" });
    fig.canvas.className = "mth-in-pic";
    figEl.append(fig.canvas); drift.append(figEl); figIn.append(drift);
    drift.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(H)}`;
    if (g.kind === "frame") clip.append(figIn); else stage.append(figIn);

    // the girder: black steel jutting from the pillar into the field (lower right), the name on it letter by letter
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker, { letters: true }), { ribbon, slide, titleEl, kick } = els;
    ribbon.classList.add("is-girder");
    const floor = el("div", "mth-in-floor");                                    // under the girder, over the figure
    stage.append(floor, ribbon);
    const chars = [...titleEl.querySelectorAll(".mth-in-ch")];
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    const cord = b ? el("div", "mth-in-cord") : null;
    if (b) { b.balloon.prepend(cord); stage.append(b.balloon); }

    // the rubble: rocks per aftershock (a big one on a big shock). v6 (judge v5 D2: rocks and their discs sat on the name
    // and the plate): a rock lands on the girder only where it is bare (never over the name or the plate: children of
    // the girder, they pile up there and leave with it); the others fall PAST the girder to the floor behind it (the
    // floor layer, under the girder). Where each lands, DUST: inked paper balls thrown out and up, shrinking away (v6,
    // judge v5 D8: the flat grey discs read as a placeholder)
    const rubble = [];
    const stones = ["#8d8473", "#a99d87", "#6f6758", pal.ray];
    const dustOf = (n) => { const d = el("div", "mth-in-dust"); for (let i = 0; i < n; i++) d.append(el("i", "mth-in-dball")); return d; };
    if (!reduced) ex.shocks.forEach((t, j) => {
      const big = !!ex.big?.[j], worded = ex.menace.some((m) => Math.abs(m + GRAVITY.wordFall - t) < 2);
      const n = big ? 1 : worded ? 1 : 2 + (j === 0 ? 1 : 0);
      for (let i = 0; i < n; i++) {
        const c = rockSvg(r, stones[(i + j) % stones.length]), dust = dustOf(big ? 7 : 5);
        const size = H * (big ? 0.085 + 0.02 * r() : (0.034 + 0.03 * r()) * (j === 0 ? 1.15 : 1));
        rubble.push({ t: t - i * 45, j, u: r(), size, c, dust, big, rot: (r() - 0.5) * 70, amp: big ? 1 : ex.amps[j] ?? 0.5, seed: r() });
      }
    });

    // v7 (judge v6 drop: 0.6-0.9 s of empty field before he arrives; "word, wait, word" lulls between the shocks): GRIT.
    // Before him a few pebbles shake loose and fall through the frame, and his SHADOW grows on the pillar where he will land;
    // in the hold small pebbles trickle down the field between the shocks (no jolt: the settling never quite stops) and come
    // to rest on the floor behind the girder
    const grit = [];
    const pebble = (size, color) => {
      const d = el("i", "mth-in-pebble");
      const q = () => `${(38 + 24 * r()).toFixed(0)}%`;
      Object.assign(d.style, { width: px(size), height: px(size * (0.72 + 0.2 * r())), background: color, borderRadius: `${q()} ${q()} ${q()} ${q()}` });
      floor.append(d);
      return d;
    };
    const feetX = g.x + g.w / 2, feetY = Math.min(0.975 * H, g.y + g.h);
    const shadow = reduced ? null : el("div", "mth-in-landshadow");
    if (shadow) {
      const sw = Math.max(g.w * 0.62, 0.12 * W), sh = sw * 0.2;
      Object.assign(shadow.style, { left: px(feetX - sw / 2), top: px(feetY - sh * 0.6), width: px(sw), height: px(sh) });
      clip.append(shadow);
    }
    if (!reduced) {
      const fx0 = Math.min(P.left(0.3 * H), feetX - 0.14 * W), fx1 = Math.max(comp.field(0.3 * H) + 0.1 * W, feetX + 0.12 * W);
      for (let i = 0; i < 6; i++) grit.push({ kind: "lead", t: 0, x: fx0 + (fx1 - fx0) * r(), size: H * (0.012 + 0.016 * r()), el: null, rot: (r() - 0.5) * 300 });
      const ts = [C + 520, ...ex.shocks, X - 120];
      for (let k = 1; k < ts.length; k++) {
        // (the times do not depend on the show's seed: every show of a length has the same beats, only places and sizes vary)
        for (let t = ts[k - 1] + GRAVITY.trickle * 0.7, i = 0; t < ts[k] - 150; t += GRAVITY.trickle * (0.75 + 0.125 * ((k * 3 + i++ * 7) % 5))) {
          grit.push({ kind: "trickle", t: Math.round(t), x: comp.field(0.9 * H) + 0.04 * W + (W * 0.94 - comp.field(0.9 * H) - 0.04 * W) * r(), size: H * (0.01 + 0.014 * r()), el: null, rot: (r() - 0.5) * 220 });
        }
      }
      for (const q of grit) q.el = pebble(q.size, stones[Math.floor(r() * stones.length)]);
    }

    const face = g.face ?? g.head;
    const bw = ribbonBw(H);
    const lay = { words: { zones: [comp.menace(g)], parents: [words], near: { x: (comp.field(0.55 * H) + W) * 0.5, y: 0.5 * H },
      motion: (i, rest, at) => driftAt(rest, at, (u) => wordDrift("drop", u, { W, H })) } };
    let geo = null;                                                             // the ledge's local geometry (for the rubble and the ripples)
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      const toLocal = (sx) => span / 2 + (sx - rib.cx) / rib.cos;
      const a = Math.min(P.right(0.8 * H) + 0.03 * W, 0.8 * W), z = 0.965 * W;
      geo = { rh: t.rh, size: t.size, left: t.left, tw: t.titleBox.w / rib.cos, toLocal, a, z };
      // the girder's bare spans (local x): from its start in view to its end in view, less the name and the plate
      const lo = toLocal(a), hi = toLocal(z), padT = 0.012 * W;
      const blocked = [[t.left - padT, t.left + t.titleBox.w / rib.cos + padT]];
      if (t.kickBox) blocked.push([toLocal(t.kickBox.x) - padT, toLocal(t.kickBox.x + t.kickBox.w) + padT]);
      let free = [[lo, hi]];
      for (const [b0, b1] of blocked) free = free.flatMap(([f0, f1]) => [[f0, Math.min(f1, b0)], [Math.max(f0, b1), f1]]).filter(([f0, f1]) => f1 - f0 > 1);
      for (const q of rubble) {
        const qh = q.size * (0.75 + 0.3 * ((q.u * 7) % 1)), fits = free.filter(([f0, f1]) => f1 - f0 >= q.size * 1.15);
        const total = fits.reduce((sum, [f0, f1]) => sum + (f1 - f0 - q.size * 1.15), 0);
        let lx = null;
        if (total > 0) { let u = q.u * total; for (const [f0, f1] of fits) { const room = f1 - f0 - q.size * 1.15; if (u <= room) { lx = f0 + q.size * 0.575 + u; break; } u -= room; } }
        q.onGirder = lx != null;
        q.lx = lx;
        const ds = q.size * 2.4;
        if (q.onGirder) {
          if (q.c.parentNode !== slide) slide.append(q.dust, q.c);
          Object.assign(q.c.style, { left: px(lx - q.size / 2), top: px(-qh + bw * 1.5), width: px(q.size), height: px(qh) });
          Object.assign(q.dust.style, { left: px(lx - ds / 2), top: px(-ds * 0.55), width: px(ds), height: px(ds) });
        } else {
          // past the girder onto the floor behind it (screen px; mostly hidden by the girder, the dust rises from there)
          if (q.c.parentNode !== floor) floor.append(q.dust, q.c);
          const x = a + (z - a) * q.u, y = H * 0.995;
          Object.assign(q.c.style, { left: px(x - q.size / 2), top: px(y - qh), width: px(q.size), height: px(qh) });
          Object.assign(q.dust.style, { left: px(x - ds / 2), top: px(y - ds * 0.62), width: px(ds), height: px(ds) });
        }
      }
      if (!b) return;
      // v6 (judge v5 shared item 1): gravity's own speech form, a heavy sign hanging on its cord
      lay.balloon = layBalloon(b, W, H, face, comp.balloon(g, face), "right", mouthOf(g), { shape: "plate" });
      // the cord: from the balloon's top up past the top of the screen; the pivot of its swing is up there
      const top = lay.balloon.y + 0.06 * H, cw = Math.max(2, H * 0.0035);
      Object.assign(cord.style, { left: px(lay.balloon.w / 2 - cw / 2), top: px(-top), width: px(cw), height: px(top + lay.balloon.h * 0.12) });
      b.balloon.style.transformOrigin = b.pop.style.transformOrigin = `${px(lay.balloon.w / 2)} ${px(-top)}`;
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      const s = Math.max(3, Math.min(W, H) * 0.007);
      const land = Math.max(1, Math.min(tl.enterMs, C - 200));
      const exitMs = E - X, at = (k) => X + exitMs * k;                         // the exit, staggered by shares of its length
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], at(0.45), Math.max(1, E - at(0.45)), offsetMs, "linear");
      // v6 (judge v5 D10: the word faded in place while all else fell): the words fall first, ahead of the balloon
      track(words, E, offsetMs, [{ t: 0, transform: "translateY(0px)" }, { t: at(0.02), transform: "translateY(0px)", easing: FALL }, { t: Math.min(E, at(0.02) + exitMs * 0.55), transform: `translateY(${px(1.1 * H)})` }, { t: E, transform: `translateY(${px(1.1 * H)})` }]);
      track(floor, E, offsetMs, [{ t: 0, transform: "translateY(0px)" }, { t: at(0.45), transform: "translateY(0px)", easing: FALL }, { t: E, transform: `translateY(${px(1.15 * H)})` }]);
      const dropOut = (n, from, dy, extra = "") => [{ t: from, transform: `translateY(0px)${extra && " rotate(0deg)"}`, easing: FALL }, { t: E, transform: `translateY(${px(dy)})${extra}` }];
      // the field and the pillar fall in together (the pillar a hair later, landing with a give); they leave last
      track(field, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-0.55 * H)})`, easing: FALL },              // v6 (judge v5: 0.2 s of map only first)
        { t: Math.max(1, land - 60), transform: "translateY(0px)" },
        ...dropOut(field, at(0.52), 1.15 * H)
      ]);
      if (far) { loopDown(far, H, E, offsetMs, 1100); loopDown(near, H, E, offsetMs, 640); }
      track(pillar, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-1.18 * H)})`, easing: FALL },
        { t: land, transform: `translateY(${px(0.016 * H)})`, easing: EASE_OUT },
        { t: land + 130, transform: "translateY(0px)" },
        ...dropOut(pillar, at(0.45), 1.2 * H)
      ]);
      anim(push, [{ transform: "scale(1.02)" }, { transform: "scale(1.12)" }], 0, E, offsetMs, "linear");
      // the figure falls out of the sky after the pillar has landed and lands ON the hit; it drops out ahead of its panel
      track(figIn, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-1.15 * H)})` },
        { t: ex.fall0, transform: `translateY(${px(-1.15 * H)})`, easing: FALL },
        { t: C, transform: "translateY(0px)" },
        ...dropOut(figIn, at(0.3), 1.25 * H)
      ]);
      const sq = Math.max(1, C + 260 - ex.fall0), sa = (t) => Math.min(1, Math.max(0, (t - ex.fall0) / sq));
      anim(figEl, [
        { offset: 0, transform: "scale(0.94, 1.08)" },
        { offset: sa(C - 1), transform: "scale(0.94, 1.08)", easing: "steps(1, end)" },
        { offset: sa(C), transform: "scale(1.1, 0.84)", easing: EASE_OUT },            // v7: a deeper landing squash
        { offset: sa(C + 120), transform: "scale(0.98, 1.03)", easing: "cubic-bezier(.4,0,.6,1)" },
        { offset: 1, transform: "scale(1, 1)" }
      ], ex.fall0, sq, offsetMs, "linear");
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(-0.008 * W)}, ${px(-0.01 * H)}) scale(1.03)` }], C, Math.max(1, X - C), offsetMs, "linear");
      // the girder falls WITH him and lands on the hit (local y is nearly the screen's: it lies almost flat), falls out with
      // its rubble after the letters have tumbled off it
      const gland = Math.max(ex.ledgeAt + 1, C);
      // v6 (judge v5 D4: weight events that change the picture): every big shock bends the girder a little further down at
      // its far end (round its root in the pillar), it bounces and stays bent
      const gy = (y, d) => `translateY(${px(y)}) rotate(${d.toFixed(2)}deg)`;
      const bigs = ex.shocks.filter((t2, j) => ex.big?.[j] && t2 + 300 < at(0.22));
      let sag = 0;
      const sk2 = [];
      bigs.forEach((t2, k) => {
        const to = (GRAVITY.sagMax * (k + 1)) / Math.max(1, bigs.length);
        sk2.push({ t: t2, transform: gy(0, sag), easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t2 + 90, transform: gy(0.006 * H, to * 1.35), easing: "cubic-bezier(.4,0,.6,1)" },
          { t: t2 + 220, transform: gy(0, to * 0.85), easing: "cubic-bezier(.4,0,.6,1)" }, { t: t2 + 330, transform: gy(0, to) });
        sag = to;
      });
      slide.style.transformOrigin = `${px(toLocalX(rib, span, P.right(rib.cy)))} 50%`;
      track(slide, E, offsetMs, [
        { t: 0, transform: gy(-1.0 * H, 0) },
        { t: ex.ledgeAt, transform: gy(-1.0 * H, 0), easing: FALL },
        { t: gland, transform: gy(0.014 * H, 0), easing: EASE_OUT },
        { t: gland + 110, transform: gy(0, 0) },
        ...sk2,
        { t: at(0.22), transform: gy(0, sag), easing: FALL },
        { t: E, transform: gy(0.85 * H, sag) }
      ]);
      // the letters: each falls from above the screen, squashes on the ledge and settles; the aftershocks' ripples run
      // through them from where the rubble hit; at the exit they tumble off one by one
      const n = chars.length, step = Math.min(18, 200 / Math.max(1, n));
      const lxOf = (i) => (geo ? geo.left + ((i + 0.5) / Math.max(1, n)) * geo.tw : 0);
      chars.forEach((c, i) => {
        const t0 = ex.letterAt[Math.min(i, ex.letterAt.length - 1)] ?? C - GRAVITY.letterFall + GRAVITY.firstLand, t1 = t0 + GRAVITY.letterFall;
        const keys = [
          { t: 0, transform: `translateY(${px(-1.15 * H)}) scale(0.9, 1.15)`, opacity: 1 },
          { t: t0, transform: `translateY(${px(-1.15 * H)}) scale(0.9, 1.15)`, opacity: 1, easing: FALL },
          { t: t1, transform: "translateY(0px) scale(1.14, 0.84)", opacity: 1, easing: BOUNCE },
          { t: t1 + 90, transform: "translateY(-0.1em) scale(0.97, 1.04)", opacity: 1, easing: "cubic-bezier(.5,0,.7,.4)" },
          { t: t1 + 170, transform: "translateY(0px) scale(1, 1)", opacity: 1 }
        ];
        const out0 = at(0.02) + i * step;
        for (const q of rubble.filter((q) => q.lx != null)) {
          const d = (Math.abs(lxOf(i) - q.lx) / (1.6 * W)) * 1000, h0 = q.t + d;
          if (h0 < t1 + 200 || h0 + 200 > out0 - 10 || keys.some((k) => Math.abs(k.t - h0) < 230 && k.hop)) continue;
        const hop = q.big ? 0.42 : 0.2 * q.amp;
          keys.push({ t: h0, transform: "translateY(0px) scale(1, 1)", opacity: 1, hop: 1 },
            { t: h0 + 80, transform: `translateY(${(-hop).toFixed(3)}em) scale(1, 1)`, opacity: 1, easing: "cubic-bezier(.5,0,.7,.4)" },
            { t: h0 + 200, transform: "translateY(0px) scale(1, 1)", opacity: 1 });
        }
        const spin = (i % 2 ? 1 : -1) * (14 + ((i * 37) % 23));
        keys.push({ t: out0, transform: "translateY(0px) scale(1, 1) rotate(0deg)", opacity: 1, easing: "cubic-bezier(.3,0,.5,1)" },
          { t: out0 + 50, transform: "translateY(-0.12em) scale(1, 1) rotate(0deg)", opacity: 1, easing: FALL },
          { t: Math.min(E, out0 + Math.max(120, exitMs * 0.45)), transform: `translateY(${px(0.4 * H)}) scale(1, 1) rotate(${spin}deg)`, opacity: 0 },
          { t: E, transform: `translateY(${px(0.4 * H)}) scale(1, 1) rotate(${spin}deg)`, opacity: 0 });
        keys.sort((a, b) => a.t - b.t);
        track(c, E, offsetMs, keys.map(({ hop, ...k }) => k));
      });
      // the plate drops onto the ledge's left end after the name, tips off at the exit
      if (kick) track(kick, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-0.9 * H)}) rotate(-6deg)` },
        { t: ex.plateAt, transform: `translateY(${px(-0.9 * H)}) rotate(-6deg)`, easing: FALL },
        { t: ex.plateLand, transform: "translateY(0px) rotate(2deg)", easing: BOUNCE },
        { t: ex.plateLand + 110, transform: "translateY(-0.12em) rotate(-1deg)", easing: "cubic-bezier(.5,0,.7,.4)" },
        { t: ex.plateLand + 210, transform: "translateY(0px) rotate(0deg)" },
        { t: at(0.12), transform: "translateY(0px) rotate(0deg)", easing: FALL },
        { t: E, transform: `translateY(${px(0.5 * H)}) rotate(-24deg)` }
      ]);
      // the rubble: out of the sky onto the ledge (accelerating), a bounce, then it lies there; a puff where it lands
      for (const q of rubble) {
        track(q.c, E, offsetMs, [
          { t: 0, transform: `translateY(${px(-1.0 * H)}) rotate(${q.rot.toFixed(1)}deg)` },
          { t: q.t - (q.big ? 340 : 260), transform: `translateY(${px(-1.0 * H)}) rotate(${q.rot.toFixed(1)}deg)`, easing: FALL },
          { t: q.t, transform: `translateY(0px) rotate(${(q.rot * 0.3).toFixed(1)}deg)`, easing: "cubic-bezier(.2,.7,.4,1)" },
          { t: q.t + 110, transform: `translateY(${px(-0.035 * H * q.amp)}) rotate(${(q.rot * 0.3 + 14).toFixed(1)}deg)`, easing: "cubic-bezier(.5,0,.8,.5)" },
          { t: q.t + 220, transform: `translateY(0px) rotate(${(q.rot * 0.3 + 18).toFixed(1)}deg)` },
          { t: E, transform: `translateY(0px) rotate(${(q.rot * 0.3 + 18).toFixed(1)}deg)` }
        ]);
        // the dust: each ball thrown out and up from the landing, slowing, shrinking to nothing
        const balls = [...q.dust.children], ms = q.big ? 620 : 460;
        balls.forEach((ball, i) => {
          const ang = Math.PI * (1.08 + (0.84 * (i + 0.5 + (q.seed - 0.5) * 0.6)) / balls.length), d = q.size * (q.big ? 1.25 : 0.95) * (0.75 + 0.5 * (((i * 7 + q.seed * 10) % 3) / 3));
          const dx = Math.cos(ang) * d, dy = Math.sin(ang) * d * 0.8;
          anim(ball, [{ transform: "translate(0px, 0px) scale(0.35)", opacity: 1 }, { transform: `translate(${px(dx * 0.7)}, ${px(dy * 0.7)}) scale(1)`, opacity: 1, offset: 0.35 },
            { transform: `translate(${px(dx)}, ${px(dy - q.size * 0.15)}) scale(0.15)`, opacity: 1, offset: 0.97 }, { transform: `translate(${px(dx)}, ${px(dy)}) scale(0.1)`, opacity: 0 }], q.t, ms + i * 25, offsetMs, "cubic-bezier(.15,.75,.35,1)");
        });
      }
      // v7: the grit. The lead pebbles fall through the frame between the pillar's landing and his (ahead of him, off the
      // bottom); his shadow grows from a speck to his width as he falls, darkest the instant he lands, then lifts off
      const lead = grit.filter((q) => q.kind === "lead"), win = Math.max(160, C - 140 - land);
      lead.forEach((q, i) => {
        const t0 = land - 120 + (win * i) / Math.max(1, lead.length), ms = 380 + 120 * ((i * 5) % 3);
        Object.assign(q.el.style, { left: px(q.x - q.size / 2), top: px(-q.size * 2) });
        once(q.el, [{ transform: "translateY(0px) rotate(0deg)" }, { transform: `translateY(${px(1.12 * H)}) rotate(${q.rot.toFixed(0)}deg)` }], t0, ms, offsetMs, FALL);
      });
      for (const q of grit.filter((q) => q.kind === "trickle")) {
        const ms = 300 + q.size * 9, y = H * 0.995 - q.size * 0.7;
        Object.assign(q.el.style, { left: px(q.x - q.size / 2), top: px(y) });
        track(q.el, E, offsetMs, [
          { t: 0, transform: `translateY(${px(-y - q.size * 2)}) rotate(0deg)` },
          { t: q.t - ms, transform: `translateY(${px(-y - q.size * 2)}) rotate(0deg)`, easing: FALL },
          { t: q.t, transform: `translateY(0px) rotate(${q.rot.toFixed(0)}deg)`, easing: "cubic-bezier(.2,.7,.4,1)" },
          { t: q.t + 90, transform: `translateY(${px(-q.size * 0.8)}) rotate(${(q.rot * 1.15).toFixed(0)}deg)`, easing: "cubic-bezier(.5,0,.8,.5)" },
          { t: q.t + 170, transform: `translateY(0px) rotate(${(q.rot * 1.25).toFixed(0)}deg)` },
          { t: E, transform: `translateY(0px) rotate(${(q.rot * 1.25).toFixed(0)}deg)` }
        ]);
      }
      if (shadow) track(shadow, E, offsetMs, [
        { t: 0, transform: "scale(0.15, 0.3)", opacity: 0 },
        { t: Math.max(1, ex.fall0 - 260), transform: "scale(0.15, 0.3)", opacity: 0, easing: "cubic-bezier(.5,0,.9,.6)" },
        { t: C, transform: "scale(1.15, 1)", opacity: 0.85, easing: EASE_OUT },
        { t: C + 420, transform: "scale(1, 1)", opacity: 0.45 },
        { t: E, transform: "scale(1, 1)", opacity: 0.45 }
      ]);
      // the figure gives under a big rock's landing (a squash from his feet, then he straightens)
      // v6 (judge v5 shared item 4: the figure barely acted): he gives on EVERY shock (by its force), a big one bends him
      ex.shocks.forEach((t, j) => {
        if (t < C + 400 || t + 360 > X) return;
        // v7 (judge v6: the squash on the shocks was not visible at table size): about twice as deep, and he sways on it
        const k = (ex.big?.[j] ? 1.4 : 0.6 * (ex.amps[j] ?? 0.7)) * 1.9;
        const sw = (j % 2 ? 1 : -1) * 0.9 * k;
        once(figEl, [{ transform: "scale(1, 1) rotate(0deg)" }, { transform: `scale(${(1 + 0.03 * k).toFixed(4)}, ${(1 - 0.045 * k).toFixed(4)}) rotate(${sw.toFixed(2)}deg)`, offset: 0.22 },
          { transform: `scale(${(1 - 0.008 * k).toFixed(4)}, ${(1 + 0.014 * k).toFixed(4)}) rotate(${(-sw * 0.45).toFixed(2)}deg)`, offset: 0.55 }, { transform: "scale(1, 1) rotate(0deg)" }], t, 460, offsetMs, "cubic-bezier(.3,0,.4,1)");
      });
      // the balloon: drops on its cord, swings to rest (a damped swing round the pivot above the screen), every aftershock
      // swings it again (smaller each time); the cord snaps at the exit and it falls
      if (b) {
        const a0 = ex.balloonAt, up = `translateY(${px(-0.75 * H)})`;
        const bk = [
          { t: 0, transform: `${up} rotate(0deg)`, opacity: 1 },
          { t: a0, transform: `${up} rotate(0deg)`, opacity: 1, easing: FALL },
          { t: a0 + 240, transform: "translateY(0px) rotate(0deg)", opacity: 1, easing: "cubic-bezier(.3,0,.5,1)" },
          { t: a0 + 330, transform: `translateY(${px(0.012 * H)}) rotate(2.4deg)`, opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: a0 + 560, transform: "translateY(0px) rotate(-1.6deg)", opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: a0 + 780, transform: "translateY(0px) rotate(0.8deg)", opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: a0 + 980, transform: "translateY(0px) rotate(0deg)", opacity: 1 }
        ];
        ex.shocks.forEach((t, j) => {
          if (t < a0 + 1000 || t + 700 > X) return;
          const a = 2.2 * (ex.amps[j] ?? 0.5);
          bk.push({ t, transform: "translateY(0px) rotate(0deg)", opacity: 1, easing: "cubic-bezier(.3,0,.5,1)" },
            { t: t + 160, transform: `translateY(0px) rotate(${a.toFixed(2)}deg)`, opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
            { t: t + 400, transform: `translateY(0px) rotate(${(-a * 0.6).toFixed(2)}deg)`, opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
            { t: t + 650, transform: "translateY(0px) rotate(0deg)", opacity: 1 });
        });
        const f0 = Math.max(a0 + 981, at(0.2));                                      // v6: after the words have fallen (judge v5 D10)
        bk.push({ t: f0, transform: "translateY(0px) rotate(0deg)", opacity: 1, easing: FALL },
          // v7 (judge v6: it faded to a grey ghost while all else fell): it FALLS whole, out of the bottom
          { t: Math.min(E, f0 + Math.max(100, exitMs * 0.5)), transform: `translateY(${px(1.15 * H)}) rotate(-11deg)`, opacity: 1 },
          { t: E, transform: `translateY(${px(1.15 * H)}) rotate(-11deg)`, opacity: 1 });
        track(b.balloon, E, offsetMs, bk);
        // between the shocks it never hangs still: a slow sway on the cord (the pop layer, round the same pivot)
        const sw0 = a0 + 1000, swN = Math.floor((X - 40 - sw0) / 900);
        if (swN >= 1) waapi(b.pop, [{ transform: "rotate(-0.7deg)" }, { transform: "rotate(0.7deg)" }], { duration: 900, delay: sw0, iterations: swN, direction: "alternate", easing: "cubic-bezier(.45,0,.55,1)" }, offsetMs);
        once(cord, [{ transform: "scaleY(1)" }, { transform: "scaleY(0)" }], at(0.02), Math.max(60, exitMs * 0.2), offsetMs, "cubic-bezier(.3,0,.5,1)");
        anim(cord, [{ opacity: 1 }, { opacity: 0 }], at(0.02) + Math.max(60, exitMs * 0.2) - 10, 10, offsetMs, "linear");
      }
      // the stage: a jolt at every landing (the pillar, the figure: the hit) and at every aftershock, by its force
      const jolt = (t, k, ms) => [
        { t, transform: "translate(0px, 0px)", easing: "linear" },
        { t: t + ms * 0.22, transform: `translate(0px, ${px(s * 1.6 * k)})`, easing: "linear" },
        { t: t + ms * 0.5, transform: `translate(${px(-s * 0.5 * k)}, ${px(-s * 0.8 * k)})`, easing: "linear" },
        { t: t + ms * 0.75, transform: `translate(${px(s * 0.3 * k)}, ${px(s * 0.3 * k)})`, easing: "linear" },
        { t: t + ms, transform: "translate(0px, 0px)", easing: "linear" }
      ];
      const sk = [{ t: 0, transform: "translate(0px, 0px)" }, ...jolt(land, 0.7, 170), ...jolt(C, 1, 260)];
      ex.shocks.forEach((t, j) => sk.push(...jolt(t, (ex.big?.[j] ? 1.6 : 1.1) * (ex.amps[j] ?? 0.5), ex.big?.[j] ? 300 : 230)));
      sk.push({ t: E, transform: "translate(0px, 0px)" });
      track(stage, E, offsetMs, sk.sort((a, b) => a.t - b.t));
      // the camera: a slow tilt up the figure (the content sinks), longer intros a little further
      const k = lengthShare("intro", E), cs = 1.02 + 0.025 * k;
      cam.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
      track(cam, E, offsetMs, [
        { t: 0, transform: "translate(0px, 0px) scale(1)" },
        { t: C, transform: "translate(0px, 0px) scale(1)", easing: "cubic-bezier(.4,0,.6,1)" },
        { t: X, transform: `translate(${px(0.005 * W)}, ${px(0.02 * H)}) scale(${cs.toFixed(4)})` },
        { t: E, transform: `translate(${px(0.005 * W)}, ${px(0.02 * H)}) scale(${cs.toFixed(4)})` }
      ]);
    }
    return lay;
  }
};
