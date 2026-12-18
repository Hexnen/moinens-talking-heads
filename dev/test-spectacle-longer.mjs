// Longer VS and intro (the user 2026-11-25: "i vs i intro mogą być dłuższe"): the looks' mount() on a recording DOM, over the
// whole settable range. Every WAAPI animation is recorded with its node, keyframes, delay, duration and fill, so the checks
// read the motion itself: a longer show has more motion (not a longer still), the static version has none, a late joiner
// gets the same animations shifted by its offset, every animation ends with the show, and no two animations that fill the
// same property of one node run at once (the later one would hide the earlier: the bug class of layering a surge on a drift).
// Run from the module folder: node dev/test-spectacle-longer.mjs
import assert from "node:assert/strict";

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}

/* ---------------- a recording DOM, just big enough for the looks' mount() ---------------- */
let anims = [];
const ctx2d = () => new Proxy({}, { get(_, k) {
  if (k === "getImageData") return (x, y, w, h) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4).fill(255) });
  if (typeof k === "string" && k.startsWith("create")) return () => ({ addColorStop() {}, setTransform() {} });
  if (k === "measureText") return (t) => ({ width: String(t).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
  return () => {};
}, set() { return true; } });
class Style { setProperty(k, v) { this[k] = v; } }
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.parent = null; this.style = new Style(); this.dataset = {}; this.className = ""; this.attrs = {}; this.text = ""; this.width = 0; this.height = 0; }
  get classList() { const el = this; return { add: (...c) => { el.className = [...new Set([...el.className.split(" ").filter(Boolean), ...c])].join(" "); }, contains: (c) => el.className.split(" ").includes(c) }; }
  get isConnected() { let n = this; while (n.parent) n = n.parent; return n === body; }
  get firstChild() { return this.children[0] ?? null; }
  set textContent(t) { this.text = String(t); }
  get textContent() { return this.text + this.children.map((c) => (typeof c === "string" ? c : c.textContent)).join(""); }
  append(...cs) { for (const c of cs) { if (c == null) continue; if (typeof c !== "string") { c.parent?.children.splice(c.parent.children.indexOf(c), 1); c.parent = this; } this.children.push(c); } }
  prepend(c) { c.parent = this; this.children.unshift(c); }
  appendChild(c) { this.append(c); return c; }
  replaceChildren(...cs) { this.children = []; this.append(...cs); }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = v; }
  getAttribute(k) { return this.attrs[k]; }
  addEventListener() {}
  getContext() { return ctx2d(); }
  get offsetWidth() { const t = this.textContent; return Math.max(20, t.length * (parseFloat(this.style.fontSize) || 20) * 0.55); }
  get offsetHeight() { return (parseFloat(this.style.fontSize) || 20) * 1.15; }
  get clientWidth() { return 1600; } get clientHeight() { return 900; }
  all() { return this.children.filter((c) => typeof c !== "string").flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) {
    const parts = sel.trim().split(/\s+/);
    const match = (e, p) => (p.startsWith(".") ? e.className.split(" ").includes(p.slice(1)) : e.tag === p);
    if (parts.length === 1) return this.all().filter((e) => match(e, parts[0]));
    return this.all().filter((e) => match(e, parts[0])).flatMap((e) => e.querySelectorAll(parts.slice(1).join(" ")));
  }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null; }
  animate(keyframes, opts) {
    const a = { node: this, keyframes, delay: opts.delay ?? 0, duration: opts.duration ?? 0, fill: opts.fill ?? "none", iterations: opts.iterations ?? 1, cancel() {}, finished: Promise.resolve() };
    anims.push(a);
    return a;
  }
}
const body = new El("body");
globalThis.OffscreenCanvas = class extends El { constructor(w, h) { super("canvas"); this.width = w; this.height = h; } };
globalThis.document = {
  createElement: (t) => new El(t),
  createElementNS: (ns, t) => new El(t),
  documentElement: { clientWidth: 1600, clientHeight: 900 },
  body,
  fonts: { load: async () => {}, check: () => true },
  querySelector: () => null
};
globalThis.innerWidth = 1600; globalThis.innerHeight = 900;
globalThis.DOMMatrix = class { scale() { return this; } };
globalThis.game = { settings: { get: () => true } };
globalThis.requestIdleCallback = undefined;

