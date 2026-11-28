# Intro variant "super" (EN "Super move", PL "Superatak")

A fifth intro treatment. The quality target was the super-move and character-intro cut-ins of 2D fighting games drawn on depth
planes. Nothing from any game is copied: no assets, logos, screens, characters or names. The id and the labels are our own
words.

## Concept
One moving camera over a figure on depth planes, with the light doing the storytelling:

1. **Anticipation (0 to the hit, the longest build of all the variants).** The table dims. He is a **backlit silhouette**: an
   ink shade over his picture, a thin rim light inside his keyline (cut-outs only), and the stage in shadow. A backlight in
   his own hue (a glow plus a few broad soft shafts) ignites behind his chest. The camera starts slightly pushed in and
   rolled, then **eases back** (the counter-move) while he **coils** (squash, a lean). Held on twos.
2. **The rush.** The camera accelerates into his face, rolling the other way. Zoom lines appear. He uncoils toward the
   camera (stretch).
3. **The hit.** A hard cut under the shared LETR impact frames (slam, his shadow frame, lines) to the hero framing. The cut
   lands exactly at the rest framing, so no stand-in geometry is needed. **The lights come on**: the stage is lit and his
   shade lifts. The name slams onto its card, big and squashed, and is **held through the hit-stop**. On the release:
   - the **shake with intent**: five decaying kicks along the blow's line (200°), one per two frames;
   - the contact squash and settle;
   - the signature-colour **blade** cuts under the name toward him;
   - the title, the misregistration and the sheen sweep.
4. **The hold.**
   - The camera drifts slowly (push, roll, slide) and the backlight's shafts turn slowly.
   - He **breathes on threes** (8 drawings a second) while the camera moves every frame.
   - At most **one power flare every 2.3 s**: the light swells, he flexes (on twos), the camera leans in, a small shake
     along the same line, and a power sound word.
   - The balloon pops beside his head and its words are typed in during longer intros.
5. **The exit.** A **dolly through him** with a roll. The zoom lines come back, the card is whipped off to the right, and the
   show hard-cuts back to the table.

The layout is unlike the other variants:
- the figure left of centre (0.3 W), cut by the lower edge;
- the name card in the lower right. It has no strip: paper letters with an accent-and-ink extrude, the title above them,
  the blade under them in the secondary colour;
- the round balloon in the upper right;
- the sound words between the balloon and the card, or over his shoulder.

The panel comes from the character's own colour: `pal.base`, `ray` and `dark`, separated from the figure by
`separatePanel`. The backlight is in the primary's hue (`superLight`). It is never pink, and a red hero gets a fiery orange
instead of salmon. Word looks: in `crackIn`, hold `flicker`, out `burst`. Word colours: a white-hot core, then the full own
hue (default: a violet power ramp).

## What makes it premium
- Real **parallax**: five planes (stage 0.55, aura 0.75, figure 1, card 1.18, rush 1.5) follow one camera path, each at
  its own depth and roll. The stage overscans by 12 %, so a roll or a shake never shows its edge.
- **Held drawings over a smooth camera**: his pose is stepped on twos or threes, while the camera, light and card glide
  every frame. This gives the hand-animated look.
- **Lighting as the reveal**: silhouette plus rim, then lights on at the hit. Flares re-light him and the light pulses with
  the action.
- **Anticipation, hit-stop and a directional shake**, never a random jitter. Edge effects appear only during the transitions
  (the zoom lines in the rush and the dolly). Nothing repeats.

## Files
- `scripts/spectacle/intro-super.mjs`: the pure part. It holds the score, the camera, `planeTransform`, `PLANES`,
  `superShake`, `onTwos`, the pose, `superLight`, `superWordColors`, `superComposition` and `SUPER_BEATS`.
- `scripts/spectacle/intro-v-super.mjs`: the look. It contains:
  - the stage and aura surfaces, baked in stripes;
  - `figureLights`, the shade and rim canvases, cached per figure canvas and baked in `warm`;
  - the rush lines (a canvas);
  - `mount`.
