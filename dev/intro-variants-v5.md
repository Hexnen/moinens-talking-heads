# Intro variants v5 (2026-11-26)

Author: intro-v5 agent. Nothing committed (the orchestrator commits).

v5 answers `dev/intro-variants-v4-judge.md`. The four variants rotate:
- cut-in (flight);
- drop (gravity);
- smash (heartbeat);
- page (reading).

## Evidence

The videos are in `dev/videos/intro-variants/v5/` (gitignored):
- `<variant>-3.0`, `-4.5`, `-8.0`, `-nopose-4.5` and `-long-name-nopose-4.5`, `.webm`, 30 fps, 1600x900, recorded live on lane 1 (GM). That is 20 clips.
- `reel.webm`: cut-in, drop, smash and page at 4.5 s back to back (20.7 s).
- `strips/*.jpg`: 10 fps contact sheets of every clip. These are what I judged the motion from.

Test actors:
- **Omni-Man with the pose.** Title "Viltrumita", quote "Myśl, Mark! Myśl! Po co to wszystko?".
- **Omni-Man without the pose.** Title "Najemnik".
- **The long one, without the pose.** Name "THADDEUS GRAYSON-MORTIMER NIEZŁOMNY", title "Ostatni Strażnik Cesarstwa Viltrum", and a 19-word Polish quote.

## The shared rule: the quote is read (judge defect 1)

New in `intro-score.mjs`:
- `READ = { base 900, perWord 110, max 2600, share 0.62 }`;
- `readNeed(words, hold)`;
- `quoteDue(tl, words)`.

Every variant's score now completes the whole quote by `quoteDue`. That leaves `readNeed` ms of fully written quote before the exit, at every length from 2.5 to 8 s, for 1 to 20 words, with and without the pose. This is a test (`v5 scores: the whole quote stands its read time…`).

The 3 s strips confirm it:

| variant | quote complete, in the 3 s clip |
|---|---|
| cut-in | about 1.3 s |
| drop | about 1.4 s |
| smash | about 1.2 s |
| page | about 1.3 s |

In v4 the same window was 0.3-0.9 s.

How each variant meets it:
- **cut-in.** The balloon flies in whole: no type-on.
- **drop.** The balloon drops right after the hit (at most 260 ms).
- **smash.** The chunks are limited to the room available.
- **page.** At 3 s or less the camera cannot go down to P3 and still leave the read time. It does a **glance** instead: P1, then P2, then the whole page, with the caption stamped as it pulls out. This only happens at 3 s or less, and it is a test.

## Per judge item