const VS = await import("../scripts/spectacle/look-vs.mjs");
const IN = await import("../scripts/spectacle/look-intro.mjs");
const VL = await import("../scripts/spectacle/vs-layout.mjs");
const IL = await import("../scripts/spectacle/intro-layout.mjs");
const T = await import("../scripts/spectacle/timeline.mjs");
const S = await import("../scripts/spectacle/show-state.mjs");

/* a picture: a transparent-background cut-out (the analyser reads a 255-alpha mock, so every picture is a "frame") */
const pic = { bitmap: { width: 900, height: 1500 }, w: 900, h: 1500 };
/* a fake LETR: records play / word calls */
let plays = [];
const letters = {
  play: (text, o) => { plays.push({ text, o }); return { stop() {}, text }; },
  word: (kind, o) => ({ text: kind === "rumble" ? "GRRMM" : "X", play: { kind, magnitude: 0.5 } }),
  measure: () => ({ plan: { contactMs: 60 } }),
  impact: null
};

const card = (name, extra = {}) => ({ name, img: "a.webp", strip: "", count: 1, color: "", tier: "named", ...extra });
const vsPay = (nH, nF, names = true) => ({ layout: "auto", names, sides: { heroes: Array.from({ length: nH }, (_, i) => card(`H${i}`)), foes: Array.from({ length: nF }, (_, i) => card(`F${i}`)) }, more: { heroes: 0, foes: 0 } });
const introPay = (pose) => ({ name: "Omni-Man", img: "a.webp", pose: pose ? "pose.png" : "", title: "Viltrumite", quote: "Think, Mark! Think!", color: "#aa0000" });

function mount(kind, payload, tableMs, { offsetMs = 0, reduced = false, picture = null } = {}) {
  anims = []; plays = [];
  const root = new El("div"); root.dataset.show = "show1"; body.append(root);
  const look = kind === "vs" ? VS.comicVs : IN.comicIntro;
  const tl = T.normalizeTimeline(look.timeline(payload, { tableMs, reduced }), tableMs, reduced);
  const h = look.mount({ root, kind, payload, timeline: tl, reduced, offsetMs, startPage: 1000, picture: picture ?? ((u) => (u ? { ...pic } : null)), letters, isGM: true });
  // read what the stage drew before destroy() drops it
  const eyes = root.querySelectorAll(".mth-vs-eyes").map((c) => ({ w: c.width, h: c.height }));
  const bands = root.querySelectorAll(".mth-vs-band").map((x) => ({ heroes: x.className.includes("heroes"), left: parseFloat(x.style.left), width: parseFloat(x.style.width), top: parseFloat(x.style.top), height: parseFloat(x.style.height), from: x.dataset.from }));
  h.destroy?.();
  root.remove();
  return { tl, anims: anims.slice(), plays: plays.slice(), root, eyes, bands };
}
/** Every animation's own time on the show's clock: [start, end] (delay + offsetMs .. + duration x iterations). */
const span = (a, off) => [a.delay + off, a.delay + off + a.duration * (Number.isFinite(a.iterations) ? a.iterations : 1)];
/** The properties a keyframe list animates. */
const props = (a) => new Set(a.keyframes.flatMap((k) => Object.keys(k).filter((p) => !["offset", "easing", "composite"].includes(p))));
/** Pairs of animations on one node and one property that both apply at some instant, where the later one hides the earlier
 *  one while it should still show: a filling animation is hidden by a later one over the whole later span (when that one
 *  fills too) or its active span. A "no fill" one-off over a filled one only matters when the filled one is in motion. */
