// Name tag place (client setting "namePlace", user 2026-12-02): top / bottom (default) / hover. The setting resolution
// (constants.mjs namePlace), its choices and lang keys in every lang file, the CSS rules per place, and the clamp that
// keeps a long name inside the stage (stage.mjs keepNamesInside). Run from the module folder: node dev/test-name-place.mjs
import assert from "node:assert/strict";
import fs from "node:fs";

let passed = 0;
const queue = [];
const test = (name, fn) => queue.push([name, fn]);

// minimal fakes so stage.mjs (and what it imports) loads
class Style { setProperty(k, v) { this[k] = String(v); } getPropertyValue(k) { return this[k] ?? ""; } }
globalThis.window = { addEventListener() {}, devicePixelRatio: 1, innerWidth: 800, innerHeight: 600 };
globalThis.document = { hidden: false, addEventListener() {}, createElement: () => ({}), querySelectorAll: () => [] };
globalThis.game = { settings: { get: () => { throw new Error("not registered"); } }, user: { id: "me", isGM: true }, i18n: { localize: (k) => k }, modules: { get: () => null } };
globalThis.matchMedia = () => ({ matches: false });
globalThis.Hooks = { on() {}, once() {}, callAll() {} };
globalThis.foundry = { utils: { getRoute: (p) => `/${p}` } };

const C = await import("../scripts/constants.mjs");
const { _test } = await import("../scripts/stage.mjs");

test("namePlace: the three places pass through", () => {
  assert.deepEqual([...C.NAME_PLACES], ["top", "bottom", "hover"]);
  for (const p of C.NAME_PLACES) assert.equal(C.namePlace(p), p);
});

test("namePlace: default is bottom; unknown / missing / wrong type = bottom", () => {
  assert.equal(C.NAME_PLACE_DEFAULT, "bottom");
  for (const v of [undefined, null, "", "Top", "above", 0, 1, true, {}, ["top"]]) assert.equal(C.namePlace(v), "bottom", String(v));
});

test("namePlace: an unregistered setting read (setting() fallback undefined) resolves to the default", () => {
  assert.equal(C.namePlace(C.setting("namePlace")), "bottom");
});

test("the setting is registered client-side with the default and one choice per place", () => {
  const src = fs.readFileSync(new URL("../scripts/module.mjs", import.meta.url), "utf8");
  const reg = src.slice(src.indexOf('register(MODULE_ID, "namePlace"'));
  assert.ok(reg.length < src.length, "namePlace registered");
  const block = reg.slice(0, reg.indexOf("});"));
  assert.match(block, /scope: "client"/);
  assert.match(block, /initial: NAME_PLACE_DEFAULT/);
  assert.match(block, /NAME_PLACES\.map/);
});

test("every lang file has the name, hint and a label for every place", () => {
  const dir = new URL("../lang/", import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  assert.ok(files.length >= 2);
  for (const f of files) {
    const j = JSON.parse(fs.readFileSync(new URL(f, dir), "utf8"));
    for (const k of ["Name", "Hint", ...C.NAME_PLACES]) assert.ok(j[`MTH.Settings.NamePlace.${k}`]?.trim(), `${f}: ${k}`);
  }
  const pl = JSON.parse(fs.readFileSync(new URL("pl.json", dir), "utf8"));
  assert.deepEqual(C.NAME_PLACES.map((k) => pl[`MTH.Settings.NamePlace.${k}`]), ["Góra", "Dół", "Po najechaniu"]);
});

test("CSS: bottom and hover share the bottom-edge rule; hover shows only is-name-hover; focus shows otherwise", () => {
  const css = fs.readFileSync(new URL("../styles/module.css", import.meta.url), "utf8");
  assert.match(css, /#mth-stage\[data-names="bottom"\] \.mth-name,\s*#mth-stage\[data-names="hover"\] \.mth-name \{[^}]*bottom: max\(/);
  assert.match(css, /#mth-stage:not\(\[data-names="hover"\]\) \.mth-head\.is-focus \.mth-name/);
  assert.match(css, /#mth-stage\[data-names="hover"\] \.mth-head\.is-name-hover \.mth-name/);
  assert.doesNotMatch(css, /\.mth-name \{[^}]*white-space: nowrap/, "a long name wraps, never runs off");
});

/* keepNamesInside: a fake row of busts in a stage `W` px wide */
function row(W, busts) {
  _test.nodes.clear();
  busts.forEach(([left, width, nameW], i) => _test.nodes.set(`b${i}`, { el: { offsetLeft: left, offsetWidth: width }, name: { offsetWidth: nameW, style: new Style() } }));
  _test.keepNamesInside([..._test.nodes.keys()], W);
  return [..._test.nodes.values()].map((n) => n.name.style["--mth-name-dx"]);
}

test("keepNamesInside: a name that fits stays centred", () => {
  assert.deepEqual(row(1000, [[400, 200, 120]]), ["0px"]);
});

test("keepNamesInside: a long name on a narrow bust at the stage edges is pushed back inside", () => {
  // left bust centre 40, name 300 wide (+4 pad): its left edge must be >= 0 -> centre 154 -> +114
  // right bust centre 960 in 1000: -> centre 846 -> -114
  assert.deepEqual(row(1000, [[0, 80, 300], [920, 80, 300]]), ["114px", "-114px"]);
});

test("keepNamesInside: a hidden tag (thumbnails: 0 wide) or one wider than the stage is left alone", () => {
  assert.deepEqual(row(1000, [[0, 80, 0]]), ["0px"]);
  assert.deepEqual(row(200, [[0, 80, 300]]), ["0px"]);
});

for (const [name, fn] of queue) {
  try { await fn(); passed++; } catch (err) { console.error(`FAIL ${name}\n`, err); process.exitCode = 1; }
}
_test.nodes.clear();
console.log(`${passed}/${queue.length} passed`);
