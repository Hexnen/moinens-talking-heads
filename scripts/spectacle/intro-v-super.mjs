// Intro variant "super" (Superatak / Super move; dev/intro-variant-super.md). The pure part (score, camera, held drawings,
// light colours, composition) is intro-super.mjs; this is the look. A super-move cut-in in our own design: the figure on
// depth planes under one moving camera, a backlit silhouette that coils while the camera eases back, the rush into his face,
// the hard cut under the shared impact frames to the hero framing with the lights coming on and the name slamming onto its
// card, a moving hold (camera drift, his breath on threes, at most one power flare every two seconds), and the dolly
// through him with the card whipped off.
// Planes (back to front), each a full-window box on the same camera path at its own depth (intro-super PLANES):
//   stage  the backdrop (the own colour, dark round a lit middle, graded print dots), overscanned, in shadow until the hit;
//   aura   the backlight behind his chest in the own hue (a glow and a few soft shafts), pulsing with the action;
//   figure his cut-out (cast shadow, keyline), the SHADE over him (a backlit silhouette in the build, lifted at the hit) and
//          the RIM light inside his keyline on the lit side; his own pose held on twos / threes; the contact squash;
//   rush   the zoom lines of the camera's rush (and of the dolly at the exit);
//   card   the name on its blade (the signature colour), the title over it, the balloon, the sound words.
// Motion, one track per node: cam (look-intro's) = the shake along the blow's line; each plane = the camera; figAct = his
// held pose; figHit = the contact; figFlex / auraKick = the flares (one-offs); the lights = opacity tracks.
import { el, px, anim, track, once, EASE_OUT, ribbonEls, ribbonSpan, ribbonBw, layRibbon, INK, PAPER, balloonEls, layBalloon, onFonts,
  figureCanvas, figureLayers, figureFx, contactKeys, impactAlong, HITSTOP, surfaceCanvas, paintPanel, dotPitch, mouthOf, layerEl } from "./intro-kit.mjs";
import { SUPER_ID, SUPER, PLANES, superCamera, superShake, planeTransform, onTwos, figurePose, poseTransform, superLight } from "./intro-super.mjs";

/** The blow's line on screen (deg): from the card toward him, a hair upward; the shake kicks along it. */
export const BLOW = 200;
/** Real-figure pass: the ink NIGHT over the stage in the build (the stage stays opaque: the map never ghosts through), and
 *  the SHADE on him: a near-black backlit silhouette in the build, nearly lifted in the hold (real art keeps its colours). */
