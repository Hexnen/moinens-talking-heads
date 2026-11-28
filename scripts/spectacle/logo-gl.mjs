// LOGO INTRO, the renderer: one WebGL2 canvas that films the score (logo-score.mjs) like a lens would. No Foundry.
// Passes per frame (dev/logo-intro.md "How it is drawn"):
//   1. scene   (half res, HDR): the lights as instanced capsules / bokeh discs (aperture rim, chromatic fringe, cat's eye),
//              added together;
//   2. bright  (1/4 res): scene + the lit logo, what is brighter than the knee;
//   3. streak  (1/4 x 1/8): the anamorphic flare, a horizontal-only blur of the hottest light, four widening passes;
//   4. bloom   (1/8 .. 1/64 and back): dual-filter blur pyramid;
//   5. final   (full res): scene + the logo (focus, rim light from the moving light, light wrap, back halo, sheen, glints,
//              the boom's flash and shock ring) + bloom + streak, then exposure, filmic tone map, chromatic aberration,
//              vignette, grain, the scope bars and the show's opacity over the game.
// The canvas is made once and reused for every show (moved between show roots); programs compile in parallel
// (KHR_parallel_shader_compile) when the renderer is made, and warm() draws every pass once so the first real frame
// compiles nothing.
import { STRIDE, MAX_LIGHTS, frameLights, fitLogo, logoAt, cameraAt, exposureAt, coverAt, barsAt, frostAt, SCOPE } from "./logo-score.mjs";

