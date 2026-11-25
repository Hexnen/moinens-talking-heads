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
