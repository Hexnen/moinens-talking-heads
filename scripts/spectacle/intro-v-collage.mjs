// Intro variant "collage" (dev/intro-variant-collage.md; the pure part: intro-collage.mjs). A two-colour POSTER cut on the
// diagonal, in the spirit of the stylish JRPG cut-ins the owner asked for (graphic design as the image, bold type as a
// visual element, two colours, snap timing), our own design:
// - the character's own colour slashes across the window as one hard diagonal field (its leading edge smeared), an ink
//   SHARD slams in beside it with a paper slash along its edge;
// - he leaps into the shard as a PAPER CUT-OUT, lands on the hit (contact squash, the hit-stop under the shared impact
//   frames, which ink him as a silhouette), and stands in full colour on the release, with the print's misregistration and
//   one light sweep;
// - his NAME is stamped onto the field letter by letter in the last frames before the hit: a collage of cut-out tiles
//   (paper, ink, his colour, the secondary) in two faces, tilted, stacked and staggered, the block itself tilted;
// - the hold is a camera that CUTS: a staircase of hard cuts between near shots (no glide), the letters re-cut on each
//   cut, the paper slash flicking; under it the planes drift apart slowly (field, shard, figure, name);
// - the balloon is an ink slab with his colour's keyline and block, snapped up whole;
// - the exit: an ink wipe slashes across (the name stays on top of it for a beat: the end card), the letters fly off to
//   the right, the wipe leaves.
// Motion, one track per node: dim = opacity; fieldMove / shardMove = their slash in + drift; slash = its cut in + flicks;
// figIn = his leap + drift; hitEl = his stretch + contact; sil = the paper cut-out until the release; tile = its stamp,
// its re-cuts, its flight off; kick / balloon pop = their snaps; scene = cut away under the wipe; wipe = across and off;
// stage = the release's jolt; cam = one slow drift; snap = the staircase of cuts (one animation per cut, handed on).
import { lengthShare } from "./vs-layout.mjs";
import { INTRO, fitKicker, introText } from "./intro-layout.mjs";
import { el, svgEl, px, anim, track, EASE_OUT, EASE_IN, smearEdge, smearPlay, INK, PAPER, balloonEls, layBalloon, onFonts, figureCanvas, figureLayers,
  figureFx, contactKeys, impactAlong, HITSTOP, surfaceCanvas, mouthOf, layerEl, ghostCanvases, halftone, dotPitch, lifted } from "./intro-kit.mjs";
import { COLLAGE, SNAP, shardGeom, collageColors, tilePlan, recut, stackWords, fitName, turnedBounds } from "./intro-collage.mjs";

const SNAPPY = "cubic-bezier(.12,.9,.18,1)";   // arrive almost at once, settle hard (no float)
const LEAP = "cubic-bezier(.5,0,.85,.45)";     // his leap accelerates into the contact
/** The serif face of the cut letters: Foundry's own Amiri (loaded by the core), else the system's serifs. */
export const SERIF = `Amiri, Georgia, "Times New Roman", serif`;
const faceSpec = (H) => `bold ${Math.round(INTRO.title.size * H)}px Amiri`;
function loadFaces(H) { try { return document.fonts?.load?.(faceSpec(H)).catch(() => {}); } catch { return null; } }

/** The field's picture: his colour, two broad darker tone bands along the diagonal and an ink halftone graded out of the
 *  upper right corner (paper print), baked ahead in stripes like every panel. */
// The canvas covers the field's leading part: window x 0 .. W + lean + PAD, y -PAD .. H + PAD (so the dots run up to the
// moving diagonal edge, no seam at the window's edge while it slashes in).
export const FIELD_PAD = 60;
export const fieldBox = (W, H) => { const lean = (COLLAGE.shard[0] - COLLAGE.shard[1]) * W; return { x: 0, y: -FIELD_PAD, w: Math.ceil(W + lean + FIELD_PAD), h: Math.ceil(H + 2 * FIELD_PAD), lean }; };
export function fieldSpec(W, H, c) {
  const pitch = dotPitch(W, H) * 1.5, fb = fieldBox(W, H), P = FIELD_PAD, lean = fb.lean;
  return { key: `collage|${W}x${H}|${c.hot}`, w: fb.w, h: fb.h, painters: [
    (x, w, h) => {
      x.fillStyle = c.hot; x.fillRect(0, 0, w, h);
      // the bands lean like the shard's edge (window coords: x = a W + lean (1 - y / H))
      const at = (a, yw) => a * W + lean * (1 - yw / H);
      x.fillStyle = "rgba(11,13,22,.24)";
      for (const [a, b] of [[0.7, 0.8], [0.86, 0.9]]) { x.beginPath(); x.moveTo(at(a, -P), 0); x.lineTo(at(b, -P), 0); x.lineTo(at(b, H + P), h); x.lineTo(at(a, H + P), h); x.closePath(); x.fill(); }
    },
    (x, w, h) => {
      // the dots graded: none past 0.62 of the diagonal from the window's upper right corner, full in the corner
      const f = { x: W, y: P }, D = Math.hypot(W, H);
      for (let i = 0; i < 5; i++) {
        x.save(); x.globalAlpha = 0.24 + 0.09 * i;
        x.beginPath(); x.arc(f.x, f.y, D * (0.62 - 0.1 * i), 0, Math.PI * 2); x.clip();
        if (i < 4) { x.beginPath(); x.rect(0, 0, w, h); x.arc(f.x, f.y, D * (0.52 - 0.1 * i), 0, Math.PI * 2, true); x.clip("evenodd"); }
        halftone(x, w, h, INK, pitch); x.restore();
      }
    }
  ] };
}

