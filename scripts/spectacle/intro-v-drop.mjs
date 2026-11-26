// Intro variant "drop" v5: GRAVITY (dev/intro-variants-v5.md; v3: dev/intro-variants-v3.md; score: intro-score.mjs
// dropScore). Things fall and LAND, one after another, and the hold is the settling. v5 mirrors the v3 picture (judge v4: it
// settled into cut-in's): a tall panel (a pillar leaning LEFT) falls onto the left half while the right fills with the
// variant's own dark field (falling streaks the whole show); the character falls out of the sky into the pillar and lands
// on the hit together with a black steel GIRDER jutting from the pillar into the field (lower right); the NAME rains onto
// the girder letter by letter at once (yellow on the steel; each falls, squashes, settles: read left to right, never
// turned), the title plate drops on its left end, the balloon drops on a cord right after the hit and swings to rest. The
// hold: AFTERSHOCKS (the score's `shocks` / `amps` / `big`, the gaps capped: it keeps settling to the end). v8 (owner on
// v7: no pebbles, nothing unrelated on the far side): every aftershock is HIS landing going on: a flat shock ring runs
// out round his legs, dust is thrown off his feet, he gives, the stage jolts, a ripple runs from the girder's root in his
// pillar out along the name, a big one bends the girder, the balloon swings on its cord; the sound words (rumble / thud)
// break out of his pillar's edge beside him with a puff and are thrown into the field. The streaks are his fall's speed
// lines and stop when he lands. The exit is the floor giving way: the cord snaps, the letters tumble off one by one, the
// plate, the words, the ledge, the figure, then the pillar and the field drop out of the bottom (the figure always ahead
// of its panel: no cut edge, judge D11).
// Motion, one track per layer: dim = opacity; field / pillar = the fall in and the fall out; streaks = a loop each + fade;
// figIn = the figure's fall in and out; figEl = the landing squash; drift = a slow push; slide = the ledge's fall in and
// out; letters = a track each (fall, squash, the ripples, the tumble); plate = its own fall; balloon = the drop, the
// swings, the fall; cord = the snap; rings / dust = one shot each; stage = the jolts (landings and shocks); cam = a slow
// tilt up the figure.
import { lengthShare } from "./vs-layout.mjs";
import { wordDrift, GRAVITY } from "./intro-score.mjs";
import { el, svgEl, px, poly, anim, track, once, EASE_OUT, edgeSvg, edgeWidth, smearEdge, smearPlay, ribbonEls, ribbonSpan, ribbonBw, layRibbon, INK,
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
/** A deterministic random for a show (every seat draws the same streaks and dust). */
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
    // v8 (judge v7 D6 + shared: the cracks + fade read as a star burst): the flat landing ring at his feet, twice (it
    // runs out along the ground; the DOM floor rings carry it on through the hold); no star. The ring is drop's own now
    // (smash's pulse ring is its own DOM ring)
    frames: [{ type: "ring", ticks: 2 }, { type: "ring", ticks: 3 }] }),
  // v5 (judge v4 shared item 4): the sound words are stone; v8: they break OUT of his panel's edge (grow out of it, thrown
  // into the field), rattle and fall away
  wordLook: Object.freeze({ id: "drop", colors: ["#ffc58a", "#f07a35", "#a8401a"], in: "grow", holdKind: "rattle", out: "fall", rotation: (i) => (i % 2 ? 3 : -3), size: 1.05 }),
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
    // v8 (owner: «the edges ... are simply cut off ... it looks like a plain sheet of paper»): the field's and the pillar's
    // bottoms are smeared down as they fall in (the teeth stretch with the fall and snap back into the edge as they land),
    // their tops are dragged up out of them as they fall away at the exit
    const lw = Math.max(3, gEdge * 0.45);
    const sm = reduced ? null : {
      fieldIn: smearEdge([comp.field(H + pad), H + pad], [W + pad, H + pad], [0, 1], { reach: 0.2 * H, n: 9, inset: 2, seed: 11, fill: pal.dark, dash: pal.ray, line: lw }),
      fieldOut: smearEdge([comp.field(-pad), -pad], [W + pad, -pad], [0, -1], { reach: 0.24 * H, n: 9, inset: 2, seed: 13, fill: pal.dark, dash: pal.ray, line: lw }),
      pillIn: smearEdge([P.left(H + pad), H + pad], [P.right(H + pad), H + pad], [0, 1], { reach: 0.22 * H, n: 6, inset: 2, seed: 17, fill: pal.base, line: lw }),
      pillOut: smearEdge([P.left(-pad), -pad], [P.right(-pad), -pad], [0, -1], { reach: 0.26 * H, n: 6, inset: 2, seed: 19, fill: pal.base, line: lw })
    };
    if (sm) { field.append(sm.fieldIn, sm.fieldOut); pillar.append(sm.pillIn, sm.pillOut); }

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

    // v8 (the owner on v7: «Remove the falling pebbles completely. They are weird: the figure is on one side, the stones on
    // the other, completely unrelated. This board needs fixing.»): no rocks, no grit, nothing falls out of the sky any more
    // but him, his girder, his name and his balloon. Every aftershock is HIS LANDING going on: a shock ring runs out along
    // the ground round his legs (behind him), dust is thrown off his feet, he gives, the stage jolts, a ripple runs from the
    // girder's root (in his pillar) out along his name; each sound word BREAKS OUT of his panel's edge beside him with a
    // puff of dust and is thrown into the field. His landing shadow stays.
    const dustOf = (n) => { const d = el("div", "mth-in-dust"); for (let i = 0; i < n; i++) d.append(el("i", "mth-in-dball")); return d; };
    const feetX = g.x + g.w / 2, feetY = Math.min(0.975 * H, g.y + g.h);
    const ground = comp.hit(g);                                                  // where he hit (the impact's anchor: his legs)
    const shadow = reduced ? null : el("div", "mth-in-landshadow");
    if (shadow) {
      const sw = Math.max(g.w * 0.62, 0.12 * W), sh = sw * 0.2;
      Object.assign(shadow.style, { left: px(feetX - sw / 2), top: px(feetY - sh * 0.6), width: px(sw), height: px(sh) });
      clip.append(shadow);
    }
    // the ground rings (two, taking turns), under the figure: a flat ellipse round his legs
    const ringW = Math.max(0.3 * W, g.w * 1.1), ringH = ringW * 0.16;
    const rings = reduced || !ex.shocks.length ? [] : [0, 1].map(() => {
      const s = svgEl("svg", { class: "mth-in-floorring", viewBox: "-100 -100 200 200", preserveAspectRatio: "none" });
      s.append(svgEl("ellipse", { cx: "0", cy: "0", rx: "92", ry: "80", fill: "none", stroke: INK, "stroke-width": "13", "vector-effect": "non-scaling-stroke" }),
        svgEl("ellipse", { cx: "0", cy: "0", rx: "92", ry: "80", fill: "none", stroke: pal.secLit, "stroke-width": "6", "vector-effect": "non-scaling-stroke" }));
      Object.assign(s.style, { left: px(ground.x - ringW / 2), top: px(ground.y - ringH / 2), width: px(ringW), height: px(ringH) });
      return s;
    });
    pillar.append(...rings);                                                    // over his panel, under him (he is on the stage)
    // dust off his feet on every shock (over his legs, under the girder)
    const feetDust = reduced ? [] : ex.shocks.map((t, j) => {
      const big = !!ex.big?.[j], d = dustOf(big ? 8 : 6), ds = H * (big ? 0.2 : 0.15);
      Object.assign(d.style, { left: px(ground.x - ds / 2), top: px(ground.y + 0.06 * H - ds / 2), width: px(ds), height: px(ds) });
      floor.append(d);
      return { t, d, big, amp: big ? 1 : ex.amps[j] ?? 0.7, size: ds * 0.42 };
    });
    // the breach in his panel's edge the words come out of (with the dust of each break-out)
    const breach = { x: P.right(0.6 * H), y: 0.6 * H };
    const wordDust = reduced ? [] : ex.menace.map((t) => {
      const d = dustOf(6), ds = H * 0.14;
      Object.assign(d.style, { left: px(breach.x - ds / 2), top: px(breach.y - ds / 2), width: px(ds), height: px(ds) });
      words.append(d);
      return { t, d, size: ds * 0.42 };
    });

    const face = g.face ?? g.head;
    const bw = ribbonBw(H);
    // v8: the words stand near his panel's edge (by him, never across the field) and break out of it
    const lay = { words: { zones: [comp.menace(g)], parents: [words], near: { x: comp.field(0.5 * H) + 0.1 * W, y: 0.52 * H },
      motion: (i, rest, at) => driftAt(rest, at, (u) => wordDrift("drop", u, { W, H, from: { dx: breach.x - rest.x, dy: breach.y - rest.y } })) } };
    let geo = null;                                                             // the ledge's local geometry (for the ripples)
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      const toLocal = (sx) => span / 2 + (sx - rib.cx) / rib.cos;
      const a = Math.min(P.right(0.8 * H) + 0.03 * W, 0.8 * W), z = 0.965 * W;
      geo = { rh: t.rh, size: t.size, left: t.left, tw: t.titleBox.w / rib.cos, toLocal, a, z, root: toLocal(P.right(rib.cy)) };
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
    // v8 (owner: the strips moved as bare cuts): the girder's underside smears down as it falls in, its top is dragged up
    // out of it as it falls away
    const gsm = reduced ? null : {
      in: smearEdge([0, geo.rh], [span, geo.rh], [0, 1], { reach: 0.12 * H, n: 16, inset: 2, seed: 53, fill: "#23262f", dash: pal.ray, line: lw }),
      out: smearEdge([0, 0], [span, 0], [0, -1], { reach: 0.14 * H, n: 16, inset: 2, seed: 59, fill: "#23262f", dash: pal.ray, line: lw })
    };
    if (gsm) slide.prepend(gsm.in, gsm.out);

    if (!reduced) {
      const s = Math.max(3, Math.min(W, H) * 0.007);
      const land = Math.max(1, Math.min(tl.enterMs, C - 200));
      const exitMs = E - X, at = (k) => X + exitMs * k;                         // the exit, staggered by shares of its length
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 200, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], at(0.45), Math.max(1, E - at(0.45)), offsetMs, "linear");
      // v6 (judge v5 D10: the word faded in place while all else fell): the words fall first, ahead of the balloon
      // v8 (judge v7 D7: the falling word crossed the name): the words drop away with the girder (same start, faster), so
      // they never pass over the name that is still lying on it
      track(words, E, offsetMs, [{ t: 0, transform: "translateY(0px)" }, { t: at(0.22), transform: "translateY(0px)", easing: FALL }, { t: Math.min(E, at(0.22) + exitMs * 0.5), transform: `translateY(${px(1.1 * H)})` }, { t: E, transform: `translateY(${px(1.1 * H)})` }]);
      track(floor, E, offsetMs, [{ t: 0, transform: "translateY(0px)" }, { t: at(0.45), transform: "translateY(0px)", easing: FALL }, { t: E, transform: `translateY(${px(1.15 * H)})` }]);
      const dropOut = (n, from, dy, extra = "") => [{ t: from, transform: `translateY(0px)${extra && " rotate(0deg)"}`, easing: FALL }, { t: E, transform: `translateY(${px(dy)})${extra}` }];
      // the field and the pillar fall in together (the pillar a hair later, landing with a give); they leave last
      track(field, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-0.55 * H)})`, easing: FALL },              // v6 (judge v5: 0.2 s of map only first)
        { t: Math.max(1, land - 60), transform: "translateY(0px)" },
        ...dropOut(field, at(0.52), 1.15 * H)
      ]);
      // v8: the streaks are the speed lines of HIS fall: they run while he falls and are gone just after he lands
      if (sm) {
        smearPlay(sm.fieldIn, 0, Math.min(E - 1, land + 60), offsetMs, "lead", land - 60);
        smearPlay(sm.pillIn, 0, Math.min(E - 1, land + 130), offsetMs, "lead", land);
        smearPlay(sm.fieldOut, at(0.52), E - 1, offsetMs, "trail");
        smearPlay(sm.pillOut, at(0.45), E - 1, offsetMs, "trail");
        smearPlay(gsm.in, ex.ledgeAt, Math.min(E - 1, Math.max(ex.ledgeAt + 1, C) + 110), offsetMs, "lead", Math.max(ex.ledgeAt + 1, C));
        smearPlay(gsm.out, at(0.22), E - 1, offsetMs, "trail");
      }
      if (far) {
        loopDown(far, H, E, offsetMs, 1100); loopDown(near, H, E, offsetMs, 640);
        for (const [n, o] of [[far, 0.6], [near, 0.75]]) anim(n, [{ opacity: o }, { opacity: 0 }], C + 40, 280, offsetMs, "cubic-bezier(.3,0,.6,1)");
      }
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
      // after the letters have tumbled off it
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
      // the letters: each falls from above the screen, squashes on the ledge and settles; every aftershock runs as a ripple
      // through them from the girder's root in his pillar outward (v8: from him, not from a rock); at the exit they tumble off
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
        ex.shocks.forEach((st, j) => {
          const big = !!ex.big?.[j], amp = big ? 1 : ex.amps[j] ?? 0.7;
          const d = (Math.max(0, lxOf(i) - (geo?.root ?? 0)) / (1.6 * W)) * 1000, h0 = st + 30 + d;
          if (h0 < t1 + 200 || h0 + 200 > out0 - 10 || keys.some((k) => Math.abs(k.t - h0) < 230 && k.hop)) return;
          const hop = big ? 0.42 : 0.24 * amp;
          keys.push({ t: h0, transform: "translateY(0px) scale(1, 1)", opacity: 1, hop: 1 },
            { t: h0 + 80, transform: `translateY(${(-hop).toFixed(3)}em) scale(1, 1)`, opacity: 1, easing: "cubic-bezier(.5,0,.7,.4)" },
            { t: h0 + 200, transform: "translateY(0px) scale(1, 1)", opacity: 1 });
        });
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
      // v8: every aftershock from HIM: the ground ring runs out round his legs (two rings taking turns), dust off his feet
      ex.shocks.forEach((t, j) => {
        if (!rings.length || t + 120 > X) return;
        const big = !!ex.big?.[j], amp = big ? 1 : ex.amps[j] ?? 0.7, ring = rings[j % 2];
        const ms = big ? 560 : 440, s0 = 0.25, s1 = (big ? 1.25 : 0.85) * (0.75 + 0.25 * amp);
        once(ring, [{ transform: `scale(${s0})`, opacity: 1 }, { transform: `scale(${(s1 * 0.8).toFixed(3)})`, opacity: 1, offset: 0.55 },
          { transform: `scale(${s1.toFixed(3)})`, opacity: 0 }], t, ms, offsetMs, "cubic-bezier(.15,.7,.35,1)");
      });
      // dust balls thrown off his feet along the ground (out to both sides, low)
      const throwDust = (q, t, spread, lift, ms) => [...q.d.children].forEach((ball, i, all) => {
        const side = i % 2 ? 1 : -1, f = 0.55 + 0.45 * (((i * 7) % all.length) / all.length);
        const dx = side * q.size * spread * f, dy = -q.size * lift * (0.4 + (0.6 * ((i * 3) % 4)) / 4);
        anim(ball, [{ transform: "translate(0px, 0px) scale(0.35)", opacity: 1 }, { transform: `translate(${px(dx * 0.7)}, ${px(dy * 0.7)}) scale(1)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${px(dx)}, ${px(dy - q.size * 0.15)}) scale(0.15)`, opacity: 1, offset: 0.97 }, { transform: `translate(${px(dx)}, ${px(dy)}) scale(0.1)`, opacity: 0 }], t, ms + i * 25, offsetMs, "cubic-bezier(.15,.75,.35,1)");
      });
      for (const q of feetDust) if (q.t + 200 < X) throwDust(q, q.t, q.big ? 3.4 : 2.6, q.big ? 1.1 : 0.7, q.big ? 620 : 480);
      // the break-out puff of each word: thrown INTO the field (to the right), where the word comes from
      for (const q of wordDust) [...q.d.children].forEach((ball, i, all) => {
        const ang = -Math.PI * 0.42 + (Math.PI * 0.84 * (i + 0.5)) / all.length, dd = q.size * (1.6 + (0.6 * ((i * 5) % 3)) / 3);
        anim(ball, [{ transform: "translate(0px, 0px) scale(0.4)", opacity: 1 }, { transform: `translate(${px(Math.cos(ang) * dd * 0.7)}, ${px(Math.sin(ang) * dd * 0.7)}) scale(1)`, opacity: 1, offset: 0.35 },
          { transform: `translate(${px(Math.cos(ang) * dd)}, ${px(Math.sin(ang) * dd)}) scale(0.12)`, opacity: 0 }], q.t + 20, 420 + i * 20, offsetMs, "cubic-bezier(.15,.75,.35,1)");
      });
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
