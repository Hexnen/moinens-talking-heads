# Character intro variants (2026-11-26, agent intro-var)

The character intro ("Przedstawienie postaci") now has four variants. They differ in layout, camera, reveal and the way the type moves. All four share the same language: the colour panel with rays and halftone, the ink-outlined figure with its accent duplicate, the yellow ribbon with the NAME, the title on the black plate, the comic balloon, the LETR impact frame plus the intro sound at the title hit, and rumble words with a pose.

## The variants

| id | PL label | Idea | Video |
|---|---|---|---|
| `cut-in` | Wjazd z boku | The original. A slanted band crosses the screen, the character cuts in from the left and the name slams onto the ribbon. Same motion as before. | `dev/videos/intro-variants/cut-in.webm` |
| `drop` | Spadający kadr | A tall slanted panel falls from above on the right with an accelerating fall and a landing jolt. The character rises into it. The ribbon comes from the left and the NAME lands letter by letter (a cascade). The balloon sits left of the face. The hold tilts the camera up the figure, and each beat ripples the letters. Exit: the panel lifts and falls out. | `dev/videos/intro-variants/drop.webm` |
| `smash` | Zbliżenie na oczy | Anime eye-catch. Cut to black, then a letterbox slit opens on an extreme close-up of the eyes; the camera pushes and pans slowly across them. At the hit the bars fly apart and the camera smash-zooms out to a full-screen splash page with the figure centred. The name crashes in from 3.2x, the ribbon rises into place, the plate stamps. Exit: the shutter closes and fades to the scene. | `dev/videos/intro-variants/smash.webm` |
| `page` | Plansza komiksu | A comic page assembles. P1 (face close-up, Ken Burns) slides in from the left, P2 (figure panel) from the right with the figure, and P3 (the balloon's panel) rises from below. The ribbon is wiped across by a counter-moving mask, the name pops and the kicker stamps. Beats jolt the panels in turn. | `dev/videos/intro-variants/page.webm` |

Other recordings in the same folder:
- `long-name-no-pose.webm`: "Thaddeus Grayson-Mortimer Niezłomny", title "Najwyższy Strażnik Koalicji Planet", a long PL quote, no pose. The rotation picked `drop`.
- `nopose.webm`: Omni-Man's portrait with no pose. The rotation picked `cut-in`.
- `config-pl.png`: the config window in PL.

All recordings were made live on lane 1 as the GM, at 1920x1080, length 4.5 s, with PL texts.

**Every variant respects:**
- the length setting: the beats scale over 2.5–8 s, and a longer intro means more hold motion and beats;
- the picture fallback: pose, else the portrait (cut-out or full frame), else a silhouette;
- long names and titles: fitted, with the font shrinking down to its floor;
- a missing title (no plate) and a missing quote (no balloon, and no P3 in `page`);
- renamed-enemy masking: the payload is already masked, and the variant comes from the character's own intro, not the masked one;
- the static version: the finished composition with no motion;
- late joiners: the WAAPI delay is the beat minus `offsetMs`;
- skip keys and stale shows: these are player.mjs behaviour and were not changed.

## Code

- `scripts/spectacle/intro-variants.mjs` (pure): the ids, rotation, precedence and payload cleaning.
- `intro-layout.mjs`: per-variant beats (`variantBeats`) and composition (`introComposition`). It also holds the pure face finder (`faceFromPixels`, `isSkin`).
- `intro-kit.mjs`: the shared kit extracted from the old look-intro. It covers surfaces baked in stripes, figure geometry and bake, ribbon, balloon, title hit, rumble words and `faceOf`.
- `intro-v-cutin.mjs`, `intro-v-drop.mjs`, `intro-v-smash.mjs`, `intro-v-page.mjs`: one look per variant. `look-intro.mjs` is now the dispatcher, with prepare/release/timeline/mount shared.
- Data and API:
  - `intro-data.mjs`: the variant is stored per character, merged token over actor, and masked.
  - `cast-pure.mjs`: `sanitizePayload` keeps the variant.
  - `show-writer.mjs`: the writer chooses the variant and records it in `introRecent`.
  - `index.mjs`: the `introRecent` setting, plus `api.intro.play(target, {variant})`, `api.intro.variants` and `api.intro.preview(target, {variant})`.
- `intro-config.mjs`: the "Wariant" select and a per-variant eye preview button that plays on your screen only and writes nothing.
- `lang/en.json` and `lang/pl.json`: 7 keys under `MTH.Show.Intro.`.
- `styles/spectacle.css`: the new layers.

### New in this pass (found by watching my own recordings)

- **Face finder.** The old head estimate (the middle of the figure's topmost rows) lands on a raised hand or a cape. In the portrait, P1 of `page` showed only the cape. `faceOf` finds the biggest high skin patch on a 128 px copy, in the lead, cached. `g.face` now aims the `smash` slit, the `page` close-up and the balloons/tails in `drop` and `smash`; the head estimate is the fallback when there is no skin (masks, robots, aliens). Rumble words never sit on the face.
- **`smash`:** the balloon was clear of the face only by the old head estimate, so it now has bigger clearance. The slit pans slowly so the eyes are never a still frame.
- **Rumble words** in all variants (including the original `cut-in`) overlapped each other. They now get larger row spacing (`wordH` changed from 1.35 to 1.8 of the size).
- **`page`:** the rumble words were sitting on the figure at the right edge, cut by the window. They now go in P2, left of the figure.
- **`page` perf:** see the next section.

## Selection rules

1. Precedence: the variant asked for (`api.intro.play(target, {variant})` or the preview), then the character's own choice in the config window, then the random rotation.
2. "Losowy (bez powtórek)": a random pick that avoids the last `max(1, floor(n/2))` different variants played in this world (2 of 4). History lives in the world setting `introRecent` (last 8), written by the GM writer.
3. The writer picks and sends the variant in the show payload, so every seat plays the same one. An unknown id plays `cut-in`.

Verified live: the rotation sequence `cut-in, drop, smash, page` (asked) was followed by `drop, cut-in` (random). Both random picks avoided the last two.

## Performance at 165 Hz

One headed GM client, moinen-maps `framePacing=display` (restored to `even`), real show path, lead 1.2 s, Omni-Man with pose unless noted. Budget is 6.06 ms per frame.

| run | p50 | p95 | p99 | max | frames > 9.1 ms |
|---|---|---|---|---|---|
| cut-in cold | 6.1 | 6.2 | 12.0 | 30.4 | 13 |
| cut-in warm | 6.1 | 6.2 | 6.3 | 12.2 | 3–5 |
| drop cold | 6.1 | 6.2 | 6.2 | 12.2 | 4 |
| drop warm | 6.1 | 6.2 | 6.2 | 12.1 | 3 |
| smash cold | 6.1 | 6.1 | 6.2 | 24.2 | 7 |
| smash warm | 6.1 | 6.2 | 6.2 | 18.2 | 4 |
| smash, no pose, warm | 6.1 | 6.2 | 6.2 | 12.2 | 2 |
| page cold (after fix) | 6.1 | 6.2 | 6.3 | 30.2 | 9 |
| page warm (after fix) | 6.1 | 6.2 | 6.2 | 12.0 | 2 |
| page, no pose, warm (after fix) | 6.1 | 6.2 | 6.2 | 12.1–12.2 | 2 |
| page warm, before the fix | 6.1 | 6.2 | 12.1 | 36.3 | 34 |

- **p50 is at the vsync (6.1 ms) for every variant.** The original intro measured p50 ~6.1 and max 12–24 in wave 2.
- **What the remaining > 9.1 ms frames are:**
  - cold: GL shader compile (`GetProgramiv`) on the first show only;
  - in the lead: LETR's impact frame being called ahead (impact/index.mjs) and single stripe read-backs.
- **The `page` fix.** Its close-up surface drew the ink rim (8 full-size draws) in each of 8 stripes, which cost a missed frame per stripe in the lead and spilled into the mount when the lead ran out (84.8 ms once). The rim is now baked once under the face, and P1/P3 use 3/2 stripes (`spec.stripes`).
- Raw JSON with per-frame attribution: scratchpad `intro-var/live/perf` and `perf2`.

## Verified live vs tests only

**Verified live** (lane 1, world `invincible`, GM "claude"):
- TH loads.
- `api.intro.variants` and `api.intro.play` with each variant: the show plays as recorded.
- Rotation and the `introRecent` writes.
- The default 4.5 s length.
- Pose, no pose, long name/title and PL texts.
- The LETR impact frame and rumble words.
- The config window in PL: the variant select with five options, the eye tooltip, and the eye preview playing `smash` locally with the world `spectacle` setting unchanged (screenshot `config-pl.png`).
- On the player seat (Test Gracz 1), the shared show payload carries the variant and mounts as that variant.
- Perf at 165 Hz as in the table.

**Not live: tests or the static harness only.**
- Two seats playing the same show at once. The lane limit is two instances (server + one client), so the player could not watch while the GM played. Sync relies on the payload; the player check above covers that the variant arrives and mounts.
- Late join, skip keys, the stale-show path and the static (reduced) version: covered by node tests and unchanged player.mjs code.
- Sizes other than 1920x1080 live. 1366x768 and six more sizes were checked by tests (layout fitting) and by the static harness (frames at 1366x768 with long texts).
- The renamed-enemy mask: tests only.

**Node tests.** All TH `dev/test-*.mjs` pass, including `dev/test-intro-variants.mjs` (14 tests):
- selection without repeats over 400 picks;
- precedence and payload;
- beats over the length range;
- every variant × cut-out / frame / silhouette × lengths;
- static and late join;
- no title, no quote, masking;
- layout at 7 screen sizes with long texts;
- per-variant motion checks;
- the face finder.

**Static harness** (scratchpad `intro-var/h`): Data served over node, the look mounted in headless Chrome with real bitmaps and fonts, WAAPI stepped frame by frame. I used it for visual iteration only; it is not part of the module.

## World changes (all restored)

- Lane 1 world `invincible`:
  - temporary actors Omni-Man, Thaddeus Grayson-Mortimer Niezłomny and Nolan Grayson: deleted;
  - `introRecent`: back to `[]`;
  - `introLength`: was 3000 and is back to 3000 (set to 4500 only while recording);
  - `core.language`: back to en;
  - `framePacing`: back to even.
- The pose file I copied into lane 1 Data was removed.
- The world `spectacle` setting holds the last test show, which is stale and will not play again.

## Open questions

1. `cut-in` (the original) still aims its balloon and tail at the old head estimate. With the portrait, the tail points at the cape. I left the approved original untouched apart from the rumble-word spacing. Should it use the face finder too (a one-line change)?
2. `smash` rumble words stay through the shutter close and fade with the exit. Should they end when the shutter closes?
3. The face finder looks for skin. Masked, robotic or alien characters fall back to the old head estimate, which is fine for `drop`/`cut-in` but less precise for the `smash` slit and the `page` close-up. A manual "face point" in the workshop (like the VS eye frame) would make it exact. Is that wanted?
4. The lane 1 world had `introLength` set to 3000 by someone. I restored 3000 rather than the 4500 default.
