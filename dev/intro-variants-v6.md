# Intro variants v6: judge v5 fixes, two colours, colour sampler (2026-11-26)

Input: `dev/intro-variants-v5-judge.md` plus the coordinator's known issues and the colour brief. Nothing committed.

Clips are in `dev/videos/intro-variants/v6/` (30 fps, 1600x900, recorded live on lane 1 as GM):
- all four variants at `-3.0`, `-4.5`, `-8.0`, `-nopose-4.5` and `-long-name-nopose-4.5`;
- `<variant>-colors-a-4.5` (dark primary `#123524`, secondary `#ffb000`, pose);
- `<variant>-colors-b-4.5` (primary `#e65100`, secondary `#4dd0e1`, no pose);
- `reel.webm` (the four at 4.5 s, 20.6 s) and `reel-colors.webm` (the eight colour clips, 41.3 s);
- `strips/` holds a 10 fps contact strip per clip, which I judged from.

Window screenshots are in `dev/screenshots/intro-v6/01..11`.

## Judge items: what was done

| # | v5 item | v6 | seen live |
|---|---|---|---|
| D1 | page without a pose reads the quote over the legs | Face finder (`faceFromPixels`): when a skin patch is taller than a head (a gold or skin-coloured body), the face is taken from the patch's top rows. Whole figures (`figureGeom`) also reject a face found far below the head estimate. | Yes. page-nopose-4.5 and -3.0 open on the mask head. |
| D2 | drop's rocks and discs cover the title and the name | Rocks land only in the free span right of the name plate. Rocks that fall past move to a floor layer behind the girder. | Yes. drop-4.5 and -8.0: no rock on the plate or the name during the hold. |
| D3 | smash freezes at 8 s | The heart rallies in the last 1.7 s. Words are spread over the hold, with a heartbeat word on a late lub. | Yes. smash-8.0 has KRROMM and HRRRROMM in the second half and inserts on lubs. The node test also caps the largest gap below 900 ms at 6 and 8 s. |
| D4 | drop is static at 8 s | Three spread words and a weight shock on each; the figure squashes on every shock. | Yes, in drop-8.0. |
| D5 | page's word sits on his mouth | P3's face is kept off (`p3Face` keepOff). | Yes. page-4.5 has the word left of the dim face. |
| D6 | smash's long quote gets 1.7 s | A quote of 9 or more words comes in chunks at a fixed step from the pop. | Clip recorded, but not judged frame by frame. The score is checked by test. |
| D7 | page at 8 s has slow stops and a crawling caption | READING has a stay cap and a word-time cap. | Clip recorded, only skimmed. |
| D8 | drop's dust is flat grey discs | Comic dust balls (`.mth-in-dball`) are thrown out where a rock lands. | Yes, white puff clusters at the landings. |
| D9 | cut-in at 8 s ends empty; pale boom | The last boost is earlier and gets its own word: a word with no spot of its parity searches for its own spot. The boom is solid arcs at 0.2H, with the middle arc in the secondary colour. | The boom was seen in the 4.5 clips. cut-in-8.0 was recorded but only skimmed. |
| D10 | drop's exit: the balloon crosses the word, and the word fades in place | The balloon falls first. The words layer falls with the floor. | Yes, in drop-4.5. At the very end of drop-8.0 the falling word passes over the falling name for about 2 frames. |
| D11 | smash's growl is cut by the bars | The bar layer fades out 110 ms before the fly. | Yes. smash-3.0 shows the whole growl. |
| D12 | page's caption is small | The caption lettering is 1.3x. | Yes. |
| D13 minor | cut-in's rip frozen | The impact layer rides the path at C-30 for 520 ms. | Not judged at frame level. |
| D13 minor | smash ring crosses the name, drop opens on dimmed map, small long-title plate letters | Not addressed separately. drop's field now starts higher (-0.55H). | No. |
| shared 1 | one white balloon | cut-in: slant with speed streaks. drop: stone plate (deeper block). smash: black balloon with a keyline in the secondary and paper text. page: caption card. | Yes. |
| shared 2 | one impact family | drop: cracks and fade. page: dots and pop. smash: ink and ring. cut-in: lines, rip and chroma. | page's pop is still a star burst, like smash's (see "not clean"). |
| shared 4 | the figure does not act | drop squashes on every shock. smash lurches on the lub (`beat` wrapper) and breathes visibly. page squashes at the hit and leans at a page stop. cut-in banks. | drop and the smash lurch are visible. The rest are small at 10 fps. |

Known issues from the brief:
- **page at 3 s has no face close-up:** P1 is a close-up from the first frame. Seen in page-3.0 and page-nopose-3.0.
- **page without a pose has no sound word at 3 s:** fixed this session. Seen in page-nopose-3.0 (FWUMP).
  - Cause: page's P3 word zone was checked with the figure-cover rule. That rule measures the main figure, not P3's dimmed close-up.
  - It was also checked with the 7 % screen margins of the open page, which the camera enlarges.
  - The fix: page passes `cover: () => 0` and its own margins (`wl.mx` / `wl.my`). A word that has no room at any size is now lettered smaller, down to 0.66x (spot `k`, `menace` scales `size`), before it is dropped.
  - The same pass gave page-4.5 (pose) a word, KRROMM, which v5 lacked.
