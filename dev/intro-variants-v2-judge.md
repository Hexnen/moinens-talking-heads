# Intro variants v2: blind judgement in motion (2026-11-26)

Judge: blind motion judge (fresh agent). No code changed, nothing committed.

Evidence: `dev/videos/intro-variants/v2/*.webm` (1920x1080, 30 fps, no audio track, so the intro sound was NOT judged).
Method: ffmpeg frame strips at 30 fps around the entrance, the hit and the exit; contact sheets at 4-15 fps over whole
videos; a frame-to-frame activity curve (mean abs luma difference per 0.1 s at 192x108) for every 4.5 s, 8.0 s and
nopose video; a hold-start vs hold-end difference image. All timestamps below are **video time** (the intro starts at
about 0.30 s in every video; 4.5 s intros end at about 4.75 s, 8.0 s ones at about 8.25 s).

Bar: the owner's verdict on v2, "different, but a bit forced; not different enough, because they differ only by
layout". I judged how far each variant has its own identity in motion versus one shared animation with the pieces moved.

## Scores

| variant | quality in motion | distinct from the other three |
|---|---|---|
| cut-in | 6.5 | 4 |
| drop | 6 | 5.5 |
| smash | 6.5 | 7 |
| page | 5.5 | 4.5 |

Short version: the owner is right. Each variant has its own first second, the setup before the hit. From the hit to
the end, about 75-85 % of each intro's running time, all four play the same animation: the same impact frames, the same
hold clock, the same sound words, the same balloon timing and the same exit length. Only smash keeps something of its
own through the hold (the speed-line boil).

## The shared skeleton (what all four do the same)

1. **One timeline shape.** The scene dims at 0.30 s, then a 0.3-1.0 s setup, ONE title hit, a hold, and an exit of
   about 0.4 s. In the 4.5 s videos the exits start between 4.30 and 4.40 s in all four, and all four are back on the
   map by about 4.73 s (cut-in/drop/smash/page `-4.5.webm`, 4.30-4.75). No variant has two peaks, a slow build after
   the hit, a quiet beat, or a closing sting. They all run at the same loudness.
2. **The same hit package.** The setup differs, but the impact plays the same frame family every time: a spiky
   starburst, a halftone glow with a blue/white star, then a cloud of white puffs with spark ticks.
   - cut-in-4.5 1.20-1.40 (star + halftone) and 1.27-1.40 (puffs);
   - drop-4.5 1.07-1.15 (white star + halftone) and 1.18-1.25 (puffs);
   - smash-4.5 1.40-1.53 (blue star + halftone) and 1.60-1.67 (puffs);
   - page-4.5 1.27-1.33 (blue star + halftone) and 1.37-1.43 (puffs).

   drop and page also share the white crack/splinter frame (drop-4.5 0.80-0.95, page-4.5 1.17-1.23). Only the place
   and the opening frame change: a ring on the name (cut-in), a dust ring (drop), an ink splat on the figure (smash),
   the gutter (page).
