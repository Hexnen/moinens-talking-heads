# Intro variants v4: blind judgement in motion (2026-11-26)

Judge: blind motion judge (fresh agent). No code changed, nothing committed.

Evidence:
- cut-in and smash: `dev/videos/intro-variants/v4/` (3.0, 4.5, 8.0, -nopose-4.5, -long-name-nopose-4.5, and `reel.webm`);
- drop and page: `dev/videos/intro-variants/v3/` (unchanged since v3).

All videos are 1600x900, 30 fps, no audio, so the sound was NOT judged.

Method:
- 30 fps frame strips around the entrance, the hit, the balloon, the boosts and inserts, and the exit;
- 5-10 fps contact sheets of every full video at every length;
- a frame-activity curve for every 4.5 s, nopose and 8.0 s video (mean abs luma difference per 0.1 s at 192x108). The map behind the intro idles at about 0.5-1.0;
- full-resolution stills only to check legibility and collisions that I first saw in motion.

All timestamps are video time. The intro starts at about 0.30 s and a 4.5 s intro ends at about 4.75 s.

## Scores

| variant | quality in motion | distinct from the other three | v2 (for reference) |
|---|---|---|---|
| cut-in (v4) | 7 | 6.5 | 6.5 / 4 |
| drop (v3) | 5.5 | 5.5 | 6 / 5.5 |
| smash (v4) | 7 | 8.5 | 6.5 / 7 |
| page (v3) | 6 | 7.5 | 5.5 / 4.5 |

Short version:
- v4 fixed most of what the owner objected to. Each variant now has its own clock, hit time, hold behaviour and exit. The shared beat clock from v2 is gone: the activity peaks no longer line up across variants.
- smash is now clearly its own film: centred, black bars, the name in the bar, the ECG, lub-dub beats, eye-catch inserts.
- page is its own reading camera.
- cut-in moves the whole time, along a diagonal.
- Weak spot 1: cut-in and drop still settle into the same picture. Figure on the right at about 0.7 W, balloon top-left with its tail to the right, a cream sound word mid-left, a yellow name strip lower-left with the black plate on its upper-left end. Only the strip's angle and the background differ (`v4/reel.webm` frame 102 vs frame 258, about 3.4 s vs 8.6 s). At the table those two will read as "the same one, tilted".
- Weak spot 2: three of the four cannot be read at 3.0 s. The quote is complete only for 0.3-0.5 s before the exit (defect 1).

## Per variant

### cut-in (v4, RISING SLIPSTREAM): quality 7, distinct 6.5

What works in motion:
- The entrance is a real dash: the figure enters at the left, races up the path and skids into place at 0.70 W (cut-in-4.5 0.37-0.50).
- The hit is clean and readable: black/white speed slashes (0.83), the rip (0.87-1.00), chroma speed lines (1.03-1.13), then the streamer whips in from his end (1.13-1.17).
- The hold is never still. The activity stays 2-8 for the whole hold, and it is the only variant without a lull. Streaks and the hollow name stream down the path, he banks and bobs, and the light gusts run down the band (cut-in-4.5 2.0, 3.3-3.4).
- The exit has a wind-back (4.43-4.53), he is gone in about 2 frames (4.567 -> 4.60), and the path and streamer are dragged out after him (4.60-4.77). It is the only exit where something is left behind and then pulled away.
- The diagonal composition is a real change from v2.

What holds it back:
- The settled frame matches drop's (see above). The settled frame is also the frame the table sees for 60-80 % of the show.
- The streamer's last letter touches or slips under his hand and cape for the whole hold. The final N is covered at cut-in-4.5 4.43-4.50 (defect 4).
- The pose word appears on top of his chest and head before it drifts away (cut-in-4.5 1.43-1.53, cut-in-3.0 1.4) (defect 6).
- At 8 s it is a loop. After the only sound word leaves (cut-in-8.0 about 3.8 s), there are 4 s (3.8-7.9) with no new information: gusts and bob only. The two BOOSTS (cut-in-8.0 4.13-4.20 and about 6.87) are 2-3 frames of pink afterimage and a streamer flash. You do not notice them as an event at table distance (defect 5).
- The rip is the same drawing page uses (see the shared list).

