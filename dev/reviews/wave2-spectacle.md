# Wave 2 adversarial review: spectacle (VS screen + character intro)

Scope: `scripts/spectacle/*` and `styles/spectacle.css` at HEAD 772cff7 (after the wave 1 fixes 55a12bb and the perf fixes 772cff7). Also the plus-ultra side at 7d1dd1d: `scripts/combat/{spectacle-gate,main}.mjs` and `scripts/turn/main.mjs`. Read-only. No Foundry, no browser. The repro scripts are in the session scratchpad `wave2/` (queue6.mjs, rename.mjs, group.mjs, prepcopy.mjs). Each one imports the real module files.

Counts: critical 0, high 0, medium 2, low 6.

Wave 1 fixes attacked: the queue / stopped / rejoin state, the disguise (masked) rule, the gate's busy/expected logic, uiVolume, the byte budgets, the impact called ahead of the mount, and the off-thread decode with its fallbacks. Two fixes have a gap or a wrong premise (T1 for S1, T4 for S6). One perf fix brings back the copy it was meant to remove (T3 for P5). The rest hold (list at the end).

---

## T1 (medium): the S1 mask misses a renamed TOKEN, and an intro of a combatant renamed in the tracker
- Files: `scripts/spectacle/cast-pure.mjs:96-104` (`renamed` compares only the combatant name with the token name), `adapter.mjs:314` (`combatantName` is "" for anything that is not a Combatant), `show-writer.mjs:254` (`opIntro` builds the record from the token or actor), `vs-controls.mjs:73` (the HUD "play intro" passes the TokenDocument).
- Scenario A (VS): the GM hides a villain by renaming the TOKEN in Token Config to "Mysterious Stranger", the usual place to do it. Core's `Combatant#prepareBaseData` (`client/documents/combatant.mjs:167`, `this.name ||= token?.name`) copies the token name into the combatant name, so the tracker shows "Mysterious Stranger" to everyone. Because `combatantName === tokenName`, `renamed()` is false and so is `masked()`. `nameOf` then takes the art's displayName, and the base actor's colour comes with it.
- Scenario B (intro): the GM renamed the combatant in the tracker (the case S1 fixed for the VS), then plays the intro from the token HUD. `recordOf(token)` is not a combatant, so `combatantName` is "" and `renamed()` is false. The base actor's title, quote and colour all reach the payload.
- Evidence (scratchpad `wave2/rename.mjs`, real cast-pure and intro-data):
  `VS card (renamed token): {"name":"Omni-Man","img":"art/omni.webp",...,"color":"#aa0000"}`
  `intro (combatant renamed in tracker, played from token HUD): {"name":"Omni-Man",...,"title":"Viltrumite Envoy","quote":"Think, Mark!","color":"#aa0000"}`
  The name the table knows (tracker, nameplate) is "Mysterious Stranger". The VS caption, the intro ribbon and the world setting say "Omni-Man".
- Fix direction:
  - Treat a token whose name differs from the base actor's prototype token name as masked as well. Strip Foundry's appended number ("Thug (2)") before comparing, so numbered minions keep their art name.
  - For an intro of a token, look up that token's combatants (as `vs-controls.mjs` `combatantsOf` does) and apply `renamed()` with their names.
  - Add a node test for both cases next to the S1 tests.

