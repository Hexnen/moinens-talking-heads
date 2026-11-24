# Ginzzzu's Portraits & NPC Dock (Oxy949/ginzzzu-portraits): engineering notes

Repo state: single squashed commit `8d1fafb`, manifest `compatibility 12–14`, `socket: true`, no build step. All file:line refs are to that checkout. Everything below comes from reading the source. Nothing was run.

## File map

- `module.json`: esmodule `scripts/entry.js`, 4 stylesheets, en/ru.
- `scripts/entry.js`: imports settings, keybindings and every feature, in that order.
- `scripts/settings.js` (1298): ~60 settings, one settings menu (ignored NPC folders, AppV2 with a V1 fallback), and DOM regrouping of the settings sheet into headed sections.
- `scripts/keybindings.js`: 4 modifier-only keybindings, plus its own keydown/keyup tracking of pressed `code`s.
- `scripts/core/constants.js`: MODULE_ID, flag paths, and the EMOTION_COLORS / EMOTION_MOTIONS / EMOTIONS presets.
- `scripts/core/portraitPresentation.js`: image source chain and display-name resolution.
- `scripts/core/portraitHeights.js`, `portraitRowFit.js`, `portraitOffsets.js`: pure layout math (unit-tested).
- `scripts/core/portraitTransformPivot.js`: math to keep the grab point fixed while scaling or rotating.
- `scripts/core/portraitNameLayout.js`: name badges, measuring every badge before writing any style.
- `scripts/core/virtualDockGrid.js`, `dockWheel.js`, `foundryFolderSort.js`, `dom.js`: helpers for the GM dock.
- `scripts/features/portraits.js` (4245): the whole HUD in one IIFE. Layer, layout, FLIP, drag, focus, flip, tone, blur, breathing, emotion image cross-fade, sockets, hooks, API.
- `scripts/features/portraits-emotions.js`: per-portrait emotion toolbar and the emo-* classes.
- `scripts/features/custom-emotions.js`: CRUD/validation API for the custom emotions array.
- `scripts/features/portrait-config.js`: the GM's per-actor config Dialog (V1 `Dialog` + Handlebars).
- `scripts/features/npcDock.js` (1151): GM-only bottom dock of PC/NPC cards with a mini-dock of active portraits.
- `scripts/features/tokenArtSync.js`: optional sync of linked tokens' `texture.src` to the current portrait art.
- `scripts/features/tokenHudPortraitToggle.js`: GM token-HUD button.
- `scripts/features/playerPortraitToolbarToggle.js`: player button that toggles their own linked character.
- `scripts/features/uiLayoutState.js`: body classes that mirror sidebar/chat state (MutationObserver), used to position the buttons.
- `scripts/features/systems/*`: dnd5e/pf2e/daggerheart group actors as dock sources.
- `styles/portraits.css`, `emotions.css`, `npc-dock.css`, `portrait-config.css`, and 3 templates `templates/*.hbs`.
- `tests/*.test.mjs`: node:test suites for the pure math and lifecycle races. `tests/fixtures/dock-grid.html` is a stress page with 5000 NPCs.

## Data model

**Actor flags** (`flags.ginzzzu-portraits.*`, constants.js:6-18):

| key | shape / default | meaning |
|---|---|---|
| `portraitShown` | bool | **the show/hide state itself**; world-global, not per scene |
| `displayName` | string \| null | overrides the name on the badge |
| `portraitCustomImage` | string \| null | overrides the base image |
| `portraitEmotion` | `"joy"`… or `"custom_<idx>"` \| null | active emotion |
| `emotionHeightMultiplier` | number \| null | copied from the custom emotion when it is chosen |
| `portraitHeightMultiplier` | number (default 1, UI 0–2) | per-actor height |
| `portraitVerticalOffsetPercent` | -100..100 (default 0) | percent of viewport height |
| `portraitBreathingMultiplier` | 0..3 (default 1) | divides the breath duration; 0 turns breathing off |
| `customEmotions` | `[{emoji,name,displayName,imagePath,animation,colorIntensity,heightMultiplier,verticalOffsetPercent}]` | `colorIntensity` actually holds a colour-preset key |
| `showStandardEmotions` | bool (default true) | |
| `portraitFlipX` | bool | mirror |
| `favorite`, `pcFavorite` | bool | dock only |