### drop (v3, GRAVITY): quality 5.5, distinct 5.5

What works:
- The entrance is a build. The rain field and the pillar fall in empty (drop-4.5 0.4-0.9), then the figure drops in from the top with a hard camera jolt: the ledge is at the top of the frame at 1.017-1.05, then slams down.
- The landing has crack, ring dust and crack (1.08-1.38).
- The name rains down letter by letter onto the ledge (1.38-1.9). This is the most "own" moment, and the only variant where the name is built in front of you.
- The exit lets gravity take everything: the letters tumble, the figure drops before its pillar, the balloon falls over the map (drop-4.5 4.3-4.73, drop-3.0 2.9-3.2).

What holds it back:
- After the landing there is little gravity left:
  - from 1.9 to 2.4 s, nothing new arrives (activity 1.0-2.0, rain only);
  - the balloon only arrives at 2.5 s, 1.4 s after the landing;
  - the aftershocks are small (3.0-3.2, 3.7-3.8).
- At 8 s, 6.0-7.6 is 1.6 s of rain only (activity 0.5-1.5).
- The empty yellow ledge waits 0.3 s before the first letter lands (drop-4.5 1.15-1.38). It reads as a blank bar.
- The settled frame is cut-in's (see above), and the crack frame is the same drawing page uses.
- At 3.0 s the quote is complete only from about 2.4 s to the exit at 2.9 s (defect 1).

### smash (v4, CINEMA FRAME / HEARTBEAT): quality 7, distinct 8.5

What works:
- This is the variant with the strongest identity. Its look is a film frame from start to end: the slit on the eyes, then the letterbox at the hit, back to the slit for the inserts, and the slit again on the way out. The same two bars run through the whole show, so the story is coherent.
- The name is lettered in the lower bar, the ECG runs in the upper bar, and everything is centred and symmetric. No other variant looks like this (smash-4.5 3.6 vs any other variant).
- The hit is a real camera event: radial focus lines burst out of the slit (1.28) and open to the full figure (1.38-1.58).
- The face stays clear of the lines (smash-4.5 1.45), so v2's D7 is fixed.
- Rings pulse from the chest (1.8-2.6).

What holds it back:
- The eye-catch insert interrupts the quote.
  - At 4.5 s the quote is complete at about 2.55 s, and the balloon is cut away at 2.67 s for the insert (2.73-3.23). It comes back at 3.37.
  - With the long quote (smash-long-name-nopose-4.5) the full 4-line text is visible for about 0.15 s (2.55-2.7) before the cut, then 0.6 s (3.3-3.95).
  - This is the worst legibility problem of v4 (defect 2).
- The slowing heartbeat leaves the screen frozen.
  - smash-4.5 3.45-4.05 is 0.6 s with activity 0.5-0.8, the same level as the idle map: only the trace creeps.
  - smash-8.0 has the same at 4.5-4.9 and 5.4-5.6.
  - The release idea is right, but between beats nothing on screen breathes (defect 3).
- The exit is the insert again.
  - The bars close to the slit on the eyes with the name under it (smash-4.5 4.32-4.55).
  - That is the same picture shown 1.5 s earlier for the insert (2.77-3.20).
  - Until the last fade, the ending reads as "another insert", not as an ending (defect 7).
- The build before the hit is long and nearly still: 0.3-1.25 at 4.5 s (activity 1-5), 0.3-1.5 at 8.0 s. At 3.0 s it is 0.75 s of a 3 s show (defect 8).
- The name is stamped under the hit's focus lines (1.38-1.58). The name's first appearance is hidden, and you read it only from 1.62 (defect 9).
- The rayed halftone panel behind the figure is the same backdrop as the other three.

### page (v3, READING): quality 6, distinct 7.5

What works:
- The camera reads a page. P1 is a paper-duotone close-up of the eyes, the hit slams P2 in (page-4.5 1.0), the camera drops to P3 with the caption, then pulls back. The page-turn exit hinges on the left (4.63-4.73).
- This is the clearest structural difference from the other three: the camera, not the character, moves.
- The P4 inset with the pose word is a nice touch (page-8.0 6.3-7.9).

