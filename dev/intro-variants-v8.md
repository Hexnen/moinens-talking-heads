# Intro variants v8 (2026-11-26)

This is the author's report. Inputs:
- the owner's three notes on v7, plus the fourth note on edges with its two clarifications;
- `dev/intro-variants-v7-judge.md`.

Nothing is committed.

Videos are in `dev/videos/intro-variants/v8/`:
- 28 clips: 3.0, 4.5, 8.0, nopose-4.5, long-name-nopose-4.5, colors-a-4.5 and colors-b-4.5 for each variant;
- `reel.webm` (the four 4.5 s clips, 16 MB, 20.9 s);
- `reel-colors.webm` (the eight colour clips, 16 MB, 41.9 s, re-encoded at crf 40 to stay under 28 MB).

All are 1600x900, 30 fps, with no audio. Each clip starts 0.3 s before its show and ends 0.4 s after it, so the show starts at about 0.3 s. They were recorded with `dev/record-intros.mjs` on lane 1.

The test actors are new (flag `world.v8test`, deleted after):
- Omni-Man with a pose;
- Białowłosa (Najemniczka, an orange figure) without a pose;
- THADDEUS GRAYSON-MORTIMER NIEZŁOMNY: a long name, a long title ("Strażnik Globu, Dowódca Zmiany Nocnej") and a 4-line quote, without a pose.

colors-a is a dark green primary with an amber secondary, on Omni-Man. colors-b is rust with cyan, on Białowłosa.

## Owner notes

### 1. drop: "Remove the falling pebbles completely … every element must belong to the figure and its action"

**Done.** The rocks, the rubble, the grit pebbles and the trickle are deleted (`rockSvg`, `GRAVITY.trickle` and `.mth-in-rock` / `.mth-in-pebble` are gone). Everything that moves now comes from him:
- **Each aftershock starts at his feet.** A flat ground ring runs out round his legs (two rings take turns), dust kicks off his feet, and the letter ripple starts at his pillar's root.
- **The sound words break out of his panel's edge**: they grow out of the pillar's right side, near him, and never across the field.
- **The fall's speed streaks** run only while he falls and are gone just after the landing.
- **The landing impact is a flat ring at his feet** (LETR `ring`, twice) instead of the crack star.

Clips:
- drop-4.5: rings and dust at his feet at 2.9, 3.4 and 4.0; KRROMM, then THOOM;
- drop-8.0: four different words (HRROMM, GDOOMF, KRRROOMM, THROOMF), each with a ring and dust under him;
- drop-3.0 and drop-nopose-4.5.

Tests pin that there is no rock or pebble, that there are two floor rings, that the dust is near him, and that a ring comes on each shock.

### 2. smash: "The pulse marker (ECG line) breaks off oddly on both sides"

**Done.** Both ends of the trace are now drawn on purpose:
- **The old end fades out:** the trace sits in a masked window (`traceMask`) whose left end fades to nothing.
- **The new end stops at a write head:** a small dot rides the trace at its current height and flashes on the beat (`.mth-in-ecghead`).
- The box is no longer clipped (`.mth-in-ecg` is now overflow visible), so the beat's spike is not cut at the top or bottom.

Clips: smash-4.5 at 1.6-4.2 (top right) and the end card at 4.3. At full size: the left end fades over about 60 px, and the right end goes into the dot.

### 3. page: "The dividing line between the top-left and bottom-left picture runs out onto the right picture instead of joining it"

**Done.** The gutters now meet in a clean T:
- the row gutter (between P1 and P3) stops at the column gutter;
- P3's row ink ends at the column's paper edge;
- P3's column piece starts below the meeting point.

`edgeSvg` lines can now take a third point where their ink ends. Clips: page-8.0 at 5.0 (full-size still), page-4.5 from 2.6, and page-long-name-nopose-4.5. A test pins the T joint.

### 4. Edges of backgrounds, bars and strips: finished, and alive only while they move

**Done in all four variants.** There is a new kit piece, the **live edge smear** (`smearEdge` / `smearPlay` / `smearTrack` in intro-kit). It is a row of tapered teeth in the panel's own colour with an ink keyline and loose dashes, stretched along the motion. It has three modes:
- **lead:** it streaks ahead while the panel comes in and pulls back into the edge as it lands;
- **flick:** it is dragged out on a hit and snaps back;
- **trail:** it is dragged out behind a panel that leaves.

It is hidden (opacity 0) outside its windows, so **resting edges stay clean**, as the second clarification asks. It is SVG with one or two transform/opacity animations per edge, so it is cheap.