const firstOf = (a, p) => a.keyframes.find((k) => p in k)?.[p];
const lastOf = (a, p) => [...a.keyframes].reverse().find((k) => p in k)?.[p];
function clashes(list, off) {
  const out = [];
  for (let j = 0; j < list.length; j++) for (let i = 0; i < j; i++) {
    const a = list[i], b = list[j];
    if (a.node !== b.node) continue;
    const shared = [...props(a)].filter((p) => props(b).has(p));
    if (!shared.length) continue;
    const [a0, a1] = span(a, off), [b0, b1] = span(b, off);
    // bh10: a later animation's backwards fill covers the earlier one's whole span, so a fade-out built with fill "both" hid
    // its fade-in; it is a hand-off only when it is not held before its start, or the earlier one never changes the value
    const still = shared.every((p) => a.keyframes.every((k) => !(p in k) || String(k[p]) === String(firstOf(b, p))));
    const handoff = b0 >= a1 - 1 && shared.every((p) => String(lastOf(a, p)) === String(firstOf(b, p))) && (b.fill === "forwards" || b.fill === "none" || still);
    if ((b.fill === "both" || b.fill === "backwards") && !handoff) out.push({ a, b, shared, why: "later animation fills over the earlier" });
    else if (Math.max(a0, b0) < Math.min(a1, b1) - 1) out.push({ a, b, shared, why: "both in motion at once" });
  }
  return out;
}
const motionCount = (r) => r.anims.length;
const holdMotion = (r) => r.anims.filter((a) => { const [s, e] = span(a, 0); return e > r.tl.clashMs + 600 && s < r.tl.exitMs - 100 && s > r.tl.clashMs + 300; }).length;

/* ---------------- pure beats over the whole range ---------------- */
await test("lengths: VS 3.5-10 s default 6 s, intro 2.5-8 s default 4.5 s; plus-ultra's gate mirrors VS max", async () => {
  assert.deepEqual(S.LENGTH.vs, { min: 3500, max: 10000, def: 6000 });
  assert.deepEqual(S.LENGTH.intro, { min: 2500, max: 8000, def: 4500 });
  const { readFileSync } = await import("node:fs");
  const gate = readFileSync(new URL("../../invincible-plus-ultra/scripts/combat/spectacle-gate.mjs", import.meta.url), "utf8");
  assert.match(gate, new RegExp(`VS_MAX = ${S.LENGTH.vs.max};`), "spectacle-gate.mjs VS_MAX = Talking Heads' LENGTH.vs.max");
});

await test("VS beats scale over the range: clash early (<= 1.3 s), entrance and exit grow, surges fill the hold, none static", () => {
  let lastExit = 0, lastN = 0;
  for (let ms = S.LENGTH.vs.min; ms <= S.LENGTH.vs.max; ms += 250) {
    const tl = T.normalizeTimeline(VL.vsBeats(ms), ms), st = T.normalizeTimeline(VL.vsBeats(ms, true), ms, true);
    assert.ok(tl.enterMs <= tl.clashMs && tl.clashMs <= 1300 && tl.clashMs <= tl.exitMs && tl.endMs === ms);
    assert.equal(st.clashMs, tl.clashMs); assert.equal(st.exitMs, ms); assert.equal(st.enterMs, 0);
    const exitLen = ms - tl.exitMs;
    assert.ok(exitLen >= lastExit - 1e-9 && exitLen <= 800 + 1e-9, `exit ${exitLen} at ${ms}`); lastExit = exitLen;
    const su = VL.vsSurges(tl);
    assert.ok(su.length >= lastN, `surges never fewer in a longer show (${ms})`); lastN = su.length;
    assert.ok(su.length <= VL.SURGE.max);
    su.forEach((q, i) => {
      assert.ok(q.at >= tl.clashMs + VL.SURGE.after && q.at + VL.SURGE.ms <= tl.exitMs - VL.SURGE.before, JSON.stringify({ ms, q }));
      if (i) assert.ok(q.at - su[i - 1].at >= VL.SURGE.ms + 300, "surges never run together");
    });
    assert.deepEqual(VL.vsSurges(st), [], "static: no surge");
    // the longest still stretch of the hold (after the captions, between surges, before the exit) stays short
    const marks = [tl.clashMs + VL.SURGE.after, ...su.flatMap((q) => [q.at, q.at + VL.SURGE.ms]), tl.exitMs];
    const gaps = marks.slice(1).map((m, i) => m - marks[i]);
    assert.ok(Math.max(...gaps) <= 2700, `longest hold stretch without a beat ${Math.max(...gaps)} ms at ${ms}`);
  }
  assert.equal(VL.vsSurges(T.normalizeTimeline(VL.vsBeats(6000), 6000)).length, 1, "default: one re-clash");
  assert.equal(VL.vsSurges(T.normalizeTimeline(VL.vsBeats(10000), 10000)).length, 3);
});

