# Intro variants v2 (agent intro-fix, 2026-11-26)

This round answers the blind judge (`dev/intro-variants-judge.md`, 5.5–6.5/10). The owner's wish was: «Różne wersje animacji, układu itd. w tym stylu ale żeby się nie nudziły».

Nothing is committed. All work is in the working tree.

Note: `lang/*.json` show as modified, but those changes are another agent's (bff). I did not touch them, nor `scripts/expr/**`. No new strings were needed.

## Files changed

- `scripts/spectacle/intro-kit.mjs`: hit point and impact spec per variant; mouth point; pose alpha mask; figure cover; face zone; rumble words, sizes and spot search; per-word measured boxes; word layers; ghost rows; caption box.
- `scripts/spectacle/look-intro.mjs`: impact per variant (`V.impact`, `comp.hit`); a new rumble placement (two spots, measured boxes, edge margins for the push, no word on a word); prepare bakes the words' boxes and the variant's extra words ahead.
- `scripts/spectacle/intro-layout.mjs`: the spine ribbon (drop), hit points, word zones, `holdBeats`, page row.
- The four variant files (`intro-v-cutin.mjs`, `intro-v-drop.mjs`, `intro-v-smash.mjs`, `intro-v-page.mjs`): rewritten choreography.
- `styles/spectacle.css`: word layer, ghost rows, dark field, streaks, gleam, speed lines, caption card.
- Tests:
  - `dev/test-intro-variants.mjs`: caption box counts as the balloon; bar words only in smash and before the hit; two rumble words never at one spot at once.
  - `dev/test-spectacle-longer.mjs`: hold beats at 3.0 / 4.5 / 8 s.
  - `dev/test-spectacle-perf.mjs`: the new impact calls.

## Per variant

**cut-in (Wjazd z boku)**
- Build before the hit: the figure lands, gives back (anticipation: a small pull back and squeeze), then snaps in at the clash. This replaces the dead 0.45–0.85 s wait.
- Hold:
  - the rays spin about the focus and keep spinning, with a kick per beat;
  - two hollow ghost-name rows (the name huge, outlined) scroll in opposite directions behind the figure, along the band's angle;
  - linear drift and push to the end.
- The balloon sits inside the band, above the ribbon, and its tail points at the mouth (face finder).
- Rumble words sit in a layer inside the band and fade with it at the exit.
- The impact is the house burst on the name (kept, as the judge asked).

**drop (Spadający kadr)**
- New settled layout: the name runs **vertically along a yellow spine** at the left. The letters cascade down the spine; the title plate slides in after.
- The left half is a designed **dark field** with halftone and two layers of falling streaks, never the live map. The field slides in from the left and back out at the exit.
- The figure falls out of the sky with a stretch, lands on the hit with a squash and springs back (follow-through).
- The balloon **hangs in on a pivot**: a damped swing, then a slow sway through the hold. It drops and fades at the exit, gone before the field uncovers the map.
- Impact: a **landing** shock (kind `landing`, tone dust: lines, cracks, ring, dots, fade), fully on screen.
- Beats: a figure thump, a ripple through the letters and a hop of the plate; the camera tilt is kept.

**smash (Zbliżenie na oczy)**
- Build: the slit opens on the eyes, then **narrows** as the push accelerates into the hit (the eyes narrowing). A **gleam** sweeps the slit, and a **growl word** plays in the lower bar (LETR, on the shared clock, gone with the bar before the hit).
- At the hit the bars burst apart into a centred splash. Impact: ink and splat (`hit` / `hero`: lines, ink, splat ×3, dots, fade).
- Hold:
  - **anime speed lines** radiate from the face (three seeded sets, boiling: a new set every 110 ms);
  - the push and camera go in linearly, with a kick per beat.
- The balloon pops with squash and stretch, and its tail points at the mouth.
- Exit: the shutter closes, then fades to the scene. The words sit in the stage and are hidden with it.

**page (Plansza komiksu)**
- P1 is no longer a copy of P2's face. It is a **duotone eye close-up** (cream/ink with halftone) with a Ken Burns pan.
- P2 carries the figure.
- P3 is a dark halftone panel that arrives before the hit. It holds a **caption card** in place of a balloon: it stamps in and a cover wipes off the text.
- Impact at the panel junction (ink, cracks, dots, fade).
- At the hit every panel jolts away from the junction. In the hold the beats jolt the panels in turn, with a linear push and drift.

## The ten judge findings

