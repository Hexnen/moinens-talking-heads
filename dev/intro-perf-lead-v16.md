# Intro lead v16: the mount frame and the reveal raster, 2026-11-28

Status: **the mount got cheaper, and the mount frame (M, about -300 ms) went from 5 of 53 cold plays to 1 of 62.** The intro looks the
same: the look signatures of all 7 variants match with the fixes on and off (DOM, inline layout styles, every animation, canvas
pixels). **Item 2 (the dropped frame at the start of super's show) did not happen in this session in either arm** (0 of 53 before, 0 of
62 after; v15 saw it in 4 of 10 super plays). The fix for it works as designed (the GPU now paints the intro's layers before the
reveal), but the frame counts cannot show it. **The goal (no lead frame over 6.06 ms) is still not met:** the LETR frame (L, -800..-1000)
is in about 70 % of cold plays in both arms. LETR was left untouched as the brief said.

Nothing is committed. Everything new sits behind one switch: `localStorage mth.leadV16 = "off"` turns all of it off (the "before" arm).

Budget: 6.06 ms per frame (165 Hz). Metric: the cold first play, with a fresh Chrome profile for each trial. Times are in ms relative to
the show's start.

## Causes

### 1. The mount frame (about -300 ms)

The premount task (player `mount` -> `mountIntro` -> `V.mount`) builds the intro DOM and then fits text. Measured in the page (cold,
`exp/base-*`): page 7.7 ms (V.mount 7.1, of which 6.0 in layout reads), cut-in 4.1-4.9, smash 4.0, collage 3.6, press 3.3, super 2.6,
drop 2.1. Added to Foundry's canvas tick in the same frame, page and cut-in went over budget.

Two things made the reads slow:
- **First use of a font size.** Chrome caches font data per size. The first layout of Comic text at a new pixel size costs ~0.6-0.9 ms
  cold, ~0.1 ms after, whatever the text. `fitQuote` walks down a ladder of up to 8 sizes, so a cold fit paid this several times.
- **Whole-document style/layout.** Each `offsetWidth` / `offsetHeight` read in the fitting loops (`layRibbon`, `layBalloon`,
  `layCaption`, collage `layName`) forces style and layout. The intro root's `contain` does not stop the style recalc of the whole
  newly inserted intro subtree, and each step of a loop invalidates it again.

### 2. The dropped frame at the start of super's show (+25..+40 ms)

The premounted root sits at exact opacity 0 until the show starts. At exact 0 Chrome never paints or rasters the subtree (CDP LayerTree:
paint count 0 on every intro layer at -100 ms). So all raster happens at the reveal frame, including `.mth-in-dim`, a full-window radial
gradient (~3 ms to raster). v15's trace of the reveal showed `RendererRasterWorker` 3.9 + 5.2 ms with an idle main thread.

## Fixes (all in `scripts/spectacle/`)

1. **Warm the fit sizes ahead** (`intro-kit.mjs`: `quoteLadder`, `fitWarmSizes`, `fitWarmStep`, `fitScalesOf`; used by `look-intro.mjs`
   `prepare` and by `stand-warm.mjs` `warmFits`). The ladder of sizes `fitQuote` can try is laid out once per size, in a hidden host with
   the same classes and a glyph string (Latin + Polish + digits + punctuation), one size per idle slot. Stand-warm does it at load for the
   window's height; `prepare` tops up for the show's height. Nothing is shown; the host is removed right away.
2. **Measure in a hidden mirror** (`intro-kit.mjs`: `liftMount`, `landMount`, `lifted`; `look-intro.mjs` `mountIntro`;
   `intro-v-collage.mjs` `layName`). During `V.mount` the root is `display: none`, so building the DOM triggers no style work. Each
   fitting block is moved for its reads into a mirror of its ancestor chain (`cloneNode(false)`: same classes, same inline styles and
   custom properties, `visibility: hidden`) and put back in its original place afterwards. Only that block's style is computed per read,
   not the whole intro. If the block is not inside the lifted root (or anything throws), the old code path runs as before.
3. **Paint the layers ahead of the reveal** (`player.mjs`: `PRERASTER_OPACITY = 0.001`, `rasterPlan`; `look-intro.mjs` comic looks
   `rasterAheadMs: 150`). A second animation pinned to the show clock holds the root at opacity 0.001 for the last 150 ms of the
   premount, then the usual exact-0 hold ends at 0. Chrome paints and rasters the layers then (LayerTree at -100 ms: 18 paints vs 0),
   so the reveal frame only composites. The logo intro is unchanged. 0.001 of any colour is under half a step of 8-bit colour, so no
   screen pixel changes (see Checks).