**Scene flags** (on `canvas.scene`, i.e. the scene the client is viewing): `portraitSequence: string[]` (row order), `focusedActorId: string|null`, legacy `flipped: {actorId: bool}`.

**Settings** (settings.js:428-1180; W = world, C = client). Layout: `visualNovelMode` W true; `portraitHeight` C 0.8 (fraction of viewport height); `gmForcePortraitHeight` W true; `gmPortraitHeight` W 0.8; `resizeToFit` W true; `portraitRespectAspectRatio` W false; `portraitSpacingPx` W 24; `portraitLeft/Right/BottomOffsetPercent` W 0 (-100..100); `portraitBottomOffset` W 0 px; `portraitStartCenterX/Y` W 50; `adjustForSidebar` W true. Names: `portraitNamesAlwaysVisible` W `hover|always|none`; `portraitNameVertical` W 50 (vh); `portraitNameFontSize` C 25. Visuals: `portraitToneEnabled` W true / `portraitToneStrength` 0.6; `portraitFocusHighlightStrength` 0.5; `portraitShadowDimStrength` 0.5; `portraitBreathingEnabled` true / `Strength` 0.5 / `DurationMs` **10000, but code clamps to 1800–9000** (portraits.js:398); `portraitBlurEnabled` true / `Strength` 2 / `Speed` 1000; `portraitFocusBlurEnabled` true / 4; `portraitFocusPortraitBlurEnabled` false / 1; `portraitFadeMs` 300; `portraitMoveMs` 450; `portraitEasing` "ease-out". Drag: `portraitDragAccess` `all|gm|players|none`; `portraitDragAnimate` true; `portraitDragResetOnRelease` true; scale 0.55–1.85; tilt ±45. Access: `portraitFlipAccess` `gm|owners`; `portraitUIToggleVisibility`; `playerPortraitToolbarButton`. Emotions: `emotionPanelVisibility` `gm|all|none`; `emotionPanelScale` 1; `emotionPanelPosition` top/left/right; `emotionColorIntensity` 1; `emotionImageTransitionMs` 320; `syncTokenArt` false; `resetEmotionOnHide` false. Other: `actorImagePaths` CSV `"img, system.image, system.img, system.details.biography.portrait"`; `hidePortraits` C (removes the HUD entirely); `performanceMode` C (turns off backdrop-filter). Many settings are `requiresReload: true`. The client setting `portraitSequence` is registered but never used.

## Lifecycle

- `init`: settings, keybindings, template preload, system adapter.
- `setup`: GM-only context-menu and sheet-header hooks (`registerGmActorUiHooks`, portraits.js:4052).
- `ready` (portraits.js:3493): registers the socket handler, the focusin/focusout breathing pause and the `updateActor` image hook. **Mounting** loops `game.actors`, calls `openLocalPortrait` for every actor with `portraitShown`, then runs `relayoutDomHud()` on the next tick. A second `ready` applies the scene's `portraitSequence` on the next rAF (4241).
- `updateActor` ×4: show/close on `portraitShown` (3357); name/flip (3380); image, height, offset and breathing changes (3524); emotion classes/toolbar (emotions.js:433). Each handler first runs `hasProperty(changes, …)` and stops early. A comment notes that PF2e sends frequent nested updates.
- `canvasReady`: re-reads the legacy scene `flipped`, applies the new scene's `portraitSequence` without animation, runs a relayout and re-applies the tone. **No re-mount on scene change.** Portraits belong to actors, so the same set persists across scenes, and only order/flip come from the new scene. **There is no teardown at all.** The layer lives for the whole session. Closing happens per actor, or through `closeAllLocalPortraits` (dock "clear").
- `updateScene`: darkness → tone; flag diffs for focus, flip and sequence. A sequence change during an active drag is deferred to `pendingSharedPortraitSequence`.
- `lightingRefresh`: tone refresh coalesced to rAF and deduplicated by a signature string (lines 151-153 and 167).
- `updateSetting`: offset/fit keys trigger one relayout per rAF. `collapseSidebar` triggers a relayout after 500 ms. `window.resize` is debounced 120 ms.

