# Intro variant "press": Off the press / Spod prasy (2026-11-27)

The owner asked «uniwersum mi zrób»: a variant with the quality and style of the comic-book-in-motion films (halftone, print
misregistration, impact frames, captions and sound words that feel printed, animation on twos). This is our own design in
that spirit: no assets, screens, names or logos of any film. Id `press`; label en "Off the press", pl "Spod prasy".

Nothing is committed; the orchestrator commits.

## Concept: REGISTRATION

The intro is a sheet coming off a printing press.

- **The sheet feeds in** from the right in one smooth stroke (the roller), its leading edge smeared while it travels.
- **Everything on it is printed in separated plates** that arrive out of register: a light plate (the picked secondary, else
  a process yellow), a cool plate (a cyan, or a warm plate when the secondary is cool) and the ink key.
  - The plates appear one drawing after another (light, cool, key) and step toward each other **on twos** (12 drawings a
    second), with one drawing pulled back out (the anticipation), then **snap into register on the hit**.
  - The figure has two plate copies (the figure multiplied by the plate ink with that plate's dot screen) behind the key.
  - The name is a paper key with a thin ink ring over two coloured copies.
- **The hit:** the shared impact frames (slam, the figure's shadow frame, lines) land on the snap. The name and the figure
  are squashed and held through the hit-stop; the camera snaps level.
- **Out of register = out of focus:** the field's cool-plate dots are printed off register for good (its depth), the name
  rests a hair off register (a printed masthead), and the figure is sharp.
- **The hold** is one smooth camera move over the sheet (a slow roll and push), with the field and the name in parallax
  against the figure: the camera on ones, the characters on twos.
- **Re-strikes:** at most one every 2.4 s (none at 3 s, one at 4.5 s, two at 8 s). The colour plates kick out of register
  for three drawings and snap back, the stage kicks with them, and a slap word lands.
- **The epithet** is a narration caption box (light-plate ink, ink keyline, the cool plate printed off register under it),
  stamped on after the hit in two drawings. **The balloon** is printed in on twos (three drawings).
- **The exit** is faster than the entrance: the plates fly apart on twos while the sheet feeds on out to the left, its
  trailing edge smeared, and the veil fades.

### Layout

The figure stands on the left. The NAME is a masthead in the upper right, rising slightly, with the caption above it. The
balloon sits under the name, its tail to the mouth. Sound words go in the lower right. The light comes from the upper right:
the sheet's halftone is graded by dot size from the light, with ink hatching in the far shadow corner.

### How it differs from the other variants

- **Camera:** none of the other variants rolls. Here the camera is rolled about 1.6° while the plates come in, snaps level
  on the hit, then makes one slow roll, push and drift in the hold, with two parallax planes (the field and the name with
  the balloon) moving against the figure.
- **Motion:**
  - The build is a stepped convergence on twos, with no eased entrance of the figure or the name.
  - The accents are registration kicks.
  - The exit is plates flying apart while the sheet feeds on through.
  - cut-in dashes; drop falls; smash beats; page reads; collage cuts in hard steps; super dollies through depth planes.
- **Layout:**
  - No band, letterbox, page grid or diagonal split: a flat printed sheet, full bleed.
  - The name is a masthead in the UPPER right; collage stacks it right and super puts it on a card lower right. The
    balloon sits under the name.
- **Material:** a printed field in the own colour.
  - The dots are graded by size from the light, at a 15° screen.
  - The cool plate's dots are offset (75° screen) in the far half.
  - Ink hatching in the shadow corner.
- **Word look:** in `drop`, hold `wobble`, out `rise`. No other variant uses this set. The words are paper, light plate and
  cool plate.

## What makes it premium (and what I checked in the renders)

- One idea carries everything: misregistration is the motion, the depth cue and the accent. Nothing is decoration added
  on top of it.
- **The build reads as printing.** In the contact sheets, the first visible drawings are a flat light-plate silhouette,
  then the cool plate beside it, then the key lands between them. The name's three copies close in on twos with a
  visible pull-back drawing, then snap together exactly on the shared impact.
- **The hold is never still.** The camera keeps moving smoothly. At 4.5 s and 8 s, re-strikes kick the plates for three
  drawings with a slap word.
- **At rest:** the name's plate fringe (light up-left, cool down-right) stays visible around a thin ink ring. The figure is
  sharp.
- **Edges:** the only edge effects are the feed-in and feed-out smears, during transitions only, with no repeating units.
  No pebbles.
- **Colour:**
  - The panel is the character's own colour; the light plate is the picked secondary.
  - The cool plate switches to a warm one when the secondary is cool (colors-b: a cyan light plate over a vermilion
    field gets a yellow second plate).
  - No pink ever: candidates are filtered, and plates pass through `unpink`.

### Iterations

1. **it1:**
   - The figure plates were the picture multiplied by the plate ink. They read as muddy orange and olive ghosts.
   - The field's graded dots (9 rings) showed as hard concentric bands, and the field looked empty.
   - The name was small.
2. **it2:**
   - Flat ink plates with a faint ink dot screen: clean misregistration.
   - 24 rings, stronger dots, a stronger cool-plate offset and stronger hatching.
   - The name's stretch is wider and its scale 1.3.
   - The long-name actor's token name is now set too (the first take showed the short name).
   - Faint arcs were still visible in the field.
3. **it3 (final):** 40 rings, so the grading is smooth. The final 1600×900 clips and the three sizes were recorded on
   this version.

Every take was looked at in motion terms: build contact sheets at 12 fps, strike and exit sheets at 20-24 fps, and stills
at 2.2-2.4 s for every clip kind and size. All looks used a real cut-out pose (a temporary copy of `omni-man_high.png`),
never the lane's placeholder mannequin.

## Clips (`dev/videos/intro-variants/press/`)

- **1600×900:** `press-2.5`, `-3.0`, `-4.5`, `-8.0`, `-nopose-4.5`, `-long-name-nopose-4.5`, `-colors-a-4.5`,
  `-colors-b-4.5`.
- **`reel.webm`:** 3.0, 4.5, 8.0, nopose, long name, colors-a and colors-b, VP9, 24.1 MB.
- **`sizes/`:** the same seven clips at 1920×1080, 1280×720 and 2560×1440 (21 clips). The layout holds at every size; the
  long name "Strażnik Rudy z Ośmioma Mackami" fits on one line.

## Verified live vs by tests

- **Live** (lane 1, headless GM seat via `dev/record-intros.mjs`), all three lengths plus 2.5 s:
  - pose;
  - no pose (a portrait);
  - a long name with a long epithet and a long quote;
  - colors-a and colors-b (the sampler and secondary path through the payload colours);
  - all three required window sizes.
- **Tests:**
  - All 38 `node dev/test-*.mjs` pass.
  - New: `dev/test-intro-press.mjs` covers:
    - the beats against every other variant at 5 lengths;
    - strikes (none at 3 s, one at 4.5 s, two at 8 s, spacing, in the hold);
    - the quote read before the exit;
    - words: at most 4, one at a time, between the hit and the exit, slaps only without the pose;
    - the stepped convergence (one pull-back, lands in register on the hit), strike and apart steps;
    - the composition at 8 window shapes (incl. 4:3, 21:9 and 4K);
    - plate inks for 11 palettes (never pink, apart from each other, the secondary is the light plate, word and impact
      colours, dodging the figure).
  - `test-intro-variants` mounts press for every picture kind and length: no animation clashes, more hold motion when
    longer, rumble rules, layout on screen at 7 sizes, the static version, late joiners.
  - `test-gpu-warm`: press is in the rehearsal set (WARM_VERSION 5).

## First-play perf (lane 1, RTX 3070 Ti, 165 Hz, fresh profile, 4.5 s, the real Omni-Man pose)

`dev/perf-intro-run.mjs --settle 25000`; JSONs in `dev/perf/press/`. The trace file was moved out of the module (139 MB).

| Session | Show max (ms) | Show drops | Lead max, cold (ms) |
|---|---|---|---|
| GM fresh, session a | 6.4 | 0 | 24.2 at -786 |
| GM fresh, session b | 6.3 | 0 | 30.4 at -865, 24.2 at -792 |
| GM fresh, traced | 18.2 at 2720 (hold) | 2 | 24.2 at -653 |
| Player (`--here`) | 6.2 | 0 | 24.2 at -853 |
| Warm runs (all) | 6.2 | 0 | none, or one 12.1 |

- **The show is clean:** max 6.2-6.4 ms with no drops in every untraced run, cold and warm, GM and player.
- **The hold frame in the traced run** is V8 garbage collection: the trace shows `V8.GC_MC_INCREMENTAL` at 12.2 ms. Tracing
  itself adds load, and no untraced run had a hold frame.
- **The 24-30 ms lead frames are not this variant's.**
  - The trace shows a 26 ms `FireIdleCallback` of LETR's figure preparation (`inkPixels` from `warmBase`/`figPix`) on
    this large pose.
  - The same setup gives cut-in a 24.2 cold lead frame and drop 24.3 and 18.2 (`dev/perf/press/gm-baseline`).
  - An A/B test with press's own figure-plate warm switched off still gave 24.3 and 18.2 (`ab-nowarm-1`/`-2`).
  - The v10 perf report measured 12 ms with the Szara pose. The larger Omni-Man cut-out costs LETR more, for every variant.

## Not done / not verified

- **No blind judge** has seen it. The "premium" judgement above is mine, from contact sheets and stills.
- **Lead frames above one vsync** (18-30 ms at about -650 to -870 ms) remain, as for the other variants with this pose. I
  did not change LETR.
- **Not exercised live:**
  - a player seat watching a GM-started show (only `--here`);
  - reduced motion (the static path is covered by the tests only);
  - a late joiner;
  - a window resize during a show;
  - window shapes other than 16:9 (geometry is covered by the tests).
- **Portraits with straight transparent edges** (the "Strażnik Rudy" art) show a hard vertical edge at the portrait frame.
  The same holds in the other variants; I did not change the shared figure bake.
- **The figure plates** are DOM canvases cached per figure canvas and inks, but not marked as kept. destroy() shrinks them
  after every show, and the next show's prepare re-bakes them in an idle slot (two figure-size GPU copies). If the lead is
  too short, the mount bakes them in the premount. The show stayed clean in every run, but this path was not traced
  separately.
- **The reel is 24.1 MB**, close to the 25 MB cap.

## Provisional decisions

- **The label:** en "Off the press", pl "Spod prasy". The id is `press`.
- **Plate inks:**
  - Without a picked secondary: process yellow `#ffd21f` plus a cyan (`#14b4e6`, or `#7fe0ff` when the panel is blue),
    else violet.
  - With a cool secondary: a warm second plate (vermilion, yellow or violet).
- **Re-strike cadence:** first at 1.7 s after the hit, then every 2.4 s, none in the last 0.8 s.
- **Word kinds:** `rumble` with the pose on the hit's release, `slap` on each strike.
- **Impact direction:** 200° (the way the sheet feeds).
- **Composition:** the figure on the left, as in collage and super. The variant differs from them by its upper-right
  masthead, the flat print and the camera. If the owner wants the positions to differ more, the figure could move right
  (one line in `PRESS_LAYOUT`).
- **Lane world cleanup:**
  - The three test actors' intro flags were removed.
  - Szara's pose was put back to its original (`...1yskjn.png`).
  - The long-name actor's name and prototype-token name were set back to "Strażnik Rudy". I did not record the
    prototype-token name before changing it; "Strażnik Rudy" is assumed.
  - `introLength` is back at 3000.
  - The copied pose file was deleted.
  - The server is stopped; the lease and the browser slot are released.

## Files

- `scripts/spectacle/intro-press.mjs` (new, pure): beats, score (strikes, balloon, words), registration steps on twos
  (`convergeSteps`, `strikeSteps`, `apartSteps`), the composition, the plate inks and the word and impact colours.
- `scripts/spectacle/intro-v-press.mjs` (new): the look, with the sheet's painters, the figure plates, `plateKeys` and the
  mount.
- Small insertions into shared files:
  - `intro-variants.mjs`: the id.
  - `look-intro.mjs`: the import and the `VARIANT_LOOKS` entry.
  - `intro-score.mjs`: the `SCORE_BEATS` row and the `scoreOf` branch.
  - `intro-layout.mjs`: the dispatch in `introComposition`, `wordColors` and `impactColors`.
  - `gpu-warm.mjs`: `press` added to `WARM_VARIANTS`, `WARM_VERSION` 4 -> 5.
  - `lang/en.json`, `lang/pl.json`: the label.
  - `styles/spectacle.css`: a block at the end.
- `dev/test-intro-press.mjs` (new). `dev/test-intro-variants.mjs` was not changed for press: its generic checks run on it
  (the `sc.events` fallback).
