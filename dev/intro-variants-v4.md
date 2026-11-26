# Character-intro variants v4: cut-in and smash after the hit

The brief: after the hit, cut-in and smash still showed the old shared layout (the figure on the left, the balloon by the
head, a sound word beside it, the yellow name band across the bottom). v4 makes the whole part after the hit (the settled
frame and the hold, at every length) their own, keeping each one's v3 identity (cut-in = FLIGHT, smash = HEARTBEAT), the
comic style and the same information (picture, name, title plate, quote balloon, pose words, impact). drop and page are
unchanged.

Videos (live, lane 1, Polish UI, not in git): `dev/videos/intro-variants/v4/`
- `cut-in-3.0 / -4.5 / -8.0 / -nopose-4.5 / -long-name-nopose-4.5.webm`, the same five for `smash-`;
- `reel.webm`: cut-in, drop, smash, page at 4.5 s back to back (drop and page re-recorded).

## cut-in v4: RISING SLIPSTREAM (FLIGHT)

**The settled frame.** The panel is no longer a nearly flat band across the middle: it is a FLIGHT PATH climbing steeply
(13 deg, `FLY_BAND`) from the lower left to the upper right. The character rides its upper right end (figure centred at
0.70 W), breaking out of its upper edge and cut by its lower edge. His NAME is on a yellow STREAMER trailing down the path
behind him (`STREAMER`, parallel to the path, tucked under the figure at its upper end, a swallow-tail at its far end in
the lower left); the name is RIGHT-aligned so it ends at him (new `align: "right"` in `layRibbon`), the title plate stands
on the name's left end. The balloon floats OUTSIDE the path, over the dimmed map in the open top-left triangle, its tail
running down-right to his mouth (a slanted floor: `placeBalloonSide` slides it left until it clears the path's edge). A
portrait without a cut-out fills the path's right part, faded to the left (new `fade: "left"`).

Why it is its own: everything reads along one rising diagonal (path, streamer, streaks, hollow name, word fly-bys, the
camera's truck), the figure is top right instead of left, the name is a trailing streamer instead of a ribbon slammed
across the right, the balloon is outside the panel. None of drop (vertical pillar, ledge), smash (letterbox) or page
(gutters) uses a diagonal path or a streamer.

**The motion after the hit.**
- The streamer UNFURLS from him down the path on the hit (scaleX from his end), the name whips in, the plate slides in
  after it.
- He banks into the climb (a lean of about 3 deg, oscillating, plus a bob), the streamer sways a beat after his bank.
- GUSTS (the score's `passes`, irregular 1250/1550 ms): a light band runs down the path, he surges up it, the streamer
  snaps, the balloon flutters.
- BOOSTS (new in the score, `boosts`: none up to 5.5 s, one from 5.5 s, two at 8 s, always clear of the gusts): he
  crouches and surges hard, his two afterimages flash out behind him and fade, the streamer cracks, the camera kicks.
- Streaks and the hollow name stream down the path the whole show; the panel slides slowly down it; the camera trucks
  up it with a slow push.
- The pose's sound words FLY BY down the path (`wordDrift("cut-in", u, { slope })`: in from up the path, slow at rest,
  swept away faster and faster); they stand above the streamer, free to break out a little over the path's upper edge.
- Exit (the shortest): he winds back and shoots off the top right; the path, the streamer and the balloon are dragged
  after him up the diagonal.

## smash v4: CINEMA FRAME (HEARTBEAT)

**The settled frame.** The shutter no longer flies off: at the hit the bars burst open only to a LETTERBOX (0.15 H each,
`LETTERBOX`) and stay there. The figure stands centred between them. The NAME is lettered IN the lower bar, yellow on the
black (no yellow strip, an accent drop shadow), centred; the title plate stands up over the bar's edge. The heart's TRACE
(an ECG strip, new `tracePath`) runs in the upper bar on the side away from the balloon, scrolling under a write head that
flashes on each beat. The balloon hangs on the upper bar beside the head (as high as it goes), its tail reaching down to
the mouth. Paper rings pulse out from the chest behind the figure.

Why it is its own: a film frame (black bars, title card lettering in the bar, a monitor trace), symmetric and centred; no
yellow band, no panel edge, nothing slanted. The pre-hit slit and the post-hit letterbox are the same two bars, so the
heartbeat story runs through the whole show: the trace is visible above the slit before the hit and keeps running in
the letterbox after it.

**The motion after the hit.**
- The heart SLOWS DOWN (the release): lub-dub pulses from just after the hit, each gap a fifth longer (300, 360, 432...
  up to 1050 ms), each with its dub (`pulses`, `dubs`). On every lub: the bars squeeze in (and a smaller squeeze on the
  dub), the camera thumps twice, a ring pulses from the chest, the trace spikes, the write head flashes, the name bumps,
  the focus lines switch to another set and flare, the balloon bumps.
- The quote is read in CHUNKS on the lubs (`chunks`: up to three, the balloon pops on the first lub).
- The sound words land on lubs (every other pulse).
- The EYE-CATCH inserts start ON a lub once the quote is read, shorter than v3 (420 + 280 x length share ms): the bars
  snap back to the slit on the eyes with the name riding its bar under them, then the frame opens again. One insert from
  4.5 s (v3: only from about 6 s, the brief's "no insert until ~6 s" is fixed), two at 8 s.
- Exit (as v3): back onto the eyes, the bars close to the slit, a last beat, shut, the scene fades back.

## Files changed

- `scripts/spectacle/intro-layout.mjs`: `FLY_BAND`, `flightBandGeom`, `STREAMER`, `streamerSpec`, `LETTERBOX`; the new
  cut-in and smash compositions; `placeBalloonSide` slides a left balloon along a slanted floor (`room.slide`).
- `scripts/spectacle/intro-score.mjs`: cut-in `boosts`; smash decelerating `pulses` + `dubs`, `chunks`, the inserts
  placed after the quote and on a lub; `wordDrift` cut-in along a slope.
- `scripts/spectacle/intro-v-cutin.mjs`: rewritten after the hit (and the entrance and exit along the diagonal).
- `scripts/spectacle/intro-v-smash.mjs`: rewritten after the hit; `tracePath` (the ECG); the static version shows the
  letterbox.
- `scripts/spectacle/intro-kit.mjs` (additive only, drop and page do not use the new options): `layRibbon` align
  "right"; `figureCanvas` fade "left"; `layBalloon` takes an explicit fit height `room.h`.
- `styles/spectacle.css`: `.mth-in-flow`, `.mth-in-notch`, `.mth-in-ribbon.is-bar ...`, `.mth-in-ecg*`, `.mth-in-ring`.
- `dev/test-intro-variants.mjs`: the "original's numbers" test now checks the cut-in's own path and streamer (comment
  says why), plus the smash letterbox ribbon; two new tests (v4 scores; v4 mounts: streamer, notch, unfurl, name in the
  lower bar, trace in the upper bar, rings, letterbox rest, chunks, the static letterbox).
- No new strings (no lang changes).

## Performance (lane 1, ONE headed GM client, 165 Hz, moinen-maps framePacing=display while measuring, restored to "even")

Budget 6.06 ms. Show 4.5 s with Omni-Man (pose) / no pose (`vn-`); intervals from 0.3 s before the show to 1 s after it.

| run | v4 p50 / p99 / max (ms) | over 9 ms | v3 p50 / max |
|---|---|---|---|
| cut-in cold | 6.1 / 12.0 / 36.4 | 13 | 6.1 / 36.3 |
| cut-in warm | 6.1 / 6.2 / 18.1 (re-run: 12.2, 12.1) | 2 | 6.1 / 12.2 |
| cut-in no pose warm | 6.1 / 6.2 / 6.3 | 0 | 6.1 / 12.1 |
| smash cold | 6.1 / 6.3 / 12.2 | 3 | 6.1 / 12.1 |
| smash warm | 6.1 / 6.2 / 12.1 | 1 | 6.1 / 12.1 |
| smash no pose warm | 6.1 / 6.2 / 12.1 | 3 | 6.1 / 12.2 |

p50 is on the vsync everywhere; smash is at v3's level (a single doubled frame at most). The warm cut-in 18.1 was one frame
at show 25 ms with the main thread idle (GPU), not reproduced in two re-runs (12.2 / 12.1).

**The cut-in cold frame (36 ms) is NOT reduced.** A fair A/B (each in its own fresh session, cold then warm):
- with the rip impact frame: cold max 36.4 (show 745 ms), spikes at 55, 273 (shader compile, `GetProgramiv` 25 ms), 745,
  1774, 3119 ms;
- rip replaced by speed lines: cold max 30.4 (show 744 ms), the same spikes at 744 / 1768 / 3118 ms.

So the rip frame is not the cause: the cold frames sit at the same show times with or without it, the main thread is idle in
them (GPU/compositor work, first use of a layer), and v3 had them at the same times (745, 1732, 3119). They happen once per
session (warm runs show none). The rip stays (no visible gain from dropping it); the temporary A/B switch is removed. Finding
the GPU first-use (likely the first composite of the clipped, rotated band layers) needs a GPU trace and was not done.

## Verified live vs by tests only

Live (lane 1, Polish UI, recorded as a player and judged on 30 fps frame strips): cut-in and smash at 3.0, 4.5 and 8.0 s
with the pose; no pose 4.5 s; the long Polish name without a pose 4.5 s (THADDEUS GRAYSON-MORTIMER NIEZŁOMNY fits the
streamer and the lower bar, the long Polish quote fits both balloons); drop and page at 4.5 s in the reel (unchanged look).
Perf as above.

Tests only: the static (reduced motion) versions (smash shows the letterbox, cut-in the settled path); the score numbers at
all lengths 2.5-8 s (boost / insert counts, pulse spacing, chunk timing, nothing overlapping on one node); a frame-kind
picture (no bank rotation); ultrawide / narrow windows (geometry tests only); 2.5 s (score test only, not recorded).

All `dev/test-*.mjs` pass (test-intro-variants: 19 tests).

## What is not clean

- The cut-in cold first show has GPU-idle frames of 24-36 ms (as v3); not fixed, see above.
- Smash's ECG trace and the chest rings are subtle at table distance; the heartbeat reads mainly from the bar squeeze and the
  camera thumps.
- Both balloons still appear empty and type in (smash in chunks on the lubs, cut-in letter by letter); at 3 s the quote is
  read only briefly before the exit.
- Cut-in rumble words: only one word stands at a time (two spots added, at 8 s the second one rarely gets room), and a word
  may break a little over the path's upper edge (allowed on purpose).
- The cut-in exit at 3 s is quick; the streamer and balloon leave with him in about 0.3 s.
- `dev/videos/` is not in `.gitignore` (it shows as untracked): leave it out of the commit or add an ignore line.
- Lane test residue removed: test actors, the copied pose file on lane 1 (`FoundryVTT-1/Data/moinens-talking-heads/poses/`),
  settings back (introRecent [], introLength 3000, framePacing even, language en); slot and lane lease released.

