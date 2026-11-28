# Intro "collage": first-play performance (2026-11-27)

The brief: on the author's first measurement, the very first cold play of `collage` after a server start dropped 10 frames (4.5 s, GM), mostly around the release and the exit wipe. Later cold plays dropped 0-2. The task was to reproduce it on a freshly started server, trace it, fix it, and show before/after for GM and player without changing the look. The metric is the first (cold) play at 165 Hz (6.06 ms per frame).

## Short answer

- **The 10-drop show did not reproduce.** I ran 8 cold plays, each in the first session after a real lane server restart, each on a fresh profile (5 GM, 3 player). Their shows dropped 1, 1, 0, 0, 0 (GM) and 0, 0, 0 (player).
  - Two of those runs were traced. Neither shows a pipeline compile, a GPU stall or any collage work over budget inside the show.
  - The only traced show drop is a V8 major GC (see cause 2).
- **What did reproduce, every time, was in the lead: the premount frame.** About 300 ms before the start, every cold first play had an 18-24 ms frame (8 of 8 runs).
  - Collage's mount laid out its cut-letter name with three forced layouts of 13-29 letter tiles. Traced, that is 10.5 ms of a 17.7 ms task.
  - This is collage-specific: cut-in on the same actor shows 12 ms or nothing there.
- **The fix lays the name out ahead, in idle slots of the lead.** The premount frame is now 12 ms or gone (8 of 8). The premount task went from 17.7 ms to 8.1 ms (traced). The layout is checked identical in 40 of 40 comparisons.
- **Show drops before and after are the same** (single 12 ms frames, at most 2 per run). They come from the page (V8 GC), not from collage.

## Setup

- Lane 1, world `invincible`:
  - GM "claude", `127.0.0.11:30001`.
  - Player "Test Gracz 1", `127.0.0.13:30001`, with `--here`.
- Chrome on an RTX 3070 Ti at 165 Hz (Graphite/Dawn). Window 1600x900. `framePacing=display` inside each throwaway profile.
- Test actor: "ZZ Collage Perf", a copy of Szara Wampirzyca.
  - Pose: a temporary copy of the real Omni-Man cut-out (`omni-man_high.png`).
  - Title "Envoy of the Empire", plus a two-sentence quote.
  - The player had Observer permission on the copy, so `--here` can read it.
  - `introLength` was 4500 while measuring.
  - Afterwards the actor was deleted, the pose copy deleted, and `introLength` restored to 3000.
- Driver: a scratch copy of `dev/perf-intro-run.mjs`. It adds the wall times, the warm-up state and the name-ahead hit counter to each run (not committed), with `--settle 25000` and 3 runs per session (run 1 cold).
- **"Server start"** means: `multi-foundry.ps1 stopone 1`, remove the stale `options.json.lock`, `start 1`, wait for `/api/status` active, then the session. This was done for every before/after trial below.
  - The stale lock made the first restart fail ("directory which is already locked"). Remove `Config/options.json.lock` after a stop.
- One client at a time. The slot and lease were held throughout and released at the end. The server was stopped at the end.
- Traced runs used the default categories plus `disabled-by-default-skia.gpu,disabled-by-default-skia.shaders`.

## Causes (trace evidence)

### 1. The premount frame (about -300 ms): the tile name's forced layouts (collage-specific) — FIXED

Baseline trace b2 (GM, first session after a server start, cold):

- A `TimerFire` task at -321 ms lasting 17.7 ms. This is player.mjs → `mount` → `mountIntro` → `collage.mount`, plus the first `drainAnimations` step.
- Inside it are three forced `UpdateStyleAndLayout` calls of 2.6, 4.7 and 3.2 ms (10.5 ms together).
  - They come from `layName`'s read-after-write cycles: the kicker `offsetWidth`, the title fit, the widest word and the height loop.
  - Each lays out the 13-29 tiles in two faces (Titles + Amiri), shaping them for the first time on a cold page.