const VS_FULL = `#version 300 es
out vec2 v_uv;
void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)); v_uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const VS_LIGHT = `#version 300 es
layout(location=0) in vec4 i0; layout(location=1) in vec4 i1; layout(location=2) in vec4 i2;
uniform vec2 u_half; uniform float u_px;
out vec2 v_p; flat out vec4 v_ab; flat out vec4 v_c; flat out vec4 v_s;
void main(){
  vec2 a = i0.xy, b = i0.zw; float r = i1.x + 2.0 * u_px;
  vec2 d = b - a; float L = length(d); vec2 dir = L > 1e-6 ? d / L : vec2(1.0, 0.0); vec2 nrm = vec2(-dir.y, dir.x);
  vec2 k = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec2 p = mix(a - dir * r, b + dir * r, k.x * 0.5 + 0.5) + nrm * r * k.y;
  v_p = p; v_ab = i0; v_c = vec4(i1.yzw, i1.x); v_s = i2;
  gl_Position = vec4(p / u_half, 0.0, 1.0);
}`;

const FS_LIGHT = `#version 300 es
precision highp float;
in vec2 v_p; flat in vec4 v_ab; flat in vec4 v_c; flat in vec4 v_s;
uniform float u_px; uniform vec2 u_half; uniform float u_hdr; uniform float u_edge;
out vec4 o;
float segd(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-9), 0.0, 1.0); return length(pa - ba * h); }
void main(){
  float r = v_c.w;
  float d = segd(v_p, v_ab.xy, v_ab.zw) / r;
  float aa = max(u_px / r * 1.3, u_edge);   // u_edge: how far the disc's edge is smeared (frosted glass: wide)
  if (d > 1.0 + aa) discard;
  float soft = v_s.x, rim = v_s.y, cat = v_s.z;
  // a real aperture: a hard-edged disc, brighter toward its rim, faint onion rings, red and blue edges a hair apart
  vec3 disc = vec3(smoothstep(1.0, 1.0 - aa, d * 0.984), smoothstep(1.0, 1.0 - aa, d), smoothstep(1.0, 1.0 - aa, d * 1.018));
  float ring = 1.0 + rim * (smoothstep(0.5, 0.97, d) * 0.85 - 0.18) + 0.05 * rim * sin(d * 41.0);
  // cat's eye: off the frame's centre the lens barrel cuts the disc (two apertures overlap)
  vec2 c = v_ab.xy; float off = clamp(length(c / u_half) - 0.3, 0.0, 1.0) * cat * 0.6;
  float d2 = length((v_p - c) + normalize(c + vec2(1e-5)) * off * r) / r;
  vec3 bok = disc * ring * smoothstep(1.0 + aa, 1.0, d2 * 0.985);
  vec3 prof = mix(bok, vec3(exp(-d * d * 3.4)), soft) * smoothstep(1.0 + aa, 1.0 - aa * 0.5, d);
  // a long capsule drops its round caps: a trail is a chain of capsules, and caps overlapping the next link doubled the
  // light at every joint (a string of pearls). Short ones (and discs) keep them.
  vec2 ab = v_ab.zw - v_ab.xy; float L = length(ab);
  // (a linear cross-fade across each joint: the two links' weights sum to one there)
  if (L > 0.6 * r) { float h = dot(v_p - v_ab.xy, ab) / (L * L), e = 0.3 * r / L; prof *= clamp((h + e) / (2.0 * e), 0.0, 1.0) * clamp((1.0 + e - h) / (2.0 * e), 0.0, 1.0); }
  o = vec4(v_c.rgb * prof * u_hdr, 1.0);
}`;

// shared: the camera, the logo and the boom (frame position fp -> HDR colour over a scene colour)
const COMMON = `
uniform float u_A;            // frame aspect
uniform vec4 u_cam;           // the camera at the logo's depth: s, x, y, roll
uniform sampler2D u_logo; uniform vec2 u_logoPx; uniform vec2 u_pad; // logo texture (a transparent border of u_pad, in logo units, round it), the logo's size (px)
uniform vec4 u_lrect;         // logo cx, cy, hw, hh (world)
uniform vec4 u_l0;            // defocus, smearX, alpha, front
uniform vec4 u_l1;            // rim, rimOmni, rimX, rimY
uniform vec4 u_l2;            // halo, sweep, sweepI, flash
uniform vec4 u_l3;            // glint, glint2, ring radius, ringI
uniform vec4 u_g;             // glint 1 xy, glint 2 xy (world)
uniform float u_hdr;          // 1 (float targets) or the 8-bit fallback's scale
float g_logoA = 0.0;          // compose() leaves the logo's coverage here (the final pass keeps glare off its face)
vec2 toWorld(vec2 fp){ vec2 q = fp - u_cam.yz; float c = cos(-u_cam.w), s = sin(-u_cam.w); return vec2(c * q.x - s * q.y, s * q.x + c * q.y) / u_cam.x; }
vec2 luvOf(vec2 w){ return vec2((w.x - u_lrect.x) / (2.0 * u_lrect.z) + 0.5, 0.5 - (w.y - u_lrect.y) / (2.0 * u_lrect.w)); }
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
vec2 tuv(vec2 luv){ return (luv + u_pad) / (1.0 + 2.0 * u_pad); }
vec4 tapLogo(vec2 luv, float lod){ return textureLod(u_logo, tuv(luv), lod); }
float aLogo(vec2 luv, float lod){ return textureLod(u_logo, tuv(luv), lod).a; }
// the logo over a scene colour; px = world units per output pixel; fine = the full-res pass (focus taps, sharp edges)
vec3 compose(vec2 fp, vec3 scene, float px, bool fine){
  vec3 col = scene;
  vec2 w = toWorld(fp);
  float pxw = px / u_cam.x;
  float baseLod = max(0.0, log2(max(1.0, u_logoPx.x * pxw / (2.0 * u_lrect.z))));
  // the boom: a white-gold flash and a shock ring
  vec2 dc = (w - u_lrect.xy) * vec2(1.0, 1.25);
  float dist = length(dc);
  col += u_l2.w * (exp(-dist * dist / 0.04) * 2.4 + exp(-dist * dist / 0.25) * 0.7) * vec3(1.0, 0.9, 0.74);   // a soft bloom of white, no edge
  if (u_l3.w > 0.001) { float rr = exp(-pow((dist - u_l3.z) / (0.05 + 0.06 * u_l3.z), 2.0)); col += rr * u_l3.w * vec3(1.0, 0.82, 0.55) * 0.55; }   // the shock ring: a soft swell of light, not a drawn line
  if (u_l0.z > 0.001) {
    vec2 luv = luvOf(w);
    vec2 m = u_pad + vec2((u_l0.x + u_l0.y) / (2.0 * u_lrect.z), u_l0.x / (2.0 * u_lrect.w));   // + the defocus and smear reach
    if (luv.x > -m.x && luv.y > -m.y && luv.x < 1.0 + m.x && luv.y < 1.0 + m.y) {
      // focus and smear: a 12-tap disc (defocus) plus a line to the right (the smear she drags it into)
      vec4 c; float lodC;
      float blur = u_l0.x / (2.0 * u_lrect.z), sm = u_l0.y / (2.0 * u_lrect.z);
      if (blur + sm > 0.0008) {
        // the mip carries the blur: its texel is about the taps' spacing, so 12 taps never show as 12 copies (the boom's ghost)
        float lod = baseLod + (fine ? log2(1.0 + (blur * 0.85 + sm * 0.25) * u_logoPx.x) : 2.5);
        lodC = lod;
        c = vec4(0.0);
        for (int i = 0; i < 12; i++) {
          float fi = float(i) + 0.5; float rad = sqrt(fi / 12.0); float an = fi * 2.39996;
          vec2 ofs = vec2(cos(an), sin(an) * u_lrect.z / u_lrect.w) * rad * blur + vec2(sm * fi / 12.0, 0.0);
          c += tapLogo(luv + ofs, lod);
        }
        c /= 12.0;
      } else { lodC = fine ? baseLod : baseLod + 2.0; c = tapLogo(luv, lodC); }
      // the edge: inside the silhouette near its border, and which way it faces
      float lb = max(baseLod + 1.5, lodC + 1.0);   // the edge is read a step softer than the picture, never inside it
      vec2 e = vec2(1.0 / u_logoPx.x, 1.0 / u_logoPx.y) * exp2(lb) * 0.9;
      float ab = aLogo(luv, lb);
      vec2 grad = vec2(aLogo(luv + vec2(e.x, 0.0), lb) - aLogo(luv - vec2(e.x, 0.0), lb), aLogo(luv - vec2(0.0, e.y), lb) - aLogo(luv + vec2(0.0, e.y), lb));
      vec2 nOut = -grad / max(length(grad), 1e-4);                         // outward, world-oriented (y up)
      float edgeIn = clamp(length(grad) * 1.6, 0.0, 1.0) * c.a;       // on the silhouette's edges (inside), from the slope
      vec3 base = c.a > 0.002 ? c.rgb / c.a : vec3(0.0);
      // the key light: a bevel from the soft alpha, lit from the upper left
      vec3 N = normalize(vec3(-nOut * length(grad) * 2.2, 1.0));
      float diff = max(dot(N, normalize(vec3(-0.45, 0.62, 0.64))), 0.0);
      vec3 lit = base * (0.035 + u_l0.w * (0.32 + 0.95 * diff));
      // the rim: her light (or the boom from all sides) catching the edges that face it
      vec2 toL = vec2(u_l1.z, u_l1.w) - w; float dl = length(toL);
      float facing = pow(max(dot(nOut, toL / max(dl, 1e-4)), 0.0), 1.4) * (0.45 + 0.55 * exp(-dl * 2.2));
      float rimT = edgeIn * mix(facing, 1.0, u_l1.y) * u_l1.x;
      rimT *= 1.0 - smoothstep(0.0004, 0.003, u_l0.x);              // an edge out of focus has no rim: round a soft logo it read as a second, ghost logo (v1's boom)
      vec3 rimC = vec3(1.0, 0.76, 0.42) * rimT * 2.2;
      // the sheen: a band of light that crosses the face, strongest on the raised edges
      vec2 q = (w - u_lrect.xy) / u_lrect.zw;
      float sc = (q.x * 0.5 + 0.5) + q.y * 0.16;
      float band = exp(-pow((sc - u_l2.y) / 0.075, 2.0)) * u_l2.z;
      vec3 spec = vec3(1.0, 0.93, 0.8) * band * (0.55 + 1.4 * edgeIn) * (0.35 + lum(base)) * 2.6;
      // light wrap: the bright background bleeds over the edges
      vec3 wrap = min(scene, vec3(1.0)) * edgeIn * 0.3;
      float a = c.a * u_l0.z;
      g_logoA = a;
      vec3 logoC = (lit * c.a + spec * c.a + rimC + wrap) * u_l0.z;
      // the back halo: light from behind it, outside its edge
      float hb = aLogo(luv, baseLod + 4.5);   // the silhouette, blurred wide (the transparent border lets it spread)
      vec3 halo = vec3(1.0, 0.8, 0.5) * hb * (1.0 - c.a) * u_l2.x * u_l0.z * 0.45;
      col = col * (1.0 - a) + logoC + halo;
    }
  }
  // glints: an anamorphic star on the logo's edge (sharp lines, never thinner than a pixel)
  for (int k = 0; k < 2; k++) {
    float gi = k == 0 ? u_l3.x : u_l3.y;
    if (gi < 0.003) continue;
    vec2 d = w - (k == 0 ? u_g.xy : u_g.zw);
    float lw = max(0.0013, pxw * 0.9);
    float star = exp(-dot(d, d) / 0.00004) * 5.0 + exp(-abs(d.y) / lw) * exp(-abs(d.x) / 0.2) * 2.2 + exp(-abs(d.x) / lw) * exp(-abs(d.y) / 0.06) * 1.0
      + exp(-abs(d.x + d.y) / (lw * 1.4)) * exp(-length(d) / 0.03) * 0.6 + exp(-abs(d.x - d.y) / (lw * 1.4)) * exp(-length(d) / 0.03) * 0.6;
    col += vec3(1.0, 0.94, 0.82) * star * gi * 3.0;
  }
  return col;
}`;

const FS_BRIGHT = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o;
uniform sampler2D u_scene; uniform vec2 u_sceneTexel; uniform float u_px; uniform float u_knee;
${COMMON}
void main(){
  vec2 t = u_sceneTexel;
  vec3 s = (texture(u_scene, v_uv + vec2(-t.x, -t.y)).rgb + texture(u_scene, v_uv + vec2(t.x, -t.y)).rgb + texture(u_scene, v_uv + vec2(-t.x, t.y)).rgb + texture(u_scene, v_uv + vec2(t.x, t.y)).rgb) * 0.25 / u_hdr;
  vec2 fp = (v_uv - 0.5) * vec2(u_A, 1.0);
  vec3 c = compose(fp, s, u_px, false);
  float l = max(c.r, max(c.g, c.b));
  float soft = clamp(l - u_knee * 0.5, 0.0, u_knee) ; soft = soft * soft / (4.0 * u_knee + 1e-4);
  float k = max(soft, l - u_knee) / max(l, 1e-4);
  o = vec4(min(c * k, vec3(64.0)) * u_hdr, 1.0);
}`;

