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
  assert.equal(o.cost, 0.258); assert.equal(o.perImage, 0.04); assert.equal(o.count, 19);
  assert.deepEqual(o.requests, [{ cost: 0.04, count: 1, batch: false }, { cost: 0.011, count: 1, batch: false },
    { cost: 0.01, count: 1, batch: false }, { cost: 0.04, count: 1, batch: false }], "Teraz: one request per picture");
  assert.deepEqual(orderOf(null), { cost: 0, perImage: 0, count: 1, requests: [] });
  const w = ui.wallet(o);
  assert.equal(w.order.cost, 0.258);
  assert.equal(w.block, null);
  assert.match(ui.moneyMeterHTML(w, { compact: true }), /aiimg-kit-meter is-compact/);
});

test("ai-gen bugfix L-7: the meter checks the per-image and batch-size limits per request, like the send", () => {
  const est = { total: 0.43, parts: [{ part: "anchor", n: 1, cost: 0.07 }, { part: "expressions", n: 8, per: 0.03, cost: 0.24 },
    { part: "strip", n: 1, cost: 0.12 }], strip: { mode: "now" } };
  const batch = orderOf(est, { batch: true });
  assert.deepEqual(batch.requests, [{ cost: 0.07, count: 1, batch: true }, { cost: 0.24, count: 8, batch: true }, { cost: 0.12, count: 1, batch: false }]);
  const wal = (order, limits) => aiKit.walletState({ usage: { month: 0, day: 0 }, limits: { monthly: 100, ...limits }, order });
  // per image $0.10: the strip ($0.12, its own Teraz request) is over it, as the send would refuse it
  assert.equal(wal(batch, { perRequest: 0.1 }).block?.which, "perRequest");
  assert.equal(wal(batch, { perRequest: 0.13 }).block, null);
  // batch size 5: the 8 expressions go out as ONE partia of 8 -> refused, as ai-gen's submit refuses it
  const b5 = wal(batch, { batchSize: 5 });
  assert.equal(b5.block?.which, "batchSize");
  assert.equal(b5.block.count, 8);
  // in Teraz the same run sends no partia, so the batch-size limit does not apply
  assert.equal(wal(orderOf(est, { batch: false }), { batchSize: 5 }).block, null);
  // one image of a partia = its cost / count (what ai-gen's reserveBudget checks), not its dearest member
  const mixed = orderOf({ total: 0.3, parts: [{ part: "expressions", n: 3, per: 0.12, cost: 0.3 }] }, { batch: true });
  assert.equal(wal(mixed, { perRequest: 0.11 }).block, null, "0.30 / 3 = 0.10 per image in the partia");
  // daily / monthly still on the whole order
  assert.equal(wal(batch, { monthly: 0.4 }).block?.which, "monthly");
  // an ai-gen without `requests` support still gets the dearest image (fallback field)
  assert.equal(batch.perImage, 0.12);
});

console.log(`\n${passed} passed${process.exitCode ? ", SOME FAILED" : ""}`);
