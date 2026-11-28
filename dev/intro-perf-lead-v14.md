# Intro lead v14: LETR's lead-in in steps, 2026-11-28

Status: **the player seat no longer drops a lead frame; GM lead drops went from 16 to 9 of 21 plays; the double drops (~18 ms) are gone.
Pixels are identical, proven live byte for byte.** The one LETR task still over budget on the GM seat is the raster of ONE full-view
drawing plus a figure layer's GPU read-back. Neither can be split without changing pixels in Chrome. LETR 1.9.29 -> 1.9.30 (LEADSTEP).
Nothing is committed.

Budget: 6.06 ms per frame (165 Hz). Metric: the cold first play (fresh Chrome profile per trial). Times are ms relative to the show's start.

## Result

Same method as v13:
- one cold play per trial (fresh profile), real art (the lane-1 pose is a copy of `omni-man_high.png`), 1600x900 window (inner 1584x892), 4.5 s;
- lane 1, one client;
- all 7 variants, GM and player, 3 cold plays each, so 42 before and 42 after;
- trial lists `perf/lead-v14/tools/l-b.txt` / `l-a.txt` (and `-redo` for re-runs).

Clusters (as in v13, trials out of 3 with an over-budget lead frame there):
- **P**: the play call;
- **L**: LETR shadow paint (-800..-1000);
- **M**: mount (-250..-350).

"clean" = no lead frame over 9 ms. The table is made by `perf/lead-v14/tools/table.mjs`.

| variant | seat | before, LETR 1.9.29 (3 cold plays) | after, LETR 1.9.30 (3 cold plays) |
|---|---|---|---|
| cut-in | GM | L1 M0 clean 2/3 max 12.2 | L0 M0 clean 3/3 max - |
| cut-in | player | L1 M0 clean 2/3 max 12.1 | L0 M0 clean 3/3 max - |
| drop | GM | L3 M1 clean 0/3 max 18.1 | L2 M0 clean 1/3 max 12.2 |
| drop | player | L3 M0 clean 0/3 max 18.2 | L0 M0 clean 3/3 max - |
| smash | GM | L2 M1 clean 1/3 max 18.1 | L1 M0 clean 2/3 max 12.2 |
| smash | player | L0 M0 clean 3/3 max - | L0 M0 clean 3/3 max - |
| page | GM | L1 M0 clean 2/3 max 12.2 | L0 M1 clean 2/3 max 12 |
| page | player | L0 M0 clean 3/3 max - | L0 M0 clean 3/3 max - |
| collage | GM | L3 M0 clean 0/3 max 18.2 | L3 M0 clean 0/3 max 12.1 |
| collage | player | L3 M0 clean 0/3 max 12.1 | L0 M0 clean 3/3 max - |
| super | GM | L3 M0 clean 0/3 max 12.2 | L2 M0 clean 1/3 max 24.3 |
| super | player | L0 M0 clean 3/3 max - | L0 M0 clean 3/3 max - |
| press | GM | L3 M0 clean 0/3 max 12.2 | L1 M0 clean 2/3 max 12 |
| press | player | L0 M0 clean 3/3 max - | L0 M0 clean 3/3 max - |
| **all** | GM | **L16** | **L9** |
| **all** | player | **L7** | **L0** |
| **all** | both | L23 M2 clean 19/42, 4 plays with an 18 ms frame | L9 M1 clean 32/42, none at 18 ms |

P was 0 everywhere, both before and after.

Notes:
- **One outlier.** `a3-gm-super` had a single 24.3 ms frame at -871 (four frames at once). It is in the L window, came once in 21 GM plays,
  and did not come back. Unexplained.
- **Show frames.** Two plays had one dropped frame inside the show (12 ms): `b1-gm-cut-in`, `b1-gm-drop` before, `a1-gm-super` after.
  There were none in the other 81 plays.
- **The before baseline came out lower than the brief's.** The brief counted 19/21 GM and 8/21 player; this baseline has 16 and 7. Same
  method, other days' noise.

Per-trial lines are in `perf/lead-v14/before-summary.txt` and `after-summary.txt`. Raw frame logs are in `b*-*/` and `a*-*/`, batch logs
in `before-*.log` / `after-*.log`.

Contaminated trials are kept in `perf/lead-v14/contaminated/` and replaced by re-runs. These trials ran while a node check suite was also
running, which skews the CPU:
- before: b1 collage/super/press GM+player, b2-gm-collage;
- after: a1 cut-in/drop/smash GM+player, a1-gm-page, and a2-pl-smash, which errored.

