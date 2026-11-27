# Character intros: performance v9 (first play)

The owner's brief: an intro may play once in a session, and that one play has to run well, including the very first one
after a fresh browser start or on a fresh profile. The target is no visible hitch at 165 Hz (6.06 ms per frame) for all
four variants, at every length from 2.5 to 8 s, with and without a pose, as GM and as a player, and warm plays must stay
clean. Each spike below was measured, traced and attributed before it was changed.

## Setup

- Lane 1 (`127.0.0.11:30001` GM "claude", `127.0.0.13:30001` player "Test Gracz 1"), world `invincible`.
- Chrome 158.0.8127.37, NVIDIA RTX 3070 Ti, 165 Hz display. The renderer is Skia **Graphite on Dawn/D3D11**.
- Window 1600x900. moinen-maps `framePacing=display` while measuring (a client setting, set only inside the throwaway
  profiles).
- Every cold run uses a **fresh profile** (a new `--user-data-dir`), waits 25 s after `ready`, then plays.
  - The 25 s wait is past moinen-maps' own 13 s GL warm-up, which is independent of the intro.
  - Run 1 is the first play ("cold"); runs 2-3 are warm.
  - "Restart" means: a profile that has played once, then a real browser restart, then the play.
- Test actors (deleted afterwards):
  - "V9 Pose", a copy of Szara Wampirzyca with a pose, a title and a quote.
  - "V9 Bez Pozy", a copy of Atom Eve with no pose.
- Tools:
  - `dev/perf-intro-run.mjs`, with new flags:
    - `--here`: a player seat plays the show locally.
    - `--profile <dir>`: keep and reuse a profile.
    - `--cats <categories>`: extra trace categories.
    - `--pre <js>`: run on the join page before load, for A/B localStorage switches.
  - `dev/perf-intro.mjs`:
    - `playHere` for the player seat.
    - `mth-show-0` and `mth-show-end` `console.timeStamp` marks, to line traces up with the show clock.
    - `warmState()`.
- Traces used `disabled-by-default-skia.gpu,disabled-by-default-skia.shaders`. These record every
  `createGraphicsPipeline` with its full pipeline description, and what runs inside each long
  `FinishPaintRenderPass`.

Numbers below are the longest frame in the show (0..end) in ms, and the number of frames over one vsync. Spikes are
listed as `ms@show-ms`. Lead frames (before 0) are listed separately, because the brief allows prepaying cost between
the trigger and the show.

## What the spikes were (traced)

### 1. Graphite pipeline compiles: every show spike on a fresh profile

On a fresh profile every show spike was the GPU main thread blocked inside
`SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass > CommandBuffer::addRenderPass` for 11-27 ms.

- `createGraphicsPipeline` fires on the compositor thread, and the frame that first uses the pipeline waits for the
  Dawn/D3D11 shader compile.
- Each variant needed about 15-25 new pipelines in the show. Examples from the traces:
  - cut-in: `PerEdgeAAQuad + SolidColor SrcOver`, which alone cost 22.8 ms at 1768 ms.
  - drop: `PerEdgeAAQuad + BlendCompose[Image, AlphaOnlyPaintColor, SrcIn]` (25.3 ms at the clash), and
    `PerEdgeAA SolidColor SrcOver` (22.9 ms at 1179 ms).
  - smash at the clash: four `MatrixColorFilter` pipelines plus `BlendCompose[...Screen]`, from LETR's chroma
    backdrop-filter.
  - page: `CoverBounds + HWImage + MatrixColorFilter`, plus a set of MSAA root-pass pipelines
    (`BGRA8+D24_S8 x4`, path clips: `MiddleOutFan`, `TessellateCurves`).
  - Raster pipelines (`SDFText`, `RadialGradient`, MSAA tessellation), which stalled 11 ms on cut-in's enter.
- After a browser restart on a used profile, the same pipelines come from Chrome's disk cache. Smash restart-cold was
  6.2 ms max before any change.

