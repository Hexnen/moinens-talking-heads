# Wave 1 review: core bust stage (adversarial, read-only)

HEAD 8cfcdf4. Scope: module.mjs, constants, controls, state, writer, stage, speaker, voice-core / voice, depth-view,
depth-aigen, expr/swap / preload / lru (as used by the stage), expressions.mjs (player query), styles/module.css.
Method: code reading end to end, Foundry v14 client source (`users.mjs getDesignatedUser`, `client-settings.mjs set`,
`scene-controls.mjs`), ai-gen `parallax-gl.mjs` / `portrait-core.mjs` / `parallax-fx.mjs`, node tests
(test-state 17, test-speaker 12, test-voice 13, test-expr-swap 10, test-expr-lru 7: all pass), an i18n key check
script (scratchpad wave1/i18n.mjs: every literal / enumerable MTH key used by the in-scope files exists in en + pl,
en and pl have the same key set). No browser run (lane busy), so every finding below is verified by reading the code
path, not live.

Counts: High 0, Medium 3, Low 9.

---

## M1 (Medium) Built-in depth renderer has no WebGL context-loss handling: depth busts go invisible for the session

- File: `scripts/depth-view.mjs:58-79` (constructor), `:153-162` (frame), `:184` (depth-live toggle), `:105` (load guard).
- Scenario: ai-gen not active (or its import failed, `depth-aigen.mjs:64-66`), so `DepthView` draws. The context is lost
  (GPU reset, driver update, Chrome's per-page context cap with Foundry's PIXI + other WebGL views).
- Evidence: there is no `webglcontextlost` / `webglcontextrestored` listener in depth-view.mjs. Without
  `preventDefault()` on the lost event the browser never restores the context. The texture records stay
  `status: "ready"` (only new loads check `gl.isContextLost()`), so `draw()` keeps computing `layers[0][0]` truthy and
  `n.el.classList.toggle("depth-live", true)` every frame, which keeps the `<img>` at `opacity: 0`
  (module.css:66) while GL draws nothing. Result: every bust with a depth map disappears on that client until reload;
  new depth looks never load either (`texture()` returns early after `loadImage`, status stays "loading" forever).
  AigenDepthView does handle this (`depth-aigen.mjs:83-92`), the fallback does not.
- Fix direction: mirror depth-aigen: on lost `preventDefault()`, clear the LRU without freeing, remove `depth-live`
  from all nodes, stop the loop; on restored rebuild program/state and `wake()`. Make `draw()` bail while
  `gl.isContextLost()`.

## M2 (Medium) GM drag crashes in its rAF loop when another bust leaves the stage during the drag

- File: `scripts/stage.mjs:745-758` (dragTick), `:725` (slotX), `:943-944` (shownOrder), `:298-301` (exit done).
- Scenario: GM A is dragging bust P. Another bust X is taken down meanwhile (second GM, A's own "toggle selected"
  keybind, a macro, `api.hide`). Not the dragged one (that path calls `cancelDrag`, :297).
- Evidence: `render()` sees `drag.order.length !== state.order.length`, so `shownOrder` falls back to `state.order`
  but never updates `drag.order`, which still holds X. `exitMany` keeps X in `nodes` for EXIT_MS (480 ms, 0 ms with
  reduced motion), then `done()` deletes it. The next `dragTick` runs
  `others.filter((id) => slotX(nodes.get(id)) < cx)` -> `slotX(undefined)` -> `TypeError: Cannot read properties of
  undefined (reading 'el')` (also `m.order = i` at :756). The exception kills the rAF chain but `drag` stays set: the
  bust freezes lifted mid-air, `setHover` is frozen (:823), the HUD is suppressed (`!drag`, :836), right-click is
  ignored (:665) and the row click is ignored (:689) until the pointer is released (dropDrag still works and the
  reducer drops X from the order). Related: a bust ADDED during a drag is missing from `drag.order`, so the drop's
  `reorder` moves it to the end of the row (`state.mjs reorder` appends unknown ids), overriding its slot memory.
- Fix direction: in `render()` reconcile `drag.order` with the state (drop ids gone, insert new ones at their state
  index), and make dragTick skip ids without a live node.

## M3 (Medium) Reduced motion is not honoured by the depth renderers

