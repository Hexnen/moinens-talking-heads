# Theatre Inserts (fvtt-module-theatre v3.3.0, verified v14) — engineering teardown

Repo HEAD `e514394` ("update verified version to 14", 2026-08-14). Code read directly; runtime behaviour not executed. Line numbers refer to `src/scripts/Theatre.js` (T), `src/scripts/theatre-helpers.js` (H), `src/module.js` (M).

## File map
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

## Data model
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

## Lifecycle
- `setup` (M538): `new Theatre()` → fonts (`getFonts` uses FontsLoader), `registerSettings`, API export, `registerKeybindings`.
- `renderChatLog` (M495): `theatre.initialize()` (T115) — guarded by `_initialized`/`#theatre-group` because v14 re-fires renderChatLog on sidebar tab swaps; skips `chat-popout`. Calls `_injectHTML`, `_initSocket`, binds `window.resize`, sends `reqresync "any"`.
- `_injectHTML` (T140): appends `#theatre-group` to `<body>` containing `#theatre-dock` (PIXI canvas), `#theatre-bar` (with `#theatre-prime-bar` / `#theatre-second-bar`), `#theatre-narrator` (backdrop + content), `#theatre-tooltip` (second 140×140 PIXI app for emote previews). Injects nav bar, emote/suppress/narrator buttons, quote/delay/resync buttons and a "chat cover" portrait image next to `#chat-message`; binds keydown/keyup/focus listeners on the textarea.
- `renderChatInput` (M114): v13/v14 moves the chat input between sidebar and `#chat-notifications`; module re-parents its controls with jQuery and calls `resizeBars`.
- `collapseSidebar` (M107) and window resize → `resizeBars` (H2952): after a 250 ms timeout sets bar width to `calc(100% - sidebarWidth)`, recomputes dual-bar widths, debounced `reorderInserts`. `handleWindowResize` (T5635) resizes the renderer to the dock's CSS size.
- Other hooks: `preCreateChatMessage`/`createChatMessage`/`renderChatMessageHTML` (text routing, below), `getActorSheetHeaderButtons` + `getHeaderControlsDocumentSheetV2` (Configure / Add-to-stage), `getActorContextOptions`, `createCombat`/`deleteCombat` (suppressed opacity 0.2→0.05), `updateActor` (relabel only), `getSceneControlButtons` (suppress toggle for gmOnly players), custom hooks `theatreDockActive(count)` and `theatreSuppression(bool)` (hide `#players`/`#hotbar` + custom selectors via `.theatre-invisible`), libWrapper on `ui.ARGON.toggle`.
- Teardown: none at module level. Per insert `_destroyPortraitDock` (T2271) kills tweens, destroys children, splices `portraitDocks`, restores hidden UI.

## Rendering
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

