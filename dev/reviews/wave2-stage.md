# Wave 2 review: core bust stage (adversarial, read-only)

HEAD 772cff7 (tag wave1-done). Scope: scripts/module.mjs, constants, controls, state, writer, stage, speaker, voice-core,
voice, depth-view, depth-aigen, styles/module.css, and moinens-ai-gen scripts/parallax/* (parallax-gl, parallax-load,
portrait-core / parallax-fx as used by depth-aigen; portrait.mjs and token-parallax.mjs only skimmed for listener / rAF /
worker lifetimes).

Method: code reading end to end, Foundry v14 client source (`users.mjs #handleUserQuery`, `user.mjs #query`,
`scene-controls.mjs` render options, `game.hbs`), the old probe in 8cfcdf4 for regressions, node dev tests (test-state 17,
test-speaker 12, test-voice 13, test-stage-wave1 15, test-expr-swap 10, test-expr-lru 7: all pass), an i18n key script
(every MTH key built from codes / statuses / views / keys in the scope exists in en and pl, same key sets), and one node repro
with mocked Foundry globals: `scratchpad/wave2/voice-handover.mjs` (full path:
C:\Users\santa\AppData\Local\Temp\claude\48dc353776a1781e\157e03a1-c212-4488-af5f-a72ab212e5d0\scratchpad\wave2\voice-handover.mjs).
No browser or Foundry run. Findings say which are reproduced and which come from reading the code path.

Counts: High 0, Medium 3, Low 5.

---

## W2-M1 (Medium) Reduced motion: an expression swap never redraws the depth canvas (the bust vanishes, or shows the old look)

- File: `scripts/stage.mjs:526` (reduced / hidden branch of `swapLook`), `:589-607` (`commitLook`, no `depth.wake()`),
  `scripts/depth-view.mjs:223` and `scripts/depth-aigen.mjs:229` (no loop with reduced motion, wave-1 M3 fix).
- Scenario: reduced motion is on (OS setting or the module's per-device setting), a depth bust is on stage, and the GM
  (or the player) switches its expression. The textures of the new look are already on the GPU (it was shown earlier in the
  session: the 128 MB LRU keeps it), or the GPU load finishes before `probe` / `im.decode()`.
- Evidence: since M3, with reduced motion the depth view draws one frame per `wake()` and has no loop.
  `swapLook` with reduced motion calls `commitLook` directly (no crossfade, so no `endXf`, which is the only swap path that
  wakes). `commitLook` sets `n.look = want`, swaps `n.img`, runs `syncDepthClass` and adds `depth-live`, calls
  `depth.trim()`, and fires the `look` hook. Nothing in it calls `depth.wake()`. It calls `layout()` (which wakes) only
  when the aspect changed, and expressions of one set share the aspect. The texture-load wake helps only when that load is
  the last of the three awaited promises: then the swap continues in the same microtask checkpoint, before the rAF. When the
  textures were already ready, `depth.preload()` resolves at once and `im.decode()` finishes in a later task with no wake
  after it. The DepthView pointer never wakes, and AigenDepthView skips the pointer wake with reduced motion. Results until
  some unrelated wake (a render, a focus change):
  - flat -> depth: `depth-live` hides the new `<img>`, and the canvas never drew this bust, so the bust disappears;
  - depth -> depth: the canvas keeps drawing the OLD expression;
  - depth -> flat: the new flat `<img>` shows and the old parallax drawing stays on the canvas above it, so two pictures
    are drawn on top of each other.
- Not run live. The full code path was read, and no other `wake()` caller exists (grep: stage.mjs lines 151, 171, 364, 402,
  430, 559, 586, 887 only).
- Fix direction: call `depth?.wake()` at the end of `commitLook`. That covers the reduced, hidden-tab and crossfade-end
  paths alike.

## W2-M2 (Medium) Voice: a GM who loses the writer role keeps re-broadcasting the last speaker list every 5 s, forever

- File: `scripts/voice.mjs:223-244` (`recompute` returns early for a non-writer, `send` re-arms `out.keepalive` without
  checking the role), `:100-114` (`closeSocket` / `lostBot`), `:301-311` (`onUserConnected`), `:265-270` (receivers accept
  any GM).
- Scenario: GM A is the stage writer with the Discord bridge on, and a player is talking. A higher-ranked GM B connects
  (for example, the Assistant GM ran the session and the full GM logs in), so B becomes the designated writer on every client.
- Evidence (reproduced, `voice-handover.mjs`, 50x faster timers): before the hand-over A broadcasts `["e1"]`. After
  `userConnected(B)`, A's `syncConnection` closes the socket, and `lostBot` -> `recompute` returns at `if (!amWriter())`
  without touching `out.keepalive` / `out.timer` / `out.ids`. A's pending keepalive then calls `send()`, which emits the
  stale list and re-arms itself whenever the list is non-empty. Output: "after hand-over (A is no longer writer, ~50 s
  module time): 9 broadcasts from A: ["e1"] x9". Every client applies it: `onSocket` only checks `sender.isGM`, and the
  15 s stale timer is reset each time. The voice focus stays on that entry, and the bust nods forever (`talk(n, Infinity)`).
  If B is also bridged, the two lists alternate on every client. The loop only ends when A reloads or becomes writer again.
  Wave 1 listed "voice keepalive / stale timers bounded". They are not bounded in this case.
- Fix direction: when this client is not the writer, `recompute` (or `syncConnection`) clears `out.keepalive` /
  `out.timer`, sets `out.ids = []` and sends one empty list if the old list was non-empty. `send()` also returns early when
  `!amWriter()`. On receivers, accept `t: "voice"` only from `stageWriter()`.

## W2-M3 (Medium) Probe regression: SVG pictures (Foundry's default `icons/svg/mystery-man.svg`) can no longer be probed

- File: `scripts/stage.mjs:246-265` (`decodeAlpha`), `:206-227` (`imageSize`), `:439-441` (`apply` waits for the probe),
  `:161` (layout uses the default aspect 0.56), `scripts/module.mjs:128` (entries without an expression set use `actor.img`).
- Scenario: the GM stages an actor without art or expressions. Its `actor.img` is the core default `icons/svg/mystery-man.svg`
  (512x512) or any SVG token art.
- Evidence: `imageSize` returns null for SVG, so the probe calls `createImageBitmap(blob)` on an `image/svg+xml` blob.
  Chromium does not decode SVG blobs in `createImageBitmap` (it rejects with "The source image could not be decoded",
  long-standing crbug 606317; the spec only requires raster formats for a Blob source). The old probe (8cfcdf4: `new Image()`
  + `decode()` + `drawImage`) handled SVG with intrinsic size. Now the probe throws, which is swallowed (console.debug).
  - `aspect` stays unset, so `layout()` gives the bust 0.56 of its height in width. The square picture is
    `object-fit: contain`-ed into it at about 56 % size.
  - `headTop` stays 0, so the name tag sits at the top of the empty box, far above the drawing.
  - No `alphaMap`, so the hit test falls back to the box (as intended by L2).
  - Each new show of that picture fetches and fails again.
- Not run in a browser. The Chromium behaviour is known, but it was not re-checked on this machine.
- Fix direction: when the blob type is `image/svg+xml` (or the bitmap decode throws), fall back to an `HTMLImageElement`
  decode (`img.decode()` then `createImageBitmap(img, {resize...})`). SVG decode is cheap, so the P1 hitch does not
  come back.

## W2-L1 (Low) A bust taken down while it is voice-talking leaks its whole DOM subtree, and a bust that enters while its player talks never nods

- File: `scripts/stage.mjs:377-382` (`done`: cancels `breathAnim`, not `n.talk`), `:641-650` (`talk(n, Infinity)`
  sets `n.talk.onfinish`), `:692-698` (`onVoice` only walks `nodes`), `:642` (`talk` refuses non-live nodes).
- Evidence:
  - (a) Voice talk is an `iterations: Infinity` WAAPI animation with an `onfinish` handler. If the voice list does not change
    during the 480 ms exit, `done()` removes the node from `nodes` without cancelling it, and later `onVoice` calls never see
    it again. In Blink, an unfinished Animation with a `finish` listener has pending activity
    (`Animation::HasPendingActivity`), so it is never collected. It keeps the detached `.mth-speak` and therefore the whole
    bust (`<img>`, possibly a blob URL already revoked) alive for the session, one per such exit. `breathAnim` is cancelled
    in `done()` for this very reason. `talk` is not.
  - (b) Entry ids are new on every show, so the writer re-broadcasts the voice list when the bust is staged, and `onVoice`
    runs. The new node is usually still `waiting` for its probe / textures (more than the 100 ms send throttle on a cold
    picture), so `talk()` refuses it (`!live(n)`), and nothing retries once it arrives: no nods until the speaker list
    changes.
- (a) comes from reading the code and recalled Blink source. It was not measured with a heap snapshot.
- Fix direction: `done()` also does `n.talk?.cancel()`. `flushArrivals` starts `talk(n, Infinity)` for entering nodes whose
  id is in `voiceIds`.

## W2-L2 (Low) The bar's cached sizes are measured at the bar's previous position, so they are shrunk near the right edge and no longer self-correct (L8 regression)

- File: `scripts/stage.mjs:1012-1036` (`placeHud`: measures `offsetWidth/Height` with the old `left` still applied),
  `module.css:126-161` (absolute, `display:flex; flex-wrap: wrap; max-width: 360px`).
- Evidence: the HUD is absolutely positioned with `left` set and `right: auto`, so its width is shrink-to-fit against the
  containing block width minus `left`. When the last placement put it within 360 px of the stage's right edge (beside a bust
  on the right half: common), the next measurement of the row layout (`wt`, `ht`) is narrower and taller than the real bar.
  `hudSizes = null` on close, so the next open measures again at that stale `left`. Since L8 the result is cached until the
  content key changes. The default expression sets share labels, so the key often does not change. The "above" placement
  (combat thumbnails) then centres with a wrong `wt` and lifts by a wrong `ht`. The old code re-measured every 150 ms at the
  new position, so it corrected itself after one tick. The cached version does not.
- Not run live. This follows from the CSS rules.
- Fix direction: before measuring, set `hud.style.left = "0px"` (and top) and restore it after, or measure on an off-screen clone.

## W2-L3 (Low) A failed expression change leaves the wrong button lit in the strip

- File: `scripts/stage.mjs:762-770` (the `active` class is set before `await api.setExpression`, and not reverted in
  `catch`), `:1044-1046` (`stripFor` key = entry | actor | emotion).
- Evidence: on rejection (noWriter / notOwner / timeout) the state does not change, so the strip key stays the same and
  `syncExprStrip` does not rebuild the strip. The clicked expression stays highlighted next to the error toast while the bust
  still shows the old one, until the bar is reopened.
- Fix direction: in `catch`, set `stripFor = null` and call `syncHud()` (rebuild from `listExpressions`), or restore the
  previous `active` button.

## W2-L4 (Low) The GM's dropped order snaps back and forth when any other stage change lands before the reorder write

- File: `scripts/stage.mjs:1091-1095` (`shownOrder`: `pendingOrder` is dropped when the entry count differs).
- Scenario: GM drops a new order, and within the write latency (another GM's hide / show, a keybind, a macro, a player's
  expression write) a stage change with a different entry count arrives first.
- Evidence: `same` is false, so `pendingOrder = null` and the row glides back to the old state order. Then the reorder write
  lands and the row glides to the new order. The drag path got `reconcileOrder` (M2). The pending path did not, and an
  expression write (same count) keeps it, so only a show or hide triggers this.
- Fix direction: reconcile `pendingOrder.order` with `reconcileOrder(pendingOrder.order, state.order)` instead of dropping it
  on a count mismatch.

## W2-L5 (Low, perf) The fallback DepthView still decodes every depth picture synchronously on the main thread (P1 did not reach it)

- File: `scripts/depth-view.mjs:82` (`loadImage` = `new Image()`), `:169` (`texImage2D(..., HTMLImageElement)`),
  `:200-204` (`normalise`: `drawImage` of the map and of a SECOND `new Image()` of the cutout).
- Evidence: per depth look, the colour picture is decoded twice (once by `texImage2D`, once by `normalise`'s new
  `Image`), and the map once. All are synchronous decodes in the frame that uploads, which is the 13-21 ms kind of work
  wave-1 P1 moved off-thread for the probe and that AigenDepthView avoids (`loadPortrait` uses `createImageBitmap`). This only
  matters when ai-gen is inactive (fallback renderer), which wave 1 did not measure either.
- Fix direction: `fetch(urlFor(src))` -> `createImageBitmap(blob, {premultiplyAlpha, colorSpaceConversion})` for both
  textures, and reuse the colour bitmap in `normalise` (downscaled with `resize*`).

---

## Wave-1 fixes attacked and found OK

- **M1 DepthView context loss / restore.** `preventDefault`, loop stopped, ticker cancelled, LRU cleared without freeing,
  `depth-live` removed. `texture()` creates nothing while lost, so `preload()` resolves at once. In-flight loads stop on
  `peek !== rec`. A load that is already normalising when the context is lost finishes as an orphan record (harmless).
  On restore: `#initGl` rebuilds program and state, the LRU is cleared again, then `wake()`. A failed restore leaves `lost`
  set (flat), and the next restore event retries. AigenDepthView: a new renderer per restore. `stale()` compares the
  renderer identity. `#free` skips non-ready / lost. The FBO and VAO are rebuilt. A restore whose composite program fails
  after the renderer was created leaves stale GL objects, but only if the context is lost again at once (not reported).
- **M2 reconcileOrder.** Pure and correct for removals and insertions. `dragTick` only reads ids with a live node.
  `drag.start` is reconciled too, so cancel and "unchanged" compare the same lists. A dragged bust that leaves still
  cancels the drag.
- **M3 reduced-motion static draw.** No sway, pointer or springs. The dim snaps, and AigenDepthView does no pointer wakes.
  Every wake source checked: layout / FLIP / enter / exit / revive / focus / drag / loads / restore / visibility. The only
  missing one is the swap commit, W2-M1.
- **L1 loop stop when hidden.** `frame()` stops on `is-hidden` / `document.hidden` and cancels the ticker. `render()`
  wakes (via `layout`). The first frame after showing draws before the first paint: the wake rAF is requested in the same
  task as the class change, and the RO draw runs in that rendering update. So no stale canvas frame of busts that left
  while hidden. With depth busts present and the stage hidden, AigenDepthView still schedules one empty rAF per pointermove
  (`active` is not reset on the hidden path). That is negligible.
- **P3 PostLayoutTicker.** One request per rAF (`raf` guard). The sentinel is laid out (`visibility: hidden`,
  `contain: strict`, inline width 1/2 px), so every request gets an RO callback in the same rendering update. A pending
  draw left over after a hidden period is flushed against disconnected or zero rects and skipped (`w < 2`). `draw()` never
  resizes an observed element, so there is no RO loop error. No RO or rAF loop runs without depth nodes.
- **P1 probe.** The header parsers for PNG (IHDR, eXIf scan bounded to the first 4 KB, no infinite loop on huge chunk
  lengths), WebP VP8X / VP8L / VP8 and GIF were checked byte offset by byte offset. Each yields exactly one decode,
  off-thread (raster). The blob URL fetch starts synchronously, so a later revoke is safe. If the preload failed, a direct
  fetch is made. A failed probe is forgotten (L2). Regression: SVG, see W2-M3.
- **L3 texture retry after 30 s.** `retryDue` -> `delete` -> `onEvict` (no texture to free on error records) -> new
  load. `failed()` keeps `runPreload` from waiting. A permanently broken map keeps the depth loop running (empty draws) by
  design. One warning per 30 s.
- **L4 phantom drag.** `blur` clears `press`. A move without the primary button ends the press. The active drag still
  ends on window pointerup / pointercancel / blur / Escape.
- **L5 writer forwarding.** The re-check inside the queued step forwards to the new writer. The receiving `handleOpQuery`
  sees a GM caller (the old writer), so player expression ops keep working. Views that differ cannot ping-pong:
  `handleOpQuery` throws `notWriter` instead of forwarding. `stageOp` retries once only toward a different writer. Remote
  errors arrive as `Error(reason)` with the bare code (Foundry `#handleUserQuery` sends `e.message`), so `errKey` maps them.
- **L6 i18n.** All `MTH.Err.Code.*`, `MTH.Stage.Label`, voice status / error / discord, view, head, keys and tools keys
  exist in en and pl.
- **L7 caches capped at 64.** Only paths no bust shows / fades to / loads / waits for are dropped. An in-flight probe of a
  dropped path re-inserts orphan entries that are pruned later (harmless). Depth `looks` / `motions` are pruned in `frame()`.
- **L8 bar follow 1.2 s.** It stops by itself. Re-armed by open, `syncHud`, `layout` (FLIP, focus, swap re-layout,
  arrivals, resize). The longest motion is the 820 ms rise. The measuring cache has a flaw: W2-L2.
- **L9 Escape.** Not swallowed in inputs, textarea, select, contenteditable or application windows (`#interface` has no
  `.app` class, checked in `game.hbs`). With a drag active, Escape always cancels it.
- **Head drop-shadow moved to the name tag.** Specificity: `.depth-live:not(.is-xf)` (1,3,0) beats `.has-focus .mth-head`
  (1,2,0) and `.is-dragging` (1,2,0), and it comes after `.is-focus` (1,3,0), so the filter is none on every depth-live
  bust. The name tag variants cover focus, dim and drag. Adding `depth-live` snaps (its transition list has no `filter`).
  Removing it outside `is-xf` fades the shadow in over 600 ms. That only happens on context loss, and with reduced motion
  transitions are off. Not reported.

## Also checked and OK (missed areas)

- Scene controls `render({reset: true})` only re-prepares the tool list. The active control and tool stay (v14
  `scene-controls.mjs:277`), so a hideLocal / view / voice change does not kick the user off their layer.
  `syncControls` -> `renderSceneControls` -> `measure` -> `syncControls` ends at the equal key (no loop).
- Focus timers (`refreshFocus` / `ChatFocus.nextChangeAt`): no tight loop. Past timestamps from `seedFromLog` decay
  correctly.
- Hook order: module's `createChatMessage` runs before the stage's, and the stage still starts the line (`talk`) after the
  focus switch.
- Injection: names, labels and expression keys go through `textContent`. The bar and token HUD use constant `innerHTML`. The voice
  dialog escapes everything (avatar https-only, escaped). CSS custom properties get numbers only. `cleanPath` refuses
  quotes, angle brackets and non-http schemes.
- ai-gen `parallax-load`: worker idle termination waits for pending jobs. A copy is sent until the worker answered once,
  and a failed worker falls back for every job in flight. `loadPortrait` closes intermediate bitmaps. `parallax-gl`:
  `MAX_TEXTURE_SIZE` / anisotropy are cached per renderer and not kept while lost. Pass 1 binds the picture to unit 0
  before drawing, so there is no feedback loop with the FBO texture left on unit 0 by the composite. `portrait.mjs`
  restores from the kept bitmaps, and its loop stops when no view is busy.
- Two GMs / no GM / reconnect: every write goes through the queue. No GM means `noWriter`, nothing is written, and players
  see the localized error. Ops are absolute, so duplicates after a retry are harmless. A forwarded op is serialised behind
  the old writer's queue (the caller may time out at 8 s while the op still lands, which is acceptable for absolute ops).

---

## Fixes

Fixed in the working tree, not committed. Files: `scripts/stage.mjs`, `scripts/voice.mjs`, `scripts/depth-view.mjs`, new
tests `dev/test-stage-wave2.mjs` (12) and `dev/test-voice-handover.mjs` (4). No lang keys were needed (no new user-facing
text). Line endings kept as they were (LF). Existing node tests still pass: test-state 17, test-speaker 12, test-voice 13,
test-stage-wave1 15, test-expr-swap 10, test-expr-lru 7, test-spectacle 48, test-spectacle-player 12, test-spectacle-perf 11.
Mutation check: removing each stage fix one at a time (M1, L1a, L1b, L2, L3, and putting back the old count check for L4)
makes its own test fail. The M2 test fails on the old voice.mjs (2 of 4 tests). No browser or Foundry run.

- **W2-M1 (fixed).** `commitLook` ends with `depth?.wake()`, so a cut (reduced motion, hidden tab) and the end of a crossfade
  both get a depth frame of the new look. Test: a reduced-motion style commit with the same aspect (no relayout) wakes the
  view. Not verified live: the redraw of the three cases (flat -> depth, depth -> depth, depth -> flat) on a real canvas.
- **W2-M2 (fixed).** `voice.mjs`: a new `stopBroadcast()` runs when `recompute()` or `send()` sees that this client is not
  the writer. It clears the pending send and the keepalive. If a list was still being sent, it sends ONE empty list and
  clears its own copy. Receivers (`onSocket`) take a voice list only from `stageWriter()`. The one exception is an empty
  list from the sender whose list they show now, so the old writer can close its list. Test `dev/test-voice-handover.mjs`
  uses a fake clock and the reviewer's scenario. After B connects, A sends exactly `[]` once and then nothing for 60 s,
  and no timer stays armed. Receivers ignore A's list, apply B's, ignore A's attempt to clear B's list, and never take a
  player's list. When B leaves, A reconnects and broadcasts again. Not verified live: two real GM clients with the bot.
- **W2-M3 (fixed).** `decodeAlpha` now calls `alphaCopy(blob, src)`. Raster pictures keep the off-thread path (header
  size, then `createImageBitmap` with resize). An SVG never reaches `createImageBitmap`. It is detected by its MIME type,
  a `.svg` / `.svgz` name, or markup in the first bytes. It goes to an `<img>` path instead: object URL, `img.decode()`,
  then a 128 px `drawImage` on an OffscreenCanvas. That path also catches any `createImageBitmap` failure. An SVG blob
  without a MIME type is re-wrapped as `image/svg+xml`, because a blob URL with no type does not load as SVG. An SVG with
  no intrinsic size still fails the probe as before: default aspect, retried later. Tests: `isSvg` cases; the mystery-man
  SVG with no MIME type gives aspect 1 and a 128x128 alpha copy, with no `createImageBitmap` call; a PNG stays off-thread
  (no `<img>`); a PNG whose `createImageBitmap` rejects falls back to `<img>`. Not verified live: Chromium's real
  `img.decode()` / `drawImage` of `icons/svg/mystery-man.svg`, and the name tag and width that follow from it.
- **W2-L1 (fixed).** (a) The exit's `done` is now the module function `retire(n)`, which also cancels `n.talk` and resets
  `talkUntil`. (b) `flushArrivals` starts `talk(n, Infinity)` for entering busts whose id is in `voiceIds`. Tests: a
  retired talking bust has its talk cancelled and leaves the node map. A waiting bust that was refused a talk starts
  nodding when it arrives, and one that is not listed does not. Not verified live: the heap retention itself (no heap
  snapshot was taken).
- **W2-L2 (fixed).** New `measureHud(hud)` sets `left` / `top` to 0 before measuring both layouts and restores them
  afterwards. `placeHud` caches its result per content key as before. Test: a fake shrink-to-fit bar at `left: 700px` in
  an 800 px block measures as the full 360 px row, one row high, and keeps its position. Not verified live: the real CSS
  layout of the bar near the right edge.
- **W2-L3 (fixed).** New `pickExpression(strip, b, run)` lights the clicked button. If the change fails, it lights the
  previously lit button again, sets `stripFor = null` (the `syncHud()` after the handler rebuilds the strip from
  `listExpressions`) and rethrows, so the toast still shows. Test: a rejection lights the old button again, clears the
  key and rethrows; a success keeps the new button lit.
- **W2-L4 (fixed).** `shownOrder` no longer drops `pendingOrder` when the entry count differs. New pure
  `pendingShown(pending, stateOrder)` reconciles it with `reconcileOrder`. It returns null once the state's relative order
  of the dropped ids matches the dropped arrangement, which means the write landed. It also handles a bust added at
  index 0, where `reorder` puts unknown ids at the end. The 3 s expiry stays. Tests: show / hide before the write keeps the
  arrangement, a landed write releases it, and an expired one is dropped. Not verified live: the glide during the write
  latency.
- **W2-L5 (fixed).** `depth-view.mjs` has a new `decodePicture(url, {colour})` that uses `fetch` and then
  `createImageBitmap(blob)`, off the main thread. A colour picture is decoded premultiplied with the browser's colour
  conversion, like the old `<img>` upload: `texImage2D` ignores the `UNPACK_*` flags for an ImageBitmap. A depth map is
  decoded straight with `colorSpaceConversion: "none"`. This is a small deliberate change: the old `<img>` path let the
  browser colour-convert map data that carries an ICC profile. If the blob cannot be decoded this way, the code falls
  back to an `<img>`, whose upload still follows the `pixelStorei` flags. The colour picture is decoded once. A
  ref-counted lease (`#lease`, `this.decoding`) is taken before the first await, so the colour texture and the normalise
  step of its depth map share it, and it is closed after its last user. `normalise(depthIm, cutIm)` scales both pictures
  to 256 px with `createImageBitmap(bitmap, {resize})` before the small `drawImage`, so the full picture is not decoded
  again. Tests: decode options; the `<img>` fallback; HTTP 404 rejects. One `preload` of a look gives one fetch and one
  decode per file, two in total (the old path decoded the colour picture twice), and no `<img>`. Both uploads are
  ImageBitmaps, normalise draws only scaled-down copies, the full bitmaps are closed once, and the depth range and size
  are set. Not verified live: the frame time of the fallback renderer in Chromium (it only runs with ai-gen inactive),
  and that the premultiplied bitmap upload looks the same as before at the alpha edge.
