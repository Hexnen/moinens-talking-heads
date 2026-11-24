// Depth parallax PROTOTYPE for the stage (proposal §6, v2 preview). One WebGL2 canvas over the whole stage; every
// portrait with a depth map is drawn into its own DOM box (getBoundingClientRect of its <img>, so breathing, focus
// scale and the enter / exit motion are followed), in stage order, the speaker last. The <img> under it is hidden only
// once its textures are live (class depth-live), so a failed load just shows the flat portrait.
// Answers to the depth review (dev/review-depth-cutout.md):
//  - image and depth are separate textures: the CUTOUT is drawn, the ORIGINAL's map is sampled by relative uv (sizes
//    may differ by a pixel);
//  - colour is uploaded premultiplied: no removed-background colour bleeds at the alpha edge; a hole opened behind an
//    edge samples alpha 0 = transparent, never a smear of the old background;
//  - the map is normalised on the figure only (cutout alpha > 0.5, 2nd..98th percentile); where the cutout is
//    transparent the depth is pulled to the focus plane, so hair strands do not slide with the removed background;
//  - the bottom edge (the bust is cut there) is pinned: displacement fades to 0 over the lowest 22%.
// Focus dim (uBright) is eased per portrait like the CSS filter step; CSS filters never reach this canvas.
// Motion: a slow idle sway with a random phase per portrait, and a gentle turn toward the pointer when it is near.
// The loop draws at most ~30 fps and stops while nothing with depth is on stage or the tab is hidden.
// Expressions (phase 1a): draws the SHOWN look (n.look), and during a depth crossfade the new look over it with the
// same look / box; in a mixed crossfade only the side with depth (expr/swap.mjs glLayers), like depth-aigen.mjs.
// Memory (phase 1b): one LRU in bytes over the colour ("c:<img>") and depth ("d:<depth>|<img>": its range is measured on
// that cutout) textures, the same budget and protection as depth-aigen.mjs. Files come through expr/preload.mjs urlFor.
import { EDGE_GLSL } from "./constants.mjs";
import { glLayers, looksInUse } from "./expr/swap.mjs";
import { SizedLru, MB, GPU_BUDGET, rgba8MipBytes } from "./expr/lru.mjs";
import { urlFor } from "./expr/preload.mjs";

const VS = `#version 300 es
out vec2 vUV;
void main(){ vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); vUV = vec2(p.x*.5+.5, .5-p.y*.5); gl_Position = vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float;
in vec2 vUV; out vec4 o;
uniform sampler2D uCol, uDep;
uniform vec2 uLook, uDN; uniform float uFocusD, uBright, uFlip, uLod, uOpacity, uFrame;
${EDGE_GLSL}
float dAt(vec2 p){
  float a = textureLod(uCol, p, uLod + 1.).a;
  float d = clamp((textureLod(uDep, p, uLod + 1.).r - uDN.x) / max(1e-3, uDN.y - uDN.x), 0., 1.);
  return mix(uFocusD, d, smoothstep(.15, .6, a));
}
void main(){
  vec2 uv = vUV; if (uFlip > .5) uv.x = 1. - uv.x;
  float pin = smoothstep(0., .22, 1. - uv.y);
  vec2 p = uv;
  for (int i = 0; i < 8; i++) p = uv - uLook * (dAt(p) - uFocusD) * pin;
  if (p.x < 0. || p.y < 0. || p.x > 1. || p.y > 1.) { o = vec4(0); return; }
  vec4 c = textureLod(uCol, p, uLod);
  // soft edges: the straight image borders (constants.mjs EDGE: cutout below the shoulders, full frame all round)
  c *= edgeFade(p, uFrame);
  o = vec4(c.rgb * uBright, c.a) * uOpacity;
}`;

const loadImage = (src) => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = rej; im.src = src; });

export class DepthView {
  static create(stage, getNodes) {
    try { return new DepthView(stage, getNodes); } catch (e) { console.warn("moinens-talking-heads | depth off", e); return null; }
  }

