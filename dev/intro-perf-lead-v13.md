# Intro lead v13: the ~12 ms frames before a cold first play, 2026-11-28

Status: **two of the three causes fixed; the third (LETR's shadow-drawing paint, about -930 ms) is LETR-internal and still drops a frame in
most GM plays.** Look verified identical, all variants. Nothing committed.

Budget: 6.06 ms per frame (165 Hz); metric = the cold first play (fresh Chrome profile per trial). Times are ms relative to the show's start.

## Result

Every trial is one cold play: a fresh profile, real art (lane-1 pose = copy of `omni-man_high.png`), 1600x900 window (inner 1584x892), 4.5 s,
lane 1, one client. Same method and same trial list before and after (`tools/l-before.txt`, `tools/l-after.txt`).
Clusters (trials out of 3 with an over-budget lead frame there): **P** play call (-1100..-1250), **L** LETR shadow paint (-800..-1000),
**M** mount (-250..-350). "clean" = no lead frame over 9 ms. Table made by `perf/lead-v13/tools/table.mjs`.

| variant | seat | before (3 cold plays) | after (3 cold plays) |
|---|---|---|---|
| cut-in | GM | P1 L3 M1 clean 0/3 max 12.2 | P0 L3 M0 clean 0/3 max 12.2 |
| cut-in | player | P0 L3 M1 clean 0/3 max 12.2 | P0 L0 M0 clean 3/3 max - |
| drop | GM | P1 L3 M0 clean 0/3 max 12.2 | P0 L3 M1 clean 0/3 max 12.2 |
| drop | player | P1 L3 M0 clean 0/3 max 18.2 | P0 L3 M0 clean 0/3 max 12.1 |
| smash | GM | P1 L3 M3 clean 0/3 max 18.1 | P0 L3 M0 clean 0/3 max 12.1 |
| smash | player | P1 L2 M0 clean 1/3 max 12.2 | P0 L0 M0 clean 3/3 max - |
| page | GM | P3 L3 M3 clean 0/3 max 12.2 | P0 L2 M1 clean 0/3 max 12.1 |
| page | player | P0 L3 M0 clean 0/3 max 12.1 | P0 L1 M0 clean 2/3 max 12.1 |
| collage | GM | P1 L3 M2 clean 0/3 max 12.2 | P0 L3 M0 clean 0/3 max 12.2 |
| collage | player | P0 L3 M0 clean 0/3 max 12.2 | P0 L3 M0 clean 0/3 max 12.1 |
| super | GM | P0 L3 M0 clean 0/3 max 12.2 | P0 L3 M0 clean 0/3 max 12.2 |
| super | player | P0 L3 M0 clean 0/3 max 12.1 | P0 L0 M0 clean 3/3 max - |
| press | GM | P2 L3 M1 clean 0/3 max 12.2 | P0 L2 M0 clean 1/3 max 12.3 |
| press | player | P0 L2 M0 clean 1/3 max 12.2 | P0 L1 M1 clean 1/3 max 12.2 |
| **all** | both | **P11 L40 M11, clean 2/42, max 18.2** | **P0 L27 M3, clean 13/42, max 12.3** |

The traced runs agree: before `b-tr-*` had P in 3/3 and M in 3/3; after `a-tr-gm-collage` has L + M (-290), `a-tr-pl-press` has L only.

Extras (2 cold plays each, before -> after):

| case | before | after |
|---|---|---|
| drop GM, 2.5 s | 18.1 (P, L x2) / 12.2 (L x2) | 12.2 (L x2) / 12.2 (L x2) |
| smash GM, 8 s | 12.2 (L, M) / 12.1 (L, M) | 12.1 (L, M@-289) / 12.2 (L) |
| page GM, 1280x720 (inner 1264x712) | 12.2 (M) / **24.2** (P, L x3, M) | **none / none** |
| super player, 2560x1440 fullscreen | 12.2 (L x2) / 12.2 (L x2); show 30.2@+44 both | 12.2 (L x2) / 12.1 (L); show 18.2@+32 both |

Summary rows: `perf/lead-v13/before-summary.txt`, `after-summary.txt`.

## Causes and fixes

### P, about -1170 ms (the play call): fonts -> moinen-maps relabels every district. FIXED (0/45 after, was 14/45)

- On a fresh profile, the intro's `prepare()` was the first code to ask for one of the intro faces (`document.fonts.load("bold 20px Comic")`).
  The font set's `loadingdone` event then made moinen-maps `districts.mjs` rebuild every district label (buildLabel/refreshLabel, ~3 ms)
  in the play-call frame. On the GM the show-setting document update (`#handleUpdateDocuments`) lands in the same frame. Verified by trace
  and in-page timing (an in-page run without the font request had no -1170 frame).
- Fix (`stand-warm.mjs`): `warmFonts()` asks for every intro face (`intro-kit` `fontSpecs(H)`) once per page, as the first step of the
  stand-in warm-up pass at load. The relabel then happens at load, unwatched.

### M, about -300 ms (premount mount): FIXED IN MOST PLAYS (3/42 after, was 11/42; extras 1/8, was 4/8)

- Cause: player mount -> `mountIntro` -> the variant's `V.mount`, which builds the DOM and forces a layout in layRibbon/layBalloon. The same
  task also ran the rumble words (LETR `L.play`) and the first animation-drain step, and the next frame then had the style/layout.
  In-page, cold: mount 5.5 ms (V.mount 4.0, rumble 0.6, drain 0.5). Foundry's own canvas uses about 3-4 ms of every frame, so this tipped
  the frame over the budget.
- Fix:
  - `intro-kit.mjs`: `drainAnimations` takes a new option, `defer`, that starts the first step one frame later. Steps past the deadline still
    run at once. The default is the old behaviour.
  - `intro-kit.mjs`: new export `afterFrames(n, fn)`.
  - `look-intro.mjs`: a premount (more than 100 ms ahead) splits the rumble words off and runs them 2 frames later (`afterFrames(2)`, skipped
    if the intro is destroyed or disconnected), and drains with `defer: true`. A late mount (100 ms or less ahead) keeps one task as before.
- After the fix, cold mount tasks in-page: cut-in 4.5, collage 4.1, press 3.6, drop 3.3, smash 4.0, **page 7.4** (V.mount 6.9; warm 2.5).
- What is left, from the `a-tr-gm-collage` trace:
  - the mount task itself (5.5 ms with V.mount's layout);
  - the deferred drain steps;
  - the rumble word's first LETR picture paint (`paintUnion < paintPicture < picture < frame@engine.mjs`, ~3.5 ms) at -290;
  - Foundry's per-frame canvas render (~3 ms).

  Each of these now has its own frame, and that frame is close to the budget. A frame is still dropped when two of them meet, in about 1 play in 14.

### L, about -930 ms (LETR's impact drawings painted ahead): REDUCED, NOT REMOVED (27/42 after, was 40/42; player 8/21, GM 19/21)

- Cause (traced): this is LETR's own rAF loop. It paints the early impact call's drawings one per frame, on full-window CPU canvases
  (`willReadFrequently`). Drawing #2 is the shadow frame: 24 enlarged blits of `alphaTint(PAPER/INK)` of the stand-in, plus the `P.inv` art.
  - Cold, it was 10.8 ms. That included the `alphaTint` read-backs of the GPU stand-in; LETR caches those per stand-in and colour.
  - Warm, it is still about 7 ms: CPU raster of a 1584x892 canvas.
- Fix (`stand-warm.mjs`): after `I.warm(stand-in)`, the warm-up rehearses the impact once, unseen. It calls `I.prepare({...hitSpec("stand-warm"),
  subject: stand-in})`, which paints every drawing, shows nothing and uses no flash budget. Then `freeArmed()` empties and drops the canvases
  and figure layers it made. The rehearsal has its own idle slot, is busy-guarded and appears in the timing log as `rehearse`.
  - Result: the silhouettes are cached before the show, and the 18 ms frames are gone.
  - Paint #2 is now 7.5-12.6 ms cold in-page (exp `a2`). Player seats are mostly under budget now; GM seats, with more on their main thread,
    mostly are not.
- Not fixable on the talking-heads side without changing the look. **Proposal for the LETR owner:**
  - Spread the drawing's raster across frames, for example by recording the 24 blits and replaying them in 2-3 chunks before the drawing is
    needed. The result is pixel-identical, because the drawings are painted ~900 ms ahead and shown only at the hit.
  - Or paint the shadow frame at a reduced backing size if the art allows it.
  - Either one is a LETR change under the moinen-letters sync rules (moinen-maps + the vendored plus-ultra copy, and the lanes'
    mmwt-tactics/ipu-tactics junctions). Not done here.

### Edge case: a warm-up piece already running at a show request (~42 ms). NOT SOLVED, by design

Portrait `I.warm` pieces take 40-56 ms. The new rehearsal piece is also about 50 ms (LETR `paintMax` 54). These pieces run in idle slots at
load, and each one checks `busy()` before it starts, but a piece that is already running cannot be cut short. A show requested in that ~50 ms
window waits for the piece. Solving this would mean splitting LETR's `I.warm`/`I.prepare` into steps that can be stopped (also a LETR change).
The window is only open at page load, while the stand-ins warm up.

## Look identity (verified)

`tools/sig.js` plays each variant on the GM with a fixed show id (so every seed is the same) and takes a signature at start + 40 ms. The
signature covers:
- the intro root's full DOM (tags, classes, inline styles, text);
- every WAAPI animation (keyframes, timing, start relative to the show's 0, within ±2 ms);
- a pixel hash of every canvas under the root, including LETR's drawings painted ahead;
- the stand-in's pixel hash;
- every LETR word call (text, place, size, start).

HEAD code (`before`) vs this change (`after`), `node tools/cmpsig.mjs before after`: **identical for all 7 variants** (dom 88-205 nodes,
22-43 animations, 8-12 canvases, 0-3 words). Data: `perf/lead-v13/sig/`.

## Tests

- New: `dev/test-intro-lead-v13.mjs`, 5 tests: `freeArmed`, `warmFonts`, `afterFrames` and the `drainAnimations` defer (fake rAF), plus
  source pins for stand-warm and look-intro.
- All 41 `node dev/test-*.mjs` pass.

## Changed files

- `scripts/spectacle/stand-warm.mjs`: `warmFonts`, `freeArmed`, the rehearse step.
- `scripts/spectacle/intro-kit.mjs`: `drainAnimations({defer})`, `afterFrames`.
- `scripts/spectacle/look-intro.mjs`: split premount (`mountIntro(..., split)`, deferred drain, rumble 2 frames later, `gone` guard).
- `dev/perf-intro-run.mjs`: the `--fullscreen` flag, needed for 2560x1440 on a 2560x1440 screen.
- New: `dev/test-intro-lead-v13.mjs`, `dev/perf/lead-v13/` (data + tools).

No other callers change: `defer` defaults to off, and `split` defaults to off.

## Verified vs not

Verified:
- P removed: 0 of 45 standard plays, 0 of 8 extras.
- M cut from 11/42 to 3/42; L cut from 40/42 to 27/42; no 18 or 24 ms lead frames any more.
- Clean plays went from 2/42 to 13/42.
- 1280x720 page: clean in both plays.
- Look identical (signatures), tests green.

Not verified, or not done:
- The L frame remains: 19 of 21 GM plays and 8 of 21 player plays still drop one frame (a few two) at about -930 ms. Removing it needs the
  LETR change above.
- The rare remaining M frame (page's cold V.mount, ~7 ms, is the largest single piece).
- The super 2560x1440 **show** frame (+32..44 ms) dropped from 30.2 to 18.2 ms, but it is still there. It is in the show, not the lead, and
  was not investigated.
- The edge case above.
- Only this PC was measured (one GPU, one lane, 165 Hz). Results on other machines are not known.
- 3 cold plays per variant and seat (6 per variant); the per-cell counts are small, but the totals (42 plays each) are clear.

## Data

Everything is under `dev/perf/lead-v13/`:
- `b*`: before trials;
- `a*`: after trials (`trial.log`, `<variant>.json`, `summary.json`);
- `*-batch.log`, `*-summary.txt`;
- `exp/`: in-page per-frame LETR paint and mount timing, after fixes;
- `sig/`: look signatures;
- `tools/`: `trial.sh`, `batch.sh`, `sum.mjs`, `table.mjs`, `frames.mjs`, `window.mjs`, `sig.js`, `cmpsig.mjs`, `exp.js` and others.

Raw traces are not kept in the module (too large). They were in the session scratchpad.

Cleanup done:
- test actor "ZZ Lead V13" deleted;
- `introLength` set back to 3000 and the show setting cleared;
- the pose copy removed;
- lane 1 stopped, the lock removed, the lease and the browser slot released;
- no Chrome left running.