1. **Hold motion at real lengths.** Beats are now scheduled independently (`holdBeats`): 2 at 3.0 s, 3 at 4.5 s, 6 at 8 s (tests assert it). Every variant also has continuous motion that runs to the end: ray spin and ghost rows, streaks and sway, speed-line boil and push, Ken Burns and jolts.
   - Live, stillest 0.5 s in the hold (mean abs frame diff, `ifix/motion.py`):

     | variant | 3.0 s | 4.5 s | 8.0 s |
     |---|---|---|---|
     | cut-in | 1.79 | 1.20 | 0.87 |
     | drop | 2.10 | 0.97 | 0.85 |
     | smash | 3.96 | 1.84 | 1.77 |
     | page | 1.73 | 0.89 | 0.59 |

   - Same metric in the static harness, before → after (4.5 s), measured before the latest smash and page boosts:

     | variant | before | after |
     |---|---|---|
     | cut-in | 0.50 | 1.05 |
     | drop | 0.71 | 0.91 |
     | smash | 0.41 | 0.87 (after the speed-line fix: 1.84) |
     | page | 0.34 | 0.86 |

2. **Words leave with their composition.**
   - Rumble words are played into a word layer inside each variant's composition (LETR `parent`), so they ride it and leave with it. The tests assert every word has left by the exit.
   - drop's balloon now fades while it falls.
   - Checked in the live exit frames of all variants.
3. **Placement and count.**
   - Different words: a repeat is re-seeded.
   - At most two up; they alternate between two spots.
   - Spot search in free space: off the figure's own pixels (alpha mask), the face and neck zone, the balloon, the name and the plate.
   - New this round: boxes come from `L.measure` (standBox, the real standing ink: the 3rd word is about 550×235 px at 1080p, the old estimate was 420×136). There is a 7 % / 5 % edge margin for the camera push (smash's 3rd word was cut by the edge). A word too big for any spot is left out, and two words never stand at one spot at once (test).
   - Remaining nit: in smash 8 s one word's "!" touches the cape's outer outline. It is not on the body.
4. **Impact language per variant.**
   - cut-in: burst on the name;
   - drop: landing shock;
   - smash: ink splash;
   - page: crack at the junction.

   Each is anchored to a variant hit point, held inside the window (`hitPoint`). All were seen fully on screen in the live videos.
5. **Shared settled layout broken.**
   - drop: vertical name on a spine, figure right.
   - smash: centred splash.
   - page: a caption card in place of a balloon, and P1 is an eye close-up, not P2's face.
   - Balloon behaviour now differs per variant:
     - cut-in: typing;
     - drop: hangs and sways, the whole text at once;
     - smash: pop;
     - page: the caption stamp and wipe.
6. **Balloon tails.** They aim at `mouthOf(g)` (face finder → mouth). cut-in's balloon stays inside the band, above the ribbon (no plate straddle). page has no tail (caption). A manual face point was not added: not cheap, and the face finder plus mouth offset was enough on every video.
7. **Empty fields.**
   - drop: designed dark field, no map under the lettering.
   - cut-in no pose: ghost rows and ray spin fill the band.
   - page: P2 carries the figure from its arrival, and P3 is a dark panel that lands before the hit (no map-coloured hole).
8. **smash anticipation.** Accelerating push, slit narrowing, gleam, growl word in the bar.
9. **cut-in pre-hit wait.** The figure's land, give-back and snap fill it.
10. **page frame rate.**
    - At 165 Hz with one client (below), page is at vsync like the others: warm max 12.1 ms, 1 frame over 9.1 ms.
    - The recorder's "unique fps" for page stays around 44 against 50–80 for the others. That number swings run to run (cut-in 45–80), and the headed perf trace shows no missed frames during page's show. So I read it as screencast behaviour, not a page cost.

## Performance at 165 Hz

Setup:
- one headed GM client on lane 1, nothing else running;
- moinen-maps `framePacing=display` (restored to `even`);
- the real show path, lead 1.2 s;
- Omni-Man with pose ("vn" = no pose), 4.5 s;
- budget 6.06 ms.

Tool: scratchpad `crowd-live/tools/perf3.mjs`. Raw JSON is in scratchpad `ifix/perf`, `perf2` and `perf3`.

| run | p50 | p95 | p99 | max | frames > 9.1 ms |
|---|---|---|---|---|---|
| cut-in cold | 6.1 | 6.2 | 12.1 | 42.4 | 12 |
| cut-in warm | 6.1 | 6.2 | 6.2 | 12.2 | 2 |
| drop cold | 6.1 | 6.2 | 6.3 | 12.2 | 6 |
| drop warm (3 runs) | 6.1 | 6.2 | 6.2–6.3 | 12.1–18.1 | 2–9 |
| smash cold (first, gradient gleam) | 6.1 | 6.2 | 6.3 | **78.6** | 6 |
| smash cold (after the fix) | 6.1 | 6.2 | 6.3 | 30.3 | 10 |
| smash warm | 6.1 | 6.2 | 6.2 | 12.1 | 1 |
| page cold | 6.1 | 6.2 | 12.0 | 18.0 | 13 |
| page warm | 6.1 | 6.2 | 6.2 | 12.1 | 1 |
| vn cut-in / drop / smash / page warm | 6.1 | 6.2 | 6.2 | 12.1–12.3 | 2–4 |

- **p50 is at vsync (6.1 ms) for every run**, the same as v1. Warm max is 12.1–12.3 everywhere, except one drop warm run at 18.1 (one unattributed frame at 4.4 s).
- **Cold-only stall found and fixed.** On the first smash in a fresh browser there was a 78 ms frame at about 0.62 s with no main-thread work. It reproduced on a second fresh browser and lined up with the gleam's first composite (a gradient layer). The gleam is now a solid paper bar, and a fresh-browser cold run gives max 30.3 (GL shader compile, as in v1's cold runs).
  - The live videos were recorded before this change, so their smash gleam is the gradient one. The look difference is minimal; I did not re-record.
