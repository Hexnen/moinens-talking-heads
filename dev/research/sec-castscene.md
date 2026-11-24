# Cast & Scene (DungeonMaxter/cast-and-scene v1.2.0): engineering notes

Source: the cloned repo, all of `scripts/main.js` (4879 lines), `module.json`, the stage/layout/animation parts of `styles/visual-novel.css` (4250 lines, most of it Director/palette theming), the CHANGELOG, and GitHub issues #1-#10.

**Summary of what's missing compared with what we assumed.** The module has **no actor flags, no scene flags, no sockets, no chat/speaker integration, no typewriter or text box, no idle or breathing motion, no `@keyframes`, no video/webm handling, no Token HUD, and no image preloading.** Almost every effect is a CSS transition driven by class toggles. WAAPI appears in one place only: the variant-swap transitions. The "alpha scan" is a single 128 px first-opaque-row probe, and it only places nameplates above the head. **The licence is proprietary** (no redistribution of derivatives, s.2-3), so we reuse ideas only and copy no code.

## File map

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

## Data model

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

## Lifecycle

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

## Rendering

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

## Image handling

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

## Sync & permissions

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

## Speaking indicators and text

None. There are no chat hooks, no speaker detection, no typing indicator and no typewriter or text box. The only "speaker" concept is the manual **Spotlight** (`toggleSpotlight`). Nameplates are absolute divs. With `nameBehavior:"floating"` they are moved out of the camera-world into the stage root and tracked per rAF for 850 ms after a camera change (`trackNameplates`, L106), clamped inside the stage so they stay readable while zoomed. Their styles are framed, minimal or outline (`-webkit-text-stroke` + `paint-order`) at 18/24/32 px, and the font list is pulled from `FontConfig.getAvailableFontChoices()`.

## UX / controls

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

## Performance tricks; known bugs and issues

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

## Clever ideas worth reusing / things to avoid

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