After the fixes (in the page, cold, `exp/fix-*`, `exp/lift-*`): page 3.0-3.4 ms, cut-in 3.2-3.7, smash 2.9, collage 2.3; the reads went
to 0.4-1.2 ms. A 25 us CPU profile of a cold cut-in mount (`exp/prof-cutin.json`, `tools/prof.mjs`) puts the remaining 3.1 ms into
DOM building (`createElementNS` / `setAttribute` / `append` in `layoutText`, `streaksSvg`, `ribbonEls`, `holdKeys`) plus 0.6 ms of
the one remaining measure. That is under budget on its own; I did not split it further.

## Result

Method as in v15: lane 1, one client, a 1600x900 window (inner 1584x892), introLength 4500, real art (the lane pose is a copy of
`omni-man_high.png`), fresh profile per trial, all 7 variants, GM and player, 3 cold plays per arm. Before = b* (`mth.leadV16 = off`),
after = a* (the default).

Clusters (trials out of 3 with an over-budget lead frame there): P play call (-1100..-1250), L LETR's painting (-800..-1000), M the
mount (-250..-350), S an over-budget frame in the show's first 200 ms. "clean" = no lead frame over 9 ms. Made by
`perf/lead-v16/tools/table.mjs` (`perf/lead-v16/table.md`).

| variant | seat | before | after |
|---|---|---|---|
| cut-in | GM | P0 L1 M0 S0 clean 2/3 max 12.1 | P0 L2 M0 S0 clean 1/3 max 18.1 |
| cut-in | player | P0 L1 M0 S0 clean 2/3 max 12.2 | P0 L1 M0 S0 clean 2/3 max 12.2 |
| drop | GM | P0 L3 M0 S0 clean 0/3 max 18.2 | P0 L3 M0 S0 clean 0/3 max 12.2 |
| drop | player | P0 L3 M0 S0 clean 0/3 max 12.1 | P0 L3 M0 S0 clean 0/3 max 12.2 |
| smash | GM | P0 L0 M0 S0 clean 3/3 max - | P0 L1 M1 S0 clean 1/3 max 12.1 |
| smash | player | P0 L2 M1 S0 clean 1/3 max 18.2 | P0 L0 M0 S0 clean 3/3 max - |
| page | GM | P1 L3 M2 S0 clean 0/3 max 18.2 | P0 L3 M0 S0 clean 0/3 max 12.2 |
| page | player | P0 L1 M0 S0 clean 2/3 max 12.1 | P0 L1 M0 S0 clean 2/3 max 12.1 |
| collage | GM | P0 L3 M1 S0 clean 0/3 max 12.2 | P0 L3 M0 S0 clean 0/3 max 18.2 |
| collage | player | P0 L3 M0 S0 clean 0/3 max 12.1 | P0 L3 M0 S0 clean 0/3 max 12.2 |
| super | GM | P0 L3 M0 S0 clean 0/3 max 12.1 | P0 L3 M0 S0 clean 0/3 max 12.2 |
| super | player | P0 L2 M0 S0 clean 1/3 max 12.1 | P0 L3 M0 S0 clean 0/3 max 12.1 |
| press | GM | P0 L3 M0 S0 clean 0/3 max 18.1 | P0 L3 M0 S0 clean 0/3 max 12.2 |
| press | player | P0 L1 M0 S0 clean 2/3 max 12.1 | P0 L1 M0 S0 clean 2/3 max 12.2 |
| all | both | P1 L29 M4 S0 clean 13/42 max 18.2 | P0 L30 M1 S0 clean 11/42 max 18.2 |

Pooled with the extras (super GM/player 4 per arm, page GM 3 per arm, interleaved, `x-*`) and the 9 extra after-plays (`a4-*`):

| | plays | M (mount) | S (show start) | L (LETR) | clean |
|---|---|---|---|---|---|
| before | 53 | **5** | 0 | 35 | 17 |
| after | 62 | **1** | 0 | 42 | 19 |

- The M frames before: `b2-gm-page` 12.1@-296, `b3-gm-page` 12.1@-296, `b3-gm-collage` 12@-301, `b3-pl-smash` 12.1@-302,
  `x-b1-gm-page` 12.1@-308. After: `a3-gm-smash` 12.1@-302.
- One after-play had a frame at a new place: `a2-gm-super` 12@-123. That is inside the new pre-raster window (-150..0). It did not
  come back in the other 61 after-plays (11 of them super). Not traced; it may be the pre-raster landing in a busy frame.
- 5 vs 1 is a real drop in rate but small numbers (about p = 0.1). The in-page mount times above are the firmer evidence.

### How the batches ran (read before trusting the arms' pairing)