## T2 (medium): "skip for everyone" stops the wrong show once five or more shows wait behind the one on screen; a deep queue also outlasts the gate's SAFETY
- Files: `scripts/spectacle/show-state.mjs:104,110` (`startShow` keeps `live.slice(-QUEUE_MAX)`, so the OLDEST entry is dropped, and that is the show on screen), `:125-126` (`stopShow` then finds no entry with `at <= now` and stops the earliest queued show). plus-ultra `scripts/combat/spectacle-gate.mjs:15,56` (`SAFETY` 15 s).
- Scenario: the GM plays six intros in a row, for example a villain team from the token HUD, or by double-clicking "Play VS". The sixth write keeps only shows 2-5 in `queue`. Shift+click or `spectacleSkipAll` during show 1 stops show 2, a show that has not started. Show 1 keeps playing on every seat. This is the S3 bug again, one level deeper. `tailOf` stays right, because the dropped entry ends first.
- Evidence (scratchpad `wave2/queue6.mjs`, real show-state): `queue [["show2",104200,...],...,["show5",...]]` and `stop at 102000 -> stopped [ 'show2' ] (show1 is on screen)`.
- Related: `afterSpectacle`'s SAFETY (15 s, counted from the turn change) is shorter than a queue can be. Example: four intros at the default 3000 ms, then Begin Combat (lead 1200): the VS runs from about 13.2 s to 17.2 s, but SAFETY fires at about 15.3-15.8 s. "YOUR TURN" then pops up over the VS. Three intros at the maximum 3500 ms come close.
- Fix direction:
  - Keep the oldest LIVE entry (the one on screen) when trimming, and drop from the middle instead. Or refuse a new show while QUEUE_MAX shows wait, and tell the GM.
  - In the gate, make SAFETY at least `expected().deadlineMs + vsLength + PAD`, or re-arm SAFETY on this combat's "start" hook.

## T3 (low): prepare() makes a full-size throwaway canvas copy of every figure that is already baked (perf P5 regression)
- Files: `scripts/spectacle/look-vs.mjs:130-134` (`figure`: with a cache hit and no `used` set, it falls through to `document.createElement("canvas")` plus `drawImage(hit)`), called from `prepare` at `:746` without `used`. The same code is in `look-intro.mjs:207-212`, called from `prepare` at `:515`.
- Scenario: every VS after the first with the same heroes (they are in every fight), every replay, and a second prepare of the same show (re-delivered setting, see the stop write in S3). Each cached figure gets a new canvas of its full baked size, about 3-8 MB each at 1080p and dpr 1-2. The copy is drawn and then dropped for the GC. This is the per-show copy and GC pressure that P5 set out to remove, now in the lead of every show.
- Evidence (scratchpad `wave2/prepcopy.mjs`, real `comicVs.prepare` on a mocked DOM): the first prepare bakes (`offscreenBakes: 5`, 2 figure canvases of 704x1170). The second prepare with the same cast makes 2 more 704x1170 canvases with `offscreenBakes: 0`, so these are pure copies.
- Fix direction: in `figure` and `figureCanvas`, `if (hit && !used) return box(hit)` (prepare only warms the cache). Add a perf test that counts created canvases on a second prepare.

## T4 (low): the show sound (and plus-ultra's "YOUR TURN" sound) plays at the interface volume SQUARED; S6's premise was wrong
- Files: `scripts/spectacle/player.mjs:307-309`, plus-ultra `scripts/turn/main.mjs:111-112`. Foundry `client/audio/helper.mjs:413-439` (`AudioHelper.play` defaults to `channel: "interface"`), `:653-658` (the interface context's gainNode = `globalInterfaceVolume`), `client/audio/sound.mjs:957` (a Sound connects to its context's gainNode).
- What goes wrong: the code passes `volume: uiVolume(globalInterfaceVolume)` and plays on the interface channel, whose gain is already that volume. Interface 0.5 gives 0.25, and 0.2 gives 0.04. Core plays its own interface sounds at volume 1 on that channel (`combat.mjs:553`, `chat.mjs:1080`). This also means the wave 1 S6 scenario ("muted interface still plays at 50 %") never happened: the channel gain was already 0. The fix is harmless, but the real bug stays.
- Fix direction: play at `volume: 1` (or leave volume out) on the interface channel, as core does. Keep the "skip at 0" check only as an optimisation. Update the S6 tests in both modules.

## T5 (low): a disguised character is split out of the group of the people it is dressed as
- File: `scripts/spectacle/cast-pure.mjs:143` (group key = side | `groupKey` (base actor id) | name | img | tier).
- Scenario: two real guards and a villain disguised as a guard (same texture, same name "Guard"). Three real guards give one card "Guard ×3". With the villain, the cards are "Guard ×1" and "Guard ×2", with the villain's card first because of its initiative. Players can see that one "Guard" is different.
- Evidence (scratchpad `wave2/group.mjs`): `three real guards: ["Guard x3"]` and `two guards + disguised villain: ["Guard x1","Guard x2"]`.
- Fix direction: for a masked record, group by its public identity (side | name | img) instead of the base actor id, and use a tier that does not reveal it (the tier of the group it joins).

