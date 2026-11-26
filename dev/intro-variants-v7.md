# Intro variants v7 (2026-11-26)

Author's report. Input: `dev/intro-variants-v6-judge.md` (blind motion judge of v6). Nothing committed.

Videos: `dev/videos/intro-variants/v7/`. There are 28 clips, plus `reel.webm` (the four 4.5 s clips) and `reel-colors.webm` (the eight colour clips).
- Each clip is cut 0.3 s before the show and ends 0.4 s after it. The reels are those trimmed clips joined, so there is no long stretch of bare map.
- 1600x900, 30 fps, no audio.
- Recorded with the new `dev/record-intros.mjs` from a headless GM seat on lane 1. The seat's own notices are hidden while recording, because a persistent expression-studio card covered the balloons in the first take.
- The test actors are the same as in v6:
  - Omni-Man with a pose;
  - the gold Najemnik without a pose;
  - THADDEUS GRAYSON-MORTIMER NIEZŁOMNY (long name, no pose).

Timestamps below are video time; the show starts at about 0.3 s.

## Judge items: what was done, where to see it

### page

| judge v6 item | v7 | clip |
|---|---|---|
| D1 title plate off the top for every short name | The plate sits lower, at 0.14 H. Every camera view that frames P2 (`p2`, `page`, the new `title` view) holds its top, so the plate stays in at the strongest push (PUSH_MAX 1.1). Test: the plate is inside those views at push 1 and at PUSH_MAX. | page-4.5 1.1-4.6 (VILTRUMITA over OMNI-MAN all through), page-3.0, page-nopose-4.5, both colour clips |
| D2 name cut off the top at 8 s (5.6-7.4) | Fixed by the same views. At 8 s there is also a closing **title stop**: after the inset the camera comes to the name and stamps it again, with the plate after it. | page-8.0 5.3-7.3 (name and plate big and whole) |
| D6 stops long at 8 s | Stops are capped (`READING.stayMax` 1150 ms, `wordMax` 85). The old 1.8 s slow push after the inset is now the title stop. | page-8.0 |
| D6 P4 inset covers P3's face | The inset is pasted at P2's lower left, over the cape and legs, never on a face. | page-8.0 5.4-7.0 |
| shared 2 / 5 double star hit, yellow in every palette | No star. The hit is a page-turn swipe: an LETR `smear` frame (tapered streak and speed lines, no burst, no full-screen flash) in the palette's colours. Test: no star-burst frame type (pop, splat, dots, shatter) in page's impact. | page-4.5 1.0-1.15 |
| figure never acts | The squash at the slam is deeper, with a recoil, and he settles into a lean. | page-4.5 1.0-1.4 |

### cut-in

| judge v6 item | v7 | clip |
|---|---|---|
| D3 the 8 s third boost has no word; 7.45-7.93 empty | `FLIGHT.boostEnd` 760 -> 1250, so the last boost comes earlier and its word has room. Every boom word ends 60 ms before the next boom.<br>Cause found live: the third word measured 484x260 px against a 271 px spot, so it got no spot. Fix: a free spot of either parity now takes a word shrunk to at least 0.5 (look-intro final pass), and spot reuse follows `menaceEnd`. | cut-in-8.0 6.6-7.8 (KRABWOOMM to the exit) |
| rip held almost still | The fx layer is flung down the path: about 9-11 % of the width with a 1.1-1.12 scale in 470 ms from the cut, then back. | cut-in-4.5 0.85-1.0 |
| figure does not fly between boosts | Small surges forward and back on the hold, a bank of 10 / -4°, and a bob of 4 % of the height. | cut-in-8.0 hold |
| new word born on the old one; arcs over the name strip | Each word is gone before the next boom (score rule plus test). The boom SVG is now under the name strip, so the arcs pass behind the streamer. | cut-in-4.5 2.9-3.3, cut-in-8.0 6.6 |
| words half off the left edge for 0.5 s | They still drift off along the path; this is shorter because the words end earlier. Not fully gone (see "not clean"). | cut-in-4.5 3.9-4.5 |

### drop