- The first A/B batch had a bug: `l-ab.txt` was written with CRLF, so the mode arg was `off\r` and every trial ran with the fixes ON.
  Those 46 plays are kept as after-plays (b1 -> a3, b2 -> a4; `ab-on-only.log`). The before arm then ran in a second batch (`l-ab2.txt`,
  with the missing after-cells interleaved), about 40 minutes later on the same build. So before and after are not fully interleaved;
  the extras (`l-redo.txt`) are.
- 6 before-plays ran under outside load (hundreds of show drops, 66-243 ms frames, `show max null`); moved to `contaminated/` and redone.
  Lanes 2 and 3 (other agents' servers) were up the whole time; another agent was queued for the slot near the end.
- 2 after-plays had no frames at all (`n: 0`: the page's rAF did not run); moved to `invalid/`.

### LETR (L) is back in most plays, in both arms

v15's gpu arm had L in 1 of 42 plays. Here it is in 29-30 of 42 in **both** arms, at the same place (-830..-990, 12-18 ms). It does not
come from this change (the off arm has it as much). I did not look into it (LETR was out of scope). It may be machine state (the other
lanes, load) or a change made between v15 and now. **This is now the main lead frame.**

## Checks

- **Look identity** (`tools/sig.js`, `runsig.sh`, `cmpsig.mjs`; `perf/lead-v16/sig/`): for each of the 7 variants, one fresh GM Chrome
  with the fixes off and one with them on, a fixed show id. At show +40 ms: the whole intro DOM with every inline style (the fitted
  sizes and positions included), all WAAPI animations (keyframes, timing, start), pixel hashes of every canvas under the root and of the
  stand-in, LETR's word calls: **identical in all 7.** At +1200 ms the DOM again: identical except one element in cut-in, smash,
  collage and press, a LETR letter in flight (its per-frame JS transform). Two more off runs (`off2-*`) differ from the first off run in
  the same element by the same amount, so that is sampling time, not the change.
- **Opacity 0.001** (`tools/pix001.mjs`, `exp/pix001.json`): screen captures with a full-window layer at 0.001 (white, black, the dim
  gradient, a stripe pattern) differed from the base capture no more than the base differs from itself a moment later (the screen is not
  still: 47k-255k changed pixels either way). At 0.003 the layer shows (0.73-1.33 M pixels). Arithmetic: 0.001 x 255 = 0.26 < 0.5 of a
  step. The capture timing tool `leadpix.mjs` turned out useless (a capture takes ~200 ms) and is not used as evidence.
- Unit tests: `dev/test-intro-lead-v16.mjs` (new): `quoteLadder` against `fitQuote`'s sizes, fit scales, `fitWarmStep` /
  `fitWarmSizes`, `lifted` in place / mirrored / fallbacks / a throw inside, `rasterPlan` limits, the switch, source pins.
  **All 44 `dev/test-*.mjs` files pass.**

## Verified / not verified

Verified:
- the mount cost in the page, before and after, per variant (cold, in-page timers and a CPU profile);
- the layer paint before the reveal (CDP LayerTree, 0 -> 18 paints at -100 ms);
- the look identity (signatures, 7 variants, GM seat);
- the M rate on cold plays (5/53 -> 1/62, small numbers);
- node tests.

Not verified:
- **that the super show-start drop is gone**: it did not happen in either arm here, so the frame data cannot tell;
- the look identity on the player seat, other window sizes, no pose, long names/quotes (not run; the code paths are the same);
- the single new frame at -123 ms (`a2-gm-super`), not traced;
- the LETR frames (out of scope, see above);
- skills: I did not read the design skills listed in the common file (impeccable etc.); this was perf-only work with no look change.

## Files

- Code: `scripts/spectacle/player.mjs`, `look-intro.mjs`, `intro-kit.mjs`, `intro-v-collage.mjs`, `stand-warm.mjs`;
  test `dev/test-intro-lead-v16.mjs`.
- `perf/lead-v16/`: `a*` / `b*` the table's trials, `x-*` extras (`x-t*` traced pilots), `p1-*` pilots, `contaminated/`, `invalid/`,
  `before-summary.txt` / `after-summary.txt` / `extras-summary.txt`, `table.md`, batch logs, `sig/` the signatures, `exp/` in-page
  experiments, layer snapshots, the CPU profile, the opacity check; `tools/` (trial.sh and batch.sh with mode arg on|off, sum / table,
  exp16*.js, layers.mjs, prof.mjs, sig.js / runsig.sh / cmpsig.mjs, pix001.mjs, leadpix.mjs). Raw traces were in the scratchpad.

World state restored: the test actor deleted, introLength back to 3000, the show setting cleared, the pose copy removed, lane 1
stopped, its lock cleared, the lease and the slot released.
