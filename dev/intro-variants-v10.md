# Character intros v10: the shared system pass + the drop redesign (2026-11-27)

Brief: the orchestrator's v10 task. Do the shared pass from `dev/intro-critique-impeccable.md` Part A (A1–A7) in the kit,
so it reaches all four variants. Redesign drop as a centred, heavy drop. Remove things rather than add gadgets. Not
committed (the orchestrator commits). HEAD at the start: b51505b.

Recordings: `dev/videos/intro-variants/v10/` (per variant 3.0, 4.5, 8.0, nopose-4.5, colors-a-4.5, colors-b-4.5,
long-name-nopose-4.5, plus `reel.webm`). Iteration-1 scratch clips and contact sheets: `dev/videos/intro-variants/v10-it1/`.

## What changed, mapped to the critique

### A1. The live edge: replaced, not tuned
- `smearEdge` / `smearGeom` (intro-kit) no longer draw teeth, dashes or any repeating unit. Each smear is now one band in
  the edge's own colour, with a gradient that falls to nothing along the motion, plus three thin keyline copies of the
  edge (further out = fainter). This is critique option 1: a smear of the edge itself.
- The `n` and `seed` options are gone from every caller. The edges still play only in transition windows.
- Tests: `test-intro-v8` (the band covers the edge, the keylines are parallel and fainter outward, no `teeth`) and
  `test-intro-v10` (one band and three lines, whatever the edge length).

### A2. The figure: from sticker to character
- **Contact keys** (`contactKeys`): squash at the contact, held through the hit-stop, an overshoot, then a settle. Used
  in all four variants on the figure's own wrapper. Drop's squash is the heaviest (1.14 × 0.84).
- **Hit-stop** (`HITSTOP = 150` ms): every variant's own motion holds still under LETR's flash drawings. The figure's
  arrival and drift, the name, the streamer and the wipe are all held. The kick, the camera jolt and the dust come on
  the release.
- **Light as material** (`figureFx`):
  - a cast shadow baked under the figure, replacing the flat pink duplicate;
  - a misregistered accent ghost that exists only on the hit frames (print misregistration);
  - one sheen sweep clipped to the figure's alpha at the hit.
- **The keyline** is thinner and ink-coloured (`figureCanvas`, cache key `v10|…`).
- Removed: cut-in's ghost-name rows, cut-in's fx fling, smash's halo ring and gleam.

### A3. Effects vocabulary: the pictograms retired, one impact grammar
- **One grammar** (`IMPACT` in intro-kit) for all four variants:
  - LETR's black-and-white slam;
  - the SHADOW frame (the struck figure inked on a paper silhouette, on a two-colour star);
  - speed lines, held for 4 ticks.
- Each variant keeps only its blow direction (`impactAlong`): cut-in −13°, drop 90°, page 0°, smash radial. LETR's own
  hit-stop, punch and figures are off (`hitSpec`); the intro owns the hit-stop.
- **The subject is the figure.** `standIn` is a hidden ≤256 px canvas of the pose at its rest box, made in `prepare` and
  reused at the mount, so the ahead-of-time key still matches. With no cut-out, the anchor box is used.
- **No residue frame.** In iteration 1, LETR's `fade` (residue) frame threw white puffs and specks around the contact.
  On the panel they read as pebbles, which the owner has ruled out, so it2 dropped the frame and holds the lines longer.
- **Removed pictograms:**
  - smash: the ECG trace with its write-head (`tracePath` / `tracePoints` / `traceMask`), the reticle, the halo ring
    (`rings` / `hitRing`) and the gleam;
  - cut-in: the `)))` boom arcs and the rip;
  - page: the home-made blob silhouette (`hitDraw`);
  - drop: the halftone landing disc, floor rings, dust balls, the girder and the rain streaks.
- **Dead CSS removed:** ecg*, ring, gleam, boom, ghost(s), field, streaks, cord, chunk, puff, girder, landshadow,
  floorring, dust, dball and hitpanel.

### A4. Typography
- **The name is the hero lettering.**
  - `INTRO.title` is now 0.14 of the height, with a floor of 0.062 and up to 2 lines.
  - Tracking is −0.015 em and line-height 0.9.
  - The text-shadow is an extrude in the accent plus ink.
  - The name slams in ON the hit frame in every variant (the title track lands at C and is held through the hit-stop).