What holds it back:
- The quote is read while the speaker is off screen. In P3 the frame shows his hand, cape and chest only (page-4.5 2.5-4.1, page-8.0 3.5-5.5). For 1.6-2 s the table reads a line with no face, so it reads like a narrator's caption, not his voice.
- The holds are camera drift only:
  - page-4.5 2.6-4.0, activity 1.2-2.9;
  - page-8.0 1.8-3.2 (P2, 1.4 s);
  - page-8.0 3.6-5.4 (P3, 1.8 s).
  - The slow push is too slow to read as motion at table distance.
- P1 is a 0.6-0.9 s near-still close-up (page-4.5 0.3-0.9, page-8.0 0.3-1.2).
- With the long name, the camera crop cuts the name off at the right edge for the whole P3 stop (page-long-name-nopose-4.5 2.1-4.1, 4.5). The figure's leg also covers the name at 1.1 (defect 10).
- It shares the rip with cut-in and the crack star with drop.

## What is still shared and weakens identity

1. **cut-in and drop settle into the same picture.** The layout is the same, only the strip's angle and the background change:
   - figure at about 0.7 W, right;
   - balloon top centre-left with its tail going right to the mouth;
   - a cream sound word mid-left at the same size;
   - a yellow name strip lower-left;
   - the black title plate on the strip's upper-left end.

   See `v4/reel.webm` about 3.4 s (cut-in) vs about 8.6 s (drop), or cut-in-4.5 3.0 vs drop-4.5 3.5. Of everything left, this is the closest to the owner's "differ only by layout" complaint, and here not even the layout differs much.
2. **The impact drawings are reused across variants:**
   - the white jagged rip with the black ink splat is in cut-in (cut-in-4.5 0.87-1.00) and page (page-4.5 1.3, page-8.0 1.5);
   - the white crack star with black shards is in drop (drop-4.5 1.08-1.38) and page (page-4.5 1.4, page-3.0 1.2-1.3).

   A player who has seen two intros will recognise the third one's hit.
3. **The same backdrop.** All four use the same accent-colour panel with radial rays and halftone dots behind the same cut-out, with the same ink and accent offset outline. Only page's duotone P1/P3 and drop's dark rain field step away from it.
4. **The same pose-word look.** The pose words are the same cream condensed lettering with a brown drop shadow, at about the same size, in all four. Their behaviour now differs:
   - they drift in cut-in;
   - they land on lubs in smash;
   - they grow in drop (8.0);
   - they sit in an inset in page.

   But in cut-in and drop the word sits in the same mid-left spot over the left field.
5. **The same balloon.** cut-in, smash and drop use the same white rounded balloon with the same lettering:
   - cut-in and smash pop it empty and type it in (cut-in-4.5 1.47-2.7, smash-4.5 1.68-2.6);
   - drop lets it fall in already lettered (its one real difference);
   - page uses a caption card.
6. **The same name strip and plate.** The yellow strip with black condensed caps plus the small black plate is in cut-in, drop and page. smash breaks this by lettering the name yellow in the black bar.
7. **The figure never acts.** In all four the cut-out is moved, scaled and tilted, but nothing about the figure itself (its anticipation, settle or reaction to its own sound word) belongs to a variant. This is inherent to one portrait. Still, the "mood" of each variant comes almost only from what happens around him.

## Defects, ordered by how much they hurt at the table

1. **At 3.0 s the quote is not readable in three of the four.** The full-quote window before the exit starts is:
   - smash-3.0: about 0.3 s (complete about 2.4, gone 2.7);
   - page-3.0: about 0.4 s (2.6-3.0, and it shrinks in the pull-back);
   - drop-3.0: about 0.5 s (2.4-2.9);
   - cut-in-3.0: about 0.9 s (2.1-3.0).

   The quote is the one piece of real content, and at the short length it is shown as a blur.
2. **The smash insert cuts the quote away right after it completes** (smash-4.5 2.67-3.37). With the long quote it is visible for about 0.15 s before the cut (smash-long-name-nopose-4.5 2.55-2.70).
3. **Dead frames in the smash hold.** The screen is frozen at map-idle activity between late beats:
   - smash-4.5 3.45-4.05;
   - smash-8.0 4.5-4.9 and 5.4-5.6.