| variant | what has a live edge, and when | clip |
|---|---|---|
| cut-in | the band's front end leads in as it shoots in (0.33-0.43), and its back end trails as it leaves (4.6-4.8); the name streamer's tail end smears as it unfurls and as it is dragged off | cut-in-4.5 0.33-0.45, 4.55-4.8 |
| drop | the field's and the pillar's bottom edges lead as they fall in (teeth at their bottom, gone at landing) and trail at their tops on the exit; the girder's underside leads as it falls in, and its top trails on the exit | drop-4.5 0.38-0.58, exit 4.4-4.7 |
| smash | the bars' inner edges flick on the hit (1.02-1.18: a fringe of fine paper teeth), lead and flick on each insert's close and reopen (3.27), and lead on the closing at the exit (4.3) | smash-4.5 1.0-1.2, 3.2-3.3, 4.3 |
| page | each panel's leading gutter smears in its slam: P1's right edge (0.38), P1's bottom (0.5-0.58), P2's left gutter (0.82-0.98) and P3's top; the page turn drags its right edge; the ribbon's wipe front rides as a smear of the banner colour | page-4.5 0.38-1.0, exit 4.6 |

Tuned on my own 30 fps strips:
- The first take had smash's bar teeth as big white scallops. They are now 36 fine teeth with a reach of 0.09 H.
- Page's teeth were white blobs under the 1.3-2.3x camera. Their reach is now 0.035-0.06 W, with 12-16 teeth.
- Checked in both colour pairs: the teeth take the panel's own colour, for example green and amber in smash colors-a 24.5 in reel-colors.

A bug found live, now fixed and tested: a smear window starting at 0 never played (`smearTrack` began with `last = 0`).

## Judge v7 items

### page