  constructor(stage, getNodes) {
    this.stage = stage; this.getNodes = getNodes;
    const c = this.canvas = document.createElement("canvas");
    c.className = "mth-depth";
    const gl = this.gl = c.getContext("webgl2", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) throw new Error("no webgl2");
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.u = Object.fromEntries(["uCol", "uDep", "uLook", "uDN", "uFocusD", "uBright", "uFlip", "uLod", "uOpacity", "uFrame"].map((k) => [k, gl.getUniformLocation(p, k)]));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
    // key -> {status: loading|ready|error|evicted, promise, tex, w, h, dn?}
    this.tex = new SizedLru({ budget: GPU_BUDGET, onEvict: (_k, r) => { if (r.tex && !gl.isContextLost()) gl.deleteTexture(r.tex); r.status = "evicted"; } });
    this.looks = new Map(); // entry id -> {x, y}
    this.focus = false; this.last = 0; this.raf = 0;
    this.pointer = null;
    window.addEventListener("pointermove", (e) => { this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
    document.addEventListener("visibilitychange", () => this.wake());
    stage.append(c);
  }

  setFocus(f) { this.focus = f; this.wake(); }

  wake() { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  /** Resolves once this entry's colour + depth textures are on the GPU (or failed): an entrance waits for it so the
   *  bust does not swap from the flat <img> to the depth drawing halfway up. */
  preload(e) {
    if (!e?.depth) return Promise.resolve();
    this.texture(`c:${e.img}`, e.img); this.texture(`d:${e.depth}|${e.img}`, e.depth, e.img);
    return Promise.all([this.tex.peek(`c:${e.img}`)?.promise, this.tex.peek(`d:${e.depth}|${e.img}`)?.promise]).then(() => {});
  }

  /** Are this look's colour + depth textures on the GPU? */
  has(e) { return !!e?.depth && this.tex.peek(`c:${e.img}`)?.status === "ready" && this.tex.peek(`d:${e.depth}|${e.img}`)?.status === "ready"; }

  /** The ready texture record (marked as just used), else null (and loading starts unless it is loading / failed). */
  texture(key, src, depthOf = null) {
    const have = this.tex.get(key);
    if (have) return have.status === "ready" ? have : null;
    const gl = this.gl;
    const rec = { status: "loading", promise: null, tex: null, w: 0, h: 0 };
    this.tex.set(key, rec, 0);
    rec.promise = (async () => {
      const im = await loadImage(urlFor(src));
      if (this.tex.peek(key) !== rec || gl.isContextLost()) return; // evicted / context lost meanwhile
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !depthOf);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
      Object.assign(rec, { tex: t, w: im.naturalWidth, h: im.naturalHeight });
      this.tex.resize(key, rgba8MipBytes(rec.w, rec.h));
      if (depthOf) rec.dn = await this.normalise(im, depthOf);
      if (rec.status !== "loading") return; // evicted while normalising (its texture is freed)
      rec.status = "ready";
      this.trim();
      this.wake();
    })().catch((e) => { if (rec.status === "loading") rec.status = "error"; console.warn("moinens-talking-heads | depth texture", src, e); });
    return null;
  }

  /** Evict the coldest textures beyond the budget; what the busts show / fade to / load is kept. */
  trim() {
    const keep = new Set();
    for (const [, n] of this.getNodes()) for (const l of looksInUse(n)) if (l.depth) { keep.add(`c:${l.img}`); keep.add(`d:${l.depth}|${l.img}`); }
    return this.tex.trim((k) => keep.has(k));
  }

  /** Dev / measurement: counted GPU bytes of the cached textures. */
  memory() {
    const keys = this.tex.keys();
    return { MB: +(this.tex.bytes / MB).toFixed(1), budgetMB: this.tex.budget / MB, textures: keys.length,
      images: keys.filter((k) => k.startsWith("c:")).length, maps: keys.filter((k) => k.startsWith("d:")).length };
  }

  /** Depth range over the FIGURE (cutout alpha > .5): 2nd..98th percentile, on a 256 px copy. */
  async normalise(depthIm, cutSrc) {
    const S = 256, h = S, w = Math.max(1, Math.round(S * depthIm.naturalWidth / depthIm.naturalHeight));
    const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    g.drawImage(depthIm, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data;
    g.clearRect(0, 0, w, h); g.drawImage(await loadImage(urlFor(cutSrc)), 0, 0, w, h); const a = g.getImageData(0, 0, w, h).data;
    const v = [];
    for (let i = 0; i < w * h; i++) if (a[i * 4 + 3] > 128) v.push(d[i * 4] / 255);
    if (v.length < 50) return [0, 1];
    v.sort((x, y) => x - y);
    return [v[Math.floor(v.length * 0.02)], v[Math.floor(v.length * 0.98)]];
  }

  frame(t) {
    this.raf = 0;
    if (document.hidden) return;
    const nodes = [...this.getNodes().entries()].filter(([, n]) => n.el.isConnected && glLayers(n).length);
    if (!nodes.length) { this.clear(); return; }
    this.raf = requestAnimationFrame((tt) => this.frame(tt));
    // every display frame (no 30 fps cap: it made the breathing look stop-motion next to the CSS motion)
    const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t;
    this.draw(nodes, t / 1000, dt);
  }

  clear() { const gl = this.gl; gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST); }

  draw(nodes, time, dt) {
    const gl = this.gl, c = this.canvas, sr = this.stage.getBoundingClientRect();
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = Math.round(sr.width * k), H = Math.round(sr.height * k);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    this.clear();
    gl.useProgram(this.prog);
    // same stacking as the DOM: stage order, the focus in front, a dragged bust above all
    nodes.sort(([, a], [, b]) => (!!a.dragging - !!b.dragging) || (a.focus - b.focus) || (a.order - b.order));
    const kB = 1 - Math.exp(-dt / 0.18); // the dim follows the CSS focus step (~600 ms glide)
    for (const [id, n] of nodes) {
      const e = n.entry;
      // bottom first: the shown look; in a depth crossfade the new one over it; in a mixed one only the side with depth.
      // During any crossfade stage.mjs owns depth-live.
      const layers = glLayers(n).map(([lk, wt]) => {
        const col = this.texture(`c:${lk.img}`, lk.img), dep = this.texture(`d:${lk.depth}|${lk.img}`, lk.depth, lk.img);
        return [col && dep ? col : null, dep, wt];
      });
      if (!n.xf) n.el.classList.toggle("depth-live", !!layers[0][0]);
      if (!layers.some(([c1]) => c1)) continue;
      const r = n.img.getBoundingClientRect();
      const x = (r.left - sr.left) * k, y = (r.top - sr.top) * k, w = r.width * k, h = r.height * k;
      if (w < 2 || h < 2 || x > W || y > H || x + w < 0 || y + h < 0) continue;
      // look: idle sway + pointer turn, eased
      const ph = n.phase;
      let tx = Math.sin(time * 0.33 + ph) * 0.6 + Math.sin(time * 0.11 + ph * 2) * 0.4;
      let ty = Math.sin(time * 0.24 + ph * 1.7) * 0.35;
      const p = this.pointer;
      if (p && performance.now() - p.t < 4000) {
        const cx = r.left + r.width / 2, cy = r.top + r.height * 0.3;
        const near = Math.max(0, 1 - Math.hypot((p.x - cx) / (r.width * 2.2), (p.y - cy) / (r.height * 1.6)));
        tx = tx * (1 - near) + Math.max(-1, Math.min(1, (p.x - cx) / (r.width * 1.2))) * near;
        ty = ty * (1 - near) + Math.max(-1, Math.min(1, (p.y - cy) / (r.height * 1.2))) * near;
      }
      const L = this.looks.get(id) ?? { x: tx, y: ty };
      const ease = 1 - Math.exp(-dt / 0.35);
      L.x += (tx - L.x) * ease; L.y += (ty - L.y) * ease;
      this.looks.set(id, L);
      const amp = n.focus ? 0.03 : 0.022;
      const opacity = Number(getComputedStyle(n.el).opacity) || 0;
      gl.viewport(x, H - (y + h), w, h); gl.scissor(Math.max(0, x), Math.max(0, H - (y + h)), w, h);
      const bT = this.focus && !n.focus && !n.dragging ? 0.6 : 1;
      n.bright = n.bright === undefined ? bT : n.bright + (bT - n.bright) * kB;
      for (const [c1, d1, weight] of layers) {
        if (!c1 || weight <= 0.001) continue;
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, c1.tex);
        gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, d1.tex);
        gl.uniform1i(this.u.uCol, 0); gl.uniform1i(this.u.uDep, 1);
        gl.uniform2f(this.u.uLook, (e.flip ? -1 : 1) * L.x * amp, L.y * amp * 0.6);
        gl.uniform2f(this.u.uDN, d1.dn[0], d1.dn[1]);
        gl.uniform1f(this.u.uFocusD, 0.5);
        gl.uniform1f(this.u.uBright, n.bright);
        gl.uniform1f(this.u.uFlip, e.flip ? 1 : 0);
        gl.uniform1f(this.u.uLod, Math.max(0, Math.log2(c1.h / h)));
        gl.uniform1f(this.u.uOpacity, opacity * weight);
        gl.uniform1f(this.u.uFrame, n.frame ? 1 : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
  }
}
