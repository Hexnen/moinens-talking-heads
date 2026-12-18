// v10 (dev/intro-variants-v10.md, critique A1-A7): the shared impact grammar on the struck figure, the NAME slammed into
// its bar ON the hit and held through the hit-stop, the figure's contact / misregistration / light sweep, a slower heart
// (fewer, heavier lubs, one eye-catch at most), and a real END CARD: the bars close to black round a huge name while the
// balloon leaves with the frame. The ECG trace, the glints and the pulse rings (pictograms of a heart) are gone.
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
import { el, svgEl, px, anim, animAfter, track, once, EASE_OUT, EASE_IN, edgeWidth, smearEdge, smearTrack, ribbonEls, ribbonSpan, ribbonBw, layRibbon,
  balloonEls, layBalloon, onFonts, figureCanvas, figureLayers, figureFx, contactKeys, HITSTOP, glideKeys, IMPACT, surfaceCanvas, panelSpec, mouthOf, layerEl, INK, PAPER, waapi } from "./intro-kit.mjs";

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

export const closeZoom = (g, H) => Math.min(2.8, Math.max(1.8, (0.5 * H) / Math.max(1, g.h * (g.kind === "frame" ? 0.3 : 0.15))),
  // v8 (judge v7 S5: the no-pose slit was a soft crop): never blown up past ~1.6 screen px per picture px
  g.sh > 0 && g.h > 0 ? Math.max(1.25, (1.6 * g.sh) / g.h) : Infinity);

