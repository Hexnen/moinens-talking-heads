⚠️ DEGRADED: single-context (run as a sub-agent; the impeccable launcher and `impeccable detect` are not installed, and the target is a set of recorded films, not markup, so Assessment B (detector + browser overlay) does not apply; no snapshot persisted)

# Character intros, v8 look: why they read as cheap (impeccable critique, 2026-11-27)

Scope: all four intro variants (cut-in, drop, smash, page) and the shared kit, as recorded in
`dev/videos/intro-variants/v8/` (v9 changed only performance). Review only: no code changed, nothing committed.

Evidence and method:
- I watched every 4.5 s clip, the 8.0 s and 3.0 s clips, and the no-pose, colour-pair and long-name clips. I cut 6 fps
  whole-clip sheets, 30 fps strips round every entrance, hit and exit, full-size stills, and a frame-activity curve (mean
  absolute luma difference at 192x108, 30 fps, 0.27 s windows; the paused map alone reads about 1.0).
- Timestamps are VIDEO time: the show starts at about 0.3 s, and a 4.5 s show ends at about 4.8 s.
- The sheets are in `dev/screenshots/intro-critique/` (index at the end). Their labels show clip time.
- I read the code (`intro-kit.mjs`, `intro-layout.mjs` palette, `intro-score.mjs`, the four `intro-v-*.mjs`), the
  report history (`intro-variants*.md`, v7 judge) and the LETR skill (what the lettering and impact engine can do).
- Motion was judged in motion. A still is cited only where it shows something the film also shows.

---

## Verdict

**The intros look cheap mainly because of how they move and what their effects are made of, not because of bugs.**
Eight rounds fixed collisions, freezes and clipped text, and the judges scored 7–8.5. Those judges checked defects. Nobody
judged the art direction. Five things stack up:

1. **The figure is a die-cut sticker that slides.** It is one still cut-out with a black keyline and a pink offset copy.
   It is moved as a rigid block and then held, unlit and unbent. That is the "slide a PNG in, hold, slide out" template
   of cheap motion graphics.
2. **The effects are pictograms of the idea, not drawings of the event.** There is an ECG widget for "heartbeat", Wi-Fi
   arcs for "boost", a target ring and dust dots for "landing", a reticle on the face, a halo ring, a glossy UI gleam,
   and the name repeated as a watermark. Each one is literal, thin and evenly stroked, so it reads like clip-art.
3. **The "live edges" became repeating rounded teeth.** They read as bunting on a falling awning (drop), as a mouth full
   of teeth (smash), and as fish scales (page). The owner asked for something modest. The teeth are the loudest objects
   on screen while they show.
4. **The typography and colour are flat defaults:**
   - the name, which is the one thing an intro must deliver, is 6–8 % of the screen height in an untreated condensed
     grotesque;
   - the balloons use Komika Hand;
   - the panel is built from the figure's own hue, so a red hero sits on red;
   - in cut-in and drop, the map and Foundry's toolbar stay visible through a thin veil.
5. **The rhythm is "events on a timer".** After the hit, every variant plays equal-sized pops about every 0.6–1 s, with
   near-still valleys between them. The name lands after the hit's energy has already died, and the end frames are the
   weakest frames.

**Strongest:** smash, for its concept and its framing. Its hold frame (`smash-2-…`, 2.3 s) is the only frame that already
looks authored. page has the best still, but it has the weakest hit. **Weakest:** drop.

| variant | what to do |
|---|---|
| drop | redesign |
| cut-in | polish (keep the concept, rebuild the material) |
| smash | polish (keep the concept, rebuild the material) |
| page | polish, with a new hit and new panel content |

Everything else needs one shared system pass first (sections A1–A7). Polishing variants one by one on top of the current
kit would repeat what happened in v3–v8: each fix added another gadget.

---

## Top issues across all variants (ranked)

Severity:
- **P0** reads cheap at first glance to anyone at the table;
- **P1** reads cheap to anyone who has seen good game or anime intros;
- **P2** noticeable on a second look;
- **P3** polish.

"Craft" means the idea is fine and the execution is cheap. "Concept" means the idea itself produces the cheap look.

