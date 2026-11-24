# Other prior art: live-actors, conversation-hud, game-faces, ViNo

All four were read from source (clones in `scratchpad/research/`). Nothing was run. Line numbers refer to those clones.

## 1. live-actors (mordachai/live-actors v1.3.4, v14 only, last commit 2026-11-14)

### File map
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

### Data model
- **Scene flag** `live-actors.headPositions` = `{ [userId]: {xPct, yPct} }`, where each value is a fraction of the viewport. The legacy `{x, y}` pixel format is migrated on read (`_posToPx`, l.871).
- There are no actor or token flags. Assets are found by filename, not stored.
- **World settings** (hidden unless marked): `enabled` true, `externalVoice` false (shown), `speakerWidget` true (shown), `disableDuringCombat` true (shown), `mode` "none", `talkingHeads` "always"|"speaking", `headMode` "hybrid", `headWidth` 260, `headAvatarWidth` 200, `headAspectRatio` false, `showHeadName` true, `headNameSize` 0.8, `headMask` grunge-1, `headUseAvatar` true, `headCutout` false, `headOutline*` (false/3/auto/#fff), `headAvatarOutline*` (true/4/false/#fff), `headIndicatorStyle` "none", `headBounceMax` 5, `headAngleMax` 12, `headScaleAxis` "y", `headScaleHigh` 1.4, `headScaleDamping` 0.88, `headIntensity` 3.4, `headMirrorMap` {}, plus matching token (`bounceMax`…) and `video*` sets and three `*BouncePreset` values.
- **Client settings:** `sensitivity` 20, `echoGuardSnapshot` {captured, muted}, `videoClean{Name,Controls,Border}`, `disableAnimations` (requiresReload).
- Echo Guard's "Not now" choice is kept in sessionStorage (`live-actors.echoGuardDismissed`).

### Lifecycle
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

### Rendering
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

### Image handling
- Images are found next to the token art (`token.texture.src`, falling back to `actor.img`):
  - `{base}[-_]sheet.*`: a 2×2 sheet. Top-left closed, top-right ah, bottom-left ee, bottom-right oo.
  - `{base}[ -_]{closed|oo|ah|ee}.*`, `{base}[-_]mask.*`, `{base}-avatar.*`.
  - Matching is case-insensitive regex against `browseFolder()`, which needs FILES_BROWSE and so runs only on GM or assistant clients.
- Sheets are sliced into blob URLs with `canvas.toBlob` (smaller in memory than data URLs) and revoked on rebuild, except for shared entries.
- All paths go through `foundry.utils.getRoute` (`_route`) so they work behind a route prefix.
- If the avatar `<img>` fails to load (`onerror`), it falls back to the token art.
- Separate frames are not preloaded, so the first swap to a path-based viseme can flash. Sheet blobs are already decoded.

### Sync and permissions
- One channel: `module.live-actors`. Message types:
  - `animState {userId, tokenId|null, state:{mode, volume, speaking, viseme?}}`: throttled to 15 Hz. After speech ends, 10 more frames are sent so remote heads ease out, then nothing is sent at idle (`SocketHandler.broadcast`).
  - `headPosition {userId, targetUserId, xPct, yPct}`, sent after the GM drags a head and writes the scene flag.
  - `gmHead {userId, tokenId}`.
  - Asset shares: `tokenAssets {imgPath, sheet|visemes|mask}`, `headAssets {userId, sheet|paths}`, `headAvatar {userId, hasAvatar}`, `videoAssets {userId, sheet|paths}`. These are processed before the sender filter so a player also receives their own.
- Only the GM or an assistant browses folders; players rely on these broadcasts.
- The broadcasts are fire-and-forget at discovery time, so a late joiner shows plain token art until the GM rebuilds.
- Multiple GMs: `_collectSpeakers` uses the first active GM (l.249). Any GM's `gmHead` overwrites the last.
- There is no player request flow. Players only send their own audio state.

### Speaking indicators and text
- Detection: RMS over the frequency bins, noise gate `(1−sens)·0.15`, then a normalised volume.
- Hysteresis: start at 0.05, stop below 0.02 after 10 frames (0.33 s). Analyser `smoothingTimeConstant` is 0.4.
- A suspended AudioContext is resumed on the first pointerdown or keydown.
- `track.onended` forces idle and shows a "mic disconnected" warning.
- The module captures its own getUserMedia stream (independent of Foundry A/V). Foundry's `localStream` is only a fallback, and that stream is never stopped.
- The speaker is the audio source itself: each client's user maps to `user.character`. The GM maps to the pinned token, or else the single controlled token.
- Indicators are a ring (border glow) or a bubble with animated dots.
- No chat hooks and no text display.

### UX, controls, API
- Token-layer scene control: a toggle whose tooltip is a live status line (`_statusTooltip`) and a "Pin NPC" widget.
- Settings menus for config and the mic meter.
- The GM can drag heads (mousedown/mousemove; positions stored as viewport fractions).
- No keybindings, no macros, no public API.

### Performance tricks; known bugs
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

### Worth reusing / avoid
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

## 2. conversation-hud (CristianVasile23, v6.x, compat **13 only**, last commit 2025-10-16; v14 request #97 is open)

### File map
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

### Data model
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

### Lifecycle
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

### Rendering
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

### Image handling
- `img` comes from the actor or token. The wildcard helper uses the token texture when the prototype contains `*`.
- Missing images fall back to `img/silhouette.jpg`. No preloading.

### Sync and permissions
- socketlib functions: `createConversation`, `getConversation`, `removeConversation`, `setConversationVisibility`, and `executeFunction({scope: local|everyone|all-gms, type, data, options})`.
- The `all-gms` case is missing its `break` (l.413).
- The GM mutates its local copy and then broadcasts the **whole** conversation as `update-conversation`, which every client re-renders.
- `change-active-participant` is sent to everyone directly from the GM's `onclick`, with no permission check in the handler.
- Minimisation is client-side unless the GM locks it (`set-lock-minimization`).
- Multiple GMs: both poll on ready, and issue #73 reports duplicated instances.

### Speaking indicators and text
- No audio and no indicator. The GM picks the speaker by clicking.
- With "speak as" on, `chatMessage` (GM only, HUD visible, a participant active) cancels the message and creates an IC message with `speaker.alias` and `flags.chud.customPortrait`.
- `renderChatMessageHTML` swaps the avatar `img` in the next requestAnimationFrame.

### UX, controls, API
- Controls bar: close, minimise, lock, visibility, speak-as, blur toggle, background, save.
- Sidebar tab: drag-and-drop reorder; drop actors, journals, MEJ pages or image pages.
- "Pull participants from scene": hidden tokens start unchecked.
- Fields injected into token and scene config.
- Public API is the `game.ConversationHud` methods (`startConversationFromJournalId`, `toggleConversationVisibility`, `executeFunction`, …).
- Events via `Hooks.call("chud-conversation-created|updated|removed")`.
- No keybindings.

### Performance; known bugs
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

### Worth reusing / avoid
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

## 3. game-faces (wwwdotfriend, v1.0.1, v13, Oct 2025)

### File map
- `scripts/game-faces.js`: settings, the Add Portrait AppV2 form, chat commands, style injection.
- `scripts/portrait-manager.js`: flag CRUD (`GameFacesData`).
- `scripts/portrait-display.js`: the bar, the expression picker, a custom right-click config overlay.
- `styles/game-faces.css`, `templates/{add-portrait,portrait-config}.hbs`.

### Data model
- Actor flag `game-faces.portraits = {portraits: string[], labels: string[], activeIndex}`.
- **Client settings:** `portrait-size` 128 (64–256), `bar-position` top|above-hotbar, `edge-padding` 10, `portrait-gap` 8, `drop-shadow` true, `border-radius` 0.
- **World settings:** `bar-visible` true, `hidden-portraits` [] (ids of the form `${actorId}-${index}`).

### Rendering and animation
- `#gf-bar` is appended to body: `position:fixed; flex; centred; z-index:80; pointer-events:none`. Items set `pointer-events:auto`.
- Size, gap and position are written into an injected `<style id="gf-style">`. "Above hotbar" is a hard-coded `bottom: calc(100px + 10px)`, re-applied on `renderHotbar` and resize.
- Each portrait is a square `object-fit:cover` image. The only motion is a 0.1 s transform transition. No speaker state and no animation.

### Sync
- All sync goes through actor flags. `updateActor` re-renders the whole bar when `flags.game-faces.portraits` changes.
- Owners change expressions by clicking (DialogV2 buttons) or with `/gf <label>`. The GM changes the selected tokens' actors.
- `/gft` toggles the bar locally; `/gfa` (GM) toggles it for everyone.

### Notable ideas and bugs
- **Idea:** a named-expression list stored on the actor and switched from chat. This is a cheap "emotion" API.
- **Bugs:**
  - `render()` never reads `hidden-portraits`, so hiding does nothing.
  - The bar lists every actor in the world that has portraits, with no scene or active-player filter.
  - `{...portraitData}` is a shallow copy, so edits mutate the cached arrays.
  - A player owning several actors gets the first label match.
- Issue #2 (per-portrait visibility) is closed.

## 4. FoundryVTT-ViNo (cswendrowski + p4535992, v1.3.0, last commit 2024-07; #15 "no longer works as of V12")

### File map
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

### Data model
- **Actor flags:** `vino.enabled`, `preferredSide` left|right, `font`, `altdefault` (image), `emotes.<mood>.{image, font, name}`.
- **Message flags:** `vino.mood`, `skip`, `skipAutoQuote`.
- **Settings:**
  - World: `defaultMoods` [mad, sad, joy, fear], `restrictVinoToSameScene` false.
  - Client: `commandKey` "/vino", `defaultFont`, `animatedSecondsPerWord` 0.3, `secondsPerWord` 0.5, `minimumTimeOnScreen` 5, `timeBetweenScrolling` 0.5, `autoQuote` true, quote characters.

### Rendering and animation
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

### Sync
- Nothing is synced explicitly. Every client reacts to `createChatMessage` for IC/emote messages (`type` 2/3), so the chat document is the sync channel.
- `restrictVinoToSameScene` compares `user.viewedScene`.
- Extension hook: `vinoPrepareChatDisplayData`.

### Notable ideas and bugs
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
