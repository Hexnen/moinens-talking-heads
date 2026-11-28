# Intro variant "collage" (2026-11-27)

The owner asked for an intro in the spirit of Persona 5's cut-ins and finish screens ("persona ... mi zrób"). That game is the quality and style target only. Nothing is copied from it: no assets, no logos, no exact screens. Its name appears nowhere in the module. The id is `collage`; the label is "Collage" in English and "Kolaż" in Polish.

## Concept

The intro is a two-colour poster cut on the diagonal. Everything is our own drawing.

- **The field.** The character's own colour slashes in from the left as one hard diagonal field, with a smear only on its moving edge.
  - It carries two darker tone bands that lean with the cut, and an ink halftone that grades out of the top-right corner.
  - It is baked ahead in stripes, like every panel.
- **The shard and the leap.** An ink shard slams in after the field, overshoots and snaps back. A paper slash then cuts down along its edge.
  - The figure leaps in from the top left as a paper cut-out, accelerating into the contact.
  - The shared impact grammar lands on him: slam, his shadow frame, lines, hit-stop.
  - On the release he stands in full colour, with a two-frame jolt along the blow and the kit's misregistration and light sweep.
  - A portrait stays inside the shard, clipped by its edge.
- **The name: cut-out letters, its own title face.** Each letter is a tile: paper, ink, his colour, or the secondary colour when one is set.
  - Letters use two faces: Titles, plus bold Amiri serif capitals, which ship with Foundry.
  - Each tile has its own tilt, size and lift. No two neighbours share a style, two serifs never sit side by side, and the first letter of each word is the biggest.
  - The draw is seeded and deterministic, and it never repeats as a cycle.
  - Two or three short words stack and step right; longer names flow. The whole block is tilted −6°, stands bottom-right and crosses the slash a little onto the shard.
  - The letters are stamped one by one in the last 190 ms before the hit; the last one lands on it.
- **The epithet** sits over the name as tracked paper capitals on an ink strip, and snaps in after the release.
- **The balloon** is an ink slab with his colour as keyline and block and paper letters. It snaps up whole.
- **The hold is a camera that cuts.** At 1 to 4 score cuts (at least about 2 s apart, never a clock tick) the camera jumps to a new near shot.
  - The four shots are scale 1.05, 1.08, 1.03 and 1.07 cumulative, with ±1–2° tilts.
  - On each cut every tile is re-cut to a new tilt and the slash flicks.
  - Underneath, the planes drift apart slowly: the field left, the shard right, the figure up and the name up-left. The camera also drifts.
- **Sound words** use LETR's own look for this variant: `rise` / `shake` / `pop`, in paper and his pale tones.
  - With a pose, a rumble comes on the release; slashes follow on the cuts. At most 3 words.
- **The exit** is an ink wipe with both edges on the diagonal. It slashes across and the scene is cut away under it.
  - For a beat the name stands alone on the ink: the end card.
  - Then the letters fly off to the right one by one, and the wipe leaves.

Timing is the shortest build of all the variants (`COLLAGE_BEATS`):

- enter 170 ms;
- hit at 500 ms + 120·k, capped at 20 % of the length;
- exit 340 + 40·k ms.

## What makes it premium

