# Intro lead: the LETR figure frame (24-30 ms at about -900 ms), 2026-11-28

Status: **cause found, fix written; MEASURED live 2026-11-28 (see "Measured" at the end): the frame is gone.** (The first agent's run ended before any perf trial;
the before/after table is in "Measured".) Nothing is committed.

## Cause (evidence)

- The existing trace (`dev/perf/press/gm-trace/summary.json`, cold, Omni-Man pose) shows one `FireIdleCallback` of 26.2 ms.
  The readback inside it is only 1.0 ms (`GetImageData`). The rest is JS:
  - `inkPixels < figureOf < warmBase < forStep` (17 samples): LETR's `I.warmFor`, queued from look-intro `prepare`;
  - `inkPixels < figPix < warmFigs < warm < prepare` (8 samples): look-intro's own `I.warm(stand-in)`.
  - So the cost is LETR's pixel work on the 256 px stand-in, not a GPU readback wait.
- Node bench (scratchpad `letr-lead/bench.mjs`, LETR 1.9.28 `draw.mjs` functions on the real 171x256 stand-in pixels), warm JIT, in ms:

  | function | lane-1 "Szara" pose | Omni-Man |
  |---|---|---|
  | `inkPixels` (each call; `figureOf` makes 2, `figPix` 1) | 0.8-1.2 | 5.0-6.6 |
  | `heldPixels` "n" (`I.warm`) | 0.2-1.9 | 3.2-12.7 |
  | `postPixels` (`I.warm`) | 1.0-3.1 | 4.4-7.4 |

  Per task that makes `figureOf` about 12-13 ms and `I.warm` about 15-25 ms with Omni-Man. When both land in one frame, that frame is 24-30 ms.

## Why intro-perf-v10 measured 12.3 ms

- The size of the pose file is not the reason: both pose files are 1024x1536, and the stand-in is 171x256 for both.
- **v10 measured on the lane's placeholder mannequin.** The lane-1 file `szara-wampirzyca-FtxZl2ve7PGup6Gj.*.png` is:
  - 19.5 % opaque, against 52 % for Omni-Man;
  - 114 colours, against 12 750 for Omni-Man.
- `inkPixels` sorts every figure pixel, and `heldPixels` converts every unique colour. Both are therefore 3-10x cheaper on the mannequin.
- **Not caused by later changes:**
  - Since 726bfee the shared `prepare` only gained collage's opt-in `V.ahead`.
  - `WARM_VERSION` bumps only make the GPU rehearsal run again. The rehearsal uses a synthetic figure, not the actor's.
- The regression was there all along on real art. v10's measurement did not cover real art.

## Fix (TH side; LETR unchanged)

The fix prepays the work at unwatched moments. It cannot be cut smaller on the TH side, because LETR keeps it in a private per-element cache.

1. **`intro-kit.mjs` standIn:**
   - The key is now picture + crop + canvas size, with no box place. The stand-in's pixels never depended on the place: the long side is always 256 and the aspect is the crop's.
   - A kept stand-in is moved to the requested box (`standAt`).
   - So one stand-in, and LETR's art of it, serves every variant and window size.
   - `nameBitmap(pic, url)` keys a picture by its file, so a re-decode (after a cache trim) still hits.
   - `hasStand` was added. `STAND_MAX` went from 4 to 12.
   - The drawing is unchanged (the same `drawImage` into the same canvas size).
2. **`look-intro.mjs`:**
   - `prepare` and `mount` name their pictures.
   - Right before `ahead.call`, the stand-in is put back at this show's box (`standAt`). This guards against another show of the same picture having moved it.
3. **`player.mjs`:** new `decodeOnce(url)`. It is warm()'s exact decode, without caching (or the cached picture if there is one).
4. **New `stand-warm.mjs`:**
   - `warmStands()` runs after `warmAfterLoad()` (the GPU rehearsal), and 3 s after each `canvasReady`. That hook is in `index.mjs`.
   - It picks up to 8 pictures in this order: poses of the scene tokens this seat sees, then visible actors' poses (player-owned first), then the scene tokens' portraits.
   - For each one it decodes, builds the stand-in, then calls `I.warmFor` and `I.warm`, one piece per idle slot.
   - It never runs while a show is scheduled or playing (`busyMs`/`showing`), and it skips static or reduced-motion seats and seats with impact off.
   - Switch: `localStorage["mth.standWarm"] = "off"` (for A/B). Dev stats: `standWarmStats()`.
   - A show of a warmed character then finds `figureOf`/`figPix`/held/post cached. The prepare's `warmFor`/`warm` and LETR's call become cache hits.
   - A character that was not warmed takes exactly the old path.
