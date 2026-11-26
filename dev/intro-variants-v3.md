# Character-intro variants v3

The owner said the v2 variants were "different but a bit forced; they differ only by layout". v2 shared everything from the hit on: the impact family, the hold's beat clock, the rumble-word schedule, the balloon timing and the ~0.4 s exit.

In v3 each variant has its own score (`scripts/spectacle/intro-score.mjs`). It covers its own events through the hold, its own hit time and exit length, its own impact, its own word motion and its own exit. The comic style and the information are unchanged: portrait, name ribbon, plate, pose words and quote balloon.

Videos are in `dev/videos/intro-variants/v3/`:
- `<variant>-3.0 / -4.5 / -8.0 / -nopose-4.5 / -long-name-nopose-4.5.webm`;
- `reel.webm`, which is all four at 4.5 s back to back (20.8 s).

They were recorded live on lane 1 (Polish UI) and are **not** in git (`dev/videos/` is untracked: do not add it).

## Beats: no shared clock

Hit time and exit length per variant, in ms:

| length | cut-in hit / exit | drop hit / exit | smash hit / exit | page hit / exit |
|---|---|---|---|---|
| 3.0 s | 664 / 341 | 727 / 578 | 947 / 642 | 810 / 602 |
| 4.5 s | 735 / 374 | 809 / 633 | 1089 / 707 | 958 / 667 |
| 8.0 s | 900 / 450 | 1000 / 760 | 1420 / 860 | 1200 / 820 |

## The four variants

### cut-in: FLIGHT (`intro-v-cutin.mjs`, new)

- **Motion:** sideways speed.
  - The figure dashes in, skids, leans, snaps at the hit, then hovers with a bob (every 820 ms) while it flies "in place".
  - Two afterimages (accent-flat copies) trail the dash and catch up at the hit.
  - A horizontal streak field loops for the whole show. Ghost name rows scroll behind at two speeds.
  - The camera trucks slightly.
- **Rhythm:** light-bar "passes" sweep the band at irregular gaps (test: never on a clock). The pose words drift sideways with the wind.
- **Hold:** the bob, streaks, ghost rows and passes keep running, so the hold is never still.
- **Impact:** sideways speed hit (lines, rip, chroma, lines). There is no ring over the name any more (D12).
- **Exit:** the shortest one, a whip. The figure winds back and dashes out to 1.3 W, and the ribbon is dragged out in its wake.

### drop: GRAVITY (`intro-v-drop.mjs`, rewritten)

- **Motion:** everything falls.
  - The field and pillar fall in, with rain streaks (two depths).
  - The figure lands with a squash.
  - The name is no longer rotated (D9). It lies on a nearly flat ledge (|deg| < 5) and rains down letter by letter: each letter has its own fall, squash on landing, ripple on each aftershock and tumble at the exit.
- **Rhythm:** aftershocks with growing gaps and shrinking jolts, so the scene settles (test: gaps grow, amps shrink).
  - Each shock jolts the stage, ripples the letters, swings the balloon and kicks rubble chunks and puffs off the ledge.
- **Hold:** the balloon hangs on a cord from above the screen and sways all the time, plus the shocks and rain.
- **Impact:** a landing (cracks, ring, cracks).
- **Exit:** gravity takes it.
  - The cord snaps and the balloon falls.
  - The letters tumble.
  - The figure drops out **ahead of** its pillar. This is staggered, so there is no hard mask edge (D11).

### smash: HEARTBEAT (`intro-v-smash.mjs`, rewritten)

- **Motion:** a letterbox slit on the eyes.
  - The heart beats **accelerate** into the hit (test).
  - The growl word is large and loud (H·0.07, loud 0.65) and arrives earlier (D8).
  - At the hit the bars burst open to the full figure.
- **Rhythm:** lub-dub camera thumps after the hit. They are compressed when an insert or the exit is near.
  - At longer lengths there are eye-catch inserts: the bars snap back to the slit and the camera cuts close, while the balloon and words hide during the insert. There are 0 inserts at 3 s and 4.5 s and 2 at 8 s.
- **Hold:**
  - a set of speed lines and a flare on each pulse;
  - the speed lines slowly rotate round the face;
  - the title bumps on each pulse.
- **Impact:** volt shock (lines, chroma, lines) with a hit box away from the face and chest (D7).
  - The pose words keep off the whole ribbon band (D10).
