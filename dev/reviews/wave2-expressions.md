# Wave 2 adversarial review: expressions system + generation workshop

Scope: `scripts/expr/*` (art, catalog, chroma, depth-plan, expressions, gen-plan, generate, lru, pose, preload, strip, swap,
workshop) and the ai-gen parts they call (`depth/gen-batch.mjs`, `depth/generative.mjs`, `depth-settings.mjs`, `batch/*`,
`save-image.mjs`, `api.mjs estimateGeneration`). Talking Heads HEAD 772cff7 (after tag `wave1-done`), ai-gen HEAD 5ba218d.
Read-only: no module file was changed. All `dev/test-expr-*.mjs` pass (9 files, 120 tests).
Repro scripts (they reuse the stub harness of `dev/test-expr-wave1.mjs`; no network, no key, no Foundry):
`C:\Users\santa\AppData\Local\Temp\claude\48dc353776a1781e\157e03a1-c212-4488-af5f-a72ab212e5d0\scratchpad\wave2\`.

Focus: (a) the wave-1 fixes themselves, (b) what wave 1 missed. Wave-1 items are not repeated unless the fix is wrong or
incomplete.

Counts: critical 0, high 0, medium 1, low 6.

---

## W2-M1 (medium): a Now run still in progress is not "pending" for the H2 fix. Close and reopen the workshop, click Generate once, and the same pictures are paid for again

- Where: `scripts/expr/workshop.mjs:99-100` (`#defaultSelection` = `defaultSelection(art, pendingBatches(...))`), `:428-433`
  (`_onClose` drops the instance), `:436-441` (`busy` / `inFlight` belong to the instance), `:471` (the confirmation warns
  only about `pendingBatches`). Also `scripts/expr/gen-plan.mjs:147-175` (`defaultSelection`, `missingSelection` and
  `pendingInJobs` know only batch rows).
- Scenario: the GM starts a Now run (anchor and 8 expressions, or a 2.6 Sunburst pose; 1-3 minutes). Closing the window
  does not stop `runNow` (no signal is passed). The GM closes the window and reopens it to check progress. `open()`
  creates a NEW instance with `busy = false` and `inFlight = false`. Its default selection is "what the set lacks", and
  pictures still being generated are not in the set yet, so they are ticked again. The tiles show "Generating" (from
  `progress`), but the footer reads "Generate ($x)", and the confirmation does not mention the run that is still going.
  One click plus OK sends and pays for the same keys a second time. This is the H2 failure, but for Now runs (and
  Now strip / pose).
- Evidence: `scratchpad\wave2\a-now-reopen.mjs`: run 1 (smile, sad) is held in `generateImage`. A second
  `ExpressionWorkshop` for the same actor selects `smile` and `sad` by default. Its confirmation has no `Confirm.Pending`
  line. After OK, the provider calls go from 2 to 4 (`smile,sad,smile,laugh`, ...).
- Fix direction: treat keys whose `progress` state is `generating` / `processing` / `depth` like pending keys: pass
  them to `defaultSelection` / `missingSelection` / `pendingInJobs`. Alternatively keep a module-level "run in flight per
  actor" flag (instead of per instance) that `#run` refuses or names in the confirmation.

## W2-L1 (low): when the anchor's `then` expressions fail to submit after the `thenAt` marker is written, they are dropped for good, with only a toast that disappears

- Where: `scripts/expr/generate.mjs:763-772` (marker first, then `setTimeout(submitExpressions)`, and `catch` ->
  `ui.notifications.error(...)` without `permanent`).
- Scenario: a Batch run for a new character. The anchor arrives hours later and the marker is written. Then
  `submitImageBatch` for the 8 expressions throws: the ai-gen budget limit is reached (the anchor batch reserved only the
  anchor), the network drops, or the 32 batch slots are full. The GM, who is probably not looking, gets a 5-second
  toast. No tile state is set, no flag error is written, and H1's batch report says nothing (the anchor item
  succeeded). Because of the L4 marker, a replay or retry never sends them again. The approved expressions stay
  "missing" for good, and nothing says why. A rarer variant: a different anchor written between `processBatchPicture`
  and `markAnchorThen` (a parallel run) makes `markAnchorThen` return null, and the expressions are dropped without
  even a toast.
