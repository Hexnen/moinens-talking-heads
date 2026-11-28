# Intro lead v15: LETR's impact drawings painted on the graphics card, 2026-11-28

Status: **LETR's lead frames are gone in 41 of 42 cold plays (16 -> 1), and plays with no lead frame over 9 ms went from 22 to 37 of 42.**
The impact frames look the same: pixels differ only at anti-aliased shape edges (0.5-1.15 % of pixels by more than 8 of 255).
**The goal (no lead frame over 6.06 ms) is not fully met.** What is left is mostly the talking-heads mount at about -300 ms (5 of 42
plays). That frame comes from forced layouts in `V.mount`, not from LETR. It also showed up in the cpu arm, and in v13/v14.
LETR 1.9.30 -> 1.9.31 (GPUPAINT, opt-in). Nothing is committed.

The owner decided on 2026-11-28 that slightly different pixels are acceptable. Only the intro uses the new path; every other LETR
caller keeps the 1.9.30 path byte for byte.

Budget: 6.06 ms per frame (165 Hz). Metric: the cold first play, with a fresh Chrome profile for each trial. Times are in ms relative to
the show's start.

## Result

Method, as in v14:
- lane 1, one client, a 1600x900 window (inner 1584x892), introLength 4500;
- real art: the lane's pose is a copy of `omni-man_high.png`;
- all 7 variants, GM and player, 3 cold plays per arm;
- the two arms ran **interleaved in one batch on the same build** (`tools/l-ab.txt`). The switch is `localStorage mth.letrPaint = "cpu"`,
  set on the join page, which gives LETR's old software path. So "before" = b* (cpu) and "after" = a* (gpu).

Clusters (trials out of 3 with an over-budget lead frame there):
- **P**: the play call, about -1100..-1250;
- **L**: LETR's painting, about -800..-1000;
- **M**: the mount, about -250..-350.

"clean" = no lead frame over 9 ms. Made by `perf/lead-v15/tools/table.mjs` (`perf/lead-v15/table.md`).

| variant | seat | before (LETR software paint) | after (LETR graphics-card paint) |
|---|---|---|---|
| cut-in | GM | P0 L1 M0 clean 2/3 max 12 | P0 L0 M1 clean 2/3 max 12.1 |
| cut-in | player | P0 L1 M0 clean 2/3 max 12.2 | P0 L0 M0 clean 3/3 max - |
| drop | GM | P0 L3 M0 clean 0/3 max 12.1 | P0 L0 M0 clean 3/3 max - |
| drop | player | P0 L0 M0 clean 3/3 max - | P0 L0 M0 clean 3/3 max - |
| smash | GM | P0 L0 M2 clean 1/3 max 12.2 | P0 L1 M1 clean 2/3 max 12.2 |
| smash | player | P0 L0 M0 clean 3/3 max - | P0 L0 M0 clean 3/3 max - |
| page | GM | P0 L0 M0 clean 3/3 max - | P0 L0 M2 clean 1/3 max 12.2 |
| page | player | P0 L3 M0 clean 0/3 max 18.1 | P0 L0 M1 clean 2/3 max 12.1 |
| collage | GM | P0 L2 M0 clean 1/3 max 12.2 | P0 L0 M0 clean 3/3 max - |
| collage | player | P0 L0 M0 clean 3/3 max - | P0 L0 M0 clean 3/3 max - |
| super | GM | P0 L2 M0 clean 1/3 max 12.2 | P0 L0 M0 clean 3/3 max - |
| super | player | P0 L1 M0 clean 2/3 max 12.1 | P0 L0 M0 clean 3/3 max - |
| press | GM | P0 L1 M2 clean 0/3 max 12.3 | P0 L0 M0 clean 3/3 max - |
| press | player | P0 L2 M0 clean 1/3 max 30.4 | P0 L0 M0 clean 3/3 max - |
| **all** | both | **L16** M4, clean 22/42, max 30.4 | **L1** M5, clean 37/42, max 12.2 |

Per seat:
- GM: L 9 -> 1 (the one left: `a3-gm-smash` 12.1@-968);
- player: L 7 -> 0.

Two more single frames came in after: `a3-gm-cut-in` 12.1@-1017, which is just outside the L window, and a P frame that did not come back
on the re-run. A trace of a traced run at about -910 showed only Foundry's own canvas tick there (7-8 ms under the tracer), with no LETR
work.

