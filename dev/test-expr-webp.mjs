// WebP for saved pictures (owner 2026-12-02; scripts/expr/webp.mjs D260-D267) and the one-time migration of old PNG
// pictures (scripts/expr/webp-migrate.mjs, D264-D265). The pure plan is tested directly; the encoder, savePicture and
// the migration run on a fake canvas whose "WebP" is a RIFF file carrying the pixels (lossy = a chosen distortion), so
// the checks (VP8L, read back, alpha, colour) really decide. NO network, NO browser. node dev/test-expr-webp.mjs
import "./sync-stub.mjs"; // moinen-sync: real role + rpc, fake page election (dev/sync-stub.mjs)
import assert from "node:assert/strict";
import { applyUpdate, ForcedDeletion, ForcedReplacement } from "./flag-merge.mjs";
import { register } from "node:module";
import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";

const MODULES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const STUBS = {
  "/modules/moinens-ai-gen/scripts/save-image.mjs": [
    "export const ensureDir = async () => {};",
    "export const uploadOrThrow = (...a) => globalThis.__stub.upload(...a);"
  ].join("\n")
};
const hook = `
const STUBS = ${JSON.stringify(STUBS)};
const BASE = ${JSON.stringify(pathToFileURL(MODULES + path.sep).href)};
export async function resolve(spec, ctx, next) {
  if (STUBS[spec]) return { url: "data:text/javascript," + encodeURIComponent(STUBS[spec]), shortCircuit: true };
  if (spec.startsWith("/modules/")) return { url: new URL(spec.slice("/modules/".length), BASE).href, shortCircuit: true };
  return next(spec, ctx);
}`;
register(`data:text/javascript,${encodeURIComponent(hook)}`, import.meta.url);

// ---------------------------------------------------------------- fake picture files + canvas
const u32 = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
/** A fake WebP: RIFF/WEBP with the given chunks; the last chunk's payload = w, h (u32) + RGBA pixels. */
function fakeWebp(chunks, w, h, px) {
  const parts = [];
  chunks.forEach((cc, i) => {
    const payload = i === chunks.length - 1 ? [...u32(w), ...u32(h), ...px] : [0, 0];
    parts.push(...ascii(cc), ...u32(payload.length), ...payload, ...(payload.length & 1 ? [0] : []));
  });
  return new Uint8Array([...ascii("RIFF"), ...u32(parts.length + 4), ...ascii("WEBP"), ...parts]);
}
/** A fake PNG: the signature + w, h (u32) + RGBA pixels. */
const fakePng = (w, h, px) => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...u32(w), ...u32(h), ...px]);
function decode(b) {
  const rd = (i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
  if (b[0] === 0x89) return { w: rd(8), h: rd(12), px: b.slice(16) };
  let i = 12, last = null;
  while (i + 8 <= b.length) { const n = rd(i + 4); last = [i + 8, n]; i += 8 + n + (n & 1); }
  const [o] = last;
  return { w: rd(o), h: rd(o + 4), px: b.slice(o + 8, o + 8 + rd(o) * rd(o + 4) * 4) };
}
const enc = { webp: true, losslessAs: "VP8L", distort: null };   // knobs of the fake browser
globalThis.ImageData = class { constructor(d, w, h) { this.data = d; this.width = w; this.height = h; } };
globalThis.OffscreenCanvas = class {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Uint8ClampedArray(w * h * 4); }
  getContext() {
    const c = this;
    return {
      putImageData: (id) => { c.px = new Uint8ClampedArray(id.data); },
      drawImage: (bmp) => { c.px = new Uint8ClampedArray(bmp.px); },
      getImageData: () => ({ data: new Uint8ClampedArray(c.px) })
    };
  }
  async convertToBlob({ type, quality } = {}) {
    if (type !== "image/webp" || !enc.webp) return new Blob([fakePng(this.w, this.h, this.px)], { type: "image/png" });
    const lossless = quality === 1;
    const px = new Uint8ClampedArray(this.px);
    if (!lossless || enc.losslessAs !== "VP8L") for (let i = 0; i < px.length; i += 4) { px[i] = Math.min(255, px[i] + 2); }   // a lossy encoder moves colour a little
    if (enc.distort) enc.distort(px);
    const chunks = lossless && enc.losslessAs === "VP8L" ? ["VP8X", "ICCP", "VP8L"] : ["VP8X", "ICCP", "ALPH", "VP8 "];
    return new Blob([fakeWebp(chunks, this.w, this.h, px)], { type: "image/webp" });
  }
};
globalThis.createImageBitmap = async (blob) => { const d = decode(new Uint8Array(await blob.arrayBuffer())); return { width: d.w, height: d.h, px: d.px, close() {} }; };

