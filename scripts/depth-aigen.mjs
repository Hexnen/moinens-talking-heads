// Depth parallax of the busts on moinens-ai-gen's SHARED parallax implementation (user 2026-11-24: "użyj tamtej
// implementacji wspólnej, tam była dopracowana; zachowaj rozmycie między portretami"). Used when ai-gen is active;
// otherwise stage.mjs falls back to our own prototype (depth-view.mjs).
//
// What comes from ai-gen (imported at runtime from its module folder, nothing copied):
//  - ParallaxRenderer (parallax-gl.mjs): ray-search displacement, hole fill behind edges, light + rim from depth normals,
//    dust in three depth planes (GLSL_FX), texture LOD; the same shader as the parallax window and sheet portraits;
//  - loading: loadPortrait / loadDepthConditioned (parallax-load.mjs, worker conditioning, half floats);
//  - motion: createMotion / stepMotion / pointerTarget (portrait-core.mjs: critically damped springs), breathLook
//    (parallax-fx.mjs), the GM's portrait extras settings (breathing / light / dust, world settings of ai-gen + the
//    per-device "off" switch), offsetFor / overscanFor / stepsFor / cropForLook / effectAmount, LIGHT.
// What stays ours: one canvas over the whole stage, every bust drawn into its own DOM box (getBoundingClientRect of
// its <img>, so the stage's motion is followed), stage order with the speaker last, focus dimming, the head's opacity,
// mirroring, and the soft side edges between overlapping portraits (cutouts are cut straight by the image border).
//
// Per bust: pass 1 = ai-gen's renderer draws the bust into an offscreen framebuffer at its stage position (straight
// alpha); pass 2 = our composite shader takes that box, softens the side edges, dims, applies the head opacity,
// premultiplies and blends it over the busts already drawn.
// Expressions (phase 1a): a bust draws its SHOWN look (n.look, stage.mjs), not the entry, so a new expression that is
// still loading never takes the old one off screen. During a depth crossfade (n.xf.mode "gl") passes 1 + 2 run twice
// in the same box with the same motion state: the old look, then the new one over it; in a mixed one ("mix") only the
// side that has depth (layers and weights: expr/swap.mjs glLayers).
// Memory (phase 1b): pictures and maps are SEPARATE GPU textures, cached by their own path (a map shared by two
// pictures is uploaded once), in one LRU counted in bytes (expr/lru.mjs, budget GPU_BUDGET). What a bust shows, fades
// to or loads is never evicted (expr/swap.mjs looksInUse). Files come through expr/preload.mjs urlFor (preloaded bytes).
// A lost WebGL context is rebuilt when the browser restores it; every texture then loads again on demand.
import { EDGE_GLSL, reducedMotion as isReduced, retryDue } from "./constants.mjs";
import { PostLayoutTicker, stageHidden } from "./depth-view.mjs";
import { glLayers, looksInUse } from "./expr/swap.mjs";
import { SizedLru, MB, GPU_BUDGET, rgba8MipBytes, rgba16fBytes } from "./expr/lru.mjs";
import { urlFor } from "./expr/preload.mjs";

const AIGEN = "moinens-ai-gen";
// B15 (downloads audit 2026-12-01): through getRoute, so a host with a routePrefix still finds ai-gen's scripts (getRoute
// strips the trailing slash; node tests have no `foundry` and get the plain path)
const BASE = `${globalThis.foundry?.utils?.getRoute?.(`modules/${AIGEN}/scripts/parallax`) ?? `/modules/${AIGEN}/scripts/parallax`}/`;

const GL_ATTRS = Object.freeze({ alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });

const VS = `#version 300 es
out vec2 vP;
void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vP = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 vP; out vec4 o;
// uExact = where the bust is NOW (sub-pixel, with breathing / nods / glides), uBox = where pass 1 drew it in the
// framebuffer (whole pixels, layout size): the picture is placed by bilinear sampling, never snapped to pixels.
// uPad = the margin pass 1 drew round a cutout (x: each side, y: the top; fractions of the box): its displaced hair /
// shoulders may stand past the picture's box (2026-12-06); 0 for a full-frame picture (its box is the frame).
uniform sampler2D uSrc; uniform vec4 uBox, uExact; uniform vec2 uSize, uPad; uniform float uBright, uOpacity, uFrame;
${EDGE_GLSL}
void main(){
  vec2 pc = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);   // canvas px, y down
  vec2 l = (pc - uExact.xy) / uExact.zw;                      // 0..1 inside the bust
  if (any(lessThan(l, -uPad)) || l.x > 1.0 + uPad.x || l.y > 1.0) { o = vec4(0.0); return; }
  vec2 px = uBox.xy + l * uBox.zw;
  vec4 c = texture(uSrc, vec2(px.x / uSize.x, 1.0 - px.y / uSize.y));
  // our soft edges (symmetric, so mirroring does not matter): constants.mjs EDGE (cutout vs full frame)
  float a = c.a * edgeFade(l, uFrame) * uOpacity;
  o = vec4(c.rgb * uBright * a, a);
}`;

export class AigenDepthView {
  /** Resolves to a view, or null when ai-gen is not active / its renderer cannot start (caller falls back). */
  static async create(stage, getNodes) {
    if (!game.modules.get(AIGEN)?.active) return null;
    try {
      const [GL, PC, CORE, FX, L, P] = await Promise.all(["parallax-gl.mjs", "portrait-core.mjs", "parallax-core.mjs", "parallax-fx.mjs", "parallax-load.mjs", "portrait.mjs"]
        .map((f) => import(BASE + f)));
      // 2026-12-03 (parallax perf): the march shader linked in the background (createAsync, ai-gen parallaxLib 3), not in
      // the task that mounts the stage; an older ai-gen without it: the blocking create in #initGl, as before
      const canvas = document.createElement("canvas");
      let r = null;
      if (GL.ParallaxRenderer.createAsync) {
        r = await GL.ParallaxRenderer.createAsync(canvas, GL_ATTRS);
        if (!r) throw new Error("no webgl2");
      }
      return new AigenDepthView(stage, getNodes, { GL, PC, CORE, FX, L, P }, canvas, r);
    } catch (e) {
      console.warn("moinens-talking-heads | ai-gen parallax unavailable, using the built-in one", e);
      return null;
    }
  }

