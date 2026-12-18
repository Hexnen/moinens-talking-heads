// Character intro variants (dev/intro-variants.md): the choice (rotation without repeats, the asked / the character's own
// variant first), the payload, the masking of the character's own choice, and every variant's mount on a recording DOM:
// all lengths, pose cut-out / full-frame portrait / silhouette, long names and titles, no title, no quote, the static
// version, late joiners, and the text fitted on screen at window sizes down to 1366 x 768.
// Run from the module folder: node dev/test-intro-variants.mjs
import assert from "node:assert/strict";

let passed = 0;
async function test(name, fn) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { process.exitCode = 1; console.log(`FAIL ${name}\n`, e); }
}

/* ---------------- a recording DOM (as dev/test-spectacle-longer.mjs), window size switchable ---------------- */
let anims = [];
const VIEW = { W: 1600, H: 900 };
// a 2D context double: getImageData answers with a picture's alpha: a "cut" bitmap has a transparent border and an opaque
// figure in its middle (the analyser and the profile read it), anything else is opaque
const ctx2d = () => {
  let src = null;
  return new Proxy({}, { get(_, k) {
    if (k === "drawImage") return (s) => { src = s; };
    if (k === "getImageData") return (x, y, w, h) => {
      const d = new Uint8ClampedArray(Math.max(1, w * h) * 4).fill(255);
      if (src?.cut) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const inside = i > w * 0.3 && i < w * 0.7 && j > h * 0.04; d[(j * w + i) * 4 + 3] = inside ? 255 : 0; }
      return { data: d };
    };
    if (typeof k === "string" && k.startsWith("create")) return () => ({ addColorStop() {}, setTransform() {} });
    if (k === "measureText") return (t) => ({ width: String(t).length * 10, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 });
    return () => {};
  }, set() { return true; } });
};
class Style { setProperty(k, v) { this[k] = v; } }
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.parent = null; this.style = new Style(); this.dataset = {}; this.className = ""; this.attrs = {}; this.text = ""; this.width = 0; this.height = 0; }
  get classList() { const el = this; return { add: (...c) => { el.className = [...new Set([...el.className.split(" ").filter(Boolean), ...c])].join(" "); }, contains: (c) => el.className.split(" ").includes(c) }; }
  get isConnected() { let n = this; while (n.parent) n = n.parent; return n === body; }
  get firstChild() { return this.children[0] ?? null; }
  set textContent(t) { this.text = String(t); this.children = []; }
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
  // text width: 0.55 em per character, wrapped to maxWidth when white-space is normal
  get offsetWidth() { const t = this.textContent, fs = parseFloat(this.style.fontSize) || 20, w = Math.max(20, t.length * fs * 0.55); const mw = parseFloat(this.style.maxWidth); return this.style.whiteSpace !== "nowrap" && mw ? Math.min(w, mw) : w; }
  get offsetHeight() { const t = this.textContent, fs = parseFloat(this.style.fontSize) || 20, w = Math.max(20, t.length * fs * 0.55); const mw = parseFloat(this.style.maxWidth); const lines = this.style.whiteSpace !== "nowrap" && mw ? Math.ceil(w / mw) : 1; return fs * 1.15 * lines; }
  get clientWidth() { return VIEW.W; } get clientHeight() { return VIEW.H; }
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
  get documentElement() { return { clientWidth: VIEW.W, clientHeight: VIEW.H }; },
  body,
  fonts: { load: async () => {}, check: () => true },
  querySelector: () => null
};
Object.defineProperty(globalThis, "innerWidth", { get: () => VIEW.W, configurable: true });
Object.defineProperty(globalThis, "innerHeight", { get: () => VIEW.H, configurable: true });
globalThis.DOMMatrix = class { scale() { return this; } };
globalThis.game = { settings: { get: () => true } };
globalThis.requestIdleCallback = undefined;

const V = await import("../scripts/spectacle/intro-variants.mjs");
const IN = await import("../scripts/spectacle/look-intro.mjs");
const IL = await import("../scripts/spectacle/intro-layout.mjs");
const T = await import("../scripts/spectacle/timeline.mjs");
const S = await import("../scripts/spectacle/show-state.mjs");
const C = await import("../scripts/spectacle/cast-pure.mjs");
const ID = await import("../scripts/spectacle/intro-data.mjs");

/* pictures: a pose cut-out (transparent background), a full-frame portrait, none (silhouette) */
const PICS = {
  cut: () => ({ bitmap: { width: 1024, height: 1536, cut: true }, w: 1024, h: 1536 }),
  frame: () => ({ bitmap: { width: 900, height: 1200 }, w: 900, h: 1200 }),
  sil: () => null
};
let plays = [], impacts = [];
const letters = {
  play: (text, o) => { plays.push({ text, o }); return { stop() {}, text }; },
  word: (kind) => ({ text: kind === "rumble" ? "GRRMM" : "X", play: { kind, magnitude: 0.5 } }),
  measure: () => ({ plan: { contactMs: 60 } }),
  impact: { play: (spec) => { impacts.push(spec); return { stop() {} }; } }
};
const pay = (variant, o = {}) => ({ name: "Omni-Man", img: "a.webp", pose: "pose.png", title: "Viltrumite", quote: "Think, Mark! Think!", color: "#c8102e", variant, ...o });

function mount(payload, tableMs, { offsetMs = 0, reduced = false, pic = "cut", W = 1600, H = 900 } = {}) {
  anims = []; plays = []; impacts = [];
  VIEW.W = W; VIEW.H = H;
  const root = new El("div"); root.dataset.show = `show${Math.random().toString(36).slice(2, 7)}`; body.append(root);
  const look = IN.comicIntro;
  const tl = T.normalizeTimeline(look.timeline(payload, { tableMs, reduced }), tableMs, reduced);
  const p = PICS[pic]();
  const h = look.mount({ root, kind: "intro", payload, timeline: tl, reduced, offsetMs, startPage: 1000, picture: (u) => (u && p ? { ...p } : null), letters, isGM: true });
  const box = (n) => n && { x: parseFloat(n.style.left), y: parseFloat(n.style.top), w: parseFloat(n.style.width), h: parseFloat(n.style.height) };
  const out = { tl, anims: anims.slice(), plays: plays.slice(), root, variant: root.dataset.variant,
    title: root.querySelector(".mth-in-title"), kick: root.querySelector(".mth-in-kicker"), tbox: root.querySelector(".mth-in-tbox"),
    balloon: box(root.querySelector(".mth-in-balloon") ?? root.querySelector(".mth-in-caption")), hit: box(root.querySelector(".mth-in-anchor")), impacts: impacts.slice() };
  h.destroy?.();
  root.remove();
  return out;
}
const span = (a, off) => [a.delay + off, a.delay + off + a.duration * (Number.isFinite(a.iterations) ? a.iterations : 1)];
const props = (a) => new Set(a.keyframes.flatMap((k) => Object.keys(k).filter((p) => !["offset", "easing", "composite"].includes(p))));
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
const holdMotion = (r) => r.anims.filter((a) => { const [s, e] = span(a, 0); return e > r.tl.clashMs + 600 && s < r.tl.exitMs - 100 && s > r.tl.clashMs + 300; }).length;
const inside = (b, W, H, tol = 1) => b && b.x >= -tol && b.y >= -tol && b.x + b.w <= W + tol && b.y + b.h <= H + tol;

/* ---------------- the choice ---------------- */
await test("variants: four ids, cut-in the default; unknown ids play the default, the payload keeps any id-like string", () => {
  assert.deepEqual([...V.INTRO_VARIANTS].slice(0, 4), ["cut-in", "drop", "smash", "page"], "the four first, newer variants after them");
  assert.equal(new Set(V.INTRO_VARIANTS).size, V.INTRO_VARIANTS.length, "no id twice");
  assert.equal(V.DEFAULT_VARIANT, "cut-in");
  for (const v of V.INTRO_VARIANTS) { assert.equal(V.cleanVariant(v), v); assert.equal(V.playable(v), v); }
  for (const bad of ["", "nope", "<b>", "CUT-IN", null, 7, "x".repeat(30)]) assert.equal(V.cleanVariant(bad), "");
  assert.equal(V.playable("future-variant"), "cut-in");
  assert.equal(C.sanitizePayload("intro", { name: "N", variant: "future-variant" }).variant, "future-variant", "a newer client's id travels");
  assert.equal(C.sanitizePayload("intro", { name: "N", variant: "<script>" }).variant, "");
  assert.equal(C.sanitizePayload("intro", { name: "N", variant: "x".repeat(40) }).variant, "");
  assert.deepEqual(Object.keys(IN.VARIANT_LOOKS).sort(), [...V.INTRO_VARIANTS].sort(), "every variant has a look");
});