- File: `scripts/depth-view.mjs:189-203` (idle sway, no reduced check anywhere in the file),
  `scripts/depth-aigen.mjs:261-270` (pointer-follow springs), `scripts/constants.mjs:10-14`.
- Scenario: OS "reduce motion" or the module's per-device setting is on (stage.mjs header: "cuts only").
- Evidence: DepthView always runs `tx = sin(time*0.33+ph)...` and the pointer turn, so every depth bust keeps swaying
  autonomously forever; the loop never stops while one is on stage. AigenDepthView passes reducedMotion only into
  `effectiveFx` (which turns off breath and dust, `parallax-fx.mjs:66-72`) but still feeds `pointerTarget` into
  `stepMotion` and passes `animates: true`, so the parallax tilts toward the pointer with spring overshoot whenever the
  mouse is near a bust. The DOM side (breath, nods, FLIP, rise, crossfade) is correctly cut.
- Fix direction: when `reducedMotion()` is true, DepthView uses tx = ty = 0 and AigenDepthView passes
  `pointer: null` (static parallax), and both draw one frame per change instead of a continuous loop.

## L1 (Low) Depth rAF loop keeps running while the stage is hidden, and ai-gen's view wakes on every mouse move when empty

- File: `scripts/depth-aigen.mjs:81, 203-214, 233-237`; `scripts/depth-view.mjs:153-171`; CSS `module.css:9`.
- Scenario: `hideLocal` on, or combat view "hidden" (a whole combat), with at least one depth bust staged.
- Evidence: `frame()` filters on `n.el.isConnected && glLayers(n).length`; `display:none` keeps nodes connected, so
  the loop reschedules at display rate (144-165 Hz) for the whole time. Each frame resizes the canvas to 0x0 (a
  drawing-buffer reallocation whenever it changes), reads `getBoundingClientRect` per node and, in DepthView, clears
  and walks every node. Separately, AigenDepthView's window `pointermove` calls `wake()` unconditionally, so with an
  empty stage every mouse-move frame runs `frame()` and a `gl.clear` on an already-clear canvas.
- Fix direction: skip (and do not reschedule) when the stage root has `is-hidden` / zero size; only wake on
  pointermove when some node has a GL layer; `render()` wakes the view when the stage is shown again.

## L2 (Low) A failed image probe is cached forever and leaves the bust non-interactive on that client

- File: `scripts/stage.mjs:201-223` (probe, `probing` cache), `:611` (hitTest needs alphaMap), CSS `module.css:110`.
- Scenario: the first probe of an image fails: a network blip / Cloudflare hiccup, or an http(s) image (allowed by
  `cleanPath`) from a host without CORS headers, because the probe uses `crossOrigin = "anonymous"` while the visible
  `<img>` does not.
- Evidence: the rejected decode is swallowed and the settled promise stays in `probing`, so it is never retried for
  that path in the session. No `alphaMap` entry -> `hitTest` `continue`s -> the bust never gets `is-hover`, which is the
  only thing that gives it `pointer-events`. The GM cannot right-click (HUD), click-pin or drag that bust; a player
  cannot open their expression strip. The bust itself is visible (the plain `<img>` loads fine), with the default 0.56
  aspect.
- Fix direction: delete the `probing` entry on failure (retry on next apply / swap), and fall back to a box hit test
  when no alpha map exists.

## L3 (Low) Sticky "error" textures: one failed depth load keeps a bust flat for the session

- File: `scripts/depth-aigen.mjs:157-159, 181`; `scripts/depth-view.mjs:97-99, 122`.
- Evidence: a failed load leaves a 0-byte `status: "error"` record in the LRU; `#texture` / `texture()` return null for
  it forever ("no retry loop every frame"), and `trim()` only evicts when over budget, so with a light stage it is
  never evicted. A transient fetch/decoding failure means that look is flat on that client until reload, and each
  entrance of it waits the 2.5 s race (`stage.mjs:361`), plus runPreload counts it as "busy" for up to 10 x 1.5 s.
- Fix direction: store `failedAt` and retry after a back-off (e.g. 30 s), or drop error records on the next
  `stageChanged`.

## L4 (Low) Phantom drag: the press survives window blur and beginDrag ignores the button state