// a "server": Data path -> bytes; uploads land here, fetch serves them
const disk = new Map();
const uploads = [];
globalThis.__stub = { upload: async (dir, file) => { const p = `${dir}/${file.name}`; uploads.push(p); disk.set(p, new Uint8Array(await file.arrayBuffer())); return { path: p }; } };
globalThis.fetch = async (url, o = {}) => {
  const p = decodeURIComponent(String(url).replace(/^\//, ""));
  if (!disk.has(p)) return new Response("", { status: 404 });
  const b = disk.get(p);
  return o.method === "HEAD" ? new Response(null, { headers: { "content-length": String(b.length) } }) : new Response(b);
};

// ---------------------------------------------------------------- Foundry stubs
const MODULE_ID = "moinens-talking-heads";
const notes = [];
const hooks = new Map();
const settings = new Map([[`${MODULE_ID}.webpMigration`, {}], [`${MODULE_ID}.stage`, {}], [`${MODULE_ID}.spectacle`, {}]]);
class F { constructor(o) { this.o = o; } }
globalThis.Hooks = {
  on: (n, fn) => { if (!hooks.has(n)) hooks.set(n, []); hooks.get(n).push(fn); return hooks.get(n).length; },
  once: (n, fn) => globalThis.Hooks.on(n, fn), off() {},
  callAll: (n, ...a) => { for (const fn of hooks.get(n) ?? []) fn(...a); }
};
globalThis.ui = { notifications: { info: (m, o) => notes.push(["info", m, o]), warn: (m, o) => notes.push(["warn", m, o]), error: (m, o) => notes.push(["error", m, o]) } };
globalThis.foundry = {
  data: { fields: { NumberField: F, StringField: F, ObjectField: F, BooleanField: F, DataField: F, ArrayField: F, SchemaField: F }, operators: { ForcedReplacement, ForcedDeletion } },
  utils: { escapeHTML: (s) => String(s), getRoute: (p) => `/${p}`, debounce: (fn) => fn }
};
const batchList = [];
const actors = new Map();
globalThis.game = {
  user: { isGM: true, id: "gm", can: () => true },
  settings: {
    get: (m, k) => { const v = settings.get(`${m}.${k}`); if (v === undefined) throw new Error("not registered"); return v; },
    set: async (m, k, v) => settings.set(`${m}.${k}`, v), register() {}
  },
  i18n: { format: (k, d) => `${k} ${JSON.stringify(d ?? {})}`, localize: (k) => k, has: () => false },
  modules: new Map([["moinens-ai-gen", { active: true, api: { batch: { listBatches: () => batchList } } }]]),
  actors: { get: (id) => actors.get(id), find: (fn) => [...actors.values()].find(fn), get contents() { return [...actors.values()]; }, [Symbol.iterator]: () => actors.values() }
};

const W = await import("../scripts/expr/webp.mjs");
const { normalizeArt, SET } = await import("../scripts/expr/art.mjs");
const G = await import("../scripts/expr/generate.mjs");
const M = await import("../scripts/expr/webp-migrate.mjs");

let passed = 0;
const test = async (name, fn) => {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};

// pictures: a soft-edged figure (alpha 0..255) and an opaque keyed one
const PW = 12, PH = 10;
function figure(opaque = false) {
  const px = new Uint8ClampedArray(PW * PH * 4);
  for (let y = 0; y < PH; y++) for (let x = 0; x < PW; x++) {
    const i = (y * PW + x) * 4;
    px[i] = 40 + x * 10; px[i + 1] = 90 + y * 8; px[i + 2] = 200 - x * 5;
    px[i + 3] = opaque ? 255 : Math.max(0, Math.min(255, (x - 2) * 40));
  }
  return px;
}

// ================================================================= pure parts
await test("webpChunks / isLosslessWebp / isPng read the container", () => {
  const vp8l = fakeWebp(["VP8X", "ICCP", "VP8L"], 2, 2, new Uint8Array(16));
  const vp8 = fakeWebp(["VP8X", "ALPH", "VP8 "], 2, 2, new Uint8Array(16));
  assert.deepEqual(W.webpChunks(vp8l), ["VP8X", "ICCP", "VP8L"]);
  assert.equal(W.isLosslessWebp(vp8l), true);
  assert.equal(W.isLosslessWebp(vp8), false);
  assert.equal(W.isWebp(fakePng(1, 1, [0, 0, 0, 0])), false);
  assert.equal(W.isPng(fakePng(1, 1, [0, 0, 0, 0])), true);
  assert.deepEqual(W.webpChunks(new Uint8Array(3)), []);
});

await test("migrationKind: only our own PNG pictures; never a raw, a depth map, a WebP or a foreign file", () => {
  assert.equal(W.migrationKind("moinens-talking-heads/sets/ab12/smile.r1.png"), "cut");
  assert.equal(W.migrationKind("moinens-talking-heads/sets/ab12/smile.r1_key.png"), "keyed");
  assert.equal(W.migrationKind("moinens-talking-heads/strips/hero-1.r1.c50.png"), "band");
  assert.equal(W.migrationKind("moinens-talking-heads/poses/omni-man_high.png"), "cut");
  assert.equal(W.migrationKind("/moinens-talking-heads/poses/omni-man_high.PNG"), "cut");
  assert.equal(W.migrationKind("moinens-talking-heads/poses/omni-man_high_raw.png"), null);
  assert.equal(W.migrationKind("moinens-talking-heads/sets/ab12/anchor.a1_key-png-x.browser-1_depth.png"), null);
  assert.equal(W.migrationKind("moinens-talking-heads/sets/ab12/smile.r1.webp"), null);
  assert.equal(W.migrationKind("worlds/invincible/portraits/hero.png"), null);
  assert.equal(W.migrationKind("ai-image-gen/cutouts/hero.png"), null);
  assert.equal(W.webpPathOf("a/b/c.r1_key.png"), "a/b/c.r1_key.webp");
});

const SD = `${MODULE_ID}/sets/s1`;
function artFixture() {
  return normalizeArt({
    v: 2, displayName: "Hero",
    sets: { base: {
      id: "s1", canvas: { w: PW, h: PH }, default: "neutral", order: ["neutral", "smile", "up"],
      anchor: { img: `${SD}/anchor.a1.png`, keyed: `${SD}/anchor.a1_key.png`, raw: `${SD}/anchor.a1_raw.png`, depth: `${SD}/anchor.a1_key-png_depth.png`, keyColor: "cyan", at: 1 },
      items: {
        neutral: { img: `${SD}/anchor.a1.png`, keyed: `${SD}/anchor.a1_key.png`, raw: `${SD}/anchor.a1_raw.png`, depth: `${SD}/anchor.a1_key-png_depth.png`, origin: "anchor" },
        smile: { img: `${SD}/smile.r2.png`, keyed: `${SD}/smile.r2_key.png`, raw: `${SD}/smile.r2_raw.png`, depth: "", origin: "gen",
          history: [{ img: `${SD}/smile.r1.png`, keyed: `${SD}/smile.r1_key.png`, raw: `${SD}/smile.r1_raw.png`, depth: "" }] },
        up: { img: "worlds/w/uploads/up.png", depth: "", origin: "upload" }
      }
    } },
    vsStrip: `${MODULE_ID}/strips/hero.r3.c50.png`, vsStripGen: { raw: `${MODULE_ID}/strips/hero.r3_raw.png`, crop: 0.5, history: [{ img: `${MODULE_ID}/strips/hero.r0.c50.png`, raw: `${MODULE_ID}/strips/hero.r0_raw.png`, crop: 0.5 }] },
    introPose: `${MODULE_ID}/poses/hero.p1.png`, introPoseRef: `${MODULE_ID}/poses/hero.p1.png`,
    introPoseGen: { raw: `${MODULE_ID}/poses/hero.p1_raw.png`, keyColor: "cyan", history: [{ img: `${MODULE_ID}/poses/hero.p0.png`, raw: `${MODULE_ID}/poses/hero.p0_raw.png`, keyColor: "cyan" }] }
  });
}

await test("pngTargets finds every picture field (anchor, items, history, strip, pose) once, and nothing else", () => {
  const t = W.pngTargets(artFixture());
  const by = Object.fromEntries(t.map((x) => [x.path, x.kind]));
  assert.deepEqual(Object.keys(by).sort(), [
    `${SD}/anchor.a1.png`, `${SD}/anchor.a1_key.png`, `${SD}/smile.r1.png`, `${SD}/smile.r1_key.png`, `${SD}/smile.r2.png`, `${SD}/smile.r2_key.png`,
    `${MODULE_ID}/poses/hero.p0.png`, `${MODULE_ID}/poses/hero.p1.png`, `${MODULE_ID}/strips/hero.r0.c50.png`, `${MODULE_ID}/strips/hero.r3.c50.png`
  ].sort());
  assert.equal(by[`${SD}/anchor.a1_key.png`], "keyed");
  assert.equal(by[`${MODULE_ID}/strips/hero.r3.c50.png`], "band");
  assert.equal(by[`${MODULE_ID}/poses/hero.p1.png`], "cut");
  assert.deepEqual(W.pngTargets(normalizeArt(null)), []);
});

await test("swapPaths rewrites every mention (pose reference too) and names the expressions whose picture changed", () => {
  const art = artFixture();
  const map = { [`${SD}/smile.r2.png`]: `${SD}/smile.r2.webp`, [`${MODULE_ID}/poses/hero.p1.png`]: `${MODULE_ID}/poses/hero.p1.webp`, [`${SD}/anchor.a1.png`]: `${SD}/anchor.a1.webp` };
  const s = W.swapPaths(art, map);
  assert.equal(s.art.sets.base.items.smile.img, `${SD}/smile.r2.webp`);
  assert.equal(s.art.sets.base.items.smile.raw, `${SD}/smile.r2_raw.png`, "the raw stays");
  assert.equal(s.art.introPose, `${MODULE_ID}/poses/hero.p1.webp`);
  assert.equal(s.art.introPoseRef, `${MODULE_ID}/poses/hero.p1.webp`);
  assert.equal(s.art.sets.base.anchor.img, `${SD}/anchor.a1.webp`);
  assert.deepEqual(s.keys.sort(), ["neutral", "smile"]);
  assert.equal(s.changed, 5);
  assert.equal(art.sets.base.items.smile.img, `${SD}/smile.r2.png`, "the input is not changed");
  assert.equal(W.swapPaths(art, {}).changed, 0);
  assert.equal(W.mentions({ a: [{ b: "x.png" }] }, "x.png"), true);
  assert.equal(W.mentions({ a: "xx.png" }, "x.png"), false);
});

await test("verifyPixels: equal alpha required; lossless = exact; lossy within mean / p99", () => {
  const a = figure();
  assert.equal(W.verifyPixels(a, new Uint8ClampedArray(a), { lossless: true }).ok, true);
  const shifted = new Uint8ClampedArray(a); for (let i = 0; i < shifted.length; i += 4) shifted[i] += 3;
  assert.equal(W.verifyPixels(a, shifted).ok, true, "3 levels is fine for lossy");
  assert.equal(W.verifyPixels(a, shifted, { lossless: true }).why, "colour");
  const alpha = new Uint8ClampedArray(a); alpha[3 + 4 * 5] ^= 1;
  assert.equal(W.verifyPixels(a, alpha).why, "alpha");
  const wrong = new Uint8ClampedArray(a); for (let i = 0; i < wrong.length; i += 4) wrong[i] = 255 - wrong[i];
  assert.equal(W.verifyPixels(a, wrong).why, "colour");
  assert.equal(W.verifyPixels(a, a.slice(4)).why, "size");
});

await test("encodeWebp: lossy for cut / band, VP8L-only for keyed, null when the browser cannot", async () => {
  enc.webp = true; enc.losslessAs = "VP8L";
  const cut = await W.encodeWebp(figure(), PW, PH, "cut");
  assert.equal(cut.type, "image/webp");
  assert.deepEqual(W.webpChunks(new Uint8Array(await cut.arrayBuffer())), ["VP8X", "ICCP", "ALPH", "VP8 "]);
  const keyed = await W.encodeWebp(figure(true), PW, PH, "keyed");
  assert.equal(W.isLosslessWebp(new Uint8Array(await keyed.arrayBuffer())), true);
  enc.losslessAs = "VP8 ";   // a browser whose quality 1 is still lossy
  assert.equal(await W.encodeWebp(figure(true), PW, PH, "keyed"), null);
  enc.losslessAs = "VP8L"; enc.webp = false;   // a browser without a WebP encoder hands back PNG
  assert.equal(await W.encodeWebp(figure(), PW, PH, "cut"), null);
  enc.webp = true;
  assert.equal(await W.encodeWebp(figure(), PW, PH, "depth"), null, "unknown kind");
  assert.equal(await W.encodeWebp(figure(), PW, PH + 1, "cut"), null, "wrong pixel count");
  assert.equal(await W.encodeWebp(new Uint8ClampedArray(4 * 16384), 16384, 1, "cut"), null, "past WebP's size");
});

await test("savePicture: WebP when the browser makes it (keyed lossless), the old PNG otherwise", async () => {
  enc.webp = true; enc.losslessAs = "VP8L"; uploads.length = 0;
  const p1 = await G.savePicture(SD, "smile.x1", figure(), PW, PH, "cut");
  const p2 = await G.savePicture(SD, "smile.x1_key", figure(true), PW, PH, "keyed");
  const p3 = await G.savePicture(`${MODULE_ID}/strips`, "hero.x1.c50", figure(true), PW, PH, "band");
  assert.deepEqual([p1, p2, p3], [`${SD}/smile.x1.webp`, `${SD}/smile.x1_key.webp`, `${MODULE_ID}/strips/hero.x1.c50.webp`]);
  assert.equal(W.isLosslessWebp(disk.get(p2)), true);
  enc.losslessAs = "VP8 ";
  const p4 = await G.savePicture(SD, "smile.x2_key", figure(true), PW, PH, "keyed");
  assert.equal(p4, `${SD}/smile.x2_key.png`, "no lossless WebP -> PNG");
  assert.equal(disk.get(p4)[0], 0x89);
  enc.losslessAs = "VP8L"; enc.webp = false;
  assert.equal(await G.savePicture(SD, "smile.x3", figure(), PW, PH, "cut"), `${SD}/smile.x3.png`);
  enc.webp = true;
});

// ================================================================= migration
let actorN = 0;
function makeActor(art) {
  const id = `m${++actorN}`;
  const a = {
    id, uuid: `Actor.${id}`, name: `Hero${actorN}`, flags: { [MODULE_ID]: { art: structuredClone(art) } },
    getFlag: (m, k) => a.flags[m]?.[k],
    update: async (ch) => { applyUpdate(a, ch); }
  };
  actors.set(id, a);
  return a;
}
/** Put every own PNG of the art on the fake disk (and the raws + depth maps, which must never be touched). */
function seedFiles(art) {
  for (const t of W.pngTargets(art)) disk.set(t.path, fakePng(PW, PH, t.kind === "cut" ? figure() : figure(true)));
  for (const p of JSON.stringify(art).match(/[\w./-]+_(raw|depth)\.png/g) ?? []) disk.set(p, fakePng(PW, PH, figure(true)));
}
const report = () => settings.get(`${MODULE_ID}.webpMigration`);
const resetMigration = () => { settings.set(`${MODULE_ID}.webpMigration`, {}); actors.clear(); notes.length = 0; uploads.length = 0; enc.distort = null; batchList.length = 0; };

await test("migration: dry run lists the PNGs and their sizes, writes nothing", async () => {
  resetMigration();
  const art = artFixture(); seedFiles(art);
  const a = makeActor(art);
  const r = await M.runWebpMigration({ dryRun: true });
  assert.equal(r.dryRun, true);
  assert.equal(r.files.length, 10);
  assert.ok(r.bytes > 0);
  assert.equal(uploads.length, 0);
  assert.deepEqual(report(), {});
  assert.equal(a.getFlag(MODULE_ID, "art").sets.base.items.smile.img, `${SD}/smile.r2.png`);
});

await test("migration: every own PNG gets a verified WebP twin, the flag points at it, raws / depth / foreign files stay, old PNGs reported not deleted", async () => {
  resetMigration();
  const art = artFixture(); seedFiles(art);
  const a = makeActor(art);
  const before = new Map([...disk].map(([k, v]) => [k, v.length]));
  const r = await M.runWebpMigration();
  assert.equal(r.v, W.MIGRATION_VERSION);
  assert.equal(r.converted.length, 10);
  assert.equal(r.failed.length, 0);
  const n = normalizeArt(a.getFlag(MODULE_ID, "art"));
  const set = n.sets[SET];
  assert.equal(set.anchor.img, `${SD}/anchor.a1.webp`);
  assert.equal(set.anchor.keyed, `${SD}/anchor.a1_key.webp`);
  assert.equal(set.anchor.raw, `${SD}/anchor.a1_raw.png`);
  assert.equal(set.anchor.depth, `${SD}/anchor.a1_key-png_depth.png`);
  assert.equal(set.items.smile.history[0].keyed, `${SD}/smile.r1_key.webp`);
  assert.equal(set.items.up.img, "worlds/w/uploads/up.png", "a file from elsewhere is not ours");
  assert.equal(n.vsStrip, `${MODULE_ID}/strips/hero.r3.c50.webp`);
  assert.equal(n.vsStripGen.history[0].img, `${MODULE_ID}/strips/hero.r0.c50.webp`);
  assert.equal(n.introPose, `${MODULE_ID}/poses/hero.p1.webp`);
  assert.equal(n.introPoseGen.history[0].img, `${MODULE_ID}/poses/hero.p0.webp`);
  assert.equal(n.introPoseGen.raw, `${MODULE_ID}/poses/hero.p1_raw.png`);
  assert.equal(W.isLosslessWebp(disk.get(`${SD}/anchor.a1_key.webp`)), true, "keyed twin is lossless");
  assert.equal(W.isLosslessWebp(disk.get(`${SD}/anchor.a1.webp`)), false, "cutout twin is lossy");
  for (const [p, len] of before) assert.equal(disk.get(p)?.length, len, `${p} untouched (no delete, no tombstone)`);
  assert.equal(r.removable.length, 10);
  assert.equal(r.removableBytes, r.removable.reduce((s, x) => s + x.bytes, 0));
  assert.ok(r.removable.every((x) => !/_raw|depth/.test(x.path)));
  assert.equal(report().v, W.MIGRATION_VERSION);
  assert.ok(notes.some(([lvl, m]) => lvl === "info" && /converted to WebP/.test(m)));
  // idempotent: a second start-up does nothing, a forced run finds nothing left
  uploads.length = 0;
  assert.equal((await M.runWebpMigration()).converted.length, 10);
  assert.equal(uploads.length, 0);
  const again = await M.runWebpMigration({ force: true });
  assert.equal(uploads.length, 0);
  assert.equal(again.converted.length, 10, "the earlier conversions stay in the report");
  assert.equal(again.removable.length, 10);
});

await test("migration: a busy character waits (generation, batch, owed depth map) and is tried again; the run is not marked done", async () => {
  resetMigration();
  const art = artFixture(); seedFiles(art);
  const busy = makeActor(art);
  const art2 = W.swapPaths(artFixture(), {}).art; art2.sets.base.items.smile.depthPending = { approved: 0.01, at: 1 };
  const owed = makeActor(normalizeArt(art2));
  G.progress.set(busy.uuid, new Map([["smile", "processing"]]));
  const r = await M.runWebpMigration();
  assert.equal(r.v ?? 0, 0);
  assert.equal(r.tries, 1);
  assert.deepEqual(r.skipped.map((s) => s.reason).sort(), ["depthPending", "generating"]);
  assert.equal(busy.getFlag(MODULE_ID, "art").sets.base.items.smile.img, `${SD}/smile.r2.png`);
  assert.equal(r.removable.length, 0, "a PNG a waiting character still uses is not removable");
  G.progress.delete(busy.uuid);
  delete owed.flags[MODULE_ID].art.sets.base.items.smile.depthPending;
  batchList.push({ id: "b1", status: "pending", items: [{ id: "i1", meta: { apply: `${MODULE_ID}.expr`, payload: { kind: "depth", actorUuid: owed.uuid, key: "smile" } } }] });
  const r2 = await M.runWebpMigration();
  assert.deepEqual(r2.skipped.map((s) => s.reason), ["batch"]);
  assert.equal(r2.tries, 2);
  assert.equal(normalizeArt(busy.getFlag(MODULE_ID, "art")).sets[SET].items.smile.img, `${SD}/smile.r2.webp`);
  batchList.length = 0;
  const r3 = await M.runWebpMigration();
  assert.equal(r3.v, W.MIGRATION_VERSION);
  assert.equal(r3.tries, 0);
  assert.equal(r3.removable.length, 10, "shared files: removable once no flag uses them");
});

await test("migration: a twin that fails the check (alpha changed) is not used; the flag keeps the PNG; a permanent failure does not block 'done'", async () => {
  resetMigration();
  const art = artFixture(); seedFiles(art);
  const a = makeActor(art);
  // only soft alpha changes: cutouts fail, keyed pictures (opaque) pass
  enc.distort = (px) => { for (let i = 3; i < px.length; i += 4) if (px[i] > 0 && px[i] < 255) px[i] ^= 1; };
  const r = await M.runWebpMigration();
  enc.distort = null;
  const set = normalizeArt(a.getFlag(MODULE_ID, "art")).sets[SET];
  assert.equal(set.items.smile.img, `${SD}/smile.r2.png`, "cutout kept as PNG");
  assert.equal(set.items.smile.keyed, `${SD}/smile.r2_key.webp`, "keyed (opaque) converted");
  assert.ok(r.failed.length > 0 && r.failed.every((f) => f.permanent && /alpha/.test(f.error)));
  assert.ok(r.failed.every((f) => f.orphan === W.webpPathOf(f.path)), "the unused twin is named");
  assert.equal(r.v, W.MIGRATION_VERSION);
  assert.ok(r.removable.every((x) => !x.path.endsWith(".r2.png")), "a PNG still in use is never listed");
});

await test("migration: a missing file is reported, no upload, nothing rewritten for it; a non-GM does nothing", async () => {
  resetMigration();
  const art = artFixture(); seedFiles(art);
  disk.delete(`${SD}/smile.r2.png`);
  const a = makeActor(art);
  const r = await M.runWebpMigration();
  assert.ok(r.failed.some((f) => f.path === `${SD}/smile.r2.png` && /404/.test(f.error) && f.permanent));
  assert.equal(normalizeArt(a.getFlag(MODULE_ID, "art")).sets[SET].items.smile.img, `${SD}/smile.r2.png`);
  assert.ok(!uploads.includes(`${SD}/smile.r2.webp`));
  resetMigration();
  game.user.isGM = false;
  makeActor(artFixture());
  assert.equal(await M.runWebpMigration({ force: true }), null);
  game.user.isGM = true;
});

console.log(`${passed} passed`);
