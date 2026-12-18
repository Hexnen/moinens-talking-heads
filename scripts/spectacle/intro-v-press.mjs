// Intro variant "press" (dev/intro-variant-press.md; the pure part intro-press.mjs): OFF THE PRESS. The owner 2026-11-27
// «uniwersum mi zrób»: comic-book language in motion, printed, on twos; our own design.
// - the SHEET feeds in from the right (smooth, the press's roller), its leading edge smeared while it travels;
// - everything on it is printed in separated PLATES (a light plate, a cool plate, the ink key) that arrive out of register
//   and step toward each other ON TWOS (one drawing pulled back out: the anticipation) and SNAP into register on the hit:
//   the figure (two tinted copies of the figure behind it), the NAME (two coloured copies behind the paper key); the
//   impact frames (shared) land on the snap, the name and the figure hold squashed through the hit-stop;
// - out of register = out of focus: the field's dots are printed off register for good (its depth), the name rests a
//   hair off (a printed masthead), the figure is sharp;
// - the hold is one smooth camera move over the sheet (a roll and a push, the field and the name in parallax against the
//   figure: the camera on ones, the characters on twos); a RE-STRIKE every 2.4 s at most: the plates kick out of register
//   for three drawings and snap back with a slap word;
// - the epithet is a narration CAPTION box (the light plate's ink, a misregistered cool block); the balloon is printed in
//   on twos; the exit: the plates fly apart on twos while the sheet feeds on out to the left, its trailing edge smeared.
// Motion, one track per node: dim = opacity; sheet = the feed in and out; back / front = the parallax; plates (figure and
// name) = registration (steps); hitEl = the contact; titleEl = registration + the contact; kick = the caption's stamp;
// balloon = the print-in; stage = the strike kicks; cam = the roll and the push.
import { lengthShare } from "./vs-layout.mjs";
import { el, px, anim, animAfter, track, once, EASE_OUT, smearEdge, smearTrack, ribbonEls, ribbonSpan, ribbonBw, layRibbon, INK, surfaceCanvas,
  balloonEls, layBalloon, onFonts, figureCanvas, figureLayers, contactKeys, impactAlong, HITSTOP, dotPitch, mouthOf, layerEl, glideKeys } from "./intro-kit.mjs";
import { PRESS_ID, ON2, convergeSteps, strikeSteps, apartSteps, plateInks, restReg, PRESS_LAYOUT, twosKeys, holdBreath, holdCam, HOLD_PLANES } from "./intro-press.mjs";

const STEP = "steps(1, end)";
const FEED_OUT = "cubic-bezier(.55,0,.85,.4)";

/* ---------------- the sheet: a printed field in the own colour ---------------- */
/** A dot screen's pattern transform: turned by `deg`, moved by (ox, oy), scaled by k. */
const screen = (deg, ox, oy, k) => { const r = (deg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r); return new DOMMatrix([c, s, -s, c, ox, oy]).scale(k); };
/** A software dot tile (the surfaces are software canvases): one dot of radius rk x pitch per tile. */
function dotTile(color, pitch, rk) {
  const n = 4, tile = new OffscreenCanvas(Math.max(2, Math.round(pitch * n)), Math.max(2, Math.round(pitch * n))), t = tile.getContext("2d", { willReadFrequently: true });
  const tp = tile.width / n, r = Math.max(0.4, tp * rk);
  t.fillStyle = color;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { t.beginPath(); t.arc(tp * (i + 0.5), tp * (j + 0.5), r, 0, Math.PI * 2); t.fill(); }
  return { tile, tp };
}
/** Graded Ben-Day dots: rings round the light, the dots growing away from it (a screen at `deg`), offset by (ox, oy). */
function gradedDots(x, w, h, light, color, pitch, { deg = 15, ox = 0, oy = 0, from = 0, alpha = 1, rings = 40 } = {}) {
  const far = Math.hypot(Math.max(light.x, w - light.x), Math.max(light.y, h - light.y));
  for (let i = Math.round(from * rings); i < rings; i++) {
    const u = (i + 1) / rings, rk = 0.05 + 0.42 * u ** 1.35;                 // the dot's radius (share of the pitch): tiny near the light
    const { tile, tp } = dotTile(color, pitch, rk);
    x.save(); x.globalAlpha = alpha;
    x.beginPath(); x.arc(light.x, light.y, far * u * 1.02, 0, Math.PI * 2);
    if (i) x.arc(light.x, light.y, far * (i / rings), 0, Math.PI * 2, true);
    x.clip("evenodd");
    const pat = x.createPattern(tile, "repeat");
    pat.setTransform?.(screen(deg, ox, oy, pitch / tp));
    x.fillStyle = pat; x.fillRect(0, 0, w, h); x.restore();
    tile.width = 0; tile.height = 0;
  }
}
/** The sheet's painters (layer 0: the base and the light; 1: the dots; 2: the cool plate's dots off register; 3: the ink
 *  hatching in the shadow and the vignette). The canvas overscans the window by `os` on each side (the camera rolls). */