| judge v6 item | v7 | clip |
|---|---|---|
| D4 empty field opening at 8 s | Grit: six pebbles fall through the frame between the pillar's landing and his. A landing shadow grows under the drop point from 260 ms before the landing (`.mth-in-landshadow`). | drop-8.0 0.4-1.2, drop-4.5 0.5-1.0 |
| D4 "word, wait, word": each word still 1.5-1.8 s | A landed word keeps **sinking** under its own weight (`wordDrift("drop")`). Pebbles trickle between the shocks and land on the girder (deterministic spacing). The shock squash is about twice as deep, with a sway.<br>Own review fix: a word now starts to leave 120 ms before the next one falls in. Before that, the next word fell through the sunk one and was dropped at 8 s because the spot was still busy. Test added. | drop-8.0 1.7-7.7 (three words, pebbles all through), drop-4.5 2.0-4.4 |
| balloon fades to a grey ghost in the exit | It falls whole (opacity 1, 1.15 H, -11°). | drop-4.5 4.4-4.6 |
| figure squash not visible | Landing squash scale(1.1, 0.84); shocks ×1.9. | drop-4.5 1.05-1.3 |

### smash

| judge v6 item | v7 | clip |
|---|---|---|
| D5 yellow halftone ring swallows a gold figure, ignores the palette | Impact colours come from the palette via `impactColors(variant, palette, figureTones(picture))`. The figure's own telling colours come from the colour sampler. Any colour close to the figure's tones is replaced, and no colour is pink. Test: the ring is off a gold figure, defaults stay null, and no pink. | smash-colors-b-4.5 and smash-nopose-4.5 1.15-1.4 (white and cyan ring over the gold figure) |
| D7 0.35 s idle after the insert at 8 s | The heart beats again (a lub) within 600 ms after each insert's return, and none inside an insert (score plus test). | smash-8.0 |
| D7 slow opening slit | `HEART.first` 260 -> 220; the clash comes quicker, with two beats still before the hit at 2.5 s (test). | smash-8.0 0.3-1.2 |
| D7 insert is a held crop | The camera sweeps across the eyes (close Z×1.06 / pan×1.4 -> Z×1.24 / -pan×1.4), and a gleam runs across each insert's slit. | smash-4.5 2.9-3.4 |
| figure acts | The lub lurch is deeper, scale(1.055, 1.085). | smash-4.5 hold |

### Kept from v6 (checked in the v7 clips)

- cut-in's entrance and hit sequence, and the strip dragged out.
- drop's legs-first landing, the name raining on the girder, the rocks off the name and title, and the comic dust.
- smash's growl fading before the bars, the black end card with the name and the trace, and the long quote readable.
- page's no-pose P1 and P3 on the head, the word off the mouth, and the readable caption in the pulled-back view.
- Both colour pairs readable in all four variants (reel-colors.webm).
- The quote is complete and readable in time at 3.0, 4.5 and 8.0 s, also for the 4-line long quote.

## Performance (one client, 165 Hz, framePacing=display while measuring, restored to even)

Tools (new, in dev/):
- `perf-intro.mjs` runs in the page. It records rAF intervals tagged by show phase, plus slow GL calls with their stacks.
- `perf-intro-run.mjs` is the driver. It starts one fresh visible Chrome per variant, warms 12 s after load, and runs 3 plays.
  - `--restart`: a profile that played the intro once, then a real browser restart. This is the "first intro after a browser start".
  - `--trace`: a Chrome trace of a chosen run (`--trace-run`), with the v8 CPU profiler.
- `perf-trace.mjs` summarises a trace per long frame.

The budget is 6.06 ms per frame. "max" is the longest show frame (from the start to the end of the show); "drops" counts frames over 9 ms.

| variant | v6 restart-cold | **v7 restart-cold** (two sessions) | v6 warm (2 runs) | **v7 warm** (fresh + restart sessions) | v6 fresh-cold | v7 fresh-cold |
|---|---|---|---|---|---|---|
| cut-in | 18.1 (enter) | **6.2** / 12.2 | 12.2, 12.2 (enter) | **6.3, 6.3** (all 4 warm runs 0 drops) | 36.3 (clash 821) | 36.3 (clash 780) |
| drop | 24.3 (enter) | **6.2** / – | 18.2 (hold), 6.3 | **6.2, 6.2**; one 12.1 at the clash in one restart-warm run | 24.2 | 24.3 (clash 453) |
| smash | 18.2 (enter) | **6.2** / 18.2 (enter 370) | 6.3, 6.3 | **6.3, 6.2**; one 18.2 at the clash and one 12.1 hold in two restart-warm runs | 24.3 | 24.1 (enter 36) |
| page | 12.2 (enter) | **6.2** / – | 24.1 (clash), 6.3 | **6.3, 6.3**; one 12.1 in the exit, one 12 at the clash | 18.1 | 18.1 (clash 730) |