- File: `scripts/stage.mjs:693-701, 718`.
- Scenario: GM presses on a bust and, while holding, Alt-Tabs away (or the OS steals the release); the `pointerup`
  never reaches the window.
- Evidence: `blur` only cancels an active `drag`, not `press`; the pointermove path does not check `ev.buttons`. Back in
  the window, the first mouse move more than 6 px away (mouse pointerId is stable) calls `beginDrag` with no button
  held: the bust follows the cursor until the next click anywhere drops it (and sends a `reorder`).
- Fix direction: clear `press` on blur and require `ev.buttons & 1` before `beginDrag`.

## L5 (Low) Writer hand-over: ops already queued on the old writer still write after a higher-ranked GM connects

- File: `scripts/writer.mjs:22-31` (applyHere), `:40-56`.
- Scenario: an Assistant GM is the writer and has ops queued (e.g. toggle-selected staging 6 tokens); a full GM
  connects and becomes the designated writer on every client at once.
- Evidence: `applyHere` checks nothing per queued op, and the new writer starts applying its own ops from its own
  `readStage()`. Both run `game.settings.set` with a whole-value replace; whichever lands second drops the other's
  change. Callers on the losing side already got a success result. The same short window exists on a GM reload.
  Narrow, but it is exactly the race the single writer exists to prevent. Callers whose `stageWriter()` view is a
  moment behind get `notWriter`, which controls.mjs surfaces as "Err.Generic".
- Fix direction: re-check `stageWriter()?.id === game.user.id` inside the chained step and forward the op
  (`writer.query`) when it changed; optionally compare `state.rev` before writing (re-read and retry when the stored rev moved).

## L6 (Low) i18n gaps: raw error codes shown to players, hard-coded stage label

- File: `scripts/stage.mjs:658`, `scripts/stage.mjs:179`.
- Evidence: `MTH.Err.Expression` is formatted with `err.message`, so a player sees e.g. "...could not be changed
  (notOwner)" / "(noWriter)" / "(noKey)". `aria-label="Talking Heads"` is a literal (pl screen readers read English).
  Everything else checked by script is localized in both languages.
- Fix direction: map codes to `MTH.Err.<code>` keys (fallback Generic); localize the aria-label.

## L7 (Low) Per-session caches that never shrink

- File: `scripts/stage.mjs:39-42, 201, 856` (headTop, aspect, alphaMap ~9 KB each, fullFrames, probing, opaqueBoxes:
  keyed by image path); `scripts/depth-aigen.mjs:260` (`motions`) and `scripts/depth-view.mjs:203` (`looks`): keyed by
  entry id.
- Evidence: entry ids are new random ids on every show (`state.mjs:404`), and the workshop writes a new path per
  generation (`gen-plan.mjs stems` with a random `r`), so a long session of staging and regenerating grows these maps
  without bound (small per item, nothing ever deletes).
- Fix direction: drop motion/look state in `exitMany`'s `done()`; cap the per-path maps (small LRU) or prune paths not
  used by any node on `stageChanged`.

## L8 (Low) Open HUD runs a 150 ms layout-thrashing timer indefinitely

- File: `scripts/stage.mjs:889-906`.
- Evidence: while the bar is open, `placeHud` re-arms itself every 150 ms and each call toggles `is-side` twice and
  reads `offsetWidth/Height` after each toggle (two forced style+layout passes) plus `getBoundingClientRect`s. A GM who
  leaves the bar open pays that forever. Harmless functionally.
- Fix direction: follow only while something moves (FLIP / focus transition / xf running), or measure the two layouts
  once per content change and only re-position on later ticks.

## L9 (Low) Escape is swallowed globally while the bar is open, even when typing elsewhere

- File: `scripts/stage.mjs:681-683` (player), `:712-713` (GM).
- Evidence: capture-phase window keydown calls `stopImmediatePropagation()` whenever `menu` is set, without checking
  the event target, so Escape inside the chat box, a sheet input or a core dialog only closes the bust bar while the bar is open
  (core never sees it). Small, but it collides with the core Escape binding (close windows / release).
- Fix direction: ignore events whose target is an editable element or inside an application window.

---

## Checked and OK

