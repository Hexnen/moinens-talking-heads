// LOGO INTRO: a third kind of show ("logo"), a film-title logo reveal for the whole table (dev/logo-intro.md).
// The picture is drawn by logo-gl.mjs from the score in logo-score.mjs; the soundtrack (assets/sounds/logo-intro/) is cut
// to the same beats and starts on the picture's clock (AudioContext.getOutputTimestamp), late joiners at their offset.
//
//  - The GM plays it for everyone: api.logo.play() (the "play the logo intro" tool in the Talking Heads controls, or the
//    unassigned "logoPlay" key). It goes through the show writer like the VS and the intros: one world setting, every
//    seat on the table clock, queued behind a live show, skipped by a click / Escape here, Shift+click (GM) for everyone.
//  - The logo is a world setting (file picker); the default is the Invincible logo. Any transparent PNG / WebP, wide or
//    square, fits (logo-score.mjs fitLogo); a missing file falls back to the world's title set in type.
//  - First play: everything heavy happens before anyone watches. At world load (idle, once per page) the renderer is made
//    on a hidden canvas, its programs compile in parallel, the logo and the soundtrack load and decode, and every pass is
//    drawn once at the window's size, then shown for a few frames as a 4 px, almost transparent corner (so the compositor
//    has drawn a WebGL layer of this kind). A show's prepare() only checks that and fills what is missing.
//  - Static seats (reduced motion / "static") get one held frame of the logo (and the sound), cut in and out.
import { MODULE_ID, reducedMotion } from "../constants.mjs";
import { LOGO_MS, LOGO_S, BEATS, pickGlints, audioStart } from "./logo-score.mjs";
import { createLogoRenderer, glintsOf } from "./logo-gl.mjs";

export const LOGO_DEFAULT = "systems/invincible/assets/invincible-logo.webp";
export const LOGO_SOUND = `modules/${MODULE_ID}/assets/sounds/logo-intro/logo-intro.ogg`;
const LOGO_MAX = 1600;          // the logo picture's longer side on the GPU
const PIXELS_MAX = 2560 * 1440; // the film's backing store at most (high-DPI screens render at a lower scale)
const get = (k, d) => { try { return game.settings.get(MODULE_ID, k); } catch { return d; } };
const route = (p) => (/^(https?:|data:|blob:)/i.test(p) ? p : foundry.utils.getRoute(p));

/* ---------------- the one renderer, its logo and its sound (made once per page, reused by every show) ---------------- */
const S = { canvas: null, R: null, making: null, logos: new Map(), audio: null, audioUrl: "", warmed: "", run: null };

/** The film's pixel size for this window. */
export function filmSize(w = innerWidth, h = innerHeight, dpr = devicePixelRatio || 1) {
  let k = Math.min(dpr, 1.5);
  if (w * h * k * k > PIXELS_MAX) k = Math.sqrt(PIXELS_MAX / (w * h));
  return [Math.max(16, Math.round(w * k)), Math.max(16, Math.round(h * k))];
}