## T6 (low): JPEG pictures with EXIF rotation over 1728 px decode stretched (off-thread decode, P1)
- Files: `scripts/spectacle/player.mjs:97-98`, `image-size.mjs:150`.
- What goes wrong: the header size is the SOF size, which is the stored orientation. `createImageBitmap(blob, { resizeWidth, resizeHeight })` orients the image from EXIF by default (`imageOrientation: "from-image"`), and the resize box is the output box. For orientations 5-8 (a phone photo taken upright), width and height are swapped, so the figure comes out stretched. The old `<img>` path used `naturalWidth` / `naturalHeight`, which already follow the EXIF orientation. Pictures ≤ 1728 px are not resized and are unaffected. Not run in a browser (no live test).
- Fix direction: in `imageSize`, read the APP1 Exif Orientation tag and swap w and h for 5-8. Or resize only by one side (`resizeHeight` alone keeps the aspect ratio), or decode JPEGs with EXIF whole and scale from the bitmap.

## T7 (low): panel canvases baked for a show that never mounts stay held outside any budget
- Files: `scripts/spectacle/look-vs.mjs:515-539` (`panelBakes`, at most 4, each up to about 0.55 W x H x dpr² x 4: about 18 MB at 1080p dpr 2), `look-intro.mjs:131-185` (`panels`, at most 2 window-sized, about 8 MB each). `release(showId)` (`look-vs.mjs:762`, `look-intro.mjs:532`) drops only the early impact.
- Scenario: a show skipped or stopped in its lead, replaced, filtered at its mount (break, mode), or a window resize between prepare and mount (the key differs, so the mount bakes a second one). The baked panels stay until four (VS) or two (intro) newer keys push them out. That can be about 70 MB on a dpr 2 seat for the whole session, not counted by S11's budgets.
- Fix direction: remember the panel keys each showId baked. Shrink and delete them in `release(showId)` when the mount did not take them.

## T8 (low): a queued show's prepare bakes during the show on screen (unmeasured)
- Files: `look-vs.mjs:707-756`, `look-intro.mjs:497-526`, `index.mjs:210-217`. `prepareLook` runs as soon as the write lands, also for a show queued behind one that is playing.
- What goes wrong: panel layers (window-sized paint plus a read-back) and cold figure bakes (about 7 ms each) run in `requestIdleCallback(..., { timeout: 100 })` slots. The timeout forces them into the frames of the show already on screen. `callBeforeStart` avoids this for the impact frame on purpose (`onScreen()`), but the bakes do not. The perf fixer measured only one show at a time. This is a code reading, NOT measured; it is listed so the live QA can check the "intro then VS" sequence.
- Fix direction: when `tailOf(setting) > now`, start the bakes only after the show on screen ends (e.g. at `startPage - lead`), or give `idle()` no timeout while `.mth-spectacle` is on screen.

---