- Permissions: `stageOp` (client) and `handleOpQuery` (writer, caller identity from the server) both require a GM;
  players cannot write the world setting at all (SETTINGS_MODIFY). Player expressions: only `{id, key}` is read,
  ownership of base actor AND token actor checked on the writer, setting re-checked when the throttled write runs, a
  deleted token -> `notOwner`. Voice socket and speakAs accept GM senders only (sender id from the server).
- Reducer: absolute ops, idempotent; malformed input dropped; limits (24 entries, text/path caps, uuid shape, scheme
  allowlist rejects data:/blob:/javascript:, quote/angle chars rejected); slot memory capped at 48 with bounded keys
  (`normalizeState` re-caps on read); `rev` monotonic; the setting stays small (~tens of KB worst case).
- Single writer queue: `game.settings.set` resolves after the local Setting is updated (v14 client-settings.mjs), so
  the next queued op reads fresh state. No-GM case: GM ops reject `noWriter`, player expression requests reject
  `noWriter`, nothing is written. `getDesignatedUser` is deterministic (role, then id) across clients.
- HTML injection: names / labels / expression keys go through `textContent`; all `innerHTML` in scope is constant icon
  markup or `escapeHTML`ed (VoiceConfig); tooltips only carry localized constants.
- Hide/show ordering: slot memory chain walk with cycle guard; re-show while sinking adopts and reverses the sinking
  bust; exits are read-all-then-write (no clear() cascade); pending drop order expires on mismatch / 3 s / failure.
- Expression swap: `planSwap` tokens cancel stale loads; revert path restores opacity; preload / GPU LRUs never evict
  what a bust shows, fades to or loads (`looksInUse`), so a blob URL is never revoked under a visible `<img>`; a hidden
  tab finishes crossfades (`visibilitychange` + timeline watchdog).
- ai-gen depth view context loss: preventDefault, textures cleared without freeing, `depth-live` removed (flat
  fallback), stale in-flight loads detected by renderer identity, rebuilt on restore.
- Listeners: `mount()` is guarded by `root.isConnected`, so window listeners, hooks and the depth view are created
  once; exited nodes cancel breathing and talk timers; the voice config dialog removes its hook on close; voice
  keepalive / stale timers bounded.
- Keybindings: all registered with `editable: []` (no default keys), so no clash with core; GM-only ones `restricted`.
- Scene change clear: only the writer acts, once per activation.
- Reduced motion on the DOM side: no breath/nods/FLIP/rise, crossfades become cuts, CSS transitions off, live switch
  handled (`onReducedChange`). (Depth side: see M3.)

---

## Fixes (wave 1)

Stage fixer, 2026-11-25. Not committed. Tests: new `dev/test-stage-wave1.mjs` (15 tests); all TH dev tests and all ai-gen dev
tests are green. Lane 1 was used live as GM `claude`, from a headed Chrome on the 165 Hz screen with
`framePacing=display` (reset to `even` afterwards). Perf numbers: dev/reviews/wave1-perf.md, section "Stage fixes".