- `dev/test-intro-super.mjs`: 9 tests of the pure logic.
- Small insertions in shared files:
  - `intro-variants.mjs`: the id.
  - `intro-score.mjs`: the `SCORE_BEATS` row and the `scoreOf` branch.
  - `intro-layout.mjs`: the `wordColors` and `introComposition` branches.
  - `look-intro.mjs`: the import and the `VARIANT_LOOKS` entry.
  - `gpu-warm.mjs`: `super` added to `WARM_VARIANTS`, and `WARM_VERSION` bumped 3 to 4 (collage had bumped it 2 to 3).
  - `lang/en.json` and `lang/pl.json`: the label.
  - `styles/spectacle.css`: an appended block.
- `dev/test-intro-variants.mjs`: the hard-coded "four" asserts are generalised to `INTRO_VARIANTS.length`, and `events()`
  falls back to `sc.events` for newer variants.

## Verified
- **Tests**: every `node dev/test-*.mjs` passes, including the shared mount, late-joiner, static, layout and look tests
  across all variants.
- **Live, lane 1, GM**: clips are in `dev/videos/intro-variants/super/`:
  - lengths and colours: 3.0, 4.5 and 8.0 s, nopose, colors-a, colors-b, long-name-nopose;
  - the long-name clip at 1280x720, 1920x1080 and 2560x1440;
  - `reel.webm`, 18.4 MB, VP9.
- **Own review in motion**, two iterations through contact sheets.
  - Iteration 1: the backlight was almost invisible and the hold read as still.
  - Iteration 2 fixed both: stronger glow and shafts, a slow turn of the shafts, a deeper breath, and a thicker blade.
  - The long-name test actor first showed "Atom Eve", because `art.displayName` overrides the actor name. Its display name
    was then set to the long name.
  - Checked visually after iteration 2: own colours (orange and cyan), the default blue, the long name and long title, and
    the long quote at all three window sizes.
- **Perf, first (cold) play**: fresh profile, one client, `perf-intro-run --settle 25000`, 4.5 s.
  - GM, pose: p99 6.2 ms. Max 6.3 in the first runs. In the final three runs (after the rush lines moved from SVG to a
    canvas) the in-show drops were 0, 1 (at the enter) and 7, the last including one 18 ms frame at the first flare.
  - Player `--here` (Test Gracz 1), pose: p99 6.2 ms, max 6.3, 0 drops.
  - GM, frame portrait: p99 6.2 ms. Max 6.4 in the first run, then 0 to 3 drops of 12 ms in later runs. The lead has
    36–78 ms spikes with this picture. cut-in shows the same lead spikes with the same picture (54 + 30 ms), so they come
    from the picture, not this variant.
  - For comparison, in the same session cut-in and drop also had sporadic single 12 ms drops (cut-in at the clash, drop in
    the hold).
- **Clean-up**: three throwaway actors (ZZ-Super …) were created and deleted, `introLength` was restored to 3000, the lane
  server was stopped, and the lease and slot were released.

## NOT done or open
- One cold run had a burst of drops (18 ms) at the first flare. That is likely the cold first draw of the power word, or the
  flare layers. It did not reproduce in the other runs and was not traced to a cause.
- No perf trace analysis beyond one trace: a 21 ms lead task with a GPU readback, not attributed.
- The player was measured only with a pose. Lengths other than 4.5 s were not perf-measured.
- A one-word 33-letter name breaks inside the word on the card. This is the kit's `overflow-wrap: anywhere` behaviour, the
  same as in the other variants.
- No commit (the orchestrator commits). Nothing was pushed.