- **Remaining over-budget frames:**
  - in the lead (before the show): stripe read-backs (`GetImageData`) and LETR's impact frame called ahead (`impact/index.mjs`);
  - in cold runs: GL shader compiles.
- **Against v1** (dev/intro-variants.md): p50/p95 unchanged. Warm max is the same (12.1–12.2). Cold maxima are similar: cut-in 42 vs 30, smash 30 vs 24, page 18 vs 30. drop warm has a few more lead-time read-backs (its new dark field surface).

## Videos (live, lane 1, PL, 1920×1080, recorded as GM "claude")

Folder: `dev/videos/intro-variants/v2/`
- `<variant>-3.0.webm`, `<variant>-4.5.webm`, `<variant>-8.0.webm`: Omni-Man with pose, for cut-in, drop, smash and page;
- `<variant>-nopose-4.5.webm`: Omni-Man without a pose (portrait);
- `<variant>-long-name-nopose-4.5.webm`: "Thaddeus Grayson-Mortimer Niezłomny", long title and long quote, no pose;
- `reel.webm`: the four variants at 4.5 s, back to back.

How I recorded and judged them:
- `dev/record-player.mjs` with timed `api.intro.play(actor, {variant})` calls. Each recording sets `core.language` to `pl` (a client setting, in the recorder's throwaway profile) and reloads.
- Each play was cut from its own start on the shared clock.
- I judged my recordings in motion as 30 fps frame strips, in three rounds.
- What each round found and fixed:
  1. smash speed lines invisible → paper-coloured, wider, more opaque.
  2. drop balloon falling over the map at the exit → fades as it falls. Big 3rd rumble word over the figure (cut-in, page) and off the edge (smash) → measured boxes and edge margins.
  3. A word landing on a leaving word at one spot → per-spot busy times.
- A sticky Foundry notification from TH's own Workshop job notice ("Gdy cię nie było…") sat above the intro in the first take. The recordings clear the notifications before each play. The intro does not lift itself over Foundry notifications; I left that as it was.

## Verified live vs tests only

**Verified live** (lane 1, world `invincible`):
- every variant at 3.0 / 4.5 / 8 s with a pose, and at 4.5 s without a pose and with the long name;
- PL texts;
- payload variant arrives (`variantOut` in every play record);
- LETR impacts and rumble words (engine 1.9.28);
- words leaving with the composition;
- perf at 165 Hz.

**Tests and harness only:**
- 1366×768 and other window sizes (layout tests);
- skip keys, late join and the static version;
- masking;
- rotation and per-character choice;
- preview;
- the player seat. I did not run a second seat this round, to keep within the two-instance limit. The payload path is unchanged from v1, where it was verified.

**Tests:** all 28 `dev/test-*.mjs` pass.

## World changes (all restored)

- Lane 1 world `invincible`:
  - temporary actors Omni-Man, Nolan Grayson and Thaddeus Grayson-Mortimer Niezłomny: deleted;
  - `introRecent`: `[]`;
  - `introLength`: back to 3000;
  - `framePacing`: back to `even`;
  - `spectacleLead`: 1200, unchanged.
- The copied pose `FoundryVTT-1/Data/moinens-talking-heads/poses/omni-man_high.png` and the `poses` folder were removed.
- Released: the lane lease and the slot.
- Stopped: the static harness server and every recorder or driver browser. The lane 1 server was already running before I started, and I left it running.