## Checked and found OK (wave 1 fixes attacked, plus new ground)
- **Queue / stop / skip (S3, S4).** Checked: stop during the lead (stops the next show; a queued one keeps its slot), a stop while the setting's show is a skip (queue entry stopped, skip untouched), a double stop (the second stops the next show, serialized by the writer's chain), and a stop of a queue entry with the same last-show id re-delivered (`syncFromSetting` returns early; the stopped id finishes). A new show after a stop (`stopped` resets; the stopped entry is gone from `queue`, so the next start is right). A reload or late join with A on screen and B queued: the seat schedules B only, and A has no payload (expected). The "replaced" rule never touches a mounted run or a queue member; the oldest entry, dropped by the cap, is the mounted one. `queue` ≤ 4 and `stopped` ≤ 8 entries, so the setting size stays bounded.
- **Rejoin (S8).** Redraw of the same scene: nothing restarts. Leave and come back during A (on screen) and B (queued): B rejoins, and A cannot (no payload). A show skipped by click, Escape or the key never rejoins. Mode off, a break, and a skip show do not enter `rejoin`. Both sets are capped (`done` 200, `rejoin` 50).
- **Disguise (S1), apart from T1.** A texture disguise hides the art, strip, pose, displayName, base intro and base colour, in the VS, the intro, both previews and the warm-up. A renamed combatant in the VS is masked. The masked colour is only `ownColor`. A player's warm-up uses `seenHere` plus `pictureOf`, so it loads the same pictures the payload would carry.
- **Gate (S2, S5) in plus-ultra.** Only this combat's VS moves `afterSpectacle`. An intro or another combat's end does not. Each end re-plans with `busyMs` (a show queued behind the VS still holds the notice), and the start is waited for only once. `waitStart`'s deadline includes the setting's tail, also an off-scene intro this seat does not play. `playedAt` lands after the setting write, so by the time a seat sees "played" it already has the run (`busy > 0`). The turn notice runs 280-800 ms after the update, so this order matters and holds. Local previews have `combatId` null and are ignored. With Talking Heads absent or apiVersion < 2: "now". The only gap is T2's SAFETY.
- **S10 break, S7 names / prepare filter, S9 Escape and the key** behave as described in the wave 1 fixes.
- **Byte budgets (S11, P5).** `trimCache` never evicts a run's picture. A picture evicted while decoding closes its bitmap and resolves null, and the look then draws a silhouette. Within one mount, a figure baked earlier is evicted only if one side alone exceeds the 128 MB budget. That is about 8 figures of 16 MB each, so not reachable at the current caps. On-screen canvases are never shrunk. A cached figure shown twice in one show gets a copy (`used`). `destroy` shrinks only the show's own canvases.
- **Impact ahead (P4).** It is refused after `release` (`ended`). It is adopted only on the same show, key and blow within 6 ms. A prepared-twice show reuses the handle. A show on screen at `start - 1000` skips the early call (and so does any `.mth-spectacle`; the hidden title host is in the DOM only synchronously). Every run ends through `finish`, so `release` always comes. Reduced or static mode never calls it ahead.
- **Off-thread decode (P1).** Fallbacks: no `fetch`, a CORS error, a non-OK response, and a non-image body all go to `<img>`. A cross-origin bitmap taints the canvas, and `analyse` and `profile` catch the SecurityError (alpha false). An unknown header decodes whole and scales from the bitmap. The PNG, GIF, WebP (VP8, VP8L, VP8X) and JPEG SOF offsets were checked against the formats. An SVG token fails the blob path and then the `<img>` path at worst: one warning per URL per session, never drawn (`picOf` skips svg).
- **Overlays and input.** The root is removed in every `finish` path (end timer, click, Escape, the key, stop, replaced, scene, error in mount). Escape is listened for only while something is mounted. The hidden title-measuring host has `pointer-events: none` and lives for one synchronous call.
- **Clock.** Prepare and mount both use `toPage(show.at)`. A clock re-sync over 6 ms between them only makes the mount play a fresh impact (perf, not sync).
- **Info leaks.** The queue entries carry only id, at and until. A skip carries no payload. Counts are only of visible cards.
- **Tests.** `dev/test-spectacle.mjs` OK 38, `dev/test-spectacle-player.mjs` OK 11, `dev/test-spectacle-perf.mjs` OK 11, `dev/test-state.mjs` 17 passed. plus-ultra `scripts/check-everything.mjs`: 85 scripts passed, including `combat/check-gate.mjs` (20 checks). `sweep-checks/letters.mjs` was killed (exit 143) when my own 590 s `timeout` ended the run (exit 124). That was the limit of my run, not a test failure, and the script is unrelated to spectacle. The scripts after it did not run.

---

## Fixes

Uncommitted, on top of 435499e (TH) and 7d1dd1d (plus-ultra, version bumped to 0.20.14). Node only: no Foundry, no browser.
New test file `dev/test-spectacle-wave2.mjs` (T3, T7, T8 on a mocked DOM against the real looks); the rest went into the existing suites. The T3 and T7 tests were checked to fail with the old lines put back temporarily; the gate tests 6b/6c fail with the old fixed 15 s SAFETY; the cast tests are the repros above.