await test("intro beats scale: title hit early, balloon after the title, the quote word by word, hold beats of their own over the hold, menace only with the pose", () => {
  for (let ms = S.LENGTH.intro.min; ms <= S.LENGTH.intro.max; ms += 250) for (const pose of [false, true]) {
    const tl = T.normalizeTimeline(IL.introBeats(ms), ms);
    assert.ok(tl.enterMs <= tl.clashMs && tl.clashMs <= 900 && tl.clashMs <= tl.exitMs && tl.endMs === ms);
    const ex = IL.introExtras(tl, { words: 4, pose });
    assert.ok(ex.balloonAt > tl.clashMs + 200 && ex.balloonAt + 280 + ex.wordMs * 3 < tl.exitMs, JSON.stringify({ ms, ex }));
    // v2 (judge 2026-11-26): the beats are the hold's own, never waiting for the reading (they never fired at 3.0 / 4.5 s)
    assert.ok(ex.beats.length >= 1, JSON.stringify({ ms, ex }));
    for (const b of ex.beats) assert.ok(b >= tl.clashMs + 600 && b <= tl.exitMs - IL.INTRO_HOLD.before + 1, JSON.stringify({ ms, b }));
    for (let i = 1; i < ex.beats.length; i++) assert.ok(ex.beats[i] - ex.beats[i - 1] >= IL.INTRO_HOLD.beatMs + 100, JSON.stringify({ ms, beats: ex.beats }));
    if (!pose) assert.deepEqual(ex.menace, []);
    else {
      assert.ok(ex.menace.length >= 1 && ex.menace.length === ex.menaceEnd.length);
      for (const [i, t] of ex.menace.entries()) assert.ok(t > tl.clashMs && t <= tl.exitMs - 450 + 1e-9 && ex.menaceEnd[i] > t + 500 && ex.menaceEnd[i] <= tl.exitMs - 120 + 1e-9, JSON.stringify({ ms, ex }));
    }
    const st = T.normalizeTimeline(IL.introBeats(ms, true), ms, true);
    assert.equal(st.clashMs, tl.clashMs);
    const sx = IL.introExtras(st, { words: 4, pose });
    assert.deepEqual([sx.wordMs, sx.beats, sx.menace], [0, [], []], "static: none");
  }
  const d = IL.introExtras(T.normalizeTimeline(IL.introBeats(4500), 4500), { words: 4, pose: true });
  assert.ok(d.wordMs > 0 && d.menace.length === 2 && d.beats.length === 3, JSON.stringify(d));
  assert.equal(IL.introExtras(T.normalizeTimeline(IL.introBeats(3000), 3000), { words: 8 }).beats.length, 2, "the world's 3.0 s: two beats");
  assert.equal(IL.introExtras(T.normalizeTimeline(IL.introBeats(8000), 8000), { words: 4 }).beats.length, 6);
});

/* ---------------- the looks' mount over the range ---------------- */
const VS_CASES = [["2v2 names", vsPay(2, 2)], ["2v2 eyes", vsPay(2, 2, false)], ["5v5 eyes", vsPay(5, 5, false)], ["6v8 crowd", vsPay(6, 8)], ["1v1 names", vsPay(1, 1)]];