## Rendering

DOM (built at portraits.js:499-666):
```
#interface > div#ginzzzu-portrait-layer   (absolute; inset 0; z-index 1; pointer-events none; overflow hidden; flex row, align flex-end)
   ├─ div#ginzzzu-portrait-rail             (absolute; signed left/width/top/bottom insets; flex row; centered; gap)
   │    └─ div.ginzzzu-portrait-wrapper[data-actor-id]   (pointer-events auto; px width/height)
   │         ├─ img.ginzzzu-portrait  (abs; height 100%; width auto; left 50%; translate -50% 0; object-position center bottom)
   │         └─ div.threeo-emo-toolbar
   ├─ div#ginzzzu-portrait-names (abs; inset 0; z 100000)  > .ginzzzu-portrait-name > span
   └─ button#ginzzzu-portrait-ui-toggle-btn (position fixed)
```

- **Sizing.** Height is `round(viewportH * portraitHeight * actorMult * emotionMult * dpr) / dpr` (portraitHeights.js), snapped to device pixels. The frame width is `clamp(160, 50vw, 520)`. With `resizeToFit`, `resolvePortraitRowFit` lays out equal-width frames and one shared down-scale that keeps relative heights; a gap may never exceed a quarter of the row. The aspect-aware variant uses `naturalWidth/naturalHeight` per image. Values are written as px inline styles in `applyGeometry` (2513-2694), which reads `img.naturalWidth` (2592).
- **Anchoring.** Novel mode uses `align-items: flex-end` and `transform-origin: center bottom` on both the wrapper and the img (portraits.css:156), so scaling and breathing happen from the feet. Normal mode is vertically centred. When a portrait is taller than the screen, the root clips it.
- **Transform stack.** Every motion source is a registered `@property` typed custom property, and they are summed in one transform (emotions.css:203-214):
```css
transform: translate(calc(var(--shakeX)+var(--ginzzzu-manual-x)+var(--ginzzzu-drag-x)),
                     calc(var(--bobY)+var(--ginzzzu-dim-offset-y)+var(--ginzzzu-manual-y)+var(--ginzzzu-drag-y)+var(--ginzzzu-drag-lift)))
           scale(var(--pulse)) scale(var(--ginzzzu-manual-scale)) scale(var(--ginzzzu-drag-scale))
           rotate(calc(var(--tilt)+var(--ginzzzu-manual-tilt)+var(--ginzzzu-drag-tilt)))
           scaleX(var(--ginzzzu-flip-scale-x));
```
  Because the properties are typed, the flip animates (`--ginzzzu-flip-scale-x` from 1 to -1, a squash through zero, 450 ms) and remote drags tween over 90 ms linear.