### T1 (fixed)
- `cast-pure.mjs`: new `tokenRenamed(r)`. A token whose name differs from its base actor's prototype token name (`protoName`, a new record field) is masked. Foundry's " (N)" suffix is stripped first, so numbered minions keep their art name. A player's own character (`owned`) is exempt: its player may name the token freely, and nothing is hidden from that table. `masked = disguised || renamed || tokenRenamed`.
- `cast-pure.mjs` `trackerName(tokenName, names)` and `adapter.mjs` `combatantsOfToken(td)`: `recordOf(token)` (an intro from the token HUD or the api) fills `combatantName` with the name of the token's combatant that the GM renamed in the tracker (the viewed combat first). `renamed()` then masks the intro the same way as the VS.
- Tests: `test-spectacle.mjs` "wave 2 T1" x2 (renamed token, number suffix, owned, no prototype name; intro of a combatant renamed in the tracker). `test-spectacle-player.mjs` "wave 2 T1" goes through the real adapter and writer: neither the VS payload nor the intro payload carries "Omni-Man", the title, the quote or the colour, and an "Omni-Man (2)" copy keeps the base intro.
- Not live: a real Token Config or tracker rename in Foundry. The picture rule is unchanged: only a texture disguise hides the art.

### T2 (fixed)
- `show-state.mjs`: `QUEUE_MAX` 4 -> 5, now the most shows live at once (on screen plus waiting; the same capacity as before). `startShow` refuses a sixth with `error: "queueFull"` instead of trimming, because the trim dropped the show on screen. A skip adds no live show and is never refused. "Skip for everyone" therefore always finds the show on screen.
- `show-writer.mjs`, `vs-controls.mjs`, `lang/{en,pl}.json`: the GM sees `MTH.Show.Err.queueFull` when an intro or a manual VS is refused. A refused AUTOMATIC VS is not used up (playedAt stays unset), and the writer GM gets `MTH.Show.Err.queueFullVs` (play it from the tracker). Seats waiting for it give up at their deadline.
- plus-ultra `scripts/combat/spectacle-gate.mjs`: `SAFETY` is now a floor. `safetyMs(busy, exp)` = max(busy, the VS's start deadline, which already counts the queue) + `VS_MAX` (4500) + `PAD`, at least 15 s and at most `SAFETY_MAX` (60 s). This combat's VS "start" hook re-arms the cap to the VS's end + PAD + 3 s. The re-arm never shortens the cap and never passes 60 s from the turn change. The clock is `performance.now()`.
- Tests: `test-spectacle.mjs` "wave 2 T2" (the queue6 repro): the sixth show is refused, a stop at 102000 stops show1, a skip still carries all five, and there is room again once show1 has ended. plus-ultra `check-gate.mjs` 6/6b/6c: with four 3 s intros and the VS, nothing is released at 15 s and the release comes at the queue-aware cap; the VS start re-arms the cap; SAFETY_MAX caps a busy that never ends.
- Not live: the notification wording; the gate with a real queue on a player seat.

### T3 (fixed)
- `look-vs.mjs` `figure` and `look-intro.mjs` `figureCanvas`: `if (hit && !used) return box(hit)`. prepare() only warms the cache. Mounts always pass `used`, so their path is unchanged. The crowd roster cells are covered too (they go through the same `figure` with the cell's own height).
- Tests: `test-spectacle-wave2.mjs` T3 x3 (VS with 1 foe, VS crowd roster with 5 foes, intro): the second prepare makes no figure canvas and no offscreen bake. With the old code they fail (two 704x1170 copies, and so on).

### T4 (fixed, both modules)
- TH `player.mjs playSound` and plus-ultra `scripts/turn/main.mjs`: `AudioHelper.play({ src, volume: 1, channel: "interface", ... })`, as core does. The interface channel's gain is the interface volume. `uiVolume(...) > 0` stays only as the "muted: do not even load it" check.
- Tests: `test-spectacle-player.mjs` S6/T4 (volume 1, interface channel); `check-gate.mjs` T4 (a source check of the turn notice). The `uiVolume` unit tests are unchanged, since the helper still decides whether the sound is muted.
- Not live: the audible level at the table.

### T5 (fixed)
- `cast-pure.mjs buildCast`: unmasked records are grouped first. A masked record groups by its public identity (side | name | picture) and joins the first unmasked card with that identity. It takes that card's tier through the existing merge rule ("named" + "named" -> "group", as for real guards). Masked records with no match share one card among themselves.
- Tests: `test-spectacle.mjs` "wave 2 T5" (the group.mjs repro): "Guard x3" with the villain in any record order; alone it is "Guard x1"; two impostors give "Guard x2".

### T6 (fixed in player.mjs; image-size.mjs not touched)
- New pure `scripts/spectacle/exif-orient.mjs` (`jpegOrientation`, `swapsSides`) reads the Orientation tag from the APP1 Exif IFD0 in both byte orders. In `player.mjs decodeBlob`, a JPEG with orientation 5-8 ignores the header size and takes the existing "decode whole, scale from the bitmap" path, where the size is the turned one. Orientations 1-4 and other formats are unchanged.
- Tests: `test-spectacle-perf.mjs` "wave 2 T6" (all 8 values in II and MM, no EXIF, PNG, cut short, out of range). `test-spectacle-player.mjs` "wave 2 T6": a 4032x3024 stored JPEG with orientation 6 gets no resize box from the header and is scaled to 1152x1536 from the turned bitmap.
- Not live: how Chromium's createImageBitmap orients the picture. The fix depends only on the bitmap's own width and height, not on whether the browser applies the resize box before or after the turn.

### T7 (fixed: VS including the roster panels, and the intro)
- `bake-budget.mjs bakeOwners()` records which show ids baked which panel key. Both looks `claim` a key in prepare and `forget` it when the mount takes the panel or the cap evicts it. `release(showId)` (player.mjs already calls it for every show, mounted or not) now shrinks and deletes the panels that no other show still wants.
- Tests: `test-spectacle-wave2.mjs` T7 x3. VS normal and crowd: the panels survive while a second show with the same key still wants them, and shrink to 0x0 after both shows release. The intro panel shrinks on release. Plus a bakeOwners unit test. The existing P5 source check was updated for the new `panelOwners.forget(key)` line.
- Not live: a window resize between prepare and mount. The mount bakes its own key, and the prepared panel now goes on release.

### T8 (mitigated; needs a live measurement)
- `bake-budget.mjs bakeIdle()` replaces `requestIdleCallback(..., { timeout: 100 })` in both looks' prepare. With nothing on screen it behaves as before (100 ms timeout). With a show on screen (`.mth-spectacle` in the DOM) there is no timeout, and a bake step runs only in an idle slot with at least 8 ms left. If the show leaves no such slot, the queued show's bakes wait for its end. `late()` then stops them and the mount bakes the rest, which is the old behaviour when the lead runs out.
- Tests: `test-spectacle-wave2.mjs` T8 x2: the timeout applies only when nothing is on screen; a 3 ms slot is skipped and a 12 ms one used; the end of the show releases the wait; both looks use it.
- Live QA still needed: "intro then VS" and "two intros" on a 60 Hz and a 165 Hz seat. Measure the first show's frame times while the second one prepares, and whether the second show's first frame now pays for bakes its lead could not do.

### Verification
- TH: every `dev/test-*.mjs` passes: test-spectacle 48, test-spectacle-player 13, test-spectacle-perf 12, test-spectacle-wave2 8, test-state 17. The expr, stage, voice and speaker suites (not touched by this fix) also pass.
- plus-ultra: `combat/check-gate.mjs` 26 checks, 0 failed; `combat/check-sides.mjs` 39; `combat/check-lang.mjs` and `turn/check-lang.mjs` OK. Full `scripts/check-everything.mjs`: 85 scripts passed (all suites before `sweep-checks/letters.mjs`, including check-gate). `letters.mjs` was killed (exit 143) when my 590 s `timeout` ended the run, the same place the reviewer's run stopped. It is the LETR sweep, unrelated to spectacle; it and the scripts after it did not run.
- Line endings kept: CRLF in look-vs, look-intro and test-spectacle; LF elsewhere.
- Files TH: scripts/spectacle/{cast-pure,adapter,intro-data,show-state,show-writer,vs-controls,player,look-vs,look-intro,bake-budget}.mjs, new scripts/spectacle/exif-orient.mjs, lang/{en,pl}.json, dev/test-spectacle{,-player,-perf}.mjs, new dev/test-spectacle-wave2.mjs. Files plus-ultra: module.json (0.20.14), scripts/combat/{spectacle-gate,check-gate}.mjs, scripts/turn/main.mjs.