- **drop's word colour was close to cream:** it is now burnt orange (`#ffc58a / #f07a35 / #a8401a`). The test keeps it at least 1.25:1 from paper.
- **smash's growl was clipped at 3 s:** fixed (D11).
- **~30 ms frame on the first intro after a browser start:** not reduced. See Perf.

## Colour roles (primary and secondary)

`introPalette(color, color2)` in `intro-layout.mjs`:
- **Primary** gives the panel (base, ray, dot, dark) and the accent, exactly as in v5. A yellow primary keeps the hero blue panel. Red is pulled toward crimson.
- **Secondary** (`--in-sec`) gives:
  - the name strip's fill, with its text `--in-sec-ink` (ink or paper, whichever reads better);
  - lettering on black: the name and the kicker on the girder, smash's balloon keyline and text. This is `--in-sec-lit`, lifted to 4.5:1 on `#23262f` by `litOnSteel`, which also keeps it out of the pink band;
  - the caption card (`--in-card` / `--in-card-ink`);
  - cut-in's middle boom arc.
- A secondary too close to the accent moves the accent's lightness, so the strip's duplicate block stays visible.
- Sound words (`wordColors`):
  - cut-in's air comes from the primary;
  - drop (stone), smash (heat) and page (print) come from the secondary;
  - a variant keeps its own default ramp when its source colour is not set.
- **No blush (new, from the live check):** a red secondary lettered the name in salmon pink. Its OKLCH hue (~25) passed the pink band, but it still reads pink.
  - `unblush` now turns red-hued lettering that is light (L > 0.62, or L > 0.45 below full saturation) into orange.
  - `litOnSteel` takes a red to full-saturation red-orange (`#ff5024`) before lifting it.
  - Screenshot `04` shows the result: an orange-red name and a peach KRROMM.
- **Empty fields** give the v5 look, byte for byte (tested).
- **Legacy flags:** a single `color` is the primary (`cleanIntro`, `mergeIntro`, `introPayload` carry `color2`). Screenshots `01` and `08` show a legacy actor whose `#c0102a` drives the panel.
- `api.intro.play(target, {variant, color, color2})` and `api.intro.preview(...)` take both colours, through `withColors` and the writer's `opIntro`. The colour clips were played this way.

## Sampler (Character intro window)

- The window has a **primary** and a **secondary** row, each with a hex field and a picker. An empty field shows the placeholder "domyślny" / "default", and its picker shows the default colour.
- **Colours from the picture** block:
  - It draws the intro pose, else the portrait the intro would show, else the actor image, on a canvas fitted to 388x200.
  - The **Pick into:** toggle (primary / secondary) has a colour chip per field. Focusing a field also selects it.
  - A **click on the picture** takes the mean colour of a 5x5 patch into the chosen field.
  - **Hovering** shows a loupe with the colour and its hex.
  - A row of up to six **suggested swatches** from the picture sets the field in one click.
  - After a primary pick, "Pick into" moves to the secondary, so two clicks set both colours.
  - "Clear" empties both colours and puts the pickers back to the defaults.
  - A picture from another origin (tainted canvas) is shown but not read. Then the swatches hide and the cursor is normal.
- Pure logic is in `scripts/spectacle/color-sample.mjs`:
  - `suggestColors` bins opaque pixels at 4 bits per channel, with a stride so it reads at most 40k pixels. It weights each bin by its share times its OKLab chroma, merges near neighbours, and keeps distinct colours (OKLab distance 0.09).
  - `sampleAt` gives the mean of the opaque pixels around a point, or "" over transparency.
- New strings (en and pl): `Color` (now primary: "Kolor główny"), `Color2` ("Kolor dodatkowy"), `ColorDefault`, `Sampler` ("Kolory z obrazka"), `PickInto` ("Wstaw do:"), `SamplerClick`, `SamplerNone`, `Suggested` ("Propozycje:"). The `Hint` now also explains the colours.

## Files changed

- **Scripts:**
  - `scripts/spectacle/`: `intro-data.mjs` (color2, `withColors`), `cast-pure.mjs`, `adapter.mjs`, `show-writer.mjs` and `index.mjs` (colour plumbing);
  - `intro-layout.mjs` (palette, `litOnSteel`, `unblush`, `wordColors`, `balloonShape`, face finder);
  - `intro-kit.mjs` (balloon styles, caption scale, face guard, word `k` scale), `intro-score.mjs`, `look-intro.mjs` (CSS vars, word spot search with `wl.cover` / `wl.mx`, shrink pass);
  - `intro-v-cutin.mjs`, `intro-v-drop.mjs`, `intro-v-smash.mjs`, `intro-v-page.mjs`, `intro-config.mjs` (window and sampler).
