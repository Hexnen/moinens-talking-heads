# Character intros: performance after v10 (the lead regression)

The brief: intro v10 (commit ab40e34) made the lead worse. The lead is the 0.8-0.9 s between the trigger and the show.
- Its worst single frames grew from 12 ms to 18-30 ms on a fresh profile's first play.
- The metric is the first (cold) play, at 165 Hz (6.06 ms per frame).
- The show itself must stay clean (max about 6.3 ms).
- Prepaying at unwatched moments is allowed.
- The look must not change.

Each cause below was traced before it was changed.

## Setup

- Lane 1, world `invincible`:
  - GM: "claude", `127.0.0.11:30001`.
  - Player: "Test Gracz 1", `127.0.0.13:30001`, using `--here`.
- Chrome on an RTX 3070 Ti at 165 Hz (Graphite/Dawn), as in v9. Window 1600x900.
- Actor: Szara Wampirzyca, with a pose. Intro length 4.5 s.
  - The world setting `introLength` was 4500 during the runs and is restored to 3000.
- Tool: `dev/perf-intro-run.mjs` with `--settle 25000`.
  - Every session uses a new throwaway profile. `framePacing=display` is set only inside that profile.
  - Run 1 of a session is "cold" (the first play), and later runs are "warm".
  - "Restart" means a profile that played once, then a real browser restart, then the play.
- Measuring rules:
  - One Foundry client at a time.
  - The before and after runs were made in one campaign: the HEAD files were checked out, then the changed files were copied back.
  - Nothing else ran on the CPU while measuring.
- Traces used the default `perf-intro-run --trace` categories. They were read with scratch scripts for main-thread tasks with JS samples, events in a window, and GPU-thread events.

## Causes (trace evidence)

### 1. The LETR shadow drawing painted ahead (about -930 ms): a GPU readback that waits on queued uploads

- LETR 1.9.28 is called at start-1000.
- In the following frames, its rAF loop paints the first drawing ahead. For the struck figure this is the `shadow` frame.
- `ownSil` builds the figure's own-colour art (`figPix`, a `getImageData` of the stand-in), then makes 24 enlarged blits.
- The v10 stand-in is a GPU canvas, so that `getImageData` is a GPU readback. A readback waits for everything queued on the GPU before it.

Baseline trace (`drop`, cold): a 30.3 ms frame at -933.
- The call task (10 ms) holds `titleBoxAhead`/`layRibbon` layout, plus LETR's `figureOf` via `warmBase`, plus `inkPixels`.
- The next rAF paint takes 22.3 ms. Inside it, `GetImageData` waits 14.7 ms in `ReadbackImagePixels`/`CommandBufferHelper::Finish`.
- Meanwhile `CrGpuMain` runs `RasterDecoderImpl::DoWritePixelsINTERNAL` for 12.7 ms. These are queued uploads (the pose bitmap and the pixel arts) flushed by the read.

When the queue happens to be short, the same readback costs about 5 ms and the frame is 12 ms. This made the baseline bimodal:

| Baseline cold run | Lead max |
|---|---|
| This campaign | mostly 12, some 18 |
| Two earlier baseline sessions (the same setup, before the campaign) | 18-30 |

### 2. Page's P4 inset at the premount (about -285 ms): a software halftone tile on a GPU canvas

`insetCanvas` → `halftone` fills a GPU canvas with a pattern made from a software (`willReadFrequently`) tile. Chrome reads the target back to draw it.

Baseline page trace, cold:
- A 30.4 ms frame at -284.
- The `fillRect` waits 19.7 ms in `ReadbackImagePixels`, while `CrGpuMain` runs `DoEndRasterCHROMIUM` for 17.6 ms. This is the deferred raster of the figure bake (grown keyline plus the v10 cast-shadow blur).

An in-page A/B test of the halftone on a GPU canvas:

| Tile | Cold | Warm |
|---|---|---|
| Software tile | 34.5 ms | 7.7 ms |
| GPU copy of the tile | 0.1 ms | |

### 3. A software stand-in, tried and rejected (why the final stand-in is a GPU canvas)

The first fix made the stand-in a `willReadFrequently` canvas. It removed every readback wait (cause 1). However, it gave a steady 18 ms frame at about -930 in every run, cold or warm:

| Trace (cut-in, cold) | Shadow paint | Raster inside it |
|---|---|---|
| Software stand-in | 22.1 ms | `rasterNow` → `FinalizeFrame` 16.6 ms on the CPU |
| GPU stand-in | 12-15 ms | No CPU raster |

- With the software stand-in, LETR's shadow drawing (the 24 enlarged outline/shape blits copied from it) rasterised on the CPU.
- With a GPU stand-in the same drawing stays on the GPU.

Campaign results with the software stand-in (25 sessions): cold lead max 18.1-18.2 in 22 of 24 cold runs, and warm runs went from 12 to 18. It was rejected.

## The fix

### `scripts/spectacle/look-intro.mjs` (`prepare`)

- The early call's pieces now run one per idle slot. Each slot checks the `startPage - 100` cut-off. The order is:
  1. The title box (`titleBoxAhead`, a forced layout).
  2. The stand-in and the spec.
  3. `I.warmFor(spec)`: LETR's figure, worked out in LETR's own idle callback.
  4. `I.warm(spec.subject)`: `figPix`/`edgeOf`/held art, the readbacks of the stand-in.
- `callBeforeStart` → `ahead.call` then only runs LETR's play, with the same spec, key and `blowAt` as before.
- The readbacks now happen in idle slots about 1 s before the call, when the GPU queue is short (trace: `FireIdleCallback` 6.9-7.9 ms, readback 1 ms). They no longer happen inside LETR's first drawing.
- `release` / `destroy` no longer drop the stand-in (see the next file).