### A show asked for during the warm-up (the collision)

`tools/busy-run.js` asks for a show while the stand-warm is between pieces: `busy-warm` waits for a `warm` step, `busy-rehearse` for a
`rehearse` step. One run each, GM seat (`busy-warm-1.json`, `busy-rehearse-1.json`).
- **Warm-up steps.**
  - LETR's warm-up runs in steps: `warm(steps)` took 8-9 steps, longest 2.3-2.5 ms.
  - The rehearsal took 3 steps, longest 7.4-8.1 ms. That one step is the rehearsal drawing's raster, kept whole for the reason below.
  - In `busy-rehearse` the next character's warm-up (atom-eve) was **stopped** at once when the show was asked for (`r: "stopped"`).
    Before, a whole piece was 42-50 ms.
- **The show itself.**
  - `busy-warm`: show max 6.3 ms, so no drop.
  - `busy-rehearse`: show max 24.3 ms (one frame).
  - Both runs still had lead frames over budget (24.3 / 30.2 ms and a few 12 ms). The early ones are at the show's own L time, the show's
    own paint. Every LETR warm-up step that ran during the show stayed at or below 8.1 ms, so the long frames are not warm-up steps.
- **Not verified.** These are one run each, so there are no statistics. The 24-30 ms lead frames in collision are not attributed: they are
  the show's own first paint plus a decode while the page is also busy.

## What changed in LETR (1.9.30, canonical moinen-maps, vendored to plus-ultra)

The impact's long work now runs in steps (`scripts/letters/impact/draw.mjs`, `index.mjs`):
- **Pixel walks are generators.** The figure's cut-out and flood fill, the inked / posterised / turned / held / negative art, the rim's
  edge colour and the slice projections each yield every 4096 pixels (`STEP_PX`).
  - The plain functions are `runSteps(gen)`, so they run the same code body.
  - Medians use an exact bucket selection (`kthG`) instead of a full sort. It picks the same element, and the check proves it against the sort.
- **A drawing is painted in steps** (`paintG` / `paintFor`):
  1. the painters' calls are written down together with the art they need (`deferCtx`);
  2. they are played back and rastered as ONE step;
  3. each figure layer is one step.

  `f.cv` is set only when everything is done. `paint(h, i)` (when a drawing is due) still finishes it at once.
- **Between frames, `feed()` runs ~2.5 ms steps** in `requestIdleCallback` time. The frame loop's own painting ahead gets ~1.5 ms per
  frame. `warmFor` pieces run in steps inside their idle callbacks.
- **Steppers for callers.**
  - `I.warm(list, { steps: true })` and `I.prepare(spec, { steps: true })` return `{ step(ms) -> more?, done, cancel() }`. `cancel()` keeps
    nothing half done.
  - Without the option both behave exactly as before. That covers every other caller: maps, plus-ultra splashes, pixel-vfx words.
- **Stats.** `I.stats.steps` / `stepMax` / `paintMs`, and `warmForStepMax`.
- **Not split: the raster of one drawing.**
  - A raster in the middle of a drawing changed its pixels in Chrome wherever the cut fell. Tried: between a path's strokes, between a
    rotated figure's blits, at op boundaries with the state reset, in strips under a device clip or with a translate, and replayed on a
    worker's OffscreenCanvas with ImageBitmap sources at every smoothing quality. Data: `pixdbg3.json`, `pixclip.json`, `pixworker*.json`.
  - On 171 drawings, only cuts between top-level pieces kept every byte. The most expensive piece (24 paper-ring blits of a figure scaled
    ~3.5x, 5-7 ms, `pixcost.json`) is one piece anyway.
  - So the cut-in shadow drawing's raster (~8-10 ms here) is still one task.
- **Not split: a figure layer's read-back.**
  - A trace of a GM lead frame (`t1-gm-collage/`) shows `flushLayer`'s 1 px `getImageData` waiting on the GPU for ~4.2 ms
    (`RasterImplementation::ReadbackImagePixels`).
  - Replacing it with a `createImageBitmap` snapshot changed the layers' pixels, so the read stays.
- **Files:**
  - `engine.mjs` (VERSION 1.9.30);
  - `impact/draw.mjs`, `impact/index.mjs`;
  - `impact/check-leadstep.mjs` (new), run as section 12 of `impact/check-impact.mjs`;
  - `impact/README.md` ("LEADSTEP");
  - `docs/letters/MANUAL.md` (21a + changelog);
  - `MANIFEST.json` / `stamp.mjs`, written by sync only.

