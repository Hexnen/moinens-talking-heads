// Intro variant "drop" v10: a CENTRED, HEAVY DROP (dev/intro-variants-v10.md; critique dev/intro-critique-impeccable.md
// Part B drop; the owner 2026-11-27 item 3: redesign as a centred drop with weight, not retired). v3-v8 turned gravity into
// props (a pillar, a girder, letter rain, floor rings, dust balls, falling rocks); v10 puts the weight in the TIMING:
// - the panel falls in over the whole window (full bleed: no pillar, no empty field), its lower edge smeared by the fall;
// - he drops into the middle of it on one long ease-in fall, the NAME falls with him onto the same floor, and both land on
//   the hit: contact (a squash), the hit-stop (held still under the shared impact frames: slam, his shadow frame, lines),
//   a two-frame camera jolt on the release, an overshoot, the settle;
// - the floor is an ink slab across the whole width; the name is lettered on it, full width and big; ink dust is thrown
//   along the floor from his feet once, on the release;
// - the hold is the weight settling: a slow camera push, his weight shifting (score `shocks`: at most one every two
//   seconds), the sound words on the shifts; the balloon pops beside his head after the hit;
// - the exit is shorter than the entrance: he and his name drop through the floor, the panel after them.
// Motion, one track per layer: dim = opacity; pan / floor = the fall in and out (same keys); figIn = his fall in and out;
// hitEl = his stretch in the fall, the contact, the shifts; drift = a slow sink; title = its fall and contact; plate = a
// stamp; dust = one throw; balloon = the pop and the exit; stage = the jolt; cam = one slow push.
import { lengthShare } from "./vs-layout.mjs";
import { el, svgEl, px, anim, animAfter, track, once, EASE_OUT, EASE_IN, smearEdge, smearPlay, ribbonEls, ribbonSpan, ribbonBw, layRibbon, PAPER,
  balloonEls, layBalloon, onFonts, figureCanvas, figureLayers, figureFx, contactKeys, impactAlong, HITSTOP, glideKeys, breathKeys, surfaceCanvas, panelSpec, mouthOf, layerEl } from "./intro-kit.mjs";

const FALL = "cubic-bezier(.55,0,.9,.45)";   // accelerating: a fall, not a slide
const OUT = "cubic-bezier(.6,0,.95,.5)";     // the drop through the floor: faster still

/** v11: the dust kicked along the floor from his feet, drawn as DRY-BRUSH STREAKS (critique A1 option 2; v10's two
 *  filled plumes read as blue ovals, blobs, not dust): per side `n` tapered strokes in one svg of w x h centred on the
 *  contact, each from near his feet outward, irregular in length (1x to 3.5x) and height, rising a little as it leaves,
 *  tapered to a hairline, no fill shape and no keyline. Seeded (every seat draws the same). Pure geometry: -> [path d]. */
export function dustStrokes(w, h, seed = "", n = 5) {
  let k = 2166136261;
  for (const c of String(seed)) k = Math.imul(k ^ c.charCodeAt(0), 16777619);
  const r = () => { k = Math.imul(k ^ (k >>> 15), 2246822507); k = Math.imul(k ^ (k >>> 13), 3266489909); k ^= k >>> 16; return (k >>> 0) / 4294967296; };
  const cx = w / 2, floor = h * 0.94, out = [], f = (v) => v.toFixed(1);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) {
    const y0 = floor - h * (0.04 + 0.5 * (i / Math.max(1, n - 1)) ** 1.3 * (0.75 + 0.25 * r()));    // low strokes first, a few higher
    const x0 = cx + s * w * (0.035 + 0.03 * r()), len = (w / 2 - Math.abs(x0 - cx)) * (0.28 + 0.72 * r());
    const x1 = x0 + s * len, y1 = Math.max(h * 0.03, y0 - len * (0.05 + 0.12 * r()));            // rising a little outward
    const th = h * (0.025 + 0.035 * r()) * (1 - 0.45 * (i / n));                                   // the root's thickness
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 - th * 0.35;
    out.push(`M ${f(x0)} ${f(y0 - th / 2)} Q ${f(mx)} ${f(my - th * 0.4)} ${f(x1)} ${f(y1)} Q ${f(mx)} ${f(my + th * 0.6)} ${f(x0)} ${f(y0 + th / 2)} Z`);
  }
  return out;
}