async function renderer() {
  if (S.R && !S.R.lost) return S.R;
  if (S.making) return S.making;
  S.making = (async () => {
    try { S.R?.dispose?.(); } catch { /* gone */ }
    const c = document.createElement("canvas");
    c.className = "mth-logo-film";
    Object.assign(c.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block", pointerEvents: "none" });
    const R = createLogoRenderer(c);
    R.setSize(...filmSize());
    await R.ready();
    S.canvas = c; S.R = R; S.warmed = ""; S.logoOn = "";
    return R;
  })();
  try { return await S.making; } finally { S.making = null; }
}

/** The world's title set in type: the logo when the picture cannot be read. */
function titleLogo() {
  const text = (game.world?.title || "Foundry").toUpperCase().slice(0, 28);
  const c = document.createElement("canvas"), x = c.getContext("2d");
  const font = `900 160px ${getComputedStyle(document.body).getPropertyValue("--font-primary") || "serif"}`;
  x.font = font;
  const w = Math.ceil(x.measureText(text).width) + 80;
  c.width = Math.min(4096, w); c.height = 260;
  x.font = font; x.textBaseline = "middle"; x.textAlign = "center";
  x.lineWidth = 14; x.strokeStyle = "#0b0b0b"; x.strokeText(text, c.width / 2, 132);
  x.fillStyle = "#f4f0e6"; x.fillText(text, c.width / 2, 132);
  return c;
}

/** The logo picture (decoded off the main thread, at most LOGO_MAX) and its glint points; cached per url. */
function logoOf(url) {
  const key = url || LOGO_DEFAULT;
  if (S.logos.has(key)) return S.logos.get(key);
  const p = (async () => {
    let src = null;
    try {
      const res = await fetch(route(key));
      if (!res.ok) throw new Error(`${res.status}`);
      const blob = await res.blob();
      const probe = await createImageBitmap(blob, { premultiplyAlpha: "none" });
      const k = Math.min(1, LOGO_MAX / Math.max(probe.width, probe.height));
      if (k < 1) { const w = Math.round(probe.width * k), h = Math.round(probe.height * k); probe.close?.(); src = await createImageBitmap(blob, { premultiplyAlpha: "none", resizeWidth: w, resizeHeight: h, resizeQuality: "high" }); }
      else src = probe;
    } catch (e) { console.warn(`${MODULE_ID} | logo intro: the logo ${key} could not be read, the world's title stands in`, e?.message ?? e); src = titleLogo(); }
    const glints = await glintsOf(src, pickGlints);
    return { src, glints };
  })();
  S.logos.set(key, p);
  while (S.logos.size > 3) S.logos.delete(S.logos.keys().next().value);
  return p;
}

/** The soundtrack, decoded once (an AudioBuffer plays in any context). */
function soundtrack() {
  if (S.audio) return S.audio;
  S.audio = (async () => {
    try {
      const res = await fetch(route(LOGO_SOUND));
      if (!res.ok) throw new Error(`${res.status}`);
      const data = await res.arrayBuffer();
      const ctx = game.audio?.interface ?? new OfflineAudioContext(2, 48000, 48000);
      return await ctx.decodeAudioData(data);
    } catch (e) { console.warn(`${MODULE_ID} | logo intro: no soundtrack`, e?.message ?? e); return null; }
  })();
  return S.audio;
}

/** Everything a show needs, made ahead: renderer, logo on the GPU, sound decoded, every pass drawn once at this size.
 *  `own`: the caller is the film mounting now. Anyone else (a queued show's prepare, a preview) only loads and decodes
 *  while a film plays: the one renderer is that film's, a logo swap or warm passes would show in it (bughunt r5). */
async function ready(url, { draw = true, own = false } = {}) {
  const [R, logo] = await Promise.all([renderer(), logoOf(url), soundtrack()]);
  if (S.run && !own) return R;
  const key = url || LOGO_DEFAULT;
  if (S.logoOn !== key) { R.setLogo(logo.src, logo.glints); S.logoOn = key; S.warmed = ""; }
  R.setSize(...filmSize());
  const sig = `${key}|${R.size.join("x")}`;
  if (draw && S.warmed !== sig) { R.warm(); S.warmed = sig; }
  return R;
}

/* ---------------- the look ---------------- */
const beats = () => ({ enterMs: Math.round(BEATS.fadeIn[1] * 1000), clashMs: Math.round(BEATS.hit * 1000), exitMs: Math.round(BEATS.fadeOut[0] * 1000) });

function startSound(buffer, startPage) {
  const ctx = game.audio?.interface;
  if (!ctx || !buffer || !ctx.gainNode) return null;                 // no gesture yet on this seat: Foundry plays nothing either
  try {
    if (ctx.state === "suspended") ctx.resume?.();
    const { when, offset } = audioStart(ctx.getOutputTimestamp?.(), startPage, performance.now(), ctx.currentTime);
    if (offset >= buffer.duration - 0.05) return null;
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    src.connect(gain); gain.connect(ctx.gainNode);
    src.start(when, offset);
    S.lastSound = { when, offset, at: ctx.currentTime, startPage, page: performance.now() };
    return { ctx, src, gain };
  } catch (e) { console.warn(`${MODULE_ID} | logo intro sound`, e); return null; }
}
function stopSound(s, fade = 0.12) {
  if (!s) return;
  try {
    const t = s.ctx.currentTime;
    s.gain.gain.cancelScheduledValues(t); s.gain.gain.setValueAtTime(s.gain.gain.value, t); s.gain.gain.linearRampToValueAtTime(0, t + fade);
    s.src.stop(t + fade + 0.02);
  } catch { /* already stopped */ }
}

export const logoLook = {
  id: "logo-film",
  timeline: () => beats(),
  // mounted this long before the start (player.mjs: the root invisible until then), so the sound is scheduled ahead and
  // its first sample is heard on the picture's first frame (the output latency included), not ~80 ms late
  premountMs: 450,
  /** In the lead: whatever the world-load warm-up has not made yet (never blocks the start). */
  prepare: async (payload, { reduced } = {}) => { await ready(payload?.img, { draw: !reduced }); },
  release: () => {},
  mount(ctx) {
    const url = ctx.payload?.img || LOGO_DEFAULT;
    let raf = 0, dead = false, sound = null;
    const h = {
      destroy() {
        dead = true; cancelAnimationFrame(raf);
        stopSound(sound);
        if (S.canvas?.parentElement === ctx.root) S.canvas.remove();
        if (S.run === h) S.run = null;
      }
    };
    S.run = h;
    (async () => {
      let R;
      try { R = await ready(url, { draw: false, own: true }); } catch (e) { console.warn(`${MODULE_ID} | logo intro`, e); return; }
      if (dead) return;
      R.setSize(...filmSize());
      ctx.root.append(S.canvas);
      const buf = await soundtrack();
      if (dead) return;
      sound = startSound(buf, ctx.startPage);
      if (ctx.reduced) { R.render(BEATS.glint, { cover: 1, bars: 1 }); return; }
      const frame = (now) => {
        if (dead) return;
        const t = (now - ctx.startPage) / 1000;
        if (t <= LOGO_S + 0.05) { if (t >= 0) R.render(t); raf = requestAnimationFrame(frame); }
      };
      raf = requestAnimationFrame(frame);
    })();
    return h;
  }
};

/** For checks and recordings: the last sound start and whether the film is warm. */
export const logoDebug = () => ({ lastSound: S.lastSound ?? null, warmed: S.warmed, logoOn: S.logoOn, running: !!S.run, size: S.R?.size ?? null, floatRT: S.R?.floatRT ?? null, lost: S.R?.lost ?? null });

/** For perf tools: the renderer (null until made). */
export const logoRenderer = () => S.R ?? null;

/* ---------------- world-load warm-up (an unwatched moment) ---------------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idle = () => new Promise((r) => (globalThis.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 2000 }) : setTimeout(r, 50)));
const rafP = () => new Promise((r) => requestAnimationFrame(() => r()));
let warmedThisLoad = false;
/** Once per page: make the renderer, load the world's logo and the sound, draw every pass at the window's size, then show
 *  the canvas for a few frames as a 4 px corner at 1/250 opacity (the compositor draws a WebGL layer of this kind once). */
export async function warmLogoIntro({ delay = 4000, isBusy = () => false } = {}) {
  if (warmedThisLoad) return "done";
  try {
    if (globalThis.localStorage?.getItem("mth.gpuWarm") === "off") return "off";
  } catch { /* no storage */ }
  if (reducedMotion() || get("spectacleMode", "full") !== "full") return "skip";
  await sleep(delay);
  for (let i = 0; i < 40 && (isBusy() || !canvas?.ready); i++) await sleep(500);
  if (isBusy()) return "busy";
  warmedThisLoad = true;
  try {
    await idle();
    const R = await ready(get("logoIntroImage", LOGO_DEFAULT), { draw: false });
    await idle();
    if (isBusy() || S.run) return "busy";
    R.warm(); S.warmed = `${S.logoOn}|${R.size.join("x")}`;
    // the corner: the page draws the film's layer a few times, nobody can see it
    const c = S.canvas;
    Object.assign(c.style, { position: "fixed", inset: "auto", right: "0", bottom: "0", width: "4px", height: "4px", zIndex: "1", opacity: "1" });
    document.body.append(c);
    for (let i = 0; i < 6; i++) { R.render(7.12, { cover: 0.004, bars: 1 }); await rafP(); }
    if (c.parentElement === document.body) c.remove();
    Object.assign(c.style, { position: "absolute", inset: "0", right: "", bottom: "", width: "100%", height: "100%", zIndex: "" });
    return "warmed";
  } catch (e) { console.warn(`${MODULE_ID} | logo intro warm-up`, e); return "error"; }
}

/* ---------------- settings, controls, keys ---------------- */
export function registerLogoSettings() {
  const f = foundry.data.fields;
  game.settings.register(MODULE_ID, "logoIntroImage", { name: "MTH.Show.Settings.LogoImage.Name", hint: "MTH.Show.Settings.LogoImage.Hint", scope: "world", config: true,
    type: new f.FilePathField({ categories: ["IMAGE"], blank: true, initial: LOGO_DEFAULT }),
    onChange: (v) => { if (S.R && !S.run) logoOf(v).catch(() => {}); } });
}

export function registerLogoControls(api, warn) {
  game.keybindings.register(MODULE_ID, "logoPlay", { name: "MTH.Show.Keys.logoPlay", restricted: true, editable: [], precedence: CONST.KEYBINDING_PRECEDENCE.NORMAL,
    onDown: () => { api()?.logo?.play().catch(warn); return true; } });
  Hooks.on("getSceneControlButtons", (controls) => {
    const g = controls?.talkingHeads;
    if (!g?.tools || !game.user.isGM) return;
    const order = Object.keys(g.tools).length;
    g.tools.logoIntro = { name: "logoIntro", order, title: "MTH.Show.Logo.Play", icon: "fa-solid fa-clapperboard", button: true, visible: true, onChange: () => api()?.logo?.play().catch(warn) };
    if (g.tools.settings) { g.tools.settings.order = order + 1; }
  });
}

export { LOGO_MS };