### `scripts/spectacle/intro-kit.mjs`

- `standIn` is drawn exactly as before (plain canvas), but it is kept per picture and rest box (`standKey`, LRU of `STAND_MAX = 4`), not per show.
  - LETR caches its figure work per element, so a repeat of the same figure in the same window reads nothing again.
  - Warm lead frames went from 12 ms to none in most runs.
- `dropStandIn` was removed, replaced by an internal `dropStand`.
- `halftone(..., { gpu })`: with `gpu: true` the software tile is first copied to a GPU OffscreenCanvas. That is an upload, never a readback.

### `scripts/spectacle/intro-v-page.mjs`

`insetCanvas` calls `halftone(..., { gpu: true })`, because its target is a GPU canvas.

### `dev/test-spectacle-perf.mjs`

The source assert for the early call was updated to the new shape: the spec, `I.warmFor(spec)`, and `ahead.call(showId, I, spec, ...)`.

LETR, moinen-maps and `gpu-warm.mjs` were not changed. LETR was only read.

All 32 `node dev/test-*.mjs` pass.

## Results

Each table cell gives the longest lead frame, in ms. The show max is listed separately, together with the dropped frames in the show.

### Cold (first play) lead max

| variant | GM fresh: before | GM fresh: final | player: before | player: final | restart: before (2) | restart: final (2) |
|---|---|---|---|---|---|---|
| cut-in | 12.1 | 12.1, 12.1 | 12.2 | **none** | 12.2, 18.2 | 12.0, 12.1 |
| drop | 12.1 | 12.0, 12.2 | 12.1 | 12.2 | 18.2, 18.1 | 12.2, 12.3 |
| smash | 12.0 | 12.0, 12.1 | 12.0 | **none** | 18.1, 18.2 | 12.2, 12.2 |
| page | **24.3** | 12.2, 12.1 | **24.2** | 12.1 | **24.1**, 18.2 | 12.0, 12.0 |

- "Final GM fresh" is two separate sessions. Earlier baseline sessions on the same setup also had cold lead frames of 24.1 (cut-in), 24.2/30.3 (drop), 18.1/18.2 (smash) and 30.3/30.4 (page).
- Traced cold runs of the final code:
  - cut-in: the shadow paint is 12.6 ms.
  - drop: 12.2 ms.
  - No `FinalizeFrame`, and no readback over 1 ms in the lead.
- Lead frames of 12 ms are still left at about -1170 (the prepare start), -930 (LETR's paint ahead) and -300 (the premount). These were listed in v9 and predate v10.

### Show (0..end), cold and warm

| | runs | show max | show drops |
|---|---|---|---|
| before (campaign) | 32 | 6.2-6.4 | 0 |
| final, player and restart | 20 | 6.2-6.5 | 0 |
| final, GM fresh (2 sessions) | 16 | 6.2-6.3, three runs 12.0-12.1 | one each: cut-in cold @1060, drop cold @1139, cut-in warm @1915 (hold) |

The three 12 ms hold frames came in untraced runs, so their cause is **not verified**.
- None appeared in the 20 final player and restart runs, nor in the traced final runs.
- One also appeared with the rejected software stand-in (smash @1339), and v9 recorded such frames from V8 GC and the map ticker.
- The intro code that runs in the hold is unchanged by this fix (it only moves work to before the call). Still, this is a judgement, not a measurement.

### Warm

- Final: most warm runs have no lead frame over one vsync; the rest are a single 12 ms frame.
- Before: 12-18 ms, from LETR repeating its figure work for the new stand-in of each show.

## Visible differences

- **Stand-in: none.** It is drawn with the same call on the same kind of canvas as v10, so LETR's drawings are unchanged.
- **Page P4 inset halftone:** the dots come from a GPU copy of the same tile, so their pattern edges are resampled on the GPU.
  - Measured in-page: at most 6 / 255 per channel, on dot-edge pixels only. Dot size, pitch and colour are unchanged.
  - No clip was recorded. This is below what can be seen in motion, but it is not pixel-identical.

## NOT verified

- **Other GPUs and browsers.** All numbers come from one machine (RTX 3070 Ti, Chrome Graphite/Dawn, 165 Hz). On a slower GPU the idle-slot readbacks can wait longer. They would then be a longer idle task, still before the call, but possibly a dropped frame in the lead.
- **Short leads.** When the show is called less than about 1.1 s ahead, the idle slots may not all run before the cut-off. The play then works out the figure itself, as in v10. This path was not measured.
- **The three 12 ms hold frames** in the final GM fresh runs (see above): untraced.
- **The premount at -300 on page.** The main-thread mount task is now 5.3 ms (traced). The GPU thread still rasterises the figure bake there (about 18 ms in one traced run). Whether that alone can still delay a display frame was not isolated; the final runs show 12 ms or nothing there.
- **The stand-in LRU across a window resize.** A new rest box makes a new key, and the oldest entry is dropped after four. Its effect over a long session was not measured.
- Abort and restart paths (a show cancelled during the idle slots), and seats with reduced motion, were not exercised live. They are covered only by code reading and the existing tests.
- **The LETR shadow drawing itself** still costs 12 ms at about -930 cold. Fixing it would mean striping or pre-composing the outline ring inside LETR, which was not attempted. Any such change would have to follow the moinen-letters sync rules.

## Data

Per-run JSONs (no traces) are in `dev/perf/v10-fix/`: `before-*` = v10 HEAD; `after-*` = the rejected software stand-in;
`g-gm-a`, `g-gm-b`, `final-pl` and `final-rs` hold the final code (`-gm` GM fresh, `-pl` player, `-rs` restart). The traces stayed in the session scratchpad.
