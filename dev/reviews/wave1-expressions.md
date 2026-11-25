# Wave 1 adversarial review: expressions system + generation workshop

Scope: `scripts/expr/*`, `scripts/depth-aigen.mjs`, `scripts/writer.mjs` (as used), and the ai-gen parts they call
(`depth/gen-batch.mjs`, `depth/generative.mjs`, `batch/*`, `save-image.mjs`, `api.mjs`). Talking Heads HEAD 8cfcdf4,
ai-gen HEAD 25127c5. Read-only review: no module file was changed. Dev tests `dev/test-expr-*.mjs` all pass (8 files, 106 tests).
Throwaway repro scripts: `C:\Users\santa\AppData\Local\Temp\claude\48dc353776a1781e\157e03a1-c212-4488-af5f-a72ab212e5d0\scratchpad\wave1\`.

Already known and not repeated: depth batch estimate $0.0156 vs measured $0.0067; 2.6 pose estimate $0.038 vs measured
$0.0327; expression maps use Szara's style while the anchor map is still in a batch.

Counts: critical 0, high 2, medium 3, low 7.

---

## H1 (high): failed anchor / expression batch items are never reported (moderation refusals included); a failed anchor silently drops the queued expressions

- Where: `scripts/expr/generate.mjs:382-400` (`onBatchUpdate`), `:646-673` (`onBatchResult`), `:677-694` (`pendingBatches`).
- Scenario: the GM runs Batch for a new character (anchor + 8 expressions). OpenAI refuses the anchor (moderation) or one
  expression (`row.error`), or the handler fails permanently (`noKey`, actor gone). ai-gen settles the item as failed and
  finishes the record. `onBatchUpdate` only looks for strip, pose and depth failures, so Talking Heads says nothing. The
  workshop tile just goes from "In batch" back to "missing" (`pendingBatches` skips finished records). With the anchor
  refused, the `then` expressions (already approved and counted in the confirmed estimate) are never sent, and nothing
  tells the GM. The only trace is ai-gen's Batches window, which the GM has no reason to open. (Strip and pose
  refusals, by contrast, are stored in the flag and shown in the workshop.)
- Evidence: `onBatchUpdate` calls only `stripBatchFailures`, `poseBatchFailures` and `depthBatchFailures`. Repro
  `scratchpad\wave1\h1.mjs`: a done record with a moderation-refused anchor and a refused expression gives `[]` from all three.
- Fix direction: add an `expr`/`anchor` failure collector (like `kindBatchFailures`) and give it one notification per
  batch. For an anchor, also name the expressions that were not sent. Optionally store a per-key error on the set
  (like `vsStripGen.error`) so the tile shows "refused" and does not fall back to "missing".

## H2 (high): the workshop pre-selects items that are already in a pending batch, so one Generate click pays for them again

- Where: `scripts/expr/workshop.mjs:98-105` (`#defaultSelection`), `:657-664` (`#onSelectMissing`), `:441-476` (`#run`).
- Scenario: the GM submits a whole set as a batch and closes the workshop. A minute later they reopen it to check
  progress. The new window builds its selection from "items the set does not have". Nothing has arrived yet, so it
  selects the anchor, all 8 expressions, the strip and the pose again. The tiles say "In batch", but the boxes are
  ticked and the footer button reads "Generate ($x.xx)". One click plus the usual confirmation (which does not mention
  the pending batch) sends and pays for the whole set a second time. "Select missing" does the same. The tile Depth
  button has the same gap for keys whose depth map is already in a depth batch.
- Evidence: `pendKeys` (from `pendingBatches`) feeds only `status`, never `selected`. `#run` never checks
  `pendingBatches(this.actor.uuid)`. `this.selected = new Set()` after a submit only helps the same window instance.
- Fix direction: leave keys that are in `pendingBatches` (including `then` keys and depth items) out of the default and
  "missing" selections. In `#run`, refuse or warn in the confirmation when a job's key is already pending.

## M1 (medium): a double click on Generate (or Depth) can open two confirmations and pay twice