- Evidence: `scratchpad\wave2\c-then-submit-fail.mjs`: the first submit throws "Budget limit reached". The result is one
  non-permanent `ExprFailed` toast, then `thenAt` is set. After a replay of the handler: 0 expression batches. After the
  anchor batch's "done": no warning, and `pendingBatches` is empty.
- Fix direction: write the marker only after the submit succeeds (the `processResult` replay guard already prevents
  double processing), or keep a per-anchor "then failed" note with the keys and offer it in the workshop. Make the error
  permanent and name the unsent keys (reuse `NotSentPart`). When `markAnchorThen` returns null for an anchor that is not
  current, log or tell it.

## W2-L2 (low): the batch-mode depth order exists only in memory until the flush. A reload loses it and nothing orders it again

- Where: `scripts/expr/generate.mjs:408-431` (`depthQueue`, a module Map with a 30 s timer), `:517-519` (replay guard:
  "already applied"), `:751` (`if (r.depthBatch && !r.skipped) queueDepth(...)`).
- Scenario: pictures Batch plus depth Batch (the defaults). A batch's pictures are ingested one by one (seconds each over
  the remote host). Each processed picture's depth order sits only in `depthQueue` until the batch's terminal update,
  or 30 s after the last picture when an item is waiting for an ai-gen retry. If the GM's tab reloads or closes in
  that window (or Foundry restarts), the queue is gone. Items already marked ingested are never handed back. An
  item that ai-gen replays is skipped by the L4 guard and not queued. The GM approved those maps and their cost was in
  the confirmed estimate, but they are never ordered. The tiles quietly show "flat" and no message is given.
- Evidence: `scratchpad\wave2\d-depth-queue-lost.mjs`: the item flag holds no trace of the pending depth order. A first
  attempt whose queue is lost, then a replay, then the batch "done": 0 depth batches, status `flat`.
- Fix direction: persist the intent. For example, store `depthPending: {approved, mode}` on the item when the picture is
  written, and clear it when the depth batch is submitted. On start-up (and on a replay that is "already applied"),
  re-queue the items that still carry it.

## W2-L3 (low): the L5 fix is incomplete. When a Now strip or pose is paid for but its rescue save fails, the tile stays on "Generating" and the "reported, not thrown" contract is broken

- Where: `scripts/expr/generate.mjs:933-934` (`runStripNow`), `:1051-1052` (`runPoseNow`):
  `if (e?.candidates?.length) res = await saveCandidate(...)` has no try/catch.
- Scenario: like wave-1 L5. The provider call is paid, ai-gen's own save fails (`e.candidates`), and `saveCandidate`
  throws as well (session lost, upload refused). The exception leaves `runStripNow` / `runPoseNow`, although both say
  "a provider failure is reported, not thrown". `progress` keeps `strip` / `pose` = "generating" until a reload. No
  `vsStripGen.error` / `introPoseGen.error` is written, so the panel shows no error note, and the paid picture (the
  candidate blob) is lost. The workshop only shows a toast from `#runStrip` / `#runPose`.
- Evidence: `scratchpad\wave2\e-strip-pose.mjs` (E1): both functions throw "upload refused", and the tile state is
  `generating` for both.
- Fix direction: the same as `generateNow` (`:629-630`): wrap the rescue, `setProgress(..., null)`, and record the error
  through `stripFailed` / `poseFailed` (code "failed", text naming the lost save).

## W2-L4 (low): the L4 replay guard does not cover strip and pose. A replayed result puts the same picture into the history and pushes a real older version out