| # | issue | sev | kind | where (clip, time) | sheet |
|---|---|---|---|---|---|
| 1 | The "live edge" teeth read as bunting, jaws and scales | P0 | craft | drop-4.5 0.40–0.62 and 4.55–4.75; smash-4.5 1.02–1.25, 3.33, 4.13–4.27; page-4.5 0.50–0.62, 0.83–0.95; cut-in-4.5 0.33–0.43 | drop-1, drop-3, smash-1, smash-3, page-1, cutin-1 |
| 2 | The figure is a rigid sticker: no anticipation, overshoot, light or depth, and the same pose from entry to exit | P0 | concept | cut-in-4.5 0.47–0.93 (14 frames still right after the entrance); every hold | cutin-1, all four `-0-whole` sheets |
| 3 | The effects are literal icons (ECG, `)))`, reticle, halo, target ring, dust dots, gleam, blob silhouette, watermark name) | P0 | concept | smash-4.5 0.7, 1.08, 1.4–4.0, 4.4; cut-in-4.5 3.0–3.2; drop-4.5 1.0–1.3, 2.9–4.3; page-4.5 1.07–1.25 | smash-1, smash-2, cutin-2, drop-1, page-1 |
| 4 | The name is small and untreated; three faces that do not belong together; Komika Hand | P1 | craft | every hold; the smash end card at 4.4 (a 60 px name on 900 px) | cutin-2, drop-2, smash-2 |
| 5 | The panel is built from the figure's own hue (red on maroon); pink accents | P1 | concept (palette rule) | every default clip; compare drop-4.5 with drop-colors-a-4.5 | drop-2, all-holds |
| 6 | The map and Foundry UI show through (VRAM widget, sidebar, chat input, a strip of map) | P1 | craft | cut-in all hold; drop left strip, whole hold | cutin-2, drop-2 |
| 7 | Rhythm: equal pops on a timer; the name lands after the hit; the ends are weak | P1 | concept | activity curve below; smash name at 1.42 after the hit at 1.02–1.28; smash end card 4.3–4.6 | smash-1, smash-3 |
| 8 | drop leaves 40 % of the frame as an empty field; its "floor" effects float on his shins | P1 | concept + craft | drop-4.5 1.5–4.3; dust at the shin at 2.9–3.0 and 3.9–4.1 | drop-2 |
| 9 | page uses one picture three times on one page, and its hit is a white blob | P1 | concept | page-4.5 1.07–1.25, the hold 1.6–4.4 | page-1, page-2 |
| 10 | Soft enlarged crops (the smash slit, no-pose crops) | P2 | craft | smash-4.5 0.4–1.0; smash-nopose-4.5; page-nopose-4.5 0.6 | all-holds |
| 11 | The chroma split reads as 3D-glasses anaglyph, not ink | P2 | craft | smash-4.5 1.12–1.28 | smash-1 |
| 12 | Exits are fades: page dims and skews, drop's teeth become "mountains" over the map | P2 | craft | page-4.5 4.5–4.75; drop-4.5 4.55–4.75 | page-3, drop-3 |

---

## Part A: the shared system (fix this first)

### A1. The live edge: replace the shape, do not tune it (P0, craft)

**What it is.** `smearEdge` draws a row of tapered "teeth" in the panel's colour, each with an ink keyline and loose
dashes. They extend along the motion while a panel moves.

**Why it reads cheap.** The teeth are regular, round-tipped, all about the same size, and each one is outlined. To the eye
that makes them a border pattern of separate objects:
- in drop-4.5 0.40–0.60 the falling panel wears a circus awning (`drop-1-entry-landing-30fps`, rows 1–2);
- in drop's exit (4.55–4.75) they become a mountain range over the map (`drop-3-exit-30fps`);
- smash's bars open on two rows of white teeth: the frame is literally a mouth, at the climax (smash-4.5 1.02–1.25,
  `smash-1-hit-30fps`), and again at the insert (3.33) and the close (4.13–4.27, `smash-3-exit-endcard-30fps`);
- page's P1 has a scalloped hem (0.50–0.62), and the P2 gutter slides in as a strip of fish scales (0.83–0.95,
  `page-1-entry-hit-30fps`);
- cut-in's band front grows pennants (0.33–0.43, `cutin-1-entry-hit-30fps`, frames 2–4).

The author already noted "jaw" and "awning" in v8 "Not clean". At 30 fps they do not disappear: they ARE the motion
during those frames.

**Direction.** The owner's brief is "modest, only during transitions, not plain cut paper". Real comic and anime edges in
motion read as speed. Here are three options, from cheapest to richest; pick ONE for the whole kit:
1. **A smear of the edge itself.** The panel's own edge is stretched along the motion: 2–4 copies of the edge strip at
   falling opacity, or an axis-only blur (`feGaussianBlur stdDeviation="N 0"` on a thin strip). There is no new shape,
   so nothing can read as an object.
2. **Dry-brush speed strokes.** 3–6 ink strokes, irregular in length (from 1x to 4x), tapered to a hairline, with no fill
   and no keyline per stroke. They live 2–4 frames on twos and are aligned to the motion vector.
3. **A torn-paper fibre edge**, only while the panel moves: a 1–3 px displacement of the edge, not a silhouette change.

What must go: any repeating unit, rounded tips, a fill in the panel colour, and an outline around each unit.

### A2. The figure: from sticker to character (P0, concept)