export function pressSheet(W, H, pal, inks, os) {
  const w = W + 2 * os, h = H + 2 * os, pitch = dotPitch(W, H), reg = restReg(H);
  const L = { x: os + PRESS_LAYOUT.light[0] * W, y: os + PRESS_LAYOUT.light[1] * H };
  const far = Math.hypot(L.x, h - L.y);
  return {
    key: `press|${W}x${H}|${pal.base}${pal.ray}${pal.dot}${pal.dark}|${inks.b}`, w, h,
    painters: [
      (x) => {
        x.fillStyle = pal.base; x.fillRect(0, 0, w, h);
        const g = x.createRadialGradient(L.x, L.y, 0, L.x, L.y, far * 0.75);
        g.addColorStop(0, pal.ray); g.addColorStop(0.35, pal.ray); g.addColorStop(1, pal.base);
        x.fillStyle = g; x.fillRect(0, 0, w, h);
      },
      (x) => gradedDots(x, w, h, L, pal.dot, pitch, { deg: 15, alpha: 1 }),
      // the cool plate, off register (the field is out of focus): its dots only in the far half, at another screen angle
      (x) => gradedDots(x, w, h, L, inks.b, pitch, { deg: 75, ox: reg * 2.2, oy: reg * 1.4, from: 0.42, alpha: 0.34 }),
      (x) => {
        // ink hatching in the shadow corner (lower left, away from the light): long strokes, cross-hatched in the far corner
        x.save();
        const sh = x.createRadialGradient(L.x, L.y, far * 0.55, L.x, L.y, far * 1.05);
        sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,.5)");
        x.fillStyle = sh; x.fillRect(0, 0, w, h);
        x.strokeStyle = INK; x.lineCap = "round";
        const gap = Math.max(5, pitch * 0.9), lw = Math.max(1, pitch * 0.16);
        for (const [deg, r0, a] of [[-58, 0.62, 0.34], [32, 0.8, 0.26]]) {
          x.save();
          x.beginPath(); x.rect(0, 0, w, h); x.arc(L.x, L.y, far * r0, 0, Math.PI * 2, true); x.clip("evenodd");
          x.globalAlpha = a; x.lineWidth = lw;
          const t = (deg * Math.PI) / 180, c = Math.cos(t), s = Math.sin(t), D = Math.hypot(w, h);
          x.beginPath();
          for (let d = -D; d <= D; d += gap) { const px0 = w / 2 + -s * d, py0 = h / 2 + c * d; x.moveTo(px0 - c * D, py0 - s * D); x.lineTo(px0 + c * D, py0 + s * D); }
          x.stroke(); x.restore();
        }
        x.restore();
      }
    ]
  };
}