- Where: `scripts/expr/generate.mjs:774-780` (batch handler strip / pose), `:882-893` (`processStrip`), `:1013-1025`
  (`processPose`); `scripts/expr/art.mjs:372-378` (`putStrip`), `:424-431` (`putPose`).
- Scenario: ai-gen runs a handler again when it could not write its marker (lease taken over, reload between the
  handler and the marker). The L4 fix made anchors and expressions idempotent (`processResult` compares `raw`), but
  `processStrip` / `processPose` have no such check. The replay cuts and uploads the band or cutout again (same name),
  and `putStrip` / `putPose` move the current entry, which is the same picture, into the history. With the history full
  (strip 3, pose 5), the oldest genuine version falls off, and the GM can no longer pick it, although its file is still
  on disk.
- Evidence: `scratchpad\wave2\e-strip-pose.mjs` (E2): history `[aaaaa2, aaaaa1, aaaaa0]`, then result e2e2e2 and its
  replay, give `[e2e2e2, e2e2e2, aaaaa2, aaaaa1]`. aaaaa0 is lost.
- Fix direction: in the handler (or in `processStrip` / `processPose`), return early when `vsStripGen.raw` /
  `introPoseGen.raw` already equals `rawPath`.

## W2-L5 (low): the estimate prices the run at the set's stored canvas, but the anchor is made at the portrait's current size. A replaced, bigger portrait is under-priced by up to ~40-65%, and the $ cap can be passed

- Where: `scripts/expr/workshop.mjs:108-110` (`this.canvasSize = set.canvas ?? imageSize(src)`, cached for the window's
  life), `:447` (the run estimate uses it); `scripts/expr/generate.mjs:653` (`runNow`) and `:720` (`runBatch`): the
  anchor is generated at `imageSize(sourceOf(actor))`, and the new anchor's canvas then sizes every expression.
- Scenario: a character already has a set (canvas 941x1672). The GM replaces the portrait with a bigger one (for
  example an upscaled 2160x3840) and regenerates the anchor plus expressions. The estimate, the `overCap` check and the
  confirmation use the old 1.6 MP canvas. Since L1, the real requests grow above 2.4 MP. Measured with `calibrated`:
  anchor (high) plus 8 expressions (medium), Batch, is $0.109 estimated against $0.155 actual (+42%, the anchor alone
  +65%). At 1600x2844 it is +15% (anchor +24%).
- Evidence: the code path above. Figures from `gen-plan.calibrated` (one-line `node -e` in the review session).
  `estimateFor` is otherwise correct for the size it is given (L1 test).
- Fix direction: when `jobs.anchor` is set, estimate at `imageSize(sourceOf(actor))` (what `runNow` / `runBatch` will
  use) and show that size. Do not cache `canvasSize` across actor updates.

## W2-L6 (low): in a Now run, a processing failure after the paid picture has no retry and no "apply from raw"; the paid result is simply orphaned

- Where: `scripts/expr/generate.mjs:674-682` (`runNow` worker: `processResult` throws -> `out.failed`), `:530-537`
  (`processResult`: fetch, two lossless uploads, `writeArt`).
- Scenario: Now mode over the remote host. `generateImage` succeeds (paid, and the raw is saved), then the keyed or
  cutout upload fails (a session or network blip) or `writeArt` is refused. A batch item would be retried 3 times by
  ai-gen (and is retryable afterwards). A Now picture gets one line in the "failed" toast, and nothing records
  `rawPath`. The raw file stays on disk, but the workshop has no way to use it: regenerating means paying again. The
  same holds for a paid sync depth map made in that `processResult` (the `paidDepth` cache helps only a batch-handler
  retry). Wave 1's "paid-picture rescue in Now mode" covers only ai-gen's own save (`e.candidates`).
- Evidence: the code path above. `runNow` catches the error, so the raw path exists only in the console text of the
  error, if anywhere.
