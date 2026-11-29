// scripts/flag-patch.mjs (cleanup TH-6, P2): an art flag write names only the changed paths, so two pages writing
// different keys of one flag keep both; after one update the stored flag is exactly the next value. Applied with a
// Foundry-like merge (dev/flag-merge.mjs). Run from the module folder: node dev/test-flag-patch.mjs
import assert from "node:assert/strict";
import { applyUpdate, ForcedDeletion, ForcedReplacement } from "./flag-merge.mjs";

let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; } };

const P = "flags.m.art";
const doc = (art) => ({ flags: { m: { art: structuredClone(art) } } });
const ART = { v: 2, displayName: "A", flip: false, sets: { main: { anchor: { img: "a.png", raw: "a_raw.png" }, items: { sad: { img: "s.png", depth: "" }, laugh: { img: "l.png" } }, unprocessed: {} } }, list: [1, 2] };

for (const withOperator of [true, false]) {
  const label = withOperator ? "ForcedDeletion" : "'-=' fallback";
  globalThis.foundry = withOperator ? { data: { operators: { ForcedDeletion, ForcedReplacement } } } : {};
  const { patchUpdate } = await import(`../scripts/flag-patch.mjs?${label}`);

  test(`${label}: one update makes the stored flag exactly the next value (changes, additions, deletions, arrays)`, () => {
    const next = structuredClone(ART);
    next.sets.main.items.sad.depth = "s_depth.png";
    next.sets.main.items.smile = { img: "m.png" };
    delete next.sets.main.items.laugh;
    delete next.flip;
    next.list = [3];
    next.sets.main.anchor = { img: "b.png" };          // raw gone inside a changed object
    const d = doc(ART);
    const upd = patchUpdate(P, ART, next);
    applyUpdate(d, upd);
    assert.deepEqual(d.flags.m.art, next);
    assert.ok(!(`${P}` in upd), "no whole-flag write");
    assert.ok(!Object.keys(upd).some((k) => k.includes("displayName") || k.includes("unprocessed")), "unchanged keys are not written");
  });

  test(`${label}: two pages change different keys from the same copy: both changes survive, in either order`, () => {
    const a = structuredClone(ART); a.sets.main.items.sad.img = "s2.png";
    const b = structuredClone(ART); b.displayName = "B"; delete b.sets.main.items.laugh;
    for (const order of [[a, b], [b, a]]) {
      const d = doc(ART);
      for (const next of order) applyUpdate(d, patchUpdate(P, ART, next));
      assert.equal(d.flags.m.art.sets.main.items.sad.img, "s2.png");
      assert.equal(d.flags.m.art.displayName, "B");
      assert.equal(d.flags.m.art.sets.main.items.laugh, undefined);
    }
  });

  test(`${label}: nothing changed = empty update; no stored flag = the whole value`, () => {
    assert.deepEqual(patchUpdate(P, ART, structuredClone(ART)), {});
    const upd = patchUpdate(P, undefined, ART);
    assert.deepEqual(Object.keys(upd), [P]);
    const d = { flags: { m: {} } };
    applyUpdate(d, upd);
    assert.deepEqual(d.flags.m.art, ART);
  });

  test(`${label}: a key that cannot be a dot path: its parent is replaced whole (ForcedReplacement: exact)`, () => {
    const stored = { sets: { main: { items: { "a.b": { img: "x" }, c: { img: "y" } } } } };
    const next = structuredClone(stored); next.sets.main.items["a.b"].img = "z"; delete next.sets.main.items.c;
    const upd = patchUpdate(P, stored, next);
    assert.deepEqual(Object.keys(upd), [`${P}.sets.main.items`]);
    if (!withOperator) return;   // without the operator the server would split "a.b" (as it always would in a merge)
    const d = doc(stored);
    applyUpdate(d, upd);
    assert.deepEqual(d.flags.m.art, next);
  });
}

console.log(`${process.exitCode ? "FAILED" : "OK"} ${passed} tests`);