/* ---------------- the figure's plates ---------------- */
// Two copies of the baked figure, each the figure multiplied by a plate ink (its detail kept: a coloured print of the same
// picture) with the plate's dots over it; DOM canvases (they are shown: GPU, the figure is one too), cached per figure
// canvas and inks; destroy() shrinks them (the next prepare's warm makes them again).
const platesOf = new WeakMap();   // figure canvas -> Map(key -> [a, b])
function figurePlates(src, inks, pitch) {
  if (!src?.width) return null;
  const key = `${inks.a}|${inks.b}|${src.width}x${src.height}|${Math.round(pitch)}`;
  let m = platesOf.get(src);
  if (!m) { m = new Map(); platesOf.set(src, m); }
  const got = m.get(key);
  if (got && got.every((c) => c.width > 0 && !c.isConnected)) return got;
  const make = (color, deg) => {
    const c = document.createElement("canvas");
    c.width = src.width; c.height = src.height;
    const x = c.getContext("2d");
    x.drawImage(src, 0, 0);
    x.globalCompositeOperation = "source-in"; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);   // a flat plate: the shape in its ink
    // the plate's own dots (a GPU copy of a small tile: the canvas is a GPU canvas)
    const n = 4, tp = Math.max(2, Math.round(pitch * 0.8)), tile = new OffscreenCanvas(tp * n, tp * n), t = tile.getContext("2d");
    t.fillStyle = INK;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { t.beginPath(); t.arc(tp * (i + 0.5), tp * (j + 0.5), tp * 0.3, 0, Math.PI * 2); t.fill(); }
    x.globalCompositeOperation = "source-atop";
    const pat = x.createPattern(tile, "repeat");
    pat.setTransform?.(screen(deg, 0, 0, 1));
    x.globalAlpha = 0.2; x.fillStyle = pat; x.fillRect(0, 0, c.width, c.height);
    x.globalAlpha = 1; x.globalCompositeOperation = "destination-in"; x.drawImage(src, 0, 0);
    return c;
  };
  const out = [make(inks.a, 15), make(inks.b, 75)];
  m.set(key, out);
  return out;
}

/* ---------------- registration keys ---------------- */
const tr = (x, y, extra = "") => `translate(${px(x)}, ${px(y)})${extra ? ` ${extra}` : ""}`;
/** One plate's whole-show track: off register (from) until it appears, the stepped convergence into register at C, the
 *  rest offset after the settle, the strikes, flying apart at the exit. -> keys for track(). */
export function plateKeys({ C, X, E, t0, appear = 0, from, rest = [0, 0], restAt, strikes = [], amp = 0, dir = [1, 0.4], away, apartMs, contact = null }) {
  const keys = [{ t: 0, transform: tr(from[0], from[1]), opacity: 0, easing: STEP }];
  const push = (t, x, y, o = 1, extra = "", easing = STEP) => {
    const at = Math.max(Math.round(t), (keys.at(-1)?.t ?? 0) + 1);
    if (at > E) return;
    keys.push({ t: at, transform: tr(x, y, extra), opacity: o, easing });
  };
  const s0 = Math.max(t0, appear), steps = convergeSteps(s0, C, from, { n: Math.max(3, Math.round((C - s0) / ON2)) });
  if (appear > 0) push(appear, from[0], from[1], 1);
  steps.forEach((s, i) => (i < steps.length - 1 ? push(s.t, s.x, s.y) : null));
  // the snap (with the contact's squash when given: the key holds it through the hit-stop, then settles)
  if (contact) for (const k of contactKeys(C, contact)) push(k.t, 0, 0, 1, k.transform, k.easing === STEP ? STEP : k.easing);
  else push(C, 0, 0);
  const at = restAt ?? C + HITSTOP + 260;
  if (rest[0] || rest[1]) { push(at, rest[0] * 0.5, rest[1] * 0.5); push(at + ON2 * 2, rest[0], rest[1]); }
  for (const t of strikes) {
    if (t < at + ON2 * 4 || t + ON2 * 4 > X) continue;
    for (const s of strikeSteps(t, amp, dir)) push(s.t, rest[0] + s.x, rest[1] + s.y);
  }
  push(X, rest[0], rest[1]);
  if (away) apartSteps(X, apartMs, away, 4).forEach((s, i) => i && push(s.t, rest[0] + s.x, rest[1] + s.y, 1));
  const last = keys.at(-1);
  keys.push({ t: E, transform: last.transform, opacity: last.opacity });
  return keys;
}