- Fix direction: retry `processResult` once or twice for non-permanent errors (it is idempotent through the raw guard).
  Then record the raw in a per-key "unprocessed" note (progress state plus path, or a flag field) that the tile can
  re-process for free.

---

## Wave-1 fixes attacked and found sound

- **Depth flush (M2) and the 30 s fallback.** `flushDepth` deletes the queue entry and clears its timer before the first
  await, so the timer and the terminal hook cannot both order the same keys. A key is queued only for a picture that
  was really processed (`!r.skipped`), so a replay does not order twice. ai-gen settles every item (handler returns,
  then marker) before `finishBatch` writes the terminal status (`batch/openai.mjs:203-219`, `ingest.mjs settle`), so the
  "done" hook sees all queued keys. `incomplete` items keep the record pending, and the fallback then orders a partial
  batch: extra records at worst, never a double payment. Remaining gap: W2-L2 (memory only).
- **`thenAt` marker (L4b).** A replay sends the expressions once (wave-1 test, and confirmed in the C repro).
  `cleanAnchor` keeps `thenAt`. A new anchor from `putAnchor` starts without it, as it should. Remaining gap: W2-L1.
- **Replay guard (L4a).** Raw names are fresh per picture (`rnd()`), and ai-gen saves external items with
  `exactName` + `ifExists: "reuse"` and reuses `st.saved` on a retry, so a replay gets the same path and the comparison
  is reliable. `cleanPath` does not alter these paths (no quotes or schemes). No false skip was found.
- **Pending-batch deselection (H2).** `pendingKeys` covers anchor `then` keys, strip, pose and depth items, including
  "submitting" records (ai-gen writes the "submitting" record before the provider call, `batch/index.mjs:91-105`). The
  forced anchor (`#jobs`: no anchor plus any key) is caught by `pendingInJobs`, so the confirmation warns. Remaining
  gap: Now runs (W2-M1).
- **busy / inFlight (M1).** Set synchronously before the first await in `#run` and `#depthFor`, cleared in `finally`
  (also after "no"). Generate, Regen, strip, pose and Depth share the guard. Free actions (revert, crop, pose pick)
  need no guard.
- **Measured cost estimates.** `calibrated` scales only the output part above 2.4 MP, with ai-gen's numbers. The 2.5
  Flare figures also fit 2.5 Sunburst strips and poses (ai-gen: "same token cost as Flare"). `estimateGeneration`
  returns the fitted `width` / `height` the growth needs. The depth figure uses ai-gen's own `genEstimate` reference
  tokens. The workshop figure, the batch submit check and the sync `confirmPaid` all go through `measuredDepthCost`
  (like with like). Learned figures (key: model, quality, size, refs, mode) win as designed. The 2.6 pose figures are
  split into input and output and add a reference sheet's tokens. Remaining gap: W2-L5 (wrong size, not a wrong
  formula).
- **Chroma memory rewrite (L6).** Old (Float64) and new outputs were compared on 40 random multi-blob pictures, all
  three key colours, noise 4-33, about 23 M channel values (`scratchpad\wave2\chroma-cmp.mjs`). 110 values differ, each
  by 1 LSB, one of them an alpha value. Null / non-null agree everywhere. "Bit-identical" holds for the three test
  images, not in general, but the difference is invisible and harmless. No overflow from the byte channels (all
  arithmetic is done in JS numbers before clamping into `Uint8ClampedArray`). The queue of N entries is enough, because
  `inBand` is set before every push.
- **M3, L1, L2, L3, L5 (Now pictures).** Verified by reading the code and by the existing tests. L3: handler failures
  end in `rec.failed` once ai-gen gives up, and `kindBatchFailures` reports them once per client.
- **Permissions.** Unchanged: generation, batch handlers, polling and the workshop are GM-only, and ai-gen's
  `estimateGeneration` / submit call `assertGM`. Player expression changes send only `{id, key}` (writer re-checks).