/** The cut-letter name's elements: a block (turned), the kicker over it, the title of rows of words of tiles. */
function nameEls(main, kicker, plan, stacked) {
  const box = el("div", "mth-in-cname"), move = el("div", "mth-in-cmove"), titleEl = el("div", "mth-in-title mth-in-ctitle");
  titleEl.className = `mth-in-title mth-in-ctitle ${stacked ? "is-stacked" : "is-flow"}`;
  const tiles = [], wds = [];
  plan.forEach((word, wi) => {
    if (wi) titleEl.append(" ");
    const row = el("span", "mth-in-crow"), wd = el("span", "mth-in-wd");
    if (stacked) row.style.paddingLeft = `${(wi * 0.42).toFixed(2)}em`;               // the stack steps right, row by row
    for (const t of word) {
      const s = el("span", `mth-in-tile is-${t.style} is-${t.face}`, t.ch);
      s.style.fontSize = `${t.k}em`;
      s.style.transform = `translate(0px, ${t.dy}em) rotate(${t.rot}deg) scale(1)`;
      wd.append(s); tiles.push({ el: s, t });
    }
    row.append(wd); titleEl.append(row); wds.push(wd);
  });
  let kick = null;
  if (kicker) { kick = el("div", "mth-in-kicker mth-in-ckick", kicker); box.append(kick); }
  box.append(titleEl); move.append(box);
  return { move, box, titleEl, kick, tiles, wds };
}
/** The four corners of a rect (x, y, w, h) turned by deg about (cx, cy) -> their bounds. */
function turnRect(r, cx, cy, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]].map(([x, y]) => [cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c]);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}
/** Fit and place the name (and its kicker) in the composition's room: the base size, shrunk to the room, a flowing block
 *  when stacked rows are too wide at the floor; right-aligned, standing on the room's bottom, the block turned by the
 *  tilt and kept inside the window. -> { titleBox, kickBox, block, size } (window px) */
function layName(n, W, H, room, stacked) {
  return lifted(n.move, [n.titleEl, n.kick, ...n.wds], () => layNameHere(n, W, H, room, stacked));   // lead v16: outside a mount's hidden tree (intro-kit lifted)
}
function layNameHere(n, W, H, room, stacked) {
  const { box, titleEl, kick, wds } = n;
  const base = INTRO.title.size * H * COLLAGE.name, floor = INTRO.title.floor * H;
  const rw = room.right - room.left;
  let kh = 0, kw = 0;
  if (kick) {
    const kFloor = Math.max(14, H * 0.024), kBase = Math.max(kFloor, Math.min(H * 0.036, base * 0.3));
    kick.style.whiteSpace = "nowrap"; kick.style.maxWidth = "none"; kick.style.fontSize = px(kBase);
    const kf = fitKicker(kick.offsetWidth, rw, kBase, kFloor);
    kick.style.fontSize = px(kf.size);
    if (kf.wrap) { kick.style.whiteSpace = "normal"; kick.style.maxWidth = px(rw); }
    kh = kick.offsetHeight * 1.15; kw = Math.min(rw, kick.offsetWidth);
  }
  const rh = Math.max(H * 0.12, room.bottom - room.top - kh);
  const flow = (on) => {
    titleEl.className = `mth-in-title mth-in-ctitle ${on ? "is-flow" : "is-stacked"}`;
    titleEl.style.whiteSpace = on ? "normal" : "nowrap"; titleEl.style.maxWidth = on ? px(rw) : "none"; titleEl.style.width = "max-content";
  };
  flow(!stacked);
  titleEl.style.fontSize = px(base);
  let size = fitName(titleEl.offsetWidth, titleEl.offsetHeight, { w: rw, h: rh }, base, floor);
  titleEl.style.fontSize = px(size);
  if (stacked && titleEl.offsetWidth > rw * 1.001) { flow(true); size = fitName(titleEl.offsetWidth, titleEl.offsetHeight, { w: rw, h: rh }, base, floor); titleEl.style.fontSize = px(size); }
  // a word never breaks: the widest one fits the room (a long single word shrinks the whole name, never under the floor)
  const widest = () => Math.max(0, ...wds.map((w) => w.offsetWidth));
  for (let i = 0; i < 3 && widest() > rw * 1.001 && size > floor; i++) { size = Math.max(floor, (size * rw) / widest() * 0.99); titleEl.style.fontSize = px(size); }
  for (let i = 0; i < 10 && titleEl.offsetHeight > rh * 1.001 && size > floor; i++) { size = Math.max(floor, size * 0.92); titleEl.style.fontSize = px(size); }
  const tw = Math.max(titleEl.offsetWidth, widest()), th = titleEl.offsetHeight;
  const bw = Math.max(tw, kw), bh = th + kh;
  let x = room.right - bw, y = room.bottom - bh;
  // the turned block inside the window (and its left end clear of the shard's slash)
  const b0 = turnedBounds(x, y, bw, bh, COLLAGE.tilt);
  const dx = Math.min(0, 0.972 * W - (b0.x + b0.w)) + Math.max(0, room.left - 0.03 * W - (b0.x + Math.min(0, 0.972 * W - (b0.x + b0.w))));
  const dy = Math.min(0, 0.965 * H - (b0.y + b0.h)) + Math.max(0, 0.03 * H - b0.y);
  x += dx; y += dy;
  Object.assign(box.style, { left: px(x), top: px(y), width: px(bw), height: px(bh), transform: `rotate(${COLLAGE.tilt}deg)`, transformOrigin: "50% 50%" });
  Object.assign(titleEl.style, { left: px(bw - tw), top: px(kh) });
  if (kick) Object.assign(kick.style, { left: px(Math.max(0, bw - tw - kh * 0.1)), top: "0px" });
  const cx = x + bw / 2, cy = y + bh / 2;
  return { titleBox: turnRect({ x: x + bw - tw, y: y + kh, w: tw, h: th }, cx, cy, COLLAGE.tilt), kickBox: kick ? turnRect({ x: x + bw - tw, y, w: kw, h: kh }, cx, cy, COLLAGE.tilt) : null,
    block: turnedBounds(x, y, bw, bh, COLLAGE.tilt), size };
}