**What it is.** One cut-out (a pose, or the portrait) is baked with a black keyline and a pink offset duplicate. It is
then translated and scaled as one block. In every variant the pose never changes and the light never changes.
- cut-in-4.5: the figure arrives in about 4 frames (0.33–0.47), then stands frame-identical from 0.47 to 0.93
  (`cutin-1-entry-hit-30fps`, rows 1–3).
- Through the holds the "acting" is a bob of a few pixels.

**Why it reads cheap.** The rigid-layer template is the single strongest sign of low-budget motion: a cut-out slides in,
holds, and slides out. The principles that make a still picture feel animated are all missing:
- anticipation;
- squash and stretch on contact;
- overshoot and settle;
- follow-through;
- a camera that moves in depth while the subject stays.

**Direction** (all of these are cheap transforms, filters and masks on the existing art):
- **Arrival as an authored moment:**
  - 1–2 frames of counter-move before the dash;
  - 2–3 smear frames made from the figure itself (stretched, translucent copies along the path for 2 frames);
  - contact with a squash, then an overshoot and settle (scale about 1.06 → 0.98 → 1.0 over about 250 ms, with the
    exponential ease-out the kit already has, `EASE_OUT`).
- **Hit-stop.** Pause every intro animation for 3–4 frames (60–90 ms) at the contact frame. The intro owns its WAAPI
  animations, so it can pause and resume them. This is the cheapest "expensive" motion tool, and no variant uses it.
- **Multiplane depth.** Keep the background panel, the figure and the foreground FX/lettering on separate planes, under
  ONE continuous camera move across the hold: a 3–6 % push plus a slow lateral drift, with each plane at its own
  parallax rate. This replaces the many small, separate jitters now running (word drift, bob, watermark scroll, rays).