- **Injection / XSS.** The new strings (`Confirm.Pending` keys, `PicsBatchFailed` parts, `DepthPending`) go through
  `esc` or into notifications. Error texts come from ai-gen's redacted records.
- **Keys.** None are read or logged on these paths. Batch error texts are redacted by ai-gen (`record.mjs sanitize`).
- **i18n.** All 103 `MTH.Gen.*` keys used by `generate.mjs` / `workshop.mjs` exist in `en.json` and `pl.json` with the
  same placeholders (the dynamic `DepthProblem.*` family included).
- **ai-gen depth batch.** One provider and model per batch is enforced. A style example is loaded and prepared once per
  path (one upload). The budget is reserved before the "submitting" record. Run ids keep depth file names unique, so a
  second map never overwrites a cached one.
- **Leaks.** The workshop's hooks are removed on close. `progress`, `reportedBatches` and `paidDepth` grow only by a few
  entries per run. The preload / GPU LRU behaviour is unchanged since wave 1.

## Not verifiable here

The real interplay of a page reload with an ingest in progress (W2-L2 timing), the provider-side error text of a budget
refusal, and how the workshop renders the new warnings were not checked. All findings above were reproduced against the
real module code with ai-gen and Foundry stubbed, except W2-L5 (arithmetic on the real `calibrated`) and W2-L6 (code
path).

---

## Fixes

All in `scripts/expr/*` plus 8 new / 1 changed `MTH.Gen.*` keys in `lang/en.json` and `lang/pl.json`. Regression tests:
`dev/test-expr-wave2.mjs` (13 tests, the same stub harness as wave 1; the repro scripts became tests). All
`dev/test-expr-*.mjs` pass: 10 files, 133 tests (art 11, depth-batch 7, depth 22, gen 20, lru 7, pose 14, strip 15, swap 10,
wave1 14, wave2 13). Not committed.

