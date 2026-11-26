# Intro variants: blind judge (agent intro-judge, 2026-11-26, commit 2a29e10)

Material: `dev/videos/intro-variants/*.webm` (1920x1080, 30 fps container; the capture has about 25 unique frames/s, so every 6th frame is a duplicate. That comes from the recorder, not the module). Method:
- 10 fps contact sheets of every video, plus 30 fps strips around each beat (entrance, hit, hold, exit);
- per-frame difference curves for the whole video;
- phase-correlation tracking of the face, balloon, name and rumble words through the hold (1.7–4.4 s);
- full-res settled frames and zooms (4.2 s).

I formed the view below before reading `dev/intro-variants.md`. Where the notes claim something the video contradicts, the finding says so.

Times are video times. The show starts at about 0.27 s (first plate frame) and the default length is 4.5 s.

## How the hold actually moves (all variants)

Tracking across 1.7–4.4 s:

| variant | element | drift |
|---|---|---|
| cut-in | name | ~9 px/s |
| cut-in | rumble word | ±3 px jitter |
| drop | figure/face | ~10 px/s (tilt) |
| drop | name | ~12 px/s |
| drop | rumble word | **0 px, completely still** |
| smash | face | ~7 px/s push |
| smash | name, rumble words | still |
| page | close-up (Ken Burns) | ~12 px/s, slowing to a stop |
| page | P2 face | ~12 px/s until ~3.3 s, then **still** for the last second |

No per-beat camera kick shows up in the difference curves. The only spikes in the hold are new rumble words arriving (smash and page at ~2.5 s and ~3.4 s).

This fits the code: `introExtras` creates beats only when there is room after the quote has been "read" (`room = X − 450 − beatMs − read`). At 4.5 s with an 8-word quote that room is gone, so **the hold beats never fire at the default length**. The world itself runs at `introLength` 3000, which leaves even less room.

So in every variant, once the typing ends (~2.45–2.7 s), there are **~1.6–1.8 s of nothing but a 7–12 px/s drift** before the exit. On a 1080p screen that reads as a frozen frame. This confirms the orchestrator's "drop/page nearly static", and it applies to cut-in too. It breaks the owner rule that longer means more motion, not longer stillness.

---

## cut-in (Wjazd z boku): 6.5/10

Proven, clean and readable. It is also the reference the others copy, so its weaknesses are inherited.

- **0.45–0.85 s:** the figure has landed and the band is set, then ~0.4 s of near-stillness before the speed lines.
  - The anticipation is too long and too even. It reads as a wait, not a wind-up.
  - Direction: either compress it, or fill it with a building action (a creeping push, rays starting to spin, a small hold-and-shake) so the speed-line release pays off.
- **0.87–1.45 s:** the impact package fires on the name, and it reads well:
  - speed-line flash, then a yellow star with black shards, then a blue halftone ring, then a blue star, then smoke puffs.
  - Fine here. See the variety verdict, because all four use exactly this package.
- **2.45–4.25 s:** dead hold (see above). The only things alive are the HRROMM jitter (±3 px) and a 9 px/s ribbon drift.
  - Direction: real hold beats that fire at 4.5 s and at 3.0 s, such as a second rumble word, a balloon "breath", a ray spin, a name re-stamp or a slow figure push. Hold beats must not depend on room left over after reading.