Extra interleaved trials, kept out of the table:
- **super GM, 4 per arm**: the cpu arm still had L frames (`x-b6` / `x-b7` / `x-b9`, 12.1 at -871..-883); the gpu arm had none;
- **page, 2 per arm, GM + player**: one M frame in each arm (`x-b5-gm` cpu, `x-a4-gm` gpu);
- `x-b4-gm-page` and `x-a5-pl-page` failed to give data (no frames / no json).

### Show frames (the show itself)

The show is not fully clean in either arm. 8 after-plays had one dropped frame inside the show, against 3 before. 5 of those 8 were early in
the show (19-139 ms), 4 of them in super. I tested this with extra interleaved super GM trials (4 per arm):
- the cpu arm had early show drops too (`x-b6` 18.2@32, `x-b9` 12.1@25);
- the gpu arm had none early (it had 12.1@2435 and 12.1@347).

Pooled super early-show drops are cpu 2/10 and gpu 4/10. That is the same thing in both arms, not shown to come from this change.

A traced run (`t2-gm-super`) shows where the time goes at the reveal (~27-42 ms). The page's thread was idle, and the GPU process was
rastering the newly visible intro DOM tiles (`RendererRasterWorker` 3.9 + 5.2 ms). This is the reveal of the premounted root, not LETR.
LETR's blow is at the clash, 540-900 ms into the show.

### The mount frame (M, about -300 ms): not LETR, not fixed

Traced in `t1-gm-cut-in`, `t1-gm-page` and `t2-gm-page`. The mount task (player `mount` -> `mountIntro` -> `V.mount`) runs right after
Foundry's canvas tick in the same frame. In page it took 11.7 ms under the tracer, made of 8 forced style/layout passes (0.7-1.9 ms each).
These come from the fitting loops that read `offsetWidth` / `offsetHeight` after setting sizes (`layRibbon` / `layBalloon` / caption fit
in `intro-kit.mjs`).

The root already has `contain: layout paint`. Removing this frame needs the mount split over frames, or the measurements batched (one
read pass). That is talking-heads work in all 7 variants, and it was out of this change's scope (the M rate is the same in both arms).

### The 24.3 ms GM super outlier (from v14)

It did not recur in 9 more GM super cold plays here (3 in the table plus 4 extras in the gpu arm, and 2 traced). The 24.3 ms in
`a2-gm-super` here is a **show** frame at +37 ms: the early-show reveal case above, not a lead frame. Round 3's first pass had a 24.3 ms
lead frame in `a3-gm-cut-in`, together with 23 show drops. That was taken under outside load, moved to `perf/lead-v15/contaminated/`,
and did not recur on the re-run.

## What changed

### LETR 1.9.31 GPUPAINT (canonical moinen-maps, vendored byte-identical to plus-ultra with `sync.mjs`)

All of this is in `scripts/letters/impact/index.mjs`:
- **`spec.paint === "gpu"`** (and `createImageBitmap` present) sets `env.gpu`. A drawing (not `rest`) is then painted on a plain 2D context
  (`ctxLayer`, no `willReadFrequently`, so it stays on the card). It is not rastered with a 1 px read but **kicked**:
  `gpuKick(c)` = `createImageBitmap(c).then(b => b.close())`. The card rasters the calls ahead, and nothing on the page's thread waits.
- Figure layers are kicked instead of read back (`flushLayer`).
- An armed `prepare` is reused only by a `play` in the same paint mode.
- New stat: `I.stats.gpuKicks`.
- **Without the key, nothing changes** (the 1.9.30 path). So maps, plus-ultra splashes and pixel-vfx words keep their exact pixels.

Other LETR files:
- `engine.mjs`: VERSION 1.9.31 with its comment.
- `impact/check-leadstep.mjs`: GPUPAINT checks in `--life` (18 checks there, all pass):
  - the default path reads;
  - the gpu path never asks `willReadFrequently` and never reads;
  - kicks = drawings + layers;
  - same plan sizes;
  - the stepped gpu path works;
  - the fallback without `createImageBitmap` works.
- `impact/README.md`: an option row and a "GPUPAINT (1.9.31)" section.
- `docs/letters/MANUAL.md`: a changelog line and a 21a bullet.
- `MANIFEST.json` / stamp: regenerated by sync.

### Talking-heads

- `scripts/spectacle/intro-kit.mjs`:
  - `hitSpec` adds `paint: "gpu"`;
  - new export `letrPaint()`. `localStorage["mth.letrPaint"] = "cpu"` removes the key (the A/B switch);
  - the stand-in rehearsal and all 7 variants go through `hitSpec`.