5. **Test:** new `dev/test-intro-lead-letr.mjs` (6 tests: key invariance, url naming, `warmList`/`candidateOrder`, source pins).
   - All 40 `node dev/test-*.mjs` pass.
   - The source asserts in `test-spectacle-perf.mjs` are untouched.

**Look:** the stand-in pixels and LETR's drawings should be unchanged by construction, as long as the decode is deterministic. That was not checked by pixel comparison.

## NOT verified

- **No live perf run at all.**
  - The campaign was planned and scripted (scratchpad `letr-lead/trial.sh`, `batch.sh`): a server restart, a fresh profile, 2 runs, GM and player, cut-in/collage/press, with the switch off and on, plus traces.
  - The first trial was killed before it wrote results. `dev/perf/lead-letr/b1-gm/` is empty.
- That the 24-30 ms frame is gone after the fix, and that the warm-up itself stays off any show: both are **unmeasured**.
- Load cost: up to 8 x (decode + about 40 ms of idle work) after world load. Memory: about 2 MB per kept stand-in with LETR's art. Neither was measured.
- Pixel identity of a stand-in made at load against one made at show time.
- Players: whether `game.actors` visibility covers the actors they get intros of.
- The candidate order on a big world.
- **Lane gotcha found:** `Config/options.json.lock` can be a DIRECTORY, so `rm -f` does not remove it; use `rm -rf`. Because of this, my first "restart" never restarted the server.

## Lane state

- Lane 1:
  - the test actor "ZZ Lead Perf" is deleted;
  - the pose copy `zz-leadperf-omni.png` is deleted;
  - `introLength` is restored to 3000.
- The server is stopped, the lock is removed, and the lease and slot are released. No Chrome is left running.

## Measured (2026-11-28, second agent)

**Result: the 24-30 ms lead frame is gone on real art, for GM and player, in cut-in, collage and press.** That rests on 36 cold trials, plus 4 more on the final code. Nothing is committed.

### Setup

- **Lane and actor:** lane 1, world `invincible`. The test actor "ZZ Lead Perf" is a copy of Szara whose pose points at a copy of `omni-man_high.png`. That is real art, not the mannequin. It has a real title and quote, and the player has ownership.
- **Settings:** `introLength` 4500, 1600x900, framePacing `display`, 165 Hz.
- **Each trial:**
  - server restart;
  - fresh Chrome profile;
  - join, then a 25 s settle;
  - then **one cold play**.
- **A/B switch:** `localStorage["mth.standWarm"]`, set to "off" or removed on the join page before load.
- **Seats:** the GM plays with `api.intro.play`. The player seat ("Test Gracz 1") plays with `perf-intro --here`.
- **Runs:** one client at a time throughout. 3 rounds x 3 variants x 2 seats x off/on, interleaved.
- **Files:**
  - tools in `dev/perf/lead-letr/tools/`: `trial.sh`, `batch.sh`, `sum.mjs`, the page runner `ev.mjs`, `busy.js`, `ident.js`, `setup.js`, `restore2.js`;
  - page probe: `dev/perf/lead-letr/probe.mjs`;
  - per-trial JSON and logs: `dev/perf/lead-letr/r*-*/`;
  - all rows: `summary.txt`.
- **Test-harness gotcha: phantom shows after a quick restart.**
  - The show queue runs on table time, which is the server's uptime.
  - A show written shortly before a restart is less than 15 s ahead of the new clock, so it is not judged stale. It stays "live".
  - Later shows then queue behind it, and after 5 of them you get `queueFull`.
  - The first batch hit this: GM shows were delayed by about 5 s, then came `queueFull`. I threw that batch away.
  - Every trial now clears the `spectacle` setting at its end (`tools/clear.js`).
  - Real play almost never restarts a server within 15 s of a show, but `isStale` cannot catch this case.