const FS_DOWN = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o; uniform sampler2D u_src; uniform vec2 u_texel;
void main(){
  vec2 h = u_texel * 0.5;
  vec3 c = texture(u_src, v_uv).rgb * 4.0 + texture(u_src, v_uv - h).rgb + texture(u_src, v_uv + h).rgb + texture(u_src, v_uv + vec2(h.x, -h.y)).rgb + texture(u_src, v_uv - vec2(h.x, -h.y)).rgb;
  o = vec4(c / 8.0, 1.0);
}`;

const FS_UP = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o; uniform sampler2D u_src; uniform vec2 u_texel; uniform float u_k;
void main(){
  vec2 h = u_texel * 0.5;
  vec3 c = texture(u_src, v_uv + vec2(-h.x * 2.0, 0.0)).rgb + texture(u_src, v_uv + vec2(-h.x, h.y)).rgb * 2.0 + texture(u_src, v_uv + vec2(0.0, h.y * 2.0)).rgb
    + texture(u_src, v_uv + vec2(h.x, h.y)).rgb * 2.0 + texture(u_src, v_uv + vec2(h.x * 2.0, 0.0)).rgb + texture(u_src, v_uv + vec2(h.x, -h.y)).rgb * 2.0
    + texture(u_src, v_uv + vec2(0.0, -h.y * 2.0)).rgb + texture(u_src, v_uv + vec2(-h.x, -h.y)).rgb * 2.0;
  o = vec4(c / 12.0 * u_k, 1.0);
}`;