  constructor(stage, getNodes, lib, canvas = document.createElement("canvas"), renderer = null) {
    this.stage = stage; this.getNodes = getNodes; this.lib = lib;
    // 2026-12-06 (owner: Rudy's hair cut at the top under the cursor): a cutout is drawn with OPEN edges (ai-gen draw()
    // option `open`, parallaxLib 4): no overscan zoom, a margin round the box, its displaced pixels may leave the box. An
    // older ai-gen without it: the zoomed crop, as before.
    this.openEdges = !!lib.GL.ParallaxRenderer.openEdges;
    const c = this.canvas = canvas;
    c.className = "mth-depth";
    // one LRU over both kinds: "i:<img path>" -> RGBA8 + mips, "d:<depth path>" -> RGBA16F (ai-gen conditioned map)
    this.tex = new SizedLru({ budget: GPU_BUDGET, onEvict: (k, t) => this.#free(k, t) });
    this.#initGl(renderer);
    this.view = this.#view();
    this.motions = new Map();  // entry id -> ai-gen motion state
    this.focus = false; this.last = 0; this.raf = 0; this.clock = 0; this.seq = 0; this.active = false;
    this.restores = 0;         // context restores started (a newer one drops an older one still linking)
    this.pointer = null;
    this.ticker = new PostLayoutTicker(stage, (nodes, dt) => this.draw(nodes, dt));
    // the pointer wakes the loop only while a depth bust is drawn (an empty stage stays asleep) and never with reduced
    // motion (no pointer follow then)
    window.addEventListener("pointermove", (e) => {
      this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() };
      if (this.active && !isReduced()) this.wake();
    }, { passive: true });
    document.addEventListener("visibilitychange", () => this.wake());
    c.addEventListener("webglcontextlost", (e) => {
      e.preventDefault(); this.r.lost = true; this.ticker.cancel();
      this.tex.clear({ free: false }); // the textures died with the context
      for (const [, n] of this.getNodes()) n.el.classList.remove("depth-live"); // the flat <img> until the context is back
    });
    c.addEventListener("webglcontextrestored", () => { this.#restore(); });
    stage.append(c);
  }

  /**
   * The browser gave the context back: ai-gen's renderer again, its march shader linked in the background (createAsync,
   * parallaxLib 3; the blocking create was a 100-300 ms task), then our composite program. The lost renderer stays until
   * then (`lost`: no frames, no loads). A newer restore or a new loss meanwhile drops this one (createAsync frees it; the
   * next "restored" event starts again). An older ai-gen without createAsync: the blocking create, as before.
   */
  async #restore() {
    const my = ++this.restores, R = this.lib.GL.ParallaxRenderer;
    try {
      let r = null;
      if (R.createAsync) {
        r = await R.createAsync(this.canvas, GL_ATTRS, () => my === this.restores);
        if (my !== this.restores) { r?.destroy(); return; }
        if (!r) { if (this.canvas.getContext("webgl2")?.isContextLost?.()) return; throw new Error("no webgl2"); }
      }
      this.#initGl(r);
      console.info("moinens-talking-heads | depth canvas: WebGL context restored");
    } catch (err) { console.warn("moinens-talking-heads | depth canvas: no restore", err); return; }
    this.wake();
  }

  /** ai-gen's renderer (given: made by create), our composite program and the framebuffer on the canvas's (new or restored) context. */
  #initGl(given = null) {
    const r = this.r = given ?? this.lib.GL.ParallaxRenderer.create(this.canvas, GL_ATTRS);
    if (!r) throw new Error("no webgl2");
    const gl = this.gl = r.gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.u = Object.fromEntries(["uSrc", "uBox", "uExact", "uSize", "uPad", "uBright", "uOpacity", "uFrame"].map((k) => [k, gl.getUniformLocation(p, k)]));
    this.vao = gl.createVertexArray();
    this.fbo = gl.createFramebuffer(); this.fboTex = null; this.fboSize = [0, 0];
    this.tex.clear({ free: false });
  }

  /** LRU eviction: free the GPU texture (nothing to free when it never landed or the context is gone). */
  #free(key, t) {
    const ok = t.status === "ready" && !this.r.lost;
    t.status = "evicted";
    if (!ok) return;
    if (key.startsWith("i:")) this.r.dropImage(t.key); else this.r.dropDepth(t.key);
  }