- **Type is the picture.** The name is the biggest graphic element on the field (base 0.14 H × 1.45). It is assembled from cut paper in two faces and stays fully legible.
- **Two colours, held hard.** The character's colour against ink, with paper as the only light. This solves red-on-red through value, not through pink:
  - oranges keep their hue at full voice;
  - pure reds deepen to a warm brick (#ab3832 for #c8102e);
  - nothing is pink, and no field has a red share of 0.62 or more (tested over 39 palette pairs).
- **Snap timing.** Elements arrive almost at once and settle hard (no float). Held drawings use `steps()`. The cuts are hard jumps, and the hit is held through the hit-stop.
- **Clearly different from the other variants:**
  - camera: hard cuts between held shots, not a glide, push or pan;
  - layout: a diagonal split poster;
  - motion: slash and stamp;
  - mood: cool, stylish, graphic.
- **Edge effects** are limited to the moving edges (field, shard, wipe) and play only during transitions. There are no repeating units and no rocks.

## Files

- `scripts/spectacle/intro-collage.mjs`: pure (beats, score, composition, colours, tile plan, fit).
- `scripts/spectacle/intro-v-collage.mjs`: the look.
- `dev/test-intro-collage.mjs`: 7 tests.
- Small insertions in shared files:
  - `intro-variants.mjs` (id);
  - `look-intro.mjs` (registry);
  - `intro-layout.mjs` (composition / word colours / impact colours dispatch);
  - `intro-score.mjs` (beats / score dispatch);
  - `gpu-warm.mjs` (added to `WARM_VARIANTS`, `WARM_VERSION` bumped; the other agents bumped it further, now 5);
  - `lang/en.json`, `lang/pl.json`;
  - `styles/spectacle.css` (a scoped block at the end).
- `dev/test-intro-variants.mjs`: the hard-coded "four variants" assertions were made generic. Another agent made the same edits at the same time; the merged result is consistent.
- Note: `intro-layout.mjs` now has CRLF line endings in the working copy. This was already the case when I first edited it; my inserted lines use CRLF to match.

## Verified

**Tests.** All `node dev/test-*.mjs` pass (the full suite, run after everything else was in).

- `test-intro-collage` checks:
  - beat order over 2.5–8 s, and the hit is earlier than in every other variant;
  - cut spacing;
  - the balloon comes after the hit;
  - words come after the hit and leave by the exit, with no rumble without a pose;
  - the static version has no events;
  - the rooms stay on screen at 5 window sizes;
  - the colour rules (no pink, red share below 0.62, ink/paper contrast ≥ 3, the words read with an ink outline);
  - tile-plan rules, including Polish letters;
  - fitting.
- `test-intro-variants` covers the collage mount for every picture kind and length:
  - title and kicker floors, the balloon on screen and off the hit;
  - one impact, no animation clashes (the snap cuts are nested wrappers, one animation each);
  - more motion when longer, a static version with 0 animations, and correct late joiners.

**Live on lane 1** (GM "claude"), with the real Omni-Man cut-out as the pose image as the orchestrator asked. Real titles and quotes were set; a long-name test was made by temporarily renaming Machine Head to "Maximilian Rodriguez-Hawthorne".

- Three recorded iterations, looked at as contact sheets and stills.
  - **Iteration 1:** the name was too small and the field too flat.
  - **Iteration 2:** a bigger name crossing the slash, a stronger field, stronger cuts and a bigger epithet. This showed a long single word running off the right edge. Fixed: the widest word now fits the room.
  - **Iteration 3:** fixed colors-b. An orange had come out brick brown because the palette's accent is pulled toward red; the field's hue now comes from the panel family (the palette's `ray`), and only reds are deepened.
- Final clips are in `dev/videos/intro-variants/collage/`:
  - 2.5, 3.0, 4.5, 8.0;
  - nopose-4.5 (Atom Eve's round portrait);
  - long-name-nopose-4.5 at 1600×900, 1280×720, 1920×1080 and 2560×1440;
  - colors-a (#123524 + #ffb000: a vivid green field with amber tiles) and colors-b (#e65100 + #4dd0e1: an orange field with cyan tiles);
  - `reel.webm`, VP9, 13.7 MB.
- Not checked live: whether the Amiri serif tiles render with Polish glyphs. They look right in the recordings. Polish letters in the name ("Ż", "Ł" and so on) are only tested in the pure plan.

**Perf, first (cold) play.** Each run used a fresh profile, 4.5 s, one client, 165 Hz (6.06 ms per frame). The counts below are dropped frames inside the show (enter/clash/hold/exit), not the lead.

| Seat | Run | Drops | Worst frame | Where |
| --- | --- | --- | --- | --- |
| GM | First run after the server start | 10 | 12.2 ms | clash 3, hold 5, exit 2 |
| GM | Traced | 2 | 12.2 ms | hold, at 1378 and 3345 ms |
| GM | Repeat | 1 | 12 ms | hold |
| GM | Repeat | 0 | 6.2 ms | — |
| Player | Cold | 1 | 12.1 ms | — |
| Player | Cold | 0 | 6.2 ms | — |
| Player | Warm (both sessions) | 0 | ≤ 7.2 ms | — |

- In that same first session, cut-in cold had 0 drops.
- The trace's long frames are all in the lead (before the show): LETR's impact warm and the figure bakes (`draw.mjs inkPixels/getImageData`). That part is shared by every variant; cut-in shows the same 18–24 ms lead spikes.

## Not done / open

- **Perf: the first measurement was the worst.** The very first cold play after the server start dropped 10 frames, mostly around the release (C+150) and the exit wipe; the later cold plays dropped 0–2. I could not reproduce it under a trace, so the cause is not proven. Plausible candidates are the first raster of the large field canvas inside a scaled subtree, or the 15–30 tile layers. A reviewer should re-measure on a cold server.
- **The 2560×1440 long-name clip** has a few interleaved map frames, and its picture did not load in the first take. The re-take is fine for the show itself but still shows the recorder's frame ordering at that size. This is a recording artefact, not the look.
- **With no picture at all**, the bust is shown as a paper cut-out instead of the kit's accent silhouette. This is provisional and in keeping with the paper look.

## Provisional decisions

- The id and label: `collage`, "Collage" / "Kolaż".
- Sound-word look `rise` / `shake` / `pop`: the only in/hold/out not yet used by another variant.
- The serif tile face is Foundry's bundled Amiri, with Georgia as fallback.
- Pure reds become a warm brick field, not orange, to keep the character's identity within the no-saturated-red rule.
- The test world was restored:
  - Szara Wampirzyca's original `introPose` is back;
  - the intro flags were removed from the three actors;
  - Machine Head's name and token name are restored;
  - `introLength` is 3000;
  - the copied pose file was deleted.
- Lane 1 was stopped, the lease released and the slot given back. Nothing was committed.