/* ---------------- the name laid out AHEAD (dev/intro-perf-collage.md) ----------------
   The premount (player.mjs, ~300 ms before the start) built the tile name and laid it out with three forced layouts of
   15-30 cut letters in two faces (first shaping of those runs on a cold page): 10.5 ms of a 17.7 ms task, an 18-24 ms
   frame of the lead on every cold first play. prepare() now runs the same layName on a hidden copy of the same elements
   in an idle slot of the lead (`ahead`), and keeps the resulting inline styles; the mount applies them without a read.
   Same function, same elements, same fonts (only kept when they are loaded): the same picture. A miss (another window
   size, other text, no prepare, fonts not loaded) lays out as before. */
const NAME_AHEAD_MAX = 4;
const nameAheadMemo = new Map();   // key -> { box, title, titleCls, kick, t }
const nameFontsIn = (H) => { try { return [`${Math.round(INTRO.title.size * H)}px Titles`, faceSpec(H)].every((s) => document.fonts.check(s)); } catch { return false; } };
const nameKey = (main, kicker, W, H, room, stacked, sec) => JSON.stringify([main, kicker ?? "", W, H, [room.left, room.right, room.top, room.bottom].map((v) => Math.round(v * 10)), !!stacked, !!sec]);
/** The name's plan and its key for a show (the mount's and prepare's inputs, one function so they always agree). */
export function nameInputs(main, kicker, W, H, room, c) {
  const plan = tilePlan(main, { sec: !!c.sec, seed: "collage" }), stacked = stackWords(main.trim().split(/\s+/).filter(Boolean));
  return { plan, stacked, key: nameKey(main, kicker, W, H, room, stacked, c.sec) };
}
/** prepare(): lay the name out on a hidden copy (the root's classes, its colours do not change the layout) and keep it.
 *  Two idle slots: this one builds the copy and shapes its letters at the base size (the first, dearest layout); the
 *  returned step runs layName and keeps the result (step(false): only removes the copy). -> the next step, or null. */
export function nameAhead({ W, H, payload, pal, comp }) {
  if (!globalThis.document?.body || !nameFontsIn(H)) return null;
  const { main, kicker } = introText(payload), c = collageColors(pal), { plan, stacked, key } = nameInputs(main, kicker, W, H, comp.room, c);
  if (nameAheadMemo.has(key)) return null;
  const host = el("div", "mth-spectacle mth-spectacle-intro mth-in mth-in-v-collage");
  Object.assign(host.style, { visibility: "hidden", pointerEvents: "none" });
  host.setAttribute("aria-hidden", "true");
  const n = nameEls(main, kicker, plan, stacked);
  host.append(n.move);
  document.body.append(host);
  // (the copy is in the page only inside each step: a .mth-spectacle in the page makes the bake idle wait for a free frame)
  try { n.titleEl.style.fontSize = px(INTRO.title.size * H * COLLAGE.name); void n.titleEl.offsetWidth; }
  catch { return null; }
  finally { host.remove(); }
  return (go = true) => {
    try {
      if (!go) return;
      document.body.append(host);
      const t = layName(n, W, H, comp.room, stacked);
      nameAheadMemo.set(key, { box: n.box.style.cssText, titleCls: n.titleEl.className, title: n.titleEl.style.cssText, kick: n.kick?.style.cssText ?? null, t });
      while (nameAheadMemo.size > NAME_AHEAD_MAX) nameAheadMemo.delete(nameAheadMemo.keys().next().value);
    } finally { host.remove(); }
  };
}
export const nameAheadStats = { hit: 0, miss: 0 };   // dev: how often the mount found prepare's layout
/** The mount: the kept layout applied (no read), or null (lay it out). */
function nameFromAhead(n, key, H) {
  const m = nameAheadMemo.get(key);
  if (!m || !nameFontsIn(H) || !!m.kick !== !!n.kick) { nameAheadStats.miss++; return null; }
  nameAheadStats.hit++;
  n.box.style.cssText = m.box; n.titleEl.className = m.titleCls; n.titleEl.style.cssText = m.title;
  if (n.kick) n.kick.style.cssText = m.kick;
  return { titleBox: { ...m.t.titleBox }, kickBox: m.t.kickBox ? { ...m.t.kickBox } : null, block: { ...m.t.block }, size: m.t.size };
}