- **Balloon tail:** the balloon sits right of the raised hand. Its tail is a small notch on the left edge, at hand/forehead height, not at the mouth.
  - With the portrait (nopose) the tail clearly points at the cape top (the author's open question 1).
  - Direction: use the face finder here too.
- **Exit 4.27–4.77 s:** the band slides out cleanly. But **HRROMM! is left over the map for 2–3 frames (~4.7 s)** after the plate has gone, because the word fades on its own clock instead of riding its plate.
  - Direction: rumble words belong to the plate layer and leave with it, or are cut at the exit start.

## drop (Spadający kadr): 6/10

The best entrance of the set. But the settled screen is half a bare map, and the hold is the stillest of all.

- **0.40–0.90 s, the entrance:** the pillar falls with acceleration and a small give, then the figure rises into it. The easing is good, with a clear weight change. Keep it.
- **0.90–1.00 s:** a short hold, then the speed lines and a ribbon slam from the left. Good rhythm.
- **1.0–1.45 s, the impact package:**
  - It fires at the **left screen edge**: the blue ring at ~1.2 s is cut by the frame.
  - It is the same package as cut-in.
  - Direction: give drop its own impact, a landing/ground shock (dust and a crack line along the ribbon, a vertical shockwave down the pillar) that matches "a panel falls".
- **Settled layout (1.5 s on):**
  - The left ~55% of the screen is the dimmed live map. Foundry UI and the "GAME PAUSED" banner show through behind KRROMM! and around the balloon.
  - The intro reads as a sidebar over the table, not as a show moment. Readability of the balloon is fine (it is opaque). The rumble word on a busy map is muddy.
  - Direction: give the left side a designed field (a second slim panel, a darker halftone wash, or the ribbon carrying a wider band) so the composition is fully authored.
- **KRROMM! is the only rumble word, and it does not move at all** (0 px drift for 2.8 s). Its right end touches the pillar border/cape.
  - The notes say "each beat ripples the letters" and "the hold tilts the camera". The tilt exists (~10 px/s). The ripple never appears (no beats; see above).
  - Direction: rumble words with life (a jitter or slow growth, a second word on a beat), placed where they read as the pillar's sound, not floating in the map area.
- **2.5–4.3 s:** dead hold (1.8 s).
- **Exit 4.3–4.8 s:** the pillar lifts and falls out (good, it mirrors the entrance). The balloon fades early. **KRROMM! is orphaned over the map 4.55–4.75 s.** A lone yellow ribbon chunk stays bottom-right at ~4.7 s, which is acceptable.
- **The balloon tail points at the face** (it uses the face finder). Correct.

## smash (Zbliżenie na oczy): 6/10

The strongest idea and the most different opening. It is also the one with the clearest defects.

- **0.27–1.2 s, the eye slit:** the letterbox close-up on the eyes is a real anime eye-catch and very different from the other three.
  - But it holds ~0.9 s with only a slow pan (~3 diff units/frame, a few px/s). For anticipation that long it needs escalation, for example:
    - a slow push that accelerates into the cut;
    - a gleam or eye-narrowing (frame swap) right before the smash;
    - a low rumble word in the black bars.
  - Direction: escalating anticipation, not a constant pan.
- **1.2–1.3 s, the smash out:** the bars fly apart with speed lines and the zoom-out lands. Excellent, the best single beat in the set.
- **1.3–1.65 s, the impact package:** it centres on the ribbon **over the figure's pelvis/legs**, so the burst covers the figure body for ~0.35 s. It is the same package again.
  - Direction: a smash-specific impact (a hard white/black impact frame, an ink splash outward from the eyes' position) that does not sit on the figure.
- **1.7 / 2.5 / 3.4 s, the rumble words:** HRROMM!, then KRRROOMM!, then a bigger KRRROOMM! build a **staircase stack** climbing up the left side.
  - The same word appears twice (an echo). The words touch each other.
  - The top two overlap the **cape and the outstretched arm**. The top word sits right under the balloon edge.
  - At 1080p it reads as clutter and a misprint, not escalation.
  - Direction: different words for each beat (or one word that grows and replaces itself), placed in free space with clearance from figure and balloon, never more than two on screen.
- **2.7–4.35 s:** after the last word there is ~1 s of only a 7 px/s push. Not as dead as cut-in/drop, but the hold still ends flat.
- **Exit 4.37–4.75 s:** the shutter closes to black. **All three rumble words stay on the black frame (4.5–4.6 s) and then float over the map until ~4.75 s.**
  - This is the clearest bug in the set: the shutter "closes" yet its content is outside it.
  - Direction: words end when the shutter closes (they sit inside the slit/composition layer). This answers the author's open question 2: yes.
- **The balloon** is top-left with its tail at the hand/face. Correct.

## page (Plansza komiksu): 5.5/10

The most ambitious layout and the one that would freshen the rotation most. The execution has several composition faults.

- **0.30–0.45 s:** P1 (the face close-up) slides in. Then **0.6–0.85 s: P2 is an empty sunburst panel for ~0.25 s** before the figure pops in, and **P3 stays a transparent hole showing the dimmed map until ~1.15 s.**
  - The page assembling looks unfinished rather than staged.
  - Direction: each panel arrives with its content (or the empty panel gets an intentional reveal motion, such as a wipe-in of the figure), and P3 arrives as a solid panel early.
- **The close-up and the full figure are the same pose and the same face.** The viewer sees Omni-Man's face twice, about 600 px apart. The two faces compete, and the balloon (in P3) belongs to neither.
  - Direction:
    - P1 should be a different read: an extreme detail such as the eyes or the fist, a mirrored or tighter crop with a different angle, or the title/kicker as a caption panel;
    - or P3 should be a narrative caption box instead of a speech balloon.
- **1.1–1.45 s, the impact package:** it fires at the ribbon's left end, **cut by the left screen edge** (the yellow star at 1.1 s and the blue ring at 1.2 s are half off-screen).
  - The smoke puffs at ~1.4–1.55 s cross the P1 close-up's moustache/chin.
  - Same package as the others.
  - Direction: a page-specific hit (panel borders crack or shake, an ink stamp on the gutter), kept on-screen and off the faces.
- **Balloon tail (settled, 1.6 s on):** the tail points right, at the P2 gutter/the figure's hip. It points at neither mouth, and the P1 mouth is *above* the balloon.
  - Direction: the tail aims at the P1 mouth (up), or the balloon goes in P2 next to the figure's head.
- **2.4 / 3.4 s, rumble words:** HRRRROMM! twice, stacked and **overlapping each other**.
  - They cross the P1/P2 gutter and lie over the figure's shoulder, chest and arm. The upper word's "M!" touches the **jaw/chin of the P2 face** (zoom at 4.2 s).
  - The notes say they "go in P2, left of the figure" and "never sit on the face". The video contradicts both.
  - Direction: one SFX word per panel in that panel's free space, with a face exclusion zone that includes chin and neck. If a word is meant to break the gutter, it does so deliberately and only once.
- **Hold:** the close-up Ken Burns and the P2 push slow to a stop around 3.3 s, so the last second is the stillest part.
  - The notes promise that "beats jolt the panels in turn". No jolt is visible (no beats fire).
- **Exit 4.35–4.75 s:** the panels scatter one by one. It is a nice exit and different from the rest. **But the rumble words outlive their panels and float over the map 4.6–4.75 s.**
- **Frame rate:** the capture shows ~20–22 unique frames/s for page vs ~25 for the others in the same session. It could be recorder load, but page is the heaviest look. Verify on a lane before trusting it.

---

## Edge videos

**long-name-no-pose (drop): 6.5/10**
- The long name "THADDEUS GRAYSON-MORTIMER NIEZŁOMNY" fits the ribbon in one line and stays readable.
- The long title kicker is small but legible. The 3-line PL quote is readable and the tail aims at the face. Good fitting.
- With no pose there are no rumble words at all. The hold is then only a tilt (2.6–4.3 s), so it is effectively a still frame.
- The left half is bare map (as in drop), with Foundry UI ("Watching" bar, tokens, the "GAME" banner) right under the balloon.
- Same impact package, partly off-screen at the left edge.

**nopose (cut-in with the portrait): 5/10**
- The flying portrait sits left. The tiny balloon "MYŚL, MARK!" straddles the plate's top edge, half over the map.
- **Its tail points at the cape, not the mouth.**
- The right ~55% of the band is an empty sunburst for ~3 s, with no rumble words (no pose) and no other motion than the drift.
- The composition looks unfinished and the hold is static.
- Direction:
  - when there is no pose, use the empty field: a larger name treatment, a title card, a second beat of lettering, or a scaled-up/centred figure;
  - the balloon must sit fully inside the plate or fully outside it, never straddling the edge.

---

## Variety verdict

**Partly varied. Four different openings and exits, but two settled compositions and one shared middle.**

- **Entrances and exits are genuinely different:**
  - band slide;
  - falling pillar with rising figure;
  - eye slit with smash out;
  - page assembly;
  - band slide-out, pillar lift-and-fall, shutter close, panel scatter.
- **The settled state collapses to two layouts.**
  - drop, smash and page all settle as: figure in the right half; balloon upper-left (page: mid-left); name on a yellow ribbon lower-left; rumble words left of the figure.
  - cut-in is the mirror (figure left, balloon right, name centre).
  - The orchestrator's observation is confirmed.
- **The middle 2.5 s is the same choreography in all four:**
  1. the identical impact package (speed-line flash, yellow star with black shards, blue halftone ring, blue star, white puffs) on the name, with the same timing (~0.45 s);
  2. the identical name pop and kicker stamp;
  3. the identical balloon (white bar grows, then word-by-word typing at the same cadence);
  4. the identical rumble-word look and entrance (fade and grow, same font);
  5. the identical drift-only hold.
- **On the 10th intro of an evening** the first ~1 s will still feel fresh. From the hit onward the audience will recognise "the same thing again".
  - The impact package is the most memorable element and is repeated verbatim, so it is what makes the set feel samey.
- **Same style:** yes. All four clearly read as one show: plate with rays and halftone, ink-outlined figure, yellow ribbon, condensed type, cream rumble lettering, white balloon, accent red. There is plenty of headroom to vary *within* that language without losing it.

## Prioritised fixes (directions only)

1. **Hold motion that actually fires at the real lengths (3.0 s world setting, 4.5 s default).**
   - Today no hold beats fire, and every variant ends with ~1.6–1.8 s of drift-only stillness (page's last second is fully still).
   - Beats must be scheduled independently of "room after reading". Each variant needs its own hold life:
     - drop: the pillar breathes, plus a second word;
     - smash: a push with kicks;
     - page: panels jolting in turn;
     - cut-in: ray spin plus a re-stamp.
2. **Rumble words leave with their composition.**
   - smash: words on black and then over the map after the shutter closes (4.5–4.75 s).
   - page, drop and cut-in: words orphaned over the map for 2–5 frames at exit.
3. **Rumble-word placement and count.**
   - No echoed duplicates (smash KRRROOMM ×2, page HRRRROMM ×2), no word-on-word overlap (page).
   - Keep words off the figure's body and off the face *including the chin* (page touches the P2 jaw; smash covers the cape and arm).
   - At most two on screen, with a free-space search that excludes figure, face and balloon.
4. **A per-variant impact language instead of the one shared burst package.**
   - Examples: drop = a landing shock along the ribbon/pillar; smash = a hard impact frame or ink splash from the eyes; page = panel crack, gutter shake or ink stamp; cut-in keeps the current burst.
   - Keep each impact fully on-screen (drop and page are cut by the left edge) and off the figure (smash covers the legs) and off faces (page puffs over the P1 chin).
5. **Break the shared settled layout.**
   - At least one new variant settles differently: a centred splash, figure left with name on the right, a vertical name along the pillar, or a caption box instead of a balloon.
   - In page, P1 must not repeat the same face as P2 (use a different detail or a caption panel).
   - Also vary the balloon behaviour per variant: whole-pop vs typing, a caption box, a tail from a different side.
6. **Fix balloon tails:**
   - page aims at the hip/gutter instead of a mouth;
   - cut-in/nopose aims at the hand or cape (use the face finder);
   - the nopose balloon straddles the plate edge.
7. **Fill the empty fields:**
   - drop's left half is a bare live map with Foundry UI under the lettering, in every drop and in long-name;
   - nopose leaves ~55% of the band empty with no motion;
   - page shows an empty P2 for 0.25 s and P3 as a map-coloured hole until 1.15 s.
8. **smash slit anticipation (0.27–1.2 s):** escalate it (an accelerating push, a gleam or eye-narrowing, a sound word in the bars) instead of a constant slow pan.
9. **cut-in pre-hit wait (0.45–0.85 s):** compress it or give it a build.
10. **Verify page's frame rate on a lane** (~20–22 unique fps in the capture vs ~25 for the others).

## Notes vs video

- "Rumble words never sit on the face" (notes): false for page (the jaw at 4.2 s).
- "page: rumble words go in P2, left of the figure": the video shows them over the figure and across the gutter.
- "each beat ripples the letters" (drop) and "beats jolt the panels" (page): not visible at 4.5 s, because no beats are generated.
- Author's open question 2 (smash words at shutter close): yes, they should end when the shutter closes. In the video they visibly float on black and over the map.