### Worst lead frame per cold play (ms, three rounds)

| variant | seat | warm-up OFF (before) | warm-up ON (after) |
|---|---|---|---|
| cut-in | GM | 24.2 / 24.1 / 30.3 | 12.1 / 12.2 / 12.2 |
| cut-in | player | 24.3 / 24.2 / 24.1 | 12.2 / none / 12.1 |
| collage | GM | 30.3 / 24.3 / 24.3 | 12.0 / 12.2 / 12.1 |
| collage | player | 24.2 / 24.2 / 24.3 | 12.1 / 12.0 / 12.1 |
| press | GM | 24.3 / 24.2 / 24.2 | 12.1 / 12.0 / 12.0 |
| press | player | 24.3 / 24.1 / 24.1 | 12.1 / 12.0 / 12.3 |

- **Warm-up OFF, 18 of 18 plays:**
  - a 24-30 ms frame between -730 and -940 ms;
  - usually an 18 ms frame and one or two 12 ms frames next to it.
- **Warm-up ON, 18 of 18 plays:**
  - no frame over 12.3 ms anywhere in the lead or the show;
  - one or two single 12 ms frames in 17 of the 18 plays. Each is one dropped 165 Hz frame.
- **Inside the show (0 to end), both modes:** max 6.2-6.3 ms and 0 drops, as before the fix.
- **Final code:** with the two changes below, 4 more ON plays (`f1-*`) gave the same result. Worst lead frame 12.1-12.2 ms, show max 6.2-6.3 ms.

### What the remaining 12 ms lead frames are

The `tr-*` folders hold the trace summaries. I deleted the raw traces (140 MB each).

| when | what runs in the frame |
|---|---|
| about -300 ms | The mount itself: mostly Web Animations `animate` JS, plus `layRibbon` forcing a layout. |
| about -950 ms | Collage `measure` and `animate`, plus a GPU deferred request. |
| about -1170 ms | The play call. |

- **Not LETR:** none of these frames is LETR pixel work.
- **Not new:** they were already there before the fix, alongside the old 24-30 ms frame. v10 measured them as 12.3 ms.
- **Still over budget:** each one is still one dropped frame against the 6.06 ms budget.
- **Not fixed:** they belong to the shared mount and kit, which was outside this task.

### Warm-up cost and timing at load

- **When it runs:** one pass at about 15-17 s after navigation, after the GPU rehearsal. It finishes well before the play.
- **How long it takes:** 0.8-1.05 s of wall time.
- **What it warms:** up to 8 pictures.
  - GM: Szara, Omni and 6 scene-token portraits.
  - Player: Omni first, plus 7 portraits. Szara is not visible to the player.
- **Main-thread pieces** (each runs in its own idle slot):

| piece | cost |
|---|---|
| decode | 6-20 ms, mostly off the main thread |
| `figureGeom` | 0.5-1.8 ms |
| `standIn` | 0.1-0.3 ms |
| `I.warm` on the mannequin | about 8 ms |
| `I.warm` on Omni-Man | 23-30 ms |
| `I.warm` on the webp token portraits | 42-84 ms |
| LETR's own queued `warmFor` pieces | 16 per pass, 90-180 ms in total, largest 15-32 ms |

- **What a viewer sees:** about 8 hitches of 25-85 ms within that 1 s, about 15 s after load.
- **Why that is acceptable:** the load already has 50-2000 ms frames at that point (gpu-warm, maps). It is an unwatched moment.

### Warm-up against a show (collision test)

The test is `tools/busy.js`, with results in `collision/*.out`. It starts a player show in the middle of the warm-up pass, right after the pass's first pieces.

- **Verified:**
  - no warm-up piece starts after the show is asked for;
  - the warm-up waits out the show, resumes after it, and finishes all 8 pictures.

**Found and fixed in `stand-warm.mjs`:**