- **Exit:** its own shutter. The camera returns to the eyes, the bars close to the slit and shut, then fade.

### page: READING (`intro-v-page.mjs`, rewritten)

- **Motion:** a comic page read by a camera.
  - P1 is a paper-duotone close-up of the eyes, then P2 (the hit: the reveal panel), then P3 (with a quote) in an accent-duotone chest detail. Last, a pull-back to the whole page.
  - Each stop pushes in slowly (×1.045) with drift.
  - The panels slam in one by one.
- **Rhythm:** reading stops scored per length (`pageScore`). A quote always gets its P3 stop, and the whole-page stop only when there is room.
- **Hold:** the camera moves and Ken Burns pans on P1 and P3. The caption is no longer an empty panel waiting (D5).
  - The caption card is stamped as the camera comes down to P3, then lettered **word by word** in reading order (D6).
  - With time left, an inset panel P4 (a face crop, grey on accent, halftone) stamps in and the camera visits it. It carries a pose word.
- **Impact:** an ink hit (ink, rip, cracks).
- **Exit:** a page turn (perspective rotateY to -98°, hinge on the left, shade darkening).

## Judge defects D1–D13 (from `intro-variants-v2-judge.md`)

| defect | status |
|---|---|
| D1 page dead hold | Fixed: camera stops, push-ins, word-by-word caption and inset. Stillest 0.5 s in the hold at 8 s is 1.74 (v2 0.6–1.0). |
| D2 idle 8 s hold (cut-in, drop) | Fixed: continuous bob, streaks and passes; the drop's aftershocks, sway and rain. |
| D3 nopose holds empty | Fixed for cut-in, smash and page (stillest 1.1–1.9). Drop nopose is better but the weakest: 0.76 for the last 0.5 s, see "Not clean". |
| D4 cut-in lull before the hit | Fixed: the dash runs into the hit, with no parked figure. |
| D5 page empty panel | Fixed: P3 is a chest detail, and the caption stamps as the camera arrives. |
| D6 caption reading order | Fixed: word by word. |
| D7 smash hit covers the reveal | Fixed: hit box moved off the face and chest. |
| D8 smash growl illegible | Fixed: bigger, louder, earlier. |
| D9 drop rotated name | Fixed: flat ledge, letter rain. |
| D10 smash word collision | Fixed: keepOff covers the ribbon band. |
| D11 drop exit clip | Fixed: staggered drop, figure ahead of its pillar. |
| D12 cut-in ring over the name | Fixed: new impact without a ring (the chroma frame touches the name for about 2 ticks; it stays readable). |
| D13 exits one length and shape | Fixed: four exit lengths and shapes (whip, gravity, shutter, page turn); tested. |

## Activity in motion (live, `ifix/motion.py`, stillest 0.5 s inside the hold window)

| clip | cut-in | drop | smash | page |
|---|---|---|---|---|
| 3.0 | 1.92 | 1.63 | 2.42 | 3.62 |
| 4.5 | 1.93 | 2.06 | 1.23 | 2.14 |
| 8.0 | 1.31* | 0.86* | 0.90 | 1.74 |
| nopose-4.5 | 1.68 | 0.76* | 1.18 | 1.80 |
| long-name-nopose-4.5 | 1.65 | 0.93* | 1.10 | 1.94 |

\* The stillest window is at the very end of the window (7.0 s at 8 s, 3.7 s at 4.5 s). That is where the exit begins (drop) or the last stretch of hovering (cut-in). Mean activity over the hold is 2.2–7.6 for every clip.

## Perf (165 Hz, moinen-maps framePacing=display, one headed GM client at 1600×900, lane 1)

The intro runs at 4.5 s. Each run covers 0.3 s before the show to 1 s after it. Budget: 6.06 ms per frame.

| run | p50 | p99 | max | frames > 9.1 ms |
|---|---|---|---|---|
| cut-in cold | 6.1 | 12.1 | 36.3 | 15 |
| cut-in warm | 6.1 | 6.3 | 12.2 | 7 |
| cut-in nopose warm | 6.1 | 6.2 | 12.1 | 1 |
| drop cold | 6.1 | 6.2 | 12.2 | 2 |
| drop warm | 6.1 | 6.3 | 6.3 | 0 |
| drop nopose warm | 6.1 | 6.2 | 12.2 | 1 |
| smash cold | 6.1 | 6.2 | 12.1 | 3 |
| smash warm | 6.1 | 6.2 | 12.1 | 1 |
| smash nopose warm | 6.1 | 6.2 | 12.2 | 2 |
| page cold | 6.1 | 12.1 | 18.2 | 20 |
| page warm | 6.1 | 6.2 | 6.3 | 0 |
| page nopose warm | 6.1 | 6.2 | 30.3 | 5 |