Why v7's warm-up could not fix this: the premount hides the root with group opacity. That group opacity puts the
intro into an offscreen pass of another format (`RGBA8`, not the screen's `BGRA8`).

- I tested the premount at opacity 0.004 and at 0.03 instead of 0.
- Only the raster pipelines moved into the lead. Every pipeline in the screen pass still compiled in the show.
- An element under an opaque layer, such as the board canvas (`alpha:false`), is culled by occlusion and never drawn.

### 2. Foundry's chat clock

At about -190 ms in one smash trace there was a 7 ms task followed by a 9.3 ms layout (409 dirty objects).

- The cause is `ChatLog#updateTimestamps` (foundry.mjs:129601). Every 15 s it rewrites each message's "time since"
  stamp and relays out the log.
- It lands in an intro roughly one time in two or three. It is not intro code, but it hitches the intro.

### 3. Lead frames (allowed prepay, not changed)

Each of these is one dropped frame on the map, before the intro shows anything.

| When | Frame | Cause |
|---|---|---|
| about -1170 ms | 12 ms | the start of `prepare()` |
| about -960 ms | 12 ms | LETR impact frame painted ahead |
| about -300 ms | 12-18 ms; 24 ms on a fresh profile before v9 | the premount build |

The premount build is a 15 ms task in the traces:
- the DOM build of `mountIntro`;
- `layRibbon`'s forced layout, about 4 ms;
- the first `drainAnimations` step, about 1.4 ms.

### 4. What remains in the show (not intro code)

- **V8 major GC.** In smash (trace tr10) at 586 ms there is a 6.8 ms `V8.GCFinalizeMC` followed by a 7 ms frame,
  which gives one 12.2 ms frame. GC timing depends on the whole page's allocations.
- **moinen-maps' PIXI ticker.** It takes 3.5-5.5 ms of every 6.06 ms frame on this scene, and sometimes 11 ms with no
  GL call over 2 ms; this was smash at 1710 ms in trace tr9. Any other main-thread work on top of it misses a vsync.
- Intro motion is WAAPI on the compositor, so a missed main-thread frame does not stop the intro's own motion. It does
  delay the map canvas and LETR's rAF-driven words and impacts.

### 5. Teardown (after the end)

The 18 ms frames seen 70-170 ms after the end in the baseline warm runs did not come back in any v9 run:
- 3 sessions x 2 warm runs;
- the player seat;
- the 2.5 s and 8 s runs.

The baseline sessions waited only 12 s, which put their warm runs in moinen-maps' post-load GL warm-up. These frames were
not traced, so their cause is **unverified**.

## What changed

1. **New: `scripts/spectacle/gpu-warm.mjs`, the GPU warm-up.**
   - Right after the world loads, the four variants rehearse with a synthetic character (a pose figure and a portrait
     drawn in an OffscreenCanvas, a title and a quote, at 2.5 s length). They use the real looks, real LETR words and
     real impact frames.
   - They are drawn for real in the screen pass, **under the board**.
     - For those seconds the board canvas gets `transform: rotate(0.01deg) scale(1.0005)`.
     - The compositor takes only axis-aligned opaque layers as occluders, so what lies under the turned board is drawn
       and its pipelines compiled, though nobody can see it.
     - The board stays live: panning, tokens and animations keep working.
   - The variants start staggered so their blows fall 1.1 s apart. LETR's flash budget allows 2 flash drawings per
     rolling second, and a quieted frame would not draw its pipelines. The whole rehearsal takes about 5.9 s.
   - It runs **once per browser full version + GPU renderer**. Chrome keeps compiled pipelines on disk.
     - `localStorage["mth.gpuWarm"]` holds the signature.
     - Setting it to `"off"` disables the warm-up.
     - `WARM_VERSION` is to be bumped when the looks gain new kinds of draws.
   - It is skipped on static or "off" seats and with reduced motion.
   - It stops if a show is scheduled or starts, or if the window is resized; it is then retried at the next load.
   - Pure parts are tested in `dev/test-gpu-warm.mjs`: the signature, `needsWarm`, `staggerStarts`, every variant being
     covered, a total under 10 s, and the payload.
2. **`scripts/spectacle/index.mjs`.**
   - `warmAfterLoad()` is called at `ready`.
   - `quietChatClock()` runs at `init`. `ChatLog.prototype.updateTimestamps` skips its tick while a show plays or waits
     here (`busyMs() > 0`). The next tick, 15 s later, catches up.
3. Dev tools: `perf-intro-run.mjs` and `perf-intro.mjs` as listed above, and the new test.

No change was made to `scripts/expr/**`, `intro-config.mjs`, `styles/`, `lang/`, or LETR / moinen-maps.

## Visible differences

- **The intros themselves: none.** No look, timing or CSS changed.
- **At world load, once per browser version and GPU** (the first load on a new profile, after a Chrome update, or on
  another GPU), for about 6 s:
  - The board is drawn turned by 0.01 deg and 1.0005x larger, which is sub-pixel resampling.
  - The browser is also busy rehearsing hidden intros under the board.
  - Screenshots taken during the rehearsal (CDP, headful) show no difference from the normal board.
- **Chat "time since" stamps** do not refresh during an intro or its lead. They catch up within 15 s.

## Results

### GM, fresh profile, pose, 4.5 s (before = baseline v8 code, after = v9)

| variant | before: cold | before: warm | after: cold | after: warm (2 runs) |
|---|---|---|---|---|
| cut-in | 30.2 (30@60, 24@1768, 18@109) | 6.3, 6.3 | **6.3**, 0 drops | 6.3, 6.3 |
| drop | 24.2 (24@454, 24@1181) | 6.3, 12.1@1534 | **12.2** (1 drop @2175, untraced) | 6.3, 6.3 |
| smash | 30.3 (30@42, 30@830, 24@1126) | 6.3, 12.2@3102 | **18.1** (1 drop @1902, untraced) | 6.3, 6.3 |
| page | 18.1 (18@731, 12@35, 12@47) | 6.3, 6.3 | **6.3**, 0 drops | 6.3, 6.3 |

Traced cold runs (pipelines created in the show / longest show frames). There were three stages of the warm-up:

- **Final warm-up** (staggered, under the turned board, trace tr10):
  - drop: 0 pipelines. The show was clean apart from one 12.1 frame at 4347 (exit).
  - smash: 0 pipelines. One 12.2 frame at 600, which is the V8 major GC.
- **Same staggered rehearsal under a still-image cover** (an earlier stage, trace tr9):
  - smash: 0 pipelines. One 12.1 frame at 1725, the map ticker.
  - cut-in: 1 pipeline (MSAA, no stall over 6 ms). One 12.1 frame at 37.
- **First prototype** (unstaggered, all four at once under a black cover, trace tr8):
  - cut-in: 0 pipelines.
  - page: 0 pipelines.
  - smash: 2 pipelines left (`CoverBounds`, 11.7 ms). Staggering removed them.
- **One variant rehearsed alone** (drop, the first experiment, trace tr7): drop's show had 0 pipelines and a max of
  12.0 ms.

### Player seat (Test Gracz 1, `--here`), fresh profile, pose, 4.5 s

| variant | before (warm-up off): cold | after: cold | after: warm |
|---|---|---|---|
| cut-in | 12.1 (12@37) | **6.3** | 6.3 |
| drop | 6.3 | **6.3** | 6.3 |
| smash | 36.2 (36@836 clash) | **6.3** | 6.3 |
| page | 12.1 (12@788 clash) | **6.3** | 6.3 |

"Before" here is the v9 code with `mth.gpuWarm=off`, so it has the chat clock fix but no warm-up.

### GM, fresh profile, after only (v9), the other lengths and the no-pose actor

| variant | no pose, 2.5 s: cold / warm | pose, 8 s: cold / warm |
|---|---|---|
| cut-in | **6.3** / 6.3 | **6.3** / 6.3 |
| drop | **6.3** / 6.3 | **6.3** / 12.2 (1 drop @5233 hold, untraced) |
| smash | **6.3** / 6.3 | **12.0** (1 drop @6987 hold, untraced) / 6.3 |
| page | **6.3** / 6.3 | **6.3** / 6.3 |

The 8 s lead had single 30 ms frames before the premount, at -346 (cut-in) and -284 (page). These are lead frames and were
not traced.

### GM, browser restart on a profile that played once (after: v9), pose, 4.5 s

| variant | restart: cold | warm |
|---|---|---|
| cut-in | **6.3** | 6.3 |
| drop | 24.2 (24@37, 18@55) in the batch; **6.2** in a traced repeat (tr11) | 12.1@4124 (exit) |
| smash | **6.3** | 6.3 |
| page | **6.3** | 6.3 |

- The traced repeat for drop shows the same pipelines being created after the restart, but from Chrome's disk cache: no
  `FinishPaintRenderPass` over 6 ms, and the show was clean.
- The 24 ms drop frame in the batch did not reproduce. It was not traced, so its cause is **unverified**.
- "Before" for a restart: smash only, measured before any change, 6.2 max. A restart was already clean because of the
  disk cache.

## Verified live vs tests-only

Verified live, lane 1, Chrome 158, NVIDIA, 165 Hz:
- the pipeline cause, per trace;
- the warm-up removing every show pipeline compile;
- the GM and player first plays above;
- no visible trace of the rehearsal in screenshots.

Tests only:
- the signature, `needsWarm` and stagger logic (`dev/test-gpu-warm.mjs`);
- every `dev/test-*.mjs`, all of which pass.

Not verified:
- The rehearsal's abort paths: a show starting mid-rehearsal, or a window resize. These are reasoned from the code, not
  run.
- Other GPUs and browsers. Firefox and Safari do not use Graphite, so their first-use costs are different.
- Other monitors, and Chrome's disk cache being evicted by other sites. If it is, the signature still matches and one
  first play is cold again.
- The cause of the baseline's after-end 18 ms frames.
- The two untraced single drops in the m1 after-run (drop @2175, smash @1902).

## Left as is (with reason)

- **Lead frames at about -1170, -960 and -300 ms** (12 ms; the premount up to 18 ms). These are allowed prepay, on
  the map, before the intro is visible. Splitting `mountIntro` into frames would mean a staged build across all four
  variant files.
- **V8 GC and moinen-maps' per-frame cost.** These are not intro code. One option for the owner, not done: throttle
  the map canvas during an intro (for example `canvas.app.ticker.maxFPS`), which would give the main thread headroom.
  That is a visible change (the map behind the dim would move at a lower rate), so it is the owner's call.

## Decyzja właściciela (2026-11-27)
Ograniczanie mapy w trakcie intro: NIE. Mapa za intro zostaje w pełnej płynności.
