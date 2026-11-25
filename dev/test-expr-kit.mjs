// UX phase 3: the workshop's use of ai-gen's gen kit (scripts/expr/kit.mjs): feature detection with fallback, status
// mapping, the meter's order. Uses the real kit from the sibling moinens-ai-gen folder (pure builders, node).
// Run from the module folder: node dev/test-expr-kit.mjs
import assert from "node:assert/strict";
import { kit, KIT_MIN, KIT_STATE, kitStateOf, statusPillFor, kitSource, orderOf } from "../scripts/expr/kit.mjs";
import * as aiKit from "../../moinens-ai-gen/scripts/ui-kit/index.mjs";

let passed = 0;
const test = (name, fn) => {
  try { fn(); passed++; console.log(`ok   ${name}`); } catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
};
const ui = aiKit.buildUiApi({ wallet: (order) => aiKit.walletState({ usage: { month: 2 }, limits: { monthly: 10 }, committed: 1, order }) });

test("kit(): null when ai-gen is off, old or incomplete; the api.ui otherwise", () => {
  assert.equal(kit(undefined), null);
  assert.equal(kit({ active: false, api: { ui } }), null);
  assert.equal(kit({ active: true, api: {} }), null, "old ai-gen without api.ui");
  assert.equal(kit({ active: true, api: { ui: { version: 0 } } }), null);
  assert.equal(kit({ active: true, api: { ui: { version: KIT_MIN } } }), null, "builders missing");
  assert.equal(kit({ active: true, api: { ui } }), ui);
  assert.equal(kit(), null, "no game in node: fallback");
});

test("every workshop status maps to a kit state", () => {
  const statuses = ["missing", "ok", "flat", "oldAnchor", "noAnchor", "batch", "afterAnchor", "generating", "processing", "depth",
    "failed", "depthBatch", "manual", "refused", "unprocessed"];
  for (const s of statuses) assert.ok(KIT_STATE[s], s);
  assert.equal(kitStateOf("batch"), "running");
  assert.equal(kitStateOf("refused"), "error");
  assert.equal(kitStateOf("flat"), "warn");
  assert.equal(kitStateOf("nope"), "none");
  for (const v of Object.values(KIT_STATE)) assert.ok(aiKit.STATUS[v], `kit has ${v}`);
});

test("statusPillFor: the workshop's own word in the kit's pill; null without the kit", () => {
  assert.equal(statusPillFor(null, "ok", "gotowa"), null);
  const h = statusPillFor(ui, "depthBatch", "mapa głębi w partii…");
  assert.match(h, /data-state="running"/);
  assert.match(h, /mapa głębi w partii…/);
  assert.equal(statusPillFor({ statusPillHTML: () => { throw new Error("x"); } }, "ok", "x"), null, "a broken kit falls back");
});

test("kitSource + orderOf: the run's total, dearest image, image count", () => {
  assert.equal(kitSource("table"), "table");
  assert.equal(kitSource("measured"), "learned");
  assert.equal(kitSource(""), "");
  const o = orderOf({ total: 0.258, parts: [{ part: "anchor", n: 1, cost: 0.04 }, { part: "expressions", n: 8, per: 0.011, cost: 0.088 },
    { part: "depth", n: 9, per: 0.01, cost: 0.09 }, { part: "strip", n: 1, cost: 0.04 }] });
  assert.deepEqual(o, { cost: 0.258, perImage: 0.04, count: 19 });
  assert.deepEqual(orderOf(null), { cost: 0, perImage: 0, count: 1 });
  const w = ui.wallet(o);
  assert.equal(w.order.cost, 0.258);
  assert.equal(w.block, null);
  assert.match(ui.moneyMeterHTML(w, { compact: true }), /aiimg-kit-meter is-compact/);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