- **New:** `scripts/spectacle/color-sample.mjs`, `dev/test-intro-colors.mjs` (18 tests).
- **Other:** `styles/spectacle.css` (vars, floor and dust, window and sampler), `lang/en.json`, `lang/pl.json`, `dev/test-intro-variants.mjs`, `dev/test-spectacle.mjs`.
- `scripts/expr/**` untouched.

## Tests

All `dev/test-*.mjs` pass (29 files). The new `test-intro-colors.mjs` covers:
- the v5 defaults;
- the primary alone and the secondary alone;
- a legacy single colour;
- `withColors`;
- readability for 15 dark, light, similar and clashing pairs (strip text, card text, lettering on steel, white on the panel: all ≥ 4.5:1);
- the accent stepping away from a close secondary;
- no pink lettering and no blush, across pinks and reds;
- ramp shape;
- the sampler: suggested order, merging, empty input, stride speed, the patch mean;
- the face finder on a tall skin patch;
- the smash max gap;
- balloon shapes.

## Perf

Measured in a visible Chrome on the 165 Hz display, lane 1, one client, moinen-maps `framePacing=display` while measuring and `even` restored after. Each intro is 4.5 s with the pose. Budget 6.06 ms.

| variant | cold p50 / max (ms) | warm p50 / max (ms) |
|---|---|---|
| cut-in (first show in the browser) | 6.1 / 36.3 | 6.1 / 12.1 |
| cut-in (after drop) | 6.1 / 30.2-36.3 (30 at 769, 30-36 at 805 = the hit) | 6.1 / 6.3 (one rerun: 24.3 at 769) |
| drop (first show) | 6.1 / 30.2 | 6.1 / 18.2 (one frame) |
| drop (after cut-in) | 6.1 / 12.0 | 6.1 / 6.9 |
| smash | 6.1 / 18.1-18.2 | 6.1 / 12.1-12.2 (one frame) |
| page | 6.1 / 6.3 | 6.1 / 6.3 |

p99 is 6.2 ms everywhere except a first show (12 ms).

**Not clean:**
- **The first intro in a fresh browser:** 24-30 ms frames, at 0.57 s, 1.35 s and the exit (~4.2 s), whichever variant comes first.
- **cut-in's cold hit:** two frames of 30 and 36 ms at the clash (v5: one 24 ms frame).
  - I tested whether the impact layer's ride was the cause, using a translate-only ride on a promoted layer: no change (30/30 ms). The change was reverted.
  - The impact itself is already called ahead in `prepare()`. The remaining cost looks like the first presentation of cut-in's impact drawings (lines/rip/chroma). Not solved.

## Verified live vs by tests only

**Live** (lane 1, GM "claude"; Test Gracz 1 on 127.0.0.13; Polish UI):
- all 30 clips and both reels, judged from 10 fps strips;
- the page-nopose 3 s word fix, re-recorded after the fix;
- the config window, with screenshots `01`-`11`:
  - Polish labels;
  - a legacy single-colour actor (primary `#c0102a`, secondary default);
  - the hover loupe;
  - a swatch into the primary, then a click on the cape into the secondary (auto-advance seen);
  - preview (smash) with the picked colours, before and after the no-blush fix;
  - save writes `{color, color2}`, and reopening shows them;
  - Clear;
  - an actor without a pose (the portrait is sampled);
  - a legacy actor played for the table (page);
  - the player Test Gracz 1 on their own actor: opened, picked a swatch and a click, previewed, saved (`color #cc2225`, `color2 #6daecb` written by the player), with no errors.

**Tests only:**
- the contrast and pink rules over many pairs;
- the D6 and D7 score changes;
- the smash and drop 8 s gap numbers beyond what the strips show;
- the cut-in 8 s third-boost word;
- the minors not checked at frame level.

## What is not clean

- First-show 24-30 ms frames, and cut-in's 30/36 ms cold hit (see Perf).
- page's impact (dots/pop) still reads as a star burst, close to smash's star with halftone.
- Red secondaries are lettered red-orange or orange, not the picked red, by design (no pink and 4.5:1 on steel). The strip fill keeps the red (crimson-guarded).
- At the end of drop-8.0, the falling word crosses the falling name for about 2 frames.
- The small page word (lettered at 0.82 or 0.66 size when room is short) is smaller than the other variants' words.
- Suggested swatches rank by colourfulness. A grey robot gives mostly greys, plus whatever accent it has (the machine-head portrait gave a pink).
- Sound was not checked: the recordings are silent.
- The D13 minors (smash ring over the name, small long-title plate letters) were not addressed.

## Cleanup

- The test actors (`v6test`, `v6cfg`) are deleted. The checked count is 0.
- Lane 1 settings are back:
  - `introLength` 3000 (the value found before the session);
  - `introRecent` [];
  - moinen-maps `framePacing` "even".
- The client language was set only in fresh temporary profiles, which were then deleted.
- The lane pose file `FoundryVTT-1/Data/moinens-talking-heads/poses/v6test-omni.png` is deleted, with its folder.
- The browsers are closed, lane 1 is released, and the slot is given back.
