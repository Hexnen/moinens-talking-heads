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
// in the same box with the same motion state: the old look, then the new one over it (weights: expr/swap.mjs).
import { EDGE_GLSL, reducedMotion as isReduced } from "./constants.mjs";
import { xfWeights } from "./expr/swap.mjs";

const AIGEN = "moinens-ai-gen";
const BASE = `/modules/${AIGEN}/scripts/parallax/`;

const VS = `#version 300 es
out vec2 vP;
void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vP = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 vP; out vec4 o;
// uExact = where the bust is NOW (sub-pixel, with breathing / nods / glides), uBox = where pass 1 drew it in the
// framebuffer (whole pixels, layout size): the picture is placed by bilinear sampling, never snapped to pixels.
uniform sampler2D uSrc; uniform vec4 uBox, uExact; uniform vec2 uSize; uniform float uBright, uOpacity, uFrame;
${EDGE_GLSL}
void main(){
  vec2 pc = vec2(gl_FragCoord.x, uSize.y - gl_FragCoord.y);   // canvas px, y down
  vec2 l = (pc - uExact.xy) / uExact.zw;                      // 0..1 inside the bust
  if (any(lessThan(l, vec2(0.0))) || any(greaterThan(l, vec2(1.0)))) { o = vec4(0.0); return; }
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
      const [GL, PC, CORE, FX, L] = await Promise.all(["parallax-gl.mjs", "portrait-core.mjs", "parallax-core.mjs", "parallax-fx.mjs", "parallax-load.mjs"]
        .map((f) => import(BASE + f)));
      return new AigenDepthView(stage, getNodes, { GL, PC, CORE, FX, L });
    } catch (e) {
      console.warn("moinens-talking-heads | ai-gen parallax unavailable, using the built-in one", e);
      return null;
    }
  }

  constructor(stage, getNodes, lib) {
    this.stage = stage; this.getNodes = getNodes; this.lib = lib;
    const c = this.canvas = document.createElement("canvas");
    c.className = "mth-depth";
    const r = this.r = lib.GL.ParallaxRenderer.create(c, { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: false });
    if (!r) throw new Error("no webgl2");
    const gl = this.gl = r.gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.u = Object.fromEntries(["uSrc", "uBox", "uExact", "uSize", "uBright", "uOpacity", "uFrame"].map((k) => [k, gl.getUniformLocation(p, k)]));
    this.vao = gl.createVertexArray();
    this.fbo = gl.createFramebuffer(); this.fboTex = null; this.fboSize = [0, 0];
    this.view = this.#view();
    this.assets = new Map();   // `${img}|${depth}` -> {status, imgKey, depKey, w, h, promise}
    this.ready = new Set();    // `d:${depth}|${img}` once on the GPU (stage.mjs holds an entrance until then)
    this.motions = new Map();  // entry id -> ai-gen motion state
    this.focus = false; this.last = 0; this.raf = 0; this.clock = 0; this.seq = 0;
    this.pointer = null;
    window.addEventListener("pointermove", (e) => { this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() }; this.wake(); }, { passive: true });
    document.addEventListener("visibilitychange", () => this.wake());
    c.addEventListener("webglcontextlost", (e) => { e.preventDefault(); this.r.lost = true; });
    stage.append(c);
  }

  /** ai-gen's default view (strength, focus plane, gamma / contrast, hole fill, light + rim) for sheet portraits. */
  #view() {
    const v = this.lib.CORE.viewDefaults();
    v.on.vignette = false;
    return v;
  }

  /** The GM's portrait extras from ai-gen (breathing / light / dust), with reduced motion and the per-device off. */
  #fx() {
    const { FX } = this.lib;
    try {
      const raw = Object.fromEntries(FX.FX_KEYS.map((k) => [k, game.settings.get(AIGEN, FX.fxSettingKey("portrait", k))]));
      const deviceOff = !!game.settings.get(AIGEN, FX.FX_DEVICE_OFF_KEY);
      const reducedMotion = isReduced();
      return FX.effectiveFx(FX.normalizeFx(raw, "portrait"), { reducedMotion, deviceOff });
    } catch { return { ...FX.FX_DEFAULTS.portrait, animates: true }; }
  }

  setFocus(f) { this.focus = f; this.wake(); }
  wake() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  /** Resolves once this entry's picture + map are on the GPU (or failed): the entrance waits for it. */
  preload(e) {
    if (!e?.depth) return Promise.resolve();
    this.asset(e);
    return this.assets.get(`${e.img}|${e.depth}`)?.promise ?? Promise.resolve();
  }

  /** Is this look's picture + map on the GPU? */
  has(e) { return !!e?.depth && this.assets.get(`${e.img}|${e.depth}`)?.status === "ready"; }

  asset(e) {
    const key = `${e.img}|${e.depth}`;
    let a = this.assets.get(key);
    if (a) return a.status === "ready" ? a : null;
    const id = ++this.seq;
    a = { status: "loading", imgKey: `mi${id}`, depKey: `md${id}` };
    this.assets.set(key, a);
    const { L, PC } = this.lib;
    a.promise = (async () => {
      const side = PC.portraitTextureSide(0, 0, this.r.maxTextureSize);
      const [p, d] = await Promise.all([
        L.loadPortrait(e.img, { maxSide: side, colorManaged: true }),
        L.loadDepthConditioned({ path: e.depth, sidecar: false }, { maxSide: 1024, condition: { dilatePx: this.view.dilate, normalBlurPx: 0, normals: "guided" }, half: true })
      ]);
      this.r.setImage(p.bitmap, a.imgKey);
      this.r.setDepth(a.depKey, { half: d.cond.half, rgba: d.cond.rgba, w: d.cond.w, h: d.cond.h });
      p.bitmap?.close?.();
      Object.assign(a, { status: "ready", w: p.w, h: p.h });
      this.ready.add(`d:${e.depth}|${e.img}`);
      this.wake();
    })().catch((err) => { a.status = "error"; console.warn("moinens-talking-heads | ai-gen parallax asset", e.img, err); });
    return null;
  }

  frame(t) {
    this.raf = 0;
    if (document.hidden || this.r.lost) return;
    const nodes = [...this.getNodes().entries()].filter(([, n]) => (n.look ?? n.entry)?.depth && n.el.isConnected);
    if (!nodes.length) { this.#clear(); return; }
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
    // every display frame: a cap below the refresh rate (60 on a 144-165 Hz screen) gives an uneven 2-3 frame cadence
    // against the CSS motion of the same busts, which reads as stop-motion breathing (user 2026-11-24)
    const dt = this.last ? Math.min(0.1, (t - this.last) / 1000) : 1 / 30;
    this.last = t; this.clock += dt * 1000;
    this.draw(nodes, dt);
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
    const { PC, CORE, FX } = this.lib;
    const gl = this.gl, c = this.canvas, sr = this.stage.getBoundingClientRect();
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = Math.round(sr.width * k), H = Math.round(sr.height * k);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    if (!W || !H) return;
    this.#ensureFbo(W, H);
    this.#clear();
    const fx = this.#fx(), v = this.view;
    const p = this.pointer && performance.now() - this.pointer.t < 4000 ? this.pointer : null;
    // same stacking as the DOM: stage order, the focus in front, a dragged bust above all
    nodes.sort(([, a], [, b]) => (!!a.dragging - !!b.dragging) || (a.focus - b.focus) || (a.order - b.order));
    const kB = 1 - Math.exp(-dt / 0.18); // the dim follows the CSS focus step (~600 ms glide)
    for (const [id, n] of nodes) {
      const e = n.entry;
      if (n.xf?.mode === "dom") { n.el.classList.remove("depth-live"); continue; } // a flat crossfade owns this bust
      const a = this.asset(n.look ?? e);
      n.el.classList.toggle("depth-live", !!a);
      if (!a) continue;
      // the layers to draw: the shown look, and during a depth crossfade the new one over it
      const layers = [[a, 1]];
      const b = n.xf?.mode === "gl" ? this.asset(n.xf.to) : null;
      if (b) { const w = xfWeights(n.xf.progress()); layers[0][1] = w.prev; layers.push([b, w.next]); }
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
      PC.stepMotion(M, dt, {
        pointer: pt,
        breathLook: fx.breath ? FX.breathLook(this.clock + (n.phase ?? 0) * 60, 1) : null,
        breath: fx.breath ? fx.breathStrength : 0,
        light: fx.light ? fx.lightStrength : 0,
        dust: fx.dust ? fx.dustStrength : 0,
        animates: true
      });
      const look = M.look;
      const bT = this.focus && !n.focus && !n.dragging ? 0.6 : 1;
      n.bright = n.bright === undefined ? bT : n.bright + (bT - n.bright) * kB;
      const opacity = Number(getComputedStyle(n.el).opacity) || 0;
      for (const [L, weight] of layers) {
        if (weight <= 0.001) continue;
        const tw = L.w, th = L.h;
        // pass 1: ai-gen's renderer into the offscreen framebuffer, at the bust's stage position
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
        this.r.draw([{ key: L.depKey, image: L.imgKey, x: bx, y: by, w: bw, h: bh }], {
          off: CORE.offsetFor(look, v.strength, tw, th), crop: PC.cropForLook(CORE.overscanFor(v.strength, v.focus, tw, th), look), look,
          bg: [0, 0, 0], focus: v.focus, gamma: v.gamma, contrast: v.contrast,
          light: v.on.light ? PC.effectAmount(M.light, look) : 0,
          rim: v.on.rim ? PC.effectAmount(FX.LIGHT.rimGain * M.light, look) : 0,
          dust: M.dust > 0.001 ? M.dust : 0, vignette: 0, holeFill: v.on.holeFill ? 1 : 0,
          time: this.clock / 1000, relief: FX.LIGHT.relief, view: 0, alphaOut: 1,
          rectFor: () => (e.flip ? { x: 1, y: 0, w: -1, h: 1 } : { x: 0, y: 0, w: 1, h: 1 }),
          stepsFor: (d) => CORE.stepsFor(CORE.offsetFor({ x: 1, y: 0 }, v.strength, tw, th), d.w, d.h)
        });
        // pass 2: our composite (soft side edges, focus dimming, head opacity) over the canvas
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.useProgram(this.prog);
        gl.bindVertexArray(this.vao);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.enable(gl.SCISSOR_TEST);
        const vx = Math.floor(x) - 1, vw = Math.ceil(x + w) + 1 - vx, vyT = Math.floor(y) - 1, vh = Math.ceil(y + h) + 1 - vyT, vy = H - vyT - vh;
        gl.viewport(vx, vy, vw, vh); gl.scissor(Math.max(0, vx), Math.max(0, vy), vw, vh);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.fboTex);
        gl.uniform1i(this.u.uSrc, 0);
        gl.uniform4f(this.u.uBox, bx, by, bw, bh);
        gl.uniform4f(this.u.uExact, x, y, w, h);
        gl.uniform2f(this.u.uSize, W, H);
        gl.uniform1f(this.u.uBright, n.bright);
        gl.uniform1f(this.u.uOpacity, opacity * weight);
        gl.uniform1f(this.u.uFrame, n.frame ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
      }
    }
  }
}