export const NIGHT = 0.6;
export const SHADE = Object.freeze({ build: 0.94, hold: 0.08 });
/** The shade's own falloff (lower left -> upper right): a cut-out's silhouette, a portrait's low key. */
const SHADE_CUT = [1, 0.96, 0.84], SHADE_FRAME = [1, 0.86, 0.5];
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`; };

/* ---------------- the surfaces (baked ahead in stripes, one per idle slot of the lead) ---------------- */
/** The stage: the own colour's dark, lit round the backlight's centre, the print dots graded toward the corners (in the
 *  ray tone: quiet on the dark), a vignette. */
function stageSpec(W, H, pal, comp, g) {
  const f = comp.focus(g.head), pitch = dotPitch(W, H), dots = { ...pal, dot: pal.ray };
  const paint = (x, w, h, l) => {
    if (l === 0) {
      x.fillStyle = pal.dark; x.fillRect(0, 0, w, h);
      const r = x.createRadialGradient(f.x, f.y, 0, f.x, f.y, Math.hypot(w, h) * 0.62);
      r.addColorStop(0, pal.base); r.addColorStop(0.38, pal.base); r.addColorStop(1, pal.dark);
      x.fillStyle = r; x.fillRect(0, 0, w, h);
    } else paintPanel(x, w, h, dots, f, l, pitch, "print");
  };
  return { key: `super-stage|${W}x${H}|${pal.base}${pal.ray}${pal.dark}|${Math.round(f.x)},${Math.round(f.y)}`, w: W, h: H, painters: [0, 1, 2].map((l) => (x, w, h) => paint(x, w, h, l)) };
}
/** The backlight: a few broad soft shafts fanning up and out from behind his chest, and the glow (hot core, own-hue body). */
function auraSpec(W, H, pal, comp, g) {
  const f = comp.focus(g.head), lt = superLight(pal);
  const shafts = [[-96, 7], [-61, 5], [-132, 9], [-28, 4], [-160, 5]];     // canvas degrees (0 = right), half-widths: uneven, a few
  const paint = (x, w, h) => {
    const R = Math.hypot(w, h);
    for (const [deg, half] of shafts) {
      const a = (deg * Math.PI) / 180, d = (half * Math.PI) / 180;
      const gr = x.createRadialGradient(f.x, f.y, 0.05 * h, f.x, f.y, R * 0.9);
      gr.addColorStop(0, rgba(lt.light, 0.46)); gr.addColorStop(0.45, rgba(lt.light, 0.19)); gr.addColorStop(1, rgba(lt.light, 0));
      x.fillStyle = gr; x.beginPath(); x.moveTo(f.x, f.y); x.arc(f.x, f.y, R, a - d, a + d); x.closePath(); x.fill();
    }
    const gl = x.createRadialGradient(f.x, f.y, 0, f.x, f.y, 0.8 * h);
    gl.addColorStop(0, rgba(lt.core, 0.95)); gl.addColorStop(0.14, rgba(lt.light, 0.78)); gl.addColorStop(0.45, rgba(lt.light, 0.3)); gl.addColorStop(1, rgba(lt.light, 0));
    x.fillStyle = gl; x.fillRect(0, 0, w, h);
  };
  return { key: `super-aura|${W}x${H}|${lt.light}${lt.core}|${Math.round(f.x)},${Math.round(f.y)}`, w: W, h: H, painters: [paint] };
}

/* ---------------- the light on him (baked once per figure canvas and colour) ---------------- */
const lights = new WeakMap();   // figure canvas -> Map(key -> { shade, rim })
const usable = (c) => !!c && c.width > 0 && !c.isConnected;
/** The SHADE (his own shape in ink, darker toward the lower left: away from the light) and, for a cut-out, the RIM: the
 *  lit edge INSIDE his keyline (his shape eroded by the keyline's width, minus itself shifted away from the light: a thin
 *  crescent on the upper right, a fainter one on the upper left from the backlight). -> { shade, rim | null } */
export function figureLights(fig, pal) {
  if (!fig?.canvas?.width) return { shade: null, rim: null };
  const src = fig.canvas, lt = superLight(pal), cut = !!fig.shadow, key = `rf2|${lt.core}|${cut}|${src.width}x${src.height}`;
  let m = lights.get(src);
  if (!m) { m = new Map(); lights.set(src, m); }
  const got = m.get(key);
  if (got && usable(got.shade) && (!cut || usable(got.rim))) return got;
  const W = src.width, H = src.height, kpx = W / Math.max(1, fig.w), hFig = fig.h;
  const canvas = () => { const c = document.createElement("canvas"); c.width = W; c.height = H; return c; };
  const shade = canvas(), s = shade.getContext("2d");
  s.drawImage(src, 0, 0); s.globalCompositeOperation = "source-in"; s.fillStyle = INK; s.fillRect(0, 0, W, H);
  s.globalCompositeOperation = "destination-in";
  // a cut-out: a near-black silhouette (its rim does the drawing); a PORTRAIT (an opaque picture: no outline to rim) is
  // low-key instead, the backlight grazing it from the upper right so the face still reads as a shape in the dark
  const gr = s.createLinearGradient(0, H, W, 0), [g0, g1, g2] = cut ? SHADE_CUT : SHADE_FRAME;
  gr.addColorStop(0, `rgba(0,0,0,${g0})`); gr.addColorStop(0.55, `rgba(0,0,0,${g1})`); gr.addColorStop(1, `rgba(0,0,0,${g2})`);
  s.fillStyle = gr; s.fillRect(0, 0, W, H);
  let rim = null;
  if (cut) {
    // real-figure pass: a THIN rim (it read as a white sticker outline round a real figure at a full keyline's width),
    // strongest on top, fading out down his body (the light is behind and above him)
    const line = Math.max(2, hFig * 0.0042) * kpx, d = Math.max(2, hFig * 0.0032) * kpx;
    const er = canvas(), e = er.getContext("2d");
    e.drawImage(src, 0, 0); e.globalCompositeOperation = "source-in"; e.fillStyle = lt.core; e.fillRect(0, 0, W, H);
    e.globalCompositeOperation = "destination-in";
    for (const [dx, dy] of [[line, 0], [-line, 0], [0, line], [0, -line]]) e.drawImage(src, dx, dy);
    rim = canvas();
    const r = rim.getContext("2d"), side = canvas(), q = side.getContext("2d");
    r.drawImage(er, 0, 0); r.globalCompositeOperation = "destination-out"; r.drawImage(er, -d, d);
    q.drawImage(er, 0, 0); q.globalCompositeOperation = "destination-out"; q.drawImage(er, d * 0.8, d * 0.8);
    r.globalCompositeOperation = "source-over"; r.globalAlpha = 0.35; r.drawImage(side, 0, 0);
    r.globalAlpha = 1; r.globalCompositeOperation = "destination-in";
    const fall = r.createLinearGradient(0, 0, 0, H);
    fall.addColorStop(0, "rgba(0,0,0,1)"); fall.addColorStop(0.45, "rgba(0,0,0,.75)"); fall.addColorStop(1, "rgba(0,0,0,.12)");
    r.fillStyle = fall; r.fillRect(0, 0, W, H);
    er.width = 0; side.width = 0;
  }
  const out = { shade, rim };
  m.set(key, out);
  return out;
}

/* ---------------- the rush lines ---------------- */
/** Zoom lines of the camera's rush round the face: a few long tapered strokes, uneven in length, width and spacing (seeded):
 *  speed drawn from the camera's own motion, nothing repeating. A canvas (a texture: the camera's zoom never re-rasters it).
 *  -> canvas (window px) */
function rushLines(W, H, f, seed, light) {
  let s = 0;
  for (const ch of String(seed)) s = (s * 31 + ch.charCodeAt(0)) % 2147483647;
  s = s || 7;
  const rnd = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const c = document.createElement("canvas");
  c.width = Math.max(2, Math.round(W)); c.height = Math.max(2, Math.round(H));
  c.className = "mth-in-su-rush";
  const x = c.getContext("2d"), n = 13;
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.15 + 0.7 * rnd()) / n) * Math.PI * 2, r0 = H * (0.2 + 0.16 * rnd()), r1 = H * (0.75 + 0.8 * rnd()), half = H * (0.003 + 0.009 * rnd() * rnd());
    const cx = Math.cos(a), sy = Math.sin(a), nx = -sy, ny = cx;
    x.globalAlpha = 0.45 + 0.45 * rnd();
    x.fillStyle = i % 3 === 1 ? light : PAPER;
    x.beginPath(); x.moveTo(f.x + cx * r0, f.y + sy * r0); x.lineTo(f.x + cx * r1 + nx * half, f.y + sy * r1 + ny * half); x.lineTo(f.x + cx * r1 - nx * half, f.y + sy * r1 - ny * half);
    x.closePath(); x.fill();
  }
  return c;
}

export const superMove = {
  id: SUPER_ID,
  dupDir: -1,                                                // the key light from the upper right: his cast shadow falls left
  letters: false,
  // the shared grammar (slam, his shadow frame, lines) along the blow's line
  impact: impactAlong(BLOW),
  // the sound words are power: they crack in, flicker like a live light, burst away
  wordLook: Object.freeze({ id: SUPER_ID, colors: ["#ece8ff", "#a99bff", "#7258ff"], in: "crackIn", holdKind: "flicker", out: "burst", rotation: (i) => (i % 2 ? 5 : -7), size: 1.02 }),
  surfaces: (W, H, pal, comp, g) => [stageSpec(W, H, pal, comp, g), auraSpec(W, H, pal, comp, g)],
  /** prepare: the shade and the rim baked on the figure canvas the mount will show. */
  warm: (fig, pal) => figureLights(fig, pal),
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, seed, layers: { cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs, H0 = C + HITSTOP;
    const face = g.face ?? g.head, pivot = `${px(face.x)} ${px(face.y)}`;
    const lt = superLight(pal);
    const plane = (cls = "") => { const p = el("div", `mth-in-su-plane ${cls}`.trim()); p.style.transformOrigin = pivot; return p; };

    // stage: the backdrop, overscanned (a roll or a shake never shows its edge)
    const bgPlane = plane("is-stage"), bgEl = el("div", "mth-in-su-layer");
    const st = stageSpec(W, H, pal, comp, g);
    bgEl.append(surfaceCanvas(st.key, st.w, st.h, st.painters));
    // real-figure pass: the stage "in shadow" is an ink NIGHT over the opaque stage (before: the stage at 42 % opacity, so
    // the map's tokens and grid ghosted through the build)
    const nightEl = el("div", "mth-in-su-night");
    bgPlane.append(bgEl, nightEl);
    // aura: the backlight
    const auraPlane = plane("is-aura"), auraKick = el("div", "mth-in-su-layer"), auraSpin = el("div", "mth-in-su-layer"), auraEl = el("div", "mth-in-su-layer");
    const au = auraSpec(W, H, pal, comp, g), fo = comp.focus(g.head);
    auraKick.style.transformOrigin = auraSpin.style.transformOrigin = `${px(fo.x)} ${px(fo.y)}`;
    auraEl.append(surfaceCanvas(au.key, au.w, au.h, au.painters));
    auraSpin.append(auraEl); auraKick.append(auraSpin); auraPlane.append(auraKick);

    // the figure, its shade and rim over it
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figPlane = plane("is-figure"), figAct = el("div", "mth-in-su-layer"), figHit = el("div", "mth-in-su-layer"), figFlex = el("div", "mth-in-su-layer");
    const figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    figEl.append(...figureLayers(fig));
    const lit = figureLights(fig, pal);
    const shadeEl = lit.shade ? el("div", "mth-in-su-lit") : null, rimEl = lit.rim ? el("div", "mth-in-su-lit") : null;
    if (shadeEl) { lit.shade.className = "mth-in-pic"; shadeEl.append(lit.shade); figEl.append(shadeEl); }
    if (rimEl) { lit.rim.className = "mth-in-pic"; rimEl.append(lit.rim); figEl.append(rimEl); }
    const feet = `${px(g.x + g.w / 2)} ${px(Math.min(H, g.y + g.h))}`;
    figAct.style.transformOrigin = feet; figFlex.style.transformOrigin = feet;
    figHit.style.transformOrigin = `${px(g.x + g.w / 2)} ${px(face.y + 0.2 * g.h)}`;
    figFlex.append(figEl); figHit.append(figFlex); figAct.append(figHit); figPlane.append(figAct);
    const ffx = reduced ? null : figureFx(figEl, fig, pal, g);

    // rush: the zoom lines (only in motion)
    const rushPlane = reduced ? null : plane("is-rush"), rushEl = reduced ? null : el("div", "mth-in-su-layer");
    const rushCv = rushPlane ? rushLines(W, H, face, `rush:${seed}`, lt.light) : null;
    if (rushPlane) { rushCv.style.transformOrigin = pivot; rushCv.style.willChange = "transform"; rushEl.append(rushCv); rushPlane.append(rushEl); }

    // the card: the name on its blade, the title over it; the balloon; the sound words
    const cardPlane = plane("is-card"), cardOut = el("div", "mth-in-su-layer");
    const span = ribbonSpan(W, rib), bw = ribbonBw(H);
    const els = ribbonEls(main, kicker), { ribbon, dupEl, titleEl, kick } = els;
    ribbon.classList.add("is-sucard");
    const words = layerEl();
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    cardOut.append(ribbon, words, ...(b ? [b.balloon] : []));
    cardPlane.append(cardOut);
    stage.append(bgPlane, auraPlane, figPlane, ...(rushPlane ? [rushPlane] : []), cardPlane);

    const lay = { words: { zones: [comp.menace(g), comp.menace2(g)], parents: [words, words], near: { x: 0.72 * W, y: 0.47 * H }, near2: { x: g.x + g.w * 0.8, y: g.y + g.h * 0.18 } } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      // the blade under the name: a thin wedge of the signature colour, its point toward him, its full width at the card's end
      Object.assign(dupEl.style, { top: px(t.rh * 0.84), height: px(Math.max(6, t.rh * 0.2)) });
      if (!b) return;
      const r = comp.balloon(g, face);
      lay.balloon = layBalloon(b, W, H, face, r, r.side, mouthOf(g));
    };
    layoutText();
    onFonts(H, root, layoutText);

    if (reduced) {
      // the finished frame: the hero framing, the lights on, the name on its card
      bgPlane.style.transform = planeTransform({ x: 0, y: 0, s: 1, r: 0 }, PLANES.stage.depth, H, { base: PLANES.stage.base });
      auraEl.style.opacity = "0.8";
      if (shadeEl) shadeEl.style.opacity = "0.2";
      if (rimEl) rimEl.style.opacity = "0.5";
      return lay;
    }

    const sc = ex, accents = (sc.accents ?? []).filter((a) => a >= H0 + 500 && a + 700 <= X);
    const A = Math.max(1, Math.min(sc.rush, C - 2));
    // the camera: every plane on the same path at its own depth
    const camKeys = superCamera(tl, sc, { hitstop: HITSTOP });
    const follow = (node, P) => track(node, E, offsetMs, camKeys.map((k) => ({ t: k.t, transform: planeTransform(k, P.depth, H, { roll: P.roll ?? 1, base: P.base ?? 1 }), easing: k.ease })));
    follow(bgPlane, PLANES.stage); follow(auraPlane, PLANES.aura); follow(figPlane, PLANES.figure); follow(rushPlane, PLANES.rush); follow(cardPlane, PLANES.card);
    // the shake with intent: along the blow's line on the release, a small one on each flare
    track(cam, E, offsetMs, superShake(tl, sc, { hitstop: HITSTOP, dir: BLOW }).map((k) => ({ t: k.t, transform: `translate(${px(k.dx * H)}, ${px(k.dy * H)})`, easing: k.ease })));
    anim(S.layers.dim, [{ opacity: 0 }, { opacity: 1 }], 0, 140, offsetMs, "linear");

    // the lights: the stage in shadow until the hit's release, then lit; the backlight ignites, swells with the rush, holds;
    // he is a silhouette with a rim in the build and lit after the hit; each flare lifts them all once
    const flare = (base, peak, back = 600) => accents.flatMap((a) => [{ t: a, opacity: base, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: a + 100, opacity: peak, easing: "cubic-bezier(.4,0,.6,1)" }, { t: a + back, opacity: base, easing: "linear" }]);
    anim(bgEl, [{ opacity: 0 }, { opacity: 1 }], 0, 60, offsetMs, "linear");
    track(nightEl, E, offsetMs, [{ t: 0, opacity: NIGHT, easing: "steps(1, end)" }, { t: H0, opacity: NIGHT, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: H0 + 70, opacity: 0 }, { t: E, opacity: 0 }]);
    track(auraEl, E, offsetMs, [{ t: 0, opacity: 0, easing: "steps(1, end)" }, { t: 50, opacity: 0.95, easing: EASE_OUT }, { t: Math.max(60, Math.min(280, A - 1)), opacity: 0.32, easing: "linear" },
      { t: A, opacity: 0.36, easing: "cubic-bezier(.55,0,.95,.35)" }, { t: C - 1, opacity: 0.9, easing: "steps(1, end)" }, { t: C, opacity: 1, easing: "steps(1, end)" },
      { t: H0, opacity: 1, easing: EASE_OUT }, { t: H0 + 500, opacity: 0.8, easing: "linear" }, ...flare(0.8, 1, 700), { t: X, opacity: 0.8, easing: "cubic-bezier(.6,0,.9,.4)" }, { t: E, opacity: 0.95 }]);
    if (rimEl) track(rimEl, E, offsetMs, [{ t: 0, opacity: 0, easing: "linear" }, { t: 40, opacity: 0.95, easing: "steps(1, end)" }, { t: H0, opacity: 0.95, easing: EASE_OUT }, { t: H0 + 300, opacity: 0.5, easing: "linear" },
      ...flare(0.5, 1), { t: X, opacity: 0.5, easing: "cubic-bezier(.6,0,.9,.4)" }, { t: E, opacity: 1 }]);
    if (shadeEl) track(shadeEl, E, offsetMs, [{ t: 0, opacity: SHADE.build, easing: "steps(1, end)" }, { t: H0, opacity: SHADE.build, easing: EASE_OUT }, { t: H0 + 180, opacity: SHADE.hold, easing: "linear" },
      ...flare(SHADE.hold, 0.02), { t: X, opacity: SHADE.hold, easing: "linear" }, { t: E, opacity: 0.45 }]);
    // the backlight's shafts turn slowly through the hold (a live light, never a still picture), faster into the dolly
    track(auraSpin, E, offsetMs, [{ t: 0, transform: "rotate(-3deg)", easing: "steps(1, end)" }, { t: H0, transform: "rotate(-3deg)", easing: "linear" }, { t: X, transform: "rotate(4deg)", easing: "cubic-bezier(.5,0,.9,.5)" }, { t: E, transform: "rotate(9deg)" }]);
    // the rush lines: on with the rush, gone on the cut; back for the dolly at the exit
    track(rushEl, E, offsetMs, [{ t: 0, opacity: 0, easing: "linear" }, { t: A, opacity: 0, easing: "linear" }, { t: Math.min(C - 2, A + 80), opacity: 0.8, easing: "linear" },
      { t: C - 1, opacity: 0.95, easing: "steps(1, end)" }, { t: C, opacity: 0, easing: "steps(1, end)" }, { t: X, opacity: 0, easing: "linear" }, { t: Math.min(E, X + 120), opacity: 0.7, easing: "linear" }, { t: E, opacity: 0.85 }]);

    // real-figure pass: the lines STREAM out from his face while they show (the rush read as a still fan of rays over a
    // camera whose push lands in its last frames), and again through the dolly
    track(rushCv, E, offsetMs, [{ t: 0, transform: "scale(0.78)", easing: "steps(1, end)" }, { t: A, transform: "scale(0.78)", easing: "cubic-bezier(.3,0,.7,1)" },
      { t: C - 1, transform: "scale(1.18)", easing: "steps(1, end)" }, { t: X, transform: "scale(0.85)", easing: "cubic-bezier(.4,0,.8,.6)" }, { t: E, transform: "scale(1.3)" }]);

    // his own pose: held on twos in the build and the exit, on threes in the hold (the camera glides on every frame)
    const pose = (t) => ({ transform: poseTransform(figurePose(t, tl, sc, { hitstop: HITSTOP }), H) });
    track(figAct, E, offsetMs, [
      ...onTwos(0, C - 1, (u) => pose(u * (C - 1)), 12),
      { t: C, ...pose(C), easing: "steps(1, end)" },
      ...onTwos(H0, X, (u) => pose(H0 + u * (X - H0)), 8),
      ...onTwos(X + 1, E, (u) => pose(X + 1 + u * (E - X - 1)), 12)
    ]);
    // the contact: squash, held through the hit-stop, the overshoot, the settle
    track(figHit, E, offsetMs, [{ t: 0, transform: "scale(1, 1)", easing: "steps(1, end)" }, ...contactKeys(C, { squash: [1.06, 0.93], over: [0.97, 1.03], settle: 300 }), { t: E, transform: "scale(1, 1)" }]);
    ffx?.play(C, E, offsetMs, this.dupDir);
    // the flares: he flexes (held drawings), the backlight swells
    for (const a of accents) {
      const ms = SUPER.accentMs, keys = onTwos(0, ms, (u) => { const p = Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 2; return { transform: `translateY(${px(-0.012 * H * p)}) scale(${(1 + 0.018 * p).toFixed(4)}, ${(1 + 0.034 * p).toFixed(4)})` }; }, 12);
      once(figFlex, keys.map((k) => ({ offset: k.t / ms, transform: k.transform, easing: k.easing })), a, ms, offsetMs, "linear");
      once(auraKick, [{ transform: "scale(1)" }, { transform: "scale(1.12)", offset: 0.22 }, { transform: "scale(1)" }], a, 760, offsetMs, "cubic-bezier(.3,0,.4,1)");
    }

    // the name: slammed onto its card ON the hit (big, squashed, held through the hit-stop), the blade cut under it on the
    // release toward him, the title after; the card is whipped off at the exit
    track(titleEl, E, offsetMs, [
      { t: 0, transform: "translateX(0.12em) scale(1.55, 1.55)", opacity: 0, easing: "steps(1, end)" },
      { t: C, transform: "translateX(0em) scale(1.1, 0.9)", opacity: 1, easing: "steps(1, end)" },
      { t: H0, transform: "translateX(0em) scale(1.1, 0.9)", opacity: 1, easing: "cubic-bezier(.2,.9,.3,1)" },
      { t: H0 + 110, transform: "translateX(0em) scale(0.97, 1.03)", opacity: 1, easing: EASE_OUT },
      { t: H0 + 260, transform: "translateX(0em) scale(1, 1)", opacity: 1 },
      { t: E, transform: "translateX(0em) scale(1, 1)", opacity: 1 }
    ]);
    track(dupEl, E, offsetMs, [{ t: 0, transform: "scaleX(0)", easing: "steps(1, end)" }, { t: H0, transform: "scaleX(0.06)", easing: EASE_OUT }, { t: H0 + 160, transform: "scaleX(1)" }, { t: E, transform: "scaleX(1)" }]);
    if (kick) anim(kick, [{ transform: "translateY(35%)", opacity: 0 }, { transform: "none", opacity: 1 }], H0 + 90, 220, offsetMs);
    const whip = X + (E - X) * 0.42;
    track(cardOut, E, offsetMs, [{ t: 0, transform: "translateX(0px)" }, { t: X, transform: "translateX(0px)", easing: "cubic-bezier(.7,0,.9,.3)" }, { t: whip, transform: `translateX(${px(0.62 * W)})` }, { t: E, transform: `translateX(${px(0.62 * W)})` }]);
    track(words, E, offsetMs, [{ t: 0, opacity: 1 }, { t: X, opacity: 1, easing: "linear" }, { t: Math.min(E, X + 110), opacity: 0 }, { t: E, opacity: 0 }]);
    // the balloon: pops beside his head after the hit, its words typed in (a longer intro), leaves with the card
    if (b) {
      const a0 = Math.max(ex.balloonAt, H0 + 120);
      anim(b.pop, [{ transform: "scale(0.3, 0.3)", opacity: 0 }, { transform: "scale(1.08, 0.94)", opacity: 1, offset: 0.55 }, { transform: "scale(1, 1)", opacity: 1 }], a0, SUPER.pop, offsetMs);
      if (ex.wordMs) [...b.quoteEl.querySelectorAll(".mth-in-word")].forEach((w, i) => anim(w, [{ opacity: 0 }, { opacity: 1 }], a0 + SUPER.pop + i * ex.wordMs - 60, 90, offsetMs, "linear"));
    }
    return lay;
  }
};