  /** ai-gen's default view (strength, focus plane, gamma / contrast, hole fill, light + rim) for sheet portraits. */
  #view() {
    const v = this.lib.CORE.viewDefaults();
    v.on.vignette = false;
    return v;
  }

  /**
   * The GM's portrait extras from ai-gen (breathing / light / dust) with its per-device off: ai-gen's own portraitFx, kept
   * until one of those settings changes (2026-12-03: no longer seven settings read per frame), plus our reduced motion
   * (this module's setting as well as the browser's). `still` = isReduced() of this frame.
   */
  #fx(still) {
    const { FX, P } = this.lib;
    try {
      const fx = P.portraitFx();
      return still ? FX.effectiveFx(fx, { reducedMotion: true }) : fx;
    } catch { return { ...FX.FX_DEFAULTS.portrait, animates: true }; }
  }

  setFocus(f) { this.focus = f; this.wake(); }
  wake() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  /** Resolves once this look's picture + map are on the GPU (or failed): an entrance / a swap waits for it. */
  preload(e) {
    if (!e?.depth) return Promise.resolve();
    this.asset(e);
    return Promise.all([this.tex.peek(`i:${e.img}`)?.promise, this.tex.peek(`d:${e.depth}`)?.promise]).then(() => {});
  }

  /** Did this look's picture or map fail to load (retried after a back-off)? The preloader does not wait for those. */
  failed(e) { return !!e?.depth && [this.tex.peek(`i:${e.img}`), this.tex.peek(`d:${e.depth}`)].some((t) => t?.status === "error"); }

  /** Is this look's picture + map on the GPU? */
  has(e) { return !!e?.depth && this.tex.peek(`i:${e.img}`)?.status === "ready" && this.tex.peek(`d:${e.depth}`)?.status === "ready"; }

  /** {imgKey, depKey, w, h} when both textures of the look are on the GPU (marked as just used); else null, and
   *  whatever is missing starts loading. */
  asset(e) {
    const i = this.#texture(`i:${e.img}`, e.img), d = this.#texture(`d:${e.depth}`, e.depth);
    return i && d ? { imgKey: i.key, depKey: d.key, w: i.w, h: i.h } : null;
  }

  #texture(key, path) {
    if (this.r.lost) return null; // nothing loads onto a lost context
    let have = this.tex.get(key);
    // failed: tried again after a back-off (no retry loop every frame, but no flat look for the session either: L3)
    if (have && retryDue(have, performance.now())) { this.tex.delete(key); have = null; }
    if (have) return have.status === "ready" ? have : null; // loading, or failed recently
    const t = { status: "loading", key: `m${key[0]}${++this.seq}`, w: 0, h: 0, promise: null };
    this.tex.set(key, t, 0);
    const { L, PC } = this.lib, r = this.r;
    const stale = () => this.tex.peek(key) !== t || r !== this.r || r.lost; // evicted / context lost meanwhile
    t.promise = (async () => {
      if (key.startsWith("i:")) {
        const p = await L.loadPortrait(urlFor(path), { maxSide: PC.portraitTextureSide(0, 0, r.maxTextureSize), colorManaged: true });
        if (stale()) { p.bitmap?.close?.(); return; }
        r.setImage(p.bitmap, t.key);
        t.w = p.w; t.h = p.h; p.bitmap?.close?.();
        this.tex.resize(key, rgba8MipBytes(t.w, t.h));
      } else {
        const d = await L.loadDepthConditioned({ path: urlFor(path), sidecar: false }, { maxSide: 1024, condition: { dilatePx: this.view.dilate, normalBlurPx: 0, normals: "guided" }, half: true });
        if (stale()) return;
        r.setDepth(t.key, { half: d.cond.half, rgba: d.cond.rgba, w: d.cond.w, h: d.cond.h });
        t.w = d.cond.w; t.h = d.cond.h;
        this.tex.resize(key, rgba16fBytes(t.w, t.h));
      }
      t.status = "ready";
      this.trim();
      this.wake();
    })().catch((err) => { if (t.status === "loading") { t.status = "error"; t.failedAt = performance.now(); } console.warn("moinens-talking-heads | ai-gen parallax asset", path, err); });
    return null;
  }

  /** Texture keys the busts need now: never evicted. */
  #inUse() {
    const s = new Set();
    for (const [, n] of this.getNodes()) for (const l of looksInUse(n)) if (l.depth) { s.add(`i:${l.img}`); s.add(`d:${l.depth}`); }
    return s;
  }

  /** Evict the coldest textures beyond the budget (after a load lands and after a swap commits). */
  trim() { const keep = this.#inUse(); return this.tex.trim((k) => keep.has(k)); }

  /** Dev / measurement: counted GPU bytes of the cached textures, and what the renderer really holds. */
  memory() {
    const keys = this.tex.keys();
    return { MB: +(this.tex.bytes / MB).toFixed(1), budgetMB: this.tex.budget / MB, textures: keys.length,
      images: keys.filter((k) => k.startsWith("i:")).length, maps: keys.filter((k) => k.startsWith("d:")).length,
      gpuImages: this.r.images.size, gpuMaps: this.r.depths.size };
  }

  frame(t) {
    this.raf = 0;
    // hidden stage (hideLocal, combat view hidden): no loop; render() wakes it when shown again (L1)
    if (document.hidden || this.r.lost || stageHidden(this.stage)) { this.ticker.cancel(); return; }
    const all = this.getNodes();
    const nodes = [...all.entries()].filter(([, n]) => n.el.isConnected && glLayers(n).length);
    // spring state of busts that left the stage (entry ids are new on every show: review L7)
    if (this.motions.size > nodes.length) for (const id of this.motions.keys()) if (!all.has(id)) this.motions.delete(id);
    this.active = nodes.length > 0;
    if (!nodes.length) { this.ticker.cancel(); this.#clear(); return; }
    // every display frame: a cap below the refresh rate (60 on a 144-165 Hz screen) gives an uneven 2-3 frame cadence
    // against the CSS motion of the same busts, which reads as stop-motion breathing (user 2026-11-24). Reduced motion:
    // a static parallax (no pointer follow, no breathing), one frame per change instead of a loop (review M3).
    if (!isReduced()) this.raf = requestAnimationFrame((tt) => this.frame(tt));
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 1 / 30;
    this.last = t; this.clock += dt * 1000;
    this.ticker.request(nodes, dt); // drawn after this frame's layout (PostLayoutTicker, perf P3)
  }

  #clear() { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }

  #ensureFbo(W, H) {
    const gl = this.gl;
    if (this.fboSize[0] === W && this.fboSize[1] === H && this.fboTex) return;
    if (this.fboTex) gl.deleteTexture(this.fboTex);
    this.fboTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.fboTex, 0);
    this.fboSize = [W, H];
  }

  draw(nodes, dt) {
    if (this.r.lost) return;
    const { PC, CORE, FX } = this.lib;
    const gl = this.gl, c = this.canvas, sr = this.stage.getBoundingClientRect();
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = Math.round(sr.width * k), H = Math.round(sr.height * k);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    if (!W || !H) return;
    this.#ensureFbo(W, H);
    this.#clear();
    const still = isReduced(), fx = this.#fx(still), v = this.view;
    const p = !still && this.pointer && performance.now() - this.pointer.t < 4000 ? this.pointer : null;
    // same stacking as the DOM: stage order, the focus in front, a dragged bust above all
    nodes.sort(([, a], [, b]) => (!!a.dragging - !!b.dragging) || (a.focus - b.focus) || (a.order - b.order));
    const kB = 1 - Math.exp(-dt / 0.18); // the dim follows the CSS focus step (~600 ms glide)
    for (const [id, n] of nodes) {
      const e = n.entry;
      // the layers to draw, bottom first: the shown look; in a depth crossfade the new one over it; in a mixed one only
      // the side that has depth. During any crossfade stage.mjs owns depth-live.
      const layers = glLayers(n).map(([look, w]) => [this.asset(look), w]);
      if (!n.xf) n.el.classList.toggle("depth-live", !!layers[0][0]);
      if (!layers.some(([L]) => L)) continue;
      const r = n.img.getBoundingClientRect();
      // exact (sub-pixel) box now, and the whole-pixel layout box pass 1 renders at (its size does not breathe)
      const x = (r.left - sr.left) * k, y = (r.top - sr.top) * k, w = r.width * k, h = r.height * k;
      if (w < 2 || h < 2 || x > W || y > H || x + w < 0 || y + h < 0) continue;
      const bw = Math.max(2, Math.round((n.img.offsetWidth || r.width) * k)), bh = Math.max(2, Math.round((n.img.offsetHeight || r.height) * k));
      const bx = Math.max(0, Math.min(W - bw, Math.round(x + (w - bw) / 2))), by = Math.max(0, Math.min(H - bh, Math.round(y + (h - bh))));
      // ai-gen motion: springs toward the pointer (when near this bust) + the breathing look, light / dust amounts
      let M = this.motions.get(id);
      if (!M) { M = PC.createMotion(); this.motions.set(id, M); }
      const pt = p ? PC.pointerTarget(p.x, p.y, { x: r.left, y: r.top, w: r.width, h: r.height }) : null;
      if (pt && e.flip) pt.x = -pt.x;
      if (still) {
        // reduced motion: the parallax at rest (straight on), the light at its amount, no springs to settle
        Object.assign(M, { look: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, breath: 0, breathV: 0, light: fx.light ? fx.lightStrength : 0, lightV: 0, dust: 0, dustV: 0, opacity: 1, opacityV: 0 });
      } else PC.stepMotion(M, dt, {
        pointer: pt,
        breathLook: fx.breath ? FX.breathLook(this.clock + (n.phase ?? 0) * 60, 1) : null,
        breath: fx.breath ? fx.breathStrength : 0,
        light: fx.light ? fx.lightStrength : 0,
        dust: fx.dust ? fx.dustStrength : 0,
        animates: true
      });
      const look = M.look;
      const bT = this.focus && !n.focus && !n.dragging ? 0.6 : 1;
      n.bright = n.bright === undefined || still ? bT : n.bright + (bT - n.bright) * kB;
      const opacity = Number(getComputedStyle(n.el).opacity) || 0;
      for (const [L, weight] of layers) {
        if (!L || weight <= 0.001) continue;
        const tw = L.w, th = L.h;
        // a cutout (2026-12-06): the box is not a frame, so the picture is not zoomed (crop 0) and pass 1 draws a margin
        // of the largest shift round it (sides + top; the bottom stays closed: the bust is cut there and stands on it),
        // where its edges are open (transparent past them, nothing clamped). A full-frame picture: the zoomed crop.
        const open = this.openEdges && !n.frame;
        const os = CORE.overscanFor(v.strength, v.focus, tw, th);
        const px = open ? Math.ceil(os.x * bw) : 0, py = open ? Math.ceil(os.y * bh) : 0;
        // pass 1: ai-gen's renderer into the offscreen framebuffer, at the bust's stage position
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        const pw = bw + 2 * px, ph = bh + py, ix = px / pw, iy = py / ph, iw = bw / pw, ih = bh / ph;
        this.r.draw([{ key: L.depKey, image: L.imgKey, x: bx - px, y: by - py, w: pw, h: ph }], {
          off: CORE.offsetFor(look, v.strength, tw, th), crop: open ? { x: 0, y: 0 } : PC.cropForLook(os, look), look,
          open: open ? { left: true, top: true, right: true, bottom: false } : null,
          bg: [0, 0, 0], focus: v.focus, gamma: v.gamma, contrast: v.contrast,
          light: v.on.light ? PC.effectAmount(M.light, look) : 0,
          rim: v.on.rim ? PC.effectAmount(FX.LIGHT.rimGain * M.light, look) : 0,
          dust: M.dust > 0.001 ? M.dust : 0, vignette: 0, holeFill: v.on.holeFill ? 1 : 0,
          time: this.clock / 1000, relief: FX.LIGHT.relief, view: 0, alphaOut: 1,
          rectFor: () => (e.flip ? { x: ix + iw, y: iy, w: -iw, h: ih } : { x: ix, y: iy, w: iw, h: ih }),
          stepsFor: (d) => CORE.stepsFor(CORE.offsetFor({ x: 1, y: 0 }, v.strength, tw, th), d.w, d.h)
        });
        // pass 2: our composite (soft side edges, focus dimming, head opacity) over the canvas
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.useProgram(this.prog);
        gl.bindVertexArray(this.vao);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.SCISSOR_TEST);
        const mx = (px / bw) * w, my = (py / bh) * h; // the margin at the exact size
        const vx = Math.floor(x - mx) - 1, vw = Math.ceil(x + w + mx) + 1 - vx, vyT = Math.floor(y - my) - 1, vh = Math.ceil(y + h) + 1 - vyT, vy = H - vyT - vh;
        gl.viewport(vx, vy, vw, vh); gl.scissor(Math.max(0, vx), Math.max(0, vy), vw, vh);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
        gl.uniform1i(this.u.uSrc, 0);
        gl.uniform4f(this.u.uBox, bx, by, bw, bh);
        gl.uniform4f(this.u.uExact, x, y, w, h);
        gl.uniform2f(this.u.uSize, W, H);
        gl.uniform2f(this.u.uPad, px / bw, py / bh);
        gl.uniform1f(this.u.uBright, n.bright);
        gl.uniform1f(this.u.uOpacity, opacity * weight);
        gl.uniform1f(this.u.uFrame, n.frame ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
      }
    }
  }
}