1. **Resume delay.**
   - Before: the warm-up resumed about 350 ms after the show ended, while the eye is still on the table.
   - Fix: `busy()` now also holds for `AFTER_MS` = 1500 ms after a show.
   - Measured: it resumes 1.35 s after the end.
2. **LETR backlog.**
   - Before: the warm-up queued LETR `warmFor` pieces for picture after picture without waiting. LETR runs them in its own idle callbacks (timeout 250 ms), and TH cannot hold those back when a show comes.
   - Fix: a new `letrDrained` runs after each `warmFor`. It waits until LETR's `stats.warmFor` count has reached the queued pieces and stopped changing.
   - Result: at most one picture's 2 pieces are pending at any time.
3. **Stuck "running".**
   - Before: a pass that returned before its first await ("skip" or "no-letters") left `running` set for good, so later `canvasReady` passes never ran.
   - Fix: `running` is now reset in the promise's `.then`.

**Remaining, by design: a piece already running when a show is asked for.**

- Such a piece lands its frame at the request instant, about -1.2 s before the show starts.
- In the forced collision this was **one 42 ms frame**: a 45-50 ms portrait `I.warm` had started 40-90 ms before the request.
- It can only happen when a show is asked for inside the roughly 1 s pass window after a load, or 3 s after a scene change.
- The same play with the warm-up OFF has the old 24 ms frame at -930 ms instead.

**Not the warm-up:** in both modes, a show asked for during the load also has 24 + 12 + 12 ms frames at the mount. The cold page causes those.

### Pixel identity

Test: `tools/ident.js` on the GM seat, run after the warm-up. It compares two stand-ins of the same file with the same geometry:

- one made by the warm-up at load;
- one made right then from a fresh decode (the show-time path).

**Results:**

- both are 175x256;
- **0 of 179 200 bytes differ** (max delta 0);
- 55.6 % of the canvas is opaque.

**One stand-in serves every show:**

- the stand-in key is the same for all 56 combinations tried: 7 variants x 4 window sizes (current, 1920x1080, 1280x720, 2560x1440) x quote on/off;
- so the stand-in made at load is the one every show uses.

**LETR art follows the pixels:**

- LETR caches the art per source and treatment, with the parameters in the key (`figureOf`, `heldArt`, `postArt`);
- identical pixels therefore give identical art.

**Not done:** a frame-level comparison of the intro clips.

### Player

- On the player seat the warm-up runs and warms Omni first. The test actor has OBSERVER ownership, so it is visible, though `hasPlayerOwner` is false.
- The A/B result matches the GM's.
- The collision test ran on the player seat.

### Changes in this round (own files only)

- **`scripts/spectacle/stand-warm.mjs`:**
  - `letrDrained` after `warmFor`;
  - the after-show hold (`AFTER_MS`);
  - the `running` reset fix;
  - dev timing in `standWarmStats()`: `passes` and a per-piece `log`.
- **`dev/test-intro-lead-letr.mjs`:** one more test, with source pins for the three changes.
- **Tests:** all 39 `node dev/test-*.mjs` pass.
- **LETR:** unchanged.

### NOT verified

- **Lengths, sizes and variants:**
  - Only 4.5 s at 1600x900 was measured, on cut-in, collage and press.
  - The 2.5 s and 8 s lengths were not measured.
  - 1280x720 and 2560x1440 perf were not measured.
  - The drop, smash, page and super variants were not measured.
- **Characters the warm-up does not reach:**
  - This means more than 8 candidates, or a picture that is not visible at load.
  - Such a character still takes the old path and keeps the 24-30 ms frame.
  - The candidate order on a big world was not measured.
- **Look:** no frame-by-frame comparison of the intro itself. Only the stand-in pixels were compared.
- **Scene change:** the `canvasReady` pass (3 s after the scene is drawn) was not measured.
- **Memory:** about 2 MB per kept stand-in plus its LETR art. This is an estimate, not a measurement.
- **Remaining lead frames:** the 12 ms frames (mount `animate` and layout, collage `measure`) are not fixed.

### Lane state

- the actor is deleted, and so is the pose copy;
- `introLength` is back at 3000;
- the `spectacle` setting is cleared;
- the server is stopped and the lock removed;
- the slot is released;
- no Chrome is left running.