- **z-index and ordering.** DOM order equals row order. `portraitLayerOrder` is an MRU list: the last-touched portrait gets the highest z (1..n). The focused portrait gets 9999, a dragged one 2000000 `!important`.
- **Focus/dim** (2154-2278). The GM middle-clicks a portrait, which writes the scene flag. The focused portrait gets inline `filter: base + brightness(1+0.24s) saturate(1+0.10s)`. The others get `brightness(1-0.6s) saturate(1-0.4s)` plus an optional `blur(px)`. Optionally, a full-screen `::before` with `backdrop-filter: blur()` blurs the canvas behind the portraits: 2 px while any portrait is shown, plus 4 px while one is focused.
- **Entrance and exit.** The image starts at `opacity 0`, and in normal mode also `translate(0,12px)`. It is revealed on the next rAF after load, with transitions `opacity fadeMs` and `transform moveMs`. Exit sets `translateY(12px)` and opacity 0, then removes the element after `max(fade,move)+80` ms. The other portraits move with a **WAAPI FLIP** (`animateFlip` 2698): measure first and last rects, animate the displacement of the anchor (bottom-centre in novel mode), invert dx for mirrored wrappers, skip any portrait with displacement under 0.01 px, and cancel the animations after they settle, in idle time.
- **Idle breathing** (430-485). WAAPI on the wrapper's **individual `scale` property**, not on `transform`, so it composes with the CSS transform stack untouched:
```js
wrapper.animate([{scale:"1"},{scale:(1+strength*0.036).toFixed(5)},{scale:"1"}],
  {duration: durationMs/speedMult, delay: -Math.round(seed*2400), iterations: Infinity, easing:"ease-in-out"});
```
  Each wrapper keeps a random seed in `dataset.breathSeed`, so the negative delays desynchronise the portraits. A signature string prevents restarts on relayout. All breathing pauses while a text input or ProseMirror editor has focus (issue #51: typing lag). There is no sway, no parallax and no blink.
- **Emotions.** Colour is a class `.emo-joy-color` etc. that sets `filter: brightness/saturate/contrast/hue-rotate/drop-shadow(... rgba(…, calc(0.6*var(--threeo-emo-intensity))))` with `!important`. Motion is a class that runs `@keyframes` on the custom properties, e.g. `bob {50% {--bobY:10px}}` at 0.3 s; `shake` ±2 px at 0.22 s; `beat` `--pulse` 1.04 at 1.2 s; `tired` `--bobY` 2px plus `--tilt -0.6deg` at 2.8 s.
- **Mirroring** is the `.ginzzzu-portrait-flipped` class, which sets `--ginzzzu-flip-scale-x:-1`. Badges live outside the wrapper, get a `.flipped` class and counter-flip their inner span.
- **Scene tone** (25-165). Scene darkness, with smoothstep bands for dusk/night/deep night, drives root variables. The image filter chain ends with `hue-rotate(180deg) sepia(t) hue-rotate(h-180deg)`, a pure-CSS **blue tint** obtained by rotating sepia.

## Image handling

- **Resolution chain** (portraitPresentation.js): the active custom emotion's `imagePath` wins, then `portraitCustomImage`, then the first non-empty value from the `actorImagePaths` CSV followed by `img`, `prototypeToken.texture.src` and `texture.src`. The paths are cached once and never invalidated (a reload is required).
- **Preload.** `new Image()` with `crossOrigin="anonymous"`, `decoding="async"` and `await img.decode()`, with a 60 s timeout. If the CORS load fails, it retries without CORS (this fixed remote art, issue #53). **The decoded off-DOM `<img>` is itself inserted into the DOM**, so the browser never decodes twice. On failure the placeholder is `icons/svg/mystery-man.svg`. `pendingPortraitOpens` deduplicates repeat show requests, and a hide cancels a pending mount.
- **Emotion art swap** (3137-3354). A token-locked async transition: decode the new image, fade the old one out over half the duration with the pose `translate3d(0,-6px,0) scale(1.03)`, insert the new image as an **overlay sibling** and fade it in from `translate3d(0,6px,0) scale(.985)`, then remove the old one. The row is re-fitted only when the aspect ratio changed. Hides and newer transitions abort it through `dataset.threeoEmotionTransitionToken` and `threeoPortraitClosing`.
- **Aspect and opaque art.** `object-fit: contain` and bottom alignment. In normal mode, opaque images get `border-radius:10px`. Transparency is assumed, with no matting or cropping. Every image carries `drop-shadow(0 12px 30px rgba(0,0,0,.6))`.
- **Video/webm: not supported.** Only `<img>` is used.

## Sync & permissions

- **Show/hide** is an actor-flag write (`portraitShown`), so anyone who can update the actor can do it: the GM, or the owner through the player button or Ctrl+click on the portrait. Every client reacts in `updateActor`, so **late joiners get the state for free** from actor data at `ready`. There is no request flow for non-owners.
- **Row order** is the scene flag `portraitSequence`. The GM writes it directly. A player emits a socket `{type:"reorderPortraits", actorId, userId, sceneId, sequence}`, and **every GM** that passes `canUserReorderPortrait` writes the flag. That is a duplicate write with several GMs; it is deduplicated only by comparing serialised values. With no GM online, the reorder is local only.
- **Focus**: the GM writes the scene flag `focusedActorId`. **Bug:** it is applied only on `updateScene`, never read at `ready` or `canvasReady`, so late joiners and scene switchers don't see it.
- **Flip**: the owner or GM writes the actor flag `portraitFlipX`, if `portraitFlipAccess` allows. The legacy scene-flag path still exists, and the GM handles a `flipPortrait` socket message that nothing sends anymore.
- **Live drag**: socket `portraitDragPreview` with phase start/move/end/cancel, throttled to 33 ms, carrying **resolution-independent ratios** (`dxRatio = dx/startRect.width`, and the same for the pivot). Receivers tween over 90 ms. `portraitManualTransform` carries `{x,y,tilt,scale}` plus z. **These are socket-only and held in memory** (`portraitManualTransforms` Map), so they are lost on reload and never reach late joiners.
- Receivers check `sceneId === canvas.scene.id` and re-check permissions locally. `canUserReorderPortrait` compares the `portraitDragAccess` mode with ownership (`testUserPermission(user,"OWNER")`).
- `tokenArtSync` is the clean pattern: only `game.users.activeGM` writes; with no GM, only the initiating owner writes. Changes are batched over 50 ms, collected per scene, and written in one serialised `updateEmbeddedDocuments` with `{animate:true, animation:{transition:"fade"}}`. A `preCreateToken` hook injects the art before the token is created. On `userConnected` of a GM, the queue is reconciled.

## Speaking indicators and text

**None.** No chat hooks, no typing detection, no speech bubbles or text box. Speaker emphasis is fully manual: the GM middle-clicks a portrait to set the shared focus. Open issue #57 asks for a temporary portrait when someone speaks in chat, with a bubble, and mentions that ViNo used to do this. #7 asked for speaker highlighting, and middle-click focus was the answer. #58 asks for "Unknown" names until the GM reveals them.

## UX/controls

On a portrait:
- Left-drag reorders the row. It needs a 6 px threshold, then "detaches" after `max(44px, 22% width)`, auto-tilts up to 9° and lifts 12 px; the swap target gets a violet inset glow.
- Wheel during a drag scales. Holding Alt plus vertical/horizontal movement scales/rotates around the grab point (the pivot maths compensates translation).
- Shift on release keeps the manual pose (the meaning inverts when `portraitDragResetOnRelease` is off). Double-click resets it.
- Middle-click sets focus (GM). Right-click mirrors. Ctrl+right-click opens the sheet. Ctrl+left-click hides.
- Hovering shows the name and the emoji toolbar.

Elsewhere:
- Actor directory context menu: show/hide, configure, change emotion.
- Sheet header buttons for V1 (`getActorSheetHeaderButtons`) and V2 (`getHeaderControlsDocumentSheetV2`).
- Token HUD masks button (GM only).
- GM dock: click toggles, right-click opens the sheet, middle-click marks a favourite, cards drag onto the canvas as tokens; it also has search, sort, source (folder / scene / group actor) and clear-all.
- Eye button: a local, non-persisted "UI hidden" toggle (opacity .35, no pointer events). Issue #50, "translucent portraits", was users pressing it.
- Keybindings (keybindings.js) are modifiers only: `onDown` returns false, and the module tracks `event.code` in its own capture listeners. There are no show/hide hotkeys and no macros ship.

Public API:
- `globalThis.GinzzzuPortraits`: `togglePortrait` (GM only), `configurePortrait`, `changePortraitEmotion`, `getActorDisplayName`, `preloadPortraitImage`, `closeAllLocalPortraits`, `getActivePortraits`, `applyPortraitBreathing`, `refreshDisplayNames`.
- `GinzzzuPortraitEmotions`: `attachToolbarToHudWrapper`, `applyEmotionToHudDom`, `refreshAllHudToolbars`, `getStandardEmotionColorOptions`.
- `GinzzzuCustomEmotions`: get/set/add/remove/update/validate.
- `GinzzzuNPCDock`: `setDashboard`, `rebuild`, `refreshPreviews`, `show`, `hide`.

## Performance tricks; known bugs

**Tricks:**
- Every hook stops early after a cheap `hasProperty` check.
- Tone changes are deduplicated by a signature, and lighting refreshes coalesce to one rAF.
- Breathing pauses while text has focus.
- FLIP skips stationary portraits and cancels its animations in idle time.
- Name badges are measured in one read pass, then written in one write pass, and only "moving" badges are tracked per frame.
- The backdrop-blur surface stays at `backdrop-filter:none` until it is needed. `performanceMode` turns off every backdrop-filter.
- The layer has `contain: layout style`.
- The dock uses virtualised CSS-grid windows with overscan 2, lazy/async images and a preview cache. The README describes a test page with 5000 NPCs.
- Token art writes are batched per scene.

**Bugs and risks found in the code:**
1. Emotion colour filters are `!important` on `img` (emotions.css:117-184). While an emotion is active they **replace** the inline filter chain, so the drop-shadow, scene tone and focus/dim/blur all disappear.
2. Manual pose and focus are not persisted or not restored for late joiners (see Sync).
3. Animating `@property` custom properties (shake, bob and the remote drag tweens) runs on the main thread and restyles every frame. Large `drop-shadow` and `backdrop-filter` filters on full-height images are costly. Issue #51 (sheets/typing slow on PF2e) is still open after v2.0 optimisations; a user reports token movement lags too.
4. `customEmotions.validateEmotion` drops `heightMultiplier` (custom-emotions.js:117-125). The config dialog avoids this by bypassing the validator.
5. The `portraitBreathingDurationMs` default and range (10000; 100–20000) disagree with the runtime clamp (1800–9000).
6. Scene flags live on the *viewed* scene, so GM and players on different scenes see different order/focus. Multiple GMs double-write reorders.
7. There is no teardown or re-mount path; `hidePortraits` requires a reload.

Notable issues: #57 chat-speaker (open); #51 perf (open); #55 the PF2e party actor pops up and players cannot dismiss it (open); #59 and #44 ask for a configurable portrait area so the row stops overlapping the chat, hotbar and camera views (open); #60 an option to disable right-click flip, users misclick it (open); #39 and #6 the floating buttons collide with v13 chat; #48 low-resolution pixel sprites look fuzzy: the answer was "upscale"; there is no `image-rendering: pixelated` option; #5 images cropped on Safari/Firefox (fixed).

## Clever ideas worth reusing / things to avoid

**Reuse:**
- Store "shown" state in an **actor flag**: it syncs to everyone, persists and covers late joiners with no socket code. Keep per-scene presentation (order, focus) in scene flags, but *read them on ready/canvasReady*.
- **Compose motion layers through separate channels**: individual CSS `scale`/`translate` properties (WAAPI breathing), plus typed `@property` variables summed in one `transform`. Emotion motion, manual pose, drag and flip never overwrite each other. For a WebGL 2.5D version, the same idea becomes a uniform per layer (breath, sway, emotion, drag) summed in the vertex shader.
- Breathing with a **floor pivot** (`transform-origin: center bottom`), a tiny amplitude (+1.8 % scale at strength 0.5), ~9 s period, a random negative delay per portrait and a per-actor speed multiplier, paused while the user types.
- Height as a **fraction of viewport height × per-actor × per-emotion multipliers**, snapped to device pixels, plus one *shared* row-fit scale that preserves relative heights. Keep the layout maths pure and unit-test it, as they do.
- Load images by decoding off-DOM and inserting that same element. Guard async transitions with tokens. Retry without CORS.
- Emotion swap: cross-fade an overlay with a small "pose shift" (±6 px, ±3 % scale) so a swapped expression reads as movement.
- Scene-darkness tone and the sepia-hue-rotate blue tint, smoothstepped by darkness. For the WebGL version, do this in the shader.
- Drag previews sent as width/height ratios over the socket, throttled to 30 Hz and tweened over 90 ms on receivers.
- The `activeGM`-only writer pattern with per-scene batching (tokenArtSync).

**Avoid:**
- A 4200-line IIFE, global `domStore` on `globalThis`, and V1 `Dialog`/jQuery in a v14 module.
- `!important` filters that clobber other filter layers.
- Socket-only state that never persists.
- Hard-coded positions for fixed buttons that fight the core UI.
- Full-screen `backdrop-filter` on by default.
- Requiring reloads for visual settings.
- Missing auto-speaker and chat text integration, which is the most requested VN feature.