| # | judge v4 | v5 |
|---|---|---|
| shared 1 | cut-in and drop settle into the same picture | drop is **mirrored**: pillar and figure left (cx 0.295 W), field right. A dark steel **girder** juts from the pillar off the right edge and the name is lettered on it. Balloon on the right. Its words are in the right field. cut-in keeps the figure right on the diagonal. Test: `v5 compositions`. |
| shared 2 | impact drawings reused | Each variant owns its frame types. No type is shared, and no variant uses a full-screen one (test `v5 impacts and looks`). cut-in: lines, rip and chroma, rotated -13 deg along the path (judge 14c). drop: shatter, cracks and fade, falling down (dir 90). smash: ink and two rings. page: splat, dots and pop. |
| shared 3 | same rayed panel | `paintPanel` has four styles. cut-in: "speed" (slanted bands along the path). drop: "fall" (vertical bands, dark top). smash: "rays". page: "print" (flat, halftone graded from the focus). Test: four distinct panels. |
| shared 4 | same pose-word look | `wordLook` per variant reaches LETR (colors, in, holdKind, out, rotation, size). cut-in: ice-blue zip/buzz/zipout, tilted with the path. drop: stone drop/rattle/fall. smash: yellow-orange pop/throb/dissolve, upright. page: pale yellow slam/boil/shrink. Test: four of each, and the look reaches `L.play`. |
| shared 5 | same balloon behaviour | cut-in: whole balloon flies in along the path. drop: falls in lettered. smash: chunks on the beats. page: caption card. |
| shared 6 | same name strip and plate | drop's name is on the girder (dark steel, yellow extruded title). page's name is P2's title ribbon at the top. cut-in keeps the yellow streamer. smash letters it in the bar. |
| shared 7 | the figure never acts | Partly. drop squashes the figure on its big shocks. smash's figure breathes (a 1.3 s loop). cut-in banks and surges on boosts. page is still camera-only. |
| D1 | quote unreadable at 3 s | See above. |
| D2 | smash insert cuts the quote | The balloon stays up through the eye-catch inserts (only the sound words hide). The inserts come at least 600 ms after the quote is complete, on a lub. Test: `v5 mounts`. |
| D3 | dead frames in smash's hold | The beat is capped at 780 ms, the figure breathes, the rings are bigger (0.62 H, thicker, opacity 1 to 0.85) and the ECG is louder (amplitude 0.058 H, thicker stroke, bigger head dot). Test: a lub at least every 780 ms before the inserts. |
| D4 | cut-in name under the figure | The name's stretch ends 3.5 % W before the figure's box (`text.to = min(0.6W, max(0.34W, g.x - 0.035W))`). Tested at 5 window sizes and with the long name on a live box. |
| D5 | cut-in at 8 s: 4 s with nothing new | Up to 3 **boosts**: one from 4.3 s, two from 6.2 s, three at 8 s. Each is 700 ms: a surge, a camera kick, a boom SVG (ink and paper arcs bursting along the band) and a `sonicboom` word. Seen in cut-in-8.0. |
| D6 | cut-in pose word born on him | The word starts at its own spot in the left field (no up-path offset). |
| D7 | smash exit repeats the insert | New **end card**: the bars close to black with the name and a final flatlining beat, the camera pulls back, then everything fades out by E - 60 ms. That also fixes the ghost in judge 14b. |
| D8 | near-still builds | smash's build was shortened (clash 900 to 680 ms, cap 0.33 to 0.24). page's build was shortened (820 to 700 ms) and P1 now pushes 0.9 to 1.1 with a drift. Other stops push 1 to 1.08. |
| D9 | smash name buried under the hit | The name crashes in at C + 230 after the impact has gone. Lub bumps follow from crash + 320. Test: `v5 mounts`. |
| D10 | page clips the long name | The title ribbon runs from the pillar to off the right edge at y 0.085, above the figure and inside P2's view. Verified live with the long name (page-long-name-nopose-4.5: the whole name is on screen). |
| D11 | page reads the quote off his face | P3 is now his **face** (crop scale 0.62, centred on the head). Seen in the page strips. |
| D12 | drop dead stretches, empty ledge | The girder lands with him, and the first letter lands 90 ms after the hit. The balloon arrives at most 260 ms after the hit. Aftershock gaps grow but are capped at 1100 ms, so it keeps settling to the end. Every third shock is big (squash, bigger jolt, puff, letter hop). Small jolts have a floor of 0.5. Tests in `v4 scores` / `v5 scores`. |
| D13 | small title plates | Kicker size floor `max(14, 0.021 H)`, base `min(fit * 0.36, 0.034 H)` (about 19 px at 900). |
| D14 | minor | a) smash long-quote tail: **not fixed**. b) ghost after fade: fixed (D7). c) cut-in rip horizontal: rotated -13 deg. |

## Known issues from the brief

- **Cold cut-in 36 ms frame.**
  - Now max 30.4 ms when cut-in is the first show in a fresh browser, and 24.2 ms when it is the second (drop first).
  - The rest of the cold cost is the first intro in the browser, whichever variant it is: drop first had a 24.3 ms max.
  - Not cut further. See "Not clean".
- **smash ECG and rings too subtle.** Both are bigger and thicker (see D3).
- **3 s quote too brief.** Fixed (D1).
- **page long name off the right edge.** Fixed (D10).
- **drop rubble plain squares.** Replaced by `rockSvg`: irregular stone polygons with an ink stroke, a lit facet and a crack. No `.mth-in-chunk` is left (tested).
- **drop and page no sound word at 3 s.** Every variant with the pose has at least one word of 500 ms or more at 3 s (tested; seen in drop-3.0 "KRROMM!" and page-3.0 "HRROMM!"). Without the pose, the words come only from events:
  - cut-in's booms;
  - drop's debris on big rocks;
  - smash's late heartbeat;
  - page has none.

## What each variant owns now

- **cut-in (flight).**
  - Panel: speed bands along a 13 deg path.
  - The figure sits right and banks.
  - The yellow streamer name ends clear of him.
  - The balloon flies in whole.
  - Gusts plus boosts with sonic-boom arcs and ice-blue zip words.
  - Impact: lines, rip and chroma along the path.
  - The exit drags the path after him.
- **drop (gravity).**
  - Mirrored: pillar and figure left, rain field right.
  - Panel: vertical fall bands.
  - The steel girder lands with him and the name rains onto it letter by letter.
  - Falling balloon.
  - Stone rocks on the girder.
  - Aftershocks to the end, every third big (squash).
  - Stone-coloured rattling words.
  - Impact: shatter, cracks and fade, falling down.
  - Gravity exit.
- **smash (heartbeat).**
  - Cinema bars.
  - Rays panel.
  - The ECG in the top bar.
  - The name crashes into the bottom bar after the hit.
  - Lub-dub beats, rings, breathing figure.
  - Inserts that keep the balloon.
  - Yellow-orange throbbing words.
  - Impact: ink and rings.
  - Black end card with a flatline.
