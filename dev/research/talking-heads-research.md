# Moinen's Talking Heads: code research on prior art

Sources were read from shallow clones (2026-11-24) of: Oxy949/ginzzzu-portraits, DungeonMaxter/cast-and-scene, League-of-Foundry-Developers/fvtt-module-theatre, mordachai/live-actors, CristianVasile23/conversation-hud, wwwdotfriend/game-faces, cswendrowski/FoundryVTT-ViNo. Each section below comes from reading the code, not the READMEs. Nothing was executed. Issue numbers come from `gh issue list/view`.

**Licence warning:** Cast & Scene is proprietary (no derivative distribution). Take ideas from it, not code. Check each of the others' licences before copying any snippet.

Part 1 is the consolidated recommendation. Part 2 is the per-module write-ups.

---

## Part 1: what each module contributes to a v14 Talking Heads

### What none of them do
- No module has a speaker cue that is both automatic and authoritative.
  - Ginzzzu has none.
  - Cast & Scene has none.
  - Theatre picks the speaker from the last typing packet each client received, which breaks (#200, #180).
  - Live Actors detects speech only from the mic.
- No module synchronises stage state durably and correctly for everyone.
  - Ginzzzu gets close with actor flags, but its focus and drag poses are lost for late joiners.
  - Cast & Scene is the cleanest: one world setting written only by the GM.
- No module uses a depth map. Idle motion exists only in Ginzzzu: CSS `scale` breathing via WAAPI, pivoted at the feet, about +1.8% amplitude, ~9 s period, random negative delay so portraits breathe out of step.

### Data model
1. **Stage state: one world setting, GM-written (Cast & Scene).**
   - Key `stage`, `{ v, scenes: { [sceneId|"global"]: StageState } }`.
   - Register it with `onChange` so a write re-renders every client. A client that loads later reads the setting at `ready`, so no socket code is needed for late joiners.
   - Shape: `StageState = { order: actorUuid[], focus: actorUuid|null, entries: { [uuid]: { emotion, flip, slot?, scale?, offsetY?, hidden? } }, rev }`.
   - Keep per-actor visual defaults out of this setting (next item).
   - This avoids Ginzzzu's two sync gaps: its focus is applied only on `updateScene` and never read at load; its poses travel by socket only and are never stored.
2. **Per-actor art: actor flags (Ginzzzu, game-faces).**
   - `flags.moinens-talking-heads.art = { base, depth?, emotions: [{ key, label, img, depth?, filter?, heightMul?, offsetY? }], heightMul: 1, offsetY: 0, flip: false, breath: 1, nameOverride? }`.
   - The `depth` paths connect to our existing 2.5D parallax module.
3. **Fallback chain for the image path (Ginzzzu):** a configurable CSV of property paths, default `img, system.details.biography.portrait`, with prototype-token texture as the last fallback. Ginzzzu's `tokenArtSync` is optional and not needed.
4. **Scene key: use `game.scenes.active`, not `canvas.scene`.** Ginzzzu stores state on the scene the client is viewing, so a GM previewing another scene sees a different stage. Choose a policy:
   - persist the stage across scene changes (global); or
   - clear it on scene activation. Cast & Scene clears only when `updateScene` shows `active === true` and `userId === game.user.id`, so with several GMs only one client acts.

### Mount point and safe area
- **Mount** a single `#mth-stage` element inside `#interface` (Ginzzzu) or as a fixed element sized from a computed safe rectangle (Cast & Scene). Keep it out of `document.body` with a raw z-index, which is what Live Actors does at z-index 70 and why it ignores the UI.
  - `pointer-events: none` on the stage.
  - `pointer-events: auto` only on each portrait's hit area and on the controls.
- **Safe rectangle (Cast & Scene):**
  - Measure `#scene-controls` (left), `#sidebar` (right, collapsed or not) and `#hotbar` (bottom) with `getBoundingClientRect`, with an 8 px margin.
  - Publish the results as `--mth-safe-l/r/b/t`.
  - Update through a `ResizeObserver` with rAF coalescing, and re-observe on `renderSidebar`, `collapseSidebar`, `renderHotbar` and `renderSceneControls`.
  - Also handle `#players` and `#chat-notifications`, which Cast & Scene ignores.
- **Following sidebar collapse (Conversation HUD):** instead of handling `collapseSidebar`, a MutationObserver on `#hotbar` copies its `--offset` variable and size classes. That is a robust fallback if the rect approach misses something.
- **Bottom row layout:**
  - Base height is 70–80% of the safe height (Cast & Scene uses 75%; Ginzzzu `portraitHeight` 0.8 vh).
  - Each portrait is anchored bottom-centre: `transform-origin: 50% 100%`, `translate(-50%, -100%)` from the slot point.
  - Allow overlap with a configurable spacing, plus a fit-to-row step that shrinks a crowded row. Ginzzzu's `portraitRowFit.js` does this and is unit-tested; Cast & Scene lacks it (#9).
  - Mirror only the inner image so name tags stay readable (Cast & Scene).
  - Use the per-actor height and offset multipliers (Ginzzzu).
- **Positions are fractions or vh, never pixels on the wire.** Theatre sends absolute pixels while image size is a client setting, which causes issue #180. Live Actors stores viewport percentages. Cast & Scene syncs a normalised focus point.

### Rendering and animation
- **DOM and CSS for the shell.** Use WebGL only inside each portrait for the depth parallax: a per-portrait canvas or one shared overlay canvas fed with the slot rects.
- **Theatre's principle:** HTML layout decides where each portrait goes and the sprites follow it. The layout stays in CSS; the GL draw reads the rects.
- **Draw only when something moves (Theatre, Live Actors).**
  - Theatre stops the PIXI ticker and renders only while a tween counter is above zero.
  - Live Actors stops its rAF loop once all heads are at rest.
  - Talking Heads: breathing is continuous, so either run breathing as a cheap shader uniform at about 30 fps, or pause the loop when no portrait is shown or the tab is hidden.
- **Motion layers add up and never overwrite each other (Ginzzzu).**
  - Ginzzzu uses separate CSS properties: breathing on `scale`, then emotion motion + manual pose + drag + flip as typed custom properties combined into one `transform`.
  - In GL, give each layer its own uniform, `offset = breath + emotionMotion + pose + parallax(depth, pointer/idle sway)`.
  - Desynchronise portraits with a random phase each (Ginzzzu's random negative `delay`).
  - Pause breathing while that user is typing (Ginzzzu does this).
- **Entrance and exit (Cast & Scene):**
  - 28 px rise plus fade, 240–260 ms, removal after 280 ms.
  - Reuse elements by id. If an actor is re-shown mid-exit, cancel the exit instead of rebuilding.
  - Theatre's 1 s slides feel slow.
- **Emotion art swap (Ginzzzu):** cross-fade an overlay with a small shift (±6 px, about ±3% scale) over 320 ms. With depth maps, cross-fade colour and depth together, otherwise the parallax snaps.
- **Focus and dimming:**
  - Cast & Scene: speaker scale 1.045; others scale .975, brightness .28 (too dark for a conversation; use .55–.7).
  - Ginzzzu: optional blur on the non-focused portraits.
  - Do not use `!important` filters. Ginzzzu's emotion filters wipe out the shadow, scene tone and focus dimming. Build one filter chain per portrait as `tone · focus · emotion`.
- **Name tag placement (Cast & Scene, "alpha scan"):**
  - Draw the image at ≤128 px, find the first row with alpha > 32, and cache up to 64 results.
  - This gives the head-top Y, so the name sits just above the head instead of at the box top.
  - The same probe can detect non-transparent art (alpha ≥ 250 at all four corners) and switch that portrait to framed card mode with a fade mask.
- **Silhouette or "mystery" reveal (Cast & Scene):** a feathered top-to-bottom wipe by animating a mask gradient through an `@property`, with no JS.
- **Scene tone (Ginzzzu):** scene darkness drives `brightness` plus a CSS-only blue tint, so portraits blend with night scenes. Cheap and atmospheric.
- **Performance (Ginzzzu #51):**
  - Avoid a full-screen `backdrop-filter`.
  - Avoid rewriting custom properties every frame.
  - Decode off-screen (`img.decode()`) and insert that same element, so nothing decodes twice.

### Sync
- **Durable state:** the world setting with `onChange` described above. Only a GM writes it. Use `game.users.activeGM` as the single executor, so several GMs don't conflict (Conversation HUD #73 shows duplicate HUDs with more than one GM).
- **Short-lived events** go over the socket `module.moinens-talking-heads`:
  - `typing {uuid, on}`, throttled to about 1 per 500 ms with a 3 s timeout (Theatre).
  - `speak {uuid, msgId}`.
  - `req {op, uuid, ...}` for players.
  - Live Actors sends audio frames at 15 Hz while speaking, plus 10 extra frames after speech ends. Copy that pattern if lip-sync is added later.
- **Player requests:**
  - A player who owns an actor sends `req show/hide/emotion`.
  - The active GM checks `actor.testUserPermission(user, "OWNER")` and a world setting `playerControl: none|own|request`, then writes the setting. `request` shows the GM a toast with accept/deny.
  - The receiver checks permissions. Theatre does the opposite: only the sender checks and receivers trust every packet.
- **Images not readable by players:** Live Actors has the GM list folders and broadcast the paths, but only once, so late joiners miss them. If browsing is needed, store the resolved paths in the actor flag so they persist.

### Speaker cue and text
- **Who is speaking is decided from the message, not from typing packets** (Theatre's mistake):
  - In `createChatMessage`, `speaker.actor` or `speaker.token` gives the actor.
  - If that actor is on stage, the GM client sets `focus` (or a short-lived `speak` socket event, to avoid a setting write on every message).
  - Clear focus after a configurable idle time.
- **"Is typing":** listen to `input` on the chat textarea via a `renderChatInput` or `renderChatLog` hook, without injecting into Foundry's chat markup. Theatre's injections broke in v13 and v14 (#186, #190).
- **Optional speech bubble:** a typewriter over a text box above the portrait. Theatre splits text with CJK awareness, and ViNo uses a display time based on word count; reading time ≈ 200 ms + 45 ms per character. Leave it off by default; the chat log stays the record.
- **Mic lip-sync (optional later), Live Actors recipe:**
  - FFT size 256, three bands from the real sample rate: < 689 Hz, < 2239 Hz, < 3617 Hz.
  - Mouth shape ee if `high*1.4 >= mid`, oo if `low > mid*1.3`, otherwise ah.
  - Hold each shape 3 frames; pass through "closed" for 2 frames between open shapes.
  - Speaking detection starts above 0.05 and stops below 0.02 after about 0.33 s.
  - Smoothing that does not depend on frame rate.
  - With depth maps, a cheaper cue is to pulse breath and scale by RMS volume. No viseme art is needed.

### UX and controls
- **Token HUD:** a show/hide button (Ginzzzu `tokenHudPortraitToggle.js`).
- **Actor directory:** a context menu entry, Show in Talking Heads. Cast & Scene lacks this (#10).
- **Scene-controls tool for players** (Ginzzzu `playerPortraitToolbarToggle`).
- **Per-portrait hover strip,** GM or owner only: emotion, flip, focus, hide. Ginzzzu's emotion panel can be placed at top, left or right.
- **Middle-click:** focus. **Drag:** reorder (Ginzzzu). Store the dragged order in state; never keep it only in a socket message.
- **Keybindings** in `game.keybindings`, unbound by default: toggle the selected tokens' portraits, clear the stage, cycle focus. Do not take Space or other core keys (house rule).
- **Hiding:** a client setting `hide` that hides the stage for one user (Ginzzzu), and a `performanceMode` client setting.
- **Public API** at `game.modules.get(id).api`:
  - `show(uuid, opts)`, `hide(uuid)`, `clear()`, `focus(uuid|null)`, `setEmotion(uuid, key)`, `getState()`.
  - Hooks `mth.stageChanged` and `mth.speaker`. Cast & Scene #6 asks for exactly this.
- **OBS/stream variant (Cast & Scene #6):** keep the stage as a separate layer so an OBS view can show only the stage.

### Things to avoid (cited bugs)
- Theatre:
  - a positional race between typing and chat;
  - a speaker token that is never cleared (#200);
  - pixel positions (#180);
  - DOM injection into chat (#186/#190);
  - the global `window.name` being lowercased by `removeInsertById`.
- Ginzzzu: `!important` emotion filters; `canvas.scene`-scoped state; settings marked `requiresReload` that don't need it; a duration setting (10000) that the code silently clamps to 1800–9000.
- Conversation HUD: re-sending the whole state and re-rendering, so there are no transitions (#74); a missing `break` in the `all-gms` case.
- ViNo: side queues that never empty. game-faces: a setting that is saved but never applied. Both are signs of untested paths, so write tests for the state reducer (Ginzzzu ships unit tests for row-fit, offsets and the virtual grid).

---

## Part 2: per-module engineering write-ups

---

## Ginzzzu's Portraits & NPC Dock (Oxy949/ginzzzu-portraits): engineering notes

Repo state: single squashed commit `8d1fafb`, manifest `compatibility 12–14`, `socket: true`, no build step. All file:line refs are to that checkout. Everything below comes from reading the source. Nothing was run.

### File map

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

### Data model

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

### Lifecycle

- `init`: settings, keybindings, template preload, system adapter.
- `setup`: GM-only context-menu and sheet-header hooks (`registerGmActorUiHooks`, portraits.js:4052).
- `ready` (portraits.js:3493): registers the socket handler, the focusin/focusout breathing pause and the `updateActor` image hook. **Mounting** loops `game.actors`, calls `openLocalPortrait` for every actor with `portraitShown`, then runs `relayoutDomHud()` on the next tick. A second `ready` applies the scene's `portraitSequence` on the next rAF (4241).
- `updateActor` ×4: show/close on `portraitShown` (3357); name/flip (3380); image, height, offset and breathing changes (3524); emotion classes/toolbar (emotions.js:433). Each handler first runs `hasProperty(changes, …)` and stops early. A comment notes that PF2e sends frequent nested updates.
- `canvasReady`: re-reads the legacy scene `flipped`, applies the new scene's `portraitSequence` without animation, runs a relayout and re-applies the tone. **No re-mount on scene change.** Portraits belong to actors, so the same set persists across scenes, and only order/flip come from the new scene. **There is no teardown at all.** The layer lives for the whole session. Closing happens per actor, or through `closeAllLocalPortraits` (dock "clear").
- `updateScene`: darkness → tone; flag diffs for focus, flip and sequence. A sequence change during an active drag is deferred to `pendingSharedPortraitSequence`.
- `lightingRefresh`: tone refresh coalesced to rAF and deduplicated by a signature string (lines 151-153 and 167).
- `updateSetting`: offset/fit keys trigger one relayout per rAF. `collapseSidebar` triggers a relayout after 500 ms. `window.resize` is debounced 120 ms.

### Rendering

DOM (built at portraits.js:499-666):
```
##interface > div#ginzzzu-portrait-layer   (absolute; inset 0; z-index 1; pointer-events none; overflow hidden; flex row, align flex-end)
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

### Image handling

- **Resolution chain** (portraitPresentation.js): the active custom emotion's `imagePath` wins, then `portraitCustomImage`, then the first non-empty value from the `actorImagePaths` CSV followed by `img`, `prototypeToken.texture.src` and `texture.src`. The paths are cached once and never invalidated (a reload is required).
- **Preload.** `new Image()` with `crossOrigin="anonymous"`, `decoding="async"` and `await img.decode()`, with a 60 s timeout. If the CORS load fails, it retries without CORS (this fixed remote art, issue #53). **The decoded off-DOM `<img>` is itself inserted into the DOM**, so the browser never decodes twice. On failure the placeholder is `icons/svg/mystery-man.svg`. `pendingPortraitOpens` deduplicates repeat show requests, and a hide cancels a pending mount.
- **Emotion art swap** (3137-3354). A token-locked async transition: decode the new image, fade the old one out over half the duration with the pose `translate3d(0,-6px,0) scale(1.03)`, insert the new image as an **overlay sibling** and fade it in from `translate3d(0,6px,0) scale(.985)`, then remove the old one. The row is re-fitted only when the aspect ratio changed. Hides and newer transitions abort it through `dataset.threeoEmotionTransitionToken` and `threeoPortraitClosing`.
- **Aspect and opaque art.** `object-fit: contain` and bottom alignment. In normal mode, opaque images get `border-radius:10px`. Transparency is assumed, with no matting or cropping. Every image carries `drop-shadow(0 12px 30px rgba(0,0,0,.6))`.
- **Video/webm: not supported.** Only `<img>` is used.

### Sync & permissions

- **Show/hide** is an actor-flag write (`portraitShown`), so anyone who can update the actor can do it: the GM, or the owner through the player button or Ctrl+click on the portrait. Every client reacts in `updateActor`, so **late joiners get the state for free** from actor data at `ready`. There is no request flow for non-owners.
- **Row order** is the scene flag `portraitSequence`. The GM writes it directly. A player emits a socket `{type:"reorderPortraits", actorId, userId, sceneId, sequence}`, and **every GM** that passes `canUserReorderPortrait` writes the flag. That is a duplicate write with several GMs; it is deduplicated only by comparing serialised values. With no GM online, the reorder is local only.
- **Focus**: the GM writes the scene flag `focusedActorId`. **Bug:** it is applied only on `updateScene`, never read at `ready` or `canvasReady`, so late joiners and scene switchers don't see it.
- **Flip**: the owner or GM writes the actor flag `portraitFlipX`, if `portraitFlipAccess` allows. The legacy scene-flag path still exists, and the GM handles a `flipPortrait` socket message that nothing sends anymore.
- **Live drag**: socket `portraitDragPreview` with phase start/move/end/cancel, throttled to 33 ms, carrying **resolution-independent ratios** (`dxRatio = dx/startRect.width`, and the same for the pivot). Receivers tween over 90 ms. `portraitManualTransform` carries `{x,y,tilt,scale}` plus z. **These are socket-only and held in memory** (`portraitManualTransforms` Map), so they are lost on reload and never reach late joiners.
- Receivers check `sceneId === canvas.scene.id` and re-check permissions locally. `canUserReorderPortrait` compares the `portraitDragAccess` mode with ownership (`testUserPermission(user,"OWNER")`).
- `tokenArtSync` is the clean pattern: only `game.users.activeGM` writes; with no GM, only the initiating owner writes. Changes are batched over 50 ms, collected per scene, and written in one serialised `updateEmbeddedDocuments` with `{animate:true, animation:{transition:"fade"}}`. A `preCreateToken` hook injects the art before the token is created. On `userConnected` of a GM, the queue is reconciled.

### Speaking indicators and text

**None.** No chat hooks, no typing detection, no speech bubbles or text box. Speaker emphasis is fully manual: the GM middle-clicks a portrait to set the shared focus. Open issue #57 asks for a temporary portrait when someone speaks in chat, with a bubble, and mentions that ViNo used to do this. #7 asked for speaker highlighting, and middle-click focus was the answer. #58 asks for "Unknown" names until the GM reveals them.

### UX/controls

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

### Performance tricks; known bugs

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

### Clever ideas worth reusing / things to avoid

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

---

## Cast & Scene (DungeonMaxter/cast-and-scene v1.2.0): engineering notes

Source: the cloned repo, all of `scripts/main.js` (4879 lines), `module.json`, the stage/layout/animation parts of `styles/visual-novel.css` (4250 lines, most of it Director/palette theming), the CHANGELOG, and GitHub issues #1-#10.

**Summary of what's missing compared with what we assumed.** The module has **no actor flags, no scene flags, no sockets, no chat/speaker integration, no typewriter or text box, no idle or breathing motion, no `@keyframes`, no video/webm handling, no Token HUD, and no image preloading.** Almost every effect is a CSS transition driven by class toggles. WAAPI appears in one place only: the variant-swap transitions. The "alpha scan" is a single 128 px first-opaque-row probe, and it only places nameplates above the head. **The licence is proprietary** (no redistribution of derivatives, s.2-3), so we reuse ideas only and copy no code.

### File map

- `module.json`: id `cast-and-scene`, compat min/verified 14, one esmodule `scripts/main.js`, one style `styles/visual-novel.css`, `lang/en.json`. No `socket: true`, no packs, no dependencies.
- `scripts/main.js`: one file with no imports.
  - L1-56: constants, `DEFAULT_CHARACTER`, `DEFAULT_STAGE_STATE`, `DEFAULT_TABS`.
  - L58-969: **`VisualNovelStage`** (the renderer).
    - Name fonts: `nameFontChoices` L59.
    - Alpha probe: `nameHeadDistance` L74.
    - `trackNameplates` L106.
    - `syncDisplay` L118 (hide-ui handling).
    - `setLocalVisibility` / `syncLocalSceneVisibility` L133-153.
    - `ensure` L155 (DOM mount).
    - Safe-area code L186-283.
    - `normalizeCharacter` L285, `normalizeStageState` L321, `normalizeCamera` L357.
    - Camera code L371-410.
    - `getPortraitElement` L412.
    - `runVariantTransition` L439 (WAAPI).
    - `renderPortrait` L557, `renderNameplate` L614, `renderState` L674 (diff renderer).
    - Editor-preview drag/scale/focus-frame code L754-968.
  - L972-1450: **`VisualNovelScenePalette`** ("Quick Access", the GM floating launcher and panel). Hand-built DOM, a draggable 48 px toggle, position kept in localStorage.
  - L1452-3683: **`VisualNovelDirector`**. The large GM panel, built as raw DOM rather than ApplicationV2. It covers tabs/presets, pool, scene bindings, the character editor, the variant picker, layer-reordering drag, and the asset "performance" meter (L2604-2737).
  - L3686-3990: `VisualNovelOnboarding` (release notes DialogV2, a tutorial overlay, and a Patreon chat card).
  - L3992-4467: **`VisualNovelAPI`**, exposed as `globalThis.CastAndScene` (and the alias `FoundryVisualNovel`).
  - L4469-4507: `requestOpenDirector` (150 ms debounce) and `registerSceneControl`.
  - L4509-4657: `CastAndSceneNamespaceMigration` (old id `foundry-visual-novel`) and `VisualNovelDataMigrations` (schema v1, validation only).
  - L4659-4879: hooks.
- `styles/visual-novel.css` is append-only, layered by version comments ("v0.6.1 …", "v1.1.0 Spotlight …"). Later blocks override earlier ones, for example `.fvn-stage__portrait-wrap` is defined at L54 and again at L3337. The stage rules are at L8-170, L252-264, L426-500 (dimmer feather), L1341 (camera), L1526-1560 (dim/blur), L1866-1923 (silhouette) and L3337-3370 (spotlight).

### Data model

Everything lives in **world settings** (no document flags). The only flags are on Macro/Folder documents the module creates: `flags["cast-and-scene"].controlMacros` and `.controlId` (L4267-4275).

| key | scope | type / default | shape |
|---|---|---|---|
| `characterPool` | world | Array `[]` | master characters `{id,name,image,variants[],x,y,scale,mirror,focusX,focusY,focusZoom,activeVariantId}` |
| `characterLibrary` | world | Array `[]` | per-preset *copies* `{...pool fields, id (new), sourceId → pool id, tabId, quickVariantIds[6], variantTransition, silhouette}`. Array order sets the layer order. |
| `characterTabs` | world | Array `[{id:"main",name:"Main Characters"}]` | presets `{id,name,sourceSceneId?}` |
| `sceneBindings` | world | Object `{}` | `{[sceneId]: [tabId,…]}` |
| `stageState` | world | Object = `DEFAULT_STAGE_STATE` | **live shared stage**, see below; `onChange` → `renderState` on every client (L4757) |
| `presetSwitchMode` | world, config | `"keep"` \| `"replace"` | |
| `namePosition` / `nameBehavior` / `nameStyle` / `nameSize` / `nameFont` | world, config | `base`/`attached`/`framed`/`small`/`default` | nameplate look |
| `showTouchControls`, `sceneDisplay`, `variantDisplay` | client, config | false/`tabs`/`thumbnails` | GM palette UI |
| `releaseSeen`, `releaseNoticeDisabled`, `tutorialCompleted` | client | | onboarding |
| `firstRunWelcomeSeen`, `firstRunBootstrap`, `communityCardSeen`, `characterPoolMigrated`, `dataSchemaVersion` (0→1), `legacyNamespaceMigrated` | world | | housekeeping |

`DEFAULT_CHARACTER` (L21) is `{x:0.18, y:1, scale:1, mirror:false, variants:[], activeVariantId:null, variantTransition:"none", quickVariantIds:[], focusX:0.5, focusY:0.28, focusZoom:1.65, silhouette:false}`. The normaliser clamps x/y to [0,1], scale to [0.25,3] and focusZoom to [0.8,3.333]. The legacy `position: left|center|right` maps to 0.18/0.5/0.82.

`stageState` (L41) is `{portraits:[normalizedCharacter + characterId], dimmed:false, dimLevel:0.58, dimFeather:"medium", dimMode:"manual"|"auto"|"camera", backgroundEffect:"dim"|"none"|"blur"|"focus", backgroundIntensity:"medium", namesVisible:true, spotlightCharacterId:null, camera:{enabled,x,y,zoom,targetPortraitId,focusX,focusY,framing}}`. Each portrait entry is a full snapshot, image path included, so clients never consult the library to render.

Client-local UI geometry is kept in `localStorage` under `cast-and-scene.scenePalettePosition`, `.directorSize`, `.directorEditorSize`, `.directorPosition` and `.directorMinimized`.

### Lifecycle

- **`init`** (L4659) registers settings and the menu, plus **~120 keybindings** generated from `controlDefinitions()`. They are unbound by default and `restricted: true`. It also sets the global API.
- **`ready`** (L4789):
  1. Calls `VisualNovelStage.ensure()` on every client.
  2. GM only: runs the namespace migration, the pool migration (builds a pool from the library) and the schema migration, then renders the palette and adds a capture-phase document click listener for the scene-control tool.
  3. Every client then renders `stageState`. If the state was legacy-shaped, the GM rewrites it.
- **`getSceneControlButtons`** adds a `button:true` tool `fvn-director` to the token controls and handles both the array and the v13+ object shapes (L4480).
- **`renderSidebarTab` / `renderHotbar` / `renderSceneControls`** re-observe the UI elements and schedule a safe-area update. **`collapseSidebar` / `renderSceneNavigation`** only schedule the update.
- **`canvasReady`** calls `syncLocalSceneVisibility()`. If a GM is *viewing* a scene other than the active one, the stage is hidden on that GM's client only (L145). Players always see it.
- **`updateScene`** (L4868) is the "re-mount on scene change" path. When `changes.active === true` **and `userId === game.user.id`**, that GM calls `clearStage()`, which empties the portraits, resets the camera and keeps the background preferences. The `userId` check means only the activating GM writes, so multiple GMs don't trigger duplicate resets. The comment there says v14 has no reliable `activateScene` hook.
- **Teardown:** none. The stage `<section>` persists on `document.body` for the session. Portrait exit removes each element after 280 ms.

### Rendering

**DOM** (`ensure`, L155): the stage is appended directly to `body`, outside `#interface`.
```
section#fvn-stage.fvn-stage
  .fvn-stage__dimmer                  (z 0, full stage, dim/blur)
  .fvn-stage__preview-grid            (z 2, editor only)
  .fvn-stage__camera-world            (CSS-var transform = "camera")
    .fvn-stage__portraits             (z 3)
      .fvn-stage__portrait-wrap[data-portrait-id]   (per character)
        img.fvn-stage__portrait
        img.fvn-stage__silhouette-overlay (same src, z 2)
        drag hint, focus-frame, 4 scale handles (editor only)
    .fvn-stage__names (z 1000)        (reparented to stage root when "floating")
```

**Safe rect** (`updateSafeArea`, L213). It reads `getBoundingClientRect()` of `#controls` and `#scene-controls` (left edge = max `.right` + 8), `#sidebar` (right edge = `.left` − 8) and `#hotbar` (bottom edge = `.top` − 8). The top is a fixed 8 px. Elements with `display:none`, `visibility:hidden`, `opacity 0` or a zero-size rect are ignored. The results are written as `--fvn-safe-left/right/top/bottom/width/height` px on both the stage and `:root`. The `#players` list and the chat log are **not** considered; chat is avoided only because it sits inside `#sidebar`. Updates come from a `ResizeObserver` on those four elements plus window `resize`, rAF-coalesced through `scheduleSafeAreaUpdate`. The observer set is refreshed on render hooks because Foundry re-creates the elements. The CSS fallbacks are left 110, right 320, bottom 90 (L9-12).

Stage CSS: `position:fixed; inset: var(--fvn-safe-top) var(--fvn-safe-right) var(--fvn-safe-bottom) var(--fvn-safe-left); z-index:60; pointer-events:none; overflow:hidden`. The stage is therefore *the* safe rect, and portraits are positioned in % of it.

**Sizing and anchoring:**
- Wrap: `position:absolute; left: x*100%; top: y*100%` (y=1 means the bottom edge), with `transform: translate(-50%,-100%) scale(var(--fvn-character-scale)) scale(var(--fvn-spotlight-scale)); transform-origin: center bottom`. This gives bottom-centre anchoring.
- Image: `height: calc(var(--fvn-safe-height) * 0.75); max-width: calc(var(--fvn-safe-width)*0.9); width:auto; object-fit:contain; object-position:center bottom; filter: drop-shadow(0 16px 22px rgba(0,0,0,.55))`.
- Size is therefore 75 % of the safe height times the per-character scale. It is not vh/aspect-aware, and issue #9/the CHANGELOG admit that spacing varies across aspect ratios.
- In CSS the mobile breakpoint `@media (max-width:720px)` overrides the left and right safe values to 8 px. The JS inline vars may win anyway.

**Mirroring:** the inline `portrait.style.transform = scaleX(-1)` is set on the img and the overlay, never on the wrap, so the anchor transform stays clean (L607). Focus and camera math flip `focusX` when mirrored.

**Ordering:** `renderState` sets `zIndex = total - index` (L738). The first entry in `state.portraits` is on top. The portraits are sorted by library array order, which is set by drag in the Director (`reorderCharacterLayer`, L2920). A spotlit portrait gets `total+100`. There is **no auto-layout**: x positions are entirely manual, and overlap is open issue #9.

**Focus/dim (Spotlight):**
- `.fvn-stage--spotlight-active` on the stage.
- The speaker wrap gets `--fvn-spotlight-scale:1.045; brightness(1)`.
- The others get `--fvn-spotlight-scale:.975; filter:brightness(.28)`.
- The wrap transitions `opacity 240ms, transform 260ms, filter 280ms` (CSS L3337-3370).
- This is the VN "non-speaker dim", but it is manual only.

**Background effect:** the `.fvn-stage__dimmer` covers the safe rect only, not the full screen.
- Dim: `rgba(0,0,0,var(--fvn-dim-level))` with levels small/medium/large = .32/.5/.66.
- Blur: `backdrop-filter: blur(2|5|10px)`.
- "focus" combines dim and blur.
- Edges are feathered with two intersecting linear-gradient `mask-image`s: 44 px for medium, 120 px for large.
- Transition is 700 ms ease-in-out.
- Activation is `manual`, `auto` (when any portrait is present) or `camera` (while focused).

**Entrance/exit:** pure CSS transitions, no WAAPI. A new wrap starts at `opacity:0; translate(-50%, calc(-100% + 28px))`. On the next rAF `--visible` is added, which settles it at `opacity:1, translateY(0)` over 240/260 ms ease, so the portrait rises 28 px while fading in. Exit adds `--exiting`, which returns it to the start transform with `!important`, then `setTimeout(remove, 280)` (L726). A re-show during the exit cancels the timeout.

**Variant transitions** (`runVariantTransition`, L439, WAAPI): the previous animation is cancellable through `wrap._fvnVariantTransition.cancel()`, which cancels timers and animations, swaps the image and cleans up. Timings:
- flip: `perspective(700px) rotateY(0→90deg)` over 190 ms ease-in, src swap, then `-90→0` over 220 ms.
- blur: `opacity 1→.18, blur 0→9px` over 360 ms, then back over 520 ms.
- flash: `brightness 1→2.7` plus a white drop-shadow over 125 ms, swap at 115 ms, back over 215 ms.
- dissolve: opacity 1→0 over 360 ms, then 0→1 over 420 ms. This is a fade through transparent, not a crossfade.

All of them use `fill:"forwards"` and preserve `scaleX` mirroring by prefixing the base transform.

**Silhouette reveal** (a neat trick, CSS L1866-1923): `@property --fvn-silhouette-reveal <percentage>`. The overlay img uses `filter: brightness(0)`, and its `mask-image` gradient goes from transparent above `reveal−18%` through .2/.58 alpha to opaque at `reveal`. Toggling the class animates the registered custom property: 115%→0% over .7 s to silhouette, and back over 3 s to reveal. The result is a feathered top-to-bottom wipe with no JS.

**Camera:** `.fvn-stage__camera-world` gets `transform: translate(calc(var(--x)*100%), calc(var(--y)*100%)) scale(var(--zoom))`, transitioning over 700 ms `cubic-bezier(.22,.8,.25,1)`. The descriptor is synced as `targetPortraitId + focusX/Y + framing`, and **each client resolves the pixel transform against its own stage rect** (`resolveCameraTransform`, L371). It is re-resolved after image load and on safe-area changes.

**Idle motion, breathing, emotion filters:** none exist. "Variants" are separate images, which act as the emotion system.

### Image handling

- **Source chain** (`getDisplayImage`, L3122): the active variant's image, else `character.image`. The resolved path is copied into the portrait snapshot inside `stageState`. There are no Actor or token image fallbacks; issue #10 asks for "add from Actor".
- **Preloading:** none. The `<img src>` is set at show time. Camera and nameplates re-run on the `load` event (L665, L747).
- **Alpha / opaque-row scan** (`nameHeadDistance`, L74):
  - Draws the image into a canvas whose longest side is **≤128 px**, with `willReadFrequently`.
  - Scans rows top-down for the first pixel with **alpha > 32**, giving `top = y/h`.
  - Caches by `currentSrc` in a Map of **at most 64** entries (FIFO eviction).
  - CORS-tainted images fall back to `top = 0`.
  - The result is combined with the `object-fit:contain` content height, `min(offW/natW, offH/natH)*natH`, to put the nameplate just above the visible head: `contentHeight*(1-top)*scale`.
  - It is used only for nameplates. Layout, hit-testing and bounds do not use it.

  ```js
  const f = Math.min(1, 128 / Math.max(img.naturalWidth, img.naturalHeight));
  c.width = round(nw*f); c.height = round(nh*f); ctx.drawImage(img,0,0,c.width,c.height);
  outer: for (y…) for (x…) if (px[(y*w+x)*4+3] > 32) { top = y/h; break outer; }
  ```
- **Aspect:** governed by height (75 % of the safe height), with a max width of 90 % of the safe width.
- **Non-transparent images** just render as rectangles. There is no detection or masking.
- **Video/webm:** not supported. Elements are `<img>`, and the FilePicker is `type:"image"`.
- **Asset "performance" meter** (L2604): `new Image()` for the dimensions plus `fetch HEAD` for content-length. Estimated decoded memory is `w*h*4`. Score = `decodedMB*1.45 + max(0, MP-4)*3`. The preset score adds blur/camera/count penalties, and there is a warning above 12 MP. This only helps the GM.

### Sync & permissions

- **Single source of truth:** the world setting `stageState`. Every write goes through `VisualNovelAPI.commitState` (L4018), which **rejects non-GMs** and then calls `game.settings.set`. Foundry broadcasts the change and every client's `onChange` calls `renderState`. **No socket is used.**
- **Players are view-only.** There is no request flow and every API method gates on `game.user.isGM`.
- **Late joiners** render `stageState` on `ready`, so they get the state for free.
- **Multiple GMs:** last write wins, with no locking. Scene-activation clearing is deduplicated through `userId`.
- **Optimistic local render:** `resetCamera` (L4356) calls `renderState` locally before the set. `currentState` (L126) holds what is actually on screen so that resize observers don't resurrect stale camera state while a set is in flight. That race is documented in the comment at L273-281.
- The renderer is a **keyed diff**:
  - Elements are keyed by `data-portrait-id`.
  - Existing wraps are updated in place.
  - Missing ones animate out.
  - Exits are cancelled if the portrait reappears.

  This makes every broadcast idempotent and cheap.
- The API is unrecognised by the author as public (issue #6 asks whether `getState()` etc. are stable). There is **no hook on commit**, so external tools have to poll.

### Speaking indicators and text

None. There are no chat hooks, no speaker detection, no typing indicator and no typewriter or text box. The only "speaker" concept is the manual **Spotlight** (`toggleSpotlight`). Nameplates are absolute divs. With `nameBehavior:"floating"` they are moved out of the camera-world into the stage root and tracked per rAF for 850 ms after a camera change (`trackNameplates`, L106), clamped inside the stage so they stay readable while zoomed. Their styles are framed, minimal or outline (`-webkit-text-stroke` + `paint-order`) at 18/24/32 px, and the font list is pulled from `FontConfig.getAvailableFontChoices()`.

### UX / controls

- **Scene control button** (token layer) opens the Director (raw DOM panel, draggable/resizable/minimisable, editor mode resizes it, FilePicker forced to z 1000).
- **Director** works with pool/presets, scene bindings ("create presets from scenes"), drag-to-reorder layers, a per-card X/Y %, a variant picker with ≤6 "Quick Variants", a transition select, and background/camera/names controls. Right-click context menus are custom divs (L1834).
- **Live editor preview:** the edited character is rendered on the real stage as `__fvn-preview__`, with `pointer-events:auto`, a dashed outline and a grid. It supports drag-move, corner scale handles (distance-ratio scaling from the bottom anchor) and a draggable/resizable 16:9 "Zoom Frame". All of these use pointer capture on window listeners (L788-968). Other clients see nothing because it is local DOM only.
- **Quick Access palette:** a draggable 48 px launcher with per-character show/silhouette/spotlight/focus buttons and quick-variant slots. Optional touch mode works as select-then-act.
- **Keybindings:** `previousCharacter`, `nextCharacter`, `showQuickAccessCast`, `hideQuickAccessCast`, `selected-{toggle|spotlight|silhouette|focus}`, `selected-variant-1..6`, and for slots 1-10: `toggleSlot{n}`, `slot-{n}-{spotlight|silhouette|focus}`, `slot-{n}-variant-1..6`. All are unbound.
- **Macro installer:** creates 14 or 114 script macros in a flagged folder. Existing macros are matched by flag, never by name.
- **No Token HUD integration.**
- **Public API** (`globalThis.CastAndScene`):
  - Show/hide: `show(charOrId, overrides)`, `hide(id?)`, `hideAll`, `clearStage`, `showAll(tabId?)`, `showQuickAccessCast`.
  - State: `getState`, `commitState`.
  - Toggles: `toggleNames(force?)`, `toggleDim(force?)`, `toggleSilhouette(id, force?)`, `toggleSpotlight(id, force?)`, `resetSpotlight`, `resetCamera`, `focusCharacter(id)`.
  - Background: `setDimMode`, `setDimFeather`, `setBackgroundEffect`, `setBackgroundIntensity`.
  - Slots and navigation: `getQuickAccessCharacters`, `toggleSlot(n)`, `controlSlot(n, action)`, `controlSelected(action)`, `selectQuickVariant(v, slot?)`, `next/previousCharacter`.
  - Controls and macros: `controlDefinitions`, `runControl(id)`, `showMacroInstaller`, `installControlMacros`.
  - Misc: `escapeHtml`, `showReleaseNotes`, `startTutorial`.

### Performance tricks; known bugs and issues

Tricks:
- The probe is downscaled to 128 px, run once per asset and LRU-ish cached.
- Safe-area updates are rAF-coalesced and driven by `ResizeObserver` instead of polling.
- Camera and spotlight use only CSS transforms and filters on wrappers, with transitions handled by the compositor.
- The keyed DOM diff never rebuilds portraits.
- Variant WAAPI animations are cancellable, so rapid swaps don't stack.
- `isolation:isolate` is set on visible wraps.
- Performance tokens (`performanceRefreshToken`) discard stale async metric results.

Weak spots:
- `backdrop-filter` blur over the canvas is expensive.
- `drop-shadow` filters are applied on large imgs.
- `filter: brightness` on whole wraps re-rasterises them.
- `nameHeadDistance` / `trackNameplates` call `getBoundingClientRect` per frame for 850 ms.
- Full arrays of the library/pool are rewritten on every edit, since everything is a world setting.

Issues:
- **#9 (open):** multiple images overlap, with no auto side-by-side layout.
- **#10 (open):** no way to add from the Actors tab or token art.
- **#6 (open):** OBS/stream overlay as a separate layer. In 1.2.0 the stage stays visible under Monk's Common Display `body.hide-ui` because `syncDisplay` forces `display:block !important` through a MutationObserver on the body class (L118, L177). The issue also asks for a commit hook, stable API, and addressing by id instead of the per-client palette tab.
- **#1 (closed):** a request for an API to create/update characters from Actor UUIDs, ad-hoc portraits, and per-player local name toggles. None of it is implemented.
- **#2 (closed):** light theme and resize.
- **#4/#5 (closed):** shortcuts and precise X/Y, both shipped in 1.2.0.

Code-level hazards:
- No preload, so the first show pops in while the image loads.
- Slot addressing depends on the GM's selected palette tab.
- The camera stores a `targetPortraitId` but resolves it per client, which is good, yet the fallback `x/y/zoom` is in GM pixels.
- The inline `--fvn-safe-*` vars override the mobile CSS rule.

### Clever ideas worth reusing / things to avoid

Reuse:
1. **A safe-rect stage as a fixed element whose `inset` comes from measured UI rects**, published as CSS vars, ResizeObserver + rAF, re-observing on Foundry render hooks. For Talking Heads, add `#players`, `#chat-notifications`/the chat popout and `#hotbar` collapse handling, and for a canvas renderer convert the vars to a PIXI/WebGL viewport.
2. **Bottom-centre anchoring** with `translate(-50%,-100%)`, `transform-origin: center bottom`, scale via a CSS var, and mirroring on the inner img only.
3. **Sync a descriptor rather than pixels:** a target id + normalised focus point, resolved on each client against its own viewport.
4. **Keyed diff renderer with cancellable exits**, keeping a `currentState` snapshot so observers never re-read a setting mid-flight.
5. **`@property`-animated mask gradient** for feathered wipes (silhouette reveal). For a depth-map shader the WebGL equivalent is trivial and more flexible: reveal driven by depth or y.
6. **Cheap alpha-bounds probe.** We should extend it to the full bbox (top/left/right/bottom) and to the per-row horizontal centroid, so the head x can drive the nameplate and focus. Better still, precompute it once at import and store it next to the depth map.
7. `updateScene` with `changes.active && userId === game.user.id` as a duplicate-free "scene activated" trigger.
8. Spotlight values (1.045 / .975 scale, brightness .28, ~260 ms) are a sane starting point for dimming non-speakers.
9. Macro install matched by flag, not by name. Keybindings registered unbound.

Avoid:
- Storing the live stage in a world setting.
  - It works, but every change is a DB write.
  - There is no transient state (typing, hover).
  - It is GM-only.
  - We need a socket for ephemeral speaking/typing events (player → GM relay), and a setting or scene flag only for the persistent cast.
- Manual x placement only. Do auto-distribution (issue #9).
- Image paths duplicated in snapshots, and no Actor link (issue #10). Key portraits by Actor UUID.
- No preloading. Preload and `decode()` before the entrance animation.
- No commit hook or stable API (issue #6). Fire `Hooks.callAll("talkingHeads.update", state)`.
- Raw-DOM megaclasses and an append-only CSS with many overrides of the same selector.
- `backdrop-filter` blur on large areas.
- No idle life at all. Our 2.5D parallax/breathing layer is a clear differentiator.

---

## Theatre Inserts (fvtt-module-theatre v3.3.0, verified v14) — engineering teardown

Repo HEAD `e514394` ("update verified version to 14", 2026-08-14). Code read directly; runtime behaviour not executed. Line numbers refer to `src/scripts/Theatre.js` (T), `src/scripts/theatre-helpers.js` (H), `src/module.js` (M).

### File map
- `src/module.json` — id `theatre`, compat 13–14, requires libWrapper + socketlib; classic `scripts` list (gsap, PixiPlugin, ScrollToPlugin, SplitText at `greensock/dist/*` — not in repo, relies on Foundry's bundled GSAP globals; `fontsloader.min.js`; `pixi-gif.js` v2.1.1) + `esmodules: module.js`.
- `src/module.js` — all Foundry hooks (chat pre/create/render, renderChatLog init, sidebar collapse, sheet header buttons, actor context menu, combat, updateActor, scene control).
- `scripts/Theatre.js` — the singleton: DOM injection, PIXI dock, sockets, insert lifecycle, typing, emotes, narrator, all mouse handlers.
- `scripts/theatre-helpers.js` — static helpers: `reorderInserts`, animation-syntax parser, ease table, fonts, default emote + rigging tables (~1000 lines of data), char splitter (CJK line-break rules), nav bar stage, text fly-in/standing animations, `resizeBars`.
- `scripts/settings.js` — world/client settings + keybindings.
- `scripts/socket.js` — socketlib registration (`theatreSocket`).
- `scripts/API/api.js` — thin wrapper over helpers, exposed as `game.modules.get('theatre').api`.
- `scripts/TheatreActorConfig.js` — ApplicationV2 (HandlebarsApplicationMixin) per-actor config (name, align, base insert, emote images, custom emotes).
- `scripts/TheatreActor.js` — `{actor, navElement}` record for staged actors.
- `scripts/KHelpers.js` — tiny DOM utils (addClass, insertBefore, offset, style, seekParentClass).
- `scripts/spotlight-integration.js` — Spotlight Omnisearch add/remove-from-stage actions.
- `templates/emote_menu.html`, `templates/theatre_actor_config.html` — emote picker, actor config form.
- `styles/theatre.css` — 1743 lines, ~760 of them 153 `@font-face` rules; then bar/dock/narrator/nav/emote-menu CSS.

### Data model
**Actor flags `flags.theatre`** (read in `_getInsertParamsFromActorId` T1632, written by config form + `_removeInsert` T3729):
- `name: string` (display override; else `getActorDisplayName` honouring "anonymous"/CUB hide-names, H730)
- `baseinsert: string` image/video path (fallback `actor.img`, then `icons/mystery-man.png`)
- `optalign: "top"|"bottom"` (default `"top"` = portrait bottom sits on top of the text bar; `"bottom"` = portrait runs behind the bar to screen bottom)
- `disabledefault: bool` — don't merge default emotes
- `emotes: { [emoteName|customN]: { insert?: path, label?, image?, custom?: true, settings?: {...} } }` merged with `getDefaultEmotes()` (H885) via `mergeObject`
- `rigging.resources: [{name, path}]` (custom overlay sprites; see bug below)
- `settings: { emote, textflyin, textstanding, textfont, textsize, textcolor }` — last-used per-actor state, persisted on *local* exit by the owner (`actor.update` in `_removeInsert`, T3733). This is the only persistence of stage state.

**Insert runtime object** (pushed in `_createPortraitPIXIContainer` T2354): `{imgId:"theatre-<actorId>", dockContainer, portraitContainer, portrait, label, typingBubble, name, emote, textFlyin/Standing/Font/Size/Color, exitOrientation, nameOrientation, mirrored, optAlign, tweens:{}, order, renderOrder, decayTOId, deleting}`. Stage = `Theatre.instance.stage[theatreId] = TheatreActor` (nav bar), dock = `portraitDocks[]`.

**Settings** (settings.js): world — `gmOnly`(false, reload on change), `theatreStyle` ("textbox"|"lightbox"|"clearbox"), `theatreImageUsePercent`(false), `theatreImageSizeUniform`(false), `theatreNarratorHeight`("50%"), `nameFont`(Riffic / lang font), `nameFontSize`(44), `textDecayMin`(30 s), `textDecayRate`(1 s/char), `autoHideBottom`(true), `suppressMacroHotbar`(true), `suppressCustomCss`(""), `showUIAboveStage`("none"|left|middle|both), `removeLabelSheetHeader`(false), `ignoreMessagesToChat`(false), `quoteType`(1). Client — `theatreImageSize`(400 px), `theatreImageSizePercent`(0.7), `showActorsOnTop`(false), `debug`(false), `motdNewInfo`. Note the max-height settings are **client** scope while positions are synced in absolute pixels (see bugs).

### Lifecycle
- `setup` (M538): `new Theatre()` → fonts (`getFonts` uses FontsLoader), `registerSettings`, API export, `registerKeybindings`.
- `renderChatLog` (M495): `theatre.initialize()` (T115) — guarded by `_initialized`/`#theatre-group` because v14 re-fires renderChatLog on sidebar tab swaps; skips `chat-popout`. Calls `_injectHTML`, `_initSocket`, binds `window.resize`, sends `reqresync "any"`.
- `_injectHTML` (T140): appends `#theatre-group` to `<body>` containing `#theatre-dock` (PIXI canvas), `#theatre-bar` (with `#theatre-prime-bar` / `#theatre-second-bar`), `#theatre-narrator` (backdrop + content), `#theatre-tooltip` (second 140×140 PIXI app for emote previews). Injects nav bar, emote/suppress/narrator buttons, quote/delay/resync buttons and a "chat cover" portrait image next to `#chat-message`; binds keydown/keyup/focus listeners on the textarea.
- `renderChatInput` (M114): v13/v14 moves the chat input between sidebar and `#chat-notifications`; module re-parents its controls with jQuery and calls `resizeBars`.
- `collapseSidebar` (M107) and window resize → `resizeBars` (H2952): after a 250 ms timeout sets bar width to `calc(100% - sidebarWidth)`, recomputes dual-bar widths, debounced `reorderInserts`. `handleWindowResize` (T5635) resizes the renderer to the dock's CSS size.
- Other hooks: `preCreateChatMessage`/`createChatMessage`/`renderChatMessageHTML` (text routing, below), `getActorSheetHeaderButtons` + `getHeaderControlsDocumentSheetV2` (Configure / Add-to-stage), `getActorContextOptions`, `createCombat`/`deleteCombat` (suppressed opacity 0.2→0.05), `updateActor` (relabel only), `getSceneControlButtons` (suppress toggle for gmOnly players), custom hooks `theatreDockActive(count)` and `theatreSuppression(bool)` (hide `#players`/`#hotbar` + custom selectors via `.theatre-invisible`), libWrapper on `ui.ARGON.toggle`.
- Teardown: none at module level. Per insert `_destroyPortraitDock` (T2271) kills tweens, destroys children, splices `portraitDocks`, restores hidden UI.

### Rendering
**PIXI app** (`_initTheatreDockCanvas` T2118): `new PIXI.Application({backgroundAlpha:0, antialias:true, width: body.offsetWidth, resolution: devicePixelRatio if core pixelRatioResolutionScaling})`; **ticker stopped**. Its own WebGL context, separate from Foundry's canvas.

**Scene graph per insert**: `app.stage → dockContainer → { portraitContainer (pivot at centre) → [Sprite portrait, rigging emote sprites], label: PIXI.Text, typingBubble: Sprite(typing.png 55×55), debug graphics }`. Name label style: `nameFont`, 44 px, white fill, black 2px stroke, drop shadow, word-wrap to box width; font size shrinks with insert count (`reorderInserts` H80–95).

**Render loop** (`_renderTheatre` T2160): manual `ticker.update(time)` then `renderer.render(insert.dockContainer, {clear:false})` per insert in `portraitDocks` order (array order = z-order). `requestAnimationFrame` only while `renderAnims > 0`. `_addDockTween`/`_removeDockTween` (T2195/T2237) keep a ref-count of live tweens keyed per insert (`insert.tweens[tweenId]`, replacing same-id tweens). Nothing renders when idle.

**DOM/CSS**: `.theatre-group{pointer-events:none}`; `.theatre-dock` absolute full-screen, `height:99.5vh`, `z-index:30`, pointer-events none; `.theatre-bar` absolute, `height:160px`, `top:calc(100% - 160px - 0.5vh)`, `width:calc(100% - 302px)`, z 30. Bars slide via CSS `transition: width/left/opacity .5s` by setting `left:-100%`/`200%`. Only text boxes get `pointer-events:all`; all insert interaction is through the HTML text box under the portrait, never the canvas. `showUIAboveStage` adds `.z-higher` (`z-index: calc(var(--z-index-app)+1)`) to `#ui-left/#ui-middle`.

**Layout / anchoring**: the HTML bar is the layout engine. 1 insert → prime bar 750px left; 2 → "dual dock" (prime left + second right, each `min(barWidth/2, 650)`, name orientation right for the second); ≥3 → all text boxes in prime bar as flex children (`_addTextBoxToTheatreBar` T3366). `reorderInserts` (H15) reads each text box's `KHelpers.offset().left` and tweens `dockContainer.x` to it (right-oriented inserts align to the box's right edge), `y = dockHeight − (optAlign=="top" ? barHeight : 0) − portraitHeight`. GM injects left, players right (`activateInsertById` T4868; shift forces right).

**Sizing** (`_setupPortraitContainer` T2445): `maxHeight = usePercent ? innerHeight*pct : px`; scale down if taller (or always if uniform), aspect preserved; sets `dockContainer.width/height` (a PIXI scale setter — see #203).

**Entrance/exit** (GSAP 3 via legacy `TweenMax`/`Power4` aliases + PixiPlugin `pixi:{}`): enter = container placed off-screen at `-portWidth` or `dockWidth+portWidth`, alpha 0, then after 100+500 ms debounce `reorderInserts` tweens `{x, alpha:1}` 1 s `Power4.easeOut`. Exit (`_removeInsert` T3714): text box CSS fade, `containerSlide` tween to `x ± width, alpha 0` 1 s, destroy after 1000 ms, reorder after 750 ms.

**Speaker emphasis** (no dimming of non-speakers exists): on each message (M347–402) the speaker's text box gets `.theatre-text-box-lastspeaking` + player-colour gradient/box-shadow; `renderOrder=999999` and re-sort so it draws on top; `portraitPop` scale 1.05 yoyo 0.25 s; `portraitFlash` tint to lightened user/text colour yoyo. The local "speaking as" label pulses tint white↔`0xff6400` infinitely (`nameSpeakingPulse`, T4821).

**Mirroring/moving**: `_mirrorInsert` tweens `portraitContainer.scaleX` ±1 (0.5 s). Drag on text box (`handleTextBoxMouseDown/WindowMouseUp` T6024/T5943) moves `portraitContainer` within a clamped box, tween 0.5 s `Power3`; dblclick resets; keybind nudges ±50 px. Push to front/back, swap, move reorder the **text box DOM nodes**, then `reorderInserts` derives x. Order is `insert.order = leftPos`.

**Idle motion**: none for portraits — static sprite. Motion only from typing bubble (`typingAppear` scale, `typingWiggle` rotation ±10° yoyo 0.5 s, `typingBounce` y yoyo 0.25 s, T1478–1545) and emote rigging.

**Emote animations**: emote = optional replacement portrait (`emotes[x].insert`) + rigging overlays. Rigging uses a string DSL parsed by `verifyAnimationSyntax` (H391): `res|dur;(adv opts);prop:from,to;...|dur;...`, e.g. `"happy|1;(ease:elastic);x:80%,80%;y:0%,25%;alpha:0,1"`. `%` values are relative to portrait size (`formatTweenParams` T2050). `addTweensFromAnimationSyntax` (T4612) adds an anchored sprite to `portraitContainer` (so it mirrors with the portrait) and one TweenMax per section; `repeat:-1` gives loops (tears, sweat). Assets: 37 bubbles + 30 effect PNGs (H802).

### Image handling
Resolution chain: `flags.theatre.emotes[emote].insert` → `flags.theatre.baseinsert` → `actor.img` → mystery-man. Loading is `PIXI.Assets.load(path)` per path (`_addSpritesToPixi` T3068), cache keyed by path; pre-staging: `addToNavBar` → `stageInsertById` (T3123) loads base + all emote images + **all ~67 default rigging PNGs** and broadcasts `stage` so every client preloads too. `foundry.canvas.srcExists` checks on texture replacement. Non-transparent images are drawn as-is (no masking/fade). GIF: pixi-gif registers an Assets extension → `AnimatedGIF` (detected by `.animationSpeed`, then `.clone()`), added v3.1.0 (#181). Video: config picker allows `imagevideo`, Assets yields a video texture; no explicit play/loop handling. Because the canvas only renders while tweens run, GIF/video frames only appear while some tween is active (in practice the infinite name pulse) — inferred from code, unverified. External/CORS-hosted art fails (#185).

### Sync & permissions
socketlib `executeForEveryone("processEvent", {senderId, type, subtype, data})` (T523), handled in `_initSocket` (T465); sender also receives its own packets (it's "everyone") — handlers mostly no-op on duplicates (`getInsertById` guard).
- `sceneevent` subtypes (T915): `enterscene{insertid, emotions, isleft}`, `exitscene{insertid}`, `positionupdate{insertid, position{x,y,mirror}}`, `push{insertid, tofront}`, `swap`/`move{insertid1, insertid2}`, `emote{insertid, emotions{emote,textflyin,textstanding,textfont,textsize,textcolor}}`, `addtexture{insertid,imgsrc,resname,emote}`, `addalltextures{insertid,imgsrcs,emote,eresname}`, `stage{insertid}`, `narrator{active}`, `decaytext{insertid}`, `renderinsert{insertid}`.
- `typingevent{insertid, emotions}`; `reqresync` subtype `any|gm|players`; `resyncevent` subtype `gm|player` `{targetid, insertdata[{insertid, position, emotions, sortidx}], narrator}`.
- Permissions are checked **only on the sender** (`remote` flag bypasses): stage/remove/mirror/move/decay need actor OWNER (level 3) or GM (`isActorOwner` T1703); swap/move/push also refuse to displace inserts not "player owned" (`isPlayerOwned` T1729). Receivers trust everything ("Do we even need verification?" T526). `gmOnly` hides controls for players.
- Late joiners: on init send `reqresync any`; any client with an active dock answers with full state (`_processResyncRequest` T716), first answer wins (5 s window), rebuild with 1600 ms + 1000 ms timeouts (T781–883). GM resync button sends `players` → everyone wipes and rebuilds from GM state. No server-side truth (no flags/settings hold the stage).
- Multiple GMs: narrator bar is a per-client "speakingAs" shim; code comment T5772 admits another GM activating a character collapses the other GM's narrator.

### Speaking indicators and text
- Typing: `handleChatMessageKeyDown` (T5738) throttles to one `typingevent` per 3 s (ignores Enter/Alt/Shift/Ctrl); receivers show the bubble on the typer's insert and clear after 6 s (`setUserTyping` T1416). Ctrl held = OOC cover state. It also manually dispatches module keybindings from inside the textarea (`KeyboardManager._getMatchingActions`), since core keybinds don't fire in inputs.
- **Speaker routing**: `preCreateChatMessage` (M187) on the author rewrites `speaker.alias` to the insert label, style IC, adds `flags.theatre.theatreMessage`, optional auto quotes; Narrator alias for narrator. It does **not** clear `speaker.token/actor` (issue #200: selected token also "speaks"). On every client, `createChatMessage` (M290) picks the insert from `usersTyping[authorId].theatreId` — i.e. from the last typing/activate packet, not from the message. Skips rolls, `emote`, OOC, `@UUID[...]` embeds, any `<div>` HTML, and `/`-commands; strips v14 `<p>` HTML to plain text.
- Text box: per-insert HTML `div` in the bar; `splitTextBoxToChars` (H1848) builds spans (word-grouped divs for Latin, Kinsoku Shori for ja/cn, KS X 26300 for ko). Fly-in (H2612) = GSAP `from` with stagger 0.05 s: typewriter, fadein, slidein, scalein, fallin, spin, spinscale, outlaw, vortex, assemble. Standing (H2409) = self-recursive per-character tweens: impact, quiver, wave, fade, excited, violent, bubbly, spooky, insane (several infinite at 25–100 ms per char). Font family/size (3 sizes ×0.5/×1/×1.5)/colour per insert via emote menu. Polyglot scrambling supported. Auto-decay: `max(decayRate*chars, decayMin)` then slide-down fade (`decayTextBoxById` T4928).
- Narrator bar (`toggleNarratorBar` T5073): GM-only; horizontal band at `narrHeight` with a black gradient backdrop whose width animates 0→100% via CSS; text goes through the same splitter/fly-ins; state in DOM attributes on `#theatre-narrator`.

### UX / controls
Nav bar of 36 px actor thumbnails (drag-reorder, wheel scroll; moves to `#ui-top` when >5 and `showActorsOnTop`). Nav item: LMB activate/toggle speaking-as (Alt = default emotions, Shift = force right); RMB inject/remove, Ctrl+RMB unstage. Text box: LMB-drag move portrait, dbl-click reset, Ctrl+LMB decay, Shift+LMB push left, Alt+LMB activate; RMB+Ctrl remove, Shift+RMB push right / swap, RMB-then-RMB move, RMB on itself = mirror. Buttons: narrator (GM), emote menu, suppress, delay-emote (apply emote on send), auto-quote, resync. Keybinds: Esc unfocus, Alt+Enter stage owned, Shift+Enter stage selected, Alt+N narrator, Alt+R flip, Alt+Z/C/S/X nudge, Ctrl+1..0 activate staged, Ctrl+Alt+1..0 remove. Sheet header + Actor directory context menu "Add to stage". Public API (`game.modules.get('theatre').api`): `reorderInserts, setDebug, verifyEase, verifyAnimationSyntax, getFonts, getActorDisplayName, getActorEmotes, getActorRiggingResources, getDefaultRiggingResources, getDefaultEmotes, splitTextBoxToChars, onConfigureInsert, onAddToNavBar, addToNavBar, removeFromNavBar, isActorStaged, clearStage, textStandingAnimation, textFlyinAnimation`. Real control surface is `window.theatre` / `Theatre.instance` (`activateInsertById`, `injectLeftPortrait`, `removeInsertById`, `setEmoteForInsertById`, `toggleNarratorBar`, `mirrorInsertById`, `updateSuppression`, …); no clean "show/hide insert" API (#201).

### Performance; known bugs
Tricks: render-on-demand ref-counted loop; ticker stopped; one renderer, per-insert `render(container,{clear:false})`; preload on staging; debounced reorder; WebGL default (non-preserved) drawing buffer means frames start clear. Costs: ~67 rigging PNGs preloaded per actor; infinite per-character DOM tweens for "standing" text; full container destroy/rebuild on every emote change (`_clearPortraitContainer` T2991); `renderEmoteMenu` re-renders a Handlebars template on every activation.

Code bugs spotted: `getActorRiggingResources` references undefined `defaultRiggingResources` (H790) → throws for actors with custom `rigging.resources`; `removeInsertById` does `name = name.toLowerCase()` on global `window.name` (T3642); `isInsertMirrored` uses `getInsertByName(id)` (T4470); `if (data.insertid == this.speakingAs);` stray semicolon (T1065/1111); `params.emote.settings` typo in `_getInitialEmotionSetFromInsertParams` (T4729+, throws if an emote has settings); resync type compare `("gm"==this.resync.type)==type` is always false.

Issues: #190/#186 v13 broke `renderChatLog` (`getElementsByClassName` of null) and v13.347 chat-input moves removed the UI — root cause: DOM injection into core chat markup; #206 v14 auto-quotes hid text (fixed 3.4.2); #200 token + staged actor both speak; #180 position offset between clients after move/flip (pixel coords + client-scoped size); #203 distorted proportions on resize (likely `dockContainer.width=` scale setter); #117 left camera dock covers inserts; #14/#202 no vertical offset setting; #198 custom anchoring; #102/#1/#20 video/animated inserts long requested; #185 CORS; #120/#174/#161 PF2e chat-card breakage from speaker rewriting; #79 player text not shown under insert; #5 insert shows before text is sent; #110 speaker vs selected token confusion; #57 hide theatre text from log; #143 whispers unsupported (whispers would still show on stage).

### Clever ideas worth reusing / things to avoid
Reuse:
- Render-on-demand with a tween ref-count; separate transparent PIXI app above the UI. For Talking Heads parallax/breathing you will need continuous frames, so keep the idea as a *budget*: run the loop only while any head is visible, cap FPS, pause when suppressed/hidden.
- Layout delegated to HTML flex boxes, then sprites tween to the measured DOM positions — cheap responsive layout and easy CSS theming.
- Percentage-based overlay DSL relative to portrait size; overlays parented to the portrait so mirroring is free.
- Typing indicator as a throttled heartbeat (3 s send / 6 s expire) that also carries the current "speaking-as" + style.
- Speaker pop + tint flash + render-order bump on each line; last-speaker highlight.
- Preload on "stage" broadcast so the entrance is instant on every client.
- CJK-aware text splitting; delay-emote (swap expression at send time).
- Init guard against v14 re-firing `renderChatLog`; manual keybinding dispatch inside the chat textarea.

Avoid:
- Ephemeral peer-to-peer state with first-responder resync and setTimeout chains; prefer a GM-authoritative state in a world setting/flag (or scene flag) that late joiners read directly.
- Receiver-side trust; validate permission on receipt (or route all mutations through the GM).
- Routing chat by "last typing packet"; put the insert id in message flags at `preCreateChatMessage` and clear `speaker.token`/`actor` deliberately (or keep them, but decide).
- Absolute pixel positions over the wire with client-scoped sizes; sync normalized (0–1 of portrait/screen) offsets.
- Container `width/height` setters for sizing (they scale); size sprites, keep containers at scale 1.
- Rebuilding containers on expression change; keep one sprite and swap textures (cross-fade for VN feel).
- Injecting into core chat DOM (broke on v13/v14 twice); use own ApplicationV2 HUD and the documented hooks.
- No dimming of non-speakers and no idle motion exist — both are open design space for Talking Heads (depth-map parallax, sine breathing on scaleY with per-head phase offsets).

---

## Other prior art: live-actors, conversation-hud, game-faces, ViNo

All four were read from source (clones in `scratchpad/research/`). Nothing was run. Line numbers refer to those clones.

### 1. live-actors (mordachai/live-actors v1.3.4, v14 only, last commit 2026-11-14)

#### File map
- `module.json`: esmodule `scripts/live-actors.mjs`, one CSS file, `socket: true`, compat 14/14/14.
- `scripts/live-actors.mjs`: settings registration, every hook, the scene-control toggle and the per-frame fan-out `_audioStateCallback`.
- `scripts/audio-engine.mjs`: getUserMedia, AnalyserNode, 30 Hz poll, gate, hysteresis, viseme classifier.
- `scripts/canvas-animator.mjs`: PIXI token animation (texture swap, bounce, masks, ring/bubble overlays).
- `scripts/talking-heads.mjs`: the DOM talking-head overlay.
- `scripts/video-animator.mjs`: animates the A/V camera tile while the camera is off.
- `scripts/socket-handler.mjs`: raw `game.socket` channel with a 15 Hz throttle.
- `scripts/echo-guard.mjs`: mutes Foundry's own mic broadcast when the table talks on Discord.
- `scripts/asset-cache.mjs`: `browseFolder()`, a promise cache of FilePicker directory listings.
- `scripts/animation-presets.mjs`: bounce presets for tokens, heads and video tiles.
- `scripts/speaker-widget.mjs` + `templates/speaker-widget.hbs`: GM "Pin NPC" token picker (AppV2).
- `scripts/mic-meter.mjs` + `templates/mic-meter.hbs`: live level meter with a gate marker; the only UI for setting sensitivity.
- `scripts/{simple-animation,talking-heads,video-animator}-config.mjs` + `.hbs`: GM config forms. Choosing a preset copies its values into hidden world settings.
- `styles/live-actors.css`: overlay, heads, outline, video-tile overrides, config forms.
- `assets/masks/grunge-{1,2}.webp`: default luminance masks.
- `CLAUDE.md` and `README.md`: architecture notes and the asset naming rules.

#### Data model
- **Scene flag** `live-actors.headPositions` = `{ [userId]: {xPct, yPct} }`, where each value is a fraction of the viewport. The legacy `{x, y}` pixel format is migrated on read (`_posToPx`, l.871).
- There are no actor or token flags. Assets are found by filename, not stored.
- **World settings** (hidden unless marked): `enabled` true, `externalVoice` false (shown), `speakerWidget` true (shown), `disableDuringCombat` true (shown), `mode` "none", `talkingHeads` "always"|"speaking", `headMode` "hybrid", `headWidth` 260, `headAvatarWidth` 200, `headAspectRatio` false, `showHeadName` true, `headNameSize` 0.8, `headMask` grunge-1, `headUseAvatar` true, `headCutout` false, `headOutline*` (false/3/auto/#fff), `headAvatarOutline*` (true/4/false/#fff), `headIndicatorStyle` "none", `headBounceMax` 5, `headAngleMax` 12, `headScaleAxis` "y", `headScaleHigh` 1.4, `headScaleDamping` 0.88, `headIntensity` 3.4, `headMirrorMap` {}, plus matching token (`bounceMax`…) and `video*` sets and three `*BouncePreset` values.
- **Client settings:** `sensitivity` 20, `echoGuardSnapshot` {captured, muted}, `videoClean{Name,Controls,Border}`, `disableAnimations` (requiresReload).
- Echo Guard's "Not now" choice is kept in sessionStorage (`live-actors.echoGuardDismissed`).

#### Lifecycle
- `init` registers the settings.
- `ready` (l.408) runs EchoGuard first, before the `disableAnimations` bail-out. It then initialises SocketHandler, CanvasAnimator, TalkingHeads and VideoAnimator and starts the audio engine.
- `canvasReady` calls `CanvasAnimator.reset()`, clears the widget pin, runs `TalkingHeads.syncScene()` (a full `rebuild()`) and re-checks combat.
- `updateScene` rebuilds only when `diff.flags["live-actors"].headPositions` changed.
- `controlToken`: on the GM, a single controlled non-PC token becomes the GM head and is broadcast as `gmHead`. A second listener calls `prepareToken`.
- `preUpdateToken`/`updateToken` catch a `texture.src` change and call `invalidateTokenArt`.
- Combat create/update/delete hooks pause the module while combat is active on this scene. `createToken`/`deleteToken` invalidate caches.
- `renderCameraViews`/`renderCameraPopout` drive VideoAnimator and `EchoGuard.reassert`.
- **Mounting:** `<div id="lva-talking-heads">` is appended to `document.body`, not `#ui-middle`. It is `position:fixed; inset 0; pointer-events:none; z-index:70`.
- Each head is `position:absolute` with left/top in pixels. With no saved position it defaults to a column at `(10, 60+idx*110)` (l.192).
- There is no hotbar or sidebar awareness and no `collapseSidebar` handling.
- `destroy()` exists but no hook calls it. Toggling the module off only sets `display:none` on the container (`setHidden`).
- There is no `userConnected` hook. A player who joins later does not get a head on other clients until something triggers a rebuild (scene change or a settings save).

#### Rendering
DOM per head (`_createHead`, l.332):

```
.lva-head[data-user-id] (--lva-player-color)
  .lva-head-bubble > .lva-head-dots
  (.lva-head-glow > .lva-head-outline[filter:url(#svg)] >)? .lva-head-frame > img.lva-head-img
  .lva-head-name
```

**Frame**
- Circle by default (`border-radius:50%; overflow:hidden`). With "ratio" it becomes 8px corners, `height:auto` and `object-fit:contain`.
- A mask is CSS `mask-image` with `mask-mode: luminance`, which also drops the circle.
- "Cutout" uses the PNG's own alpha, `overflow:visible`, `contain`.

**Outline**
- An inline SVG filter (`_outlineSVG`, l.311) dilates SourceAlpha, floods it with colour and composites the original on top.
- The filter sits on a wrapper because CSS `filter` runs before `mask` on the same element.
- While speaking, the speaking glow is a `drop-shadow` on `.lva-head-glow`.

**Mirroring**
- `img.style.transform = scaleX(-1)` is applied to the image only, so the frame and glow are not flipped.
- It is set at build time as well as in the tick, so the head never snaps to mirrored on its first word.

**Visibility mode**
- `.lva-mode-speaking .lva-head:not(.lva-speaking){opacity:0}` with a 0.3 s transition.
- There is no ordering, focus or dim logic.

**Motion**
- Motion runs only while the user is speaking. There is no idle motion, no breathing, no blink and no eye movement anywhere in the code.
- `_tick` (l.485) is rAF-driven and stops itself once every head has settled.

**Head tick math**
- `effVol = min(volume·intensity, 1)`. The head bounces only while `speaking && effVol > 0.06`.
- Scale target: `1 + effVol·(scaleHigh−1)` on the chosen axis.
- Bounce: `translateY(-bounceMax·effVol %)`.
- Tilt: `sin(now·0.01)·effVol·angleMax`, a wobble of about 1.6 Hz.
- Scale smoothing is framerate-independent: `tau = −(1000/60)/ln(damping)` and `alpha = 1−exp(−dt/tau)`.
- Offset and angle use a fixed per-frame `LERP = 0.2`, so they do depend on framerate.
- Settle: once |Δ| < 0.001 or 0.05, the head snaps to rest, shows its rest image and is removed from `_targets`.

**Canvas animator internals** (`canvas-animator.mjs`)
- Runs on `PIXI.Ticker.shared`, attached in `_wake` and detached in `_sleep`.
- Visemes are applied by swapping `token.mesh.texture`.
- The fit is computed once from the closed frame (`_applySwapFit`, l.128) and shared by every viseme. Fitting each frame separately made the image jump.
- Dynamic-ring tokens call `token._refreshMeshSizeAndScale()` instead of using the fit.
- Square viseme art gets a default circular `PIXI.Graphics` mask. A `-mask` file is converted from luminance to alpha on a 2D canvas (`_loadMask`).
- The local token's stretch follows the signed time-domain waveform peak (`getWaveformSample`). Remote tokens use the broadcast volume envelope instead.
- The resting angle is read live (`_restAngle` respects `lockRotation`). This is the fix for issue #1.
- Selected viseme tokens are held in the active set with `hold:true`, so each tick re-applies the `-closed` texture after Foundry refreshes the mesh.

**Video animator**
- Injects `.lva-video-frame` into `.camera-view .video-container` when `video.user-camera[hidden]`.
- Sets the tile to `overflow:visible` so the bounce can pop out, hides `.user-avatar` with `visibility:hidden` so it keeps its layout, and uses the same bounce math.

**Viseme mapping** (`audio-engine.mjs`)
- `fftSize` 256 gives 128 bins. The bin width comes from the real sample rate: 187.5 Hz at 48 kHz.
- Bands: oo < 689 Hz, ah 689–2239 Hz, ee 2239–3617 Hz.
- Rules: `high·1.4 ≥ mid` → ee, else `low > mid·1.3` → oo, else ah. Silence → closed.
- The latch holds each shape for 3 frames. An open→open change goes through `closed` for 2 frames (l.158).

#### Image handling
- Images are found next to the token art (`token.texture.src`, falling back to `actor.img`):
  - `{base}[-_]sheet.*`: a 2×2 sheet. Top-left closed, top-right ah, bottom-left ee, bottom-right oo.
  - `{base}[ -_]{closed|oo|ah|ee}.*`, `{base}[-_]mask.*`, `{base}-avatar.*`.
  - Matching is case-insensitive regex against `browseFolder()`, which needs FILES_BROWSE and so runs only on GM or assistant clients.
- Sheets are sliced into blob URLs with `canvas.toBlob` (smaller in memory than data URLs) and revoked on rebuild, except for shared entries.
- All paths go through `foundry.utils.getRoute` (`_route`) so they work behind a route prefix.
- If the avatar `<img>` fails to load (`onerror`), it falls back to the token art.
- Separate frames are not preloaded, so the first swap to a path-based viseme can flash. Sheet blobs are already decoded.

#### Sync and permissions
- One channel: `module.live-actors`. Message types:
  - `animState {userId, tokenId|null, state:{mode, volume, speaking, viseme?}}`: throttled to 15 Hz. After speech ends, 10 more frames are sent so remote heads ease out, then nothing is sent at idle (`SocketHandler.broadcast`).
  - `headPosition {userId, targetUserId, xPct, yPct}`, sent after the GM drags a head and writes the scene flag.
  - `gmHead {userId, tokenId}`.
  - Asset shares: `tokenAssets {imgPath, sheet|visemes|mask}`, `headAssets {userId, sheet|paths}`, `headAvatar {userId, hasAvatar}`, `videoAssets {userId, sheet|paths}`. These are processed before the sender filter so a player also receives their own.
- Only the GM or an assistant browses folders; players rely on these broadcasts.
- The broadcasts are fire-and-forget at discovery time, so a late joiner shows plain token art until the GM rebuilds.
- Multiple GMs: `_collectSpeakers` uses the first active GM (l.249). Any GM's `gmHead` overwrites the last.
- There is no player request flow. Players only send their own audio state.

#### Speaking indicators and text
- Detection: RMS over the frequency bins, noise gate `(1−sens)·0.15`, then a normalised volume.
- Hysteresis: start at 0.05, stop below 0.02 after 10 frames (0.33 s). Analyser `smoothingTimeConstant` is 0.4.
- A suspended AudioContext is resumed on the first pointerdown or keydown.
- `track.onended` forces idle and shows a "mic disconnected" warning.
- The module captures its own getUserMedia stream (independent of Foundry A/V). Foundry's `localStream` is only a fallback, and that stream is never stopped.
- The speaker is the audio source itself: each client's user maps to `user.character`. The GM maps to the pinned token, or else the single controlled token.
- Indicators are a ring (border glow) or a bubble with animated dots.
- No chat hooks and no text display.

#### UX, controls, API
- Token-layer scene control: a toggle whose tooltip is a live status line (`_statusTooltip`) and a "Pin NPC" widget.
- Settings menus for config and the mic meter.
- The GM can drag heads (mousedown/mousemove; positions stored as viewport fractions).
- No keybindings, no macros, no public API.

#### Performance tricks; known bugs
- **Performance:**
  - The ticker or rAF loop runs only while something animates.
  - Settings are copied once at wake (`_wake`) instead of being read each frame.
  - Head elements are cached in `_headParts`, so the tick never queries the DOM.
  - `requestRebuild` is debounced by 100 ms, plus a `_rebuildGen` generation guard against overlapping async rebuilds.
  - The image `src` is reassigned only when `dataset.curViseme` changes.
  - The local-token lookup is cached.
- **Issues:** only #1, still open: mic animation reset token facing to south (reported on 1.3.1). The 1.3.4 code addresses it with `_restAngle`; this was not tested.
- **Bugs found in code:**
  - No re-collection when a user connects or disconnects.
  - Default positions form a vertical column that ignores the hotbar and sidebar.
  - `TalkingHeads._tick` declares `waveFrame` but never uses it.

#### Worth reusing / avoid
- **Reuse:**
  - Viewport-percentage positions, clamped per client.
  - Settle-to-idle with the loop shutting itself off.
  - Framerate-independent damping via tau.
  - The viseme latch with a closed-mouth bridge.
  - Bands computed from the real `sampleRate`.
  - Hysteresis plus a trailing-frame socket.
  - A privileged client discovers assets and broadcasts them.
  - Blob slicing of sheets.
  - The SVG feMorphology outline on a wrapper.
  - A mic meter as the calibration UI.
  - Echo Guard's capture-your-own-stream approach.
- **Avoid:**
  - Mounting on body with z-index 70, with no awareness of the UI layout.
  - Fire-and-forget asset shares that late joiners never receive.
  - The per-frame fixed LERP.
  - Having no idle life at all.

### 2. conversation-hud (CristianVasile23, v6.x, compat **13 only**, last commit 2025-10-16; v14 request #97 is open)

#### File map
- `module.json`: requires lib-wrapper, socketlib and lib-dfreds-ui-extender. One macro pack, restricted to `system: "dnd5e"`.
- `js/init.js`: socketlib/uiExtender/init/ready wiring.
- `js/conversation.js`: the `ConversationHud` facade, which becomes `game.ConversationHud`.
- `js/settings.js`: 13 settings and the migration menu.
- `js/conversation-types/GmControlled/GmControlledConversation.mjs`: the main runtime. Also `GmControlledConversationControls.mjs`.
- `js/conversation-types/Collective/CollectiveConversation.js`: a per-user active-speaker variant.
- `js/hooks/`:
  - `renderLayout.mjs`: mounts the containers and mirrors the hotbar.
  - `chatMessage.mjs`: speak-as.
  - `renderChatMessage.mjs`: avatar swap.
  - `updateScene.mjs`: scene auto-start.
  - `renderSceneConfig.mjs`, `renderTokenConfig.mjs`: injected fields.
  - `renderSettingsConfig.mjs`: settings fieldsets.
  - `migrateData.mjs`.
- `js/sidebar/ConversationSidebar.mjs`: AbstractSidebarTab with a participant list and drag-and-drop.
- `js/sheets/{Conversation,Faction}Sheet.mjs`, `js/sheet-handlers/*`: journal-backed editors.
- `js/forms/*` (9 files): create/edit participant, pull participants from the scene, background, participating users, owned actors, creation forms.
- `js/helpers/*`:
  - Participant normalisation: `processParticipantData`.
  - Drag-and-drop index and indicators.
  - `getActorDataFromDragEvent`: Actor, CHUD, MEJ and image pages.
  - The wildcard token image.
  - Handlebars helpers: `renderParticipantPortrait`, `renderMinimizeButton`.
- `js/utils/EmbeddedComponent.mjs`: a minimal template→innerHTML component.
- `js/migration/*`, `js/types/*` (JSDoc typedefs), `js/constants/*`.
- `css/`: legacy plus `css/v2/` (layout, active-participant, sizes, controls, list, sidebar).
- `templates/`: interfaces, controls, fragments, forms, sheets, six banner shapes.

#### Data model
- The runtime state is **not persisted**. It exists only in memory on each client.
- **Saved conversation:** a JournalEntry flagged `core.sheetClass = "conversation-sheet.ConversationSheet"` and `conversation-hud.type = "conversation-sheet"`. Its page `_chud_conversation_data` (flag `type: "conversation-sheet-data"`) stores JSON in `text.content`. Factions use the same pattern with `faction-sheet-data`.
- **Conversation shape:** `{type: "gm-controlled"|"collective", background, conversation: {data: {participants[], defaultActiveParticipant}, features: {isMinimized, isMinimizationLocked, isSpeakingAs, isBackgroundVisible}}}`.
- **Participant:** `{name, displayName=true, img, imgScale=1, portraitAnchor: {vertical: top|centerVertical|bottom, horizontal: left|centerHorizontal|right}, faction: {displayFaction, factionName, factionLogo, factionBannerEnabled, factionBannerShape, factionBannerTint, selectedFaction}, linkedJournal, linkedActor}`.
- **currentState:** `{currentActiveParticipant}`. The collective type uses `participatingUsersActiveParticipantMap`, serialised as an entries array.
- **Scene flags:** `conversation-hud.sceneConversation` (journal id), `sceneConversationVisibilityOff`.
- **Token flags:** `excludeFromBeingPulled`, `linkedConversation`.
- **Chat message flag:** `chud.customPortrait`.
- **World settings:**
  - `portraitStyle` vertical|horizontal|square|auto, `portraitAnchorVertical` centerVertical, `portraitAnchorHorizontal` centerHorizontal.
  - Booleans: `displayAllParticipantsToPlayers` true, `displayNoParticipantBox` true, `enableSpeakAs` true, `enableMinimize` true, `keepMinimize` false, `clearActiveParticipantOnVisibilityChange` false, `enableSceneConversations` true.
  - `blurAmount` 5 (0–15), `activeParticipant(Faction)FontSize` "regular", `schemaVersion` "".
  - Almost all of these are `requiresReload`.

#### Lifecycle
- `init`:
  - Wraps `JournalEntry.prototype._onClickDocumentLink` with libWrapper, so ctrl-clicking a conversation link starts it.
  - Registers hooks, settings, Handlebars helpers and sheets.
  - Creates `game.ConversationHud`.
- `uiExtender.init` registers the "conversation" sidebar tab.
- `ready` (init.js):
  - A GM polls the other GMs, then the players, with `socket.executeAsUser("getConversation")`.
  - A player asks `executeAsGM`; on `SocketlibNoGMConnectedError` it polls any other user.
  - This is how late joiners recover state.
- `canvasReady` (renderLayout.mjs) **ensures** the two containers exist:
  - `<section id="ui-conversation-hud">` is appended to `#ui-middle`.
  - `<section id="ui-conversation-controls" class="faded-ui">` is inserted as the first child of `#ui-bottom`, above the hotbar.
  - A MutationObserver on `#hotbar` (attributes `style` and `class`) copies the `--offset` variable and the classes `offset lg md sm min` onto both containers. This is how the HUD follows the hotbar's sidebar-collapse offset without handling `collapseSidebar` itself.
- `canvasUnload` disconnects the observer.
- A ResizeObserver on `#ui-bottom` and `#hotbar` places the minimised HUD at `right = hotbarW + (uiBottomW − hotbarW)/2 + 16` (`#updateMinimizedPosition`, l.880).
- `updateScene` with `active:true`, run only by the GM who triggered it, starts the scene's linked conversation.
- Teardown (`removeConversation`, l.176): removes the background from body, empties the HUD and controls with `innerHTML`, and disconnects the ResizeObserver.

#### Rendering
**HUD container**
- `#ui-conversation-hud{position:absolute; top:0; bottom:0; z-index:calc(var(--z-index-canvas)+1); pointer-events:none; transition:transform 250ms}`.
- `:not(.visible){display:none}`. The content area is a centred flex box at `height:50%` with `pointer-events:all`.
- `.offset` applies `translateX(var(--offset))`; `.min` applies `translateX(-70px)`.
- There is a selector typo: `.minm .chud-minimized`.

**Active participant**
- A faction card on the left (168px, banner 165px) and the portrait box.
- Portrait box sizes:
  - vertical `30vw`, max 420, 2:3
  - horizontal `40vw`, max 620, 16:9
  - square `min(30vw, 50vh)`
  - auto: the image is clamped to `min(620px, 30vw, 50vh)`
- The `img` is `position:absolute; height:100%; width:auto`, gets anchor classes, and its inline `scale: imgScale` lets the GM zoom and crop.
- The name is a bottom bar with `backdrop-filter: blur(4px)`. Theme variables come from `#interface.themed.theme-dark/light`.

**Background**
- `#active-conversation-background` is placed on body, using `backdrop-filter: blur(blurAmount px)` over `rgba(0,0,0,.25)`, with an optional cover image.

**Minimised**
- `bottom:16px`, a 124–220px portrait.

**Motion and video**
- Changing the speaker replaces `innerHTML` (`#updateActiveParticipantImage`, l.827). There are no transitions (issue #74), no idle motion and no mirroring.
- Video portraits play muted and looped, but detection uses `split(".")[1]` and lacks webm.

#### Image handling
- `img` comes from the actor or token. The wildcard helper uses the token texture when the prototype contains `*`.
- Missing images fall back to `img/silhouette.jpg`. No preloading.

#### Sync and permissions
- socketlib functions: `createConversation`, `getConversation`, `removeConversation`, `setConversationVisibility`, and `executeFunction({scope: local|everyone|all-gms, type, data, options})`.
- The `all-gms` case is missing its `break` (l.413).
- The GM mutates its local copy and then broadcasts the **whole** conversation as `update-conversation`, which every client re-renders.
- `change-active-participant` is sent to everyone directly from the GM's `onclick`, with no permission check in the handler.
- Minimisation is client-side unless the GM locks it (`set-lock-minimization`).
- Multiple GMs: both poll on ready, and issue #73 reports duplicated instances.

#### Speaking indicators and text
- No audio and no indicator. The GM picks the speaker by clicking.
- With "speak as" on, `chatMessage` (GM only, HUD visible, a participant active) cancels the message and creates an IC message with `speaker.alias` and `flags.chud.customPortrait`.
- `renderChatMessageHTML` swaps the avatar `img` in the next requestAnimationFrame.

#### UX, controls, API
- Controls bar: close, minimise, lock, visibility, speak-as, blur toggle, background, save.
- Sidebar tab: drag-and-drop reorder; drop actors, journals, MEJ pages or image pages.
- "Pull participants from scene": hidden tokens start unchecked.
- Fields injected into token and scene config.
- Public API is the `game.ConversationHud` methods (`startConversationFromJournalId`, `toggleConversationVisibility`, `executeFunction`, …).
- Events via `Hooks.call("chud-conversation-created|updated|removed")`.
- No keybindings.

#### Performance; known bugs
- Every update renders the full template.
- **Code bugs:**
  - Collective `#setActiveParticipant` uses `if (!participantIndex)`, so index 0 becomes −1.
  - Index guards use `length < index`, which lets `index == length` through.
- **Top issues:**
  - #97: v14 compatibility.
  - #91: journals fail when the conversation sheet is set as the default sheet.
  - #87: multiple simultaneous speakers; the author declined.
  - #73: duplicate HUD instances with several GMs.
  - #74: no transitions.
  - #60: a players-only visibility toggle.
  - #69: Safari minimise layout.
  - #84: migration wizard shown to players (fixed).

#### Worth reusing / avoid
- **Reuse:**
  - Mount inside `#ui-middle`.
  - Mirror the hotbar's `--offset` and size classes with a MutationObserver.
  - Put a controls strip in `#ui-bottom`.
  - Save a conversation as journal JSON.
  - Scene-linked auto-start.
  - Pull participants from the scene.
  - Speak-as through a chat alias.
  - Late joiners ask the GM for state.
- **Avoid:**
  - Whole-state broadcasts and `innerHTML` re-renders (no animation is possible).
  - socketlib and three dependencies.
  - Settings that need a reload.
  - Unchecked `executeFunction` calls from any client.

### 3. game-faces (wwwdotfriend, v1.0.1, v13, Oct 2025)

#### File map
- `scripts/game-faces.js`: settings, the Add Portrait AppV2 form, chat commands, style injection.
- `scripts/portrait-manager.js`: flag CRUD (`GameFacesData`).
- `scripts/portrait-display.js`: the bar, the expression picker, a custom right-click config overlay.
- `styles/game-faces.css`, `templates/{add-portrait,portrait-config}.hbs`.

#### Data model
- Actor flag `game-faces.portraits = {portraits: string[], labels: string[], activeIndex}`.
- **Client settings:** `portrait-size` 128 (64–256), `bar-position` top|above-hotbar, `edge-padding` 10, `portrait-gap` 8, `drop-shadow` true, `border-radius` 0.
- **World settings:** `bar-visible` true, `hidden-portraits` [] (ids of the form `${actorId}-${index}`).

#### Rendering and animation
- `#gf-bar` is appended to body: `position:fixed; flex; centred; z-index:80; pointer-events:none`. Items set `pointer-events:auto`.
- Size, gap and position are written into an injected `<style id="gf-style">`. "Above hotbar" is a hard-coded `bottom: calc(100px + 10px)`, re-applied on `renderHotbar` and resize.
- Each portrait is a square `object-fit:cover` image. The only motion is a 0.1 s transform transition. No speaker state and no animation.

#### Sync
- All sync goes through actor flags. `updateActor` re-renders the whole bar when `flags.game-faces.portraits` changes.
- Owners change expressions by clicking (DialogV2 buttons) or with `/gf <label>`. The GM changes the selected tokens' actors.
- `/gft` toggles the bar locally; `/gfa` (GM) toggles it for everyone.

#### Notable ideas and bugs
- **Idea:** a named-expression list stored on the actor and switched from chat. This is a cheap "emotion" API.
- **Bugs:**
  - `render()` never reads `hidden-portraits`, so hiding does nothing.
  - The bar lists every actor in the world that has portraits, with no scene or active-player filter.
  - `{...portraitData}` is a shallow copy, so edits mutate the cached arrays.
  - A player owning several actors gets the first label match.
- Issue #2 (per-portrait visibility) is closed.

### 4. FoundryVTT-ViNo (cswendrowski + p4535992, v1.3.0, last commit 2024-07; #15 "no longer works as of V12")

#### File map
- `src/module.js`: hooks.
- `scripts/ChatHandler.js`: chat → display data, `/vino <mood>` command.
- `scripts/LayoutDrawer.js`: slot layout and GSAP animation.
- `scripts/QueueHandler.js` + `Queue.js`: on-screen slots and queues.
- `scripts/apps/VNOverlay.js`: an Application v1 with `popOut:false`.
- `apps/ActorConfiguration.js`: per-actor emotes.
- `Settings.js`.
- `lib/theatre-helpers.js`: emote list borrowed from Theatre Inserts.
- `styles/vino.css`, `templates/vino-frame.html`.
- GSAP (Text and ScrollTo plugins) is loaded as global scripts. socketlib is registered but never used.

#### Data model
- **Actor flags:** `vino.enabled`, `preferredSide` left|right, `font`, `altdefault` (image), `emotes.<mood>.{image, font, name}`.
- **Message flags:** `vino.mood`, `skip`, `skipAutoQuote`.
- **Settings:**
  - World: `defaultMoods` [mad, sad, joy, fear], `restrictVinoToSameScene` false.
  - Client: `commandKey` "/vino", `defaultFont`, `animatedSecondsPerWord` 0.3, `secondsPerWord` 0.5, `minimumTimeOnScreen` 5, `timeBetweenScrolling` 0.5, `autoQuote` true, quote characters.

#### Rendering and animation
- `#vino-overlay` contains a CSS grid with named areas, 4 columns × (2 rows + spacer):

  ```
  vino-1-L0 vino-1-L1 vino-1-R0 vino-1-R1
  vino-0-L0 vino-0-L1 vino-0-R0 vino-0-R1
  ```

  Row 0 is the front row; row 1 is the back row.
- Slots fill in the order M1, M2, then T1, T2 per side (`LayoutDrawer.addSpeakingActor`).
- Each frame is a portrait (`max-height:18.75rem`, drop-shadow) plus a dark text box.
- jQuery `fadeIn(500)`/`fadeOut(1000)`. Text appears with a GSAP TextPlugin typewriter over `words × animatedSecondsPerWord`.
- A `setInterval` keeps the text box scrolled to the bottom.
- Dwell time is `max(words × secondsPerWord, minimumTimeOnScreen)`. After it, the frame is removed and `QueueHandler.progress()` runs.

#### Sync
- Nothing is synced explicitly. Every client reacts to `createChatMessage` for IC/emote messages (`type` 2/3), so the chat document is the sync channel.
- `restrictVinoToSameScene` compares `user.viewedScene`.
- Extension hook: `vinoPrepareChatDisplayData`.

#### Notable ideas and bugs
- **Ideas:**
  - Chat-driven, deterministic display with no socket traffic.
  - Dwell time from word count.
  - Front/back rows per side.
  - Per-mood image and font.
  - Auto-quotes.
- **Bugs:**
  - Slot typos at l.126 (the T2 branch writes T1) and l.131 (the R-T1 branch writes T2).
  - `progress()` only drains `generalQueue`, so the left and right queues never empty.
  - `addOrQueue` caps by queue length instead of the on-screen count.
  - `timeBetweenScrolling / 1000` is interpreted as seconds.
  - The numeric `message.type` check broke in v12 (#15).
  - Uses deprecated v1 globals (`mergeObject`, `setProperty`, jQuery `html.find`).
