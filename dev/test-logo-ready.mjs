// The logo intro's one shared renderer while a film plays (bughunt r5): a queued logo show's prepare() or a preview with
// another picture must not swap the logo or draw warm passes on the renderer the running film draws with. The real
// logo-intro.mjs runs with logo-gl.mjs replaced by a recording stub (module loader hook). Run from the module folder:
//   node dev/test-logo-ready.mjs
import assert from "node:assert/strict";
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (/(^|\\/)logo-gl\\.mjs$/.test(spec)) return { url: "data:text/javascript," + encodeURIComponent(\`
    export const calls = globalThis.__logoCalls = [];
    export function createLogoRenderer() {
      return { size: [0, 0], lost: false, ready: async () => {}, setSize(w, h) { this.size = [w, h]; },
        setLogo: (src) => calls.push(["setLogo", src.url]), warm: () => calls.push(["warm"]), render: (t) => calls.push(["render", t]), dispose() {} };
    }
    export const glintsOf = async () => [];\`), shortCircuit: true };
  return next(spec, ctx);
}`));

globalThis.innerWidth = 1920; globalThis.innerHeight = 1080; globalThis.devicePixelRatio = 1;
globalThis.fetch = async (u) => ({ ok: true, blob: async () => ({ url: u }), arrayBuffer: async () => new ArrayBuffer(8) });
globalThis.createImageBitmap = async (blob) => ({ url: blob.url, width: 800, height: 400, close() {} });
globalThis.OfflineAudioContext = class { decodeAudioData() { return Promise.resolve({ duration: 23 }); } };
const raf = [];
globalThis.requestAnimationFrame = (f) => { raf.push(f); return raf.length; };
globalThis.cancelAnimationFrame = () => {};
const el = () => ({ style: {}, className: "", children: [], parentElement: null, append(c) { c.parentElement = this; this.children.push(c); }, remove() { this.parentElement = null; } });
globalThis.document = { createElement: el, body: el() };
globalThis.foundry = { utils: { getRoute: (p) => `/${p}` } };
globalThis.game = { settings: { get: () => { throw new Error("none"); } }, audio: null, world: { title: "W" } };

const { logoLook } = await import("../scripts/spectacle/logo-intro.mjs");
const calls = globalThis.__logoCalls;
const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

await test("no film playing: prepare puts the logo on the renderer and warms it", async () => {
  await logoLook.prepare({ img: "a.webp" });
  assert.deepEqual(calls.filter((c) => c[0] !== "render"), [["setLogo", "/a.webp"], ["warm"]]);
});

await test("while a film plays, a queued show's prepare with another logo only loads: no swap, no warm passes", async () => {
  calls.length = 0;
  const root = el();
  const h = logoLook.mount({ root, payload: { img: "a.webp" }, startPage: 0, reduced: false });
  await flush();
  assert.deepEqual(calls.filter((c) => c[0] !== "render"), [], "the film's own logo is on already");
  await logoLook.prepare({ img: "b.webp" });
  assert.deepEqual(calls, [], "the running film's renderer is left alone");
  h.destroy();
  // the queued film mounts at its start and switches the logo then
  const h2 = logoLook.mount({ root, payload: { img: "b.webp" }, startPage: 0, reduced: false });
  await flush();
  assert.deepEqual(calls.filter((c) => c[0] !== "render"), [["setLogo", "/b.webp"]]);
  h2.destroy();
});

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