export const smash = {
  id: "smash",
  dupDir: -1,
  letters: false,
  // v10 (critique A3, owner 2026-11-27 item 4): the shared grammar (slam, the figure's shadow frame, focus lines), radial
  impact: IMPACT,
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
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const drift = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    Object.assign(figEl.style, { left: px(fig.x), top: px(fig.y), width: px(fig.w), height: px(fig.h) });
    const beat = el("div", "mth-in-drift"), hitEl = el("div", "mth-in-drift");    // v6: the lurch on every lub; v10: the contact
    figEl.append(...figureLayers(fig)); hitEl.append(figEl); beat.append(hitEl); drift.append(beat); stage.append(drift);
    const ffx = reduced ? null : figureFx(figEl, fig, pal, g);
    hitEl.style.transformOrigin = `${px(face.x)} ${px(Math.min(H, g.y + g.h))}`;
    beat.style.transformOrigin = `${px(g.head.x)} ${px(H)}`;
    drift.style.transformOrigin = `${px(g.head.x)} ${px(H)}`;
    const words = layerEl();                                                    // the sound words: inside the composition
    const near = el("div", "mth-in-drift");                                     // v11: the near plane of the moving hold
    near.append(words); stage.append(near);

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
      smearEdge([-20, half], [W + 20, half], [0, 1], { reach: 0.09 * H, inset: gEdge, fill: "#fffdf3", dash: pal.accent, line: Math.max(2, gEdge * 0.3) }),
      smearEdge([-20, 0], [W + 20, 0], [0, -1], { reach: 0.09 * H, inset: gEdge, fill: "#fffdf3", dash: pal.accent, line: Math.max(2, gEdge * 0.3) })];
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
    over.append(bars);
    // the static version: the finished frame, the bars standing as the letterbox
    if (reduced) { top.style.transform = `translateY(${px(-(half - LB))})`; bot.style.transform = `translateY(${px(half - LB)})`; }
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) over.append(b.balloon);                                              // on the frame: over the bars

    const bw = ribbonBw(H), lay = { words: { zones: [comp.menace(g)], parents: [words] }, keepOff: [] };
    const layoutText = () => {
      const t = layRibbon(els, W, H, rib, comp.text(g), span, bw);
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox;
      // the bars (and the plate standing over the lower one) are off limits for the sound words
      lay.keepOff = [{ x: 0, y: 0, w: W, h: LB + 0.01 * H }, { x: 0, y: H - LB - t.kh - 0.02 * H, w: W, h: LB + t.kh + 0.02 * H }];
      if (b) {
        const r = comp.balloon(g, face);
        // on the upper bar: placed as high as it goes (its tail reaches down to the mouth)
        // v6 (judge v5 shared item 1): the film's own speech form, a black balloon keylined in the name's colour
        lay.balloon = layBalloon(b, W, H, { x: face.x, y: r.top }, r, r.side, mouthOf(g), { fill: INK, ink: pal.secLit, text: PAPER });
      }
    };
    layoutText();
    onFonts(H, root, layoutText);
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
      // between the beats the figure breathes (judge v4 D3: a frozen screen between the late, slow beats)
      const breath = 1300, nb = Math.floor((X - C - 300) / breath);
      figEl.style.transformOrigin = "50% 100%";
      // v6 (judge v5 shared item 4: the breathing was not visible): a deeper breath, and he lurches on every lub (v7: deeper)
      for (const p of ex.pulses) { const room = roomAfter(p); if (p > C + 300 && room >= 200) once(beat, [{ transform: "scale(1, 1)" }, { transform: "scale(1.055, 1.085)", offset: 0.3 }, { transform: "scale(1, 1)" }], p, Math.min(320, room - 40), offsetMs, "cubic-bezier(.2,.7,.3,1)"); }
      if (nb >= 1) waapi(figEl, [{ transform: "scale(1, 1)" }, { transform: "scale(1.022, 1.034)" }], { duration: breath, delay: C + 300, iterations: nb, direction: "alternate", easing: "cubic-bezier(.45,0,.55,1)" }, offsetMs);
      // v10 (critique A2): the contact: he takes the hit (squash, held through the hit-stop, overshoot, settle); the print
      // slips and the light sweeps him on the release
      track(hitEl, E, offsetMs, [{ t: 0, transform: "scale(1, 1)" }, { t: Math.max(1, C - 1), transform: "scale(1, 1)" }, ...contactKeys(C), { t: E, transform: "scale(1, 1)" }]);
      ffx?.play(C, E, offsetMs, this.dupDir);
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
      // v11 (critique A7, the moving hold): ONE camera move from the settle to the exit, the planes at their own rates: the
      // camera trucks toward the balloon's side (dir), the far panel (rays) slides with it, he drifts a little against it,
      // the near plane (the sound words) more; the focus lines between him and the panel; the frame (bars, name) stays
      const hold0 = C + HITSTOP + 220, dir = lay.balloon && lay.balloon.x + lay.balloon.w / 2 < face.x ? -1 : 1;
      // (it2: the first amounts did not read; the slide is kept inside the panel's overscan at the side it uncovers)
      const bx = Math.min(0.04 * W, 0.8 * 0.1 * (dir > 0 ? g.head.x : W - g.head.x));
      const bgAt = (u) => `translate(${px(dir * bx * u)}, 0px) scale(${(1.03 + 0.1 * u).toFixed(4)})`;
      track(push, E, offsetMs, [{ t: 0, transform: "translate(0px, 0px) scale(1)", easing: "linear" }, ...glideKeys(hold0, X, bgAt), { t: E, transform: bgAt(1) }]);
      const nearAt = (u) => `translateX(${px(-dir * 0.045 * W * u)})`;
      track(near, E, offsetMs, [{ t: 0, transform: nearAt(0) }, ...glideKeys(hold0, X, nearAt), { t: E, transform: nearAt(1) }]);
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
      // v10 (critique A7: the end card pointed a balloon at empty black): the balloon leaves with the frame as the bars close
      // v11: it rides with him through the moving hold (its tail stays on his mouth)
      const bAt = (u, y = 0) => `translate(${px(-dir * 0.02 * W * u)}, ${px(y)})`;   // (sideways only: it sits on the top bar)
      if (b) track(b.balloon, E, offsetMs, [{ t: 0, opacity: 1, transform: bAt(0) }, ...glideKeys(hold0, X, (u) => bAt(u)).map((k) => ({ ...k, opacity: 1 })), { t: X, opacity: 1, transform: bAt(1), easing: EASE_IN },
        { t: Math.min(E, X + Math.max(80, (shutAt - X) * 0.9)), opacity: 0, transform: bAt(1, -0.06 * H) }, { t: E, opacity: 0, transform: bAt(1, -0.06 * H) }]);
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
      const figAt = (u) => `translate(${px(-dir * 0.02 * W * u)}, ${px(-0.012 * H * u)}) scale(${(1 + 0.045 * u).toFixed(4)})`;
      track(drift, E, offsetMs, [{ t: 0, transform: figAt(0) }, ...glideKeys(hold0, X, figAt), { t: E, transform: figAt(1) }]);
      // the focus lines turn slowly round the face the whole hold (never a still frame between the beats), sliding between
      // him and the panel
      if (lines.length) {
        speeds.style.transformOrigin = `${px(face.x)} ${px(face.y)}`;
        const rot = 4 + (0.8 * (E - C)) / 1000, lnAt = (u) => `translateX(${px(dir * 0.006 * W * u)}) rotate(${(rot * u).toFixed(3)}deg)`;
        track(speeds, E, offsetMs, [{ t: 0, transform: lnAt(0) }, ...glideKeys(C, X, lnAt), { t: E, transform: lnAt(1) }]);
      }
      // v10 (critique A4/A7): the name SLAMS into its bar ON the hit (from huge, held through the hit-stop, settling), a bump
      // on the lubs; the END CARD: as the bars close to black the name grows to own the screen (as wide as the window
      // allows), then pushes on slowly; the plate stamps up after the slam
      const crash = C, endK = Math.max(1, Math.min(1.9, (0.9 * W) / Math.max(1, lay.titleBox?.w ?? W), (0.3 * H) / Math.max(1, lay.titleBox?.h ?? H)));
      const nk = [{ t: 0, transform: "scale(3.2)", opacity: 0 }, { t: Math.max(1, C - 140), transform: "scale(3.2)", opacity: 0, easing: "cubic-bezier(.6,0,.9,.5)" },
        { t: C, transform: "scale(1.1)", opacity: 1, easing: "steps(1, end)" }, { t: C + HITSTOP, transform: "scale(1.1)", opacity: 1, easing: EASE_OUT }, { t: C + HITSTOP + 220, transform: "scale(1)", opacity: 1 }];
      for (const p of ex.pulses) {
        const room = roomAfter(p);
        if (p >= C + HITSTOP + 320 && room >= 200) nk.push({ t: p + 20, transform: "scale(1)", opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }, { t: p + 90, transform: "scale(1.05)", opacity: 1, easing: "cubic-bezier(.4,0,.6,1)" }, { t: p + Math.min(330, room - 40), transform: "scale(1)", opacity: 1 });
      }
      nk.push({ t: X, transform: "scale(1)", opacity: 1, easing: "cubic-bezier(.6,0,.3,1)" }, { t: shutAt, transform: `scale(${endK.toFixed(3)})`, opacity: 1, easing: "cubic-bezier(.3,0,.7,1)" },
        { t: E, transform: `scale(${(endK * 1.05).toFixed(3)})`, opacity: 1 });
      track(titleEl, E, offsetMs, nk.sort((p, q) => p.t - q.t));
      if (kick) anim(kick, [{ transform: "translateY(60%) scale(1.5)", opacity: 0 }, { transform: "translateY(-6%) scale(0.95)", opacity: 1, offset: 0.55 }, { transform: "translateY(0%) scale(1)", opacity: 1 }], crash + HITSTOP + 120, 240, offsetMs);
      if (kick) animAfter(kick, [{ opacity: 1 }, { opacity: 0 }], X, Math.max(1, Math.min(160, shutAt - X)), offsetMs, "linear");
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
      // the clash jolt (v10: one, on the release of the hit-stop)
      const s = Math.max(4, Math.min(W, H) * 0.009);
      anim(stage, [{ transform: "none" }, { transform: `translate(${px(-s)}, ${px(s * 0.7)})` }, { transform: `translate(${px(s * 0.5)}, ${px(-s * 0.3)})` }, { transform: "none" }], C + HITSTOP, 170, offsetMs, "linear");
    }
    return lay;
  }
};
