// Intro variant "smash" v4: HEARTBEAT in a CINEMA FRAME (dev/intro-variants-v4.md; v3: dev/intro-variants-v3.md; score:
// intro-score.mjs smashScore). Tension, then the release, then the heart settling: the screen cuts to black and a letterbox
// SLIT opens on the character's eyes (an extreme close-up); a HEARTBEAT accelerates into the hit (the score's `heart`:
// every beat thumps the camera, the slit narrows a notch, the heart's TRACE in the upper bar spikes; a low growl stands
// big in the lower bar; a glint crosses the slit); on the hit the bars fly apart, but only to a LETTERBOX: the camera
// SMASH-ZOOMS out to the splash between them, focus lines round a face kept clear. After the hit the frame is a film's:
// the figure stands centred between two black bars, the NAME is lettered IN the lower bar (yellow on black, the title plate
// standing up over the bar's edge), the heart's trace keeps running in the upper bar, the balloon hangs on the upper bar
// beside the head, its tail down to the mouth. The hold is the heart SLOWING DOWN (`pulses`, lub-dub, the gaps growing):
// on every lub the bars squeeze in, the camera thumps, a paper ring pulses out from the chest, the trace spikes, the name
// bumps, the focus lines change; the quote is read in CHUNKS on the lubs (`chunks`); the sound words land on lubs; and,
// once the quote is read, the EYE-CATCH again (`inserts`, on a lub): the bars snap back to the slit on the eyes (the name
// riding its bar under them), then the frame opens again. The exit closes on the eyes: the camera pushes back in as the
// bars close to the slit, one last beat, black, the scene fades back.
// Motion, one track per layer: bars = the shutter (the slit's notches, the letterbox, the squeezes, the inserts, the close;
// opacity at the very end); cam = the close-up, the heart's thumps, the smash, the pulses, the inserts, the return; stage =
// the clash shake; trace strip = one scroll; trace head = a flash per beat; rings = one pulse each per third lub; name = the
// crash, then a bump per lub; plate = a stamp; balloon = hidden during the inserts and the return, a bump per lub (its pop
// is the pop layer's); words layer = hidden with it; lines = one set shown per pulse; speeds box = a flare per lub;
// figure = a slow drift.
import { lengthShare } from "./vs-layout.mjs";
import { MODULE_ID } from "../constants.mjs";
import { el, svgEl, px, anim, track, once, EASE_OUT, EASE_IN, edgeWidth, smearEdge, smearTrack, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, surfaceCanvas, panelSpec, mouthOf, layerEl, INK, PAPER, waapi } from "./intro-kit.mjs";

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
    // v5 (judge v4 D9: the growl was cut by the bar as it opened): it has left before the bars fly
    return { key, w, t, opts: { lang: "en", seed: key, magnitude: 0.7, space: "screen", size: H * 0.07, fit: "exact", keepInView: false, flash: false, alt: " ", rotation: 0, hold: Math.max(200, fly - t - 420) } };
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

/** The heart's trace (an ECG strip): one beat's shape [ms from the beat, height as a share of the beat's amplitude]. */
const BEAT = [[-60, 0], [-24, -0.12], [0, 1], [28, -0.45], [60, 0], [220, 0], [300, 0.2], [400, 0]];
/** The trace's path over the whole show: x = lead + t x v (px per ms), y = base - height x amp; beats = [[t, amp share]]. */
export function tracePath(beats, endMs, v, lead, base, amp) {
  return tracePoints(beats, endMs).map(([t, y], i) => `${i ? "L" : "M"} ${(lead + t * v).toFixed(1)} ${(base - y * amp).toFixed(1)}`).join(" ");
}
/** The trace's points [[ms, height share]] over the whole show (the path above and the write head's ride follow them). */
export function tracePoints(beats, endMs) {
  const pts = [[0, 0]];
  for (const [t, a] of [...beats].sort((p, q) => p[0] - q[0])) {
    for (const [dt, y] of BEAT) {
      const tt = t + dt;
      if (tt <= pts.at(-1)[0] + 1) continue;                                     // a beat too close to the one before: cut short
      pts.push([tt, y * a]);
    }
  }
  pts.push([Math.max(endMs, pts.at(-1)[0] + 1), 0]);
  return pts;
}
/** v8 (owner on v7: «The pulse marker (ECG line) somehow breaks off oddly on both sides»): the trace window's mask, box px:
 *  the old end of the trace fades out over `fade` px (phosphor dying away, not a cut), the new end stops exactly at the
 *  write head (x = w0) where the head rides it. */