await test("VS mount: a longer show has more motion in its hold; static has none; every animation ends with the show", () => {
  for (const [name, pay] of VS_CASES) {
    const short = mount("vs", pay, 3500), def = mount("vs", pay, 6000), long = mount("vs", pay, 10000);
    assert.ok(holdMotion(def) > holdMotion(short), `${name}: 6 s hold ${holdMotion(def)} vs 3.5 s ${holdMotion(short)}`);
    assert.ok(holdMotion(long) > holdMotion(def), `${name}: 10 s hold ${holdMotion(long)} vs 6 s ${holdMotion(def)}`);
    for (const r of [short, def, long]) for (const a of r.anims) {
      const [, e] = span(a, 0);
      assert.ok(e <= r.tl.endMs + 1, `${name}: an animation runs past the end (${e} > ${r.tl.endMs}) on ${a.node.className}`);
    }
    const st = mount("vs", pay, 10000, { reduced: true });
    assert.equal(motionCount(st), 0, `${name}: static draws no animation`);
  }
});

await test("VS mount: no two animations hide each other on one node (drift + surges are one track), at 3.5, 6 and 10 s", () => {
  for (const [name, pay] of VS_CASES) for (const ms of [3500, 6000, 10000]) {
    const c = clashes(mount("vs", pay, ms).anims, 0);
    assert.deepEqual(c.map((x) => `${x.a.node.className} ${x.shared} ${x.why}`), [], `${name} at ${ms}`);
  }
});

await test("VS mount: a late joiner gets the same animations, shifted by its offset (and the same LETR word, joined mid-life)", () => {
  for (const [name, pay] of VS_CASES) {
    const a = mount("vs", pay, 6000), b = mount("vs", pay, 6000, { offsetMs: 3200 });
    assert.equal(b.anims.length, a.anims.length, name);
    a.anims.forEach((x, i) => { const y = b.anims[i]; assert.equal(y.delay, x.delay - 3200, `${name} #${i} ${x.node.className}`); assert.equal(y.duration, x.duration); });
    assert.deepEqual(b.plays.map((p) => p.o.startAt), a.plays.map((p) => p.o.startAt), "LETR starts on the shared clock, not the join");
  }
});

await test("eye strips stay eyes only with the longer show: every band canvas at least 4 : 1, bands reach past the window edge", () => {
  for (const pay of [vsPay(1, 1, false), vsPay(2, 2, false), vsPay(5, 5, false), vsPay(1, 3, false)]) for (const ms of [3500, 6000, 10000]) {
    const r = mount("vs", pay, ms);
    // the band canvases (class mth-vs-eyes) are made at the band's size x dpr
    assert.ok(r.eyes.length >= 2, "bands drawn");
    for (const c of r.eyes) assert.ok(c.w / c.h >= VL.STRIP_EYES.ratio - 0.01, `${c.w}x${c.h}`);
    assert.ok(r.bands.length >= 2, "bands placed");
    for (const x of r.bands) {
      if (x.heroes) assert.ok(x.left < 0, "a hero band starts left of the window (its outer end never shows)");
      else assert.ok(x.left + x.width > 1600, "a foe band ends right of the window");
    }
  }
});

await test("eye strips, one set: strip > manual frame > default per card, one band height, the same on a late joiner and in the static version", () => {
  const strip = { bitmap: { width: 1536, height: 384 }, w: 1536, h: 384 };
  const picture = (u) => (!u ? null : u.startsWith("strip/") ? { ...strip } : { ...pic });
  const mk = (n, kind) => card(`${kind}${n}`, kind === "strip" ? { strip: `strip/${n}.webp` } : kind === "frame" ? { eyes: [0.2, 0.1, 0.6, 0.06] } : {});
  const kinds = ["strip", "frame", "default", "strip", "default"];
  const pay = { layout: "auto", names: false, sides: { heroes: kinds.map((k, i) => mk(i, k)), foes: [...kinds].reverse().map((k, i) => mk(i + 10, k)) }, more: { heroes: 0, foes: 0 } };
  const runs = [mount("vs", pay, 6000, { picture }), mount("vs", pay, 6000, { offsetMs: 2500, picture }), mount("vs", pay, 6000, { reduced: true, picture })];
  for (const r of runs) {
    assert.deepEqual(r.bands.filter((b) => b.heroes).map((b) => b.from), kinds);
    assert.deepEqual(r.bands.filter((b) => !b.heroes).map((b) => b.from), [...kinds].reverse());
    const hs = r.bands.map((b) => b.height);
    assert.ok(Math.max(...hs) - Math.min(...hs) < 1e-6, `one height: ${hs.join()}`);
  }
  // a frame whose picture did not load, a strip that is a portrait: no guess from the outline, the default
  const r2 = mount("vs", { ...pay, sides: { heroes: [card("A", { eyes: [0.2, 0.1, 0.6, 0.06], img: "" }), card("B", { strip: "p/portrait.webp" })], foes: [card("C")] } }, 6000, { picture });
  assert.deepEqual(r2.bands.map((b) => b.from), ["default", "default", "default"]);
});

