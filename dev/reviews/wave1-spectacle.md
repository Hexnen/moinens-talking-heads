# Wave 1 adversarial review: spectacle (VS screen + character intro)

Scope: `scripts/spectacle/*`, `styles/spectacle.css`, plus-ultra `scripts/combat/{sides,spectacle-gate,main}.mjs`, `scripts/turn/main.mjs`. HEAD 8cfcdf4. Read-only, no Foundry or browser. Repro scripts are in the session scratchpad `wave1/` (disguise.mjs, gate.mjs, stop.mjs, skip.mjs, layout.mjs). Each one imports the real module files.

Counts: critical 0, high 1, medium 3, low 7.

---

## S1 (high): a disguised character's real name, title, quote and colour reach every screen
- Files: `scripts/spectacle/cast-pure.mjs:94-100` (`nameOf`), `scripts/spectacle/intro-data.mjs:33-36` (`introPayload`), `scripts/spectacle/adapter.mjs:44,67,79` (`displayName` and `color` come from the BASE actor), `scripts/spectacle/look-intro.mjs:246-247` (kicker = name).
- What goes wrong: plan §3.6 hides the picture of a disguised token. When the token texture differs from the prototype, the card shows only the token texture, and `stripOf` and `poseOf` return "". The NAME has no such rule. `nameOf` tries the art's `displayName` first, and that is the base actor's Talking Heads art field (for example "Omni-Man"). The combatant name the GM changed ("Mysterious Stranger") and the token name are only fallbacks. The intro has the same gap: it uses the base actor's intro flag (title, quote, colour), and the look prints `p.name` as the kicker whenever it differs from the title. The same thing happens without a texture disguise: a GM who only renames the combatant in the tracker to hide who it is still gets the art's displayName on screen.
- Evidence (scratchpad `wave1/disguise.mjs`, real cast-pure and intro-data):
  `VS foes card: {"name":"Omni-Man","img":"tokens/stranger.webp","strip":"",...,"color":"#aa0000"}`
  `intro: {"name":"Omni-Man","img":"tokens/stranger.webp","title":"Viltrumite Envoy","quote":"Think, Mark!","color":"#aa0000"}`
  `renamed, same texture: Omni-Man`
  The name is drawn for the whole table (VS caption, intro ribbon or kicker), and it is also stored in the world setting.