export const dropIn = {
  id: "drop",
  dupDir: -1,
  letters: false,
  // v10 (critique A3, owner 2026-11-27 item 4): the shared grammar (slam, his shadow frame, lines), the blow travelling down
  impact: impactAlong(90),
  // the sound words are stone: slammed in, rattling, falling away (v10: no break-out of a pillar any more)
  wordLook: Object.freeze({ id: "drop", colors: ["#ffc58a", "#f07a35", "#a8401a"], in: "grow", holdKind: "rattle", out: "fall", rotation: (i) => (i % 2 ? 3 : -3), size: 1.05 }),
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const pad = 60, lw = Math.max(3, Math.min(W, H) * 0.0055);

    // the panel: the whole window (the fall's bands, the halftone), its lower edge smeared while it falls in and its upper
    // edge dragged out of it as it falls away
    const pan = el("div", "mth-in-panel"), push = el("div", "mth-in-push"), bg = el("div", "mth-in-bg");
    push.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    const ps = panelSpec(W, H, pal, comp, g);
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    push.append(bg); pan.append(push);
    const sm = reduced ? null : {
      in: smearEdge([-pad, H], [W + pad, H], [0, 1], { reach: 0.22 * H, inset: 2, fill: pal.base, line: lw }),
      out: smearEdge([-pad, 0], [W + pad, 0], [0, -1], { reach: 0.26 * H, inset: 2, fill: pal.base, line: lw })
    };
    if (sm) pan.append(sm.in, sm.out);
    stage.append(pan);

    // the figure: in the middle, falling in; a full-frame portrait stays in the panel (it falls with it)
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), drift = el("div", "mth-in-drift"), shift = el("div", "mth-in-drift"), hitEl = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    figEl.append(...figureLayers(fig)); hitEl.append(figEl); shift.append(hitEl); drift.append(shift); figIn.append(drift);
    const floorY = comp.floorY * H, feet = { x: g.x + g.w / 2, y: Math.min(floorY, g.y + g.h) };
    hitEl.style.transformOrigin = shift.style.transformOrigin = drift.style.transformOrigin = `${px(feet.x)} ${px(floorY)}`;
    const ffx = reduced ? null : figureFx(figEl, fig, pal, g);
    stage.append(figIn);

    // the floor: an ink slab across the whole width (the ribbon, flat), the name lettered on it; it comes with the panel
    const floor = el("div", "mth-in-floor");
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, titleEl, kick } = els;
    ribbon.classList.add("is-floor");
    titleEl.style.transformOrigin = "50% 100%";
    floor.append(ribbon);
    // the dust: thrown along the floor from his feet, once
    const dw = Math.max(0.5 * W, g.w * 1.6), dh = 0.16 * H;
    const dust = reduced ? null : svgEl("svg", { class: "mth-in-inkdust", width: dw.toFixed(0), height: dh.toFixed(0), viewBox: `0 0 ${dw.toFixed(0)} ${dh.toFixed(0)}` });
    if (dust) {
      // v11: paper streaks (the panel is the character's mid/dark colour, the slab under them ink)
      dust.append(svgEl("path", { d: dustStrokes(dw, dh, `dust:${S.seed}`).join(" "), fill: PAPER }));
      Object.assign(dust.style, { left: px(feet.x - dw / 2), top: px(floorY - dh * 0.94), transformOrigin: `50% 94%` });
      floor.append(dust);
    }
    stage.append(floor);
    const words = layerEl();
    stage.append(words);
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) stage.append(b.balloon);

    const face = g.face ?? g.head;
    const bw = ribbonBw(H);
    const lay = { words: { zones: [comp.menace(g)], parents: [words] } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      els.face.style.bottom = px(-H);                                         // the slab runs on to the bottom of the window
      if (!b) return;
      const r = comp.balloon(g, face);
      lay.balloon = layBalloon(b, W, H, face, r, r.side, mouthOf(g));
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (!reduced) {
      const s = Math.max(3, Math.min(W, H) * 0.008);
      const land = Math.max(1, Math.min(tl.enterMs, C - GRAVITY_GAP));
      const exitMs = E - X, at = (k) => X + exitMs * k;
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 160, offsetMs, "linear");
      animAfter(dim, [{ opacity: 1 }, { opacity: 0 }], at(0.5), Math.max(1, E - at(0.5)), offsetMs, "linear");
      // the panel and its floor: fall in together and land with a small give; at the exit they drop out after him
      const panKeys = [
        { t: 0, transform: `translateY(${px(-1.08 * H)})`, easing: FALL },
        { t: land, transform: `translateY(${px(0.012 * H)})`, easing: EASE_OUT },
        { t: land + 120, transform: "translateY(0px)" },
        { t: at(0.3), transform: "translateY(0px)", easing: OUT },
        { t: E, transform: `translateY(${px(1.12 * H)})` }
      ];
      track(pan, E, offsetMs, panKeys);
      track(floor, E, offsetMs, panKeys);
      if (sm) { smearPlay(sm.in, 0, Math.min(E - 1, land + 90), offsetMs, "lead", Math.max(2, land - 40)); smearPlay(sm.out, at(0.3), E - 1, offsetMs, "trail"); }
      // v11 (critique A7, the moving hold): ONE camera move from the settle to the exit with the planes at their own rates:
      // the camera arcs round him toward the balloon's side (dir), so the far panel slides with it, he stays planted on the
      // floor (breathing), the near plane (the sound words) slides against it; the push goes on under all of it
      const hold0 = C + HITSTOP + 200, dir = lay.balloon && lay.balloon.x + lay.balloon.w / 2 < g.head.x ? -1 : 1;
      // (it2: the first amounts did not read; the slide is kept inside the panel's overscan at the side it uncovers)
      const bx = Math.min(0.04 * W, 0.8 * 0.12 * (dir > 0 ? g.head.x : W - g.head.x)), by = Math.min(0.012 * H, 0.8 * 0.12 * (H - g.head.y));
      const bgAt = (u) => `translate(${px(dir * bx * u)}, ${px(-by * u)}) scale(${(1.05 + 0.07 * u).toFixed(4)})`;
      track(push, E, offsetMs, [{ t: 0, transform: "translate(0px, 0px) scale(1.02)", easing: "linear" }, ...glideKeys(hold0, X, bgAt), { t: E, transform: bgAt(1) }]);
      // his fall: one long ease-in from above the window onto the floor at the hit; through the floor first at the exit
      track(figIn, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-1.25 * H)})` },
        { t: ex.fall0, transform: `translateY(${px(-1.25 * H)})`, easing: FALL },
        { t: C, transform: "translateY(0px)" },
        { t: X, transform: "translateY(0px)", easing: OUT },
        { t: at(0.75), transform: `translateY(${px(1.2 * H)})` },
        { t: E, transform: `translateY(${px(1.2 * H)})` }
      ]);
      // stretched by the fall, the contact (squash, the hit-stop, the overshoot, the settle), then his weight shifting
      const hk = [{ t: 0, transform: "scale(0.94, 1.08)" }, { t: Math.max(1, C - 1), transform: "scale(0.94, 1.08)", easing: "steps(1, end)" },
        ...contactKeys(C, { squash: [1.14, 0.84], over: [0.96, 1.05], settle: 340 })];
      hk.push({ t: E, transform: "scale(1, 1)" });
      track(hitEl, E, offsetMs, hk);
      // his weight shifting in the hold (a give from the feet and a lean, one every two seconds at most)
      ex.shocks.forEach((t, j) => {
        if (t < C + HITSTOP + 500 || t + 560 > X) return;
        const k = (ex.big?.[j] ? 1 : 0.7) * (ex.amps[j] ?? 0.8), r = (j % 2 ? 1 : -1) * 0.8 * k;
        once(shift, [{ transform: "scale(1, 1) rotate(0deg)" }, { transform: `scale(${(1 + 0.035 * k).toFixed(4)}, ${(1 - 0.05 * k).toFixed(4)}) rotate(${r.toFixed(2)}deg)`, offset: 0.25 },
          { transform: `scale(${(1 - 0.01 * k).toFixed(4)}, ${(1 + 0.016 * k).toFixed(4)}) rotate(${(-r * 0.4).toFixed(2)}deg)`, offset: 0.6 }, { transform: "scale(1, 1) rotate(0deg)" }], t, 560, offsetMs, "cubic-bezier(.3,0,.4,1)");
      });
      // v11: his breath under the slow sink (from his feet: the chest rises, the floor line stays)
      const br = (u, p) => `translateY(${px(0.01 * H * u)}) scale(${((1 + 0.03 * u) * (1 - 0.01 * p)).toFixed(4)}, ${((1 + 0.03 * u) * (1 + 0.028 * p)).toFixed(4)})`;
      track(drift, E, offsetMs, [{ t: 0, transform: br(0, 0) }, ...breathKeys(hold0, X, br, 1800), { t: E, transform: br(1, 0) }]);
      ffx?.play(C, E, offsetMs, this.dupDir);
      // the name falls with him and lands on the slab ON the hit, held through the hit-stop, then bounces and settles
      const nf = Math.max(1, C - 260);
      track(titleEl, E, offsetMs, [
        { t: 0, transform: `translateY(${px(-1.1 * H)}) scale(0.92, 1.12)`, opacity: 1 },
        { t: nf, transform: `translateY(${px(-1.1 * H)}) scale(0.92, 1.12)`, opacity: 1, easing: FALL },
        { t: C, transform: "translateY(0px) scale(1.14, 0.84)", opacity: 1, easing: "steps(1, end)" },
        { t: C + HITSTOP, transform: "translateY(0px) scale(1.14, 0.84)", opacity: 1, easing: "cubic-bezier(.2,.9,.3,1)" },
        { t: C + HITSTOP + 130, transform: "translateY(-0.06em) scale(0.97, 1.04)", opacity: 1, easing: "cubic-bezier(.5,0,.7,.4)" },
        { t: C + HITSTOP + 260, transform: "translateY(0px) scale(1, 1)", opacity: 1 },
        { t: E, transform: "translateY(0px) scale(1, 1)", opacity: 1 }
      ]);
      if (kick) anim(kick, [{ transform: "translateY(40%) scale(1.4)", opacity: 0 }, { transform: "translateY(-6%) scale(0.96)", opacity: 1, offset: 0.6 }, { transform: "none", opacity: 1 }], C + HITSTOP + 140, 240, offsetMs);
      // the dust: thrown out along the floor on the release, thinning as it spreads
      // v11: the streaks shoot out of his feet in two frames, thin out flat along the floor and are gone in a third of a second
      if (dust) track(dust, E, offsetMs, [{ t: 0, transform: "scale(0.2, 0.6)", opacity: 0 }, { t: C + HITSTOP - 1, transform: "scale(0.2, 0.6)", opacity: 0, easing: "steps(1, end)" },
        { t: C + HITSTOP, transform: "scale(0.35, 0.85)", opacity: 1, easing: "cubic-bezier(.1,.9,.3,1)" }, { t: C + HITSTOP + 90, transform: "scale(1, 1)", opacity: 1, easing: "cubic-bezier(.3,0,.6,1)" },
        { t: C + HITSTOP + 230, transform: "scale(1.12, 0.62)", opacity: 0.7, easing: "linear" },
        { t: C + HITSTOP + 340, transform: "scale(1.2, 0.3)", opacity: 0 }, { t: E, transform: "scale(1.2, 0.3)", opacity: 0 }]);
      // the jolt: two frames down, one up, still (on the release of the hit-stop)
      track(stage, E, offsetMs, [{ t: 0, transform: "translate(0px, 0px)" }, { t: C + HITSTOP, transform: "translate(0px, 0px)", easing: "steps(1, end)" },
        { t: C + HITSTOP + 1, transform: `translate(${px(s * 0.4)}, ${px(s * 2.2)})`, easing: "steps(1, end)" },
        { t: C + HITSTOP + 42, transform: `translate(${px(-s * 0.3)}, ${px(-s * 0.9)})`, easing: "steps(1, end)" },
        { t: C + HITSTOP + 84, transform: `translate(0px, ${px(s * 0.35)})`, easing: EASE_OUT }, { t: C + HITSTOP + 200, transform: "translate(0px, 0px)" }, { t: E, transform: "translate(0px, 0px)" }]);
      // the balloon: pops beside his head after the hit, leaves with the frame
      if (b) {
        const a0 = Math.max(ex.balloonAt, C + HITSTOP + 160);
        anim(b.pop, [{ transform: "scale(0.2, 0.2)", opacity: 0 }, { transform: "scale(1.14, 0.86)", opacity: 1, offset: 0.42 }, { transform: "scale(0.95, 1.06)", opacity: 1, offset: 0.7 }, { transform: "scale(1, 1)", opacity: 1 }], a0, 300, offsetMs);
        if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], a0 + 160 + i * ex.wordMs, 110, offsetMs, "linear"));
        track(b.balloon, E, offsetMs, [{ t: 0, transform: "translateY(0px)", opacity: 1 }, { t: X, transform: "translateY(0px)", opacity: 1, easing: EASE_IN },
          { t: Math.min(E, at(0.6)), transform: `translateY(${px(0.25 * H)})`, opacity: 0 }, { t: E, transform: `translateY(${px(0.25 * H)})`, opacity: 0 }]);
      }
      const wAt = (u) => `translateX(${px(-dir * 0.035 * W * u)})`;
      track(words, E, offsetMs, [{ t: 0, opacity: 1, transform: wAt(0) }, ...glideKeys(hold0, X, wAt).map((k) => ({ ...k, opacity: 1 })),
        { t: Math.min(E, X + 120), opacity: 0, transform: wAt(1) }, { t: E, opacity: 0, transform: wAt(1) }]);
      // the camera: one slow push toward his head from the landing to the exit (longer intros a little further)
      const k = lengthShare("intro", E), cs = 1.04 + 0.04 * k;
      cam.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
      track(cam, E, offsetMs, [
        { t: 0, transform: "translate(0px, 0px) scale(1)" },
        ...glideKeys(C + HITSTOP, X, (u) => `translate(0px, ${px(0.012 * H * u)}) scale(${(1 + (cs - 1) * u).toFixed(4)})`),
        { t: E, transform: `translate(0px, ${px(0.012 * H)}) scale(${cs.toFixed(4)})` }
      ]);
    }
    return lay;
  }
};
/** The panel lands this long before the hit at the latest (his fall starts after it has landed). */
const GRAVITY_GAP = 200;