await test("eye strips: a strip / frame picture still loading on this seat shows the default, then takes its place when it arrives", async () => {
  let ready = false;
  const strip = { bitmap: { width: 1536, height: 384 }, w: 1536, h: 384 };
  const picture = (u) => (!ready || !u ? null : u.startsWith("strip/") ? { ...strip } : { ...pic });
  const pay = { layout: "auto", names: false, sides: { heroes: [card("A", { strip: "strip/a.webp" }), card("B")], foes: [card("C", { eyes: [0.2, 0.1, 0.6, 0.06] })] }, more: { heroes: 0, foes: 0 } };
  for (const reduced of [false, true]) {
    anims = [];
    const root = new El("div"); root.dataset.show = "late"; body.append(root);
    const tl = T.normalizeTimeline(VS.comicVs.timeline(pay, { tableMs: 6000, reduced }), 6000, reduced);
    ready = false;
    const h = VS.comicVs.mount({ root, kind: "vs", payload: pay, timeline: tl, reduced, offsetMs: 0, startPage: 1000, picture, letters, isGM: false });
    const froms = () => root.querySelectorAll(".mth-vs-band").map((x) => x.dataset.from);
    assert.deepEqual(froms(), ["default", "default", "default"], "nothing warm yet");
    ready = true;
    await new Promise((r) => setTimeout(r, 300));
    assert.deepEqual(froms(), ["strip", "default", "frame"], `reduced ${reduced}: swapped in (B has neither: stays the default)`);
    h.destroy?.(); root.remove();
  }
});

await test("intro mount: more motion when longer, the quote arrives whole, rumble words only with the pose, static none, no hidden animations", () => {
  for (const pose of [false, true]) {
    const short = mount("intro", introPay(pose), 2500), def = mount("intro", introPay(pose), 4500), long = mount("intro", introPay(pose), 8000);
    assert.ok(holdMotion(long) > holdMotion(short), `pose ${pose}: 8 s ${holdMotion(long)} vs 2.5 s ${holdMotion(short)}`);
    for (const r of [short, def, long]) {
      for (const a of r.anims) assert.ok(span(a, 0)[1] <= r.tl.endMs + 1, `${a.node.className} runs past the end`);
      assert.deepEqual(clashes(r.anims, 0).map((x) => `${x.a.node.className} ${x.shared} ${x.why}`), []);
      const rumble = r.plays.filter((p) => p.text === "GRRMM");
      if (!pose) assert.equal(rumble.length, 0);
      else {
        // (v5: at 8 s the cut-in's three boosts take all three words with their booms)
        assert.ok(rumble.length >= 1 || r.plays.filter((p) => p.text === "X").length === 3, "rumble words with the pose");
        for (const p of rumble) {
          assert.equal(p.o.lang, "en"); assert.equal(p.o.space, "screen");
          assert.ok(p.o.startAt - 1000 + p.o.hold <= r.tl.exitMs, "a rumble word leaves by the exit");
        }
      }
    }
    // v5 (dev/intro-variants-v5.md, judge v4 D1 / shared item 5): the cut-in's balloon flies in already lettered (the quote
    // is read whole from its arrival, never typed in); the other variants letter it their own way (test-intro-variants)
    assert.equal(def.anims.filter((a) => a.node.className === "mth-in-word").length, 0, "the quote arrives whole");
    assert.ok(def.anims.some((a) => a.node.className === "mth-in-balloon"), "the balloon flies in");
    const st = mount("intro", introPay(pose), 8000, { reduced: true });
    assert.equal(st.anims.length, 0); assert.equal(st.plays.filter((p) => p.text === "GRRMM").length, 0);
    const late = mount("intro", introPay(pose), 4500, { offsetMs: 2000 });
    def.anims.forEach((x, i) => assert.equal(late.anims[i].delay, x.delay - 2000));
  }
});