export const traceMask = (w0, fade) => `linear-gradient(to right, transparent 0px, #000 ${Math.round(fade)}px, #000 ${Math.round(w0)}px, transparent ${Math.round(w0) + 1}px)`;

export const closeZoom = (g, H) => Math.min(2.8, Math.max(1.8, (0.5 * H) / Math.max(1, g.h * (g.kind === "frame" ? 0.3 : 0.15))),
  // v8 (judge v7 S5: the no-pose slit was a soft crop): never blown up past ~1.6 screen px per picture px
  g.sh > 0 && g.h > 0 ? Math.max(1.25, (1.6 * g.sh) / g.h) : Infinity);

export const smash = {
  id: "smash",
  dupDir: -1,
  letters: false,
  // the release: a black-and-white panel round the face, then two shock rings (v5, judge v4 shared item 2: the lines and
  // the colour split were cut-in's; a heart's hit is a beat going out; a big subject box keeps the face itself clear: D7)
  impact: Object.freeze({ kind: "shock", tone: "volt", magnitude: 1.05,
    // v8 (judge v7: the 1-frame white star of the ink frame; S2: the ring held 7 frames, then cut out in one): the
    // heart's shock is a chromatic split (the volt through the picture), and its PULSE RING is smash's own DOM ring,
    // eased out from the eyes over the beat (it never cuts out)
    frames: [{ type: "chroma", ticks: 2 }, { type: "chroma", ticks: 2 }] }),
  // v5 (judge v4 shared item 4): the heart's words throb in hot yellow-orange, popping out on the beat, square to the frame
  wordLook: Object.freeze({ id: "smash", colors: ["#fff27a", "#ffc23a", "#ff8a1e"], in: "pop", holdKind: "throb", out: "dissolve", rotation: () => 0, size: 1.1 }),
  hitBox: { side: 0.3, mx: 0.2, my: 0.2 },
  /** Words prepare measures ahead (the bar's growl). */
  extraWords: (L, seed, H, tl) => { const v = barWord(L, seed, H, tl); return v ? [{ text: v.w.text, opts: { ...v.w.play, ...v.opts } }] : []; },
  surfaces: (W, H, pal, comp, g) => [panelSpec(W, H, pal, comp, g)],
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, rib, seed, layers: { dim, cam, stage, over } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    dim.style.display = "none";                                                    // the splash covers the scene
    const LB = comp.letterbox;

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
    // the heart's rings: paper rings pulsing out from the chest behind the figure (three, taking turns)
    // v5 (judge v4: the rings were too subtle at table distance): bigger, thicker, opaque
    const chest = { x: face.x, y: Math.min(H - LB - 0.1 * H, face.y + (g.kind === "frame" ? 0.25 : 0.17) * g.h) }, D = 0.62 * H;
    const rings = reduced || !ex.pulses.length ? [] : [0, 1, 2].map(() => {
      const n = el("div", "mth-in-ring");
      Object.assign(n.style, { left: px(chest.x - D / 2), top: px(chest.y - D / 2), width: px(D), height: px(D), borderWidth: px(Math.max(5, 0.014 * H)) });
      return n;
    });
    stage.append(...rings);
    const hitRing = reduced ? null : el("div", "mth-in-ring");
    if (hitRing) Object.assign(hitRing.style, { left: px(face.x - 0.25 * H), top: px(face.y - 0.25 * H), width: px(0.5 * H), height: px(0.5 * H), borderWidth: px(Math.max(6, 0.016 * H)) });
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    fig.canvas.className = "mth-in-pic";
    const beat = el("div", "mth-in-drift");                                     // v6: the lurch on every lub (its own layer)
    figEl.append(fig.canvas); beat.append(figEl); drift.append(beat); stage.append(drift);
    if (hitRing) stage.append(hitRing);                                         // over him: the shock comes off his eyes
    beat.style.transformOrigin = `${px(g.head.x)} ${px(H)}`;
    drift.style.transformOrigin = `${px(g.head.x)} ${px(H)}`;
    const words = layerEl();                                                    // the sound words: inside the composition
    stage.append(words);

    // the shutter: two ink bars with a paper keyline on their inner edges; after the hit they stay as the letterbox
    const gEdge = edgeWidth(W, H), half = H / 2 + 2;
    const bars = el("div", "mth-in-bars");
    const top = el("div", "mth-in-bar is-top"), bot = el("div", "mth-in-bar is-bot");
    Object.assign(top.style, { left: "0px", top: "0px", width: px(W), height: px(half) });
    Object.assign(bot.style, { left: "0px", top: px(H - half), width: px(W), height: px(half) });
    for (const bar of [top, bot]) { const line = el("div", "mth-in-barline"); line.style.height = px(gEdge); bar.append(line); }
    // v8 (owner: the bars' edges were bare cuts moving): the shutter's inner edges smear on every big move: the paper keyline
    // itself stretches into teeth (inked, accent dashes) reaching into the slit: dragged out as the bars burst open, stretched
    // ahead as they snap shut
    const sm = reduced ? null : [
      smearEdge([-20, half], [W + 20, half], [0, 1], { reach: 0.09 * H, n: 36, inset: gEdge, seed: 41, fill: "#fffdf3", dash: pal.accent, line: Math.max(2, gEdge * 0.3) }),
      smearEdge([-20, 0], [W + 20, 0], [0, -1], { reach: 0.09 * H, n: 36, inset: gEdge, seed: 43, fill: "#fffdf3", dash: pal.accent, line: Math.max(2, gEdge * 0.3) })];
    if (sm) { top.append(sm[0]); bot.append(sm[1]); }
    bars.append(top, bot);
    const barLayer = layerEl();                                                 // the growl rides the lower bar (window px inside it, bar closed)
    Object.assign(barLayer.style, { inset: "auto", left: "0px", top: px(-(H - half)), width: px(W), height: px(H) });
    const nameLayer = layerEl("is-name");                                        // the name: window px when the bar stands as the letterbox
    Object.assign(nameLayer.style, { inset: "auto", left: "0px", top: px(-(H - LB)), width: px(W), height: px(H) });
    bot.append(barLayer, nameLayer);
    // the NAME lettered in the lower bar (rides it: into the letterbox at the hit, under the eyes in an insert, shut at the end)
    const span = ribbonSpan(W, rib);
    const els = ribbonEls(main, kicker), { ribbon, titleEl, kick } = els;
    ribbon.classList.add("is-bar");
    titleEl.style.transformOrigin = "50% 55%";
    nameLayer.append(ribbon);
    // the heart's trace in the upper bar, near its inner edge: a strip scrolling left under a fixed write head
    // v5 (judge v4: the trace was too subtle at table distance): the trace fills its bar (a higher swing, a thicker line)
    const amp = 0.058 * H, v = (0.3 * W) / 1000, traceY = half - 0.075 * H;     // bar px (the bar's own top is 0)
    const ecg = el("div", "mth-in-ecg"), win = el("div", "mth-in-ecgwin"), strip = el("div", "mth-in-ecgstrip"), headDot = el("div", "mth-in-ecgdot");
    const head = el("div", "mth-in-ecghead");                                     // v8: the write head rides the trace (its y), the dot flashes in it
    const gleam = el("div", "mth-in-gleam");
    Object.assign(gleam.style, { width: px(0.1 * W), height: px(H), transform: `translateX(${px(-0.4 * W)}) skewX(-20deg)` });
    if (!reduced) over.append(gleam);
    over.append(bars);
    // the static version: the finished frame, the bars standing as the letterbox
    if (reduced) { top.style.transform = `translateY(${px(-(half - LB))})`; bot.style.transform = `translateY(${px(half - LB)})`; }
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) over.append(b.balloon);                                              // on the frame: over the bars

    const bw = ribbonBw(H), lay = { words: { zones: [comp.menace(g)], parents: [words] }, keepOff: [] };
    let ecgBox = null;
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      // the bars (and the plate standing over the lower one) are off limits for the sound words
      lay.keepOff = [{ x: 0, y: 0, w: W, h: LB + 0.01 * H }, { x: 0, y: H - LB - t.kh - 0.02 * H, w: W, h: LB + t.kh + 0.02 * H }];
      let side = "right";
      if (b) {
        const r = comp.balloon(g, face);
        side = r.side;
        // on the upper bar: placed as high as it goes (its tail reaches down to the mouth)
        // v6 (judge v5 shared item 1): the film's own speech form, a black balloon keylined in the name's colour
        lay.balloon = layBalloon(b, W, H, { x: face.x, y: r.top }, r, r.side, mouthOf(g), { fill: INK, ink: pal.secLit, text: PAPER });
      }
      // the trace on the other side of the head from the balloon
      const clear = 0.07 * W + 0.04 * g.h;
      ecgBox = side === "right" ? { x0: 0.035 * W, x1: Math.max(0.24 * W, Math.min(0.45 * W, face.x - clear)) } : { x0: Math.min(0.76 * W, Math.max(0.55 * W, face.x + clear)), x1: 0.965 * W };
    };
    layoutText();
    onFonts(H, root, layoutText);
    {
      const w0 = ecgBox.x1 - ecgBox.x0, h0 = Math.min(amp * 2.5, LB - 0.004 * H);
      Object.assign(ecg.style, { left: px(ecgBox.x0), top: px(traceY - h0 / 2), width: px(w0), height: px(h0) });
      // v8: the window (masked: the old end fades, the new end stops at the head) inside an unclipped box; the head (a whole
      // dot, never cut) sits ON the trace's new end and rides it up and down with every beat
      const fade = Math.min(0.4 * w0, 0.09 * W);
      Object.assign(win.style, { left: "0px", top: "0px", width: px(w0 + 4), height: px(h0) });
      win.style.maskImage = win.style.webkitMaskImage = traceMask(w0, fade);
      const beats = reduced ? [] : [...ex.heart.map((t, i) => [t, 0.55 + 0.35 * (i + 1) / Math.max(1, ex.heart.length)]), [C - 70, 1.25],
        ...ex.pulses.flatMap((t, i) => [[t, 1], [t + ex.dubs[i], 0.5]]), ...ex.inserts.map((s) => [s.t, 1]), [X + (E - X) * 0.42, 0.7]];
      const sw = Math.max(4, 0.0085 * H), len = w0 + E * v + 10;
      const svg = svgEl("svg", { class: "mth-in-ecgsvg", width: len.toFixed(0), height: h0.toFixed(0), viewBox: `0 0 ${len.toFixed(0)} ${h0.toFixed(0)}` });
      const d = tracePath(beats, E, v, w0, h0 / 2 + amp * 0.2, amp);
      svg.append(svgEl("path", { d, fill: "none", stroke: pal.accent, "stroke-width": (sw * 1.6).toFixed(1), "stroke-linejoin": "round", transform: "translate(2 2)" }),
        svgEl("path", { d, fill: "none", stroke: "#fffdf3", "stroke-width": sw.toFixed(1), "stroke-linejoin": "round" }));
      strip.append(svg);
      const ds = Math.max(10, 0.022 * H);
      Object.assign(head.style, { left: px(w0), top: px(h0 / 2 + amp * 0.2) });
      Object.assign(headDot.style, { left: px(-ds / 2), top: px(-ds / 2), width: px(ds), height: px(ds) });
      head.append(headDot); win.append(strip); ecg.append(win, head);
      top.append(ecg);
      if (!reduced) track(head, E, offsetMs, tracePoints(beats, E).filter(([t]) => t <= E).map(([t, y]) => ({ t, transform: `translateY(${px(-y * amp)})`, easing: "linear" })));
    }

    if (!reduced) {
      const slit = SLIT * H, out = half - LB, sq = out - 0.016 * H;               // the letterbox and a squeeze (bar travel)
      const fly = Math.max(1, C - 70);
      // v5 exit (judge v4 D7: it repeated the insert): the END CARD. The bars close from the letterbox to black with the
      // camera pulling back; the name stays lettered on the black, the trace beats once more and goes flat; it all fades
      // out by E - 60 (judge v4: the name ghosted over the map after the fade)
      const shutAt = X + (E - X) * 0.4, last = X + (E - X) * 0.42, fadeAt = X + (E - X) * 0.72, gone = Math.max(fadeAt + 1, E - 60);
      const open = Math.min(170, fly - 1);
      const heart = ex.heart.filter((t) => t > open + 20 && t < fly - 20);
      // the room after a lub before the next thing (the next lub, an insert's snap, the exit)
      const roomAfter = (t) => Math.min(X, ...ex.pulses.filter((p) => p > t), ...ex.inserts.filter((s) => s.t > t).map((s) => s.t - 90)) - t;
      // the shutter: closed (a cut to black); the slit opens on the eyes and NARROWS a notch on every heartbeat; bursts open
      // to the LETTERBOX at the hit and squeezes in on every lub; snaps back to the slit for each insert; at the exit
      // closes to the slit, then shut, then fades
      for (const [bar, dd] of [[top, -1], [bot, 1]]) {
        const y = (k) => `translateY(${px(dd * slit * k)})`, at = (p) => `translateY(${px(dd * p)})`;
        const keys = [
          { t: 0, transform: y(0), opacity: 1, easing: EASE_OUT },
          { t: open, transform: y(0.5), opacity: 1 }
        ];
        heart.forEach((t, i) => {
          const k = 0.5 - (0.19 * (i + 1)) / Math.max(1, heart.length);
          keys.push({ t, transform: y(0.5 - (0.19 * i) / Math.max(1, heart.length)), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: t + 60, transform: y(k), opacity: 1 });
        });
        keys.push({ t: fly, transform: y(0.31), opacity: 1, easing: SMASH }, { t: fly + 170, transform: at(out + 0.02 * H), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" }, { t: fly + 300, transform: at(out), opacity: 1 });
        ex.pulses.forEach((p, i) => {
          const room = roomAfter(p), dub = ex.dubs[i];
          if (room < 140 || p < fly + 320) return;
          keys.push({ t: p, transform: at(out), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: p + 60, transform: at(sq), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" });
          if (dub + 110 < room - 20) keys.push({ t: p + dub, transform: at(out - 0.003 * H), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: p + dub + 50, transform: at(out - 0.009 * H), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" });
          keys.push({ t: p + Math.min(420, room - 20), transform: at(out), opacity: 1 });
        });
        for (const s of ex.inserts) keys.push(
          { t: s.t - 90, transform: at(out), opacity: 1, easing: "cubic-bezier(.5,0,.9,.5)" },
          { t: s.t, transform: y(0.5), opacity: 1, easing: "linear" },
          { t: s.t + s.ms - 40, transform: y(0.42), opacity: 1, easing: SMASH },
          { t: s.t + s.ms + 170, transform: at(out), opacity: 1 });
        keys.push({ t: X, transform: at(out), opacity: 1, easing: "cubic-bezier(.6,0,.3,1)" },
          { t: shutAt, transform: y(0), opacity: 1, easing: "linear" },
          { t: fadeAt, transform: y(0), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: gone, transform: y(0), opacity: 0, easing: "linear" },
          { t: E, transform: y(0), opacity: 0 });
        track(bar, E, offsetMs, keys.sort((p, q) => p.t - q.t));
        if (sm) smearTrack(sm[bar === top ? 0 : 1], [
          { t0: fly, t1: fly + 300, mode: "flick" },
          ...ex.inserts.flatMap((s) => [{ t0: s.t - 90, t1: s.t + 40, mode: "lead" }, { t0: s.t + s.ms - 40, t1: s.t + s.ms + 200, mode: "flick" }]),
          { t0: X, t1: Math.min(E - 1, shutAt + 40), mode: "lead" }].sort((p, q) => p.t0 - q.t0), E, offsetMs);
      }
      // the trace scrolls under its write head the whole show; the head flashes on every beat
      anim(strip, [{ transform: "translateX(0px)" }, { transform: `translateX(${px(-E * v)})` }], 0, E, offsetMs, "linear");
      const flashes = [...heart, C - 70, ...ex.pulses, ...ex.inserts.map((s) => s.t), last].sort((p, q) => p - q);
      // between the beats the figure breathes (judge v4 D3: a frozen screen between the late, slow beats)
      const breath = 1300, nb = Math.floor((X - C - 300) / breath);
      figEl.style.transformOrigin = "50% 100%";
      // v6 (judge v5 shared item 4: the breathing was not visible): a deeper breath, and he lurches on every lub (v7: deeper)
      for (const p of ex.pulses) { const room = roomAfter(p); if (p > C + 300 && room >= 200) once(beat, [{ transform: "scale(1, 1)" }, { transform: "scale(1.055, 1.085)", offset: 0.3 }, { transform: "scale(1, 1)" }], p, Math.min(320, room - 40), offsetMs, "cubic-bezier(.2,.7,.3,1)"); }
      if (nb >= 1) waapi(figEl, [{ transform: "scale(1, 1)" }, { transform: "scale(1.022, 1.034)" }], { duration: breath, delay: C + 300, iterations: nb, direction: "alternate", easing: "cubic-bezier(.45,0,.55,1)" }, offsetMs);
      flashes.forEach((t, i) => { const gap = (flashes[i + 1] ?? E) - t; if (gap > 40) once(headDot, [{ transform: "scale(2.2)", opacity: 1 }, { transform: "scale(1)", opacity: 0.55 }], t, Math.min(260, gap - 20), offsetMs, "cubic-bezier(.2,.7,.3,1)"); });
      // the gleam: a glint sweeps across the slit before the last heartbeats
      once(gleam, [{ transform: `translateX(${px(-0.15 * W)}) skewX(-20deg)`, opacity: 0.9 }, { transform: `translateX(${px(1.1 * W)}) skewX(-20deg)`, opacity: 0.9 }], Math.max(open, fly - 420), 260, offsetMs, "cubic-bezier(.5,0,.5,1)");
      // v7: and again across every insert's slit, against the camera's sweep (the eyes catch the light)
      for (const s of ex.inserts) once(gleam, [{ transform: `translateX(${px(1.1 * W)}) skewX(-20deg)`, opacity: 0.9 }, { transform: `translateX(${px(-0.15 * W)}) skewX(-20deg)`, opacity: 0.9 }], s.t + 80, Math.max(120, Math.min(300, s.ms - 120)), offsetMs, "cubic-bezier(.5,0,.5,1)");
      // the growl in the lower bar (LETR, on the shared clock; it leaves with the bar)
      // v6 (judge v5 D11: the growl was cut by its own bars as they opened): its layer is gone before the bars fly
      anim(barLayer, [{ opacity: 1 }, { opacity: 0 }], fly - 110, 90, offsetMs, "linear");
      const bwd = barWord(ctx.letters, seed, H, tl);
      if (bwd && ctx.letters?.play && offsetMs < bwd.t + bwd.opts.hold) {
        try { const h = ctx.letters.play(bwd.w.text, { ...bwd.w.play, ...bwd.opts, at: { x: W * 0.5, y: H / 2 + slit / 2 + 0.12 * H }, parent: barLayer, startAt: ctx.startPage + bwd.t }); if (h) (lay.handles ??= []).push(h); }
        catch (e) { console.warn(`${MODULE_ID} | intro bar word`, e); }
      }
      // the camera: one track. The eyes in the slit (the face zoomed, panning slowly), a thump on every heartbeat; the smash
      // out to the frame at the hit; the hold's lub-dub thumps; the inserts (a cut back to the eyes, a slow push, the smash
      // out again); the exit pushes back onto the eyes; once shut the composition is hidden (the black fades to the scene)
      const Z = closeZoom(g, H), k = lengthShare("intro", E), cs = 1.04 + 0.04 * k;
      const fx = face.x, ty = H / 2 - face.y, tx = W / 2 - fx, pan = 0.035 * W;
      const close = (sc, dx = 0) => `translate(${px(tx + dx)}, ${px(ty)}) scale(${sc.toFixed(4)})`;
      const wide = (t) => { const vv = Math.min(1, Math.max(0, (t - C) / Math.max(1, X - C))); return 1 + (cs - 1) * vv; };
      const ct = (sc) => `translate(0px, 0px) scale(${sc.toFixed(4)})`;
      const pre = (t) => { const vv = Math.min(1, Math.max(0, t / Math.max(1, fly))); return { sc: Z * (1 + 0.2 * vv * vv), dx: pan * (1 - 2 * vv) }; };
      cam.style.transformOrigin = `${px(fx)} ${px(face.y)}`;
      const ck = [{ t: 0, transform: close(Z, pan), opacity: 1 }];
      heart.forEach((t, i) => {
        const gap = (heart[i + 1] ?? fly) - t, a = pre(t), b2 = pre(t + Math.min(70, gap * 0.4)), c2 = pre(t + Math.min(220, gap - 10));
        ck.push({ t, transform: close(a.sc, a.dx), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" },
          { t: t + Math.min(70, gap * 0.4), transform: close(b2.sc * 1.05, b2.dx), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" },
          { t: t + Math.min(220, gap - 10), transform: close(c2.sc, c2.dx), opacity: 1, easing: "linear" });
      });
      const f = pre(fly);
      ck.push({ t: fly, transform: close(f.sc, f.dx), opacity: 1, easing: SMASH }, { t: C + 280, transform: ct(wide(C + 280)), opacity: 1, easing: "linear" });
      // a lub-dub: two thumps, squeezed into the room before the next lub (the heart slows: the later ones breathe)
      ex.pulses.forEach((p, i) => {
        const room = roomAfter(p), dub = ex.dubs[i];
        if (room < 140 || p < C + 290) return;
        const end = Math.min(room - 20, Math.max(dub + 160, 420));
        ck.push({ t: p, transform: ct(wide(p)), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" },
          { t: p + 70, transform: ct(wide(p + 70) * 1.03), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" });
        if (dub + 120 < end) ck.push({ t: p + dub, transform: ct(wide(p + dub)), opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" },
          { t: p + dub + 60, transform: ct(wide(p + dub + 60) * 1.015), opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" });
        ck.push({ t: p + end, transform: ct(wide(p + end)), opacity: 1, easing: "linear" });
      });
      for (const s of ex.inserts) ck.push(
        { t: s.t - 90, transform: ct(wide(s.t - 90)), opacity: 1, easing: "steps(1, end)" },
        // v7 (judge v6: the insert read as a held crop): the camera SWEEPS across the eyes (wider pan, a steady push)
        // v8 (judge v7 S1: still read as a held crop): a sweep twice as wide and a deeper push, eased so it is moving the
        // whole time (it never settles before the smash out)
        { t: s.t, transform: close(Z * 1.02, pan * 2.6), opacity: 1, easing: "cubic-bezier(.35,.1,.65,.9)" },
        { t: s.t + s.ms - 40, transform: close(Z * 1.32, -pan * 2.6), opacity: 1, easing: SMASH },
        { t: s.t + s.ms + 160, transform: ct(wide(s.t + s.ms + 160)), opacity: 1, easing: "linear" });
      ck.push({ t: X, transform: ct(wide(X)), opacity: 1, easing: "cubic-bezier(.3,0,.4,1)" },
        { t: shutAt, transform: ct(wide(X) * 0.93), opacity: 1, easing: "steps(1, end)" },
        { t: Math.min(E, shutAt + 20), transform: ct(wide(X) * 0.93), opacity: 0 },
        { t: E, transform: ct(wide(X) * 0.93), opacity: 0 });
      track(cam, E, offsetMs, ck.sort((p, q) => p.t - q.t));
      anim(push, [{ transform: "scale(1)" }, { transform: "scale(1.1)" }], 0, E, offsetMs, "linear");
      // v8 (judge v7 S2: the LETR ring held 7 frames, then cut out in one): the hit's pulse ring is our own: it goes out
      // from the eyes, thinning and fading as it grows (eased, never cut)
      if (hitRing) once(hitRing, [{ transform: "scale(0.15)", opacity: 1 }, { transform: "scale(1)", opacity: 0.9, offset: 0.35 }, { transform: "scale(2.1)", opacity: 0 }], C - 20, 560, offsetMs, "cubic-bezier(.12,.7,.3,1)");
      // the rings: one per lub from the chest, taking turns
      ex.pulses.forEach((p, i) => {
        if (p < C + 290) return;
        const n = rings[i % rings.length], nextSame = ex.pulses[i + rings.length] ?? E, ms = Math.min(820, nextSame - p - 20, E - p);
        if (n && ms > 200) once(n, [{ transform: "scale(0.22)", opacity: 1 }, { transform: "scale(0.9)", opacity: 0.85, offset: 0.4 }, { transform: "scale(1.8)", opacity: 0 }], p, ms, offsetMs, "cubic-bezier(.15,.7,.3,1)");
      });
      // the sound words: hidden while the camera is on the eyes (the inserts); the balloon STAYS over the slit through an
      // insert (v5, judge v4 D2: the insert took the quote away as it completed); both go as the end card closes
      const hideKeys = (inserts) => {
        const keys = [{ t: 0, opacity: 1 }];
        if (inserts) for (const s of ex.inserts) keys.push({ t: s.t - 90, opacity: 1, easing: "steps(1, end)" }, { t: s.t - 80, opacity: 0 }, { t: s.t + s.ms + 60, opacity: 0, easing: "linear" }, { t: s.t + s.ms + 200, opacity: 1 });
        keys.push({ t: X, opacity: 1, easing: "linear" }, { t: Math.min(E, X + 120), opacity: 0 }, { t: E, opacity: 0 });
        return keys;
      };
      // v6 (judge v5 D6: a long quote was gone 1.7 s after it was complete): the balloon stays over the end card (it is on
      // the frame, over the bars) until the card fades
      if (b) track(b.balloon, E, offsetMs, [{ t: 0, opacity: 1 }, { t: fadeAt, opacity: 1, easing: "linear" }, { t: gone, opacity: 0 }, { t: E, opacity: 0 }]);
      track(words, E, offsetMs, hideKeys(true));
      // the focus lines: shown from the smash, one set per pulse (a new set on every lub), flaring on the lub
      if (lines.length) {
        const cuts = [C + 160, ...ex.pulses.filter((p) => p > C + 170), X];
        lines.forEach((ln, i) => {
          const keys = [{ t: 0, opacity: 0, easing: "steps(1, end)" }];
          for (let j = 0; j + 1 < cuts.length; j++) keys.push({ t: cuts[j], opacity: j % lines.length === i ? 1 : 0, easing: "steps(1, end)" });
          keys.push({ t: X, opacity: 0 }, { t: E, opacity: 0 });
          track(ln, E, offsetMs, keys);
        });
        const sk = [{ t: 0, opacity: 0.5 }];
        for (const p of ex.pulses) { const room = roomAfter(p); if (room >= 140) sk.push({ t: p, opacity: 0.5, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: p + 60, opacity: 0.95, easing: "cubic-bezier(.4,0,.6,1)" }, { t: p + Math.min(360, room - 20), opacity: 0.5 }); }
        sk.push({ t: E, opacity: 0.5 });
        track(speeds, E, offsetMs, sk);
      }
      anim(drift, [{ transform: "none" }, { transform: `translate(${px(0.008 * W)}, ${px(-0.008 * H)}) scale(1.03)` }], C, Math.max(1, E - C), offsetMs, "linear");
      // the focus lines turn slowly round the face the whole hold (never a still frame between the beats)
      if (lines.length) { speeds.style.transformOrigin = `${px(face.x)} ${px(face.y)}`; anim(speeds, [{ transform: "rotate(0deg)" }, { transform: `rotate(${(4 + 0.8 * (E - C) / 1000).toFixed(2)}deg)` }], C, Math.max(1, E - C), offsetMs, "linear"); }
      // the name crashes into the bar from huge; a bump on every lub; the plate stamps up over the bar's edge
      // v5 (judge v4 D9: buried under the hit's lines): the name crashes in once the impact has gone
      const crash = C + 290;                                                       // v6: after the impact's rings (judge v5: a frame over the name)
      anim(titleEl, [{ transform: "scale(3.2)", opacity: 0 }, { transform: "scale(0.93)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }], crash, 300, offsetMs, "cubic-bezier(.2,.9,.25,1)");
      // v8 (judge v7 S3: the end card was held still for 0.25 s): on the black the name keeps coming at you, a slow push
      once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.07)" }], X + 20, Math.max(1, E - X - 21), offsetMs, "cubic-bezier(.3,0,.7,1)");
      if (kick) anim(kick, [{ transform: "translateY(60%) scale(1.5)", opacity: 0 }, { transform: "translateY(-6%) scale(0.95)", opacity: 1, offset: 0.55 }, { transform: "translateY(0%) scale(1)", opacity: 1 }], crash + 200, 240, offsetMs);
      for (const p of ex.pulses) {
        const room = roomAfter(p);
        if (p >= crash + 320 && room >= 140) once(titleEl, [{ transform: "scale(1)" }, { transform: "scale(1.05)", offset: 0.3 }, { transform: "scale(1)", offset: 0.55 }, { transform: "scale(1.025)", offset: 0.72 }, { transform: "scale(1)" }], p + 20, Math.min(330, room - 40), offsetMs);
      }
      if (b) {
        const at = Math.max(ex.balloonAt, C + 280);
        // squash and stretch: it bursts out flat, stretches past its shape, settles; the words come in chunks on the lubs
        anim(b.pop, [{ transform: "scale(0.2, 0.2)", opacity: 0 }, { transform: "scale(1.16, 0.84)", opacity: 1, offset: 0.42 }, { transform: "scale(0.94, 1.08)", opacity: 1, offset: 0.7 }, { transform: "scale(1, 1)", opacity: 1 }], at, 300, offsetMs);
        const ws = [...b.quoteEl.querySelectorAll(".mth-in-word")];
        for (const c of ex.chunks.length ? ex.chunks : [{ at, from: 0, to: ws.length }]) ws.slice(c.from, c.to).forEach((w, j) => anim(w, [{ opacity: 0, transform: "translateY(0.25em)" }, { opacity: 1, transform: "translateY(0em)" }], Math.max(at + 60, c.at) + j * 35, 120, offsetMs, "cubic-bezier(.2,.8,.3,1)"));
        // a bump on every lub after its pop (the balloon beats with him)
        for (const p of ex.pulses) {
          const room = roomAfter(p);
          if (p >= at + 320 && room >= 160) once(b.pop, [{ transform: "scale(1, 1)" }, { transform: "scale(1.04, 0.97)", offset: 0.3 }, { transform: "scale(1, 1)" }], p, Math.min(260, room - 40), offsetMs);
        }
      }
      // the clash shake (a heavy one: the zoom lands)
      const s = Math.max(4, Math.min(W, H) * 0.009);
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.6)})` }, { transform: `translate(${px(s * 0.8)}, ${px(-s * 0.5)})` }, { transform: `translate(${px(-s * 0.4)}, ${px(s * 0.3)})` }, { transform: "none" }], C + 40, 260, offsetMs, "linear");
    }
    return lay;
  }
};
