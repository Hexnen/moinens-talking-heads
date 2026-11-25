# Wave 2: live QA of the wave-1 fixes

Live QA agent, 2026-11-25. No module code was changed: every check used console instrumentation only. Setup:

- Lane 1 (`multi-foundry.ps1`, lease `th-wave2-liveqa`, released afterwards). GM = `claude` on 127.0.0.11:30001, player =
  Test Gracz 1 on 127.0.0.13:30001. There were never more than two Foundry clients at once, counting the headless recorder.
- **Lane fix needed first.** Lane 1's `modules\invincible-plus-ultra` junction pointed at `C:\ipu-tactics` (plus-ultra
  0.20.2, the tactics worktree), so `spectacle-gate.mjs` returned 404. I pointed the junction at the main plus-ultra
  (0.20.13) and restarted lane 1. After the QA I pointed it back to `C:\ipu-tactics` and restarted the lane again.
  **Any earlier "live on lane 1" check of plus-ultra code (for example the stage fixer's) ran against 0.20.2, not the
  working tree.**
- Test data on the lane's copy of the `invincible` world:
  - a scene `TH-QA` with five tokens: the player's `ZZ-P10-Player` (Denizen) and Invincible on the heroes' side;
    `QA Villain` (a copy of Szara Wampirzyca with art displayName "Omnivamp" and intro title "Viltrum Queen", quote
    "Think, Mark!", colour #aa0000); an unlinked `QA Villain` token disguised as Białowłosa and named "Stranger"; and
    `QA Villain Two` (displayName "Omniboss", "Viltrum General", "Think harder, Mark", #aa0000), whose combatant was
    renamed "Masked Thug";
  - a few combats created and deleted;
  - temporary settings: vs/intro sound = core `sounds/notify.wav` / `sounds/drums.wav`, plus-ultra turnGm/turnSound on,
    playerExpressions on, and ai-gen disabled briefly;
  - the player was temporarily given ownership of Invincible and QA Villain.

  All of it was deleted or restored afterwards. The `spectacle` setting was reset to `{}` (see F1). Active scene:
  ZZ-ultra again.
- Instrumentation on both seats logged the `moinensTalkingHeads.spectacle` hook (start, clash and end with ms
  timestamps), DOM inserts of `.mth-spectacle`, plus-ultra's `.icb` (start banner) and `.itm` ("YOUR TURN"), and every
  `AudioHelper.play` call.
- Recordings (headless player recorder, `dev/record-player.mjs`; frame folders and temporary profiles deleted):
  - `C:\Users\santa\AppData\Local\Temp\claude\48dc353776a1781e\157e03a1-c212-4488-af5f-a72ab212e5d0\scratchpad\qa\media\spectacle-intro-vs-player.webm`:
    the QA Villain intro, then the Stranger (disguised) intro, then the VS, as the player saw them.
  - `C:\Users\santa\AppData\Local\Temp\claude\48dc353776a1781e\157e03a1-c212-4488-af5f-a72ab212e5d0\scratchpad\qa\media\vs-eye-strips-player.webm`:
    the VS with names off (eye strips).
  - Stills of both are in the same folder.

Result: **22 pass, 3 fail (1 high, 1 medium, 1 low), 4 not testable.**

## Findings

### F1 (High): after a server restart, every new show is scheduled hours ahead; the VS and start banner are lost

Show times are table ms from `game.time.serverTime` (through LETR's clock). That value is the server's uptime, and it
starts again near 0 after every server restart. The `spectacle` setting keeps the last show's `at` / `until` from the
previous server run. After a restart that show looks live (`now < until`) for as long as the old uptime was.

What I saw on lane 1 right after the restart:
- The stored show had `until` = 35 808 958 ms. The new `tableNow()` was 202 783 ms.
- `api.vs.expect(combat)` returned `deadlineMs: 35 613 609` (9.9 h). The new S5 term
  (`tailOf(readShow()) - now`) carries the stale tail straight into the deadline.
- `api.intro.play(Invincible)` was written with `at` 9.88 h in the future and the stale entry in its `queue`
  (`startShow` puts the new show after every live entry). Nothing played on either seat.

Consequences:
- After any restart of a server that had run for a while, no intro or VS plays until the new uptime passes the old one.
  That is hours, or days on a long-running server.
- plus-ultra's start banner waits on `waitStart` with the 9.9 h deadline, so it never shows.
- "YOUR TURN" is held only up to the 15 s SAFETY, so it arrives late.
- Workaround seen live: two `api.vs.stop()` calls cleared the stale entry and the queued one. A GM would not know to
  do this.

Repro:
1. Play any show (or have one in the setting from earlier).
2. Restart the Foundry server.
3. As GM, run `api.intro.play(token)` and compare `api.spectacle.state().at` with `api.spectacle.tableNow()`.

Severity: high. In normal use it silently disables the whole spectacle layer after a restart.

Likely fix direction (not done):
- Store a server-run marker (for example the server start in wall-clock ms) or wall-clock times with the show.
- Treat a show whose `wrote` is later than `tableNow()` as stale.

### F2 (Medium): the intro of a renamed combatant shows the real name, title, quote and colour

The S1 fix masks a renamed combatant in the VS (live: the card shows "Masked Thug", no colour). The intro does not.
`show-writer.mjs` `opIntro` builds the record from `recordOf(token ?? actor)`. `docsOf` turns a Combatant into its token,
so `combatantName` is always "" there and `renamed()` is never true.

Live payloads, readable by every player in the world setting:
- `api.intro.play(<Masked Thug combatant UUID>)` gave
  `{name: "Omniboss", title: "Viltrum General", quote: "Think harder, Mark", color: "#aa0000", img: <base art>}`.
- `api.intro.play(<the token's UUID>)` gave the same payload.

The disguised token (Stranger) was masked correctly: `{name: "Stranger", img: <token texture>, title: "Stranger",
quote: "", color: ""}`.

Repro:
1. Rename a hostile combatant in the tracker.
2. As GM, run `api.intro.play(combatant.uuid)` or `api.intro.play(token.uuid)`.

Severity: medium. It is reachable only through the API or a macro, but it leaks exactly what S1 hides. The node test
covered only records built with a combatant name.

### F3 (Low): the VS look takes names / strips from the live `vsNames` setting, not from the show

`look-vs.mjs:253` `showNames()` reads `game.settings.get(MODULE_ID, "vsNames")` when the show mounts. The payload has no
names/strips flag of its own.

What I saw: the GM wrote a VS with `vsNames` off and switched it back on 0.1 s later, inside the 1.2 s lead. The player
then got the figure layout with "?" name tags (still), media `vsnn1.jpg` / `vsnn2.jpg`.

The reverse case would give eye strips with names in the payload. The same mismatch can hit a late joiner or a reload
mid-show after the GM changed the setting.

Repro:
1. Set `vsNames` off.
2. Run `api.vs.play()`.
3. Set `vsNames` on again within the lead.

Severity: low. Nothing leaks ("?" everywhere); it is the wrong layout. Fix direction: carry `names: false` (or the
mode) in the VS payload and let the look read that.

## Spectacle checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 1 | Begin Combat while an intro plays (S2): the VS queues after it, the start banner and "YOUR TURN" wait | **pass** | QA Villain intro written, `startCombat()` 0.5 s later. Both seats: intro start +0, VS start at the intro's end (124 597 / 124 576 ms log time), intro end in the same ms, VS end +4.0 s. No `.icb` start banner on either seat (the VS replaces it). GM "YOUR TURN" (turnGm on) 15 ms after the VS end, 4 s after the intro ended. A second run, where the player's character went first: the player's "YOUR TURN" 5 ms after the VS end. |
| 2 | `expect()` deadline covers a live intro (S5) | **pass** | At Begin Combat, `expect().deadlineMs` = 6896 (lead 1200 + VS queued behind ~2.7 s of intro + pad), not the bare lead. |
| 3 | Skip for everyone during an intro with a VS queued (S3) | **pass** | `api.vs.stop()` (the op the Shift+click / `spectacleSkipAll` sends) 1.1 s into the intro: `stopped: [intro id]`, the VS kept `at`. The intro ended on both seats in the same ms (59 492 / 59 492). The VS started at the intro's original end (61 398 / 61 404) and played the full 4 s. The UI click itself was not used. |
| 4 | Auto VS with an empty side while another show is live (S4) | **pass** | Combat with heroes only, started during intro A: the writer wrote `skip: true` carrying A in `queue`. VS "end" fired on both seats, A was not cancelled and ran to its end. The start banner showed (correct: no VS). Intro B, written right after, got `at` = A's `until` and started in the ms A ended. No overlap. |
| 5 | Interface volume 0 = silent (S6) | **pass** | Core interface volume 0 on both seats, intro + VS + start with GM "YOUR TURN": no `AudioHelper.play` from Talking Heads or plus-ultra on either seat (at 0.5 the same run logged drums, notify, notify). The only sound at 0 was yze-combat's own card-flip (not ours, interface channel). |
| 6 | Disguised villain in VS and intro (S1) | **pass** | VS card `{name: "Stranger", img: token texture, color: ""}`. Intro `{name/title: "Stranger", quote: "", color: ""}`, with no "Omni", "Viltrum", "Think" or #aa0000 anywhere. Seen on the player's screen (`intro-disguised-player.jpg`: blue default colour, "STRANGER", Białowłosa picture). |
| 7 | Renamed combatant in the VS (S1) | **pass** | VS card "Masked Thug", colour "", no "Omniboss" (`vs-player.jpg`). Note: the card still shows the base actor's art picture. That is by design (S1 keeps the picture rule for disguise only), but the picture is recognisable. The user may want to decide this. |
| 7b | Renamed combatant in the intro (S1) | **fail** | F2. |
| 8 | `vsNames` off: no names in the setting (S7a) | **pass** | Payload as read on the player seat: all five cards `name: "?"`. |
| 9 | Grid edit / canvas redraw after a skip (S8) | **pass** | The player skipped locally 0.6 s into an intro. The GM changed `grid.size` twice: two `canvasReady` on the player inside the show's window, no new "start", no `.mth-spectacle` in the DOM. |
| 10 | Visuals after the cache / bake changes (S11 looks): intro, VS figures + names, VS eye strips | **pass** | Both webms. The plain intro (portrait, quote bubble, name + title band), the disguised intro, and the VS with five figures and name tags all look right. Eye strips with names off: three foe bands (eyes) and two hero bands. Cosmetic note: Invincible's auto band (token art, no strip) is cut above the goggles, so his eyes are at the band's lower edge (`vsstrips2.jpg`). |
| 11 | Restart persistence (found during setup) | **fail** | F1. |
| 12 | Names / strips layout follows the show | **fail** | F3. |
| - | Memory over a long session (S11 budgets) | not testable | Needs hours of play. Not measured. |

## Stage checks

| # | Check | Result | Evidence |
|---|---|---|---|
| 13 | GM drag while another bust is taken down (M2) | **pass** | Three busts. Synthetic pointer drag of bust 1 (50 ms steps, 40 moves); `api.hide(bust 2)` at step 12. The order live during the drag went `ZFJM:0,VjUV:1,4Gmp:1` -> `ZFJM:0,4Gmp:1` -> `ZFJM:1,4Gmp:0`. Drop wrote `[4Gmp, ZFJM]`. No window error, no unhandled rejection, no console error, no `.is-dragging` left. |
| 14 | Alt-Tab during a press (L4) | **pass** | Synthetic events, so not a real OS Alt-Tab. pointerdown on a bust + window `blur` + move without a button: no drag. The same with the button held after the blur: no drag. pointerdown + move with `buttons: 0` (a lost release): no drag. Control: pointerdown + move with the button: drag starts. `blur` during that drag: drag cancelled, order unchanged. |
| 15 | Escape inside a sheet input with the bar open (L9) | **pass** | Real right-click opened the bar. The actor sheet was rendered by script, its name input focused by script (a real click outside the bar closes the bar by design), then a real Escape key. The input got the keydown with `defaultPrevented: false`, and the bar stayed open. Control: Escape with focus on the body closed the bar. |
| 16 | Player error texts are translated (L6) | **pass** | Player owns QA Villain, `playerExpressions` on, GM logged out (no writer). Real right-click on the own bust, click "Smile": toast "Talking Heads: the expression could not be changed (no GM online)." (not `noWriter`). Stage `aria-label` "Talking Heads". The Polish strings were only checked in `lang/pl.json` (all 9 codes + label present), not live. |
| 17 | Forced WebGL context loss / restore, ai-gen renderer (M1) | **pass** | Player seat. The renderer was confirmed by its shader (`uExact`, depth-aigen.mjs). Before: 124 draws/s, 2 busts `depth-live`. `loseContext()`: 0 draws, `depth-live` removed, flat `<img>` at opacity 1 (busts stay visible). `restoreContext()`: 120 draws/s, `depth-live` back on both, busts visible in the screenshot. No errors. |
| 18 | Context loss / restore, DepthView fallback (M1) | **pass** | ai-gen disabled in the world (lane copy) and the player reloaded. Renderer = DepthView (shader without `uExact`). Loss: 0 draws, `depth-live` 0, imgs visible. Restore: draws resumed, `depth-live` 2, busts visible. No errors. ai-gen re-enabled afterwards. |
| 19 | Reduced motion = static depth (M3), both renderers | **pass** | Headless player (the Browser pane throttled rAF to ~1 Hz, so its rates were not usable). DepthView: normal 646 draws / 2 s, reduced **0** with `depth-live` still 2 (static depth picture), normal again 648. ai-gen: normal 1196, reduced **0** (`depth-live` 2), normal again 1308. |
| - | Writer hand-over between two GMs (L5), HUD follow timing (L8) | not testable | Not in this brief's list. Two GM seats would exceed the instance limit together with the player. |
| - | Real OS Alt-Tab | not testable | No OS window switching from the pane. Covered by the synthetic blur in check 14. |

## Expressions / workshop (no paid calls)

All paid paths were blocked by the setup:
- ai-gen has no API key in that browser;
- `DialogV2.confirm` was stubbed to answer "No" after 1.5 s (once restored to show the real dialog, answered "No" by a
  click);
- ai-gen's `batch.listBatches` was wrapped to add fake pending records;
- `estimateGeneration` was wrapped to report `hasKey: true`, only to reach the confirmation.

Everything was restored afterwards and the workshops closed.

| # | Check | Result | Evidence |
|---|---|---|---|
| 20 | Pending-batch deselection (H2) | **pass** | Fake pending items for Invincible (no art): an anchor with `then` smile + laugh, expr sad, strip, and a depth batch for angry. Workshop tiles: neutral "in a batch…", smile/laugh "after the anchor…", sad "in a batch…", all **unselected**; strip checkbox unselected; pose selected (missing); angry selected as a picture with status "depth map in batch…". "Select missing" -> angry, surprise, shy, worry, determined (no pending key). |
| 21 | Double-click guard (M1), Generate and Depth | **pass** | Generate: two synchronous clicks + a third 200 ms later while the confirmation was open gave **one** confirmation. Without the key stub the same triple click gave 2 "no API key" warnings (the synchronous second click was ignored). Depth for selected on QA Villain Two (smile, laugh, sad selected): the same triple click gave **one** confirmation ("2 depth map(s) … laugh, sad"). `inFlight` was false again after "No". |
| 22 | Confirmation warns about pending keys (H2) | **pass** | Sad selected by hand: the real dialog shows the warning box "Already in a pending batch: neutral, sad. Confirming pays for them again." above the cost lines. It renders correctly (screenshot taken in the run). |
| 23 | Depth skips keys whose map is pending (H2) | **pass** | A fake depth batch for QA Villain Two's smile gave the warning "Talking Heads: depth map already in a batch, not ordered again: smile.". The confirmation listed only laugh and sad. |
| 24 | Batch failure warnings render, once per batch (H1, L3) | **pass** | `Hooks.callAll("aiImageGen.batchUpdate", rec)` twice with a done record: the anchor refused by moderation (then smile, laugh), expr sad 500, strip 500. Result: **one** permanent warning "Talking Heads: pictures from a batch did not arrive: Invincible: the anchor was refused by moderation (not sent: smile, laugh); Invincible sad: 500 server error. Details and retry: …", one strip error toast, tiles neutral "refused (moderation)" and sad "failed". The second hook call was deduped. Toasts render correctly over the workshop. The strip error flag it wrote on Invincible was removed. |

## Environment notes

- The Browser pane ran hidden. rAF there ran at ~30 Hz at first and later at ~1 Hz, so draw rates from the pane are not
  meaningful. Rates were measured in the headless recorder instead (check 19).
- The plus-ultra combat banner toast area sits under the initiative bar: the player's notification was partly covered
  by the combat tracker strip. This is outside Talking Heads.

## Fixes (F1, F3)

Fix agent, 2026-11-25. Node tests only; Foundry and the browser were not opened. Nothing committed.

F2 was already fixed by 66e2743, checked by reading the code only. `recordOf` on a token (not a combatant) now takes
`combatantName` from the tracker (`trackerName(token.name, combatantsOfToken(token)...)`), so `opIntro`'s
`recordOf(token ?? actor)` masks a combatant renamed in the tracker. The test-spectacle-player test "wave 2 T1" covers it.

### F1: show state after a server restart (fixed)

- `show-state.mjs`: new `isStale(show, now)` and `CLOCK_SKEW` (15 s). A show is stale when any of these holds:
  - it was written after `now`: `wrote - now > CLOCK_SKEW`. The clock went back, which is what a server restart does.
  - it starts more than `FUTURE_MAX` (60 s) ahead, or ends more than `FUTURE_MAX + LENGTH.vs.max` ahead. These are
    absurd forward values.
  - `now` is not finite.

  A stale show and its whole queue count as finished in `isLive`, `liveEntries`, `tailOf`, `busyMs`, `joinPlan` and
  `stopShow`. A queue entry with absurd times is dropped on its own. `phaseOf` says `"stale"`. So `startShow` schedules
  the next show from `now + lead` with an empty queue, stale shows never make the queue "full", and the GM's stop says
  `nothingLive`. The 15 s margin keeps the old behaviour of a seat up to 10 s behind (it still waits).
  - Residual case: the old server ran only a few seconds longer than the new one has. Then the old show is not stale.
    It can hold the next show back by at most `CLOCK_SKEW` + one queue (about 40 s), not hours.
- `player.mjs`: a run fixes its start and end on the page clock when it is scheduled (`run.startPage` / `run.endPage`).
  - A table clock that jumps afterwards cannot move a run that is already scheduled.
  - `busyMs()` and `current()` cannot report the jump as hours left.
  - A reload, late joiner or rejoin goes through `joinPlan` / `isLive`, which now refuse a stale show.
- `index.mjs`:
  - `expect()`: `busy` comes from `tailOf`, which ignores a stale show. The 9.9 h deadline is gone.
  - `prepareLook`: it now uses `isLive` (it no longer bakes a stale show's cast).
- plus-ultra 0.20.15, defence in depth: `spectacle-gate.mjs` `expected()` caps `deadlineMs` at `SAFETY_MAX` (60 s).
  An old Talking Heads with the bug can no longer hold the start banner for hours.
- Not done: the writer does not clear the stale setting on `ready`. Every reader treats it as finished, and the next
  write replaces it.

### F3: VS names / eye strips frozen into the show (fixed)

- `cast-pure.mjs`:
  - `vsPayload(records, { names })` writes `names: true | false` into the payload.
  - `sanitizePayload("vs")` keeps it. Only `false` turns names off. A missing flag (a payload written before this fix)
    counts as names.
- `look-vs.mjs`: `showNames(payload)` reads `payload.names` in both `prepare` and `mount`. The live `vsNames` setting
  is no longer read by the look. Every seat, a late joiner and a reload draw the layout the writer chose.
- `index.mjs`: the GM's `api.vs.preview` freezes the current setting into its payload too.

### Tests

- `dev/test-spectacle.mjs`, 54 (+4):
  - F1 stale after a restart (old run of ~10 h, new uptime 202 783 ms): nothing live, no tail, no join, no stop,
    phase `"stale"`;
  - the next show from now with no stale queue; `expectVs` deadline = lead + pad; a skip carries no stale queue;
    QUEUE_MAX stale shows are not "full";
  - absurd forward values (start, end, queue entry, NaN clock) and the 10 s-behind seat still pending;
  - F3 payload flag.
  - The closed-fields test now expects `names: true`.
- `dev/test-spectacle-player.mjs`, 16 (+3). A fake `game.time.serverTime = page clock + clockShift` simulates the
  restart.
  - The real writer, `api.vs.expect` and the player after a restart: a 3200 ms deadline (was hours); stop =
    `nothingLive`; the VS written at now + 1200 with an empty queue, mounted and ended on time.
  - A late joiner / `syncFromSetting` / `onSceneChange` (rejoin) does not schedule a stale show. This includes a
    short-uptime case 20 s ahead (under `FUTURE_MAX`), which the old code would have scheduled.
  - A run scheduled before the jump mounts at its page time; `busyMs` stays at most 4.2 s.
  - The test's `write()` helper now uses `P.tableNow()`.
- `dev/test-spectacle-wave2.mjs`, 9 (+1): the real look-vs `prepare` loads strips for `names: false` with the setting
  ON, and figures for `names: true` with the setting OFF. `vsNames` is never read.
- All new tests fail on the HEAD code (checked on a scratch copy) and pass now. All 20 TH node suites pass.
- plus-ultra `scripts/combat/check-gate.mjs`: 30 checks (+4: absurd deadline capped, normal one unchanged, YOUR TURN
  and the banner's `waitStart` end at SAFETY_MAX at the latest), 0 failed.