/** One clipped polygon div (window px points; its own box = the points' bounds). */
function polyDiv(cls, pts, bg) {
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
  const d = el("div", cls);
  Object.assign(d.style, { left: px(x0), top: px(y0), width: px(Math.max(...xs) - x0), height: px(Math.max(...ys) - y0), background: bg,
    clipPath: `polygon(${pts.map(([x, y]) => `${px(x - x0)} ${px(y - y0)}`).join(", ")})` });
  return { d, x0, y0 };
}

export const collage = {
  id: "collage",
  dupDir: 1,
  letters: false,
  // the shared grammar (slam, his shadow frame, lines), the blow along his leap: down and to the right
  impact: impactAlong(50),
  // the sound words are cut paper too: stamped, shaken, popped off
  wordLook: Object.freeze({ id: "collage", colors: ["#fffdf3", "#e1e7fd", "#b6c3f7"], in: "rise", holdKind: "shake", out: "pop", rotation: (i) => (i % 2 ? 7 : -8), size: 1.02 }),
  surfaces: (W, H, pal) => { loadFaces(H); return [fieldSpec(W, H, collageColors(pal))]; },
  // prepare(): the name laid out ahead on a hidden copy, in an idle slot (dev/intro-perf-collage.md)
  ahead: nameAhead,
  // the copies the mount shows: the paper cut-out, the misregistration, the light sweep (made in the lead, not at the mount)
  warm: (fig, pal) => { ghostCanvases(fig.canvas, PAPER, 1); ghostCanvases(fig.canvas, pal.accent, 1); ghostCanvases(fig.canvas, "#fffaf0", 1); },
  mount(ctx, S) {
    const { root, timeline: tl, reduced, offsetMs } = ctx;
    const { W, H, dpr, pal, comp, g, pic, main, kicker, quoteWords, ex, seed, layers: { dim, cam, stage } } = S;
    const C = tl.clashMs, X = tl.exitMs, E = tl.endMs;
    const c = collageColors(pal), k = lengthShare("intro", E), pad = 60, lw = Math.max(3, Math.min(W, H) * 0.0055);
    for (const [kk, v] of Object.entries({ hot: c.hot, "hot-ink": c.hotInk, "hot-deep": c.deep, csec: c.sec ?? c.hot, "csec-ink": c.secInk ?? c.hotInk })) root.style.setProperty(`--in-${kk}`, v);
    const H0 = C + HITSTOP;                                                    // the release

    // planes, back to front: (snap > scene: field, shard + slash (+ a portrait), the figure, balloon, words), the wipe, the name
    const snap = el("div", "mth-in-csnap"), scene = el("div", "mth-in-cscene");
    // one wrapper per snap cut (each cut its own single animation; nested, the cuts compose)
    const cutEls = (reduced ? [] : ex.cuts).map(() => el("div", "mth-in-csnap"));
    cutEls.forEach((c, i) => (i ? cutEls[i - 1] : snap).append(c));
    const inner = cutEls.at(-1) ?? snap;
    inner.append(scene); stage.append(snap);
    // the field: his colour, a parallelogram whose leading edge is the diagonal (it slashes in from the left)
    const lean = (COLLAGE.shard[0] - COLLAGE.shard[1]) * W;
    const fieldMove = el("div", "mth-in-cplane");
    const fp = polyDiv("mth-in-cfill", [[-1.1 * W, -pad], [W + lean + pad, -pad], [W + pad, H + pad], [-1.1 * W, H + pad]], c.hot);
    const fs = fieldSpec(W, H, c);
    const tex = surfaceCanvas(fs.key, fs.w, fs.h, fs.painters), fb = fieldBox(W, H);
    Object.assign(tex.style, { left: px(fb.x - fp.x0), top: px(fb.y - fp.y0), width: px(fb.w), height: px(fb.h) });
    fp.d.append(tex);   // inside the fill: clipped by its diagonal
    const fsm = reduced ? null : smearEdge([W + lean + pad, -pad], [W + pad, H + pad], [1, 0], { reach: 0.2 * W, inset: 2, fill: c.hot, line: lw });
    fieldMove.append(fp.d, ...(fsm ? [fsm] : []));
    // the shard: ink, its right edge the diagonal; a paper slash beside it
    const sg = shardGeom(W, H, pad);
    const shardMove = el("div", "mth-in-cplane");
    const sp = polyDiv("mth-in-cshard", sg.poly, INK);
    const ssm = reduced ? null : smearEdge(sg.poly[1], sg.poly[2], [1, 0], { reach: 0.16 * W, inset: 2, fill: INK, line: lw });
    const slash = svgEl("svg", { class: "mth-in-cslash", viewBox: `0 0 ${W} ${H}`, width: W, height: H });
    slash.append(svgEl("path", { d: `M ${sg.slash[0][0].toFixed(1)} ${sg.slash[0][1].toFixed(1)} L ${sg.slash[1][0].toFixed(1)} ${sg.slash[1][1].toFixed(1)}`, stroke: PAPER, "stroke-width": (COLLAGE.slashW * W).toFixed(1), fill: "none" }));
    shardMove.append(sp.d, ...(ssm ? [ssm] : []), slash);
    scene.append(fieldMove, shardMove);

    // the figure: a cut-out breaks out of the shard over the field; a portrait stays inside the shard (clipped by its edge)
    const fig = figureCanvas(pic, g, pal.accent, dpr, new Set(), this.dupDir);
    const figIn = el("div", "mth-in-figin"), hitEl = el("div", "mth-in-drift"), figEl = el("div", `mth-in-fig is-${g.kind}`);
    const inShard = g.kind === "frame";
    const ox = inShard ? sp.x0 : 0, oy = inShard ? sp.y0 : 0;
    Object.assign(figEl.style, { left: px(fig.x - ox), top: px(fig.y - oy), width: px(fig.w), height: px(fig.h) });
    figEl.append(...figureLayers(fig));
    const ffx = reduced || g.kind !== "cut" ? null : figureFx(figEl, fig, pal, g);
    // the paper cut-out (a cut-out until the release; with no picture the bust stays a paper cut-out)
    let sil = null;
    if (g.kind !== "frame") {
      const [pc] = ghostCanvases(fig.canvas, PAPER, 1);
      if (pc) { sil = el("div", "mth-in-csil"); pc.className = "mth-in-pic"; sil.append(pc); figEl.append(sil); if (reduced && g.kind === "cut") sil.style.opacity = "0"; }
    }
    hitEl.append(figEl);
    const feet = { x: g.x + g.w / 2 - ox, y: Math.min(H, g.y + g.h) - oy };
    hitEl.style.transformOrigin = `${px(feet.x)} ${px(feet.y)}`;
    if (inShard) { const fin = el("div", "mth-in-cfin"); fin.append(hitEl); sp.d.append(fin); }
    else { figIn.append(hitEl); scene.append(figIn); }

    // the balloon (an ink slab: his colour's keyline and block, paper letters) and the words' layer
    const words = layerEl();
    const b = quoteWords.length ? balloonEls(quoteWords) : null;
    if (b) scene.append(b.balloon);
    scene.append(words);
    // the wipe of the exit: ink, both edges on the diagonal, parked off the left edge
    const wp = polyDiv("mth-in-cwipe", [[lean, -pad], [1.6 * W, -pad], [1.6 * W - lean, H + pad], [0, H + pad]], INK);
    const wsm = reduced ? null : { lead: smearEdge([1.6 * W, -pad], [1.6 * W - lean, H + pad], [1, 0], { reach: 0.18 * W, inset: 2, fill: INK, line: lw }),
      trail: smearEdge([lean, -pad], [0, H + pad], [-1, 0], { reach: 0.22 * W, inset: 2, fill: INK, line: lw }) };
    const wipe = el("div", "mth-in-cplane mth-in-cwipeplane");
    wipe.append(wp.d, ...(wsm ? [wsm.lead, wsm.trail] : []));
    wipe.style.transform = `translateX(${px(-1.8 * W)})`;
    inner.append(wipe);

    // the name: cut-out letters, stacked right
    const { plan, stacked, key: nameK } = nameInputs(main, kicker, W, H, comp.room, c);
    const nm = nameEls(main, kicker, plan, stacked);
    inner.append(nm.move);

    const face = g.face ?? g.head;
    const lay = {};
    let ahead = true;                                                          // the first layout may come from prepare
    const layoutText = () => {
      const t = (ahead && nameFromAhead(nm, nameK, H)) || layName(nm, W, H, comp.room, stacked);
      ahead = false;
      lay.titleBox = t.titleBox; lay.kickBox = t.kickBox; lay.keepOff = [t.block];
      const top = t.block.y;
      lay.words = { zones: [comp.menace(g, top - 0.02 * H), comp.menace2(g)], parents: [words, words], near: { x: 0.78 * W, y: 0.28 * H }, near2: { x: 0.16 * W, y: 0.2 * H } };
      if (b) lay.balloon = layBalloon(b, W, H, face, comp.balloon(g, face, top), "right", mouthOf(g), { shape: "slant", fill: INK, ink: c.hot, text: PAPER });
    };
    layoutText();
    onFonts(H, root, layoutText);
    try { if (!document.fonts.check(faceSpec(H))) loadFaces(H)?.then?.(() => { if (root.isConnected) layoutText(); }); } catch { /* no font API */ }

    if (!reduced) {
      const exitMs = E - X, cover = X + Math.min(150, exitMs * 0.42), gone = Math.min(E - 1, cover + 40);
      anim(dim, [{ opacity: 0 }, { opacity: 1 }], 0, 90, offsetMs, "linear");
      anim(dim, [{ opacity: 1 }, { opacity: 0 }], E - 90, 90, offsetMs, "linear");
      // the field slashes in from the left; through the hold it drifts left (the far plane)
      const fIn = Math.min(170, Math.max(90, tl.enterMs));
      track(fieldMove, E, offsetMs, [{ t: 0, transform: `translate(${px(-2.25 * W)}, 0px)`, easing: SNAPPY }, { t: fIn, transform: "translate(0px, 0px)" },
        { t: H0, transform: "translate(0px, 0px)", easing: "linear" }, { t: X, transform: `translate(${px(-0.012 * W)}, 0px)` }, { t: E, transform: `translate(${px(-0.012 * W)}, 0px)` }]);
      if (fsm) smearPlay(fsm, 1, fIn + 50, offsetMs, "lead", Math.max(2, fIn * 0.35));
      // the shard slams in after it, past its place and back; in the hold it drifts right (the near plane)
      const s0 = Math.min(60, fIn * 0.4), s1 = Math.max(s0 + 60, Math.min(C - 120, s0 + 150));
      track(shardMove, E, offsetMs, [{ t: 0, transform: `translate(${px(-0.82 * W)}, 0px)` }, { t: s0, transform: `translate(${px(-0.82 * W)}, 0px)`, easing: SNAPPY },
        { t: s1, transform: `translate(${px(0.014 * W)}, 0px)`, easing: "cubic-bezier(.3,0,.4,1)" }, { t: s1 + 70, transform: "translate(0px, 0px)" },
        { t: H0, transform: "translate(0px, 0px)", easing: "linear" }, { t: X, transform: `translate(${px(0.01 * W)}, 0px)` }, { t: E, transform: `translate(${px(0.01 * W)}, 0px)` }]);
      if (ssm) smearPlay(ssm, s0 + 1, s1 + 40, offsetMs, "lead", s0 + (s1 - s0) * 0.3);
      // the paper slash: cut in down its length, then a flick on every snap cut
      const sl0 = Math.min(C - 80, s1 + 20), along = [Math.cos((sg.deg * Math.PI) / 180), Math.sin((sg.deg * Math.PI) / 180)];
      const slk = [{ t: 0, transform: `translate(${px(-along[0] * 1.3 * H)}, ${px(-along[1] * 1.3 * H)})`, opacity: 1 },
        { t: sl0, transform: `translate(${px(-along[0] * 1.3 * H)}, ${px(-along[1] * 1.3 * H)})`, opacity: 1, easing: SNAPPY }, { t: sl0 + 110, transform: "translate(0px, 0px)", opacity: 1 }];
      ex.cuts.forEach((t, i) => { const d = (i % 2 ? -1 : 1) * 0.012 * W; slk.push({ t, transform: "translate(0px, 0px)", opacity: 1, easing: "steps(1, end)" }, { t: t + 1, transform: `translate(${px(d)}, 0px)`, opacity: 1, easing: "steps(1, end)" },
        { t: t + 84, transform: "translate(0px, 0px)", opacity: 1 }); });
      slk.push({ t: E, transform: "translate(0px, 0px)", opacity: 1 });
      track(slash, E, offsetMs, slk);

      // his leap: from the upper left, accelerating into the contact at the hit, stretched along it; a slow rise in the hold
      const e0 = Math.max(fIn - 20, Math.min(C - 260, tl.enterMs));
      if (!inShard) {
        track(figIn, E, offsetMs, [{ t: 0, transform: `translate(${px(-0.42 * W)}, ${px(-0.5 * H)})` }, { t: e0, transform: `translate(${px(-0.42 * W)}, ${px(-0.5 * H)})`, easing: LEAP },
          { t: C, transform: "translate(0px, 0px)" }, { t: H0, transform: "translate(0px, 0px)", easing: "linear" },
          { t: X, transform: `translate(${px(0.004 * W)}, ${px(-0.008 * H)})` }, { t: E, transform: `translate(${px(0.004 * W)}, ${px(-0.008 * H)})` }]);
        const hk = [{ t: 0, transform: "rotate(-6deg) scale(0.9, 1.12)" }, { t: Math.max(1, C - 1), transform: "rotate(-6deg) scale(0.9, 1.12)", easing: "steps(1, end)" },
          ...contactKeys(C, { squash: [1.12, 0.86], over: [0.97, 1.04], settle: 300, pre: "rotate(0deg)" })];
        hk.push({ t: E, transform: "rotate(0deg) scale(1, 1)" });
        track(hitEl, E, offsetMs, hk);
      } else {
        // a portrait: it is the shard's own picture: it slides in with it, and takes the contact on the hit
        track(hitEl, E, offsetMs, [{ t: 0, transform: "scale(1.04, 1.04)" }, { t: Math.max(1, C - 1), transform: "scale(1.04, 1.04)", easing: "steps(1, end)" },
          ...contactKeys(C, { squash: [1.05, 0.97], over: [0.99, 1.01], settle: 260 }), { t: E, transform: "scale(1, 1)" }]);
      }
      if (sil) {
        if (g.kind === "cut") track(sil, E, offsetMs, [{ t: 0, opacity: 1 }, { t: H0 - 1, opacity: 1, easing: "steps(1, end)" }, { t: H0, opacity: 0 }, { t: E, opacity: 0 }]);
      }
      ffx?.play(C, E, offsetMs, this.dupDir);

      // the name: each letter stamped in the last frames before the hit (the last one lands ON it), held through the
      // hit-stop; re-cut on every snap; thrown off to the right once the wipe has covered the scene
      const n = nm.tiles.length, st = 120 / Math.max(1, n), outStep = Math.min(12, 90 / Math.max(1, n - 1));
      const T = (rot, dy, x = 0, y = 0, s = 1) => `translate(${px(x)}, ${px(y)}) rotate(${rot}deg) translate(0px, ${dy}em) scale(${s})`;
      nm.tiles.forEach(({ el: s, t }, i) => {
        const ti = Math.round(C - 190 + i * st), sign = t.rot >= 0 ? 1 : -1;
        const keys = [{ t: 0, opacity: 0, transform: T(t.rot + sign * 12, t.dy, 0, 0, 1.7) }, { t: ti, opacity: 0, transform: T(t.rot + sign * 12, t.dy, 0, 0, 1.7), easing: "steps(1, end)" },
          { t: ti + 1, opacity: 1, transform: T(t.rot + sign * 12, t.dy, 0, 0, 1.7), easing: SNAPPY }, { t: ti + 70, opacity: 1, transform: T(t.rot, t.dy) }];
        let rot = t.rot;
        ex.cuts.forEach((ct, j) => {
          const at = Math.round(ct + i * Math.min(9, 80 / Math.max(1, n))), nr = recut(t, j + 1, "collage");
          keys.push({ t: at, opacity: 1, transform: T(rot, t.dy), easing: "steps(1, end)" }, { t: at + 1, opacity: 1, transform: T(nr, t.dy) });
          rot = nr;
        });
        const xo = Math.min(E - 61, cover + 10 + i * outStep), xe = Math.min(E, xo + 150);
        keys.push({ t: xo, opacity: 1, transform: T(rot, t.dy), easing: EASE_IN }, { t: xe, opacity: 1, transform: T(rot + sign * 24, t.dy, 0.75 * W, -0.06 * H) }, { t: E, opacity: 1, transform: T(rot + sign * 24, t.dy, 0.75 * W, -0.06 * H) });
        track(s, E, offsetMs, keys);
      });
      if (nm.kick) {
        const kIn = Math.round(H0 + 70);
        track(nm.kick, E, offsetMs, [{ t: 0, opacity: 0, transform: "translate(-40%, 0px)" }, { t: kIn, opacity: 0, transform: "translate(-40%, 0px)", easing: "steps(1, end)" },
          { t: kIn + 1, opacity: 1, transform: "translate(-6%, 0px)", easing: SNAPPY }, { t: kIn + 110, opacity: 1, transform: "translate(0%, 0px)" },
          { t: cover, opacity: 1, transform: "translate(0%, 0px)", easing: EASE_IN }, { t: Math.min(E, cover + 140), opacity: 1, transform: `translate(${px(0.8 * W)}, 0px)` }, { t: E, opacity: 1, transform: `translate(${px(0.8 * W)}, 0px)` }]);
      }
      // the name block drifts on its own plane (a hair up and left: against the field)
      track(nm.move, E, offsetMs, [{ t: 0, transform: "translate(0px, 0px)" }, { t: H0, transform: "translate(0px, 0px)", easing: "linear" },
        { t: X, transform: `translate(${px(-0.006 * W)}, ${px(-0.006 * H)})` }, { t: E, transform: `translate(${px(-0.006 * W)}, ${px(-0.006 * H)})` }]);

      // the balloon: snapped up whole (held drawings: big, over, home)
      if (b) {
        anim(b.pop, [{ transform: "scale(0.5)", opacity: 0, easing: "steps(1, end)" }, { offset: 0.03, transform: "scale(1.12, 1.05)", opacity: 1, easing: "steps(1, end)" },
          { offset: 0.36, transform: "scale(0.97, 1.01)", opacity: 1, easing: "cubic-bezier(.2,.8,.3,1)" }, { transform: "scale(1, 1)", opacity: 1 }], ex.balloonAt, SNAP.pop, offsetMs);
      }
      // the exit: the ink wipe slashes across (the name stays over it: the end card), the scene is cut away under it, the
      // wipe leaves to the right
      track(wipe, E, offsetMs, [{ t: 0, transform: `translate(${px(-1.8 * W)}, 0px)` }, { t: X, transform: `translate(${px(-1.8 * W)}, 0px)`, easing: "cubic-bezier(.55,0,.75,.6)" },
        { t: cover, transform: `translate(${px(-0.3 * W)}, 0px)`, easing: "steps(1, end)" }, { t: gone, transform: `translate(${px(-0.3 * W)}, 0px)`, easing: EASE_IN },
        { t: E, transform: `translate(${px(1.15 * W)}, 0px)` }]);
      if (wsm) { smearPlay(wsm.lead, X, cover + 30 < E ? cover + 30 : E - 1, offsetMs, "lead", X + (cover - X) * 0.6); smearPlay(wsm.trail, gone, E - 1, offsetMs, "trail"); }
      track(scene, E, offsetMs, [{ t: 0, opacity: 1 }, { t: cover, opacity: 1, easing: "steps(1, end)" }, { t: cover + 1, opacity: 0 }, { t: E, opacity: 0 }]);

      // the release: a two-frame jolt along the blow
      const j = Math.max(3, Math.min(W, H) * 0.007), ux = Math.cos((50 * Math.PI) / 180), uy = Math.sin((50 * Math.PI) / 180);
      track(stage, E, offsetMs, [{ t: 0, transform: "translate(0px, 0px)" }, { t: H0, transform: "translate(0px, 0px)", easing: "steps(1, end)" },
        { t: H0 + 1, transform: `translate(${px(ux * j * 2)}, ${px(uy * j * 2)})`, easing: "steps(1, end)" }, { t: H0 + 42, transform: `translate(${px(-ux * j * 0.8)}, ${px(-uy * j * 0.8)})`, easing: "steps(1, end)" },
        { t: H0 + 84, transform: `translate(${px(ux * j * 0.3)}, ${px(uy * j * 0.3)})`, easing: EASE_OUT }, { t: H0 + 200, transform: "translate(0px, 0px)" }, { t: E, transform: "translate(0px, 0px)" }]);
      // the camera: one slow drift through the hold (a longer intro a little further) ...
      const cs = 1.012 + 0.012 * k;
      cam.style.transformOrigin = `${px(0.5 * W)} ${px(0.56 * H)}`;
      track(cam, E, offsetMs, [{ t: 0, transform: "rotate(0deg) scale(1)" }, { t: H0, transform: "rotate(0deg) scale(1)", easing: "linear" },
        { t: X, transform: `rotate(-0.5deg) scale(${cs.toFixed(4)})` }, { t: E, transform: `rotate(-0.5deg) scale(${cs.toFixed(4)})` }]);
      // ... and the snap cuts: each a hard cut to the next near shot (held), handed on from one to the next
      ex.cuts.forEach((t, i) => {
        const w = cutEls[i];
        w.style.transformOrigin = `${px(0.7 * W)} ${px(0.6 * H)}`;
        anim(w, [{ transform: "rotate(0deg) scale(1)" }, { transform: SHOTS[Math.min(SHOTS.length - 1, i)] }], t, 40, offsetMs, "steps(1, start)");
      });
    }
    return lay;
  }
};
/** The snap cuts (each on top of the ones before it, about the same point): in, in again with the tilt turned, a step back
 *  out, in (overall 1.035, 1.066, 1.021, 1.052). Small enough that the
 *  name and his head stay on screen at every window size. */
