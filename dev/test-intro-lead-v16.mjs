// Lead v16 (dev/intro-perf-lead-v16.md): the premount's mount fits its text outside its hidden tree (intro-kit liftMount /
// lifted), the quote's fit sizes are laid out ahead (quoteLadder / fitWarmStep: stand-warm at load, prepare for the rest),
// and the premounted root is drawn at an invisible opacity for the lead's last rasterAheadMs (player.mjs rasterPlan) so its
// first paint and raster are not in the show's first frames. A switch (localStorage "mth.leadV16" = "off") turns all three
// off for A/B measurements. Run: node dev/test-intro-lead-v16.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = (f) => readFileSync(new URL(`../scripts/spectacle/${f}`, import.meta.url), "utf8").split(String.fromCharCode(13)).join("");

let failed = 0;
async function test(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n`, e); }
}
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };

/* a tiny DOM: enough for lifted() (parent / sibling order, contains, cloneNode(false), style, attributes) */
class Style {
  constructor() { this.m = new Map(); }
  setProperty(k, v) { this.m.set(k, String(v)); }
  removeProperty(k) { this.m.delete(k); }
  getPropertyValue(k) { return this.m.get(k) ?? ""; }
  get cssText() { return [...this.m].map(([k, v]) => `${k}: ${v};`).join(" "); }
}
const camel = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const styleProxy = () => new Proxy(new Style(), { get: (t, k) => (k in t ? (typeof t[k] === "function" ? t[k].bind(t) : t[k]) : t.m.get(camel(String(k))) ?? ""), set: (t, k, v) => { t.m.set(camel(String(k)), String(v)); return true; } });
class Node {
  constructor(tag = "div") { this.tagName = tag.toUpperCase(); this.childNodes = []; this.parentNode = null; this.attrs = new Map(); this.style = styleProxy(); this.className = ""; this.reads = 0; }
  get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.childNodes.indexOf(this); return p.childNodes[i + 1] ?? null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === doc.body; }
  get offsetWidth() { this.reads++; return 10; }
  contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
  append(...ns) { for (const n of ns) { if (typeof n === "string") continue; n.remove(); n.parentNode = this; this.childNodes.push(n); } }
  insertBefore(n, ref) { n.remove(); n.parentNode = this; const i = ref ? this.childNodes.indexOf(ref) : -1; if (i < 0) this.childNodes.push(n); else this.childNodes.splice(i, 0, n); return n; }
  remove() { const p = this.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(this), 1); this.parentNode = null; } }
  setAttribute(k, v) { this.attrs.set(k, String(v)); }
  getAttribute(k) { return this.attrs.get(k) ?? null; }
  removeAttribute(k) { this.attrs.delete(k); }
  cloneNode(deep) { assert.equal(deep, false); const c = new Node(this.tagName); c.className = this.className; for (const [k, v] of this.attrs) c.attrs.set(k, v); for (const [k, v] of this.style.m ?? []) c.style.setProperty(k, v); for (const [k, v] of rawStyle(this)) c.style.setProperty(k, v); return c; }
}
const rawStyle = (n) => { const out = []; const s = n.style; for (const k of ["display", "pointer-events", "--in-base", "left"]) { const v = s.getPropertyValue(k); if (v) out.push([k, v]); } return out; };
const doc = { body: new Node("body"), createElement: (t) => new Node(t), createElementNS: (_ns, t) => new Node(t) };
globalThis.document = doc;

const K = await import("../scripts/spectacle/intro-kit.mjs");
const LAY = await import("../scripts/spectacle/intro-layout.mjs");
const P = await import("../scripts/spectacle/player.mjs");

await test("quoteLadder = the sizes fitQuote tries (base first, floor last), as the mount's px() strings", async () => {
  for (const H of [720, 892, 900, 1080, 1440]) for (const k of [1, 1.3]) {
    const tried = [];
    const base = Math.max(LAY.INTRO.quote.px, LAY.INTRO.quote.size * H * k), floor = Math.max(LAY.INTRO.quote.px, LAY.INTRO.quote.floor * H);
    LAY.fitQuote((s) => { tried.push(K.px(s)); return { w: 1e9, h: 1e9 }; }, { w: 1, h: 1 }, base, floor);   // never fits: every step
    assert.deepEqual(K.quoteLadder(H, k), [...new Set(tried)], `H ${H} scale ${k}`);
  }
  assert.equal(K.quoteLadder(900).length, 8);
  // a tiny window: base and floor both the 17 px minimum -> one size
  assert.deepEqual(K.quoteLadder(300), ["17px"]);
});

await test("the fit scales: every balloon 1 (layBalloon), page's caption 1.3 (layCaption); load warms both", async () => {
  assert.deepEqual(K.fitScalesOf("page"), [1.3]);
  for (const id of ["cut-in", "drop", "smash", "collage", "super", "press"]) assert.deepEqual(K.fitScalesOf(id), [1]);
  assert.deepEqual([...K.FIT_SCALES], [1, 1.3]);
  const li = src("intro-kit.mjs");
  assert.match(li, /return lifted\(c\.caption, \[c\.quoteEl\], \(\) => layCaptionHere\(c, W, H, room, scale\)\)/);
  assert.match(src("intro-v-page.mjs"), /layCaption\(c, W, H, \{[^}]*\}, 1\.3\)/);
});

await test("fitWarmStep lays one size out once on a hidden copy (removed again) and fitWarmSizes drops the sizes done", async () => {
  const H = 892, all = K.fitWarmSizes(H);
  assert.equal(all.length, new Set([...K.quoteLadder(H, 1), ...K.quoteLadder(H, 1.3)]).size);
  const s = all[0];
  assert.equal(K.fitWarmStep(s, "Kneel, and you will live."), true);
  assert.equal(doc.body.childNodes.length, 0, "the copy is gone");
  assert.equal(K.fitWarmStep(s), false, "a size is laid out once per page");
  assert.ok(!K.fitWarmSizes(H).includes(s));
  assert.equal(K.fitWarmSizes(H).length, all.length - 1);
  assert.ok(K.FIT_GLYPHS.includes("Ł") && K.FIT_GLYPHS.includes("Z") && K.FIT_GLYPHS.includes("9"));
});

await test("lifted: no mount being built -> fn in place, nothing moved", async () => {
  const root = new Node(), blk = new Node(), t = new Node();
  blk.append(t); root.append(blk); doc.body.append(root);
  assert.equal(K.lifted(blk, [t], () => { assert.equal(blk.parentNode, root); return 7; }), 7);
  root.remove();
});

await test("lifted: inside a lifted mount the block is read in a hidden mirror of its ancestors, then put back in place", async () => {
  const root = new Node(); root.className = "mth-spectacle mth-spectacle-intro mth-in mth-in-v-super"; root.setAttribute("data-show", "s1");
  root.style.pointerEvents = "none"; root.style.setProperty("--in-base", "#123456");
  const cam = new Node(), stage = new Node(), plane = new Node(), before = new Node(), blk = new Node(), after = new Node(), title = new Node();
  cam.className = "mth-in-cam"; stage.className = "mth-in-stage"; plane.className = "mth-in-su-plane is-card"; plane.style.left = "3px"; blk.className = "mth-in-ribbon is-sucard";
  blk.append(title); plane.append(before, blk, after); stage.append(plane); cam.append(stage); root.append(cam); doc.body.append(root);
  K.liftMount(root);
  assert.equal(root.style.display, "none");
  let seen = null;
  const r = K.lifted(blk, [title], () => {
    // the block hangs under clones of plane < stage < cam < root, in the body, the root's clone visible to layout but hidden
    const chain = []; for (let n = blk.parentNode; n; n = n.parentNode) chain.push(n);
    seen = chain.map((n) => n.className);
    const mroot = chain.at(-2);
    assert.equal(chain.at(-1), doc.body);
    assert.notEqual(mroot, root);
    assert.equal(mroot.style.display, "", "the mirror is laid out");
    assert.equal(mroot.style.visibility, "hidden"); assert.equal(mroot.style.pointerEvents, "none");
    assert.equal(mroot.style.getPropertyValue("--in-base"), "#123456");
    assert.equal(mroot.getAttribute("data-show"), "s1");
    assert.equal(chain[0].style.left, "3px", "an ancestor's inline style comes along");
    assert.equal(title.offsetWidth, 10);
    return "done";
  });
  assert.equal(r, "done");
  assert.deepEqual(seen, ["mth-in-su-plane is-card", "mth-in-stage", "mth-in-cam", "mth-spectacle mth-spectacle-intro mth-in mth-in-v-super", ""]);
  assert.deepEqual(plane.childNodes, [before, blk, after], "back between its siblings");
  assert.equal(doc.body.childNodes.length, 1, "the mirror is gone");
  K.landMount(root);
  assert.equal(root.style.display, "");
  assert.equal(root.style.getPropertyValue("--in-base"), "#123456");
  root.remove();
});

await test("lifted: a read outside the block, the block not in the mount, or a throw -> in place / put back", async () => {
  const root = new Node(), blk = new Node(), out = new Node(), t = new Node();
  blk.append(t); root.append(blk, out); doc.body.append(root);
  K.liftMount(root);
  K.lifted(blk, [t, out], () => assert.equal(blk.parentNode, root));
  const other = new Node(); doc.body.append(other);
  K.lifted(other, [], () => assert.equal(other.parentNode, doc.body));
  assert.throws(() => K.lifted(blk, [t], () => { assert.notEqual(blk.parentNode, root); throw new Error("x"); }), /x/);
  assert.equal(blk.parentNode, root); assert.deepEqual(root.childNodes, [blk, out]);
  assert.equal(doc.body.childNodes.length, 2, "no mirror left");
  K.landMount(root);
  K.lifted(blk, [t], () => assert.equal(blk.parentNode, root, "after landMount: in place"));
  root.remove(); other.remove();
});

await test("rasterPlan: the lead's last rasterAheadMs, never the mount's first MIN_PRE ms; none when off or not asked", async () => {
  assert.deepEqual(P.rasterPlan(320, 150), { from: 170, ms: 150 });
  assert.deepEqual(P.rasterPlan(180, 150), { from: 60, ms: 120 });
  assert.equal(P.rasterPlan(90, 150), null, "too short a lead");
  assert.equal(P.rasterPlan(320, 0), null); assert.equal(P.rasterPlan(320, undefined), null);
  assert.equal(P.rasterPlan(320, 150, false), null);
  assert.equal(P.rasterPlan(-5, 150), null);
  assert.ok(P.PRERASTER_OPACITY > 0 && P.PRERASTER_OPACITY * 255 < 0.5, "no 8-bit value can change");
});

await test("the A/B switch mth.leadV16 = off", async () => {
  store.clear(); assert.equal(P.leadV16On(), true);
  store.set("mth.leadV16", "off"); assert.equal(P.leadV16On(), false);
  store.clear();
});

await test("source pins: the intro asks for the raster ahead, lifts only a split premount, warms the fits", async () => {
  const li = src("look-intro.mjs");
  const pl = src("player.mjs");
  const sw = src("stand-warm.mjs");
  const lo = src("logo-intro.mjs");
  assert.match(li, /rasterAheadMs: 150/);
  assert.ok(!/rasterAheadMs/.test(lo), "the logo intro keeps the old premount");
  assert.match(li, /const lift = split && leadV16On\(\);\n  if \(lift\) liftMount\(root\);\n  let lay;\n  try \{ lay = V\.mount\(ctx, S\) \?\? \{\}; \} finally \{ if \(lift\) landMount\(root\); \}/);
  assert.match(li, /fitWarmSizes\(H, fitScalesOf\(V\.id\)\)/);
  assert.match(pl, /const pre = rasterPlan\(ahead, lookOf\(show\.kind\)\?\.rasterAheadMs, leadV16On\(\)\);/);
  assert.match(pl, /\{ duration: pre\.ms, delay: pre\.from, fill: "none" \}\); b\.startTime = startPage - ahead;/);
  assert.match(sw, /try \{ await warmFits\(\); \}/);
  const col = src("intro-v-collage.mjs");
  assert.match(col, /return lifted\(n\.move, \[n\.titleEl, n\.kick, \.\.\.n\.wds\], \(\) => layNameHere\(/);
});

console.log(failed ? `\n${failed} FAILED` : "\nall passed");
process.exit(failed ? 1 : 0);
