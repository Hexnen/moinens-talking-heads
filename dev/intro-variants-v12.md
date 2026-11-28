# Intro variants v12: five defect fixes

Scope: the five known defects from judging the v11 and press clips. No new variant, and no LETR engine change.
Nothing is committed.

Clips are in `dev/videos/intro-variants/v12/`:
- `before/`: originals, 1600x900.
- `after/`: 1600x900, 1920x1080, 1280x720 and 2560x1440, plus 2.5 s and 8.0 s at 1920x1080.
- `reel.webm`: before then after for each defect; 52 s, 1280x720, VP9, 13.8 MB.

Test art: Szara Wampirzyca with a temporary copy of the Omni-Man pose; Najemnik (no pose); Białowłosa (no pose), renamed to "Białowłosa Kurierka z Dolnego Miasta" with a long quote. The world was restored afterwards (see Cleanup).

## 1. page, without a pose: the first close-up (P1) missed the face

**Cause.**
- P1 aimed at `faceOf`, which is the top of the biggest skin patch on a 128 px copy. That point is the forehead, or white hair counted as skin.
- The 128 px copy is drawn at the browser's default scaling, which behaves close to nearest-pixel, so the point also moves from browser to browser. For Najemnik it landed under the eyes (P1 showed nose and lips); for others it landed on hair.
- P1 shows only about 8 % of the picture's height, so a 5-8 % error loses the eyes.

**Fix.**
- `intro-layout.mjs`: new `eyeLineFromPixels`, an eye-line finder that works from luminance, not skin colour. It looks for two small dark marks side by side, 0.1-0.4 of the width apart, each lighter above and below, in a band from just over the face point to 15 % under it. It takes the highest row near the strongest pair, so a mouth or chin line under the eyes loses.
- `intro-kit.mjs`: new opt-in `eyesOf(pic)`. It makes its own 192 px copy at `imageSmoothingQuality = "high"`, which gives steady results, and caches the result per bitmap.
- `intro-v-page.mjs`:
  - `closeUpGeom(..., eyes)` returns P1-only fields, `eyeSrc` and `eyeScale`. P1 aims 3.5 % under the eye line and shows at least 14 % of the picture's height.
  - P3 and the pan pivot are unchanged.
  - Only shows WITHOUT a pose use this. Omni-Man's raised hand read as an eye line at his mustache, and the poses' face points were already right.
- `look-intro.mjs` (one argument added to the shared call): passes `posed` to `V.surfaces`. Other variants ignore it.

**Verified live.**
- Eye lines found in the browser: portraits 0.133 / 0.154 / 0.174 of the height; cutouts 0.133 / 0.143 / 0.159. The eye lines read off the pictures (eyes measured by hand) are 0.155 / 0.2 / 0.17.
- Contact sheets at all four sizes, Najemnik and Białowłosa: P1 shows the eyes and brows.
- The pose (Omni-Man) P1 is unchanged.

**Tests.** `dev/test-intro-v12.mjs`:
- On a drawn face, the eye line is found, not the hair, forehead or mouth.
- A blank picture gives null.
- `closeUpGeom`'s aim and span hold, and P3 is unchanged.

**Not done.**
- Najemnik's eye line is found about 5 % high (his brows and hair over the eyes). The eyes still sit in the lower part of P1.
- A no-pose picture with no clear eye pair keeps the old face point.

## 2. page two-shot: the cutout's hair was cropped

**Cause.** v11's fallback two-shot, used when no clean view fitted under the name's ribbon, cropped the head on purpose. The hold's push and breath then lifted the head about another 3 %.

**Fix.** `p3TwoShot` in `intro-v-page.mjs`:
- It now returns only a clean shot: the whole head plus the breath's rise (`rise`) under the ribbon.
- When there is none, it returns a "masthead" two-shot. That view keeps the page's top at the end of the push, so the name and the whole head stay in, keeps the name's right end (`nameR`) and his face inside the right edge, and keeps the caption's column on the left.
- The hold drift now keeps the face height under the push. Breath is set by `BREATH`.

**Verified live.** Before/after `page-4.5`: before, the hair ran off the top; after, the head is whole with the name above. The same holds at all four sizes, for the long name, and at 2.5 and 8 s.

**Tests.**
- `test-intro-v12`: no crop across face heights, ribbon heights and both name lengths, at four sizes.
- `test-intro-v11`: the "high head" case was updated to the new behaviour.

## 3. smash, long quote: the balloon sat flush against the top edge

**Cause.** Smash's balloon room started at 0.02 of the height.

**Fix.** `intro-layout.mjs`: new `SMASH_BALLOON_TOP = 0.05`, used for both rooms. Only smash reads it.

**Verified live.** In a full-resolution frame the balloon border's top went from about 1.6 % to about 5 % of the height. It is clear at all four sizes for the long quote and the short one.

**Tests.** `test-intro-v12`: the room top is at least 5 % and a tall balloon is placed at or under it.

## 4. cut-in: the LETR slam ran off the left screen edge