Lead (before the show, map only): v6 page had a **30 ms frame on every stripe, cold and warm**. v7 page's lead max is 12.1 ms. All variants now have at most one 12 ms lead frame at the premount (about -300 ms) and one at about -960 ms.

### What cost, and what was done (measured, by trace)

1. **The mount task, 13-16 ms at the show's first frame** (v6). About 85 % of it was 150-400 `Element.animate()` calls, plus forced layout in layRibbon.
   - Fix, part 1: the show clock is pinned. Every animation gets `startTime` = the show's 0 on the page clock and its beat as its delay (`intro-kit` `waapi` / `showClock`). Because of that, the task an animation is created in no longer matters.
   - Fix, part 2: `player.mjs` **premounts** a look that declares `premountMs` (the intro: 320 ms). The root is built in the lead, kept invisible by an opacity-0 animation pinned to the page clock, and is click-through until the start. The "start" hook still fires at the start.
   - Fix, part 3: the animations are queued and created a few per frame, at most 2.5 ms per frame (`deferAnimations` / `drainAnimations`). Anything not yet created is made all at once at start-12 ms, so the show cannot start incomplete.
   - Result: the enter spike is gone from warm runs and from most restart-cold runs. What is left of the mount (layout, measure, canvases, about 12 ms) is one lead frame at -300 ms, when nothing of the intro is visible.
   - First live run found a bug: `showClock` was called after `deferAnimations`, so nothing was queued. Fixed and re-measured.
2. **page's 30 ms lead frames and the 5-10 ms GetImageData waits.** These were `RasterImplementation::ReadbackImagePixels` (a synchronous GPU read-back). GPU-backed OffscreenCanvas sources (page's crop, the halftone tile, the silhouette) were drawn into software (`willReadFrequently`) surface canvases. All three sources are now software canvases. Page's lead max went from 30.3 to 12.1, warm and cold.
3. **The single 12-24 ms warm frames at the hits (v6).** Warm runs in the fresh sessions are now all 0 drops (8 of 8). One restart session had one 12-18 ms frame at the clash in its first warm run in each variant; the next run in the same session was clean. A trace of such a run (smash, `--trace-run 1`) put the long frame in `CommandBuffer::Flush` of the map's WebGL (PIXI), not in intro code. I could not reproduce it in the other sessions, so I report it as unattributed noise around the hit, not as fixed.

### What remains, and why

- **Fresh profile, first intro ever (24-36 ms at the clash and the entrance).** The trace shows the GPU thread in `SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass` for 20-34 ms: Chrome compiles its Skia/Graphite shaders the first time it draws these layers. It happens once per browser profile and GPU driver, and it is mostly gone after a browser restart with the profile kept (restart-cold above).
  - I tried a warm-up: the premounted root at opacity 0.003 instead of 0, so the GPU draws it in the lead. Fresh-cold did not improve: cut-in 36.4, drop 24.2, smash 24.2, page 18.2. The lead got worse (smash 36 ms, page 30 ms), so it was reverted.
  - Removing this would need drawing every effect visibly ahead, so I left it.
- **`GLES2Implementation::GetProgramiv` 12-31 ms blocks in the cold runs.** These are WebGL program links from moinen-maps (`gl-warm.mjs` warmPrograms, PIXI `generateProgram`), with the stack in the trace. They are not intro code, and they fall on whichever frame is running.
- **The LETR impact paint ahead of the hit (about 12 ms at about -960 ms in the lead).** This is the engine's own work, painting the impact drawings ahead in idle time. It falls in the lead, not in the show.
- **Restart-cold is not always clean.** In one of two restart sessions, cut-in had 12.2 at the entrance and smash 18.2 at 370 ms; the other session was 6.2 in all four. These frames were not traced.

## Files changed