export const SHOTS = Object.freeze(["rotate(1.2deg) scale(1.05)", "rotate(-2deg) scale(1.03)", "rotate(1.4deg) scale(0.95)", "rotate(-1deg) scale(1.04)"]);
/** Dev check (dev/intro-perf-collage.md): the name laid out ahead vs laid out in place, on two hidden copies -> the tiles'
 *  rects and the result of both, and whether they are identical. */
export function nameAheadCheck({ W, H, payload, pal, comp }) {
  const { main, kicker } = introText(payload), c = collageColors(pal), { plan, stacked, key } = nameInputs(main, kicker, W, H, comp.room, c);
  nameAheadMemo.delete(key);
  const step = nameAhead({ W, H, payload, pal, comp }); step?.();
  const copy = (fromAhead) => {
    const host = el("div", "mth-spectacle mth-spectacle-intro mth-in mth-in-v-collage");
    Object.assign(host.style, { visibility: "hidden", pointerEvents: "none" });
    const n = nameEls(main, kicker, plan, stacked); host.append(n.move); document.body.append(host);
    try {
      const t = (fromAhead && nameFromAhead(n, key, H)) || layName(n, W, H, comp.room, stacked);
      const rects = n.tiles.map(({ el: s }) => { const r = s.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((v) => Math.round(v * 100) / 100); });
      const k = n.kick?.getBoundingClientRect();
      return { t, rects, kick: k ? [k.x, k.y, k.width, k.height].map((v) => Math.round(v * 100) / 100) : null };
    } finally { host.remove(); }
  };
  const a = copy(true), b = copy(false);
  return { hadAhead: !!step, same: JSON.stringify(a) === JSON.stringify(b), a, b };
}