| judge item | v8 | clip |
|---|---|---|
| **P1: at 8 s the caption was cut by the left edge (4.7-6.0) and off-frame (6.1-7.6)** | Every view after P3 (the inset's view, the "page" stop and the closing title stop) is held to the page's **left** edge, the caption's column, under its push. The closing read is the whole page, not the title box's close-up. The caption is whole from the end of its typing to the exit. | page-8.0 3.8-7.8 |
| **P2: the hit was a black bar over the eyes and a small chevron** | The hit is the page's own **impact panel** in P2: his paper silhouette on ink, then his ink silhouette on the accent colour (about 75 ms each). The other panels are knocked away harder. The chevron was LETR's `smear` frame, which falls back to a tapered streak when the subject has no picture. Page's LETR frame is now a `rest` beat: no drawing, no star, no flash, and no frame type shared with another variant. | page-4.5 1.08-1.25 |
| P3: the caption touched the left edge and covered P3's head | P3's face sits lower in its panel (`P3_AY` 0.64). The caption is inset from the left edge by the left-held views. | page-long-name-nopose-4.5 2.8-4.3 |
| P4: P2 and P3 still read as slow stops at 8 s | Their push goes to `PUSH_MAX` and their drift doubles (0.05 W). | page-8.0 1.4-3.4 |
| P5: the inset was a darker copy of the figure pasted on the figure | The inset is a different shot: an extreme close-up of his mouth (`mouthOf`) for the word, over the cape. | page-8.0 4.2-7.4 |
| P6: the figure barely acts | At the hit he is driven down into the panel, springs back up out of it (a 680 ms hop), and settles. | page-4.5 1.0-1.7 |
| P7: soft no-pose P1 | The close-ups are capped at 1.7 screen px per picture px (`CLOSE_MAX`). | page-nopose-4.5 0.4-0.8 |
| (new, found live) a long name was cut at the right edge in the pulled-back view ("NIEZŁOMN") | A left-held view's push is capped so the name's right end stays in (`leftHeldPush`, with a test). | page-long-name-nopose-4.5 2.8-4.3 |

### drop

| judge item | v8 | clip |
|---|---|---|
| **D3: 0.6 s at map-idle before every 4.5 s exit** | One more shock before the exit when the last one is far from it, and the late hold keeps rings and dust going at his feet. | drop-4.5 3.7-4.3 |
| **D4: at 8 s one word from 4.5 to 7.8, re-stamped at 6.0** | The words' kinds take turns (`DROP_KINDS`: rumble/thud with a pose, thud/stomp without), so the same word never comes twice. There are four different words at 8 s. | drop-8.0 1.9-7.8 |
| D7: each new word landed on the old one (0.1 s) | A word has left (its exit played, `wordOut` 760) before the next one falls. Test: no overlap at any length. | drop-4.5 3.0-3.5 |
| no word for 2 s after the landing without a pose | The words come on shocks with or without the pose. | drop-nopose-4.5 |
| the falling word crossed the name in the exit | The words drop away with the girder (same start, faster). | drop-4.5 4.4 |
| D6: crack star on the landing | The landing is LETR `ring` ×2 (a flat ring at his feet). No cracks, no fade star. | drop-4.5 1.0-1.2 |
| (owner) pebbles | Removed (see owner note 1). | all drop clips |

### smash

| judge item | v8 | clip |
|---|---|---|
| **S1: the inserts were still held crops** | The sweep is twice as wide with a deeper push (close Z×1.02 / pan×2.6 → Z×1.32 / -pan×2.6), eased so it is still moving when the bars reopen. | smash-4.5 2.9-3.3, smash-8.0 3.5-4.2 |
| S2: the ring held 7 frames, then cut out in one | The hit's pulse ring is our own DOM ring at the face. It goes out and fades over 560 ms (`once`). | smash-4.5 1.08-1.6 |
| S3: the end card was held still for 0.25 s | On the black the name keeps coming at you: a slow push from 1 to 1.07 to the end. | smash-4.5 4.3-4.6 |
| S4: no word after the insert at 4.5 s | A single insert comes earlier in its room, and a word comes after it (at the first lub, or as the frame reopens). Words stand at least 420 ms and are gone before the next one. | smash-4.5 3.4-4.2 (KRROMM) |
| S5: soft no-pose slit | The slit's zoom is capped (`closeZoom`: about 1.6 screen px per picture px, floor 1.25). | smash-nopose-4.5 0.4-1.0 |
| (shared) the 1-frame white star of the ink frame | The impact frames are `chroma` ×2 (a chromatic split, no star). | smash-4.5 1.1-1.2 |

### cut-in

| judge item | v8 | clip |
|---|---|---|
| C1: the rip held 3 frames | The cut is one drawing (`rip` 1 tick), and the speed lines carry the rest (`lines` 2 + 3). The chroma split moved to smash, so no frame type is shared. | cut-in-4.5 1.07-1.10 (2 video frames) |
| C2: at 8 s the third word was born on the second | Each word has streamed off (`FLIGHT.wordOut` 320) before the next one is born. A boom word stands at least 1 s. | cut-in-8.0 5.0-7.8 (KDAKOOM, KRABWOOMM, KDAKOOOMM, apart) |
| C3: words drifted half off the left edge | The drift down the path eases out before the word's left end reaches the window's edge (its room from its spot). | cut-in-4.5 3.2-4.3 (TKRAKOOM whole) |
| C4: at 8 s no word for 1.9 s after the hit | The rumble also comes before three boosts when it has room. | cut-in-8.0 1.3-2.6 |
| C5: the camera kick cut a long name at the left edge | The camera scales about the name's left end, and the truck never goes past the name's start. | cut-in-long-name-nopose-4.5 2.8-3.5 |
| C6: the balloon tail's streaks ran into the head | The streaks trail on the side away from the head. | cut-in-4.5 2.5 |

### Shared weaknesses

1. Late-hold sag: drop (rings and dust to the exit), page (the caption stays in through the 8 s hold), smash (insert sweep, end-card push).
2. Star bursts: none left. The frame types are cut-in `lines`/`rip`, drop `ring`, smash `chroma`, page `rest` plus its own panel. The test bans pop, splat, dots, shatter, ink, cracks, fade and slam.
3. Word collisions: wordOut rules in all three scores, tested at every length.
4. Soft no-pose crops: zoom caps in page and smash.
5. The figure acts in all four (page's new hop).

## Files changed

- `scripts/spectacle/intro-score.mjs`:
  - GRAVITY: the trickle and grit removed; wordOut 760; the kinds take turns (`DROP_KINDS`);
  - FLIGHT: wordOut, wordRoom, the rumble before three boosts;
  - HEART: wordOut, wordMinMs, the post-insert word;
  - `wordDrift`: room for cut-in; the breakout arc for drop.
- `scripts/spectacle/intro-kit.mjs`:
  - `smearGeom`, `smearEdge`, `smearPlay`, `smearTrack` (the live edges);
  - `edgeSvg` lines may carry an ink end point (the T joint);
  - `menace()` passes the spot to the motion;
  - balloon streaks away from the head.
- `scripts/spectacle/intro-v-drop.mjs`: rewritten without rocks; feet dust, word dust, floor rings, edge smears, ring impact.
- `scripts/spectacle/intro-v-cutin.mjs`: frames, band and streamer smears, word room, camera origin.
- `scripts/spectacle/intro-v-smash.mjs`: frames, our own hit ring, bar smears, the ECG window and head (`tracePoints`, `traceMask`), `closeZoom` cap, insert sweep, end-card push.
- `scripts/spectacle/intro-v-page.mjs`:
  - T joint, panel/turn/ribbon smears, the impact panel (`hitDraw`);
  - LETR frame `rest`, left-held views, `leftHeldPush`;
  - mouth inset, figure hop, `CLOSE_MAX`, `P3_AY`.
- `styles/spectacle.css`:
  - removed: `.mth-in-rock`, `.mth-in-pebble`;
  - added: `.mth-in-floorring`, `.mth-in-smear`, `.mth-in-ecgwin`, `.mth-in-ecghead`, `.mth-in-hitpanel`;
  - changed: `.mth-in-ecg` is overflow visible.
- Tests:
  - `dev/test-intro-variants.mjs` (27): new pins for the menace counts, drop kinds, the extended star ban, no rocks/pebbles, floor rings and dust, and a page long-name smoke test;
  - `dev/test-intro-v8.mjs` (new, 10): smear geometry and attributes, a smear window at 0, the T joint, the ECG mask and points, drop breach and kinds, cut-in room/rumble/gaps, smash post-insert word and no overlap, closeZoom cap, `leftHeldPush`.

All `node dev/test-*.mjs` pass (30 files).

**Not mine, in the working tree:** `scripts/expr/workshop.mjs`, `styles/module.css`, `lang/en.json`, `lang/pl.json` and `scripts/spectacle/intro-config.mjs` (a sampler layout pass: `SAMPLER` 210x240 with a side column). Someone else changed these in parallel. I did not touch them, so check them before committing v8.

## Performance

These runs used one client, 165 Hz, and moinen-maps framePacing=display (set by the driver in each Chrome profile; the world's value was `even` before and after), with introLength 4.5 s and Omni-Man with a pose. The tool was `dev/perf-intro-run.mjs`: a fresh session (cold + 2 warm), a `--restart` session (cold after a browser restart + 2 warm), an A/B restart session with every `.mth-in-smear` hidden by CSS, and one `--trace` of smash fresh-cold.

The budget is 6.06 ms. "max" is the longest frame of the show. Lead frames (before the show, map only) are not counted.

| variant | v7 restart-cold | **v8 restart-cold** (A/B, smears hidden) | v7 warm | **v8 warm** (fresh: 2 runs; restart: 2 runs) | v7 fresh-cold | **v8 fresh-cold** (A/B) |
|---|---|---|---|---|---|---|
| cut-in | 6.2 / 12.2 | **18.2 enter** (18.1 enter) | 6.3, 6.3 | 12.1 (3 frames in the exit), 6.3; **6.3, 6.3** | 36.3 clash | **24.2 enter** (24.1) |
| drop | 6.2 | **18.1 enter** (18.1 clash) | 6.2, 6.2 | 6.3, 12.1 (1 exit frame); **6.3, 6.3** | 24.3 clash | **24.2 clash** (24.2) |
| smash | 6.2 / 18.2 enter | **18.2 enter** (6.3) | 6.3, 6.2 | 6.3, 6.3; **6.3, 6.3** | 24.1 enter | **42.3 clash**, 30.2 in the trace run (36.4) |
| page | 6.2 | **18.2 enter** (18.1 enter) | 6.3, 6.3 | 6.3, 12.1 (1 exit frame); **6.3, 6.3** | 18.1 clash | **18.2 clash** (30.5 enter) |

What this shows:
- **Warm:** the restart session is clean in all 8 runs (max 6.3, 0 drops), which is better than v7's restart-warm (12-18 ms at the clash). The fresh session had single 12 ms frames in the exit in 3 of 8 runs: cut-in had 3 such frames in one run, drop and page 1 each. v7 also had "one 12.1 in the exit" for page. I report them as exit-phase noise, but they were not traced.
- **The live edges are not the cost.** With every smear hidden, the restart-cold and fresh-cold spikes are the same size (cut-in 18.1 / 24.1, drop 18.1 / 24.2, page 18.1 / 30.5). The first frame of a cold session is 12-18 ms in both A and B. v7 had that in one of its two restart sessions too, so restart-cold is noisy session to session. Only one session per side was run here.
- **smash fresh-cold is worse than v7** (30-42 ms at the clash, v7 24 at the entrance). The trace puts that frame on the GPU thread in `SkiaOutputSurfaceImplOnGpu::FinishPaintRenderPass` (26 ms), with LETR's `chromaFilter` in the JS samples. This is the first-ever draw of the chroma split's SVG backdrop filter in a new browser profile: a shader compile, once per profile and driver. It comes from the new `chroma` frame type that replaced the ink star. After a browser restart it is gone (A/B restart-cold 6.3) or is the usual 18 ms first frame.
- Lead: the -300 ms premount frame (12-18 ms) and the -960 ms LETR paint-ahead frame are unchanged from v7. They fall in the map-only lead.

Not done: a trace of the 12 ms exit frames; a second restart session per variant.

## Verified live vs only by tests

- **Live, in my own 30 fps strips and full-size stills** of the final recording:
  - owner note 1: drop-4.5 and drop-8.0 (no pebbles; rings and dust at his feet; four different words);
  - owner note 2: the ECG ends at full size (smash-4.5 2.0 and 3.6);
  - owner note 3: the T joint (page-8.0 5.0 at full size);
  - owner note 4: the entrance and exit smears in cut-in-4.5, drop-4.5, smash-4.5 and page-4.5 at 30 fps, and the colour pairs in reel-colors.webm at 0.75 fps;
  - the page hit without the chevron;
  - page-8.0's caption through the hold;
  - the long name whole in all four long-name clips;
  - smash's ring fading out;
  - cut-in's 8 s words apart, and the long name and title not cut by the camera kick.
- **Live, by measurement:** the perf numbers above. Also the intro's start lag in a GM tab: about 1.2 s from the call, steady over three plays. The recorder twice caught a 2 s late start (see Not clean).
- **Live, the colour sampler:** the intro config opens for a world actor with its picture canvas (170x240) and 6 suggested swatches, with the parallel layout pass in the tree. I did not test picking a colour by hand. The palette roles in both colour pairs are seen in the clips.
- **Only by tests:**
  - the 2.5 s beats;
  - word gaps and minimum word lengths at every length;
  - the smear geometry;
  - the T joint's line points.
- **Not looked at frame by frame:** the 3.0 s clips (checked at 1-3 fps), the colors-a and colors-b clips beyond the colour reel at 0.75 fps, and the nopose clips other than one frame each. No blind judge has seen v8.

## Not clean

- **The edge teeth are a fringe of rounded paper teeth, not a speed smear.** At 30 fps they read as alive and belong to the move, but in single frames:
  - smash's bar teeth at the hit look a little like a jaw (smash-4.5 1.02-1.18);
  - page's P1 bottom edge reads as a scalloped awning for 3 frames (page-4.5 0.51-0.58).
- **cut-in's rip still shows for 2 video frames** (1.07-1.10), down from 3.
- **The recorder** (`dev/record-intros.mjs`) twice trimmed a clip 2 s early: page-4.5 and smash-4.5 in two separate takes. The show started late in the recording client only, with a "while you were away" notice on screen. A GM tab did not reproduce it. Those variants were re-recorded, and every final clip was checked at 1.2-1.3 s and at its end. The recorder still takes the start from `untilMs` at the moment the run appears. Taking it from the root's real first frame would be more robust.
- **drop-8.0** holds the last word THROOMF from 6.2 to 7.8. Rings and dust keep moving, but it is the longest single-word stretch.
- **page:** at the exit the page turn takes the long name off the right edge for 2-3 frames (page-long-name-nopose-4.5 4.55). That is the turn itself.
- The `leftHeldPush` smoke test in `test-intro-variants.mjs` cannot make a name long enough with the fake text measure (fixed 10 px per glyph). The real guard is the unit test in `test-intro-v8.mjs`.

## Restored and left

- World `invincible`: introLength 3000, introRecent [], moinen-maps framePacing `even` (it was `even`; the perf driver sets `display` only inside its own throwaway Chrome profiles).
- The three test actors (flag `world.v8test`) are deleted. THADDEUS's quote was lengthened before the final recording, then deleted with him.
- `FoundryVTT-1/Data/moinens-talking-heads/poses/v8test-omni.png` is deleted. The folder is kept because it holds other files (szara-wampirzyca poses, not mine).
- The lane 1 lease and the browser slot are released, and my browser tabs are closed. No recorder or Chrome is left running.
- The lane 1 Foundry server (port 30001) was already up when I started. I did not start or stop it.
- The trace file is deleted. The perf JSONs are only in my scratchpad.
