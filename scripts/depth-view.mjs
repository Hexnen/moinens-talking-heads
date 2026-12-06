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
import { EDGE_GLSL, reducedMotion, retryDue } from "./constants.mjs";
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
uniform vec4 uInner; // the picture's box inside the viewport (a cutout's viewport has a margin: its pixels may move past the box)
${EDGE_GLSL}
float dAt(vec2 p){
  float a = textureLod(uCol, p, uLod + 1.).a;
  float d = clamp((textureLod(uDep, p, uLod + 1.).r - uDN.x) / max(1e-3, uDN.y - uDN.x), 0., 1.);
  return mix(uFocusD, d, smoothstep(.15, .6, a));
}
void main(){
  vec2 uv = (vUV - uInner.xy) / uInner.zw; if (uFlip > .5) uv.x = 1. - uv.x;
  float pin = smoothstep(0., .22, 1. - uv.y);
  vec2 p = uv;
  for (int i = 0; i < 8; i++) p = uv - uLook * (dAt(p) - uFocusD) * pin;
  if (p.x < 0. || p.y < 0. || p.x > 1. || p.y > 1.) { o = vec4(0); return; }
  vec4 c = textureLod(uCol, p, uLod);
  // soft edges: the straight image borders (constants.mjs EDGE: cutout below the shoulders, full frame all round)
  c *= edgeFade(p, uFrame);
  o = vec4(c.rgb * uBright, c.a) * uOpacity;
}`;

/**
 * Draw after layout, not inside requestAnimationFrame (wave-1 perf P3). Reading a bust's rect in rAF forces any layout
 * something else dirtied (Foundry's chat timestamps every 10 s: 6-9 ms) to run synchronously inside our frame, which
 * dropped frames. Instead the rAF only nudges a 1 px sentinel; the ResizeObserver callback runs right after the
 * browser's own layout of the same frame (before paint), where the rects are clean and current, and draws there.
 * If the callback did not come (sentinel not laid out), the next request draws the pending frame itself.
 */
export class PostLayoutTicker {
  constructor(parent, draw) {
    this.draw = draw; this.pend = null; this.flip = false;
    const el = this.el = document.createElement("div");
    el.className = "mth-depth-tick";
    parent.append(el);
    this.ro = typeof ResizeObserver === "function" ? new ResizeObserver(() => this.flush()) : null;
    this.ro?.observe(el);
  }
  /** Queue one draw (args) for after this frame's layout. */
  request(...args) {
    if (this.pend) this.flush(); // the last one never got its callback: draw it now (one frame late)
    this.pend = args;
    if (!this.ro) { this.flush(); return; }
    this.flip = !this.flip;
    this.el.style.width = this.flip ? "2px" : "1px";
  }
  flush() { const a = this.pend; if (!a) return; this.pend = null; this.draw(...a); }
  cancel() { this.pend = null; }
}

/** The stage is not shown (hideLocal, combat view hidden): nothing to draw, no loop (render() wakes the view). */
export const stageHidden = (stage) => !stage?.isConnected || !!stage.classList?.contains("is-hidden");

const loadImage = (src) => new Promise((res, rej) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => res(im); im.onerror = rej; im.src = src; });

/**
 * Decode a picture OFF the main thread (wave-2 L5, like wave-1 P1 did for the probe): fetch -> createImageBitmap on the
 * blob. `colour`: premultiplied (texImage2D ignores UNPACK_PREMULTIPLY_ALPHA for an ImageBitmap: the bitmap carries it)
 * with the browser's colour conversion, like the old <img> upload; a depth map: straight, no colour conversion (data).
 * A blob createImageBitmap cannot decode falls back to an <img> (whose upload honours the pixelStorei flags).
 * @returns {Promise<ImageBitmap|HTMLImageElement>}
 */
export async function decodePicture(url, { colour = true } = {}) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  try {
    return await createImageBitmap(blob, colour ? { premultiplyAlpha: "premultiply", colorSpaceConversion: "default" } : { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  } catch (err) {
    console.debug("moinens-talking-heads | depth: off-thread decode failed, <img> decode instead", url, err);
    const u = URL.createObjectURL(blob);
    try { return await loadImage(u); } finally { URL.revokeObjectURL(u); }
  }
}
const sizeOf = (im) => ({ w: im.naturalWidth || im.width, h: im.naturalHeight || im.height });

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
    this.lost = false;
    this.#initGl();
    // key -> {status: loading|ready|error|evicted, promise, tex, w, h, dn?, failedAt?}
    this.tex = new SizedLru({ budget: GPU_BUDGET, onEvict: (_k, r) => { if (r.tex && !this.lost && !gl.isContextLost()) gl.deleteTexture(r.tex); r.status = "evicted"; } });
    this.looks = new Map(); // entry id -> {x, y}
    this.decoding = new Map(); // colour picture -> {refs, p}: ONE decode shared by its texture and its map's normalise
    this.focus = false; this.last = 0; this.raf = 0; this.active = false;
    this.pointer = null;
    this.ticker = new PostLayoutTicker(stage, (nodes, time, dt) => this.draw(nodes, time, dt));
    window.addEventListener("pointermove", (e) => { this.pointer = { x: e.clientX, y: e.clientY, t: performance.now() }; }, { passive: true });
    document.addEventListener("visibilitychange", () => this.wake());
    // context loss (GPU reset, driver update, the page's context cap): without preventDefault the browser never gives
    // it back. The textures died with it; the busts show their flat <img> until it is restored (review M1).
    c.addEventListener("webglcontextlost", (e) => {
      e.preventDefault(); this.lost = true;
      cancelAnimationFrame(this.raf); this.raf = 0; this.ticker.cancel();
      this.tex.clear({ free: false });
      for (const [, n] of this.getNodes()) n.el.classList.remove("depth-live");
    });
    c.addEventListener("webglcontextrestored", () => {
      try { this.#initGl(); } catch (err) { console.warn("moinens-talking-heads | depth canvas: no restore", err); return; }
      this.tex.clear({ free: false }); this.lost = false;
      console.info("moinens-talking-heads | depth canvas: WebGL context restored");
      this.wake();
    });
    stage.append(c);
  }

  /** Program, uniforms and fixed state on the (new or restored) context. */
  #initGl() {
    const gl = this.gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = this.prog = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    this.u = Object.fromEntries(["uCol", "uDep", "uLook", "uDN", "uFocusD", "uBright", "uFlip", "uLod", "uOpacity", "uFrame", "uInner"].map((k) => [k, gl.getUniformLocation(p, k)]));
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.enable(gl.SCISSOR_TEST);
  }

  setFocus(f) { this.focus = f; this.wake(); }

  wake() { if (!this.raf && !this.lost) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  /** Did this look's textures fail to load (retried after a back-off)? The preloader does not wait for those. */
  failed(e) { return !!e?.depth && [this.tex.peek(`c:${e.img}`), this.tex.peek(`d:${e.depth}|${e.img}`)].some((r) => r?.status === "error"); }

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
    if (this.lost) return null; // nothing loads onto a lost context (it would never become ready)
    let have = this.tex.get(key);
    // a failed load is retried after a back-off: a network blip must not keep the look flat for the session (L3)
    if (have && retryDue(have, performance.now())) { this.tex.delete(key); have = null; }
    if (have) return have.status === "ready" ? have : null;
    const gl = this.gl;
    const rec = { status: "loading", promise: null, tex: null, w: 0, h: 0 };
    this.tex.set(key, rec, 0);
    // the colour picture is decoded once for both users: its own texture, and the figure mask of its depth map's
    // range (leased now, before any await, so a texture + map load started together share it)
    const cut = this.#lease(depthOf ?? src);
    rec.promise = (async () => {
      const im = depthOf ? await decodePicture(urlFor(src), { colour: false }) : await cut.p;
      try {
        if (this.tex.peek(key) !== rec || this.lost || gl.isContextLost()) return; // evicted / context lost meanwhile
        const t = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, t);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !depthOf);
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, im);
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
        const sz = sizeOf(im);
        Object.assign(rec, { tex: t, w: sz.w, h: sz.h });
        this.tex.resize(key, rgba8MipBytes(rec.w, rec.h));
        if (depthOf) rec.dn = await this.normalise(im, await cut.p);
        if (rec.status !== "loading") return; // evicted while normalising (its texture is freed)
        rec.status = "ready";
        this.trim();
        this.wake();
      } finally { if (depthOf) im.close?.(); }
    })().catch((e) => { if (rec.status === "loading") { rec.status = "error"; rec.failedAt = performance.now(); } console.warn("moinens-talking-heads | depth texture", src, e); })
      .finally(() => cut.done());
    return null;
  }

  /** A shared decode of colour picture `src` ({p, done}); the bitmap is closed when its last user is done. */
  #lease(src) {
    let e = this.decoding.get(src);
    if (!e) { e = { refs: 0, p: decodePicture(urlFor(src)) }; e.p.catch(() => {}); this.decoding.set(src, e); }
    e.refs++;
    let open = true;
    return { p: e.p, done: () => {
      if (!open) return; open = false;
      if (--e.refs > 0) return;
      if (this.decoding.get(src) === e) this.decoding.delete(src);
      e.p.then((b) => b.close?.(), () => {});
    } };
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

  /** Depth range over the FIGURE (cutout alpha > .5): 2nd..98th percentile, on a 256 px copy. `cutIm` is the decoded
   *  colour picture (shared with its texture: no second decode); bitmaps are scaled down off-thread first. */
  async normalise(depthIm, cutIm) {
    const sz = sizeOf(depthIm);
    const S = 256, h = S, w = Math.max(1, Math.round(S * sz.w / sz.h));
    const small = async (im) => (typeof ImageBitmap === "function" && im instanceof ImageBitmap
      ? createImageBitmap(im, { resizeWidth: w, resizeHeight: h, resizeQuality: "medium" }) : im);
    const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    const draw = async (im) => { const x = await small(im); g.clearRect(0, 0, w, h); g.drawImage(x, 0, 0, w, h); if (x !== im) x.close?.(); return g.getImageData(0, 0, w, h).data; };
    const d = await draw(depthIm);
    const a = await draw(cutIm);
    const v = [];
    for (let i = 0; i < w * h; i++) if (a[i * 4 + 3] > 128) v.push(d[i * 4] / 255);
    if (v.length < 50) return [0, 1];
    v.sort((x, y) => x - y);
    return [v[Math.floor(v.length * 0.02)], v[Math.floor(v.length * 0.98)]];
  }

  frame(t) {
    this.raf = 0;
    if (document.hidden || this.lost || stageHidden(this.stage)) { this.ticker.cancel(); return; } // render() wakes it when shown (L1)
    const all = this.getNodes();
    const nodes = [...all.entries()].filter(([, n]) => n.el.isConnected && glLayers(n).length);
    // motion state of busts that left the stage (entry ids are new on every show, L7)
    if (this.looks.size > nodes.length) for (const id of this.looks.keys()) if (!all.has(id)) this.looks.delete(id);
    this.active = nodes.length > 0;
    if (!nodes.length) { this.ticker.cancel(); this.clear(); return; }
    // every display frame (no 30 fps cap: it made the breathing look stop-motion next to the CSS motion). Reduced
    // motion: no sway, no pointer turn, so one frame per change (layout, focus, loads and the drag wake it), no loop (M3)
    if (!reducedMotion()) this.raf = requestAnimationFrame((tt) => this.frame(tt));
    const dt = Math.min(0.1, (t - this.last) / 1000); this.last = t;
    this.ticker.request(nodes, t / 1000, dt);
  }

  clear() { const gl = this.gl; gl.disable(gl.SCISSOR_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.SCISSOR_TEST); }

  draw(nodes, time, dt) {
    if (this.lost || this.gl.isContextLost()) return;
    const still = reducedMotion();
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
      let tx = still ? 0 : Math.sin(time * 0.33 + ph) * 0.6 + Math.sin(time * 0.11 + ph * 2) * 0.4;
      let ty = still ? 0 : Math.sin(time * 0.24 + ph * 1.7) * 0.35;
      const p = still ? null : this.pointer;
      if (p && performance.now() - p.t < 4000) {
        const cx = r.left + r.width / 2, cy = r.top + r.height * 0.3;
        const near = Math.max(0, 1 - Math.hypot((p.x - cx) / (r.width * 2.2), (p.y - cy) / (r.height * 1.6)));
        tx = tx * (1 - near) + Math.max(-1, Math.min(1, (p.x - cx) / (r.width * 1.2))) * near;
        ty = ty * (1 - near) + Math.max(-1, Math.min(1, (p.y - cy) / (r.height * 1.2))) * near;
      }
      const L = this.looks.get(id) ?? { x: tx, y: ty };
      const ease = still ? 1 : 1 - Math.exp(-dt / 0.35);
      L.x += (tx - L.x) * ease; L.y += (ty - L.y) * ease;
      this.looks.set(id, L);
      const amp = n.focus ? 0.03 : 0.022;
      const opacity = Number(getComputedStyle(n.el).opacity) || 0;
      // 2026-12-06 (owner: hair cut at the top under the cursor): a cutout's box is not a frame, so the viewport gets a
      // margin of the largest shift (sides + top; the bottom is pinned) and its displaced pixels may stand past the box
      const mx = n.frame ? 0 : Math.ceil(amp * 0.5 * w) + 1, my = n.frame ? 0 : Math.ceil(amp * 0.6 * 0.5 * h) + 1;
      const vx = x - mx, vy = H - (y + h), vw = w + 2 * mx, vh = h + my;
      gl.viewport(vx, vy, vw, vh); gl.scissor(Math.max(0, vx), Math.max(0, vy), vw, vh);
      gl.uniform4f(this.u.uInner, mx / vw, my / vh, w / vw, h / vh);
      const bT = this.focus && !n.focus && !n.dragging ? 0.6 : 1;
      n.bright = n.bright === undefined || still ? bT : n.bright + (bT - n.bright) * kB;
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