- **The kicker** is small caps tracked at 0.22 em with an ink rim. It is no longer a chip.
- The balloon face is still Komika Hand. The face is the owner's choice and nothing was downloaded (see "Not done").

### A5. Colour: the panel keeps the character's own colour
- **`inkAccent`.** The accent (the misregistration, the extrude, the plate's shadow) is the own hue as a deep INK:
  - pink and magenta are turned out first;
  - reds go deep and toward vermilion (HSL lightness ≤ 0.42, saturation 0.7–0.85);
  - other hues are kept as they are.
  - The panel's hue still comes from the original colour, so a red hero keeps a red panel.
- **`separatePanel`.** It measures the OKLab distance between the panel's base and rays and the figure's own tones (the
  sampler's `figureTones`). Under `SEPARATE_NEAR = 0.2`, it steps the panel down in value and saturation, keeping the
  hue, until it clears (at most 4 steps). It is pure, and it runs identically in `prepare` and at the mount, so the
  surface keys match. This fixes "red on maroon" within the owner's rule (decision 2).
- Page's impact colours use `unred(pal.accent)`.

### A6. The stage
- The `.mth-in-dim` veil (used by the variants that do not fill the frame, mainly cut-in) is a radial ink vignette, 84 %
  in the centre to 94 % at the edges. The board reads as paused and the toolbar no longer competes. It is a static
  veil with no blur.
- The new drop is full bleed.

### A7. Rhythm and length: one energy curve
- **The peak is where the name lands**, with the hit-stop.
- **Fewer pops in the hold:**
  - cut-in: at most 2 boosts at 8 s (was 3); the first pass is later, and the gaps are wider (2.1 s and 2.5 s);
  - smash: the resting beat is 1250 ms with a slower start; no "two at once"; no rally; at most one eye-catch insert,
    from 6 s;
  - drop: one shock series at most every 2 s.
- **A longer intro means a slower camera**, not more events. Each variant has one jolt per hit.
- **End cards:**
  - smash ends on its name card (the name grows to at most 1.9 at the shut), and the balloon leaves with the figure;
  - drop's exit is a drop through the floor (380 ms out, faster than the entrance).

### Drop redesign (Part B)
- **Concept:** a centred, heavy drop with the weight in the timing.
- **Composition** (`DROP` in intro-layout):
  - full bleed, with a floor line at 0.8 of the height;
  - the figure is centred, 0.78 of the height, with his feet on the floor;
  - an ink floor slab runs across the whole width, at 0.88 of the height, and carries the name centred and big (scale
    1.4; it2 raised it from 1.15);
  - the balloon sits on the side with more room;
  - the sound words stand above the floor.
- **Timing:**
  - the panel falls in;
  - the figure falls with an accelerating ease (`FALL`) and a stretch;
  - contact at C with a squash (1.14 × 0.84), held through the hit-stop;
  - the name falls 260 ms behind him and lands squashed on the slab at C;
  - on the release, a 2-frame camera jolt and ink dust thrown once along the floor from his feet;
  - one slow camera push through the hold;
  - the exit drops through the floor.
- **The dust** is two tapered plumes (`dustPlumes`, pure). In iteration 1 they were solid ink and read as two black
  ovals. In it2 they are the panel's light tone with an ink keyline.
- **Gone:** the left pillar, the empty right half, the girder, the letter rain, the rain streaks, the landing disc, the
  floor rings and the dust balls. The words are "stone" (in: grow, hold: rattle, out: fall).

### Perf
- `WARM_VERSION = 2` (gpu-warm), so every client re-warms the new looks.

## Verification

### Live (lane 1, port 30001, test world `invincible`)
- Iteration 1: cut-in, drop, smash and page at 4.5 s recorded, with 6 fps contact sheets in `v10-it1/`. Seen:
  - all four hit with the same grammar (the slam, the figure's shadow frame, the lines);
  - the name lands on the hit;
  - smash ends on its name card;
  - drop's fall, slab and exit work.
  - Fixed after it1: the residue puffs (all variants), drop's black dust ovals and drop's name size.
- Iteration 2: the full v10 set (28 clips plus the reels). Checked in contact sheets and single frames:
  - the residue puffs are gone in every variant;
  - drop's dust now reads as dust in the panel's tone;
  - drop's name is bigger;
  - long names fit on the slab, the band and the page caption;
  - colours: colors-a (green with amber) and colors-b (orange: the panel stepped down to a deep brown that clears the
    orange figure) both separate figure from ground;
  - nopose (portrait) works in all four.
- Iteration 3 (drop only): at name scale 1.4 the name's extrude touched the bottom edge at 1600×900. The slab moved up
  from 0.9 to 0.88. Drop's seven clips were re-recorded into `v10/`, and both reels were re-concatenated by hand (the
  recorder skips reels when run for one variant).
- Size: `reel.webm` is 14.8 MB (VP9). `reel-colors.webm` is 26.6 MB; only `reel.webm` had the 25 MB cap.

### Tests (pure logic)
- All 32 `node dev/test-*.mjs` pass.
- New: `dev/test-intro-v10.mjs`. It covers the impact grammar and `hitSpec`, `contactKeys`, `inkAccent`,
  `separatePanel`, the smear's lack of a repeating unit, `dustPlumes` and the drop composition.
- Updated:
  - `test-intro-v8`: the smear; ECG gone; 2 booms; the smash insert from 6 s;
  - `test-intro-variants`: the drop v10 test, the shared grammar, the floor slab and ink dust, the end card and the
    balloon leaving, the name held at C, no boom, at most one insert;
  - `test-intro-colors`: smash's gap is ≤ 1.25 resting beats;
  - `test-spectacle-perf`: the standIn subject, and `separatePanel` called twice.

## Perf (fresh profile, one client, framePacing=display while measuring)

Before: `dev/perf/v10-before/` (HEAD b51505b). After: `dev/perf/v10-after/` (this tree). Both used
`perf-intro-run.mjs --runs 2 --settle 25000`, a fresh Chrome profile per variant, 4.5 s, one client, with framePacing set
to `display` in the profile. Figures are ms per frame for the whole show (p50 / p95 / max) and dropped frames.

| variant | before cold | after cold | before warm | after warm |
|---|---|---|---|---|
| cut-in | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.2, 0 drops | 6.1 / 6.2 / 6.4, 0 drops |
| drop   | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops |
| smash  | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops |
| page   | 6.1 / 6.2 / 6.5, 0 drops | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops | 6.1 / 6.2 / 6.3, 0 drops |

Inside the show, the cold first play is at the display interval (165 Hz, 6.06 ms) with 0 drops, as before.

**Regression in the lead.** The lead is the time between the trigger and the show's start, about 0.3–1.2 s before
the panel appears. Its worst single frames grew:
- before: 12 ms (one skipped vsync);
- after: 18 ms (cut-in, smash) and 24 ms (drop, page cold), at about −830 to −910 ms.

Suspects: the prepare work that v10 added (the stand-in canvas, `figureTones`, the cast-shadow bake in `figureCanvas`)
or LETR preparing the heavier shadow frame. Not attributed, and not fixed. The board is paused there and nothing of the
intro is visible yet, but the frame is visible as a hitch on the map. A next pass should trace it
(`perf-intro-run.mjs --trace`).

## Not done
- **The lead-phase hitch** (18–24 ms, see Perf). Not attributed, not fixed.
- **Per-variant polish beyond the shared pass** (Part B's cut-in, smash and page lists). Page's new panel content and
  cut-in's band art were not reworked; only the shared system reached them.
- **The balloon/caption face.** Komika Hand stays. A professional comic-lettering face (Comicraft style, as in the
  published books) would need a download. That is the owner's call, and nothing was fetched.
- **Three display faces.** The name (Special Gothic Condensed One) and the sound words (League Gothic hand) are still
  two condensed grotesques. The name now has its own scale, tracking and extrude, but the faces were not unified (owner
  decision 1: the name keeps a separate face).
- **The craft-floor eyebrow note** from the critique was not addressed.
- **Multiplane parallax.** Each variant has one camera move, but the background, figure and FX planes are not at
  separate parallax rates.

## Provisional decisions (for the owner)
- `HITSTOP = 150` ms: covers LETR's two flash drawings plus a frame. The critique suggested 60–90 ms, which is shorter
  than the flash drawings.
- Smash's resting beat is 1250 ms, with no rally or double beats.
- Cut-in has at most 2 boosts.
- The name is 0.14 of the height; drop's name is 1.4× that on the slab.
- The impact grammar has no residue frame (LETR's `fade` throws puffs that read as pebbles).
