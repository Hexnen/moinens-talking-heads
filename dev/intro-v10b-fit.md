# Intro v10b: the cut-in name clears the streamer's notch (2026-11-27)

The owner reported: "Na pierwszym splaszu imię nachodzi na wcięcie w pasku". In cut-in, the first letters of "SZARA WAMPIRZYCA" sat on the swallow-tail notch at the left end of the yellow streamer, and on its ink.

Nothing is committed; the orchestrator commits. HEAD at the start was 726bfee.

## Cause

1. **The name started inside the notch.**
   - The streamer starts at x = 0.02 W, and its swallow-tail V reaches up to `min(0.62 × strip height, 0.05 W)` into it. At 1600×900 that is 80 px.
   - The name's stretch started at x = 0.06 W, which is only about 62 px along the strip.
   - So every name that fills its stretch had its first letter inside the V. Short names were safe only because they are right-aligned.
2. **The slam pushed it further.** The name's slam on the hit (scale 1.12, held through the hit-stop, settling over 220 ms) scaled about the name's right end (`transform-origin: 100%`). The first visible frames after the impact drawings therefore pushed the name about 0.06 W further left. In v10 the "S" was cut by the window edge on the release frame (`before-cut-in-4.5-release.png`).
3. **Found while checking: the long epithet ran into the portrait.** In the long-name clip, "STRAŻNIK GLOBU, DOWÓDCA ZMIANY NOCNEJ" starts at the name's start. With a short, right-aligned name, it ran past the name's end and under the portrait ("…NOC").
4. **Found while checking: speed streaks struck through the epithet.** The speed streaks run parallel to the streamer. One at the epithet's height showed through its widely tracked letters as a strikethrough for long stretches (`before-cut-in-colors-a-kicker-streak.png`).

## Fix

I kept the v10 look: the same strip, notch, sizes, colours and motion. The name moves right and shrinks only when it has to.

- `intro-layout.mjs`:
  - `STREAMER.notch = 0.05` and `STREAMER.gap = 0.022`.
  - `notchDepth(rh, W)` is now the one formula for the V. The mount uses it.
  - `streamerTextFrom(W, H)` gives the start of the name's stretch: the strip's start, plus the deepest possible V, plus the gap, measured along the strip.
  - cut-in's `text().from` now uses `streamerTextFrom` instead of 0.06 W. The notch's depth is capped by the width, so this holds for any name, any wrap and any window shape. Long names lose about 6 % of their stretch and shrink by that much at most.
- `slamOrigin(room, tw, th)` (pure): cut-in's slam now scales about a point chosen so that the first letter moves at most half the free gap, including the skew's lean at the foot.
  - When there is room (short names) this is still the right end, as before.
  - For a long name it moves left, so the slam grows toward the figure (behind a cut-out) instead of onto the notch.
- `kickLeft()` (pure, used by the shared `layRibbon`): the epithet still starts by the name. If it would end past the stretch's end, it shifts left until it fits, but never before the stretch's start.
  - In drop, smash and page the stretches are wide, so nothing moved. I checked their long-name clips against v10, frame for frame.
- `intro-v-cutin.mjs`: after the layout, no speed streak is drawn in the epithet's lane. The lane is the epithet's height above the strip, plus 2 % of the height for the sway.
  - This hides a few existing `<line>`s at the mount. It adds nothing new to draw, and gpu-warm is untouched.
- `dev/record-intros.mjs`: new options `--size WxH` (the seat's window; clips are named `-WxH`), `--extra 2.5,…` (more pose clips at those lengths) and `--no-reels`.
- Test: `dev/test-intro-v10b.mjs` covers:
  - the notch cap;
  - the name's start clearing the deepest V by the gap at 9 window sizes, 4 figure positions, 4 name widths and 3 strip thicknesses;
  - `slamOrigin`'s bound;
  - `kickLeft`.
  - All 33 `node dev/test-*.mjs` pass.

## Other variants (drop, smash, page)

I looked at the v10 long-name, nopose, 3.0 and 4.5 frames after the name lands, and re-recorded the long-name clips. None of them has a notch, and no name or epithet stands over a shape's edge.

- **drop:** the epithet sits on the slab's top line. Its ink rim crosses the paper floor line. This is the same "stands on the edge" placement as the other variants; I left it.
- **smash:** the epithet sits over the figure inside the frame, with an ink rim, and stays legible.
- **page:** the epithet and the name sit on the caption strip, which runs off the right edge by design.

## Recordings (lane 1, headless GM seat)

- **`dev/videos/intro-variants/v10b/` at 1600×900:**
  - cut-in at 2.5, 3.0, 4.5 and 8.0 (with the pose);
  - cut-in nopose-4.5, long-name-nopose-4.5, colors-a-4.5 and colors-b-4.5;
  - drop, smash and page long-name-nopose-4.5 (re-recorded because of the shared epithet change);
  - `reel.webm`: cut-in 2.5, 4.5, long name, nopose and colors-a; 24 s, 19.3 MB.
- **`dev/videos/intro-variants/v10b/sizes/`:** the same nine cut-in clips at 1920×1080, 1280×720 and 2560×1440 (27 clips).
- **The lane world needed setup.** Lane 1's world had been reset: no intro titles or quotes, and a placeholder figure as the pose. For the recordings I set the three actors' titles and quotes and pointed the pose at a temporary copy of the Omni-Man pose, as in v10.
  - Afterwards all of this was restored: the flags were removed, the original `introPose` was put back, the copied file was deleted, and `introLength` is back at 3000.
  - The server is stopped, the lease and the browser slot are released, and no recorder Chrome is left running.

## Frames (`dev/screenshots/intro-v10b/`)

| What | Before (v10) | After (v10b) |
| --- | --- | --- |
| Name over the notch, rest at 2.5 s | `before-cut-in-4.5.png`, `crop-before-cut-in-4.5.png` | `after-cut-in-4.5.png`, `crop-after-cut-in-4.5.png` |
| Slam's release frame | `before-cut-in-4.5-release.png` | `after-cut-in-4.5-release.png` |
| Long epithet into the portrait | `before-cut-in-long-name-nopose-4.5.png` | `after-cut-in-long-name-nopose-4.5.png` |
| Portrait without a pose | `before-cut-in-nopose-4.5.png` | `after-cut-in-nopose-4.5.png` |
| Streak through the epithet | `before-cut-in-colors-a-kicker-streak.png` | `after-cut-in-colors-a-kicker-streak.png` |

I also looked at contact sheets: every 1600×900 cut-in clip at 1.9 s, the hit window at 15 fps, the colors-a kicker area at 5 fps over 3 s, and every size at 2.0 s (4.5, long name, 8.0 and 2.5). The name stays clear of the V in all of them.

## Not verified

- **First-play performance was not measured.** No drawing was added: streaks are only hidden, and the slam changes only its transform origin. I am arguing from the code, not from a trace.
- **Window shapes other than 16:9 were not recorded.** These include 4:3, 21:9 and 1280×1024. The pure test covers their geometry, but I did not look at them.
- **The transitional frames are not fixed.** These are the unfurl (about 150 ms before the hit, while the name fades in, stretched 1.5× from the still-growing strip) and the exit. I looked at them but did not change them; there the name can still pass over the strip's moving end.
- **LETR's impact frames were not changed.** Its slam drawing of the name runs off the window's left edge for its two ticks.
- **A portrait during the slam.** For a long name with a portrait (no cut-out), the slam now grows rightward over the portrait's edge for the hit-stop and release frames, about 150 + 220 ms. A cut-out figure covers it, but a portrait does not, because the portrait sits under the strip.
- **No blind judge** has seen v10b.