- **Light as material:**
  - one rim or specular sweep across the figure at the hit (a gradient clipped to the figure's alpha, one animation);
  - a soft cast shadow on the panel (offset and blur) in place of the flat pink duplicate;
  - optionally one slow light pass during a long hold.
- **The keyline.** Make it thinner and ink-coloured. Use the offset duplicate only as a deliberate print misregistration
  on the hit frames, not as a permanent pink halo.

### A3. Effects vocabulary: draw the event, retire the pictograms (P0, concept)

Inventory of the literal icons (each is thin, evenly stroked, and could come from a stock icon set):

| icon | where | sheet |
|---|---|---|
| ECG line with a write-head dot | smash, whole clip, top right; centre of the end card | smash-2 |
| reticle circle on the face | smash-4.5 1.08 | smash-1, row 2 |
| big faint halo ring behind the figure | smash-4.5 1.4–4.0 | smash-1 |
| glossy white parallelogram "gleam" across the slit | smash-4.5 0.7 and 3.0–3.2 (a UI button shine) | smash-0-whole |
| fat `)))` "sonic boom" arcs, which read as a Wi-Fi symbol | cut-in-4.5 3.0–3.2 and the colour clips | cutin-2 |
| the name as an outlined watermark repeated in the band | cut-in, whole clip | cutin-2 |
| a white "rip" bar with ink blobs | cut-in-4.5 1.03–1.10 | cutin-1, row 4 |
| a halftone disc with a beige target ring pasted over his hips at the landing | drop-4.5 1.0–1.3 | drop-1, rows 4–6 |
| a yellow floor ellipse with white dust dots | drop-4.5 2.9–4.3 | drop-0-whole |
| a flat white blob silhouette on black, then black on pink | page-4.5 1.07–1.25 | page-1 |

The silhouette is a low-detail mask with no hands or fingers, so it reads like an image that failed to load.

**Why it reads cheap.** These icons stand for the concept (heartbeat, boost, gravity, impact) instead of making the
viewer feel it. A comic artist draws the force: speed lines that come from the motion, an inked impact, a frame that
breaks. A slide deck places a symbol. It also wears out fast: by a campaign's tenth intro the ECG is a widget.

**Direction:**
- Each concept should be carried by timing, camera and drawing:
  - heartbeat = the cut rhythm and 1–2 % push-ins on the lub-dub (the frame pulses);
  - boost = the figure's smear, the band streaking, and one sound word;
  - gravity = the fall's ease-in, a hard stop with hit-stop, and a 2-frame camera jolt.
- Use fewer effects, make them bigger, and draw them.
- **Use LETR's real impact frames.** v8 banned pop, splat, dots, shatter, ink, cracks, fade and slam so that no two
  variants share a frame type. That rule left each variant with a weaker impact: drop got `ring`, page got `rest` plus
  a homemade blob, smash got `chroma`. LETR's strongest drawings are exactly the banned ones:
  - the black-and-white slam with the struck figure as silhouette;
  - the shadow/window frame with two-tone focus lines;
  - ink splash, halftone burst, speed lines, frame punch.
  - An intro's subject is an element, not a token, so the owner's token rulings (stickers kept within `nearR`) do not
    shrink it; screen-wide is fine.
- Let variants share the best impact grammar, and differ by camera, layout and rhythm. Distinct does not mean every
  variant gets a different effect.

### A4. Typography (P1, craft)

| role | face now | problem |
|---|---|---|
| Name and kicker | Titles = Special Gothic Condensed One (system font) | Set flat, default tracking. The name is about 55–75 px cap height on a 900 px frame (6–8 %): cut-in-2.5/3.05, drop-3.0, page-4.0, and 60 px on the smash end card (`smash-2-endcard-still-4.4`). The kicker is a tiny black "tag chip", a UI badge. |
| Quote balloons and caption | Comic = Komika Hand (system font) | One of the most common free comic faces. To anyone who reads comics it marks a fan or amateur production. |
| Sound words | LETR invincible hand (League Gothic) | A second condensed grotesque next to the first. They are similar but not the same, so the eye reads a mismatch instead of a system (`cutin-2`: KDAKOOM beside OMNI-MAN). |

**Direction:**
- **The name is the hero lettering.** It should get one beat where it owns the screen (12–20 % of the height), on the
  hit frame. Tighten its tracking (−0.01 to −0.02 em) and give it a real treatment.
- The most coherent option is to letter the name through LETR's invincible hand (own text, `flash: false`, or a still).
  It then shares the rim, the duplicate block and the motion with the sound words, and the whole intro speaks one
  display voice. Ask LETR's owner whether the name may be a LETR word; it is not a sound word, so the word rules do not
  apply. Note: owner rulings on LETR require the impeccable skill before any visible LETR change.
- Make the kicker small caps above the name with real letter-spacing, not a chip.
- Balloon and caption face: this is the owner's choice (a font is a download, and nothing is fetched here). Candidates
  are professional comic-lettering faces; the published Invincible books use Comicraft-style faces. Keep Komika until
  the owner picks.

### A5. Colour (P1, concept: the palette rule)

**What it is.** `introPalette` builds the panel's base, rays, dots and dark field from the PRIMARY colour, which the
sampler offers from the figure's own colours. With a red hero the panel is maroon, so the figure sits on its own hue and
melts:
- drop-4.5 hold, `drop-2-hold-still-3.0`;
- cut-in-4.5 hold, where the red cape vanishes into the band at the left.

Compare drop-colors-a-4.5 (the same figure on green, `all-holds-…`, row 2): the figure separates at once.

The accent, the figure's duplicate and the stripes under the ribbon are a saturated pink-red. The owner has ruled
against pink in lettering. The pink here is a fill, so the guard lets it through, but it carries the same taste problem.

The many guards (`unpink`, `unblush`, `unred`, `litOnSteel`, `tooClose`) keep every combination legible. They do not
make an art-directed palette: one dominant colour, one counter colour, one accent, and neutrals.

**Direction:**
- **Swap the roles.** The panel is the COUNTER of the figure: its complement, or a dark neutral tinted toward it. The
  character's colour becomes the accent (name strip, impact, lettering).
- Measure figure-ground separation: the OKLab distance between the figure's dominant colours (the sampler has them) and
  the panel. Turn the panel's hue when the distance is under a threshold.
- No pink fills.
- Two clean pairs already prove this: colors-a (green with amber) and the default blue hero panel.

### A6. The stage: commit to it (P1, craft)

In cut-in the map, the VRAM widget, the sidebar tools and the chat input stay legible above and below the band through
the whole hold (`cutin-2-hold-still-3.05`). drop leaves a strip of map and the scene-tool column at the left edge
(`drop-2-hold-still-3.0`). smash and page are full-bleed and immediately look more produced.

**Direction.** Either go full-bleed, or use a decisive veil: 85–90 % ink with a vignette, so the board reads as "the
world paused" and not "a toolbar behind a sticker". Check the cost first: a static veil is cheap, while a live blur over
`#board` probably is not on this machine.

### A7. Rhythm and length (P1, concept)

Activity per 0.27 s window (4.5 s clips; about 1.0 = still):

```
cut-in  0.30:16  0.57:5  0.83:12  1.10:19 | 1.37:3  1.63:2  1.90:5  2.17:7  2.43:3  2.70:3  2.97:17  3.23:10  3.50:4  3.77:3  4.03:3 | 4.57:13
drop    0.30:9   0.57:3  0.83:11  1.10:4  | 1.37:2  1.63:2  1.90:7  2.17:2  2.43:6  2.70:1  2.97:9   3.23:3   3.50:3  3.77:4  4.03:7 | 4.57:19
smash   0.30:14  0.57:6  0.83:18  1.10:18 | 1.37:9  1.63:10 1.90:8  2.17:7  2.43:9  2.70:17 2.97:7   3.23:25  3.50:8  3.77:7  4.03:26| 4.57:11
page    0.30:33  0.57:13 0.83:38  1.10:20 | 1.37:7  1.63:4  1.90:4  2.17:25 2.43:5  2.70:4  2.97:4   3.23:8   3.50:26 3.77:10 4.03:12| 4.57:25
```

The holds are a row of near-equal pops with near-still valleys between them: event, still, event, still. A later pop is
often as big as the hit or bigger (smash 3.23 and 4.03; cut-in's boost at 2.97). So:
- the hit is not the peak;
- the hold has no arc;
- a longer intro gets more pops, not a better hold (cut-in-8.0 and drop-8.0 show the same pattern stretched).

The name arrives after the hit's energy has died:
- smash: the hit is 1.02–1.28, the name fades in at 1.42 (`smash-1-hit-30fps`);
- cut-in: the ribbon is simply there under the speed lines at 1.13 and never slams.

The last frames are the weakest frames:
- smash ends on a balloon pointing at empty black, an ECG and a small name (`smash-2-endcard-still-4.4`);
- page dims and skews;
- drop sends up mountains.

Peak-end rule: the last half-second is what people remember.

**Direction:**
- **One energy curve:** anticipation (a dip) → the biggest peak exactly where the NAME lands, with hit-stop → a long
  "moving hold" (one continuous camera, low but never zero) with at most one mid accent every 2 s → an exit faster than
  the entrance (impeccable: exits are faster).
- A longer intro means a slower camera and longer reading time, not more pops.
- Make the end card a real end card. If the figure leaves, the balloon leaves with him.

---

## Part B: per variant

### cut-in (Wjazd z boku): polish, keep the concept

The concept is sound. A slanted band and a lateral flight are a proven genre (fighting-game and JRPG cut-ins), and it has
the clearest single motion direction of the four.

**Cheap because of craft:**
- **Sticker slide.** The figure arrives in 4 frames (0.33–0.47) and then stands still for 14 frames before the hit
  (0.47–0.93, `cutin-1-entry-hit-30fps`). There is no anticipation, smear or settle. The hold is a few-pixel bob
  (`cutin-0-whole-4.5s-6fps`, 1.3–4.4). P0.
- **The hit sequence is a rack of gadgets:** speed lines (2 frames), a white rip with ink blobs (3 frames), more lines,
  and then the ribbon is just there (1.13). Nothing lands on the name, and there is no hit-stop. P1.
- **The pennant teeth** on the band's front (0.33–0.43). P0, see A1.
- **The map and UI** show above and below the band through the whole hold (`cutin-2-hold-still-3.05`). P1.
- **The `)))` boost arcs** (3.0–3.2) and the **watermark name** scrolling in the band are template filler. P1.
- **Composition.** At 3.05 the camera push puts his head and hand against the top-right frame edge (a tangent). The
  sound word floats in empty band space with no relation to the motion. P2.
- **The long name** wraps into two small lines with a microscopic title (cut-in-long-name-nopose-4.5 3.0, `all-holds`,
  row 1). For the most important text, the floor is too low. P2.

**Cheap because of the concept:** only the hold. "A tracking shot with boosts" turned into equal pops (see A7). Make it one
continuous camera drift with parallax planes and a single boost.

**What would make it premium:**
- anticipation, then smear frames, then contact with squash and hit-stop, with the name slamming onto the ribbon in the
  same frame as the hit;
- a band whose edges streak (A1, option 1);
- the board behind it decisively dark;
- one continuous lateral camera through the hold, with the figure, band and speed lines at three parallax rates;
- a single boost with a LETR word and a figure smear;
- an exit faster than the entrance (the current exit is already good: keep it).

### drop (Spadający kadr): redesign

The weakest variant.

**Cheap because of the concept:**
- **Gravity was turned into props.** After the pebbles were removed, the idea now lives in floor rings, dust dots, a
  landing target ring and falling letters. None of them has weight. Weight is a timing problem (an ease-in fall, a hard
  stop, hit-stop, a squash, a camera jolt), not a set of objects.
- **The composition gives up 40 % of the frame.** The figure is in a tall left pillar. The right half is a flat dark
  maroon field with one floating sound word, and a grey girder at the bottom carries the name like a page footer
  (`drop-2-hold-still-3.0`). P1.
- **The pillar crops his feet**, so the "floor" effects at his feet appear on his shins: a small white double dot
  floating mid-leg at 2.9–3.0 and 3.9–4.1 (`drop-2-hold-still-3.0`, lower left; also in drop-nopose-4.5 at 3.0,
  `all-holds`, row 2). It reads as a rendering error. P1.

**Cheap because of craft:**
- **The awning teeth** on the falling panel (0.40–0.60) and the mountain range in the exit (4.55–4.75) (`drop-1`,
  `drop-3`). P0.
- **The landing emblem** (1.0–1.3): a halftone disc with a beige target ring over his hips covers the figure at the very
  moment it should be revealed (`drop-1-entry-landing-30fps`, rows 5–6). P0.
- **The rain streaks** during the fall read as a glitch overlay, not as speed (0.33–0.95). P2.
- **The letter-by-letter name rain** is a gimmick that delays reading the name by about 0.5 s, and the letters are small
  (1.0–1.5). P2.

**Redesign direction:**
- If a "falling" variant stays, the falling thing must be the hero or the name, centred, with weight in the timing:
  - the figure drops into frame;
  - contact, squash and hit-stop;
  - a 2–3 frame camera jolt;
  - the name slams down onto the same floor line, full width and big;
  - dust drawn as ink from the contact point, once.
- Fill the frame. If the right half has no job, the panel should not be there.
- If that cannot be made to differ enough from cut-in, retire drop and keep three strong variants. Three good intros
  beat four with one cheap one.

### smash (Zbliżenie na oczy): polish, the strongest

**Concept: the best of the four.** A letterbox eye-catch, a tension build and a reveal is a real cinematic idea, and its
hold frame is the only one that already looks authored: centred figure, rays, letterbox, name in the bar
(smash-4.5 2.3).

**Cheap because of craft:**
- **The jaws.** The bars open on rows of white teeth (1.02–1.25), and again at the insert (3.33) and the close
  (4.13–4.27). At the climax the frame becomes a cartoon mouth (`smash-1-hit-30fps`, `smash-3-exit-endcard-30fps`). P0.
- **Icons** (A3), all P0–P1:
  - the ECG widget in the corner of every frame;
  - the reticle on his face (1.08);
  - the faint halo ring behind him through the whole hold;
  - the gleam parallelogram over the slit (0.7).
- **The opening slit is soft** (upscaled), and it is not on the eyes: the hand covers one eye (0.4–1.0,
  `smash-0-whole`). The eye-catch is the concept's whole premise, so the crop needs a face point (open question 3 in
  `intro-variants.md`) and a resolution cap that crops less rather than upscaling more. P2.
- **The chroma split** (1.12–1.28) washes the hero into red and cyan: an anaglyph look, not comic ink. P2.
- **The name lands 0.14 s after the hit has ended** (1.42), small and fading in, with no impact of its own. P1.
- **The balloon** is jammed into the top bar against the top-left edge with a long diagonal tail. In the end card it
  hangs over empty black, pointing at nothing (`smash-2-endcard-still-4.4`). P1.
- **The end card** is a thin line, a 60 px name, an ECG and that orphan balloon. It is the last image of the intro and
  the weakest one. P1.

**What would make it premium:**
- **The build:** a sharp, full-resolution crop of the eyes; the slit opens in 2–3 decisive steps on the heartbeat, with
  cuts rather than eases; the heartbeat is felt as cut timing and a 1–2 % frame pulse, not seen as a line.
- **The hit:** the bars snap apart with an axis smear (no teeth); hit-stop; the name slams into the bottom bar on the
  same frame at full size; a LETR black-and-white slam or a shadow frame with focus lines in place of the chroma split.
- **The hold:** a slow push in; remove the halo and the reticle.
- **The end card:** the bars close to a slit that frames the name huge (15–20 % of the height) with the kicker. The
  balloon goes out with the figure. Optionally one last heartbeat as a light thump on the name.

### page (Plansza komiksu): polish, with a new hit and new panel content

**The best still.** At 4.0 (`page-2-hold-still-4.0`) it really reads as a comic page:
- the duotone P1 close-up is the most "printed" image in the whole set;
- the gutters are clean;
- the camera reading the page (cuts between panels) gives it the only editorial rhythm of the four (activity spikes are
  camera cuts).

**Cheap because of the concept:**
- **One picture used three times on one page:** the P1 eyes, the P2 figure, and P3 as a pink duotone of the same head.
  It reads as "we only had one asset" (`page-2-hold-still-4.0`). P1.
- **The hit is a blob.** The figure becomes a white blob on black for 3 frames, then black on pink for 1 frame
  (1.07–1.25). The mask is crude (no hands or fingers), so it looks like an image that failed to load
  (`page-1-entry-hit-30fps`, rows 5–6). The LETR frame was set to `rest` so as not to share a type. P0.

**Cheap because of craft:**
- **The P1 scalloped hem** (0.50–0.62) and the **P2 gutter's fish scales** (0.83–0.95). P0, see A1.
- **P2 slides in** as a flat translate (0.83–0.95), and the figure "hops" inside it. Compare a panel SLAMMING onto the
  page: an overshoot, a 2-frame shake of the page and paper dust. P2.
- **The exit is a dim plus a skew** (4.5–4.75, `page-3-exit-30fps`). It reads as a fade, not a page turn. P2.
- **The name strip** is the same flat yellow ribbon as cut-in, cut by the right edge in the closer views. P2.

**What would make it premium:**
- **Panel content with its own jobs:**
  - P1: the eyes (keep it);
  - P2: the figure;
  - P3: the speaker, at a different scale and crop. Use the portrait when there is a pose, or a mouth or hand close-up;
    the inset idea from v8 (`mouthOf`) is the right instinct, but give it its own panel instead of a third duotone of
    the head;
  - or make P3 a pure lettering panel: the caption plus a big LETR sound word, with no picture.
- **The hit:** a real comic impact panel. Either the figure drawn as a high-contrast inked silhouette (LETR shadow/window
  frame, which renders the actual figure with focus lines), or the panel's border breaking as he bursts out of P2 over
  the gutter (a classic comic move, and it uses the page structure).
- **A real page turn:** a curl or fold with a shadow sweeping across the page (a single gradient mask), faster than the
  entrance.

---

## Craft defects vs concept

| | craft (polish fixes it) | concept (redesign is needed) |
|---|---|---|
| shared | edge teeth (A1), soft crops, chroma look, type set flat, the stage veil | sticker figure without planes or light (A2), effects as pictograms (A3), palette built from the figure's own hue (A5), event-on-a-timer rhythm (A7) |
| cut-in | hit gadget sequence, pennants, watermark, `)))`, composition tangents | (hold only) |
| drop | landing emblem, rain, letter rain | gravity as props, a composition with an empty half, a crop that cuts the floor |
| smash | jaws, ECG, halo, reticle, gleam, the name late, the end card | none: the strongest concept |
| page | scallops, flat slides, dim exit | three copies of one picture, the blob hit |

---

## Why eight rounds did not fix "cheap" (a process note for the owner)

- **The judges scored defects, not taste.** Every judge rubric (v2–v7) checked collisions, freezes, clipping, legibility
  and timing. Each round therefore removed defects and added a device to answer the last defect: ring, dust, ECG write
  head, gleam, teeth, hop. Defect-free is not premium. A taste rubric is needed. For example: "would this pass as a
  shipped game's character intro? Name the cheapest element on screen."
- **"Distinct" was enforced by banning shared effects,** so the variants were pushed onto weaker impact types (A3).
  Variants should differ by idea, camera and layout, and share the best materials.
- **There was no art-direction brief** (no references, no material, no type voice). The kit grew bottom-up from patches.

**Recommendation:**
1. Do the shared system pass (A1–A7) as one piece of work led by a short art-direction brief: a type voice, a palette
   rule, an effects vocabulary and the energy curve, each with 2–3 reference intros named by the owner.
2. Then polish smash, cut-in and page on it.
3. Redesign or retire drop.

---

## Heuristic scores (adapted: a non-interactive splash)

Most of Nielsen's heuristics do not apply to a 2.5–8 s show with no controls (skip keys exist and are unchanged). They are
marked n/a.

| # | heuristic | score | key issue |
|---|---|---|---|
| 1 | Visibility of system status | n/a | not interactive |
| 2 | Match with the real world (the comic's own language) | 2 | The comic idiom is quoted through icons (ECG, rings, reticle) instead of drawn grammar |
| 3 | User control and freedom | n/a | skip keys, unchanged |
| 4 | Consistency and standards | 2 | Three display faces; each variant has its own impact language, chosen by ban list, not by system |
| 5 | Error prevention | n/a | |
| 6 | Recognition rather than recall | n/a | |
| 7 | Flexibility and efficiency | n/a | |
| 8 | Aesthetic and minimalist design | 1 | Decorative props compete with the figure and the name. The name, the one piece of information, is small. |
| 9 | Error recovery | n/a | |
| 10 | Help and documentation | n/a | |
| **Total** | | **5/12** | **42 %: Poor** (Persuade/Experience mode, judged on art direction, not function) |

Design-specificity verdict: the setup (slanted band, letterbox eye-catch, comic page) is specific to a comic TTRPG. The
materials (icon FX, a default condensed grotesque, Komika, the figure's own-hue panel) could belong to any template pack.

## Persona red flags

- **The GM introducing a villain at the table.** Wants the room to go quiet. Gets:
  - a red figure on red (5);
  - the map's toolbar visible behind it (6);
  - a name too small to read from across the room (4);
  - teeth around the reveal (1).
  The moment does not land as an event.
- **A player on the campaign's 15th intro.** Pictograms tire first: by now the ECG, the `)))` and the floor rings are
  known widgets. Timing and camera do not wear out the same way.
- **The owner on a 1366 px laptop.** The long-name cut-in collapses to two tiny lines (long-name clip), and the smash
  end card's 60 px name becomes about 46 px.

## Minor observations

- The cut-in watermark name repeats the text the viewer is about to read, so it is visual noise.
- drop-8.0 holds THROOMF from 6.2 to 7.8 (the author notes this too). The longest single-word stretch in the set.
- KRROMM-type words are placed in empty space by a free-space search. They relate to no motion or source, so they read as
  stickers. In a premium intro, a sound word is born from an action (the landing, the boost, the hit) and points along it.
- The balloon tail in smash crosses half the frame.
- The no-pose portraits (painted illustrations) under the flat vector kit with a halftone tint are a style clash. One
  treatment (duotone or posterise) on the portrait would unify them, as page's P1 already shows.

## Questions to consider (for the owner)

1. Should the name be lettered by LETR (the same voice as the sound words), or stay a separate title face? This decides
   the type system.
2. Panel colour: the figure's own hue (today) or its counter colour? colors-a shows the counter.
3. drop: redesign it as a centred drop with weight, or retire it and keep three variants?
4. May the variants share the best impact grammar (slam, shadow frame, hit-stop) and differ by camera and layout instead?
5. Can you name 2–3 intros you consider premium (games or anime), so the next round has a target and not only a
   defect list?

---

## Evidence index (`dev/screenshots/intro-critique/`)

| file | shows |
|---|---|
| `cutin-0-whole-4.5s-6fps.png` | the whole cut-in-4.5: sticker hold, `)))`, watermark, map behind |
| `cutin-1-entry-hit-30fps.png` | 0.30–1.50: 4-frame arrival, then 14 still frames; pennants; the hit gadget rack; the ribbon appears with no slam |
| `cutin-2-hold-still-3.05.png` | `)))` arcs, the map and UI through the veil, head against the frame edge, small name |
| `drop-0-whole-4.5s-6fps.png` | the whole drop-4.5: empty right half, floor rings and dust, exit mountains |
| `drop-1-entry-landing-30fps.png` | 0.30–1.50: awning teeth, rain, the landing target emblem over the figure, letter rain |
| `drop-2-hold-still-3.0.png` | empty half, the name in a footer girder, a dust dot floating on his shin, the map strip at the left |
| `drop-3-exit-30fps.png` | 4.30–4.90: the teeth become a mountain range over the map |
| `smash-0-whole-4.5s-6fps.png` | the whole smash-4.5: slit, jaws, rays and halo, insert, end card |
| `smash-1-hit-30fps.png` | 0.85–2.05: jaws, reticle, anaglyph chroma, the name arriving after the hit, halo ring |
| `smash-2-endcard-still-4.4.png` | the end card: orphan balloon, ECG widget, 60 px name |
| `smash-3-exit-endcard-30fps.png` | 4.10–4.70: jaws closing, end card |
| `page-0-whole-4.5s-6fps.png` | the whole page-4.5: reading camera, triple picture, blob hit |
| `page-1-entry-hit-30fps.png` | 0.30–1.50: P1 scallops, P2 fish-scale gutter, the white blob hit |
| `page-2-hold-still-4.0.png` | the best still in the set; one picture used three times |
| `page-3-exit-30fps.png` | 4.40–5.00: the page "turn" as dim plus skew |
| `all-holds-3.0s-nopose-colors-longname.png` | a 4x4 grid, variants x (no pose, colors-a, colors-b, long name) at 3.0 s: figure-ground with a counter colour vs own hue, the no-pose style clash, the long-name floor, the drop dust on the shin |

---

## Owner decisions (2026-11-27)

1. Name: a SEPARATE title face (not LETR). The name keeps its own voice; it still has to be treated, sized and
   staged as the main deliverable, and the three competing display faces must be resolved into a clear system.
2. Panel colour: stays the CHARACTER'S OWN colour (not the counter colour). Solve "red hero on maroon" and the pink fills
   within this rule (value, saturation, texture, separation), not by switching to the counter colour.
3. drop: REDESIGN as a centred drop with weight (not retired).
4. Variants MAY share the strongest impact grammar (slam, shadow frame, hit-stop, ink) and differ by camera and layout.
5. References: the owner asked me to propose them. Proposal (orchestrator, 2026-11-27):
   - Persona 5 (Atlus): menu/All-Out Attack cut-ins: graphic design, bold type as image, two-colour palette, snap timing.
   - Arc System Works fighters (Guilty Gear Strive, Dragon Ball FighterZ): super and intro cut-ins: a 2D figure on depth
     planes under a moving camera, anticipation, hit-stop, animation held on 2s/3s, camera shake with intent.
   - Spider-Man: Into the Spider-Verse: comic language in motion: halftone, misregistration, impact frames, panels and
     sound words that feel printed, not UI.
   Use them as a quality target from knowledge only (no downloading or copying footage or assets).