- Where: `scripts/expr/workshop.mjs:441-476` (`#run`), `:588-613` (`#confirmDepth` / `#depthFor`).
- Scenario: `#run` checks `this.busy` but sets it only after several awaits: `imageSize`, `#genDepthInfo` (dynamic
  imports plus a `FilePicker.browse` for the portrait's map), and the modal `DialogV2.confirm`. A second click in
  that window (hundreds of ms) starts another `#run`. The GM gets two stacked, identical modal confirmations. After
  confirming the first, the second looks like the same dialog that "did not take", and confirming it sends the run
  twice (Now: paid twice; Batch: two batches, and both anchors create a set). `#depthFor` has the same shape
  (paid sync maps).
- Evidence: line 442 `if (this.busy) return;` against line 476 `this.busy = true`, with awaits in between. Nothing
  else (button disabling or a pending-promise guard) prevents re-entry.
- Fix direction: set a synchronous in-flight flag (or keep the pending promise) at the top of `#run` / `#depthFor` and
  clear it in `finally` when the confirmation is declined.

## M2 (medium): in batch mode every picture orders its own depth batch, which fills ai-gen's 32 batch slots

- Where: `scripts/expr/generate.mjs:469` (`processResult`: `if (batchDepth && !j.deferDepth) orderDepthBatch(actor, [key], ...)`),
  `:651` and `:672` (batch handler calls without `deferDepth`). ai-gen `batch/record.mjs` `SLOTS = 32`; `evictable()`
  frees only terminal records.
- Scenario: the default prefs are pictures Batch plus depth "batch". The anchor result orders one depth batch, then each
  of the 8 expression results orders another 1-item depth batch. With the strip and pose, one character takes about
  13 records instead of the 4-5 the design describes ("one batch for the whole run" holds only for Now runs). Two or
  three characters started together, while their batches are still pending (up to 24 h), exhaust the 32 slots.
  `putBatch` then throws "Too many tracked batches". `orderDepthBatch` turns that into an error notification and the
  maps are simply not ordered. Other ai-gen batch users (sheet portraits, tiles) are blocked too. Each 1-item depth
  batch also re-uploads the same style example.
- Evidence: the code path above. `submitDepthBatch` is called with a single key per batch result.
- Fix direction: collect batch-mode depth orders per actor and per source batch: after the last item of that batch is
  ingested (from `onBatchUpdate` on "done", or a short debounce per actor), send one depth batch for all keys that
  arrived.

## M3 (medium): an expression result is cut out with the CURRENT anchor's key colour and canvas, not with the anchor it was edited from

- Where: `scripts/expr/generate.mjs:439-451` (`processResult`: `canvas = set.canvas`, `kc = set.anchor?.keyColor`),
  `:601-610` (`submitExpressions` payload has no `keyColor`/`canvas`).
- Scenario: expressions are pending in a batch (edited from a cyan anchor). Meanwhile the GM regenerates the anchor
  with the magenta key, or the portrait changed size and the new anchor brought a new canvas. When the old expression
  arrives, `chromaCutout` looks for magenta on a cyan picture and returns null, so `noKey` is thrown with
  `permanent: true` and the paid picture is discarded (only the `_raw` file stays). Because of H1 this happens silently.
  With a different canvas the picture is stretched or cropped to the new anchor's size, and the depth is then made
  from that.
- Evidence: the payload carries `anchorAt` but neither the key colour nor the canvas. `processResult` re-reads both
  from the live flag.
- Fix direction: put `keyColor` and `canvas` (of the source anchor) in the expression payload and use them in
  `processResult`. The `oldAnchor` status already covers the "made from an earlier anchor" case.

## L1 (low): the measured 2.5 price is a flat per-image figure, so large portraits are under-estimated and the $ cap can be passed

- Where: `scripts/expr/gen-plan.mjs:88-95` (`calibrated`), used by `estimateFor`, `estimateStrip` and the pose fallback.
- Scenario: `MEASURED_25` (measured at 944x1680, about 1.6 MP) replaces ai-gen's table whenever the source is "table",
  at any size. ai-gen's table (`providers/models.mjs` `scaleTokens`) raises output tokens above 2.4 MP, up to 1.9x at
  8.3 MP. Expressions are generated at the portrait's natural size (`set.canvas`), so a 2000x3000 or 1440x2560
  portrait is priced at the 1.6 MP figure. The confirmed estimate and the `overCap` check can therefore be roughly
  25-70% low for big portraits.
- Fix direction: apply the measured figure only up to the flat zone (`w*h <= 2.4 MP`), or scale it by the same factor
  as `scaleTokens`.

## L2 (low): "Depth again" can attach a map to a picture it was not made from

- Where: `scripts/expr/generate.mjs:478-490` (`regenerateDepth`).
- Scenario: the GM presses Depth (local, or paid Now; a run takes 10-60 s) on "smile" while a batch result for a new
  "smile" lands (`processResult` writes a new `keyed`/`img`). `regenerateDepth` then writes the old picture's map onto
  the new picture through `setExpressionDepth`, so the parallax is misaligned. The batch depth path has exactly this
  guard (`onDepthResult` `same()`), but this path does not.
- Fix direction: remember `it.keyed` before the run and write through `writeArt` only when it is unchanged.

## L3 (low): one strip or pose batch failure can raise up to 4 permanent error notifications, and records an error while a retry is still pending

- Where: `scripts/expr/generate.mjs:663-668` (handler: `stripFailed` / `poseFailed`, then rethrow a non-permanent error),
  `:387-394` (`onBatchUpdate` reports the same item again).
- Scenario: `processStrip` fails (for example an upload error). The handler calls `stripFailed`, which writes
  `vsStripGen.error` and shows a permanent error, then rethrows. ai-gen retries after 60 s and 180 s, and each attempt
  repeats this. After the third attempt the record finishes and `onBatchUpdate` calls `stripFailed` once more. Between
  attempts the workshop shows "failed" while the item is still being retried.
- Fix direction: mark processing errors permanent where a retry cannot help, or record and notify only from
  `onBatchUpdate` (the final verdict).

## L4 (low): the anchor batch handler has side effects that are not idempotent and can be paid twice on replay

- Where: `scripts/expr/generate.mjs:650-662` (`setTimeout(() => submitExpressions(...))`, plus `orderDepthBatch` inside
  `processResult`), `:458` (depth "now" is a paid sync call inside the handler).
- Scenario: ai-gen marks an item done only after the handler returns (`ingest.mjs` `settle` -> `markIngested`). If the
  marker cannot be written (lease taken over after `LEASE_MS` by another GM, or a reload between the handler and the
  marker), the next check runs the anchor handler again. That submits the expressions batch and the neutral depth
  batch a second time. Similarly, with pictures in Batch and depth set to "Now", a non-permanent throw after the paid
  depth call (for example `writeArt` failing) makes ai-gen retry the handler, and the depth map is paid again.
- Fix direction: write a marker on the set (for example `then` submitted for anchor `r`) before submitting, and skip
  when it is already there. Reuse an existing depth for the same `keyed` before paying.

## L5 (low): a failed save of a paid Now picture leaves the tile stuck on "Generating"

- Where: `scripts/expr/generate.mjs:534-536` (`generateNow`).
- Scenario: the provider call fails with `e.candidates` (paid, but ai-gen's save failed), and `saveCandidate` also
  throws (session lost, upload refused). The exception skips the `setProgress(..., "failed")` branch, so `progress`
  keeps "generating" for that key until a reload. The run reports the key as failed, but the tile keeps saying
  "Generating".
- Fix direction: wrap `saveCandidate` in try/catch and set "failed" before rethrowing.

## L6 (low): the chroma cutout runs synchronously on the main thread with about 70 bytes per pixel

- Where: `scripts/expr/chroma.mjs:44-180` (`chromaCutout`; the R/G/B/alpha/Y/out Float64 arrays, labels, stack and queue).
- Evidence: repro `scratchpad\wave1\chroma-mem.mjs`: 944x1680 takes 238 ms and peaks at about 144 MB RSS; 2000x3000
  takes 625 ms and peaks at about 450 MB. A portrait-sized canvas near the 8.3 MP limit would need about 0.7 GB and
  more than a second of frozen UI for each picture of a Now run (two workers), on the GM's client in the middle of a
  game.
- Fix direction: use Float32 or Uint8 where the precision allows, free intermediates early, or move the cutout to a
  worker.

## L7 (low): in the ai-gen parallax a texture that failed to load is never retried, and motion states are never pruned

- Where: `scripts/depth-aigen.mjs:157-183` (`#texture`: status "error" sticks: "no retry loop every frame"), `:78`/`:259` (`motions`).
- Scenario: one transient fetch or decode error on a picture or map (network blip over the remote host) leaves that
  look flat for the rest of the session, with no retry. `motions` keeps one entry per stage entry id forever (small).
- Fix direction: give an "error" entry a retry-after timestamp; drop `motions` for ids that are no longer in `getNodes()`.

---

## Checked and found OK

- Permissions: generation needs GM everywhere (`canGenerate`, ai-gen `assertGM`, the workshop opens for GMs only, batch
  handlers and type registration only on GM clients, `onBatchUpdate` checks GM). A player's expression change sends
  only `{id, key}`; the writer re-checks the setting and ownership (base actor and token actor) at query time and again
  when the throttled write runs, and resolves the files itself. Players cannot name paths or trigger paid calls.
  `writer.handleOpQuery` refuses non-GMs. `exprDepthStyle` is a restricted world setting.
- XSS / HTML: every interpolated value in the workshop's `_renderHTML`, strip, pose and the confirm dialogs goes
  through `escapeHTML` (labels, paths, model labels, error texts, actor names). Notifications get pre-formatted
  strings, and Foundry's `notify` runs `cleanHTML` on them (`clean` defaults to true). Tooltip texts are module i18n
  strings or `shortText`-sanitised model and quality values.
- API keys: never read or logged here. ai-gen redacts provider errors (`providers/util.mjs`) and batch record texts
  (`record.mjs sanitize`), so error texts stored in `vsStripGen.error` / `introPoseGen.error` come from redacted messages.
- Lossless chain: Now and Batch raw pictures are saved with `passthrough` and an exact name (provider bytes). The keyed
  picture is an RGB PNG and the cutout an RGBA PNG through ai-gen `encodePng`, uploaded with `optimized: true` so
  local-media-optimizer skips them. The strip band and pose cutout are lossless PNGs too. Raw files are kept for
  re-crop and history.
- Paid-picture rescue in Now mode (`saveCandidate` on `e.candidates`), and batch handler errors keep the saved file
  (ai-gen `applyExternal`, retry and "retry available").
- Flag writes: `writeArt` serialises per client, re-reads the actor fresh, and saves the whole flag with
  `ForcedReplacement`, so trimmed history really goes away. Batch depth results check that `keyed` is unchanged before
  writing (`onDepthResult`). Strip re-crop checks the raw. The workshop always edits the BASE actor (token actors are
  mapped). A deleted actor gives a permanent error that keeps the file.
- Paid depth approval: `genDepthRun` answers ai-gen's per-map question only within the approved estimate (x1.5 +
  $0.005); `submitDepthBatch` re-checks the per-map estimate before sending. A batch model without the Batch API is
  swapped to 2.5 Sunburst in both the estimate and the submit (same `genDepthForMode`).
- Cost and cap: the run estimate includes anchor, expressions, depth maps (one per picture), strip and pose, and
  `overCap` uses that total. `refsCount` matches what is sent (edit image, plus the reference sheet for a pose).
  ai-gen's own budget reservation applies to every submit, including the expressions sent after the anchor.
- File names: a fresh `rnd()` per picture, a set folder per anchor (`runSetId`), and strip/pose names
  `<slug>-<actorId>.<r>`. No realistic collision; `ifExists: "reuse"` applies only to the same exact name.
- i18n: every `MTH.Gen.*` key used by `generate.mjs` / `workshop.mjs` (static, and the dynamic Status / DepthProblem /
  Mode / DepthEngine / Strip.Ref / Key / Level / DepthStyleSource / MTH.Expr families) exists in `en.json` and
  `pl.json`, and no `MTH.Gen` key is missing in pl (`scratchpad\wave1\i18n.mjs`).
- LRU / textures: entries in use (shown, fading-to, loading, entry while waiting) are never evicted. Eviction frees the
  GL texture or revokes the blob URL. Stale loads after eviction or context loss close their bitmaps and are not
  uploaded. Context loss clears without freeing and rebuilds on restore. The preload byte budget and the GPU budget
  are enforced only for entries off screen, as designed.
- Swap timing: `xfWeights` keeps the summed alpha at 1, and `planSwap` handles revert and supersede (covered by the tests).
- Batch registration after a reload: the handler is registered on `aiImageGen.ready` (fired before ai-gen's poller
  starts) and again on `ready`. A result that arrives with Talking Heads off stays saved and retryable.
- `onBatchUpdate` reports only records finished in the last 15 minutes, once per client.

---

## Fixes (wave 1)

Fixer, 2026-11-25. Not committed. All fixes have regression tests in the new `dev/test-expr-wave1.mjs` (14 tests; it
runs generate.mjs and workshop.mjs in Node with Foundry, the canvas and ai-gen's save / batch / depth-run stubbed;
synthetic key-colour pictures go through the real chroma cutout). All TH dev tests pass (14 files) and all 40 ai-gen
dev tests pass. ai-gen was not changed. The pose prompt text is unchanged.

| Finding | Status | What changed | Test (`dev/test-expr-wave1.mjs`) |
| --- | --- | --- | --- |
| H1 | fixed | `gen-plan.mjs:181` `exprBatchFailures` (anchor + expr items, with the `then` keys a failed anchor did not send; `strip.mjs:115` `kindBatchFailures(..., {withPayload})`). `generate.mjs:434` `reportPictureFailures`, called from `onBatchUpdate` (`:451`): one warning per batch, per failure the tile status goes to `refused` / `failed` (in-memory progress, until reload). New keys `Notify.PicsBatchFailed`, `AnchorFailedPart`, `AnchorRefusedPart`, `ExprFailedPart`, `ExprRefusedPart`, `NotSentPart` (en + pl). Not done: a per-key error stored on the set (the tile falls back to "missing" after a reload). | `:175` |
| H2 | fixed | `gen-plan.mjs:133-171` `pendingKeys`, `defaultSelection`, `missingSelection`, `pendingInJobs`. `workshop.mjs:100` default selection and `:673` "Select missing" leave out keys a pending batch brings (incl. `then` keys, strip, pose). `:472` the confirmation warns about pending keys (`Confirm.Pending`; a deliberate regeneration stays possible). `:614-618` Depth (tile and "selected") skips keys whose map is in a depth batch (`DepthPending`). | `:197`, `:209` |
| M1 | fixed | `workshop.mjs:89` `inFlight`, set synchronously at the top of `#run` (`:438-440`) and `#depthFor` (`:614-622`), cleared in `finally` (also after a "no"). | `:233` |
| M2 | fixed | `generate.mjs:408-431` depth queue per source batch + actor (`queueDepth` / `flushDepth` / `flushDepthQueue`); batch pictures go through `processBatchPicture` (`:747`, `deferDepth`), the queue is flushed as ONE depth batch when that batch record finishes (`onBatchUpdate` `:455`), fallback 30 s after the last picture (`DEPTH_FLUSH_MS`). A character now takes anchor + anchor depth + expressions + expressions depth + strip + pose = 6 records, not ~13. | `:250` |
| M3 | fixed | Payload carries the source anchor's `keyColor` + `canvas` (`generate.mjs:705`, Now path `:678`); `processResult` uses them (`:525`, `:534`); old payloads fall back to the current anchor. | `:268` |
| L1 | fixed | `gen-plan.mjs:93-116`: `calibrated` scales the OUTPUT part of `MEASURED_25` (280 / 1162 tokens) by ai-gen's growth above 2.4 MP (`outputGrowth`, same numbers as `scaleTokens`); callers pass the size (`generate.mjs:597`, `:857`, `:987`). | `:286` |
| L2 | fixed | `generate.mjs:576` `regenerateDepth` writes only when `items[key].keyed` is still the one the map was made from; otherwise error code `changed`, nothing written. | `:304` |
| L3 | fixed | Batch handler no longer records / announces strip and pose processing errors (`generate.mjs:777`, `:780`): it clears the tile's progress (back to "in a batch") and rethrows for ai-gen's retry; `onBatchUpdate` reports the final verdict once. Same for expression pictures (`processBatchPicture`, non-permanent errors). | `:318` |
| L4 | fixed | (a) `processResult` returns early when the raw picture is already the anchor's / item's raw (`generate.mjs:518`): a replay uploads and orders nothing. (b) The `then` expressions go out only after `markAnchorThen` (`art.mjs:335`, new anchor field `thenAt` kept by `cleanAnchor` `:97`) wrote the marker (`generate.mjs:763`). (c) Paid sync depth maps are cached by keyed path until the flag write succeeds (`paidDepth`, `:505`): a retried handler reuses the map. | `:337` |
| L5 | fixed | `generate.mjs:630`: a failing `saveCandidate` sets the tile to "failed" before rethrowing. | `:364` |
| L6 | partial | `chroma.mjs`: channels as bytes, alpha / luma Float32, the colour work directly in the output RGBA (no `out` Float64 x3), queue N instead of 2N, the flood-fill stack freed early: ~30 bytes a pixel instead of ~90. Output bit-identical to the old implementation (hash check on three synthetic pictures). 2000x3000: peak RSS 444 MB -> 161 MB; time unchanged (~0.6 s). Not done: moving the cutout to a worker (the UI still freezes for that time). | `:375` |
| L7 | moved | Moved to the stage fixer (owner of `depth-aigen.mjs`); not touched here. | - |

### Measured cost corrections (2026-11-24/25)

- Generative depth: `depth-plan.mjs:109-131` `GEN_DEPTH_MEASURED` + `measuredDepthCost`: measured tokens (2.5 Sunburst low
  ~106 out, 2.6 Sunburst low ~447 out, prompt ~195 in) plus the references' own tokens as ai-gen plans them
  (`genEstimate`), at the mode's rates; output grows above 2.4 MP. 720x1280 batch -> $0.0067 (table said $0.0156), 2.6
  sync -> $0.0236. `generate.mjs:243` `depthPerMap` is used by the workshop figure, the batch submit check (`:346`) and,
  through `calibratedDepthEstimate` (`:254`, `:297`), the sync engine's per-map question, so the GM's approval and the
  checks compare the same figure. Applies only while ai-gen has its table guess (learned figures win).
- Intro pose 2.6 Sunburst: `pose.mjs:42-71` `POSE_MEASURED_26` (low $0.0327, medium $0.0463 at 1024x1536, 1 reference,
  sync) split into input (~576 reference + ~420 prompt tokens) and output, so a reference sheet adds its tokens and big
  sizes grow; `estimatePose` passes the reference count (`generate.mjs:988`).
- Tests: `:383`, `:405`. `dev/test-expr-depth-batch.mjs`: the "above the approval" case now uses a learned ai-gen figure
  (a table guess is replaced by the measured usage).

### Not verifiable without live Foundry

The real ai-gen batch flow (hook order of `batchUpdate` vs the last handler call, lease takeover replays), the workshop
rendering of the new warnings, and the real token counts of other portrait / reference sizes. The depth-flush relies on
ai-gen firing `aiImageGen.batchUpdate` with a terminal status after the last item is ingested (`ingest.mjs` /
`apply.mjs finishPatch`), with the 30 s debounce as a fallback.