| # | Status | What changed | Test |
|---|---|---|---|
| M1 | fixed | `depth-view.mjs`: program setup moved to `#initGl`. On `webglcontextlost`: `preventDefault`, `lost`, the LRU cleared without freeing, `depth-live` removed, loop stopped. `texture()` starts nothing while lost, and `draw` / `frame` bail. On restore: rebuild + `wake`. | test-stage-wave1 "DepthView: context loss" |
| M2 | fixed | `stage.mjs reconcileOrder()`: during a drag, `shownOrder` reconciles `drag.order` and `drag.start` with the state (ids that left are dropped, new ones go to their state index). `dragTick` only reads standing busts, and moving the dragged id keeps the places of ids still waiting to enter. | reconcileOrder |
| M3 | fixed | Reduced motion: DepthView has no sway and no pointer turn and snaps the dim. AigenDepthView skips `stepMotion` (static parallax, light at its amount), gets no pointer wakes and draws one frame per change (no loop) in both renderers. | DepthView reduced / AigenDepthView reduced; live: 0 draws/s with reduced on, 165/s after |
| L1 | fixed | `frame()` stops on a hidden stage (`is-hidden`); `render()` wakes it. The ai-gen pointermove wakes only while a depth bust was drawn in the last frame (`active`). | tests + live: hideLocal 0 draws/s, 166/s once shown; empty stage + pointer 990 -> 0 depth frames / 6 s |
| L2 | fixed | A failed probe is removed from `probing` (retried on the next apply / swap). `hitTest` falls back to the box (edgeFade > 0.25) when no alpha map exists. | (DOM; `prunable`/`alphaFacts` pure parts tested) |
| L3 | fixed | Both renderers store `failedAt` and retry an error record after `RETRY_MS` (30 s, constants.mjs `retryDue`). New `failed(look)`: `runPreload` no longer counts such looks as busy. | retryDue, DepthView / Aigen retry |
| L4 | fixed | `blur` clears `press`; a pointermove without the primary button (`buttons & 1`) ends the press before `beginDrag`. | not testable in node (window events); code read |
| L5 | fixed | `writer.applyHere` re-checks the writer inside the queued step and forwards the op to the new writer (`query`). `stageOp` retries once when the writer it asked answers `notWriter`. | writer hand-over test |
| L6 | fixed | Expression errors show `MTH.Err.Code.<code>` (fallback `.other`), never the raw code. The aria-label is `MTH.Stage.Label`. 10 keys added in en + pl. | errKey + key presence |
| L7 | fixed | Per-path maps (probing, aspect, alphaMap, headTop, fullFrames, opaqueBoxes) above 64 paths drop every path no bust uses (`prunable`, on every render). Depth `motions` / `looks` are pruned in `frame()` for ids no longer on stage (also expressions-review L7: depth-aigen). | prunable, pruning tests |
| L8 | fixed | `placeHud` measures the two layouts only when the bar's content changes (cached by key), and follows every 150 ms only for 1.2 s after something that may move the bust (`syncHud`, `layout`). An open bar costs nothing at rest. | not in node; code read |
| L9 | fixed | `escapeElsewhere()`: Escape in inputs / textarea / select / contenteditable / `.application` / `.app` / `dialog` is no longer swallowed by the bar. | escapeElsewhere |

Perf items (wave1-perf.md) in these files:
- **P1 probe.** `decodeAlpha`: the bytes come through `fetchInto` (shared preload cache), with a direct fetch if it failed. The size
  comes from the PNG/WebP/GIF header (`imageSize`; JPEG and EXIF files get a full off-thread decode). One
  `createImageBitmap(blob, {resize to 128 px, "low"})` follows. There is no `HTMLImageElement` decode on the main thread any more.
  - Visual side effect, measured on 30 pictures in the world: the downscale filter differs from the old canvas path, so for 6 of
    30 the first opaque row (name tag) moves by 1 of 128 rows (<= 0.8 % of the bust height). Cutout / full-frame detection
    matched for all 30.
- **P3 forced layout.** `PostLayoutTicker` (depth-view.mjs): the rAF only resizes a 1 px sentinel, and the draw runs in its
  ResizeObserver callback after the browser's own layout in the same frame. The rects are the same `getBoundingClientRect`
  values, so placement is identical, with no lag. A missed callback is drawn by the next request.
- **Item 6.**
  - The empty-stage pointer wakes are gone (L1).
  - Head drop-shadow off on `depth-live` busts (`:not(.is-xf)`); the name tag gets the same filter variants itself. Live:
    head filter `none`, name `drop-shadow(0 8px 18px .6)` on the focus.
  - Mixed crossfades get `is-xf` (filter back at once, no 600 ms transition).
  - Cold-show arrivals are batched in one rAF (`flushArrivals`: one snapshot + layout + FLIP). Busts that arrive together rise
    with the normal 70 ms stagger instead of separately.
- **P6 ai-gen getParameter.** `parallax-gl.mjs` caches `MAX_TEXTURE_SIZE` and the anisotropy extension + limit per renderer
  (not when the context is lost). Test: moinens-ai-gen `dev/test-parallax-gl-params.mjs`, 3 tests.

Not verified live: context loss/restore (forced loss not triggered), drag during another bust's exit, phantom drag after
Alt-Tab, writer hand-over between two GMs, player error texts, HUD follow timing, Escape in a sheet, the DepthView
fallback renderer (ai-gen was active; it is covered by node tests only), and GPU cost of the removed head filters (no
util x clock A/B taken).