export const press = {
  id: PRESS_ID,
  dupDir: -1,                         // the light is upper right: the cast shadow falls left
  letters: false,
  // the shared grammar (slam, his shadow frame, lines), the blow travelling the way the sheet feeds
  impact: impactAlong(200),
  // the sound words are printed: dropped onto the sheet, fluttering with it, lifting off it
  wordLook: Object.freeze({ id: PRESS_ID, colors: ["#fffdf3", "#ffd21f", "#7fe0ff"], in: "drop", holdKind: "wobble", out: "rise", rotation: (i) => (i % 2 ? -6 : 5), size: 1.0 }),
  surfaces: (W, H, pal) => [pressSheet(W, H, pal, plateInks(pal), overscan(W, H))],
  warm(fig, pal) { if (fig?.canvas) figurePlates(fig.canvas, plateInks(pal), dotPitch(fig.w, fig.h)); },
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const inks = plateInks(pal), reg = restReg(H), os = overscan(W, H), lw = Math.max(3, Math.min(W, H) * 0.0055);
    root.style.setProperty("--in-plate-a", inks.a);
    root.style.setProperty("--in-plate-b", inks.b);

    // the sheet: the field (back), the figure, the name (front); the words and the balloon ride it too
    const sheet = el("div", "mth-in-sheet"), back = el("div", "mth-in-back"), mid = el("div", "mth-in-back"), front = el("div", "mth-in-back");
    const ps = pressSheet(W, H, pal, inks, os);
    const bg = el("div", "mth-in-bg");
    Object.assign(bg.style, { inset: "auto", left: px(-os), top: px(-os), width: px(W + 2 * os), height: px(H + 2 * os) });
    bg.append(surfaceCanvas(ps.key, ps.w, ps.h, ps.painters));
    back.append(bg);
    const sm = reduced ? null : {
      in: smearEdge([0, -os], [0, H + os], [-1, 0], { reach: 0.16 * W, inset: 2, fill: pal.base, line: lw }),
      out: smearEdge([W, -os], [W, H + os], [1, 0], { reach: 0.2 * W, inset: 2, fill: pal.base, line: lw })
    };
    if (sm) sheet.append(sm.in, sm.out);
    sheet.append(back, mid, front);
    stage.append(sheet);

    // the figure: its cast shadow, the two plates, the key
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const hitEl = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    const layers = figureLayers(fig);
    const pl = figurePlates(fig.canvas, inks, dotPitch(fig.w, fig.h));
    const plateEls = pl ? pl.map((c, i) => { const d = el("div", `mth-in-fplate is-${i ? "b" : "a"}`); c.className = "mth-in-pic"; d.append(c); return d; }) : [];
    const plateCvs = pl ?? [];                                                  // v12: their own slip in the hold (the breath)
    figEl.append(...layers.slice(0, -1), ...plateEls, layers.at(-1));
    hitEl.append(figEl); mid.append(hitEl);
    const feet = { x: g.x + g.w / 2, y: Math.min(H, g.y + g.h) };
    hitEl.style.transformOrigin = `${px(feet.x)} ${px(feet.y)}`;

    // the name: printed straight on the sheet (an invisible strip), the paper key over two coloured plates
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, titleEl, kick, tbox } = els;
    ribbon.classList.add("is-print");
    const tA = el("div", "mth-in-title is-plate is-a"), tB = el("div", "mth-in-title is-plate is-b");
    tA.textContent = tB.textContent = main;
    tA.setAttribute("aria-hidden", "true"); tB.setAttribute("aria-hidden", "true");
    tbox.prepend(tA); tbox.prepend(tB);                                       // back to front: the cool plate, the light plate, the key
    front.append(ribbon);
    const words = layerEl();
    front.append(words);
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) front.append(b.balloon);

    const face = g.face ?? g.head;
    const bw = ribbonBw(H);
    const lay = { words: { zones: [comp.menace(g)], parents: [words] } };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      for (const p of [tA, tB]) for (const k of ["fontSize", "whiteSpace", "maxWidth", "width"]) p.style[k] = titleEl.style[k];
      if (!b) return;
      const r = comp.balloon(g, face);
      lay.balloon = layBalloon(b, W, H, face, r, r.side, mouthOf(g));
    };
    layoutText();
    onFonts(H, root, layoutText);

    // the plates' offsets (px): where each comes from, where it rests, which way it strikes and flies at the exit
    const u = H * 0.001;
    const P = {
      figA: { from: [-46 * u, -30 * u], dir: [1, 0.45], away: [-150 * u, -95 * u] },
      figB: { from: [52 * u, 34 * u], dir: [-1, -0.4], away: [170 * u, 110 * u] },
      nameA: { from: [-70 * u, -38 * u], rest: [-2 * reg, -1.2 * reg], dir: [1, 0.5], away: [-190 * u, -70 * u] },
      nameB: { from: [80 * u, 42 * u], rest: [2.4 * reg, 1.4 * reg], dir: [-1, -0.45], away: [210 * u, 90 * u] }
    };
    if (reduced) {
      for (const [n, k] of [[tA, "nameA"], [tB, "nameB"]]) n.style.transform = tr(...P[k].rest);
      return lay;
    }

    const exitMs = E - X, at = (k) => X + exitMs * k, k = lengthShare("intro", E);
    const enter = Math.max(1, Math.min(tl.enterMs, C - 4 * ON2));
    anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 160, offsetMs, "linear");
    animAfter(dim, [{ opacity: 1 }, { opacity: 0 }], at(0.45), Math.max(1, E - at(0.45)), offsetMs, "linear");
    // the sheet feeds in from the right (the roller: one smooth stroke) and on out to the left at the exit
    track(sheet, E, offsetMs, [
      { t: 0, transform: `translateX(${px(1.12 * W)})`, easing: EASE_OUT },
      { t: enter, transform: "translateX(0px)" },
      { t: at(0.2), transform: "translateX(0px)", easing: FEED_OUT },
      { t: E, transform: `translateX(${px(-1.2 * W)})` }
    ]);
    if (sm) {
      smearTrack(sm.in, [{ t0: 1, t1: Math.min(E - 1, enter + 60), mode: "lead", peak: Math.max(3, enter * 0.15) }], E, offsetMs);
      smearTrack(sm.out, [{ t0: at(0.2), t1: E - 1, mode: "trail" }], E, offsetMs);
    }
    // the parallax in the hold: the field drifts one way, the name and the balloon the other (the figure is the focus)
    // v12 (judge v11: the hold read as a still): further, and on the hold's glide (fast out of the hit, never stopping)
    const h0 = C + HITSTOP;
    const plane = ([ax, ay]) => (u) => `translate(${px(ax * W * u)}, ${px(ay * H * u)})`;
    for (const [n, f] of [[back, plane(HOLD_PLANES.back)], [front, plane(HOLD_PLANES.front)]]) {
      track(n, E, offsetMs, [{ t: 0, transform: f(0), easing: "linear" }, ...glideKeys(h0, X, f), { t: E, transform: f(1) }]);
    }

    // registration: the plates step in on twos, the light plate first, the cool plate a drawing later, the key last
    const t0 = Math.max(1, enter * 0.35), strikes = ex.strikes ?? [], amp = Math.max(6, 0.016 * H), apartMs = exitMs * 0.6;
    const base = { C, X, E, t0, strikes, amp, apartMs };
    plateEls.forEach((d, i) => track(d, E, offsetMs, plateKeys({ ...base, ...P[i ? "figB" : "figA"], appear: t0 + i * ON2, amp: amp * 0.8 })));
    track(tA, E, offsetMs, plateKeys({ ...base, ...P.nameA, appear: t0 + ON2 }));
    track(tB, E, offsetMs, plateKeys({ ...base, ...P.nameB, appear: t0 + 2 * ON2 }));
    // the key of the name: in last (a short stepped slide), squashed on the hit through the hit-stop
    titleEl.style.transformOrigin = "0% 60%";
    const keyFrom = [-26 * u, 10 * u];
    const tk = [{ t: 0, transform: tr(...keyFrom, "scale(1, 1)"), opacity: 0, easing: STEP }];
    const ks = convergeSteps(t0 + 3 * ON2, C, keyFrom, { n: Math.max(2, Math.round((C - t0 - 3 * ON2) / ON2)) });
    ks.slice(0, -1).forEach((s, i) => tk.push({ t: Math.max(s.t, tk.at(-1).t + 1), transform: tr(s.x, s.y, "scale(1, 1)"), opacity: 1, easing: STEP }));
    for (const c of contactKeys(C, { squash: [1.1, 0.86], over: [0.97, 1.04], settle: 300, pre: "translate(0px, 0px)" })) tk.push({ ...c, t: Math.max(c.t, tk.at(-1).t + 1), opacity: 1 });
    tk.push({ t: X, transform: tr(0, 0, "scale(1, 1)"), opacity: 1, easing: STEP });
    apartSteps(X, apartMs, [-40 * u, 0], 4).forEach((s, i) => i && tk.push({ t: Math.max(s.t, tk.at(-1).t + 1), transform: tr(s.x, s.y, "scale(1, 1)"), opacity: 1 - 0.25 * i, easing: STEP }));
    tk.push({ t: E, transform: tk.at(-1).transform, opacity: 0 });
    track(titleEl, E, offsetMs, tk);
    // the figure: printed in with the key plate (stepped), the contact on the hit
    const kIn = t0 + 2 * ON2;
    // v12: then he breathes ON TWOS through the hold (from his feet: the chest rises), at rest again by the exit
    const b0 = C + HITSTOP + 320, bEnd = Math.max(b0, X - ON2);
    const breathAt = (t) => { const p = t >= bEnd ? 0 : holdBreath(t, b0); return tr(0, -0.004 * H * p, `scale(${(1 - 0.006 * p).toFixed(4)}, ${(1 + 0.024 * p).toFixed(4)})`); };
    track(hitEl, E, offsetMs, [{ t: 0, transform: tr(-18 * u, 8 * u, "scale(1, 1)"), easing: STEP },
      { t: Math.max(kIn + 1, C - 2 * ON2), transform: tr(-6 * u, 3 * u, "scale(1, 1)"), easing: STEP },
      ...contactKeys(C, { squash: [1.05, 0.95], over: [0.985, 1.02], settle: 320, pre: "translate(0px, 0px)" }),
      ...twosKeys(b0 + 1, bEnd, breathAt).filter((k) => k.t > b0),
      { t: E, transform: "translate(0px, 0px) scale(1, 1)" }]);
    // v12: his plates slip a hair off register on each in-breath (the light plate up-left, the cool plate down-right) and
    // back in on the out-breath: the press's pulse, on twos, under the strikes and the exit (their own element)
    plateCvs.forEach((c, i) => {
      const dir = i ? [1, 0.6] : [-1, -0.6], amp = (i ? 1.2 : 1.6) * reg;
      track(c, E, offsetMs, [{ t: 0, transform: tr(0, 0), easing: STEP }, ...twosKeys(b0 + 1, bEnd, (t) => { const p = t >= bEnd ? 0 : holdBreath(t, b0); return tr(dir[0] * amp * p, dir[1] * amp * p); }).filter((k) => k.t > b0), { t: E, transform: tr(0, 0) }]);
    });
    for (const n of layers) track(n, E, offsetMs, [{ t: 0, opacity: 0, easing: STEP }, { t: kIn, opacity: 1 }, { t: E, opacity: 1 }]);
    // the caption: stamped on after the hit (two drawings: big, then home)
    if (kick) track(kick, E, offsetMs, [{ t: 0, transform: "rotate(-2deg) scale(1.25)", opacity: 0, easing: STEP }, { t: C + HITSTOP + 60, transform: "rotate(-5deg) scale(1.18)", opacity: 1, easing: STEP },
      { t: C + HITSTOP + 60 + ON2, transform: "rotate(-1deg) scale(0.97)", opacity: 1, easing: STEP }, { t: C + HITSTOP + 60 + 2 * ON2, transform: "rotate(-2deg) scale(1)", opacity: 1, easing: STEP },
      { t: E, transform: "rotate(-2deg) scale(1)", opacity: 1 }]);
    // the balloon: printed in on twos (three drawings), its words read whole
    if (b) {
      const a0 = Math.max(ex.balloonAt, C + HITSTOP + 100);
      track(b.pop, E, offsetMs, [{ t: 0, transform: "scale(0.4)", opacity: 0, easing: STEP }, { t: a0, transform: "scale(0.72) rotate(-3deg)", opacity: 1, easing: STEP },
        { t: a0 + ON2, transform: "scale(1.07) rotate(1deg)", opacity: 1, easing: STEP }, { t: a0 + 2 * ON2, transform: "scale(1) rotate(0deg)", opacity: 1, easing: STEP },
        { t: E, transform: "scale(1) rotate(0deg)", opacity: 1 }]);
    }
    track(words, E, offsetMs, [{ t: 0, opacity: 1 }, { t: X, opacity: 1, easing: "linear" }, { t: Math.min(E, X + 120), opacity: 0 }, { t: E, opacity: 0 }]);
    // the strikes: the stage kicks two drawings with the plates (a slap of the press)
    // (one-off accents: nothing else moves the stage)
    for (const t of strikes) {
      if (t + ON2 * 4 > X) continue;
      once(stage, [{ transform: tr(0.006 * H, 0.004 * H), easing: STEP }, { transform: tr(-0.003 * H, -0.002 * H), offset: 1 / 3, easing: STEP },
        { transform: "translate(0px, 0px)", offset: 2 / 3 }, { transform: "translate(0px, 0px)" }], t, 3 * ON2, offsetMs, "linear");
    }
    // the camera: rolled while the plates come in, straightened by the snap, then one slow roll and push over the sheet
    // v12 (judge v11: the hold read as a still): the hold's move is the glide (out of the hit faster, never stopping), a
    // bigger roll, push and truck (holdCam)
    cam.style.transformOrigin = `${px(g.head.x)} ${px(g.head.y)}`;
    const camAt = (q) => `translate(${px(q.x * W)}, ${px(q.y * H)}) rotate(${q.deg.toFixed(3)}deg) scale(${q.s.toFixed(4)})`;
    track(cam, E, offsetMs, [
      { t: 0, transform: "translate(0px, 0px) rotate(-1.6deg) scale(1)", easing: "cubic-bezier(.3,0,.6,1)" },
      { t: Math.max(1, C - 1), transform: `translate(0px, 0px) rotate(-0.9deg) scale(1.008)`, easing: STEP },
      { t: C, transform: camAt(holdCam(0, k)), easing: "linear" },
      ...glideKeys(h0, X, (v) => camAt(holdCam(v, k))),
      { t: E, transform: camAt(holdCam(1, k)) }
    ]);
    return lay;
  }
};
/** The sheet's overscan (px a side): the camera's roll and the parallax never show its edge. */
export function overscan(W, H) { return Math.round(Math.max(W, H) * 0.045); }