await test("rotation: a random pick never repeats any of the last two different variants; all eligible ones come up", () => {
  assert.equal(V.avoidCount(4), 2); assert.equal(V.avoidCount(1), 0); assert.equal(V.avoidCount(2), 1); assert.equal(V.avoidCount(5), 2);
  const rands = Array.from({ length: 40 }, (_, i) => i / 40);
  for (const recent of [["drop", "smash"], ["cut-in", "cut-in", "page"], ["page", "drop", "drop"], ["smash"]]) {
    const last = V.lastDistinct(recent, 2);
    const got = new Set(rands.map((r) => V.pickVariant(recent, () => r)));
    for (const g of got) assert.ok(!last.includes(g), `${recent} -> ${g}`);
    assert.deepEqual([...got].sort(), V.INTRO_VARIANTS.filter((v) => !last.includes(v)).sort(), `${recent}: every eligible variant`);
  }
  assert.deepEqual(new Set(rands.map((r) => V.pickVariant([], () => r))).size, V.INTRO_VARIANTS.length, "no history: any");
  // a long simulated session: no variant twice in a row, and none of the last two again
  let recent = [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const seen = {};
  for (let i = 0; i < 400; i++) {
    const v = V.resolveVariant({ recent, rand: rnd }).variant;
    assert.ok(!recent.slice(-2).includes(v), `step ${i}: ${v} after ${recent.slice(-2)}`);
    seen[v] = (seen[v] ?? 0) + 1;
    recent = V.pushRecent(recent, v);
  }
  for (const v of V.INTRO_VARIANTS) assert.ok(seen[v] > 240 / V.INTRO_VARIANTS.length, `${v} played ${seen[v]} of 400`);   // 60 of 400 with four
  assert.ok(recent.length <= V.RECENT_MAX);
});

await test("rotation: the variant asked for wins, then the character's own, then the rotation; a broken rand stays in range", () => {
  assert.deepEqual(V.resolveVariant({ requested: "page", own: "drop", recent: ["page"] }), { variant: "page", random: false }, "asked for: even a repeat");
  assert.deepEqual(V.resolveVariant({ requested: "", own: "drop", recent: ["drop"] }), { variant: "drop", random: false }, "the character's own");
  assert.deepEqual(V.resolveVariant({ requested: "bogus", own: "bogus" , recent: [], rand: () => 0 }).random, true);
  for (const r of [NaN, -1, 1, 5, Infinity]) assert.ok(V.INTRO_VARIANTS.includes(V.pickVariant([], () => r)), String(r));
  assert.deepEqual(V.pushRecent(["drop", "<x>", 7], "page"), ["drop", "page"]);
  assert.equal(V.pushRecent(Array(20).fill("drop"), "page").length, V.RECENT_MAX);
});

await test("intro data: the character's variant is stored, merged token over actor, and masked like the rest", () => {
  assert.equal(ID.cleanIntro({ variant: "smash" }).variant, "smash");
  assert.equal(ID.cleanIntro({ variant: "nope" }).variant, "");
  assert.equal(ID.isEmptyIntro(ID.cleanIntro({ variant: "drop" })), false, "a variant alone is worth saving");
  assert.equal(ID.mergeIntro({ variant: "drop" }, { variant: "page" }).variant, "page");
  assert.equal(ID.mergeIntro({ variant: "drop" }, {}).variant, "drop");
  const plain = { type: "npc", combatantName: "Omni-Man", tokenName: "Omni-Man", tokenSrc: "t.webp", protoSrc: "t.webp", art: "", actorImg: "a.webp" };
  const masked = { ...plain, combatantName: "Mysterious Stranger", tokenName: "Mysterious Stranger", tokenSrc: "mask.webp", protoSrc: "t.webp" };
  assert.equal(C.masked(masked), true);
  assert.equal(ID.introVariantOf(plain, { variant: "drop" }, {}), "drop");
  assert.equal(ID.introVariantOf(masked, { variant: "drop" }, {}), "", "a masked character never uses the base actor's choice");
  assert.equal(ID.introVariantOf(masked, { variant: "drop" }, { variant: "smash" }), "smash", "its unlinked token's own choice counts");
  assert.equal(ID.introPayload(plain, { title: "Viltrumite" }, null, "page").variant, "page", "the payload carries the resolved variant");
});

await test("beats: every variant keeps the timeline's order over the whole length range; the static version ends with the full one", () => {
  for (const v of V.INTRO_VARIANTS) for (let ms = S.LENGTH.intro.min; ms <= S.LENGTH.intro.max; ms += 250) {
    const tl = T.normalizeTimeline(IL.variantBeats(v, ms), ms);
    assert.ok(tl.enterMs <= tl.clashMs && tl.clashMs < tl.exitMs && tl.exitMs < tl.endMs, `${v} ${ms}: ${JSON.stringify(tl)}`);
    assert.ok(tl.clashMs >= 300, `${v} ${ms}: the hit is not at the very start`);
    assert.ok(tl.endMs - tl.exitMs >= 300, `${v} ${ms}: an exit that can be seen`);
    const st = T.normalizeTimeline(IL.variantBeats(v, ms, true), ms, true);
    assert.equal(st.clashMs, tl.clashMs); assert.equal(st.endMs, tl.endMs);
  }
  // v3: no shared clock: at every length each variant hits and leaves at its own time, and the exits are four lengths
  for (const ms of [2500, 4500, 8000]) {
    const b = V.INTRO_VARIANTS.map((v) => IL.variantBeats(v, ms));
    assert.equal(new Set(b.map((x) => Math.round(x.clashMs))).size, b.length, `${ms}: every variant its own hit time`);
    assert.equal(new Set(b.map((x) => Math.round(x.endMs - x.exitMs))).size, b.length, `${ms}: every variant its own exit length`);
  }
  const ex = (v) => { const b = IL.variantBeats(v, 4500); return b.endMs - b.exitMs; };
  assert.ok(ex("cut-in") < ex("drop") && ex("cut-in") < ex("smash") && ex("cut-in") < ex("page"), "the flight's whip is the shortest exit");
});

/* ---------------- the scores (v3: each variant's own events over the hold) ---------------- */
const SC = await import("../scripts/spectacle/intro-score.mjs");
const tlOf = (v, ms, reduced = false) => T.normalizeTimeline(IL.variantBeats(v, ms, reduced), ms, reduced);
const events = (v, sc) => (v === "cut-in" ? [...sc.passes, ...sc.boosts] : v === "drop" ? sc.shocks : v === "smash" ? [...sc.pulses, ...sc.inserts.map((s) => s.t)] : v === "page" ? sc.stops.map((s) => s.at) : sc.events ?? []);   // a newer variant: its score's own events

await test("scores: every variant has its own events through the hold, more of them when longer; none in the static version", () => {
  for (const v of V.INTRO_VARIANTS) for (const pose of [false, true]) {
    const sc = (ms) => SC.scoreOf(v, tlOf(v, ms), { words: 4, pose, quote: true, letters: 7 });
    const s3 = sc(3000), s45 = sc(4500), s8 = sc(8000);
    assert.ok(events(v, s8).length > events(v, s3).length, `${v} pose ${pose}: 8 s ${events(v, s8)} vs 3 s ${events(v, s3)}`);
    assert.ok(events(v, s8).length >= events(v, s45).length, `${v}: 8 s at least as many as 4.5 s`);
    for (const ms of [2500, 3000, 4500, 6000, 8000]) {
      const tl = tlOf(v, ms), s = sc(ms);
      for (const t of events(v, s)) assert.ok(t >= 0 && t <= tl.exitMs, `${v} ${ms}: an event inside the show (${t})`);
      // the pose's words: each starts after the hit and leaves by the exit; never more than three
      // v6: drop up to five words, smash up to four
      assert.ok(s.menace.length <= (v === "drop" || v === "page" ? (v === "drop" ? 5 : 3) : 4));                    // v8: cut-in a rumble before three booms
      // v6: drop's last word stands into the exit and falls with its field (it never fades in place: judge v5 D10)
      s.menace.forEach((t, i) => { const last = v === "drop" && i === s.menace.length - 1; assert.ok(t > tl.clashMs && s.menaceEnd[i] > t && s.menaceEnd[i] <= (last ? tl.endMs + 400 : tl.exitMs), `${v} ${ms} word ${i}`); });
      // v5: without the pose only the variant's own event words (a boost's boom, a big rock's debris, a late heartbeat)
      if (!pose) assert.ok(s.menaceKinds.every((k) => k !== "rumble"), `${v} ${ms}: no rumble without the pose ${s.menaceKinds}`);
      assert.equal(s.menaceKinds.length, s.menace.length);
      assert.ok(s.balloonAt > tl.clashMs, `${v} ${ms}: the quote after the hit`);
    }
    const st = SC.scoreOf(v, tlOf(v, 8000, true), { words: 4, pose, quote: true, letters: 7 });
    assert.equal(st.menace.length, 0); assert.equal(events(v, st).length, 0, `${v}: static has no events`);
  }
  // no shared hold clock: the four variants' event times at 8 s never line up as one schedule
  const at8 = V.INTRO_VARIANTS.map((v) => events(v, SC.scoreOf(v, tlOf(v, 8000), { words: 4, pose: true, quote: true, letters: 7 })).map(Math.round).join(","));
  assert.equal(new Set(at8).size, at8.length, `own schedules: ${at8.join(" | ")}`);
});

await test("scores: the flight's passes never on a clock; the drop's aftershocks settle; the heart accelerates into the hit", () => {
  // v5: the flight's events (gusts and boosts together) never on a clock
  const c = SC.cutInScore(tlOf("cut-in", 8000), {}), ev = [...c.passes, ...c.boosts].sort((a, b) => a - b);
  const gaps = ev.slice(1).map((t, i) => t - ev[i]);
  assert.ok(gaps.length >= 2 && new Set(gaps).size > 1, `irregular flight events ${gaps}`);
  // v5 (judge v4 D12: dead stretches): the aftershocks' gaps grow but stop at shockMax (it keeps settling to the end), the
  // small jolts shrink to ampMin, every third one is big
  const d = SC.dropScore(tlOf("drop", 8000), { letters: 7 });
  const dg = d.shocks.slice(1).map((t, i) => t - d.shocks[i]);
  // v8: the floor-giving-way shock right before the exit may come sooner than the cap (judge v7 D1: no idle before the exit)
  const dgr = d.shocks.at(-1) === tlOf("drop", 8000).exitMs - SC.GRAVITY.lastShock ? dg.slice(0, -1) : dg;
  assert.ok(dgr.every((g, i) => (i === 0 || g >= dgr[i - 1]) && g <= SC.GRAVITY.shockMax), `gaps grow to a cap ${dg}`);
  assert.ok(dg.at(-1) >= 0.55 * SC.GRAVITY.shockGap, `the last shock is not on the one before it ${dg}`);
  assert.ok(d.shocks.at(-1) >= tlOf("drop", 8000).exitMs - SC.GRAVITY.shockMax - SC.GRAVITY.shockEnd, `shocks to the end ${d.shocks}`);
  const small = d.amps.filter((a, i) => !d.big[i]);
  assert.ok(small.every((a, i) => (i === 0 || a <= small[i - 1]) && a >= SC.GRAVITY.ampMin), `jolts shrink to a floor ${d.amps}`);
  assert.ok(d.big.some(Boolean) && d.big.every((b, i) => b === (i % 3 === 2) || (i === dg.length && dgr.length < dg.length && b)), `every third shock big (v8: and the floor giving way) ${d.big}`);
  assert.ok(d.letterAt.every((t, i) => i === 0 || t > d.letterAt[i - 1]) && d.letterAt.at(-1) - d.letterAt[0] <= SC.GRAVITY.cascade, "the letters rain left to right within the cascade");
  for (const ms of [2500, 4500, 8000]) {
    const tl = tlOf("smash", ms), h = SC.smashScore(tl, {}).heart;
    assert.ok(h.length >= 2 && h.at(-1) < tl.clashMs, `${ms}: beats before the hit ${h}`);
    const hg = h.slice(1).map((t, i) => t - h[i]);
    assert.ok(hg.every((g, i) => i === 0 || g < hg[i - 1]), `${ms}: the heart accelerates ${hg}`);
  }
  assert.equal(SC.smashScore(tlOf("smash", 3000), {}).inserts.length, 0, "no eye-catch insert at 3 s");
  assert.ok(SC.smashScore(tlOf("smash", 8000), {}).inserts.length >= 1, "an eye-catch insert at 8 s");
});

await test("scores: the page reads P1, P2, P3 (a short intro: the whole page at a glance), then the page; the caption read in time", () => {
  for (const ms of [2500, 3000, 4500, 8000]) for (const pose of [false, true]) {
    const tl = tlOf("page", ms), s = SC.pageScore(tl, { words: 6, pose, quote: true });
    const order = s.stops.map((x) => x.panel);
    // v5: when the camera cannot go down to P3 and still leave the caption its read time, it pulls out to the whole page
    // v6: the glance goes down to P3 (his face and the caption), the page after it when there is time
    assert.deepEqual(order.slice(0, 3), ["p1", "p2", "p3"], `${ms}: ${order}`);
    assert.equal(s.glance, ms <= 3000, `${ms}: a glance only in a short intro`);
    assert.ok(s.stops.every((x, i) => i === 0 || x.at - x.ms >= s.stops[i - 1].at), `${ms}: one move at a time`);
    const p3 = s.stops[2];
    assert.ok(s.caption > 0 && s.caption <= p3.at && s.caption >= p3.at - p3.ms, `${ms}: the caption stamps as the camera comes down`);
    assert.ok(s.wordMs === 0 || s.wordMs >= 40, `${ms}: word by word, or all at once`);
    assert.ok(s.full <= SC.quoteDue(tl, 6), `${ms}: every word lettered by the quote's due time`);
    if (order.includes("page")) assert.ok(s.stops.at(-1).at <= tl.exitMs - 150);
    const nq = SC.pageScore(tl, { words: 0, pose, quote: false });
    assert.ok(!nq.stops.some((x) => x.panel === "p3"), "no quote, no P3");
  }
});

/* ---------------- every variant's mount ---------------- */
await test("mount: every variant x picture kind x length: plays its variant, more motion when longer, nothing hidden, ends with the show", () => {
  for (const v of V.INTRO_VARIANTS) for (const pic of ["cut", "frame", "sil"]) {
    const short = mount(pay(v), 2500, { pic }), def = mount(pay(v), 4500, { pic }), long = mount(pay(v), 8000, { pic });
    for (const r of [short, def, long]) {
      assert.equal(r.variant, v);
      for (const a of r.anims) assert.ok(span(a, 0)[1] <= r.tl.endMs + 1, `${v}/${pic}: ${a.node.className} runs past the end`);
      assert.deepEqual(clashes(r.anims, 0).map((x) => `${v}/${pic}: ${x.a.node.className} ${[...x.shared]} ${x.why}`), []);
      assert.equal(r.title.textContent.replace(/\s+/g, " ").trim(), "Omni-Man", `${v}: the name on the ribbon`);
      assert.equal(r.kick?.textContent, "Viltrumite", `${v}: the title on the plate`);
      assert.ok(r.balloon, `${v}: the balloon`);
      assert.equal(r.impacts.length, 1, `${v}: one title hit`);
    }
    assert.ok(holdMotion(long) > holdMotion(short), `${v}/${pic}: 8 s ${holdMotion(long)} vs 2.5 s ${holdMotion(short)}`);
    // rumble words with the pose only (the cut-out stands for a pose here: payload.pose is set)
    const rumble = def.plays.filter((p) => p.text === "GRRMM" && !String(p.o.seed).startsWith("bar:"));
    // smash: the growl in the lower bar before the hit (any picture), gone with the bar
    for (const p of def.plays.filter((q) => String(q.o.seed).startsWith("bar:"))) assert.ok(v === "smash" && p.o.startAt - 1000 + p.o.hold < def.tl.clashMs, `${v}: the bar word before the hit`);
    if (pic === "sil") assert.equal(rumble.length, 0, `${v}: no picture, no pose`);
    for (const p of rumble) if (v !== "drop" || p !== rumble.at(-1)) assert.ok(p.o.startAt - 1000 + p.o.hold <= def.tl.exitMs, `${v}: a rumble word leaves by the exit`);
    // two words at one spot never stand at once (no word on a word); every spot clear of the window's edges (the push)
    for (const [i, p] of rumble.entries()) for (const q of rumble.slice(i + 1)) {
      if (Math.hypot(p.o.at.x - q.o.at.x, p.o.at.y - q.o.at.y) < 1) assert.ok(p.o.startAt + p.o.hold + 260 <= q.o.startAt + 1, `${v}/${pic}: two rumble words at one spot at once ${JSON.stringify(rumble.map((r) => [r.o.at, r.o.startAt, r.o.hold, r.o.seed]))}`);
    }
  }
});

await test("mount: the static version stands still; a late joiner gets the same motion shifted; skip-safe destroy", () => {
  for (const v of V.INTRO_VARIANTS) {
    const st = mount(pay(v), 8000, { reduced: true });
    assert.equal(st.anims.length, 0, `${v}: static has no motion`);
    assert.equal(st.plays.length, 0, `${v}: static has no rumble words`);
    assert.equal(st.impacts.length, 0, `${v}: static has no impact frame`);
    const def = mount(pay(v), 4500), late = mount(pay(v), 4500, { offsetMs: 2000 });
    assert.equal(late.anims.length, def.anims.length, `${v}: the same animations`);
    def.anims.forEach((x, i) => assert.equal(late.anims[i].delay, x.delay - 2000, `${v}: ${x.node.className}`));
    const past = mount(pay(v), 4500, { offsetMs: 3000 });
    assert.equal(past.impacts.length, 0, `${v}: no title hit for a joiner past it`);
  }
});

await test("mount: no title = no plate; no quote = no balloon; a masked character's name alone", () => {
  for (const v of V.INTRO_VARIANTS) {
    for (const title of ["", "Omni-Man", "OMNI-MAN"]) assert.equal(mount(pay(v, { title }), 4500).kick, null, `${v} title "${title}"`);
    const nq = mount(pay(v, { quote: "" }), 4500);
    assert.equal(nq.balloon, null, `${v}: no balloon`);
    assert.deepEqual(clashes(nq.anims, 0).map((x) => `${x.a.node.className} ${x.why}`), []);
    const m = mount(pay(v, { name: "Mysterious Stranger", title: "Mysterious Stranger" }), 4500);
    assert.equal(m.title.textContent.replace(/\s+/g, " ").trim(), "Mysterious Stranger"); assert.equal(m.kick, null);
  }
});

await test("layout: the name, the plate and the balloon stay on screen at every window size, long texts fitted, never under the floor", () => {
  const long = { name: "Allen the Alien, Champion of the Coalition of Planets", title: "Unopan Champion of the Coalition of Planets, Last of", quote: "x ".repeat(80).trim() };
  for (const [W, H] of [[1366, 768], [1600, 900], [1920, 1080], [2560, 1440], [1280, 1024], [2560, 1080], [3840, 2160]]) {
    for (const v of V.INTRO_VARIANTS) for (const o of [{}, long]) for (const pic of ["cut", "frame", "sil"]) {
      const r = mount(pay(v, o), 4500, { pic, W, H });
      const tag = `${v} ${W}x${H} ${pic} ${o.name ? "long" : "short"}`;
      assert.ok(parseFloat(r.title.style.fontSize) >= IL.INTRO.title.floor * H - 0.06, `${tag}: the name never under the floor`);
      assert.ok(inside(r.hit, W, H, 2), `${tag}: the name on screen ${JSON.stringify(r.hit)}`);
      if (r.kick) assert.ok(parseFloat(r.kick.style.fontSize) >= 12 - 0.01, `${tag}: the plate readable`);
      assert.ok(inside(r.balloon, W, H, 2), `${tag}: the balloon on screen ${JSON.stringify(r.balloon)}`);
      if (r.balloon && r.hit) {
        const b = r.balloon, t = r.hit, overlap = Math.max(0, Math.min(b.x + b.w, t.x + t.w) - Math.max(b.x, t.x)) * Math.max(0, Math.min(b.y + b.h, t.y + t.h) - Math.max(b.y, t.y));
        assert.ok(overlap <= 0.12 * t.w * t.h, `${tag}: the balloon does not cover the name (${Math.round(overlap)})`);
      }
    }
  }
});

await test("layout: the compositions keep their panels on screen and the original's numbers", () => {
  for (const [W, H] of [[1366, 768], [1920, 1080], [2560, 1080], [1280, 1024]]) {
    const P = IL.pillarGeom(W, H);
    assert.ok(P.left(0) < P.right(0) && P.left(H) > 0 && P.right(0) < W, `pillar ${W}x${H}`);
    for (const q of [true, false]) {
      const G = IL.pageGeom(W, H, q);
      assert.ok(G.gx(0) > 0.3 * W && G.gx(H) < 0.5 * W, `page column ${W}x${H}`);
      if (q) { assert.ok(G.meet.y > 0.3 * H && G.meet.y < 0.5 * H); assert.ok(Math.abs(G.gy(G.meet.x) - G.meet.y) < 0.5); }
      else assert.equal(G.p3, null);
    }
  }
  // v4 (dev/intro-variants-v4.md): the cut-in no longer keeps the original's band and ribbon (INTRO): it rides its own
  // flight path (FLY_BAND), the name on a streamer parallel to it (STREAMER); bandGeom / ribbonGeom stay for test-spectacle
  const c = IL.introComposition("cut-in", 1600, 900), band = IL.flightBandGeom(1600, 900);
  assert.equal(c.fig.floor(400), band.bottom(400) + 0.03 * 900);
  assert.ok(Math.abs(IL.ribbonAt(1600, 900, c.ribbon).deg - band.deg) < 1e-9, "the streamer runs along the path");
  for (const [W, H] of [[1366, 768], [1920, 1080], [2560, 1080], [1280, 1024], [3840, 2160]]) {
    const fb = IL.flightBandGeom(W, H), r = IL.ribbonAt(W, H, IL.streamerSpec(W, H));
    assert.ok(fb.top(0.75 * W) > 0 && fb.top(0) < 0.6 * H && fb.bottom(W) < H, `the path climbs across the window ${W}x${H}`);
    for (const x of [0.05 * W, 0.3 * W, 0.6 * W]) assert.ok(r.y(x) > fb.mid(x) && r.y(x) < fb.bottom(x) - 0.05 * H && r.y(x) < 0.95 * H, `the streamer in the path's lower half ${W}x${H} at ${x}`);
  }
  // smash: a flat ribbon in the lower bar of the letterbox
  const sm = IL.introComposition("smash", 1600, 900), sr = IL.ribbonAt(1600, 900, sm.ribbon);
  assert.equal(sr.slope, 0); assert.ok(sr.cy > 900 - sm.letterbox && sr.cy < 900, "the name rides in the lower bar");
  assert.ok(Math.abs(IL.ribbonAt(1600, 900, IL.introComposition("drop", 1600, 900).ribbon).deg) < 5, "the drop's ledge lies nearly flat: the name read left to right (judge D9)");
  // the page's camera: every view keeps the page over the whole window
  for (const [W, H] of [[1366, 768], [1920, 1080], [2560, 1080], [1280, 1024]]) for (const q of [true, false]) {
    const P = IL.pageGeom(W, H, q), vs = IL.pageViews(W, H, P, { face: { x: 0.7 * W, y: 0.22 * H } });
    for (const [k, v] of Object.entries(vs)) {
      if (!v) { assert.ok(k === "p3" && !q); continue; }
      for (const push of [1, 1.05]) {
        const t = IL.viewTransform(v, W, H, push);
        assert.ok(t.s >= 1 && t.tx <= 0.001 && t.ty <= 0.001 && t.tx + t.s * W >= W - 0.001 && t.ty + t.s * H >= H - 0.001, `${k} ${W}x${H}: covers ${JSON.stringify(t)}`);
      }
    }
    assert.ok(vs.p1.s > vs.p2.s && vs.p2.s >= 1, `${W}x${H}: P1 is the close-up`);
  }
});

await test("v4 scores: the flight's boosts come with length, clear of the gusts; the heart slows after the hit, the quote in chunks, the insert from 4.5 s", () => {
  const boosts = (ms) => SC.cutInScore(tlOf("cut-in", ms), {}).boosts;
  // v5 (judge v4 D5): one from 4.3 s, two from 6.2 s; v10 (critique A7: one energy curve, at most one accent every two
  // seconds): never three
  assert.equal(boosts(4000).length, 0); assert.equal(boosts(4500).length, 1); assert.equal(boosts(6500).length, 2); assert.equal(boosts(8000).length, 2);
  for (const ms of [4500, 6000, 8000]) for (const pose of [false, true]) {
    const c = SC.cutInScore(tlOf("cut-in", ms), { pose }), tl = tlOf("cut-in", ms);
    for (const t of c.boosts) { assert.ok(c.passes.every((p) => Math.abs(p - t) >= SC.FLIGHT.boostClear), `${ms}: a boost clear of the gusts`); assert.ok(t > tl.clashMs && t + SC.FLIGHT.boostMs < tl.exitMs); }
    // every boost brings its boom word (with or without the pose)
    for (const t of c.boosts) assert.ok(c.menace.some((m, i) => c.menaceKinds[i] === "sonicboom" && Math.abs(m - t) < 100), `${ms}: a boom word on the boost at ${t}`);
  }
  for (const ms of [2500, 3000, 4500, 6000, 8000]) {
    const tl = tlOf("smash", ms), s = SC.smashScore(tl, { words: 6 });
    // the lubs before the first insert slow down (each gap at least the one before)
    // (v6: up to the rally, the last SC.HEART.rally ms of a long hold, where it races into the end card)
    const rallyAt = tl.exitMs - (tl.exitMs - tl.clashMs >= 2 * SC.HEART.rally ? SC.HEART.rally : -1e9);
    const pre = s.pulses.filter((p) => (!s.inserts.length || p < s.inserts[0].t) && p <= rallyAt), gaps = pre.slice(1).map((p, i) => p - pre[i]);
    assert.ok(gaps.every((g, i) => i === 0 || g >= gaps[i - 1]), `${ms}: the heart slows ${gaps}`);
    assert.equal(s.dubs.length, s.pulses.length);
    s.pulses.forEach((p, i) => assert.ok(s.dubs[i] > 0 && p + s.dubs[i] < (s.pulses[i + 1] ?? tl.exitMs), `${ms}: the dub before the next lub`));
    assert.ok(s.chunks.length >= 1 && s.chunks.length <= 3 && s.chunks[0].at === s.balloonAt && s.chunks.at(-1).to === 6, `${ms}: the quote in chunks ${JSON.stringify(s.chunks)}`);
    assert.ok(s.chunks.every((c, i) => i === 0 || (c.at > s.chunks[i - 1].at && c.from === s.chunks[i - 1].to)), `${ms}: chunks in order`);
    for (const x of s.inserts) assert.ok(x.t > s.chunks.at(-1).at && x.t + x.ms < tl.exitMs - 300, `${ms}: an insert after the quote is read`);
  }
  // v10 (critique A7: at most one mid accent every two seconds): one eye-catch at most, from 6 s
  for (const ms of [3000, 4500, 6000, 8000]) assert.ok(SC.smashScore(tlOf("smash", ms), { words: 4 }).inserts.length <= 1, `${ms}: one eye-catch at most`);
  assert.equal(SC.smashScore(tlOf("smash", 6000), { words: 4 }).inserts.length, 1, "the eye-catch at 6 s");
});

await test("v4 mounts: cut-in's streamer is right-aligned at the figure, swallow-tailed, unfurling; smash's name rides the lower bar (v10: no trace, no rings)", () => {
  const ci = mount(pay("cut-in"), 4500);
  const rib = ci.root.querySelector(".mth-in-ribbon");
  assert.ok(rib.className.includes("is-streamer") && ci.root.all().some((e) => e.attrs?.class === "mth-in-notch"), "the streamer and its tail");
  assert.match(ci.root.querySelector(".mth-in-face").style.clipPath, /^polygon\(/);
  const slide = ci.anims.find((a) => a.node.className === "mth-in-slide");
  assert.match(slide.keyframes[0].transform, /scaleX\(0\.00/, "rolled up before the hit");
  const tb = ci.root.querySelector(".mth-in-tbox"), avail = parseFloat(rib.style.width);
  assert.ok(parseFloat(tb.style.left) + parseFloat(tb.style.width) > 0.4 * avail, "the name sits toward the streamer's figure end");
  const sm = mount(pay("smash"), 4500);
  const bot = sm.root.querySelector(".is-bot");
  assert.ok(bot.querySelector(".mth-in-ribbon")?.className.includes("is-bar"), "the name lives in the lower bar");
  // v10 (critique A3): the ECG trace, the glints and the pulse rings (pictograms of a heart) are gone
  assert.ok(!sm.root.querySelector(".mth-in-ecg") && !sm.root.querySelector(".mth-in-ring") && !sm.root.querySelector(".mth-in-gleam"), "no heart pictograms");
  const bar = sm.anims.find((a) => a.node.className.includes("is-bot"));
  assert.ok(bar.keyframes.some((k) => /translateY\(/.test(k.transform) && Math.abs(parseFloat(k.transform.match(/-?[\d.]+/)[0]) - (450 + 2 - 0.15 * 900)) < 0.6), "the bars rest as the letterbox");
  // the static version: the finished frame (the bars stand open as the letterbox, never closed over the picture)
  const st = mount(pay("smash"), 4500, { reduced: true });
  assert.match(st.root.querySelector(".is-bot").style.transform ?? "", /translateY\(317px\)/, "static: the letterbox stands");
  const SM = SC.smashScore(sm.tl, { words: 3 });                              // (the quote: "Think, Mark! Think!")
  for (const c of SM.chunks) assert.ok(sm.anims.some((a) => a.node.className === "mth-in-word" && Math.abs(a.delay - Math.max(c.at, SM.balloonAt + 60)) < 1), `a chunk at ${c.at}`);
});

await test("drop v10: centred and full bleed; he falls on one ease-in and lands ON the hit with the name, held through the hit-stop", async () => {
  const K = await import("../scripts/spectacle/intro-kit.mjs");
  const r = mount(pay("drop", { name: "Omni Man" }), 4500), C = r.tl.clashMs;
  assert.equal(r.root.querySelectorAll(".mth-in-ch").length, 0, "no letter rain");
  for (const gone of [".mth-in-pillar", ".mth-in-field", ".mth-in-floorring", ".mth-in-dust", ".mth-in-cord"]) assert.equal(r.root.querySelector(gone), null, `no ${gone}`);
  const at = (a, t) => a.keyframes.find((k) => Math.abs(k.offset * a.duration - t) < 1.5);
  const fall = r.anims.find((a) => a.node.className === "mth-in-figin");
  assert.equal(at(fall, C)?.transform, "translateY(0px)", "he lands at the hit");
  assert.match(fall.keyframes.find((k) => k.offset * fall.duration < C - 100 && /translateY\(-/.test(k.transform) && k.easing)?.easing ?? "", /^cubic-bezier\(\.55,0/, "an accelerating fall");
  const name = r.anims.find((a) => a.node.className === "mth-in-title");
  assert.equal(at(name, C)?.transform, at(name, C + K.HITSTOP)?.transform, "the name held through the hit-stop");
  assert.match(at(name, C).transform, /^translateY\(0px\) scale\(1\.14, 0\.84\)/, "the name lands squashed on the hit");
  const jolt = r.anims.find((a) => a.node.className === "mth-in-stage");
  assert.ok(jolt.keyframes.filter((k) => k.offset * jolt.duration > C + K.HITSTOP && k.offset * jolt.duration < C + K.HITSTOP + 90).length >= 2, "a two-frame jolt on the release");
  for (const [W, H] of [[1600, 900], [1366, 768], [2560, 1080], [1280, 1024]]) {
    const d = IL.introComposition("drop", W, H), g = K.figureGeom(PICS.cut(), W, H, d);
    assert.ok(Math.abs(g.x + g.w / 2 - W / 2) < 0.03 * W, `drop: centred ${W}x${H}`);
    assert.ok(Math.abs(g.y + g.h - (IL.DROP.floor + 0.015) * H) < 2, `drop: his feet on the floor ${W}x${H} (${((g.y + g.h) / H).toFixed(3)})`);
    const t = d.text(g);
    assert.ok(t.from <= 0.06 * W && t.to >= 0.94 * W && d.ribbon.len === 1, "the name full width");
  }
});

await test("smash: the shutter opens on the eyes and closes at the end; the camera starts zoomed on the head", () => {
  const r = mount(pay("smash"), 4500);
  const bars = r.anims.filter((a) => a.node.className.includes("mth-in-bar"));
  assert.equal(bars.length, 2);
  for (const b of bars) { assert.equal(b.keyframes[0].transform, "translateY(0px)", "closed at the start"); assert.equal(b.keyframes.at(-1).opacity, 0, "faded at the end"); }
  const cam = r.anims.find((a) => a.node.className === "mth-in-cam");
  assert.match(cam.keyframes[0].transform, /scale\((1\.[89]|2\.\d)/, "the close-up");
  assert.equal(cam.keyframes.at(-1).opacity, 0, "hidden behind the closed shutter at the end");
});

await test("page: three panels (two without a quote), the ribbon wiped by a counter-moving mask", () => {
  const r = mount(pay("page"), 4500);
  assert.equal(r.root.querySelectorAll(".mth-in-panel").length, 3);
  assert.equal(mount(pay("page", { quote: "" }), 4500).root.querySelectorAll(".mth-in-panel").length, 2);
  const slide = r.anims.find((a) => a.node.className.includes("mth-in-slide")), wipe = r.anims.find((a) => a.node.className === "mth-in-wipe");
  slide.keyframes.forEach((k, i) => assert.equal(parseFloat(k.transform.match(/-?[\d.]+/)[0]) + 0, -parseFloat(wipe.keyframes[i].transform.match(/-?[\d.]+/)[0]) + 0, "the strip stands still under the moving mask"));
});

/* ---------------- v5 (dev/intro-variants-v5.md): the quote is read; nothing shared ---------------- */
await test("v5 scores: the whole quote stands its read time before the exit at every length, every variant, 1 to 20 words", () => {
  for (const v of V.INTRO_VARIANTS) for (let ms = S.LENGTH.intro.min; ms <= S.LENGTH.intro.max; ms += 250) for (let words = 1; words <= 20; words++) for (const pose of [false, true]) {
    const tl = tlOf(v, ms), s = SC.scoreOf(v, tl, { words, pose, quote: true, letters: 9 });
    const need = SC.readNeed(words, tl.exitMs - tl.clashMs);
    assert.ok(Number.isFinite(s.full) && s.full > tl.clashMs, `${v} ${ms} ${words}: complete after the hit (${s.full})`);
    assert.ok(tl.exitMs - s.full >= need - 1, `${v} ${ms} ${words}w: read ${Math.round(tl.exitMs - s.full)} ms of ${need}`);
    assert.ok(s.balloonAt <= s.full, `${v} ${ms}: the quote starts before it is complete`);
  }
  // the read time grows with the words and with the length, never more than the share of the hold
  assert.ok(SC.readNeed(12, 4000) > SC.readNeed(3, 4000) && SC.readNeed(30, 99999) === SC.READ.max && SC.readNeed(30, 1000) === 620);
});

await test("v5 scores: a sound word at 3 s with the pose in every variant; the boosts, the big rocks and the heart bring words without it", () => {
  for (const v of V.INTRO_VARIANTS) {
    const tl = tlOf(v, 3000), s = SC.scoreOf(v, tl, { words: 6, pose: true, quote: true, letters: 8 });
    assert.ok(s.menace.length >= 1, `${v}: a word at 3 s ${JSON.stringify(s.menace)}`);
    s.menace.forEach((t, i) => assert.ok(s.menaceEnd[i] - t >= 500, `${v}: the word stands at least half a second`));
  }
  const kinds = (v, ms) => SC.scoreOf(v, tlOf(v, ms), { words: 6, pose: false, quote: true, letters: 8 }).menaceKinds;
  assert.ok(kinds("cut-in", 8000).length === 2 && kinds("cut-in", 8000).every((k) => k === "sonicboom"), "v10: two boosts, two booms");
  // v8 (owner on v7: no rocks): drop's words are his landing going on, thud / stomp without the pose (rumble with it)
  assert.ok(kinds("drop", 8000).length >= 2 && kinds("drop", 8000).every((k) => SC.DROP_KINDS.plain.includes(k)), `his own landing words ${kinds("drop", 8000)}`);
  assert.ok(new Set(kinds("drop", 8000)).size === 2, "the two kinds take turns");
  assert.deepEqual(kinds("smash", 4500), ["heartbeat"], "a heartbeat word on a late lub");
  assert.deepEqual(kinds("page", 8000), ["whump"], "v6: without the pose the page's hit word");
  // drop: the girder lands with him, the first letter right after; the balloon drops right after the hit
  const tl = tlOf("drop", 4500), d = SC.dropScore(tl, { words: 6, letters: 8 });
  assert.equal(d.ledgeAt + SC.GRAVITY.girder, Math.round(tl.clashMs));
  assert.equal(d.letterAt[0] + SC.GRAVITY.letterFall, Math.round(tl.clashMs + SC.GRAVITY.firstLand));
  assert.ok(d.balloonAt - tl.clashMs <= SC.GRAVITY.balloonAfter, `the balloon right after the hit (${d.balloonAt - tl.clashMs} ms)`);
  // smash: the resting beat leaves no frozen second; the inserts come after the quote has been read a while
  for (const ms of [4500, 8000]) {
    const t2 = tlOf("smash", ms), h = SC.smashScore(t2, { words: 6 });
    const pre = h.pulses.filter((p) => !h.inserts.length || p < h.inserts[0].t);
    pre.slice(1).forEach((p, i) => assert.ok(p - pre[i] <= SC.HEART.beat + 1, `${ms}: a lub at least every ${SC.HEART.beat} ms`));
    for (const x of h.inserts) assert.ok(x.t >= h.full + SC.HEART.insertAfter, `${ms}: the insert after the quote stood ${SC.HEART.insertAfter} ms`);
  }
});

await test("v7 scores: smash lubs after an insert, page's title stop and short stops, drop words sink, cut-in's last boom has room", () => {
  // smash 8 s (judge v6: 0.35 s idle after the insert): a lub within 600 ms of every insert's return, none inside an insert
  const t8 = tlOf("smash", 8000), h = SC.smashScore(t8, { words: 6, pose: true });
  assert.ok(h.inserts.length >= 1, "an insert at 8 s");
  for (const s of h.inserts) {
    const back = s.t + s.ms;
    assert.ok(h.pulses.some((p) => p > back && p - back <= 600), `a lub right after the insert's return ${back}: ${h.pulses}`);
    assert.ok(!h.pulses.some((p) => p > s.t && p < back), `no lub inside the insert ${s.t}-${back}`);
  }
  // smash 2.5 s: still two heartbeats before the hit (the quicker clash)
  for (const ms of [2500, 3000]) { const tl = tlOf("smash", ms); assert.ok(SC.smashScore(tl, {}).heart.length >= 2, `${ms}: two beats`); }
  // page 8 s (judge v6: the title off the top, long stops): a title stop late in the hold, after the inset; every stop shorter
  // than stayMax + its move; the P4 word ends before the title stop
  const p8 = tlOf("page", 8000), ps = SC.pageScore(p8, { words: 6, pose: true });
  assert.ok(ps.title > ps.inset && ps.title < p8.exitMs, `a title stop after the inset ${ps.title} (inset ${ps.inset}, exit ${p8.exitMs})`);
  assert.ok(ps.stops.some((s) => s.panel === "title" && s.at === ps.title), "the title is a camera stop");
  const st = [...ps.stops].sort((a, b) => a.at - b.at);
  st.slice(1).forEach((s, i) => assert.ok(s.at - st[i].at <= SC.READING.stayMax + 900, `stop ${st[i].panel} held ${s.at - st[i].at} ms`));
  ps.menaceEnd.forEach((e, i) => { if (ps.menace[i] > ps.inset) assert.ok(e <= ps.title, `the P4 word ends ${e} before the title stop ${ps.title}`); });
  assert.equal(SC.pageScore(tlOf("page", 3000), { words: 6, pose: true }).title, 0, "no title stop at 3 s");
  // drop: a word that has landed keeps sinking (never a still picture), slowly
  const W = 1600, H = 900, d = (u) => SC.wordDrift("drop", u, { W, H }).dy;
  assert.ok(Math.abs(d(SC.GRAVITY.wordFall)) < 0.001 * H + 1, "lands at its spot");
  for (const u of [600, 1200, 1800]) assert.ok(d(u) > d(u - 300) + 0.002 * H, `sinks at ${u}`);
  assert.ok(d(2000) < 0.08 * H, `slowly ${d(2000)}`);
  // drop: a word starts to leave before the next one starts falling in (the next never falls through it)
  for (const ms of [4500, 8000]) { const ds = SC.dropScore(tlOf("drop", ms), { words: 6, pose: true }); ds.menace.slice(1).forEach((t, i) => assert.ok(ds.menaceEnd[i] < t, `${ms}: drop word ${i} leaves ${ds.menaceEnd[i]} before ${t}`)); }
  // cut-in 8 s (judge v6: the third boost's word unseen): every boom word stands at least 1 s and is gone before the next boom
  const c8 = tlOf("cut-in", 8000), cs = SC.cutInScore(c8, { words: 6, pose: true });
  assert.equal(cs.boosts.length, 2, "v10: two boosts");
  cs.menace.forEach((t, i) => assert.ok(cs.menaceEnd[i] - t >= 1000 && (i === cs.menace.length - 1 || cs.menaceEnd[i] < cs.menace[i + 1]), `boom word ${i} stands ${cs.menaceEnd[i] - t} ms`));
});

await test("v10 impacts and looks: ONE impact grammar (slam, the figure's shadow frame, lines) for all four; panels and word looks still their own", async () => {
  const K = await import("../scripts/spectacle/intro-kit.mjs");
  // v10 (owner 2026-11-27 item 4: the variants MAY share the strongest impact grammar and differ by camera and layout)
  for (const v of V.INTRO_VARIANTS) {
    const im = IN.VARIANT_LOOKS[v].impact;
    assert.deepEqual(im.frames.map((f) => f.type), K.IMPACT.frames.map((f) => f.type), `${v}: the shared grammar`);
    assert.equal(im.frames.filter((f) => ["slam", "shadow"].includes(f.type)).length, 2, `${v}: two flash drawings (LETR's ration)`);
  }
  const panels = V.INTRO_VARIANTS.map((v) => IL.introComposition(v, 1600, 900).panel);
  assert.equal(new Set(panels).size, panels.length, `own backdrops ${panels}`);
  const looks = V.INTRO_VARIANTS.map((v) => IN.VARIANT_LOOKS[v].wordLook);
  assert.ok(looks.every(Boolean), "every variant letters its words its own way");
  for (const k of ["in", "holdKind", "out"]) assert.equal(new Set(looks.map((l) => l[k])).size, looks.length, `own ${k}: ${looks.map((l) => l[k])}`);
  assert.equal(new Set(looks.map((l) => l.colors.join())).size, looks.length, "own word colourings");
  // the look reaches LETR (caller pins over the sound's motion row)
  for (const v of V.INTRO_VARIANTS) {
    const r = mount(pay(v), 8000), w = r.plays.filter((p) => !String(p.o.seed).startsWith("bar:"));
    assert.ok(w.length >= 1, `${v}: words at 8 s`);
    for (const p of w) { const L = IN.VARIANT_LOOKS[v].wordLook; assert.equal(p.o.in, L.in); assert.equal(p.o.holdKind, L.holdKind); assert.equal(p.o.out, L.out); assert.deepEqual(p.o.colors, IL.wordColors(v, IL.introPalette(pay(v).color, pay(v).color2))); }
  }
});

await test("v5 compositions (v10: drop is centred, see its own test), cut-in's name ends clear of him, page's name is P2's title", async () => {
  const K = await import("../scripts/spectacle/intro-kit.mjs");
  for (const [W, H] of [[1600, 900], [1366, 768], [1920, 1080], [2560, 1080], [1280, 1024]]) {
    const pic = PICS.cut();
    // cut-in: the name's stretch ends 3.5 % of the width before the figure's box (the bank never slides it under him)
    const c = IL.introComposition("cut-in", W, H), gc = K.figureGeom(pic, W, H, c), tc = c.text(gc);
    assert.ok(tc.to <= Math.max(0.34 * W, gc.x - 0.035 * W) + 0.5, `cut-in: the name clear of him ${W}x${H}`);
    // page: the name at the top of P2, over the figure's head, inside P2's view, never cut by P3's
    const P = IL.introComposition("page", W, H), gp = K.figureGeom(pic, W, H, P), rp = IL.ribbonAt(W, H, P.ribbon);
    // v7 (judge v6 page: the title off the top at 8 s): the plate sits lower (0.14 H) and every view that frames P2 holds its
    // top so the plate stays in at the strongest push (PUSH_MAX)
    assert.ok(rp.cy < gp.y && rp.cy < 0.16 * H, `page: the title above the figure ${W}x${H} (${(rp.cy / H).toFixed(3)})`);
    const vs = IL.pageViews(W, H, P.page, gp);
    for (const k of ["p2", "page", "title"]) {
      assert.ok(vs[k], `page: a ${k} view`);
      for (const push of [1, IL.PUSH_MAX]) {
        const v = { ...vs[k], s: vs[k].s * push }, t = IL.viewTransform(v, W, H);
        assert.ok(t.ty + t.s * (rp.cy - 0.04 * H) >= -1, `page: the title inside the ${k} view x${push} ${W}x${H}`);
      }
    }
  }
  // live boxes: the cut-in's name box ends left of the figure's box; the page's title inside the window; drop's rubble are rocks
  const ci = mount(pay("cut-in", { name: "THADDEUS GRAYSON-MORTIMER NIEZŁOMNY" }), 4500);
  const comp = IL.introComposition("cut-in", 1600, 900), g = K.figureGeom(PICS.cut(), 1600, 900, comp);
  const rib = ci.root.querySelector(".mth-in-ribbon"), tb = ci.tbox, span = parseFloat(rib.style.width), r = IL.ribbonAt(1600, 900, comp.ribbon);
  const end = r.cx - span / 2 * r.cos + (parseFloat(tb.style.left) + parseFloat(tb.style.width)) * r.cos;
  assert.ok(end <= g.x - 0.02 * 1600, `the long name ends before him (${Math.round(end)} vs ${Math.round(g.x)})`);
  const dr = mount(pay("drop"), 8000);
  assert.equal(dr.root.querySelectorAll(".mth-in-chunk").length, 0, "no square chunks");
  // v8 (owner on v7: «Remove the falling pebbles completely»): no rock, no pebble; v10 (critique Part B drop): no floor
  // rings, no dust balls, no girder either: the ink dust is ONE throw along the floor from his feet, the name on the floor slab
  const all = dr.root.all(), cls = (c) => all.filter((e) => String(e.attrs?.class ?? e.className ?? "").split(/\s+/).includes(c));
  assert.equal(cls("mth-in-rock").length + cls("mth-in-pebble").length + cls("mth-in-floorring").length + cls("mth-in-dball").length, 0, "no rocks, pebbles, rings or dust balls");
  const dust = cls("mth-in-inkdust"), gd = K.figureGeom(PICS.cut(), 1600, 900, IL.introComposition("drop", 1600, 900));
  assert.equal(dust.length, 1, "one ink dust");
  assert.ok(Math.abs(parseFloat(dust[0].style.left) + parseFloat(dust[0].attrs.width) / 2 - (gd.x + gd.w / 2)) < 2, "at his feet");
  assert.ok(dr.root.querySelector(".mth-in-ribbon").className.includes("is-floor"), "the floor slab");
});

await test("v5 mounts: smash keeps the balloon through the eye-catch and ends on a black end card; cut-in's balloon arrives whole and its boosts burst", () => {
  const sm = mount(pay("smash"), 8000);
  const ins = SC.smashScore(sm.tl, { words: 3, pose: true }).inserts;
  assert.ok(ins.length >= 1);
  const bal = sm.anims.find((a) => a.node.className === "mth-in-balloon");
  const E = sm.tl.endMs, X = sm.tl.exitMs;
  for (const k of bal.keyframes) if (k.offset * E < X - 1) assert.equal(k.opacity, 1, `the balloon stays up before the exit (${Math.round(k.offset * E)})`);
  // v10 (critique A7: the end card pointed a balloon at empty black): it leaves with the frame
  assert.equal(bal.keyframes.at(-1).opacity, 0, "the balloon leaves at the end card");
  // the end card: the bars close to black (translate 0) after the exit and fade out before the show ends; never back to the slit
  const bar = sm.anims.find((a) => a.node.className.includes("is-bot"));
  const after = bar.keyframes.filter((k) => k.offset * E > X + 1);
  assert.ok(after.some((k) => k.transform === "translateY(0px)" && k.opacity === 1), "shut on the black with the name");
  assert.ok(after.every((k) => k.transform === "translateY(0px)"), "never the slit again at the exit");
  assert.ok(bar.keyframes.find((k) => k.opacity === 0 && k.offset < 1).offset * E <= E - 59, "faded out 60 ms before the end");
  // v10 (critique A7: the name arrived after the hit's energy had died): it slams in ON the hit and holds through the hit-stop;
  // on the end card it grows to own the screen
  const name = sm.anims.find((a) => a.node.className === "mth-in-title" && a.keyframes[0].opacity === 0), C = sm.tl.clashMs;
  const nAt = (t) => name.keyframes.find((k) => Math.abs(k.offset * name.duration - t) < 1.5);
  assert.ok(nAt(C)?.opacity === 1 && nAt(C).transform === nAt(C + 150)?.transform, "the name on the hit, held");
  assert.ok(parseFloat(name.keyframes.at(-1).transform.match(/scale\(([\d.]+)/)[1]) > 1.1, "a big name on the end card");
  const ci = mount(pay("cut-in"), 8000);
  assert.equal(ci.anims.filter((a) => a.node.className === "mth-in-word").length, 0, "the quote arrives whole");
  // v10 (critique A3): the boost is his motion, no drawn boom arcs
  assert.equal(ci.root.all().filter((e) => e.attrs?.class === "mth-in-boom").length, 0, "no boom arcs");
});

await test("face: the biggest high skin patch (a face under a red cape, not a bare hand low down); no skin = none", async () => {
  const { faceFromPixels, isSkin } = await import("../scripts/spectacle/intro-layout.mjs");
  const nw = 40, nh = 60, img = (paint) => { const d = new Uint8ClampedArray(nw * nh * 4); for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const c = paint(x, y); if (c) d.set([...c, 255], (y * nw + x) * 4); } return d; };
  const SKIN = [232, 180, 150], CAPE = [210, 30, 40], SUIT = [150, 200, 235], GOLD = [250, 215, 40], ORANGE = [250, 150, 45];
  assert.ok(isSkin(...SKIN) && isSkin(180, 120, 96) && !isSkin(...CAPE) && !isSkin(...SUIT) && !isSkin(...GOLD) && !isSkin(...ORANGE), "skin, not a costume");
  const figure = (x, y) => (x >= 22 && x < 30 && y >= 14 && y < 22 ? SKIN : x >= 6 && x < 12 && y >= 26 && y < 29 ? SKIN : y < 12 ? CAPE : SUIT);
  const f = faceFromPixels(img(figure), nw, nh);
  assert.ok(f && Math.abs(f.u - 26.5 / nw) < 0.03 && f.v > 14 / nh && f.v < 19 / nh, `the face patch, eyes above its middle: ${JSON.stringify(f)}`);
  assert.equal(faceFromPixels(img((x, y) => (y < 12 ? CAPE : SUIT)), nw, nh), null, "no skin: none");
  assert.equal(faceFromPixels(img((x, y) => (y > 40 && x < 10 ? SKIN : SUIT)), nw, nh, { l: 0, t: 0, r: nw - 1, b: nh - 1 }), null, "skin only low in the figure: not a face");
});

await test("v7 perf: the pinned show clock (startTime = the show's 0, delay = the beat) and a premount's deferred animations", async () => {
  const K = await import("../scripts/spectacle/intro-kit.mjs");
  const n = new El("div");
  // unpinned (no document timeline): the old delays, beat - offsetMs from the creation
  K.showClock(5000);
  anims = [];
  K.anim(n, [{}, {}], 400, 100, 150);
  assert.equal(anims[0].delay, 250); assert.equal(anims[0].startTime, undefined);
  globalThis.document.timeline = { currentTime: 0 };
  try {
    K.showClock(5000);
    anims = [];
    K.anim(n, [{}, {}], 400, 100, -300);                     // a premount: offsetMs < 0 changes nothing once pinned
    K.once(n, [{}, {}], 900, 100, 150);
    assert.deepEqual(anims.map((a) => [a.delay, a.startTime]), [[400, 5000], [900, 5000]]);
    // deferred: nothing made until the drain; a past deadline makes them all at once; a gone show none
    anims = [];
    K.deferAnimations();
    assert.equal(K.anim(n, [{}, {}], 100, 100, 0), null);
    K.track(n, 3000, 0, [{ t: 0 }, { t: 3000 }]);
    assert.equal(anims.length, 0);
    assert.equal(K.drainAnimations({ deadline: 0, budget: 0 }), 2);
    assert.equal(anims.length, 2); assert.ok(anims.every((a) => a.startTime === 5000));
    anims = [];
    K.deferAnimations(); K.anim(n, [{}, {}], 100, 100, 0);
    K.drainAnimations({ alive: () => false });
    assert.equal(anims.length, 0, "the show was gone: nothing made");
    assert.notEqual(K.anim(n, [{}, {}], 100, 100, 0), null, "the queue is closed after a drain");
  } finally { delete globalThis.document.timeline; K.showClock(null); }
});

await test("v8 page: a left-held page view never pushes a long name off the right edge", () => {
  const W = 1600;
  for (const ms of [4500, 8000]) for (const pic of ["frame", "cut"]) {
    const r = mount(pay("page", { name: "THADDEUS GRAYSON-MORTIMER NIEZŁOMNY", title: "Strażnik Globu, Dowódca Zmiany Nocnej" }), ms, { pic, W });
    const tb = r.tbox, right = parseFloat(tb.style.left) + parseFloat(tb.style.width);
    assert.ok(right > 0.5 * W, `page ${ms} ${pic}: the name box is measured (${right})`);
    const cam = r.anims.find((a) => a.node.className === "mth-in-cam");
    let held = 0;
    for (const k of cam.keyframes) {
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)/.exec(k.transform ?? "");
      if (!m || Math.abs(parseFloat(m[1])) > 0.5 || parseFloat(m[3]) <= 1.0001 || parseFloat(m[3]) >= 1.2) continue;   // the left-held pulled-back pushes (not the close-ups)
      held++;
      assert.ok(W / parseFloat(m[3]) >= right - 0.5, `page ${ms} ${pic}: name right ${right.toFixed(0)} in a view ${(W / parseFloat(m[3])).toFixed(0)} wide`);
    }
    assert.ok(held > 0, `page ${ms} ${pic}: has left-held views`);
  }
});

console.log(process.exitCode ? "FAILED" : `OK ${passed} tests`);