**Cause.**
- Cut-in's blow ran along the rise (-13 deg).
- LETR's speed lines skip a channel 1.3 x the subject's R wide, and R is capped at 0.45 of the short side.
- With the big figure, only a broken corner of lines was left. It hung off the top-left edge in the slam frame (black bars) and the lines frame (white streaks).

**Fix.** `intro-v-cutin.mjs`:
- `CUTIN_BLOW = 0`: the blow runs level. The channel then covers the whole height, so no fragment is left.
- New `standGeom: cutinStand`: LETR's subject (the hidden stand-in) is moved by the least amount so its middle is within 1.2 % of the window's middle height. At 0.529 a thick line's edge could still show at the top; this happened in 1.4 % of simulated frames, up to 13 px deep. The live move is 1.7 % of the height and cannot be seen in the enlarged shadow frame.
- The slam is now the scene's negative plus the burst. The panel's own streaks carry the speed.
- With a small subject (no stand-in) the lines still draw.
- No LETR change.

**Verified live.**
- Every-frame sheets around the hit: before, white streaks ran off the top-left in the lines frame and black bars in the slam; after, neither shows. Checked at 1600x900 (pose, no pose, long name), 1280x720, 2560x1440 (pose and no pose) and 2.5 s.
- The stand-in's centre was measured live at y = 0.512.

**Tests.** `test-intro-v12`: LETR's own `speedLines` geometry with 3 seeds x 6 window sizes x 18 subject places leaves no polygon on screen.

## 5. press: the middle hold looked static and flat

**Cause.** After the hit, press's camera and planes barely moved. Its hold drift was the lowest of all variants: the smallest change between frames 0.5 s apart was 8.4, against 12-17 for the others.

**Fix.** `intro-press.mjs` and `intro-v-press.mjs`. The motion stays in press's own idiom: on twos, plates out of register.
- The camera keeps gliding through the hold: a slow 1.3 deg roll, a push to about 1.07-1.10 and a small truck (`holdCam`, through `glideKeys`).
- The back and front planes slide further (`HOLD_PLANES`).
- The figure breathes on twos, as stepped drawings every 83 ms (`twosKeys`, `holdBreath`).
- The colour plates slip a little out of register on the in-breath.

**Verified live.** Hold metric over 1.6-4.0 s, before -> after:

| clip | drift min | drift mean | activity |
|---|---|---|---|
| press-4.5 | 8.4 -> 17.0 | 16.1 -> 20.1 | 1.16 -> 1.65 |
| press-nopose-4.5 | 6.1 -> 12.8 | | |
| press-long-name-nopose-4.5 | 8.4 -> 17.5 | | |

- 1280/1920/2560: drift min 16.8 / 17.6 / 17.2. 8 s late hold (4.5-7 s): drift min 11.6.
- For comparison, the other variants' drift min: cut-in 17.4, page 19.9, smash 12.0.
- Contact sheets: the figure rolls and drifts and the plates slip, with the text and balloon readable throughout.

**Tests.**
- `test-intro-v12`: stepped on twos, at rest at both ends, the camera's travel, and the sheet's overscan.
- `test-intro-press` passes.

## Other variants

- Shared edits are insertions only: new exports in `intro-layout` and `intro-kit`, and one extra argument in `look-intro`.
- drop, super and collage are not touched.
- The page 8 s inset (P4) seen over the figure late in the hold is v11's design: it shows the same way in v11's `page-8.0`. That clip also has a low late-hold drift (4.2), as in v11; that is not in this scope.

## Perf (first play, fresh profile, lane 1, one client, 1600x900, `--settle 25000`)

| case | before: show max / drops / lead max | after |
|---|---|---|
| page, pose | 6.3 / 0 / 12.0 | 6.3 / 0 / 12.1 |
| page, no pose (eyesOf) | 6.3 / 0 / 24.1 | 6.3 / 0 / 24.3 |
| press, pose | 6.3 / 0 / 12.1 | 6.3 / 0 / 12.1; repeats 6.3 / 0 / 12.1 and 6.3 / 0 / 18.3 |
| cut-in, pose | 6.3 / 0 / 12.2 | 11.9 / 1 / 18.1 on run 1; repeats 6.3 / 0 / 12.0 and 6.2 / 0 / 12.1 |
| cut-in, no pose | 6.3 / 0 / 24.2 | 6.3 / 0 / 24.1 |

- The shows themselves stay at the 6.06 ms frame. There was one 11.9 ms frame at the cut-in clash, in 1 of 3 cold runs; the two repeats were clean.
- The lead (before the show) has 12-24 ms spikes both before and after, as in earlier perf reports.
- `WARM_VERSION` was not bumped: there are no new kinds of draws. Press adds transform keys only, and cut-in draws fewer lines.

## Cleanup

- Removed the intro flags of the three actors; restored Szara's original `introPose`, and Białowłosa's name and token name.
- `introLength` is back at 3000. Deleted the copied pose.
- Lane 1 is stopped, `options.json.lock` is removed, the lease is released and the slot is given back.

## Not done / open

- Not committed (the orchestrator commits).
- Before clips exist only at 1600x900, 4.5 s. The other sizes and lengths were recorded only after the fix.
- No player-seat (non-GM) check. These changes are layout and motion only.