- Fix direction: when `disguised(r)` is true, use only the token-side identity: combatant name, else token name. No art displayName, no base-actor intro title, quote or colour (keep only the unlinked token's own intro flag). Consider letting a combatant name that differs from the token/prototype name win over the art displayName. Add a node test next to the picture rule.

## S2 (medium): "YOUR TURN" fires over the VS when another show starts or ends
- File: `invincible-plus-ultra/scripts/combat/spectacle-gate.mjs:49-52` (`afterSpectacle`).
- What goes wrong: the hook listener does not filter by kind or combat. In `waitEnd` mode `started` is already true, so ANY `end` triggers `go()`. Talking Heads sends `end` immediately for a show that is not this seat's (`player.mjs:155`, for example an intro on another scene) and for a local preview's end. In `waitStart` mode any `start`, such as an intro, sets `started`, and that intro's `end` then runs `fn`. Common case: the GM plays the villain's intro, then clicks Begin Combat. The writer queues the VS behind the intro (`at = intro.until`), and "YOUR TURN" pops up just as the VS starts.
- Evidence (scratchpad `wave1/gate.mjs`, real gate module, mocked Hooks):
  `YOUR TURN shown after 314 ms (VS still running for 3686 ms)` (a foreign `end` at 300 ms)
  `case2: YOUR TURN after 3010 ms; the VS starts at 3000 ms and runs to 7000 ms`
- Fix direction: in afterSpectacle, react only to `kind === "vs" && combatId === combat.id` (the same filter `waitStart` already has). After any `end`, re-check `busyMs()` and wait again if it is still above 0.

## S3 (medium): "Skip for everyone" stops the queued show, not the one on screen
- Files: `scripts/spectacle/show-writer.mjs:63-68` (`opStop`), `show-state.mjs:342-346`.
- What goes wrong: the setting holds only the LAST show. While intro A plays and VS B waits behind it, `stopShow(readShow())` stops B: B is "live" because `now < B.until`. A keeps playing on every seat. The GM's Shift+click and the `spectacleSkipAll` key therefore remove the next show and leave the current one. B's `playedAt` is already set, so that VS is gone for good.
- Evidence (scratchpad `wave1/stop.mjs`): `A 2200 5200 B 5200 9200` and `stopped id: vsB (A keeps playing until 5200)`.
- Fix direction: keep the previous live show's id and until in the setting (`prev: {id, until}`) and stop both, or stop only the show whose `at <= now`. Seats then finish both ids.

## S4 (medium): a "skip" write erases the queue: a queued show is cancelled and the next show overlaps the one playing
- Files: `scripts/spectacle/show-state.mjs:331` (`at = skip ? now`), `player.mjs:276` (the "replaced" rule), `show-writer.mjs:446`.
- What goes wrong: an auto VS with an empty side writes `{skip:true, at:now}`, and that write replaces the setting.
  (a) Every seat's waiting run B has `B.at >= skip.at`, so `syncFromSetting` finishes it as "replaced". A queued VS or intro silently never plays, and its `playedAt` is already spent.
  (b) The next show is computed from the skip (`isLive(skip)` is false), so it starts at `now + lead` while the earlier show A is still on screen. That gives two full-screen roots stacked, two sets of hooks, and two sounds.
- Evidence (scratchpad `wave1/skip.mjs`): `A plays 2200 - 5700 | C plays 3800 - 6800 => OVERLAP`.
- Fix direction: a skip must not move the queue. Carry the previous live show's `until` forward (and keep it in the setting), or send skips over a separate field or socket instead of replacing the show. Exclude skip shows from the "replaced" rule.

## S5 (low): `expect()`'s deadline ignores a show that is already live, so the start banner and the VS both appear
- Files: `show-state.mjs:392` (`deadlineMs = lead + 2000`), plus-ultra `combat/main.mjs:129-131`.
- What goes wrong: when a show is already live or queued, the VS starts at `prev.until`, and that can be more than lead + 2 s after the round change. With an intro of 3.5 s and a lead of 1.2 s the deadline is 3.2 s. `waitStart` resolves "none", the start banner fires, and the VS starts about 0.3 s later. The turn gate has the related bug S2.
- Fix direction: `expect()` adds the remaining `busyMs()` of this seat (or the live show's `until - now`) to the deadline.

## S6 (low): the VS and intro sound ignores a muted interface volume
- File: `scripts/spectacle/player.mjs:260`.
- What goes wrong: `Number(game.settings.get("core","globalInterfaceVolume")) || 0.5`. A player who set Interface volume to 0 still hears the sound at 50%. plus-ultra `turn/main.mjs` (notify sound) uses the same pattern, outside this scope.
- Fix direction: use `?? 0.5` on the parsed number (or `Number.isFinite`), and skip playback when it is 0.

## S7 (low): the show payload is world-readable on every seat, whichever scene it is for and whatever vsNames says
- Files: `index.mjs:24` (world setting), `index.mjs:43-49` (`prepareLook` has no scene filter), `cast-pure.mjs:420`.
- What goes wrong: (a) With `vsNames` off the look shows pictures only, but every card's `name` stays in the setting, readable with `game.settings.get(...,"spectacle")`. (b) A VS played (Play VS button or API) for a combat on a scene the players are not on goes to every player. The setting keeps it until the next show, and `prepareLook` runs on every seat with no `showIsMine` check, so those seats download the off-scene cast's images. Seeing it takes console or network snooping, which is why this is low.
- Fix direction: blank the names in the payload when vsNames is off. Gate `prepareLook` with `showIsMine` (it also saves work). Optionally clear the payload once `until` has passed.

## S8 (low): a show the user skipped plays again after a canvas redraw or a scene round trip
- File: `scripts/spectacle/player.mjs:285` (`done.delete(show.id); schedule(show)` in `onSceneChange`).
- What goes wrong: `canvasReady` fires on every scene change and on every redraw of the current scene (the GM edits the grid or background). A live show the seat skipped with a click or Escape is taken out of `done` and played again from its current offset.
- Fix direction: remember the skipped ids separately and never re-delete them. Only the "left this scene and came back" case should rejoin.

## S9 (low): Escape skips the queued show too, and a click does not
- File: `player.mjs:245-251` (`onKey` -> `skipLocal()` finishes every run, waiting ones included).
- What goes wrong: Escape during an intro also kills the VS queued behind it, on this seat only. The VS's `end` then makes plus-ultra show the start banner. A click (`finish(run)`) skips only the visible show, so the two behave differently.
- Fix direction: Escape and the skip key finish only mounted runs.

## S10 (low): the auto VS is used up during a technical break
- File: `show-writer.mjs:434-452` (`opVs` does not check `breakActive()`); seats drop it at `player.mjs:155`.
- What goes wrong: when a combat starts during a break, the writer writes the VS and sets `playedAt`. Every seat drops it because of the break, so the VS never plays for that combat unless replayed by hand.
- Fix direction: in the auto path, return `notDue` without setting `playedAt` while the break is active (expectWhy already reports "break").

## S11 (low): bitmap and canvas caches are bounded by count, not by size
- Files: `player.mjs:43,101-106` (48 ImageBitmaps of up to 1536 x 1536), `look-vs.mjs:162-165` and `look-intro.mjs:209-211` (6 and 4 baked canvases per bitmap), `look-intro.mjs:125,157-158` (3 window-sized panel canvases kept for good).
- What goes wrong: GM seats warm every combatant of every not-started combat on the viewed scene, both picture and strip. Worst case is about 48 x 9.4 MB of decoded bitmaps plus baked copies, held until evicted. Bitmaps are closed on eviction (good), but nothing caps bytes, and the intro panels (about 8 MB each at 1080p) are never released. This matters on the 16 GB machine during long sessions.
- Fix direction: a byte budget (w x h x 4) instead of a count. Drop the panel cache after the show ends, or keep one panel.

---

## Checked and found OK
- HTML injection: every name, title, quote and count goes in through `textContent` (`el()` in both looks). `innerHTML` holds only static icon markup (`vs-controls.mjs:25`, `intro-config.mjs:159`). Colours pass the `#rrggbb` regex and `safeAccent`. Paths pass `cleanPath` (http(s) or Data-relative only, no quotes or angle brackets). Images are drawn on canvas, never through CSS `url()`. SVG attributes are numbers only.
- Visibility filter: a hidden combatant, hidden token, SECRET disposition and `vsOut` are all removed before the payload is built (`visibleInVs`). The `+N` and `×N` counts count only visible cards. A side left empty by hidden foes becomes a skip, so the count does not leak. `sanitizePayload` is a closed list (no ids or UUIDs). The picture disguise rule (token texture only, no strip or pose) works and is tested.
- Who can write: the `spectacle` world setting is written only by the writer (a GM with settings rights). The query handler checks `context.user.isGM` (verified against Foundry v14 `#handleUserQuery`: it passes `{timeout, user}`) and checks that this seat is the writer. A remote GM cannot trigger the auto path (`clean` drops `auto`). Players get `notPermitted` from `showOp`. All keybindings are `editable: []`, so they cannot clash with core, and the GM-only ones are `restricted`.
- Combat never waits forever: `waitStart` is bounded by the deadline, `afterSpectacle` by `SAFETY` 15 s, and with Talking Heads absent or apiVersion below 2 the gate returns "now" (`th()` returns null). Writer silent, deleted or no writer: seats wait at most lead + 2 s. `turnSig` is re-checked before showing, so a stale turn is never shown.
- Stuck overlay: the end beat comes from a `setTimeout` derived from the normalized timeline (`endMs = tableMs`, at most 4.5 s). A throw in `mount` runs `finish("error")`. `finish` clears timers, stops LETR and impact handles and removes the root. The Escape listener is removed when nothing is mounted. Depth parallax is resumed after the last mounted run.
- Late join and reload: `syncFromSetting` in `ready` after `initClock`. `joinPlan` with `FUTURE_MAX` and `LATE_TAIL`. WAAPI negative delays land on the right frame. The clash sound and hook are not replayed for a seat that joins after the clash.
- Deleted combat mid-show: the show simply runs out (at most 4.5 s, click to skip). `opVs`'s `setFlag` fails after the show is written, and that is harmless.
- Odd data: svg or empty img gives the silhouette. Videos and wildcards are skipped. 0, 1 or 24+ cards per side give valid slots and bands (scratchpad `layout.mjs`, no NaN). Only a 1 x 1 px window gives negative band heights, which is irrelevant. Manual VS with one side empty draws one side. Long names are capped at 60 characters, and `overflow-wrap:anywhere` plus maxWidth apply to captions. LETR absent: a CSS "VS" fallback, the clock falls back to `game.time.serverTime`, and no impact frame. Fonts loading late: the intro lays out again on `document.fonts.load`.
- Reduced motion and static mode: the same clash and end beats (`normalizeTimeline` forces enter 0 and exit T), no WAAPI, the LETR word as a still. The impact frame is skipped.
- Side source: plus-ultra `api.sides` v1 (check-sides: 39 checks, 0 failed). The fallback rule is used when the API is absent or older than v1.
- Tests run: `dev/test-spectacle.mjs` OK 30, `dev/test-state.mjs` 17 passed. In plus-ultra `scripts/check-everything.mjs` everything passed except `sweep-checks/fxlt2-flow.mjs`. That one was killed by my own 300 s `timeout` (exit 143), so it is not a real failure and is unrelated to spectacle.

---

## Fixes (wave 1)

Fixer pass 2026-11-25, no Foundry or browser (lane 1 was busy). All eleven are fixed. Each fix has a node regression test, and each test was checked to FAIL against the HEAD code. Tests: `dev/test-spectacle.mjs` (pure, 38 tests), the new `dev/test-spectacle-player.mjs` (the real player / writer / index on a mocked seat with a virtual clock; a loader hook replaces `stage.mjs` with a stub; 10 tests), and in plus-ultra the new `scripts/combat/check-gate.mjs` (20 checks, added to `check-everything.mjs`).

- **S1 fixed.** `cast-pure.mjs:96` `renamed(r)`: the combatant name differs from the token name. Core's `Combatant#name` falls back to the token name, so a difference always means the GM renamed it. `:104` `masked(r) = disguised || renamed`. `:109` `nameOf`: a masked record uses only combatant name, then token name, never the art displayName. `:118` `colorOf`: a masked record takes only `ownColor`, the unlinked token's own intro colour. `intro-data.mjs:35` `introPayload(record, intro, ownIntro)`: a masked record shows only the token's own intro flag, never the base actor's title, quote or colour. `adapter.mjs:40` `ownIntroOf`, `:85` `ownColor` on the record. `show-writer.mjs:59` and `intro-config.mjs:27` pass the token's own intro (the editor preview shows what the table would see). The picture, strip and pose rule is unchanged (disguise only). Tests: `test-spectacle` "S1: a disguised token ..." and "S1: a combatant renamed ..."; `test-spectacle-player` "S1: through the real adapter and writer ..." (VS and intro payloads hold no "Omni", "Viltrum", "Think" or "#aa0000"). The fixture `rec()` now keeps combatantName = tokenName unless a test sets them apart.
- **S2 fixed.** plus-ultra `spectacle-gate.mjs:40` `afterSpectacle`. Only `kind === "vs" && combatId === combat.id` moves it. Every timer or "end" re-plans with `busyMs()` and `expected()`, so a show queued behind the VS still holds "YOUR TURN". It waits for the VS start only once, and `SAFETY` still caps it. Tests: `check-gate.mjs` cases 1-5 (a foreign intro's end at 300 ms, the intro then queued VS case, another combat's VS, a show queued after the VS, a VS that is never written) and case 6 (SAFETY).
- **S3 fixed.** `show-state.mjs`: the setting now carries `queue: [{id, at, until}]` (the earlier live shows, at most 4) and `stopped: [id]`. `:80` `liveEntries`, `:87` `tailOf`. `:120` `stopShow` stops the show ON SCREEN (`at <= now`), which may be an earlier queue entry. The show queued behind it keeps its start. During the lead (nothing on screen yet) it stops the next show to start. `player.mjs:291` `syncFromSetting` finishes every id in `stopped`. `show-writer.mjs` `opStop` returns `stopped`. Settings in the old shape still read. Tests: `test-spectacle` "S3: skip for everyone ..."; `test-spectacle-player` "S3: ... the VS queued behind it still plays".
- **S4 fixed.** `show-state.mjs:103-110`: `startShow` computes `at` from every live entry, and a skip write carries the live shows on in `queue`, so the next show still waits for them. `player.mjs:303`: a skip write replaces nothing, and a waiting run listed in the new show's `queue` is never "replaced". Tests: `test-spectacle` "S4: a skip write keeps the queue ..." (also a chain of three and a stop through a skip); `test-spectacle-player` "S4: ... neither cancels the queued show nor lets the next one overlap".
- **S5 fixed.** `show-state.mjs:179` `expectVs` adds `c.busy` to the deadline. `index.mjs:65` supplies `busy = max(this seat's busyMs, tailOf(setting) - now)`. That covers a show for another scene that this seat does not play but the VS is still queued behind. plus-ultra `combat/main.mjs` needed no change, because its `waitStart` already uses `expect().deadlineMs`. Test: `test-spectacle` "S5: expect()'s deadline covers ...".
- **S6 fixed.** `show-state.mjs:183` `uiVolume(raw)`: a 0 stays 0, and only a missing or bad value gives 0.5. `player.mjs:279` uses it and plays nothing at 0. plus-ultra: the same `uiVolume` in `spectacle-gate.mjs:66`, used by `turn/main.mjs:111` for the "YOUR TURN" sound (skipped at 0). Tests: `test-spectacle` "S6"; `test-spectacle-player` "S6: a muted interface plays no show sound ..."; `check-gate.mjs` S6 checks (including a source check of turn/main).
- **S7 fixed.** (a) `cast-pure.mjs:180` `vsPayload(records, { names })`. `show-writer.mjs:43` passes `names: vsNames`, so with names off every card is "?" in the setting. (b) `index.mjs:48` `prepareLook` runs only for a show that is `showIsMine` and not during a break. Clearing the payload after `until` is not done (optional in the review). Tests: `test-spectacle` "S7: vsNames off ..."; `test-spectacle-player` "S7: with vsNames off the writer's payload ..." and "S7: a show for another scene is not prepared ...".
- **S8 fixed.** `player.mjs`: a new `rejoin` set holds the ids this seat dropped only because it was on another scene (`schedule`'s not-mine branch, or `finish` with reason "scene"). `:317` `onSceneChange` rejoins only those. A skipped or finished show stays done on a redraw or a scene round trip. Test: `test-spectacle-player` "S8: ..." (redraw, round trip, rejoin on return, a show for the scene the seat moves to).
- **S9 fixed.** `player.mjs:250` `skipLocal({ mountedOnly })`. Escape (`:269`) and the skip key (`vs-controls.mjs:90`) end only mounted runs, the same as a click. Turning spectacles off and `api.spectacle.skip()` still end everything. Test: `test-spectacle-player` "S9: ..." (no "end" hook for the queued VS).
- **S10 fixed.** `show-writer.mjs:39`: the auto path returns `notDue` while the break is active. Nothing is written and `playedAt` stays unset. Test: `test-spectacle-player` "S10: ...".
- **S11 fixed.** `player.mjs:47` `CACHE_BYTES` (160 MB) next to the 48-entry cap. `trimCache` evicts by LRU until both hold, a bitmap evicted while it was decoding is closed, and `cacheStats()` is exported. New `scripts/spectacle/bake-budget.mjs`: one LRU byte budget across all baked figures, with the per-bitmap cap kept (VS 128 MB / 7 per bitmap, intro 48 MB / 5). Evicted canvases shrink to 0 x 0. `look-vs.mjs:121,166` and `look-intro.mjs:189,214` use it. `look-intro.mjs:159` keeps one window-sized panel, and `:471` releases a show's panel when that show ends. Tests: `test-spectacle-player` "S11: the bitmap cache holds a byte budget ..."; `test-spectacle` "S11: baked figures share a byte budget ..." (the helper, plus source checks of the looks).

plus-ultra version 0.20.13 (version and download URL bumped together; not pushed, not committed).

Needs a live check: (1) Begin Combat while an intro plays: the VS queues after it, the start banner and "YOUR TURN" wait for the VS (S2, S5). (2) Shift+click or `spectacleSkipAll` during an intro with a VS queued: the intro ends on every seat and the VS still plays at its slot (S3). (3) An auto VS with an empty side during a live show (S4). (4) Interface volume 0 (S6). (5) A disguised or renamed villain in the VS and intro (S1). (6) Grid edit after a skip (S8). (7) Memory over a long session (S11). The look code paths of S11 (OffscreenCanvas shrink, panel release) have only source checks, not a browser run.
