# Wave 1: performance (measure + diagnose, no fixes)

HEAD 8cfcdf4, measured 2026-11-25 by the performance agent. No module file was changed. All instrumentation was injected
into the page over CDP and thrown away afterwards.

## Setup

- **Hardware:** this machine, NOT the user's home PC. i5-13600KF, 16 GB RAM, **RTX 3070 Ti** (ANGLE D3D11), 2560x1440 at
  **165 Hz**. Chrome 158 headed window on the 165 Hz monitor (temp profile, deleted afterwards), viewport 1904x1065 @ dpr 1.
  The user's GTX 1080-class card has roughly 55-65 % of the 3070 Ti's throughput. GPU numbers below are for the 3070 Ti and
  are only scaled as a rough estimate.
- **Server:** lane 1 (127.0.0.11:30001, GM `claude`, world `invincible` = lane copy). Exactly one Foundry client was open
  while measuring: one headed Chrome over CDP, no Browser pane tab, no recorder. A second tab, `about:blank`, was opened only
  for the background-tab test.
- **165 Hz:** in v14 `core.maxFPS` is a NumberField with **max 60** (client/game.mjs:1385), so it cannot be set to 165. It
  stayed at 60 and was not changed. The canvas was run at 165 fps through moinen-maps' client setting `framePacing =
  "display"`, which sets PIXI's cap to 0 and draws on every vsync (checked: ticker 165/s, rAF 165/s). The setting was put back
  to `"even"` afterwards. Setting `canvas.app.ticker.maxFPS = 165` directly gives 55 fps because of PIXI's rounding.
- **Scene:** a fresh empty scene `ZZ-th-perf`, made active during the test so that reloads land on it. Deleted afterwards
  together with its 10 test tokens and 2 combats, and `ZZ-ultra` was made active again. Note: the cleanup also deleted any
  scene-less combat in the lane copy. `game.combats` was 0 afterwards and was not counted before. Only the lane copy is
  affected, not the main world.
- **Depth:** moinens-ai-gen is active, so `AigenDepthView` was the renderer measured. The DepthView fallback was not measured.
- **Metrics:**
  - frame = rAF interval on the main thread (p50/p95/p99/max; budget 6.06 ms; "drops" = frames over 9 ms, i.e. at least one
    missed vsync);
  - module CPU per frame = wrapped `depth.draw()`;
  - depth GPU = `EXT_disjoint_timer_query_webgl2` around `draw()` (ai-gen's `r.timerBegin/End`);
  - compositor and filter GPU cost = nvidia-smi `util x clock`, A/B against the stage hidden. This is relative only, because
    the GPU clocks down;
  - attribution = Chrome traces (toplevel, devtools.timeline, blink, gpu, v8 CPU sampler), Long Animation Frames, function
    wrapping, and CSS A/B.
  - Pointer motion is real input (CDP `Input.dispatchMouseEvent`, 250 Hz, an ellipse over the busts).

## Results

Frames in ms against the 6.06 ms budget. A 12.1 ms frame is one dropped vsync.

| Scenario | p50 | p95 | p99 | max | drops (>9 ms) | notes |
|---|---|---|---|---|---|---|
| Idle, empty stage, 10 s | 6.1 | 6.2 | 6.2 | 6.3 | 0 | depth loop asleep (raf 0); 0 module draws |
| Idle, empty stage + pointer, 10 s | 6.1 | 6.1 | 6.2 | 12.1 | 1 | every pointermove wakes the depth view: 675 empty `frame()` + `gl.clear` in 5 s; GPU cost not measurable (util x clock 160 vs 159 still) |
| 1 depth bust, show (cold) | 6.1 | 6.1 | 6.2 | 24.3 | 1 | spike at show = `probe()` sync decode |
| 1 depth, steady / + pointer | 6.1 | 6.1-6.2 | 6.2 | 12.1 / 6.3 | 1 / 0 | draw CPU p50 0.3, p99 0.5-0.6 |
| 3 depth, show (cold) | 6.1 | 6.2 | 6.3 | 24.2 | 2 | probe |
| 3 depth, steady / + pointer | 6.1 | 6.2 | 6.2 | 6.3 / 12.0 | 0 / 1 | |
| 5 depth, show (fresh page, traced) | 6.1 | 6.1 | 6.2 | **42.3** | 4 (42, 37, 24, 24) | 5 x probe decode, 14-21 ms each |
| 5 depth, steady, no pointer | 6.1 | 6.2 | 6.2 | 12.1 | 1 / 10 s | the drop = forced layout, see P3 |
| 5 depth, steady + pointer | 6.1 | 6.2 | 6.2 | 12.1 | 1 / 10 s | draw CPU p50 0.3 / p99 0.6 / max 8.4 (P3); **depth GPU p50 0.4, p95 1.2-2.4, max 3.5 ms** (3070 Ti) |
| 5 flat busts, show (fresh page) | 6.1 | 6.1 | 6.2 | 24.2 | 1 | probe decode 5-12 ms per bust |
| 5 flat busts, show (not fresh) | 6.1 | 6.2 | 6.2 | 163.4 | 4 | one 167 ms LoAF with no script; NOT reproduced in 2 retries, not attributed |
| 5 flat, steady / + pointer | 6.1 | 6.2 | 6.2 | 6.9 / 6.3 | 0 | |
| Mixed 3 depth + 2 flat: show / steady / + pointer | 6.1 | 6.2 | 6.2 | 12.2 / 12.1 / 6.3 | 1 / 1 / 0 | |
| Expression swap x3, cold (right after show, not preloaded) | 6.1 | 6.1 | 6.2 | 18.2 | 2 | probe decode 13-21 ms per swap; ready 200-276 ms, done 505-579 ms |
| Expression swap x3, preloaded bytes, not on GPU | 6.1 | 6.2 | 6.2 | 12.2 | 3 (1 per swap) | probe decode still 13.5-17.6 ms; ready 19-265, done 323-571 |
| Expression swap x3, warm (on GPU) | 6.1 | 6.2 | 6.2 | 6.3 | 0 | ready 1-20 ms, done 305-329 ms |
| Show 5 depth + hide all (warm, enter/exit through the bottom) | 6.1 | 6.1 | 6.2 | 6.3 | 0 | clean |
| VS 1v1 names, cold, first in a fresh browser | 6.1 | 6.1 | 6.2 | **60.4** | 3 (60, 24, 18) | GPU raster 66 ms (Dawn worker) = panel gradients, see P2 |
| VS 1v1 names, cold (page reload) | 6.1 | 6.1 | 6.2 | 12.2 | 4 | mount 13.5 ms + LETR raster frames |
| VS 1v1 names, warm | 6.1 | 6.2 | 6.2 | 12.1 | 4 | same |
| VS crowd 4v6 names, cold / warm | 6.1 | 6.2 | 6.2 | 18.2 / 18.2 | 5 / 3 | mount 15-17 ms (LETR impact 7.9 + measure 1.7) |
| VS 1v1 eye strips, cold / warm | 6.1 | 6.1 | 6.2 | 24.1 / 12.1 | 3 / 3 | cold: warm() decode in the lead, MajorGC 25 ms after the end |
| VS crowd eye strips, cold / warm | 6.1 | 6.1-6.2 | 6.2-6.3 | **54.4** / 12.1 | 9 / 3 | cold: warm() createImageBitmap 27-29 ms x N in the lead, see P1 |
| VS crowd names, 5 depth busts on stage, pictures cold | 6.1 | 6.2 | 6.2 | **48.4** | 5 | warm() in the lead; the depth loop pauses during the show and resumes after (checked) |
| Intro (Kurierka), cold | 6.1 | 6.2 | 6.2 | 24.3 | 3 | warm() 27 ms in the lead; mount 14.5 ms (LETR impact); 25 ms Dawn GPU task at the exit (first time only) |
| Intro (Kurierka), warm | 6.1 | 6.1 | 6.2 | 12.0 | 1 | |
| Intro (Atom Eve, flat), cold | 6.1 | 6.2 | 6.2 | 12.2 | 2 | MajorGC 24 ms after the end |
| Background tab returns (5 depth busts, swaps started just before hiding) | 6.1 | 6.1-6.2 | 6.2 | 36.3 / 6.2 / 6.2 / 6.2 | 2 / 0 / 0 / 0 | 4 returns; only the first had 30 + 36 ms frames, not traced, not attributed; crossfades were finished on hide (onVisibility) every time |

### Stage cost at steady state, A/B (5 depth busts, 3 s traces)

| Condition | renderer main ms/s | GPU-process main ms/s | GPU util x clock (MHz-eq) |
|---|---|---|---|
| as is | 152 | 306 | 265 |
| canvas `drop-shadow` off | 160 | 314 | 233 |
| all stage filters off (head + canvas) | 155 | 255 | 202 |
| depth loop paused, DOM filters on | 115 | 282 | - |
| stage `display:none` | 91 | 207 | 150 |
| 5 flat busts | - | - | 225 |
| mixed 3 + 2 | - | - | 217 |

**Main thread.** The module costs about 60 ms/s, which is 0.37 ms per frame with 5 depth busts:
- depth loop ~0.22 ms per frame;
- DOM animations / style ~0.15 ms per frame;
- forced style/layout reads: about 2,070 per second (`getBoundingClientRect` / `getComputedStyle` in `draw()`), 17 ms/s total.

**GPU (rough).** The module adds about 115 MHz-eq. That is roughly 5 % of the 3070 Ti at full clock, ≈0.3 ms per frame:
- the canvas drop-shadow ≈ 30 MHz-eq;
- the head drop-shadows ≈ 30 MHz-eq;
- depth WebGL + the rest ≈ 50 MHz-eq.

The trace shows 6 filter render surfaces per frame: 5 heads plus the canvas. Rough estimate for a GTX 1080: about 0.5-0.6 ms
per frame, with depth GPU p95 of about 2-4 ms. That is inside the budget but not free. These are estimates, not measurements.

## Over-budget items, causes and fix directions

**P1. Synchronous image decodes on the main thread (stage, swaps, VS, intro). This is the largest source of hitches.**

1. `stage.mjs:201-223` `probe()`:
   - `await im.decode()` and then `drawImage(im)` into a `willReadFrequently` OffscreenCanvas plus `getImageData` (lines
     206/210-211).
   - The 2D canvas cannot use the compositor's decode, so it decodes the image again synchronously. Trace:
     `OffscreenCanvasRenderingContext2D::FinalizeFrame > DecodingImageGenerator::getPixels > Decode Image`.
   - Cost: **13-21 ms per depth picture, 5-12 ms per flat one**.
   - Called for every new picture: show (`apply`, line 360) and every expression swap to a not-yet-probed picture (`swapLook`,
     line 424). Preloading the bytes does not help.
   - Effect: a 5-bust show 42 + 37 + 24 + 24 ms; each cold or preloaded swap drops 1-2 frames.
   - Fix direction: get the 128 px alpha copy off the main thread. Options:
     - `createImageBitmap(blob, {resizeHeight: 128, resizeQuality: "low"})` on the preloaded blob, which decodes off-thread;
     - or a worker with OffscreenCanvas;
     - or keep the alpha / headTop / aspect per path in the expression set's data (they never change) and probe only on a miss.
2. `spectacle/player.mjs:86-92` `warm()`:
   - `img.decode()` and then `createImageBitmap(img, {resizeWidth, resizeHeight, resizeQuality: "high"})`.
   - From an `HTMLImageElement` this decodes again and resizes synchronously: **27-29 ms per picture** (Decode Image 18-19 ms
     + resize). Seen for the 941x1672 set pictures, which have a long side over 1536 px.
   - It runs when a show arrives, in the lead before the start, once per picture. Effect: VS crowd strips cold 54 / 30 / 24 ms,
     VS with busts 48 / 36 / 30 ms, intro cold 27 ms.
   - Fix direction: `fetch` + `createImageBitmap(blob, {resize..., resizeQuality: "medium"})` (off-thread). Other options: skip
     the resize when the long side is ≤ 1.2 x 1536, or warm the cast's pictures when the combat or the intro data is known,
     long before the show.

**P2. First VS show in a fresh browser GPU process: one 60 ms frame.**

- GPU process `RasterDecoderImpl::DoEndRasterCHROMIUM` 66 ms plus a `DawnPlatformImpl::RunWorkerTask` 63 ms, i.e. Skia/Dawn
  pipeline compilation and raster of the panel backgrounds.
- Cause: `styles/spectacle.css:64-74` `.mth-vs-bg`, a window-size `repeating-conic-gradient` with tiled `radial-gradient`
  halftone and a vignette.
- Verified by A/B in a fresh browser: the same show with `.mth-vs-bg {background: flat}` had no such task, max 18.2 ms.
- After a page reload in the same browser it does not recur. With the user's persistent profile the shader cache may survive
  restarts. That was not checked.
- The intro look already replaced the same CSS with a baked canvas for this reason (look-intro.mjs:123-124). The intro still
  showed one 25 ms Dawn task at its first exit.
- Fix direction: bake the VS panel backgrounds into a canvas during `prepare()` / the lead, as look-intro's `panelBake` does.

**P3. Depth draw reads layout every frame, so a foreign layout lands inside the depth rAF.**

- `depth-aigen.mjs:233` (stage rect), `:252` (img rect) and `:274` (`getComputedStyle` opacity) per bust per frame.
- When something else dirtied the layout, the read forces a full-document layout synchronously inside the rAF. Measured: about
  every 10 s Foundry's chat `updateTimestamps` timer (foundry.mjs:129601, 8 ms of `formatDuration`) dirties the layout. Then
  `draw()` → `getBoundingClientRect` forces an **8.5 ms layout**, so draw takes 8-10 ms and the frame is 12-18 ms.
- With an empty stage the same timer and layout (6.6 ms) caused no dropped frame in 20 s. So the module turns a Foundry
  layout that would not drop a frame into one that does, about once per 10 s, with any depth bust on stage.
- The same thing showed after a swap commit (`commitLook` replaces the `<img>`), with an 8 ms forced layout in the next draw.
- Fix direction: do not force layout from the rAF. Options:
  - cache each bust's box and update it only when the stage itself changes it (`layout()`, FLIP, enter/exit, focus; breathing
    and nods are known keyframes);
  - or read the rects in a callback that runs after layout (`IntersectionObserver` / `ResizeObserver`, one frame late);
  - keep the head opacity from the stage's own state instead of `getComputedStyle`.

**P4. VS / intro mount is 12-17 ms in one task, followed by 3 frames of 9-13 ms. Mostly LETR.**

- Measured by wrapping: of the 11.8 ms crowd mount, LETR `impact.play` = 7.9 ms (of which `getImageData` 5 ms) and
  `L.measure` = 1.7 ms. The caption `offsetWidth` reads are 0.9 ms, the canvases 0.4 ms, and `Element.animate` only 0.2 ms
  in total (29 calls).
- The trace CPU sampler blamed `animate`. That was a sampler artefact, disproved by wrapping.
- Callers:
  - `look-vs.mjs:333-339` (`clashVs` → `L.impact.play` at mount, with `blowAt` = clash);
  - `look-vs.mjs:317` (`L.measure`);
  - `look-intro.mjs:229-236` (`titleHit`).
- Then LETR rasters its impact frames in rAF / MessageChannel tasks (moinen-maps `scripts/letters/impact/index.mjs:458`
  `rasterNow`, `:538` loop, `:659` feed), 9-13 ms each, mostly `getImageData`. That gives 3-4 frames of 12 ms at every VS or
  intro start, warm included.
- Fix direction (mostly in LETR, which is shared code):
  - let the look start the impact pre-raster in `prepare()` / the lead, e.g. a LETR `impact.prepare()` or calling play early
    with a later `blowAt`;
  - spread the raster with a per-frame budget, or raster without a `getImageData` readback;
  - in this module: move `L.measure` into `prepare` (already warmed there, but mount calls it again) and measure the captions
    in one read pass.

**P5. Garbage after a show.**

A MajorGC (`GCFinalizeMCReduceMemory`) of **24-25 ms** about 0.5 s after VS-strip and intro shows end gives one 18-24 ms frame.
The likely source is the per-show canvases (`figure()` bakes and copies, the `bandCanvas`, LETR raster buffers). This is
unverified: no heap diff was taken. Fix direction: reuse or release the canvases (`width = 0`) on `destroy()`, and avoid the
extra copy `figure()` makes for the cache (look-vs.mjs:165).

**P6. Minor, all within budget on this hardware.**

- `depth-aigen.mjs:81`: every pointermove calls `wake()`. With an empty stage that means an empty `frame()` + `gl.clear` per
  move. The canvas keeps its last full size, 1752x1057, after the busts leave. Cost not measurable here. Fix direction: wake on
  pointer only when a bust is on stage and near the pointer.
- `depth-aigen.mjs:166` → ai-gen `parallax-gl.mjs:143/183`: `getParameter(MAX_TEXTURE_SIZE)` and the anisotropy
  `getParameter` on each texture upload are synchronous GPU round trips, about 2 ms each (`GetFloatv`/`WaitForCmd` in the
  trace).
- ai-gen depth conditioning (`rankFilter`, parallax-core.mjs:373 / `conditionDepth`:441) showed up on the main thread during
  loads, 1-3 ms. Check whether the worker path is really taken.
- GPU compositing: 6 drop-shadow render surfaces per frame.
  - The head filter (module.css:27/78) also blurs heads whose `<img>` is `opacity: 0` under the depth canvas (`depth-live`),
    so it is wasted on depth busts.
  - The canvas filter (module.css:74) blurs a stage-size canvas every frame.
  - Together they are about 60 MHz-eq of the 115 the module adds.
  - Fix direction: drop the head filter while `depth-live` (the canvas carries the shadow); or bake the shadow into the
    composite shader (pass 2) instead of a CSS filter over the canvas.
- Cold show: each bust's probe resolves separately (`stage.mjs:362-374`), and each one runs `snapshot` + `layout` + `playFlip`
  for the whole row. That is N re-layouts and FLIP restarts for N arrivals. Small compared with the decode, but it could be
  batched into one rAF.

## Not measured / limits

- **GTX 1080:** not available. All GPU figures are from the RTX 3070 Ti, and the GPU share is a relative `util x clock` proxy
  (the GPU clocks down, no locked clocks). The exact compositor GPU time per frame (filters, masks) was not measured; Chrome
  gave no device timings on ANGLE D3D11.
- Frames dropped only on the GPU/compositor side (not delaying rAF) were not counted separately. The GPU had large headroom in
  every scenario, so this is unlikely here, but on the 1080 it should be re-checked.
- The 163 ms flat-show frame and the first background-return 30 / 36 ms frames were seen once each and not reproduced (2 and 3
  retries), so they are not attributed.
- The "frozen timeline while visibilityState stays visible" watchdog case (the Browser pane, `watchXf`) cannot be reproduced in
  a normal Chrome tab. Only the real hidden-tab path (`onVisibility`) was tested, and it worked: crossfades were finished on
  hide, nothing hung on return.
- Not covered: player seats (only the GM was measured), a real map scene underneath (an empty scene was used to isolate the
  module), the DepthView fallback (non-ai-gen), reduced motion / static mode, GM drag-reorder, combat thumbnails, voice talk.
- Viewport 1904x1065 @ dpr 1. On the user's 2560x1440 the depth canvas and the filters have about 1.8x the pixels.
- No heap snapshots were taken (P5 is inferred from GC events only).

## Stage fixes: before / after (2026-11-25, stage fixer)

The setup was the same as above: lane 1, a headed Chrome 158 on the 165 Hz monitor (rAF 166/s), viewport 1904x1005 @ dpr 1,
an empty scene, 5 depth busts (AigenDepthView) and `framePacing=display`. Each scenario was run once per side (cold twice
after). The harness is `dev/perf-stage.mjs`. Budget is 6.06 ms; drops are frames over 9 ms.

| Scenario | before p50/p95/p99/max, drops | after p50/p95/p99/max, drops |
|---|---|---|
| Cold show of 5 depth busts (fresh page, 4 s) | 6.1/6.1/12.2/42.4, 10 and 6.1/6.1/6.2/24.2, 2 | 6.1/6.2/12.0/24.2, 7 and 6.1/6.2/6.2/6.3, 0 |
| Steady 5 depth, chat timestamps forced every 1 s, 20 s | 6.1/6.2/6.2/24.3, 9; draw CPU max 8.6 ms, 21 draws > 4 ms | 6.1/6.2/6.2/12.2, 3; draw CPU max 0.6 ms, 0 draws > 4 ms |
| Empty stage + pointer every frame, 6 s | 6.1/6.2/6.2/6.3, 0; 990 depth frames | 6.1/6.2/6.2/6.3, 0; 0 depth frames |
| Cold expression swap x5 (not preloaded) | 6.1/6.2/12.1/18.2, 3 | 6.1/6.2/6.2/12.2, 1 |

Notes:
- **Steady.** A control run before the fix, in the same page and 15 s per variant, gave these drops: 11 with the loop as it
  was, 3 with the depth loop paused, 4 with the loop running but rect reads stubbed, 3 with an empty stage. The remaining
  ~3 drops per 15-20 s are Foundry's own timer + layout, which happen without the module too.
- **Cold.** The results vary from run to run: the first cold run after a page load still had a 24 ms frame. It was not
  attributed (no trace). LoAF reports only frames over 50 ms, and none occurred.
- **Not measured.**
  - GPU effect of dropping the head filter on depth busts.
  - The ai-gen getParameter caching (only node-tested).
  - The DepthView fallback.