- `dev/test-intro-lead-v15.mjs` (new, 6 tests).

## Visual comparison (the impact frames look the same)

- **Lossless stills, read from the canvases** (headful, RTX 3070 Ti):
  - `dev/videos/lead-v15/stills/`: `stand-<variant>-<i>-<type>-{cpu,gpu,diffx4}.png` for cut-in, super and press × slam / shadow / lines;
  - `dev/videos/lead-v15/sbs-stand-*.png`: side by side, cpu | gpu | diff ×4.
  - The diff images show only thin edge lines (star, speed lines, rim); the figure is identical.
- **Numbers** (`perf/lead-v15/pixgpu-gm.json`, all 7 variants, three drawings each, 1584x892):
  - mean |diff| 0.12-0.36 per channel;
  - pixels differing by more than 8: 0.5-1.15 %;
  - pixels differing by more than 32: 0.19-0.43 %;
  - longest painting step: cpu 8.6-13.2 ms (5-6 steps), gpu 0.5-0.7 ms (1 step).
- **Films** (`dev/videos/lead-v15/`):
  - one GM recording, same seeds, both modes;
  - `<variant>-cpu.webm` / `<variant>-gpu.webm` (the whole show);
  - `<variant>-ab.webm`: side by side, then the impact moment at 1/4 speed;
  - `ab-reel.webm`: all 7, 20.3 MB;
  - `impact/<variant>-N.png`: the hit window's frames, cpu over gpu.
  - The two modes look the same in the films. **But the headless screencast did not capture LETR's impact drawings in either mode.** In
    the films the clash shows the figure and ribbon, never the black slam/shadow frames. The handle reported `mode: "full"`, 3 drawings
    painted, and 3 kicked in gpu mode. The cause is not found. So the films compare the rest of the show, and the impact drawings are
    compared by the stills and the numbers above.
- **Other callers (they do not opt in, so they are unchanged)**, measured for the record:
  - crit / hit / ko lines and slams with `paint: "gpu"` differ more at edges: mean up to 2.9, up to 9.7 % of pixels over 8;
  - `fig` drawings: mean about 0.03.
  - This is why the path is opt-in.

## Checks

All run with no perf running:
- maps `node scripts/letters/check.mjs`: 80155 checks, 0 failed;
- `sync.mjs --check ../invincible-plus-ultra/scripts/letters`: OK (86 files equal);
- maps `node dev/run-all.mjs`: 149/149 passed;
- plus-ultra `node scripts/check-everything.mjs`: 162 suites, 276855 checks, 0 failed;
- talking-heads `dev/test-*.mjs`: 43 of 43 files pass.

The first `check.mjs` run had one failure, in `check-life` F3, a frame-timing check: a burst frame took 24.2 ms. That run overlapped the
talking-heads tests. `check-life.mjs` alone then passed 64/64, and the full re-run passed.

## Verified / not verified

Verified:
- the live A/B on cold plays (the table);
- the pixel diff on live canvases (lossless, 7 variants);
- the step costs;
- the node checks;
- the default path unchanged: the code path only, plus the existing byte-identity checks.

Not verified:
- **the remaining mount frame** (cause traced, not fixed);
- **the early-show reveal drop in super** (in both arms; cause seen in one trace only);
- the films showing the impact drawings (they do not; see above);
- a seat with another GPU or a software-GL browser. Without `createImageBitmap` it falls back, but a GPU blocklisted to software raster
  was not measured.

## Files

- `perf/lead-v15/`:
  - `a*` / `b*`: the table's trials;
  - `x-*`: extras;
  - `t*`: traced (raw traces in the scratchpad, not kept);
  - `contaminated/`: taken under outside load, replaced;
  - `before-summary.txt` / `after-summary.txt`, `table.md`, `pixgpu-gm.json`;
  - batch logs;
  - `tools/`: trial.sh and batch.sh (mode arg cpu|gpu), sum / table / frames / window, `pixgpu.js`, `recplay.js`, `rec-ab.mjs`.
- `videos/lead-v15/`: the films, stills and side-by-sides above.

World state was restored:
- the test actor was deleted;
- introLength is back to 3000 and the show setting is cleared;
- the pose copy was removed;
- lane 1 was stopped, the lock cleared, and the junctions pointed back to base; lease and slot released.