What is left, and needs a relaxed identity rule (an owner's call, not done):
- paint the full-view drawings on a GPU canvas;
- drop the figure layers' read-back, so the GPU work is not waited on in a lead frame.

Either would make the last GM L frame removable, but the drawing's pixels would differ from 1.9.29.

## What changed in talking-heads

- `scripts/spectacle/stand-warm.mjs`:
  - `runSteps(s, { stop, slot, ms, clock, note })` runs a LETR stepper one ~2 ms step (`STEP_MS`) per idle slot (`idleStep`). It checks
    `busy()` before AND after each idle wait, and cancels when a show is asked for. It returns "done" | "stopped" | "none". "none" means
    an older LETR, which did the work in the call itself.
  - The stand-in warm (`I.warm`) and the rehearsal (`I.prepare`) now ask for steps. The rehearsal is freed in a `finally`.
- `scripts/spectacle/look-intro.mjs`: the intro's lead warms its subject in steps and drops the warm-up when the start comes first.
- `dev/test-intro-lead-v14.mjs` (new, 8 tests). `dev/test-intro-lead-v13.mjs` has its source pin updated to the new calls.

## Pixel identity (verified live)

`perf/lead-v14/tools/pixcmp.js`, lane 1, GM (`pixcmp-gm.json`) and player (`pixcmp-pl.json`) seats.

Setup:
- the same calls on three engines:
  - LETR 1.9.29 (a copy of the previous folder imported by URL);
  - 1.9.30 plain;
  - 1.9.30 stepped at 0.3 ms per step;
- subjects: the intro's own Omni-Man stand-in (made and placed as the intro does), a visible token, and a point;
- specs: intro, crit, hit, blast and ko, so 15 calls;
- every drawing's canvas and every figure layer is read back whole and hashed (FNV-1a over all bytes), together with sizes, clip paths and
  layer placement.

Result: **allEqual: true on both seats**, 171 drawings and 104 figure layers. The node check `check-leadstep.mjs` also confirms that the
replay equals the direct op log on 240 drawings, and that stepped figure layers equal plain ones. Node checks alone were not enough: an
op-log check passed for cut variants that changed pixels live.

The 1.9.29 copy (1.1 MB) was deleted after the proof. To re-run `pixcmp.js`, restore it to `perf/lead-v14/letr-1.9.29/` from moinen-maps
commit ff02e34 (`git -C <moinen-maps> archive ff02e34 scripts/letters`, unpacked so the folder holds `impact/index.mjs`).

## Sync and checks

Sync:
- moinen-maps `node scripts/letters/sync.mjs`;
- then `sync.mjs <plus-ultra>/scripts/letters`;
- `--check` OK on both, 86 files.

Checks:
- `node scripts/letters/check.mjs` (maps): 0 failed, including impact section 12, "impact leadstep: 5 checks, 0 failed".
- Maps `node dev/run-all.mjs`: 149/149 passed in the final run.
- Plus-ultra `node scripts/check-everything.mjs`: 162 suites, 1 check failed. It was F3 in `sweep-checks/letters.mjs` (check-life): "a frame
  of the burst took 24.8 ms". The same suite run alone twice right after: 80155 checks, 0 failed, both times.
- About F3: it is a wall-clock flake in check-life.
  - check-life loads `engine.mjs` only, not `impact/`, and engine.mjs changed only its VERSION string.
  - Earlier, maps `letters.test.mjs` hit the same F3 (23.6 ms). Reruns: new 8/10 passed, base 9/9.
- Talking-heads: all 42 `dev/test-*.mjs` passed.

## Verified vs not

Verified:
- the before/after table (84 cold plays, same method);
- pixel identity on both seats (live, byte for byte);
- the node checks;
- stepped warm-ups give way when a show is asked for (stopped piece seen live);
- the trace attribution of the remaining L frame (GPU read-back + one raster).

Not verified:
- the collision runs are one each, so the 24-30 ms lead frames under collision are not explained;
- the single 24.3 ms frame in `a3-gm-super`;
- other machines and refresh rates;
- the other LETR callers (maps, plus-ultra splashes, pixel-vfx words) were not re-measured live. Their code path is unchanged (no
  `steps` option), and the plain paint now runs as `runSteps(gen)` with the same pixels.

Live state restored:
- actor 'ZZ Lead V14' deleted, introLength 3000, the show setting cleared;
- the pose copy deleted;
- lane 1 stopped, junctions pointed back, lane and slot released.