- The frame was 18.1 ms. In 8 of 8 baseline runs it was 18.1-24.2 ms at -291..-299.
- After the fix (trace a1): the same task is 8.1 ms, with one forced layout of 1.8 ms (the balloon's). The frame is 12.1 ms or absent.

### 2. The single show drops that remain: V8 major GC (page-wide, not collage)

- Trace b2: the show's only long frame is at 2179 ms. It is a `MajorGC` / `V8.GCFinalizeMC` of 7.5 ms on the main thread at 2163, after 20 ms of background marking from 2132.
- Every show frame of collage has the moinen-maps ticker at about 3 ms of main thread (`ticker._tick`, 2.9-3.6 ms average per phase). Collage's own work is about 0.3 ms (style + commit). Hold `BeginMainFrame` averages 4.0 ms against 3.3 ms after the show.
- GPU main thread: 45-49 % busy before and after, 53-62 % during the show, with no task over 2 ms.
- In two traced cold shows, exactly one pipeline was created: at +42 ms, `RP((BGRA8+D24_S8 x4->1)) + PerEdgeAAQuad + HardwareImage`, 0.44 ms, with no stall.
- **The author's guesses are not supported by these traces.** Nothing points at the first raster of the field canvas in the scaled subtree or at the tile layers being slow: there is no long `FinishPaintRenderPass` and no long raster task in the show.

### 3. The original 10-drop run: most likely load from elsewhere on the machine (NOT proven)

- It did not come back in 8 restart-cold runs. The traced author run (2 drops) did not reproduce it either.
- **CPU stress test** (labelled as such, not part of the before/after): 4 busy threads on the 20-thread CPU during the play.
  - collage cold: 1 drop; warm: 21 and 5.
  - cut-in cold: 9 drops; warm: 2 and 4.
  - With 12 threads, both variants dropped about 300 frames, including after the show ended (map-bound).
  - Light background load therefore gives exactly this pattern of scattered single 12 ms frames, in both variants and in every phase.
- **On a quiet machine, a cut-in control (untraced) once dropped 38 frames** in a cold show, with one 30 ms frame (run c2). Another time it had a 181 ms lead frame (run c1).
  - The machine is shared with other agents (renders, tests, node and ffmpeg work), so such runs happen to any variant.
- The author's first run happened while two other agents were building and recording variants. This is the most plausible cause, but it is **not verified**: there is no trace and no CPU log of that run.

### Also seen (shared, not changed)

- **LETR's shadow drawing painted ahead, at about -900 ms**: 24-30 ms on every cold play with this actor.
  - It is `figureOf` / `inkPixels` / `figPix` in LETR's idle work (`forStep`, `ric.timeout`), and the shared `titleBoxAhead` / `layRibbon`.
  - This is the shared path described in intro-perf-v10. It is heavier here because the Omni-Man pose is large. Cut-in on the same actor shows 24 ms there too (c2: 24.1@-878).
  - Fixing it means changing LETR (moinen-letters sync rules) or look-intro's shared early call. It is outside this task's own files.

## The fix

### `scripts/spectacle/intro-v-collage.mjs` (own file)

- **`nameAhead({ W, H, payload, pal, comp })`**, called by prepare in the lead (new hook `collage.ahead`).
  - It builds the same name elements (`nameEls`, the same plan and stacking through the new `nameInputs`) in a hidden copy that carries the root's classes (`mth-spectacle mth-spectacle-intro mth-in mth-in-v-collage`).
  - It works in two idle slots:
    1. Shape the letters at the base size: one layout, about 6 ms in an idle callback, with no frame gap in the trace.
    2. Run the real `layName` and keep the resulting inline styles (`box`, `titleEl` class + style, `kick`) and its return value. The memo is keyed by name, kicker, W, H, the room and the secondary; the last 4 are kept.
  - The copy is in the page only inside each step. A `.mth-spectacle` left in the page makes the kit's `bakeIdle` wait for a free frame. My first version left it there, which stalled prepare until the cut-off, so LETR worked at the mount and gave a 60-90 ms frame. That was caught on the lane and fixed before the final runs.
  - It is kept only when the Titles and Amiri faces are loaded.
- **`mount`**: the first `layoutText` applies the kept styles with no read (`nameFromAhead`). On a miss (another window size, other text, no prepare, fonts not loaded) it lays out exactly as before. Font-late relayouts are unchanged.
- `nameAheadStats` (hit/miss, a dev counter) and `nameAheadCheck(...)` (a dev check that compares both ways on hidden copies).

### `scripts/spectacle/look-intro.mjs` (shared: one small opt-in insertion in `prepare`)

```js
// a variant's own layout made ahead (collage: its tile name on a hidden copy; dev/intro-perf-collage.md), opt-in
if (V.ahead && !reduced) {
  await idle(); if (late()) return;
  let more = null;
  try { more = V.ahead({ W, H, payload, pal, comp }); } catch { /* the mount lays it out */ }
  if (typeof more === "function") { await idle(); try { more(!late()); } catch { /* the mount lays it out */ } if (late()) return; }
}
```

- Only collage has `ahead`, so the other variants' prepare is unchanged.

### `dev/test-intro-collage.mjs`

- New test: the key changes with every input the layout reads; the plan and stacking are the mount's; `collage.ahead` is wired; there is no work without a page; and look-intro calls the hook.
- All 38 `node dev/test-*.mjs` pass.

### Not changed

- `gpu-warm.mjs`: no new kinds of draws, so `WARM_VERSION` is not bumped.
- LETR, moinen-maps, CSS.

## Look

**Unchanged by construction:** the same function on the same elements, with the stored inline styles copied back.

Checked live on lane 1 (`nameAheadCheck`): every tile's rect, the kicker's rect and the result (boxes, size) are identical between "laid out ahead + applied" and "laid out in place". That is 40 of 40 cases:

- 4 window sizes: 1184x705, 1280x720, 1920x1080, 2560x1440;
- 5 names: a 3-word name with an epithet, "Maximilian Rodriguez-Hawthorne" with a long epithet, "Atom" with no epithet, "Żółw Łaskawy", "Omni Man";
- with and without a secondary colour.

No clips were re-recorded, because the layout is identical. Hit rate in the final runs: every real show hit (1 per show); the one miss per session is the gpu-warm rehearsal, which has no prepare.

## Results

Each trial is the first session after a server restart, on a fresh profile, 4.5 s. "Show" covers 0..end: the max frame in ms, then the number of frames over 9 ms. "Premount" is the frame at about -300 ms. "Lead max" is the worst frame before 0, which is LETR's shared shadow paint (cause "Also seen").

### Cold (first play)

| seat | run | before: show (max / drops) | before: premount | after: show (max / drops) | after: premount |
|---|---|---|---|---|---|
| GM | 1 | 12.1 / 1 (@2726) | 18.1 | 6.2 / 0 (traced) | 12.1 |
| GM | 2 | 12.0 / 1 (@2179, GC, traced) | 24.2 | 12.0 / 1 (@1908) | 12.1 |
| GM | 3 | 6.2 / 0 | 18.2 | 6.2 / 0 (traced) | 12.1 |
| GM | 4 | 6.2 / 0 (traced) | 24.2 | 12.1 / 1 (@1878) | 12.0 |
| GM | 5 | 6.2 / 0 | 18.1 | 12.1 / 2 (@2998, @3016) | none |
| player | 1 | 6.2 / 0 (traced) | 18.1 | 6.2 / 0 (traced) | 12.1 |
| player | 2 | 6.2 / 0 | 18.2 | 6.2 / 0 | none |
| player | 3 | 6.2 / 0 | 18.1 | 6.2 / 0 | none |

- **Premount, all 16 cold runs:** before 18.1-24.2 (8/8); after 12.0-12.1 or none (8/8).
- **Show drops:** before 2 in 8 runs; after 4 in 8 runs. All are single 12 ms hold frames, never in the clash or exit.
  - The after ones were untraced. Before, the one traced instance was a V8 major GC. The fix only moves layout work into the lead and adds nothing to the show.
  - I read the difference (2 against 4 single frames) as noise, not a regression. It is not proven.
- **Lead max** (LETR's shadow paint, unchanged path): before 24.1-30.4; after 24.1-30.3.

### Warm (runs 2-3 of each session)

| | runs | show max | drops |
|---|---|---|---|
| before | 16 | 6.2-12.1 | two runs with 1 drop each (hold) |
| after | 16 | 6.2-12.1 | one run with 1 drop (hold) |

Per-run JSONs (no traces) are in `dev/perf/collage/`:

- `b*-gm` / `p*-pl`: before.
- `a*-gm` / `q*-pl`: after.
- `c*-gm-cut-in`: the quiet cut-in control.
- `s*` / `m*`: the 12- and 4-thread stress runs.

The traces stayed in the session scratchpad.

## NOT verified

- **The cause of the author's 10-drop run.** It did not reproduce in 8 restart-cold runs. Background CPU load is the most plausible explanation, based on the stress test and the noisy cut-in control, but it is not proven.
- **The 4 single show drops after the fix and 1 of the 2 before** were untraced. GC or map-ticker overrun is a judgement from the traced one and from v9/v10, not a measurement.
- **Other GPUs, browsers and monitors.** One machine only.
- **Short leads and other paths.** These were not run:
  - a show called under about 1.1 s ahead: the two extra idle slots can push prepare's later pieces past the cut-off, and the mount then lays out as before;
  - a window resized between prepare and mount: a miss, laid out as before;
  - fonts arriving late;
  - reduced motion.
- **Other lengths (2.5 / 8 s), the no-pose actor, and 1280x720 / 2560x1440 perf.** Only 4.5 s with a pose at 1600x900 was measured. The layout identity was checked at four sizes.
- **No new clips.** The look is identical by the layout comparison above, not by recording.
- **LETR's shadow paint at about -900 ms** (24-30 ms cold with a large pose) is still there. It is the shared path and was not attempted.