4. **cut-in's name collides with the figure.** The streamer's last letter touches or slides under his hand and cape for the whole hold, and the final N is hidden at cut-in-4.5 4.43-4.50. The name is the second most important thing on screen.
5. **cut-in at 8 s has 4 s with nothing new** (cut-in-8.0 3.8-7.9). It has one sound word, gusts and bob only, and the BOOSTS last 2-3 frames (4.13-4.20) and do not read as events.
6. **cut-in's pose word spawns over the figure's chest and head** (cut-in-4.5 1.43-1.53, cut-in-3.0 1.4) before it drifts off down the path.
7. **smash's exit repeats the insert picture** (smash-4.5 4.32-4.55 vs 2.77-3.20). The ending does not read as an ending until the fade.
8. **Near-still builds:**
   - smash 0.3-1.25 (4.5 s), 0.3-1.5 (8.0 s) and 0.3-1.05 (3.0 s, a quarter of the show);
   - page P1 0.3-0.9 (4.5 s), 0.3-1.2 (8.0 s).
9. **smash's name is buried under the hit's focus lines** during its first appearance (smash-4.5 1.38-1.58, smash-8.0 1.7-1.9). The growl word is also cut by the lower bar as the bars open (smash-4.5 1.32-1.35, brief).
10. **page clips the long name at the right edge** for the whole P3 stop (page-long-name-nopose-4.5 2.1-4.1). The figure's leg covers it at 1.1.
11. **page reads the quote with the speaker off frame** (page-4.5 2.5-4.1, page-8.0 3.5-5.5).
12. **drop has dead stretches after the landing** (drop-4.5 1.9-2.4, drop-8.0 6.0-7.6, rain only). The yellow ledge also sits empty for 0.3 s before the first letter lands (drop-4.5 1.15-1.38).
13. **Small title plates.** With a long title the plate text is about 10-14 px on a 1600-wide frame (cut-in-long-name-nopose-4.5 2.5, smash-long-name-nopose-4.5 2.5). It is not readable across a table.
14. **Minor:**
    - smash's long-quote balloon tail ends on the cape, not the mouth (smash-long-name-nopose-4.5 2.5);
    - smash's name and the line stay ghosted over the map for 2-3 frames after the fade (smash-4.5 4.68-4.75);
    - cut-in's rip is a horizontal band across a 13 deg composition (cut-in-4.5 0.87-1.00), the one element in the show that does not follow the path.

Not found:
- no cold-frame stutter is visible in the recordings (the author's 36 ms cold frame is not something these videos can show);
- no clipping of the quote text;
- the long names fit in cut-in, smash and drop.

## What would most improve each variant (problems to solve)

- **cut-in:**
  - Its settled frame must stop reading as drop's. Today the difference between them is a tilt and a background.
  - The name must never touch or hide under the figure, in any bank or lean.
  - At long lengths the hold needs events that a viewer notices as events. The boosts are invisible, and after the one word leaves nothing new happens for 4 s.
  - The pose word should never be born on top of him.
- **drop:**
  - Gravity ends at the landing. The hold needs weight events that read: the balloon arriving 1.4 s after the landing and small aftershocks do not carry it.
  - The settled frame shares cut-in's arrangement.
  - Its crack frame is page's.
  - At 3 s the quote gets about half a second.
- **smash:**
  - The insert must not take the quote away just as it becomes readable.
  - The release (slowing heart) must not turn into a frozen screen between beats.
  - The exit must read as an ending, not as the insert played again.
  - The pre-hit slit is a near-still for up to 1.2 s.
  - The name's first appearance is buried under the hit.
  - At 3 s the quote is a flash.
- **page:**
  - The quote is read while his face is out of frame, and the stops are held by a push too slow to see.
  - The camera crop cuts off a long name.
  - P1 opens on a still.
  - It reuses cut-in's rip and drop's crack, so its hit is not its own.
- **All four:**
  - At 3.0 s the quote needs to be readable or the short length needs another way to deliver it. Today three of the four show it for half a second or less.
  - The impact drawings and the rayed panel are the main shared pieces left after v4.