- `scripts/spectacle/intro-score.mjs`: FLIGHT boostEnd and `menaceEnd` before the next boom; GRAVITY grit and trickle, balloonAt clamp, word sink (`wordDrift` drop), word leaves before the next one falls; HEART `first` 220 and a lub after each insert; READING stayMax, wordMax, title stop.
- `scripts/spectacle/intro-layout.mjs`: page plate 0.14 H; top-held P2/page/title views and the title view; `impactColors`, `labDist`, `IMPACT_NEAR`.
- `scripts/spectacle/intro-kit.mjs`: pinned show clock plus defer and drain (`showClock`, `waapi`, `deferAnimations`, `drainAnimations`); software halftone tile and silhouette; `figureTones`; `hitSpec` and `titleHit` with colours.
- `scripts/spectacle/intro-v-cutin.mjs`, `intro-v-drop.mjs`, `intro-v-smash.mjs`, `intro-v-page.mjs`: the items above. Every `.animate` goes through `waapi`; page's crop is a software canvas and its impact is `smear`.
- `scripts/spectacle/look-intro.mjs`: `showClock` and premount defer/drain in mount; `premountMs: 320`; impact colours in mount and prepare; shrunk-word spot rules.
- `scripts/spectacle/player.mjs`: premount scheduling (only with a lead of at least 60 ms and no other show on screen; else mount at the start), invisible and click-through root until the start, "start" hook at the start, `mountLateMs` clamped at 0, `premountMs` stat, header doc.
- `styles/spectacle.css`: `.mth-in-pebble`, `.mth-in-landshadow`.
- Tests:
  - `dev/test-intro-variants.mjs`: page title views; no star-burst frame; v7 scores (smash lub, page title stop, drop sink, drop word leaves before the next, cut-in boom words); pinned clock and premount queue.
  - `dev/test-intro-colors.mjs`: impactColors.
  - `dev/test-spectacle-player.mjs`: premount scheduling, start hook, behind a show on screen.
  - `dev/test-spectacle-perf.mjs`: regexes.
- New dev tools: `dev/perf-intro.mjs`, `dev/perf-intro-run.mjs`, `dev/perf-trace.mjs`, `dev/record-intros.mjs`.

`scripts/expr/**` was not touched. The working tree also shows changes I did not make, from someone else working in parallel during this session: `scripts/expr/*.mjs`, `lang/*.json`, `styles/module.css`, `dev/test-expr-pose.mjs`. Do not commit them as part of v7 without checking.

## Verified live vs only by tests

- **Live, in my own clip review** (ffmpeg contact sheets at 4-15 fps, full-resolution stills):
  - page's title in frame in the 4.5 and 8.0 s clips, and the inset off the face;
  - cut-in's third boom word at 8 s;
  - drop's three words through the 8 s hold, the pebbles and the sinking words;
  - smash's ring white and cyan on the gold figure (colors-b, nopose);
  - page's hit without a star;
  - the long-name clips of cut-in, drop and page.
- **Live, by measurement:** all perf numbers above, the premount timing (animations created in the lead, root hidden until the start), and cut-in's third spot (k 0.66, measured in the page).
- **Only by tests:**
  - smash's lub after every insert;
  - the 2.5 s beats;
  - page's stop caps at every length;
  - the premount fallback when another show is on screen;
  - the drain's past-deadline flush.
- **Not checked:** I did not look at every frame of smash-long-name, the 3.0 s clips other than through the reels, or the colors-a clips beyond the reel. No blind judge has seen v7.

## Not clean

- **drop-8.0:** the last word repeats the third word's text (KRRROOMM) in the same spot. From about 4.5 to 7.7 it reads as one word with a stutter at 6.0, not as a fourth word. At each new word there is one frame (about 0.1 s) where the leaving word and the falling one are both on screen.
- **cut-in:** the boom words still drift off the left edge while they leave (shorter than v6). The third word at 8 s is shrunk to about 0.66 to fit its spot.
- **smash:** the hit keeps the LETR ink frame's burst, a star-like ink splash for 2 frames. **drop:** the landing keeps the crack star and the `fade` frame's hollow star outline. Only page lost its star; two of four hits are still star-shaped.
- **page:** in the pulled-back views the caption card touches or slightly crosses the left edge (page-long-name-nopose-4.5 3.2-4.6, page-8.0 5.3-6.3 while the camera is on the title). At the long-name P2 entrance and exit, the name strip runs off the right edge for a few frames.
- **Perf:**
  - The fresh-profile first-draw GPU spikes remain, as described above.
  - The mount is now one 12 ms frame in the lead at about -300 ms, during the map.
  - The 12-18 ms frames at the clash in one restart session are unattributed.
- **Leftovers:** the lane 1 Foundry server (port 30001) was already up when I started and is still running; I did not start or stop it. Its lease and the browser slot are released.

Restored: introLength 3000, introRecent [], framePacing even. The 3 test actors (flag world.v7test) are deleted, along with the test pose file in FoundryVTT-1 Data and the trace files.