3. **The same hold clock.** The beats come from one shared schedule. With the hit at a different time in each variant,
   they still land at nearly the same video times. The activity spikes in the 4.5 s hold:
   - cut-in 2.8-3.0 and 3.8-4.0;
   - drop 2.8-3.0 and 3.9-4.0;
   - smash 2.9-3.0 and 3.9-4.0;
   - page 2.9-3.0 and 3.9.

   The nopose videos (no rumble words) spike at the same places, so these are the beat kicks themselves. Every beat
   does the same thing: a small shake, the name re-stamps, and the plate hops. Between beats each variant has a slow,
   linear push/drift (the hold difference image moves the figure's outline by a few px in all four).
4. **The same sound-word behaviour.** HRROMM!/KRROMM! use the same lettering, the same cream colour and the same entry
   (a faint ghost, then solid). They alternate between two spots on the same schedule: the first right after the hit,
   the next on every other beat. Examples: cut-in-4.5 1.43-2.4, drop-4.5 1.40-3.0, smash-4.5 1.73-3.4, page-4.5
   1.53-2.6. The words never interact with anything (no shake on landing, no reaction from the figure, no relation to
   the variant's motion). Only smash adds its own word (the growl in the bar).
5. **The same balloon timing.** The balloon arrives about 0.3-0.5 s after the hit and is lettered word by word at the
   same rate:
   - cut-in-4.5 1.40-2.2 and smash-4.5 1.73-2.3 are the same pop and type-on;
   - page uses a caption card at the same moment (page-4.5 1.53-2.3);
   - drop's balloon falls in already lettered (drop-4.5 1.60-1.67). It is the only real difference.

   In every exit the balloon fades first (all four `-4.5`, 4.30-4.45).
6. **The same cast and finish.** In every variant the same figure (same ink outline and accent offset) stands on a
   rayed, halftoned panel in the character's colour, with the yellow ribbon and the black plate. Three of the four
   settle into the same reading: a big figure on one side, the balloon near the head, the ribbon low. Compare the
   finished frames at 3.0 s in cut-in-4.5, smash-4.5 and page-4.5: once the motion stops, they could be one layout with
   the ribbon tilted.
7. **Length only stretches the hold.** 3.0 s and 8.0 s change how long the shared hold idles. The structure does not
   change. At 8.0 s every variant is the same "beat, nothing, beat" loop for several seconds (see the defects).

## Per variant

### cut-in: quality 6.5, distinct 4
What is its own:
- the band wipes in (cut-in-4.5 0.33-0.37);
- the figure slides in from the left (0.37-0.47);
- a full-screen white speed-line flash just before the hit (0.93-1.00); this is the variant's best moment;
- a target-ring impact sitting on the name (1.07-1.33);
- slow ghost-name rows behind the band.

In motion its identity is the slide, and the slide lasts about 100 ms. After 1.4 s it is the shared hold, and nothing in
it is lateral or "cut-in" like. It is the template the others are measured against, so it reads as the default, not as
a choice. Quality is fine: clean, readable, a strong flash. It is let down by a lull before the hit (defect D4) and an
idle hold at 8.0 s (D2).

### drop: quality 6, distinct 5.5
What is its own:
- the dark left field with falling streaks;
- the impact comes BEFORE the subject: a crack in empty space (drop-4.5 0.80-0.95), then the figure falls in from the
  top (0.90-1.07); a nice inversion;
- the name cascades letter by letter down a vertical spine (1.00-1.33);
- the balloon falls in already lettered (1.60-1.67);
- the exit drops the pieces downwards (4.30-4.73).

This entrance is the most changed relative to cut-in. But the vertical "weight" idea ends at the landing. From 1.4 s
the hold is the shared clock with words and kicks, and the falling streaks are the only motion of its own. The rotated
name costs legibility (D9).

### smash: quality 6.5, distinct 7
What is its own:
- a real two-act structure: a cut to black and a letterbox slit on the eyes, with a slow pan and push (smash-4.5
  0.33-1.27);
- a gleam (1.0-1.07);
- a camera smash-zoom out through full-screen speed lines (1.27-1.33);
- the only hold with continuous motion of its own: the speed-line boil keeps activity at 5-9 between beats, where the
  others sit at about 1-2;
- an exit that closes the shutter to a line and fades (4.53-4.70).

This is the one variant whose camera and rhythm differ, not just the layout. Its weaknesses:
- the build is a 0.9 s near-still (activity 1.2-2.3 from 0.4 to 1.0 s);
- the growl word is too small to read (D8);
- the hit buries the face at the moment of the reveal (D7);
- after the zoom it settles into the same splash, ribbon, balloon and beat package as cut-in (compare smash-4.5 at 3.0
  with cut-in-4.5 at 3.0).

### page: quality 5.5, distinct 4.5
What is its own:
- the panels land one after another (page-4.5 0.37-0.80);
- a duotone close-up panel;
- the hit sits in the gutter (1.13-1.43);
- a caption card with a wipe reveal instead of a balloon (1.53-2.3).

But the page is assembled and then frozen. Time is not used the way a comic page uses it (the eye guided panel by panel,
content arriving in reading order). The impact in the gutter belongs to no panel's content. The bottom-left panel stands
empty for 0.75 s (D5), and the caption reveal breaks the reading order (D6). Its hold is the stillest of the four (D1).
It differs mostly by layout, which is exactly the owner's complaint.

## Defects (video + timestamp)

| # | variant | what | where |
|---|---|---|---|
| D1 | page | **Dead hold.** After the last rumble word leaves at about 3.5 s, the screen is effectively a still for about 4 s; between beats the activity is 0.6-1.0, below the map's own noise. At 4.5 s the hold is also the stillest of the four. | page-8.0 3.5-7.75; page-4.5 2.4-4.3 |
| D2 | cut-in, drop | **Idle hold at 8 s** after the words run out: only beat kicks every about 1.1 s. | cut-in-8.0 5.5-7.75; drop-8.0 is better (3 words) but the same pattern |
| D3 | all | **Nopose holds are empty.** Without the pose there are no rumble words, so from balloon-done to exit there is only the shared kick. Smash survives on its boil. | cut-in/drop/page `-nopose-4.5` 1.8-4.3; all `-long-name-nopose-4.5` 2.0-4.3 |
| D4 | cut-in | **Lull before the hit.** The figure is in place at 0.47 s; the flash comes at 0.93 s. Activity is 1.6 in between; the "give back" anticipation cannot be seen at table size. | cut-in-4.5 0.50-0.90 |
| D5 | page | **Empty panel.** The bottom-left panel lands dark and empty and waits for the caption card. It reads as missing content. | page-4.5 0.80-1.53; page-3.0 0.7-1.4 |
| D6 | page | **Caption reveal breaks reading order.** The cover wipes left to right across all lines at once, so the start of line 3 ("PLANECIE.") is readable before line 1 is finished; with the long quote a column of word stubs shows first ("ŻA / PLA / JE / STA / PRZ / NAC"). | page-4.5 1.73-2.2; page-long-name-nopose-4.5 1.6 |
| D7 | smash | **The hit covers the reveal.** The first full view of the character is covered by the halftone and star over the head and chest, then by puffs over the face; with the long name, by puffs over the name. | smash-4.5 1.40-1.67; smash-3.0 1.2-1.5; smash-long-name-nopose-4.5 1.6 |
| D8 | smash | **Growl word illegible.** "GRRRMM!" in the lower bar is about 50 px tall at 1080p and fades in faint; at table distance it is a smudge, so the build's sound idea does not read. | smash-4.5 0.70-1.25 |
| D9 | drop | **Rotated name.** The most important text in the intro is read top to bottom. With "THADDEUS GRAYSON-MORTIMER NIEZŁOMNY" the letters are small and the plate is a sliver beside it. | drop-4.5 1.33-4.3; drop-long-name-nopose-4.5 1.4-4.4 |
| D10 | smash | **Word collision at 8 s.** KRRROMM! sits on the ribbon's top edge, touching the figure's leg. | smash-8.0 about 5.5-7.5 |
| D11 | drop | **Exit clip.** As the figure panel falls, the figure is cut by a hard horizontal edge, with the map showing above it for 2-3 frames. Minor, but it reads as a mask glitch. | drop-4.5 4.63-4.70 |
| D12 | cut-in | **Ring over the name.** The target-ring impact sits on the name just as it lands, so the name reads as "MNI-MA" inside the ring for about 250 ms. Kept on purpose in v2; noted because in motion the name's first reading is behind the effect. | cut-in-4.5 1.07-1.33 |
| D13 | all | **Exits are one length and shape.** About 0.4 s: the balloon fades first, then the composition leaves. Smash's shutter is the only exit with its own idea. | all `-4.5`, 4.30-4.73 |

Not defects, checked: the Polish quote renders correctly ("MYŚL, MARK! PRZETRWASZ…"; it only looks like a slash in
thumbnails). Long names fit in every variant. Smash's short black frame at its exit (4.57-4.60) is intentional and
reads as a shutter.

## What would make each variant its own thing (problems to solve, not designs)

Shared, before any single variant:
- The variants share one engine from the hit onwards: the impact family, the beat clock, the sound-word behaviour, the
  balloon timing and the exit length. As long as all of that is common, the owner will see "the same animation,
  rearranged", whatever the setup does.
- The problem: decide which of these belong to the variant rather than the house: where the peak sits and how many there
  are, what the hold does between beats, how the text arrives, how it leaves. At least the rhythm and the hold must
  differ, not only the first second.
- A related problem is the length setting. A longer intro currently means a longer idle. It should mean more of the
  variant's own story, or a hold that does something different over time.

**cut-in.** Its only owned idea, lateral motion, is spent in about 100 ms. Problem: what does a cut-in do over time that
the others cannot (in the build, the hold and the exit), so that it is chosen and not just the default? Also, the 0.4 s
lull before the hit must carry the build.

**drop.** The weight and gravity idea stops at the landing. Problem: make that physical logic continue through the hold
and the exit, so the variant feels heavy throughout, not only in its first 0.3 s. A second problem is getting the name
read at a glance even though the layout puts it on a vertical edge.

**smash.** This is the closest to its own thing. Problems:
- the quiet 0.9 s build (eyes plus a tiny growl) has to escalate visibly and audibly at table size;
- the hit must not hide the face at the reveal it exists to show;
- after the zoom it lands in the house splash; what keeps the "anime eye-catch" character alive in the hold and the
  exit, beyond the boiling lines?

**page.** A comic page is defined by reading order and panel-to-panel time, and this one assembles and then freezes.
Problems:
- use time to lead the eye through the panels;
- make the content arrive in reading order (no empty panel waiting, no text revealed by columns);
- make the hit belong to a panel's content rather than a gutter;
- give the hold something only a page can do. As it stands it is the variant most "different by layout only".