const FS_STREAK = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o; uniform sampler2D u_src; uniform vec2 u_texel; uniform float u_step; uniform float u_thr;
void main(){
  const float W[7] = float[7](0.05, 0.11, 0.18, 0.32, 0.18, 0.11, 0.05);
  vec3 c = vec3(0.0);
  for (int i = 0; i < 7; i++) {
    vec2 uv = v_uv + vec2(float(i - 3) * u_step * u_texel.x, 0.0);
    vec3 s = texture(u_src, uv).rgb;
    if (u_thr > 0.0) { s = 0.5 * (s + texture(u_src, uv + vec2(0.0, u_texel.y * 0.5)).rgb); s = max(s - vec3(u_thr), vec3(0.0)); }
    c += s * W[i];
  }
  o = vec4(c, 1.0);
}`;

const FS_FINAL = `#version 300 es
precision highp float;
in vec2 v_uv; out vec4 o;
uniform sampler2D u_scene; uniform sampler2D u_bloom; uniform sampler2D u_streak; uniform sampler2D u_frost; uniform float u_frostK; uniform vec2 u_frostTexel;
uniform vec2 u_res; uniform float u_px; uniform float u_exposure; uniform float u_cover; uniform float u_bars; uniform float u_time; uniform float u_grain;
${COMMON}
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 fp = (v_uv - 0.5) * vec2(u_A, 1.0);
  // the shock ring pushes the picture outward as it passes
  vec2 uv = v_uv;
  if (u_l3.w > 0.001) {
    vec2 w = toWorld(fp); vec2 dc = (w - u_lrect.xy) * vec2(1.0, 1.25); float dist = length(dc);
    float rr = exp(-pow((dist - u_l3.z) / 0.045, 2.0)) * u_l3.w;
    uv -= (dc / max(dist, 1e-4)) * rr * vec2(0.022 / u_A, 0.022);
  }
  // chromatic aberration grows toward the corners (the lens)
  vec2 cd = (uv - 0.5); float ca = dot(cd, cd) * 0.006;
  vec3 s = vec3(texture(u_scene, uv - cd * ca).r, texture(u_scene, uv).g, texture(u_scene, uv + cd * ca).b) / u_hdr;
  // frosted glass: the world is seen through a diffuser. The pyramid (frost) carries almost all of it; the glass's own
  // pebbling is a fixed jitter of where each pixel reads the diffused light and a fixed brightness mottle (static: it is
  // the glass, not the light).
  vec2 cell = floor(gl_FragCoord.xy / 3.0);
  vec2 jit = vec2(hash(cell), hash(cell + 17.3)) - 0.5;
  vec2 fuv = uv + jit * u_frostTexel * 0.9;
  vec3 fz = vec3(texture(u_frost, fuv - cd * ca * 2.0).r, texture(u_frost, fuv).g, texture(u_frost, fuv + cd * ca * 2.0).b) / u_hdr;
  fz *= 1.0 + (hash(cell * 1.37 + 5.1) - 0.5) * 0.08;
  s = mix(s, fz, u_frostK);
  vec3 c = compose((uv - 0.5) * vec2(u_A, 1.0), s, u_px, true);
  vec3 bl = texture(u_bloom, uv).rgb / u_hdr;
  vec3 st = texture(u_streak, uv).rgb / u_hdr;
  // the glare (bloom, streak) is kept mostly off the logo's face: the world is diffused, the logo stays crisp
  c += (bl * 0.42 + st * vec3(0.75, 0.86, 1.15) * 0.35) * (1.0 - 0.75 * g_logoA);   // the anamorphic streak, low: through the glass it is a soft smear
  c *= u_exposure;
  // vignette, then the filmic curve
  float vg = 1.0 - 0.42 * smoothstep(0.35, 1.05, length((v_uv - 0.5) * vec2(u_A / 1.6, 1.15)));
  c = aces(c * vg * 0.9);
  c = pow(c, vec3(1.0 / 2.2));
  // grain: 24 fps film grain, heavier in the dark
  float fr = floor(u_time * 24.0);
  float g = hash(gl_FragCoord.xy + fr * vec2(17.0, 59.0)) + hash(gl_FragCoord.xy * 0.73 + fr * vec2(41.0, 7.0)) - 1.0;
  c += g * u_grain * (0.55 + 0.45 * (1.0 - dot(c, vec3(0.333))));
  // the scope bars (2.39:1), sliding in
  float band = min(1.0, u_A / ${SCOPE.toFixed(2)}) * 0.5;
  float edge = mix(0.5, band, u_bars);
  float inBand = smoothstep(edge + u_px * 0.5, edge - u_px * 0.5, abs(fp.y));
  c *= inBand;
  c = max(c, vec3(0.0));
  o = vec4(c * u_cover, u_cover);
}`;

/** Make the renderer on `canvas` (an HTMLCanvasElement or OffscreenCanvas). Throws when WebGL2 is missing. */
export function createLogoRenderer(canvas) {
  const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: "default" });
  if (!gl) throw new Error("noWebGL2");
  const floatRT = !!gl.getExtension("EXT_color_buffer_float") || !!gl.getExtension("EXT_color_buffer_half_float");
  const parallel = gl.getExtension("KHR_parallel_shader_compile");
  const HDR = floatRT ? 1 : 1 / 12;
  let lost = false;
  canvas.addEventListener?.("webglcontextlost", (e) => { e.preventDefault(); lost = true; });

  /* ---- programs ---- */
  const progs = {};
  const make = (name, vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s); }
    gl.linkProgram(p);
    progs[name] = { p, u: null };
  };
  make("light", VS_LIGHT, FS_LIGHT);
  make("bright", VS_FULL, FS_BRIGHT);
  make("down", VS_FULL, FS_DOWN);
  make("up", VS_FULL, FS_UP);
  make("streak", VS_FULL, FS_STREAK);
  make("final", VS_FULL, FS_FINAL);
  const linked = () => Object.values(progs).every((x) => !parallel || gl.getProgramParameter(x.p, parallel.COMPLETION_STATUS_KHR));
  const check = () => {
    for (const [name, x] of Object.entries(progs)) {
      if (x.u) continue;
      if (!gl.getProgramParameter(x.p, gl.LINK_STATUS)) {
        const sh = gl.getAttachedShaders(x.p).map((s) => gl.getShaderInfoLog(s)).join("\n");
        throw new Error(`logo-gl ${name}: ${gl.getProgramInfoLog(x.p)}\n${sh}`);
      }
      const u = {}, n = gl.getProgramParameter(x.p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(x.p, i); u[info.name.replace(/\[0\]$/, "")] = gl.getUniformLocation(x.p, info.name); }
      x.u = u;
    }
  };

  /* ---- buffers ---- */
  const lights = new Float32Array(MAX_LIGHTS * STRIDE);
  const vao = gl.createVertexArray();
  const vbo = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  gl.bufferData(gl.ARRAY_BUFFER, lights.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, STRIDE * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(null);
  const empty = gl.createVertexArray();

  /* ---- targets ---- */
  const T = {};
  const target = (w, h) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, floatRT ? gl.RGBA16F : gl.RGBA8, w, h, 0, gl.RGBA, floatRT ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  };
  const drop = (t) => { if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); } };
  let W = 0, H = 0;
  function setSize(w, h) {
    w = Math.max(16, Math.round(w)); h = Math.max(16, Math.round(h));
    if (w === W && h === H) return false;
    W = w; H = h;
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    for (const k of Object.keys(T)) { drop(T[k]); delete T[k]; }
    const d = (k) => Math.max(2, Math.round(k));
    T.scene = target(d(w / 2), d(h / 2));
    T.b0 = target(d(w / 4), d(h / 4)); T.b1 = target(d(w / 8), d(h / 8)); T.b2 = target(d(w / 16), d(h / 16)); T.b3 = target(d(w / 32), d(h / 32)); T.b4 = target(d(w / 64), d(h / 64));
    T.s1 = target(d(w / 4), d(h / 8)); T.s2 = target(d(w / 4), d(h / 8));
    // the frosted glass: the scene diffused through a pyramid (1/4 .. 1/64), each level mixed into the one above it
    T.f1 = target(d(w / 4), d(h / 4)); T.f2 = target(d(w / 8), d(h / 8)); T.f3 = target(d(w / 16), d(h / 16)); T.f4 = target(d(w / 32), d(h / 32)); T.f5 = target(d(w / 64), d(h / 64));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return true;
  }

  /* ---- the logo ---- */
  const logo = { tex: gl.createTexture(), w: 2, h: 2, pad: [0, 0], glints: [[0.86, 0.12], [0.14, 0.12]] };
  gl.bindTexture(gl.TEXTURE_2D, logo.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 2, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(16));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);   // complete without mips: transparent until setLogo
  /** The logo picture (ImageBitmap / canvas, any size; premultiplied on upload) and its glint points ([[u, v], [u, v]]). */
  function setLogo(src, glints) {
    gl.bindTexture(gl.TEXTURE_2D, logo.tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // a transparent border round the picture (12 % of its long side): defocus, halo and edge reads spread past the box
    // without clamping onto the edge pixels
    const P = Math.round(0.12 * Math.max(src.width, src.height)), pw = src.width + 2 * P, ph = src.height + 2 * P;
    const pc = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(pw, ph) : Object.assign(document.createElement("canvas"), { width: pw, height: ph });
    const px = pc.getContext("2d");
    px.clearRect(0, 0, pw, ph); px.drawImage(src, P, P);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pc);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    logo.pad = [P / src.width, P / src.height];
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    logo.w = src.width; logo.h = src.height;
    if (glints) logo.glints = glints;
  }

  /* ---- one frame ---- */
  const full = (prog, dst) => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
    gl.viewport(0, 0, dst ? dst.w : W, dst ? dst.h : H);
    gl.useProgram(prog.p);
    gl.bindVertexArray(empty);
    return prog.u;
  };
  const bindTex = (unit, tex, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(loc, unit); };
  const setCommon = (u, F) => {
    gl.uniform1f(u.u_A, F.A); gl.uniform4f(u.u_cam, F.cam.s, F.cam.x, F.cam.y, F.cam.roll);
    if (u.u_logo) bindTex(3, logo.tex, u.u_logo);
    gl.uniform2f(u.u_logoPx, logo.w, logo.h); gl.uniform2f(u.u_pad, logo.pad[0], logo.pad[1]);
    const L = F.L;
    gl.uniform4f(u.u_lrect, L.cx, L.cy, L.hw, L.hh);
    gl.uniform4f(u.u_l0, L.defocus, L.smearX, L.on ? L.alpha : 0, L.front);
    gl.uniform4f(u.u_l1, L.rim, L.rimOmni, L.rimX, L.rimY);
    gl.uniform4f(u.u_l2, L.halo, L.sweep, L.sweepI, L.flash);
    gl.uniform4f(u.u_l3, L.glint, L.glint2, L.ring, L.ringI);
    gl.uniform4f(u.u_g, F.g[0], F.g[1], F.g[2], F.g[3]);
    gl.uniform1f(u.u_hdr, HDR);
  };

  /** The frame's numbers (pure, from the score): exported for tests / tools through the renderer. */
  function frameOf(t) {
    const A = W / H, fit = fitLogo(logo.w, logo.h, A), L = logoAt(t, fit, A / 2);
    const cam = cameraAt(t), s = 1 + (cam.s - 1) * 1.1;
    const g = logo.glints.flatMap(([u, v]) => [L.cx + (u - 0.5) * 2 * L.hw, L.cy + (0.5 - v) * 2 * L.hh]);
    return { A, fit, L, cam: { s, x: cam.x * 0.95, y: cam.y * 0.95, roll: cam.roll }, g, exposure: exposureAt(t), cover: coverAt(t), bars: barsAt(t), frost: frostAt(t) };
  }

  /** Draw time t (seconds). opts: { cover, bars } overrides (the static version). */
  function render(t, opts = {}) {
    if (lost || !W) return false;
    if (!progs.final.u) check();
    const F = frameOf(t);
    if (opts.cover != null) F.cover = opts.cover;
    if (opts.bars != null) F.bars = opts.bars;
    const n = frameLights(t, F.A, lights, F.fit);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    // 1. the lights
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.scene.fb);
    gl.viewport(0, 0, T.scene.w, T.scene.h);
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (n) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.blendEquation(gl.FUNC_ADD);
      const u = progs.light.u;
      gl.useProgram(progs.light.p);
      gl.uniform2f(u.u_half, F.A / 2, 0.5); gl.uniform1f(u.u_px, 1 / T.scene.h); gl.uniform1f(u.u_hdr, HDR); gl.uniform1f(u.u_edge, F.frost.edge);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, lights, 0, n * STRIDE);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      gl.disable(gl.BLEND);
    }
    // 1b. the frosted glass: down to 1/64, then back up, each level mixed into the one above (blend = constant alpha):
    // f1 = (1-w1) d1 + w1 (1-w2) d2 + ... + w1..w4 d5, a wide, energy-keeping diffusion with no edge left in it
    const fchain = [T.scene, T.f1, T.f2, T.f3, T.f4, T.f5];
    let u;
    for (let i = 0; i < 5; i++) {
      u = full(progs.down, fchain[i + 1]);
      bindTex(0, fchain[i].tex, u.u_src); gl.uniform2f(u.u_texel, 1 / fchain[i].w, 1 / fchain[i].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    for (let i = 5; i > 1; i--) {
      // the deeper the level, the more of it is kept: most of the light ends up in the widest levels
      gl.blendColor(0, 0, 0, Math.min(0.97, F.frost.spread - (i - 2) * 0.05));
      u = full(progs.up, fchain[i - 1]);
      bindTex(0, fchain[i].tex, u.u_src); gl.uniform2f(u.u_texel, 1 / fchain[i].w, 1 / fchain[i].h); gl.uniform1f(u.u_k, 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    // 2. what is bright (read from the diffused light: the bloom and the streak never see a hard edge)
    u = full(progs.bright, T.b0);
    setCommon(u, F);
    bindTex(0, T.f1.tex, u.u_scene); gl.uniform2f(u.u_sceneTexel, 0.5 / T.f1.w, 0.5 / T.f1.h);
    gl.uniform1f(u.u_px, 1 / T.b0.h); gl.uniform1f(u.u_knee, 0.8);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    // 3. the anamorphic streak
    const streak = [[T.b0, T.s1, 1, 1.6], [T.s1, T.s2, 3, 0], [T.s2, T.s1, 9, 0], [T.s1, T.s2, 27, 0]];
    for (const [src, dst, step, thr] of streak) {
      u = full(progs.streak, dst);
      bindTex(0, src.tex, u.u_src); gl.uniform2f(u.u_texel, 1 / src.w, 1 / src.h); gl.uniform1f(u.u_step, step * (src === T.b0 ? 1 : 1)); gl.uniform1f(u.u_thr, thr * HDR);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    // 4. bloom down, then up (added onto each level)
    const chain = [T.b0, T.b1, T.b2, T.b3, T.b4];
    for (let i = 0; i < 4; i++) {
      u = full(progs.down, chain[i + 1]);
      bindTex(0, chain[i].tex, u.u_src); gl.uniform2f(u.u_texel, 1 / chain[i].w, 1 / chain[i].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = 4; i > 0; i--) {
      u = full(progs.up, chain[i - 1]);
      bindTex(0, chain[i].tex, u.u_src); gl.uniform2f(u.u_texel, 1 / chain[i].w, 1 / chain[i].h); gl.uniform1f(u.u_k, 1.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);
    // 5. the picture
    u = full(progs.final, null);
    setCommon(u, F);
    bindTex(0, T.scene.tex, u.u_scene); bindTex(1, T.b0.tex, u.u_bloom); bindTex(2, T.s2.tex, u.u_streak); bindTex(4, T.f1.tex, u.u_frost);
    gl.uniform1f(u.u_frostK, F.frost.k); gl.uniform2f(u.u_frostTexel, 1 / T.f1.w, 1 / T.f1.h);
    gl.uniform2f(u.u_res, W, H); gl.uniform1f(u.u_px, 1 / H); gl.uniform1f(u.u_exposure, F.exposure * 1.0);
    gl.uniform1f(u.u_cover, F.cover); gl.uniform1f(u.u_bars, F.bars); gl.uniform1f(u.u_time, t); gl.uniform1f(u.u_grain, 0.032);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  /** Ready to draw without a compile wait: programs linked (polled, never blocking when the extension is there). */
  async function ready({ timeout = 8000 } = {}) {
    const t0 = performance.now();
    while (!linked() && performance.now() - t0 < timeout) await new Promise((r) => setTimeout(r, 16));
    check();
    return true;
  }
  /** Draw every pass once (tiny or real size): the driver builds its pipelines now, not in the show's first frame. */
  function warm(times = [5.85, 17.9, 19.2]) { for (const t of times) render(t); gl.flush(); }

  function dispose() {
    for (const k of Object.keys(T)) drop(T[k]);
    for (const x of Object.values(progs)) gl.deleteProgram(x.p);
    gl.deleteTexture(logo.tex); gl.deleteBuffer(vbo); gl.deleteVertexArray(vao); gl.deleteVertexArray(empty);
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }

  return { gl, canvas, setSize, setLogo, render, ready, warm, dispose, frameOf, get lost() { return lost || gl.isContextLost(); }, get floatRT() { return floatRT; }, get size() { return [W, H]; }, get logoSize() { return [logo.w, logo.h]; } };
}

/** Glint points from a logo picture: drawn small on a 2D canvas (CPU), its alpha read, pickGlints. */
export async function glintsOf(src, pick) {
  const k = Math.min(1, 256 / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
  const c = typeof OffscreenCanvas === "function" ? new OffscreenCanvas(w, h) : Object.assign(document.createElement("canvas"), { width: w, height: h });
  const x = c.getContext("2d", { willReadFrequently: true });
  x.drawImage(src, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return pick(a, w, h);
}