| Finding | Status | What changed | Verified by (`dev/test-expr-wave2.mjs`) |
|---|---|---|---|
| W2-M1 | fixed | `busy` / `inFlight` of the workshop are now per ACTOR (static map behind accessors), so a window opened again while a run of the closed one is going is busy: Generate / Regen / strip / pose / Depth are refused, no second confirmation, and the open window re-renders when the run ends. New `gen-plan.inFlightRows(progress, art)` turns progress states `generating` / `processing` / `depth` (and kept unprocessed pictures, W2-L6) into pending-style rows; the workshop's default selection, "Select missing" and the confirmation's `Confirm.Pending` line use batch rows + these rows (text now says "being made or waiting"). | "W2-M1: a Now run still going ..." (reopened window is busy, does not tick smile/sad, 2 provider calls stay 2; later a confirmation names an in-flight key) |
| W2-L1 | fixed | The marker stays first (no double send on replay). A failed submit of the `then` expressions now gives a PERMANENT error (`Notify.ThenNotSent`, names the error and the unsent keys) and writes `anchor.thenFailed {keys, error, at}` (art.mjs `setAnchorThenFailed`, kept by `cleanAnchor`); the workshop shows it (`ThenFailedNote`). The keys stay missing, so they are selected by default; `putExpression` removes a made key from the note. When another anchor was written between processing and the marker, the expressions are not sent and a permanent `Notify.ThenAnchorReplaced` names them (before: silent). | "W2-L1: the anchor's expressions fail to submit ...", "... another anchor written between ...", "... a successful anchor still sends its expressions once (replay included)" |
| W2-L2 | fixed | The approved batch depth order is written on the item together with the picture (`item.depthPending {approved, at, tries}`, art.mjs `setDepthPending` / `depthPendingOf`; cleared by `setExpressionDepth` and when `submitDepthBatch` ordered or skipped the key). A replayed, already-applied picture whose order is still owed is queued again. At start-up (`registerWithAigen` -> `requeuePendingDepth`) every owed map is queued again (sent after `DEPTH_FLUSH_MS`). Flushes are serialised and order only keys that are still owed and not already in a pending depth batch (no double pay when a marker could not be cleared). A failing submit keeps the marker for the next start-up, at most `DEPTH_PENDING_TRIES` = 3 times (each failure is told permanently, as before). | "W2-L2: the approved batch depth map is written on the item ...", "... first attempt's queue lost, then a replay ...", "... start-up re-queues owed maps once; a key already in a depth batch ...; gives up after 3 tries" |
| W2-L3 | fixed | `runStripNow` / `runPoseNow` wrap the rescue save: a failure returns `{ok:false, cost, code:"failed"}` (never throws), clears the tile (`stripFailed` / `poseFailed`) and records the error note with `Notify.RescueLost` naming the lost save. | "W2-L3: Now strip / pose paid but the rescue save fails too ..." |
| W2-L4 | fixed | `processStrip` / `processPose` return early when `rawPath` is already the current raw or any history entry's raw (a replayed batch result). | "W2-L4: a replayed strip / pose batch result does not push the same picture into the history" (strip history of 3 and pose history of 5 unchanged; a replay of a history version changes nothing) |
| W2-L5 | fixed | The workshop no longer caches the canvas: `canvasSize` is re-derived every render, the portrait size is cached per path and dropped on `updateActor`. A run with a new anchor is estimated (pictures, depth maps, cap check, confirmation) at the portrait's CURRENT size, read again at confirm time (what `runNow` / `runBatch` use); without an anchor, at the set's canvas. The confirmation shows the size; the header shows the run's size. | "W2-L5: a run with a new anchor is estimated at the portrait's CURRENT size" (3x portrait: every estimate call at 216x324, the confirmation names it; expression-only run at 72x108; `_prepareContext` follows a changed portrait) |
| W2-L6 | fixed | Now pictures (anchor and expressions): `processResult` is retried `NOW_RETRY.tries` = 2 more times on a non-permanent error (it is idempotent). If it still fails, the paid raw is kept as `set.unprocessed[key]` (raw, r, kind, level, key colour, canvas, set id, depthGen, error; art.mjs `setUnprocessed`); the tile shows "paid, not processed" with a free "process again" button (`reprocessUnprocessed`, no provider call; the note is kept with the new error when it fails again, removed by `putExpression` / `putAnchor`). Such keys are not ticked by default (W2-M1 rows). The Now failure toast says when the picture was kept (`Notify.KeptPart`). | "W2-L6: a Now picture whose processing fails is retried; when it keeps failing the paid raw is kept and processed again for free" (expression and anchor) |
| Native alpha (extra) | fixed | OpenAI edits with two references (pose + `art.refSheet`) come back RGBA on transparency. `chroma.mjs` has `hasNativeAlpha` / `alphaCutout`: when at least 5 % of all pixels and 60 % of the left/right/top band are transparent (and 1 % is figure), the picture's own alpha is used: alpha < 8 -> 0, >= 248 -> 255, the figure colour is bled 3 px into the transparent area (the chroma path's stage 7, now a shared `bleed()`; chroma output unchanged, wave-1 L6 hashes still match), no crop. A keyed picture (figure flattened on the key colour, opaque) is made from it, so the depth map and the anchor-as-edit-source keep working. Used by `processResult` (anchor / expressions) and `cutPose`; everything else falls back to chroma as before. | "native alpha: an RGBA result that is already transparent is used as it is" (chroma returns null on it; opaque and nearly opaque pictures stay with chroma), "native alpha: an expression and a pose that came back transparent are processed" |

Partial / not verified here: the workshop HTML of the new parts (thenFailed note, "process again" button, "not processed"
status) was not rendered in Foundry; the real OpenAI two-reference RGBA output was not tried (synthetic pictures only),
so the 5 % / 60 % thresholds are a judgement; the start-up re-queue was tested with `requeuePendingDepth` called
directly, not across a real reload.