- **page (reading).**
  - The camera reads a printed page: P1 eyes, push in, P2 slam, title ribbon on top.
  - P3 is his face with the caption, then the page.
  - At 3 s or less: a glance.
  - Print halftone panel.
  - Pale-yellow boiling words in the P2/P3/P4 insets.
  - Impact: splat, dots and pop.
  - Page-turn exit.

## Files changed

- `scripts/spectacle/intro-score.mjs`: beats, READ, readNeed, quoteDue, all four scores, menaceKinds.
- `scripts/spectacle/intro-kit.mjs`: paintPanel styles, kicker size, word kinds and looks.
- `scripts/spectacle/intro-layout.mjs`: drop mirrored with the girder, page title, cut-in name clearance, panel styles.
- `scripts/spectacle/look-intro.mjs`: word look, and measuring the words without the pose.
- `scripts/spectacle/intro-v-cutin.mjs`
- `scripts/spectacle/intro-v-drop.mjs`
- `scripts/spectacle/intro-v-smash.mjs`
- `scripts/spectacle/intro-v-page.mjs`
- `styles/spectacle.css`: girder, rock, boom.
- `dev/test-intro-variants.mjs`: 24 tests, including 5 new v5 tests.
- `dev/test-spectacle-longer.mjs`: whole-quote cut-in, booms.

No new UI strings, so `lang/*.json` is untouched. Nothing under `scripts/expr/**` was touched.

## Perf

Setup:
- lane 1 GM, headed Chrome 1600x900, the only Foundry client open;
- moinen-maps `framePacing = display` while measuring (restored to `even`);
- intro 4.5 s, pose actor;
- rAF deltas from 0.3 s before the show to 1 s after;
- base p50 6.10 ms at 165 Hz, budget 6.06 ms.

| variant | cold p50 / max | warm p50 / max |
|---|---|---|
| cut-in (first show) | 6.1 / 30.4 ms (11 frames over 9 ms, at 18-91 ms and 775 ms) | 6.1 / 12.1 |
| drop | 6.1 / 18.2 | 6.1 / 12.2 |
| smash | 6.1 / 12.2 | 6.1 / 12.1 |
| page | 6.1 / 6.3 | 6.1 / 6.4 |

A second run with drop first:
- drop cold max 24.3 ms (8 frames over 9 ms);
- cut-in cold max 24.2 ms (at 763 ms, the hit's first drawing).

So the first show in a browser pays about 24-30 ms whichever variant it is. cut-in's own cold cost is one 24 ms frame at its hit. Warm, every variant has at most one or two single dropped frames (12 ms = one missed vsync), and p99 is 6.2 ms.

## Verified live vs by tests only

**Live, in motion (strips):**
- drop-4.5: mirrored, girder, letters, rocks, impact, words;
- drop-3.0: quote about 1.4 s, word;
- cut-in-8.0: speed panel, name clear, whole balloon, 3 boosts with booms and words;
- smash-4.5: balloon kept through the insert, yellow words, name after the hit, end card;
- smash-3.0: quote about 1.2 s, end card;
- page-3.0: glance, caption about 1.3 s, word;
- page-long-name-nopose-4.5: whole long name, caption complete, face in P3;
- the 20-clip session logged no errors and no warnings from the intro;
- perf above.

**Recorded but only skimmed, not judged frame by frame:**
- cut-in-3.0 / 4.5 / nopose / long;
- drop-8.0 / nopose / long;
- smash-8.0 / nopose / long;
- page-4.5 / 8.0 / nopose.

**Tests only:**
- the read window at every length and word count;
- the name clearance at 5 window sizes;
- no shared impact types or looks;
- the shock and beat caps.

Sound was not checked: the recordings have no audio.

## Not clean

- **First-show cold frame.** 24-30 ms on the first intro in a fresh browser, whichever variant, plus cut-in's one 24 ms frame at its first hit. Warming the impact drawings ahead (`L.impact.warmFor`) in `prepare()` might take the hit frame away. Not tried.
- **page at 3 s or less is a glance.** No P3 close-up of the face at the shortest lengths.
- **page's caption has no tail.** It is a caption card, not his balloon.
- **smash's long-quote balloon tail** still ends on the cape (judge D14a).
- **smash-3.0 growl** is briefly cut by the lower bar as the bars open (about 2 frames).
- **drop's stone words** are cream-grey. They differ from the others in colour and motion, but sit close to v4's cream.
- **The figure still does not act in page** (judge shared 7).
- **No blind judge has seen v5 yet.** The verdicts above are my own.

## Lane state after the run

- Restored: `introLength` 3000, `introRecent` [], `framePacing` even, language en (never changed).
- Deleted: the test actors (cleanup step returned 0) and the lane 1 pose file `Data/moinens-talking-heads/poses/v5test-omni.png` together with its folder.
- Released: the slot and the lane 1 lease.
- No Chrome left running. The lane 1 server was left running; it was not mine to stop.