- **p50 is at vsync (6.1 ms) for every run**, the same as v1 and v2.
- **Cold over-budget frames are in the lead (about -1.2 to -0.65 s), not in the show.** They are GetImageData read-backs from the shared stripe surface code (`surfaceStep` in intro-kit, the same mechanism as v2's page cold, which had 13 frames). Page has the most because it has three surfaces (P2, P1, P3).
- **Other single frames:**
  - page nopose warm max 30.3: a V8 major GC in the lead;
  - single 12 ms frames at -0.9 s: LETR `impact/index.mjs` warm-up (not this module).
- framePacing was restored to "even" (checked).
- Raw results: scratchpad `v3/perf/*.json`.

## Files changed

- `scripts/spectacle/intro-score.mjs` (**new**): per-variant scores (cutInScore, dropScore, smashScore, pageScore), the menace word windows, and GRAVITY and READING constants.
- `scripts/spectacle/intro-v-cutin.mjs`: rewritten as FLIGHT.
- `scripts/spectacle/intro-v-drop.mjs`: rewritten as GRAVITY.
- `scripts/spectacle/intro-v-smash.mjs`: rewritten as HEARTBEAT.
- `scripts/spectacle/intro-v-page.mjs`: rewritten as READING (it exports closeUpGeom).
- `scripts/spectacle/intro-layout.mjs`: per-variant beats; viewTransform, viewPoint, viewOf and pageViews (the page camera); the flat drop ledge; the cut-in hit point.
- `scripts/spectacle/intro-kit.mjs`:
  - driftAt (a moving LETR `at`);
  - ghostCanvases kept across shows;
  - the ribbon base follows the stretch scale.
- `scripts/spectacle/look-intro.mjs`: the variant's `warm` hook in prepare (afterimages made in idle time), and a header comment.
- `styles/spectacle.css`: v3 rules (cut-in streaks and pass, drop cord, chunks and puffs, page paper, inset and shade).
- `dev/test-intro-variants.mjs`: new tests:
  - four hit times and exit lengths;
  - scores grow with length, none in the static version;
  - pose-word windows, four distinct schedules;
  - irregular passes, settling shocks and an accelerating heart;
  - page reading order and caption;
  - a flat ledge;
  - page views cover the window;
  - letter-track cascade.
- `dev/test-spectacle-longer.mjs`: "re-stamp on beats" replaced by "plate after the name" at 2.5, 4.5 and 8 s.
- No new UI strings, so `lang/*.json` is unchanged. `scripts/expr/**` is untouched.

All `dev/test-*.mjs` pass (28 files).

## Verified live vs tests only

**Verified live** (lane 1, Polish UI, real Omni-Man pose portrait, plus no-pose and long-name actors), all 20 clips recorded. I looked at the 30 fps frame strips for:
- 4.5 s of all four;
- long-name no-pose of all four;
- a full-size frame of drop no-pose, short and long name: the head is in frame, and "NIEZŁOMNY" and the Polish quote are readable.

The perf runs above are also live.

**Checked in the offline harness only:** 2.5 s, other window sizes (1366×768, 2560×1080, 1280×1024) and the reduced (static) version.

**Tests only:** schedule rules at 2.5–8 s, and page views covering the window at four sizes.

## Not clean

- **Drop no-pose has the quietest hold.** The last ~0.5 s before the exit is 0.76–0.93: the shocks have settled by design, and only the rain and balloon sway are left.
- **No room at 3 s:**
  - drop and page show no pose word;
  - smash has no eye-catch insert at 3 s or 4.5 s (only from about 6 s).
- **Page with a very long name at P3:** the ribbon runs off the right edge ("THADDEUS GRAYSON-…") while the camera sits on the caption. The full name is read at P2 and on the whole-page stop.
- **Drop rubble chunks** are plain squares (solid shapes for perf). In motion they read as debris; on a still they look like confetti.
- **Cold lead read-backs:** up to 20 frames at 12 ms before the page starts on a cold browser. This is the shared surface code, as in v2. Not fixed here.
- **Harness only:** the harness fonts show Ł as a box. Live is correct.