## Provisional decisions
- `BLOW` = 200°: the blow travels from the card toward him, slightly upward.
- The secondary colour shows only as the blade under the name.
- The default word ramp is violet (#ece8ff, #a99bff, #7258ff), because the other variants already use blue, orange, yellow
  and cream.
- At most four sound words. A pose adds one "rumble" word after the hit, and each flare brings a "powerup" word.

## Real-figure pass (2026-11-27)
The first pass was designed and recorded on the lane's placeholder mannequin. This pass re-judged everything on real art:
a large cut-out pose (Omni-Man, temporary copy of `omni-man_high.png`), a second cut-out (Szara Wampirzyca), a
portrait-only character (Rudy z Mackami) and the long-name portrait (Białowłosa), all with real titles and quotes.

### What real art exposed, and the fixes
- **The map ghosted through the build.** The stage plane ran at 0.42 opacity before the hit, so the map read through the
  dark silhouette. Now a separate night layer (`.mth-in-su-night`, `NIGHT` 0.6) darkens the build and lifts at the hit
  (H0 → H0+70 ms). The stage itself fades in over 60 ms.
- **The rim light read as a white sticker outline.** It is now thinner (`max(2, 0.32 % of figure height)`), weighted to the
  top (fades to 12 % at the feet), and the side crescent is quieter (0.35).
- **A portrait's build was murky black.** The shade gradient has two profiles: the cut-out keeps the hard frame profile,
  and a portrait gets a low-key gradient lit toward the upper right (`SHADE_CUT`). The shade levels sit in `SHADE`.
- **His crown touched the top edge.** The figure now starts lower and runs larger (`SUPER_LAYOUT.figTop` 0.1, `figH`
  1.12, was 0.05 and 1.0).
- **The kit's sheen read as a pale glass slab over real art.** It is hidden inside super only (one scoped CSS line); his
  own rim light carries the hit.
- **The rush was felt only in its last frames.** `RUSH_EASE` now accelerates from its first third, the camera peak is
  closer (1.6, was 1.5), the rush lines stream outward (scale 0.78 → 1.18 on twos, 0.85 → 1.3 on the exit), and the
  aura flare kicks harder (1.12).
- New test: the head clears the top edge at 720p, 1080p and 1440p, the figure still fills the frame, and the rush eases
  early (`dev/test-intro-super.mjs`, 10 tests).

### Perf, first play (lane 1, fresh profile per session, 165 Hz, 4.5 s)
| Seat | Art | Cold show | Warm |
|---|---|---|---|
| GM | Omni cut-out, session 1 (traced) | 1 drop: 12.1 ms at 1095 ms, just after the hit releases | clean |
| GM | Omni cut-out, session 2 (traced) | 0 drops | clean |
| GM | Omni cut-out, session 3 (traced) | 2 drops: 4279 and 4297 ms, the exit | clean |
| GM | Rudy portrait | 0 drops | 0 drops |
| Player (`--here`) | Omni cut-out | 0 drops | 1 hold frame at 12.1 ms |
| Player (`--here`) | Rudy portrait | 0 drops | 0 drops |

p50, p95 and p99 are 6.1–6.2 ms in every run.

- **The 18 ms frame at the first power flare did not come back** in three traced cold GM sessions or the player runs. The
  earlier run also had drops spread across the hold (2193–3149 ms) with no long animation frames, which fits GPU
  contention from other agents' browsers on the shared machine better than a cold draw. gpu-warm is unchanged: the
  rehearsal is already near its 10 s budget with seven variants, and lengthening super's run to cover a flare would
  break that test for no measured gain.
- **The lead phase (before the show starts) has one 24–30 ms frame in every cold session.** The trace shows it is the
  look-intro idle prepare: LETR's figure warm (`inkPixels`/`figureOf`/`warmBase`) and `warmFigs`/`figPix` read the large
  real image back from the GPU. It is a shared kit/LETR cost, not specific to super, and it lands before the first show
  frame.

### Clips
All of them are re-recorded on real art in `dev/videos/intro-variants/super/`:
- the Omni cut-out: 3.0, 4.5, 8.0, colors-a, colors-b;
- the Rudy portrait: nopose;
- the Białowłosa portrait: long-name, also at 1280x720, 1920x1080 and 2560x1440;
- `reel.webm`: the seven 1600x900 clips, 19.4 MB, VP9.

Reviewed in motion through contact sheets over three iterations: it0 is the baseline on real art, it1 and it2 are the
fixes above.

### Not verified
- One early Rudy recording froze for about 0.5 s through the hit: no rush, no impact, it jumped to the lit hold. It was
  the first load after the server started and did not repeat in any later recording or perf run. The cause is not known.
- The flare spike was not reproduced, so the contention explanation is not proven.
- The 3.0 s and 8.0 s lengths were not perf-measured, and nothing was measured on other GPUs or at 60 Hz.
- Where the balloon tail meets the raised hand at the face on Omni's pose was judged acceptable, not changed.
- Only Chrome was used; Edge is not installed on this machine.

### Restored
The test actors are deleted, `introLength` is back to 3000, the temporary pose copies are removed, the lane server is
stopped, the lease is released and the slot is given back. Nothing is committed.