## Image handling
Resolution chain: `flags.theatre.emotes[emote].insert` → `flags.theatre.baseinsert` → `actor.img` → mystery-man. Loading is `PIXI.Assets.load(path)` per path (`_addSpritesToPixi` T3068), cache keyed by path; pre-staging: `addToNavBar` → `stageInsertById` (T3123) loads base + all emote images + **all ~67 default rigging PNGs** and broadcasts `stage` so every client preloads too. `foundry.canvas.srcExists` checks on texture replacement. Non-transparent images are drawn as-is (no masking/fade). GIF: pixi-gif registers an Assets extension → `AnimatedGIF` (detected by `.animationSpeed`, then `.clone()`), added v3.1.0 (#181). Video: config picker allows `imagevideo`, Assets yields a video texture; no explicit play/loop handling. Because the canvas only renders while tweens run, GIF/video frames only appear while some tween is active (in practice the infinite name pulse) — inferred from code, unverified. External/CORS-hosted art fails (#185).

## Sync & permissions
socketlib `executeForEveryone("processEvent", {senderId, type, subtype, data})` (T523), handled in `_initSocket` (T465); sender also receives its own packets (it's "everyone") — handlers mostly no-op on duplicates (`getInsertById` guard).
- `sceneevent` subtypes (T915): `enterscene{insertid, emotions, isleft}`, `exitscene{insertid}`, `positionupdate{insertid, position{x,y,mirror}}`, `push{insertid, tofront}`, `swap`/`move{insertid1, insertid2}`, `emote{insertid, emotions{emote,textflyin,textstanding,textfont,textsize,textcolor}}`, `addtexture{insertid,imgsrc,resname,emote}`, `addalltextures{insertid,imgsrcs,emote,eresname}`, `stage{insertid}`, `narrator{active}`, `decaytext{insertid}`, `renderinsert{insertid}`.
- `typingevent{insertid, emotions}`; `reqresync` subtype `any|gm|players`; `resyncevent` subtype `gm|player` `{targetid, insertdata[{insertid, position, emotions, sortidx}], narrator}`.
- Permissions are checked **only on the sender** (`remote` flag bypasses): stage/remove/mirror/move/decay need actor OWNER (level 3) or GM (`isActorOwner` T1703); swap/move/push also refuse to displace inserts not "player owned" (`isPlayerOwned` T1729). Receivers trust everything ("Do we even need verification?" T526). `gmOnly` hides controls for players.
- Late joiners: on init send `reqresync any`; any client with an active dock answers with full state (`_processResyncRequest` T716), first answer wins (5 s window), rebuild with 1600 ms + 1000 ms timeouts (T781–883). GM resync button sends `players` → everyone wipes and rebuilds from GM state. No server-side truth (no flags/settings hold the stage).
- Multiple GMs: narrator bar is a per-client "speakingAs" shim; code comment T5772 admits another GM activating a character collapses the other GM's narrator.

## Speaking indicators and text
- Typing: `handleChatMessageKeyDown` (T5738) throttles to one `typingevent` per 3 s (ignores Enter/Alt/Shift/Ctrl); receivers show the bubble on the typer's insert and clear after 6 s (`setUserTyping` T1416). Ctrl held = OOC cover state. It also manually dispatches module keybindings from inside the textarea (`KeyboardManager._getMatchingActions`), since core keybinds don't fire in inputs.
- **Speaker routing**: `preCreateChatMessage` (M187) on the author rewrites `speaker.alias` to the insert label, style IC, adds `flags.theatre.theatreMessage`, optional auto quotes; Narrator alias for narrator. It does **not** clear `speaker.token/actor` (issue #200: selected token also "speaks"). On every client, `createChatMessage` (M290) picks the insert from `usersTyping[authorId].theatreId` — i.e. from the last typing/activate packet, not from the message. Skips rolls, `emote`, OOC, `@UUID[...]` embeds, any `<div>` HTML, and `/`-commands; strips v14 `<p>` HTML to plain text.
- Text box: per-insert HTML `div` in the bar; `splitTextBoxToChars` (H1848) builds spans (word-grouped divs for Latin, Kinsoku Shori for ja/cn, KS X 26300 for ko). Fly-in (H2612) = GSAP `from` with stagger 0.05 s: typewriter, fadein, slidein, scalein, fallin, spin, spinscale, outlaw, vortex, assemble. Standing (H2409) = self-recursive per-character tweens: impact, quiver, wave, fade, excited, violent, bubbly, spooky, insane (several infinite at 25–100 ms per char). Font family/size (3 sizes ×0.5/×1/×1.5)/colour per insert via emote menu. Polyglot scrambling supported. Auto-decay: `max(decayRate*chars, decayMin)` then slide-down fade (`decayTextBoxById` T4928).
- Narrator bar (`toggleNarratorBar` T5073): GM-only; horizontal band at `narrHeight` with a black gradient backdrop whose width animates 0→100% via CSS; text goes through the same splitter/fly-ins; state in DOM attributes on `#theatre-narrator`.

## UX / controls
Nav bar of 36 px actor thumbnails (drag-reorder, wheel scroll; moves to `#ui-top` when >5 and `showActorsOnTop`). Nav item: LMB activate/toggle speaking-as (Alt = default emotions, Shift = force right); RMB inject/remove, Ctrl+RMB unstage. Text box: LMB-drag move portrait, dbl-click reset, Ctrl+LMB decay, Shift+LMB push left, Alt+LMB activate; RMB+Ctrl remove, Shift+RMB push right / swap, RMB-then-RMB move, RMB on itself = mirror. Buttons: narrator (GM), emote menu, suppress, delay-emote (apply emote on send), auto-quote, resync. Keybinds: Esc unfocus, Alt+Enter stage owned, Shift+Enter stage selected, Alt+N narrator, Alt+R flip, Alt+Z/C/S/X nudge, Ctrl+1..0 activate staged, Ctrl+Alt+1..0 remove. Sheet header + Actor directory context menu "Add to stage". Public API (`game.modules.get('theatre').api`): `reorderInserts, setDebug, verifyEase, verifyAnimationSyntax, getFonts, getActorDisplayName, getActorEmotes, getActorRiggingResources, getDefaultRiggingResources, getDefaultEmotes, splitTextBoxToChars, onConfigureInsert, onAddToNavBar, addToNavBar, removeFromNavBar, isActorStaged, clearStage, textStandingAnimation, textFlyinAnimation`. Real control surface is `window.theatre` / `Theatre.instance` (`activateInsertById`, `injectLeftPortrait`, `removeInsertById`, `setEmoteForInsertById`, `toggleNarratorBar`, `mirrorInsertById`, `updateSuppression`, …); no clean "show/hide insert" API (#201).

## Performance; known bugs
Tricks: render-on-demand ref-counted loop; ticker stopped; one renderer, per-insert `render(container,{clear:false})`; preload on staging; debounced reorder; WebGL default (non-preserved) drawing buffer means frames start clear. Costs: ~67 rigging PNGs preloaded per actor; infinite per-character DOM tweens for "standing" text; full container destroy/rebuild on every emote change (`_clearPortraitContainer` T2991); `renderEmoteMenu` re-renders a Handlebars template on every activation.

Code bugs spotted: `getActorRiggingResources` references undefined `defaultRiggingResources` (H790) → throws for actors with custom `rigging.resources`; `removeInsertById` does `name = name.toLowerCase()` on global `window.name` (T3642); `isInsertMirrored` uses `getInsertByName(id)` (T4470); `if (data.insertid == this.speakingAs);` stray semicolon (T1065/1111); `params.emote.settings` typo in `_getInitialEmotionSetFromInsertParams` (T4729+, throws if an emote has settings); resync type compare `("gm"==this.resync.type)==type` is always false.

Issues: #190/#186 v13 broke `renderChatLog` (`getElementsByClassName` of null) and v13.347 chat-input moves removed the UI — root cause: DOM injection into core chat markup; #206 v14 auto-quotes hid text (fixed 3.4.2); #200 token + staged actor both speak; #180 position offset between clients after move/flip (pixel coords + client-scoped size); #203 distorted proportions on resize (likely `dockContainer.width=` scale setter); #117 left camera dock covers inserts; #14/#202 no vertical offset setting; #198 custom anchoring; #102/#1/#20 video/animated inserts long requested; #185 CORS; #120/#174/#161 PF2e chat-card breakage from speaker rewriting; #79 player text not shown under insert; #5 insert shows before text is sent; #110 speaker vs selected token confusion; #57 hide theatre text from log; #143 whispers unsupported (whispers would still show on stage).

## Clever ideas worth reusing / things to avoid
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