await test("intro ribbon text (the user 2026-11-25): the NAME big on the yellow, the title small on the black plate before it", () => {
  const text = (r) => ({ main: r.root.querySelector(".mth-in-title")?.textContent, kick: r.root.querySelector(".mth-in-kicker")?.textContent ?? null, r });
  for (const pose of [false, true]) for (const reduced of [false, true]) {
    const { main, kick, r } = text(mount("intro", introPay(pose), 4500, { reduced }));
    assert.equal(main, "Omni-Man"); assert.equal(kick, "Viltrumite", `pose ${pose} reduced ${reduced}`);
    const k = r.root.querySelector(".mth-in-kicker"), tb = r.root.querySelector(".mth-in-tbox");
    assert.ok(parseFloat(k.style.top) < 0, "the plate sits over the ribbon");
    assert.ok(parseFloat(k.style.left) <= parseFloat(tb.style.left), "the plate starts at or left of the name: read first");
    assert.ok(parseFloat(k.style.fontSize) < parseFloat(r.root.querySelector(".mth-in-title").style.fontSize), "the plate is the small line");
  }
  // v3 (dev/intro-variants-v3.md): the default (cut-in, FLIGHT) has no beats to re-stamp on; the name lands on the hit and
  // the plate slides in right after it, at every length
  for (const ms of [2500, 4500, 8000]) {
    const lr = mount("intro", introPay(true), ms);
    const at = (cls) => lr.anims.find((a) => a.node.className === cls && a.fill === "both")?.delay;
    assert.ok(Number.isFinite(at("mth-in-title")) && at("mth-in-kicker") > at("mth-in-title"), `${ms}: the plate after the name`);
  }
  // no distinct title (the default, or a masked character: introPayload puts the public name in both): the name alone
  for (const title of ["", "Omni-Man", "OMNI-MAN"]) {
    const { main, kick } = text(mount("intro", { ...introPay(false), title }, 4500));
    assert.equal(main, "Omni-Man"); assert.equal(kick, null, `title "${title}"`);
  }
  const masked = text(mount("intro", { ...introPay(false), name: "Mysterious Stranger", title: "Mysterious Stranger" }, 4500));
  assert.equal(masked.main, "Mysterious Stranger"); assert.equal(masked.kick, null);
  // a long name still fits: shrunk to the stretch, never under the floor (two lines past it); a long title shrinks onto it too
  const W = 1600, H = 900, avail = ((IL.INTRO.text.to - IL.INTRO.text.from) * W) / Math.cos(Math.atan(IL.slopeOf(IL.INTRO.ribbon.deg, IL.INTRO.ribbon.rise, W, H)));
  const long = mount("intro", { ...introPay(false), name: "Allen the Alien, Champion of the Coalition of Planets", title: "Unopan Champion of the Coalition of Planets, Last of" }, 4500);
  const t = long.root.querySelector(".mth-in-title"), k = long.root.querySelector(".mth-in-kicker");
  assert.ok(parseFloat(t.style.fontSize) >= IL.INTRO.title.floor * H - 0.01, "the name never under the floor");
  assert.ok(parseFloat(long.root.querySelector(".mth-in-tbox").style.width) <= avail + 0.5, "the name within its stretch");
  assert.ok(parseFloat(k.style.fontSize) >= 12 - 0.01 && (k.style.whiteSpace === "normal" || k.offsetWidth <= avail + 0.5), "the plate within the stretch");
});

console.log(process.exitCode ? "FAILED" : `OK ${passed} tests`);
