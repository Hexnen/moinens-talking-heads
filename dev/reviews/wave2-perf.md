# Wave 2: VS crowd live check (part A) and spectacle perf re-measure (part B)

Base HEAD bdd63a0, 2026-11-25, live on lane 1 (127.0.0.11:30001 GM `claude`, 127.0.0.13:30001 player Test Gracz 1, world
`invincible` = lane copy). plus-ultra junction pointed at the main folder (0.20.16) for the run and restored after;
moinen-maps on lane 1 stays `C:\mmwt-tactics` (LETR from there). Nothing committed.

## Part A: VS crowd roster, live

### How

- Player seat recorded headless (`dev/record-player.mjs`, Test Gracz 1, fresh profile = cold browser cache) while a headless
  GM wrote the shows to the world setting (the real path: prepare in the lead, mount, clash, exit). Two clients, no third.
- Shows (6 s each): **6v8 names** (heroes 6: 3 front + 3 roster panels, Dupli-Kate x4; foes 8 + more 9: 3 front, 5 panels
  with Iguana x3 and GDA soldiers x12 on the mystery-man icon, and a "+9" panel), **6v8 long names** (four 33-39 character
  names), **4v4 names**, **1v1 names**, **6v8 eye strips**. At **1600x900** and **1280x1024**.
- Extra checks on one player seat (`playLocal`, screenshots at fixed show times, measured DOM boxes): cold pictures
  (cache-busted URLs, lead 300 ms), late join 2.5 s into the show (warm and cold), static mode (`spectacleMode = static`,
  the reduced-motion path), 1366x768.
- Looked at in motion: contact sheets every 0.4-0.5 s plus a motion-energy line per 100 ms, and full-resolution crops.

### Found and fixed

| # | What I saw (before) | Fix |
|---|---|---|
| A1 | **Whole show as silhouettes on a seat whose pictures arrive after the mount.** First show on a fresh player at 1280x1024: all 14 figures and panels were mystery-man silhouettes for the full 6 s (the show reached the seat 721 ms into a 1200 ms lead; pictures ready 331 ms after the start in a repeat). The names VS had no late fill (only the eye strips had `lateFill`). A late joiner with a cold cache saw the same. | `lateFigures` (look-vs): every front/back figure and roster panel drawn as the silhouette while its picture loads is swapped in when the picture arrives (220 ms fade over the pinned stand-in, none in the static version), ONE per 80 ms look so a cold bake (~7 ms) never stacks in a frame; group echoes are rebuilt, breathing carries over at its current time; stops at the exit. Seen live: silhouettes at 0.25 s, all filled by 1.5 s (cold, lead 300 ms). |
| A2 | **"VS" over the foe lead's face.** At 1280x1024 the S covered half of Battle Beast's face (VS at 62 %); at 1600x900 it touched his helmet. | `crowdVsPlace` (vs-layout): the word's lettering (measured live: 0.75 of its size above its middle on the S side, 0.82 below) goes under both front leads' chins and above their captions; it shrinks (to 0.8 at most) when a window has no room for both; floor stays 62 %. Chins are measured on the leads' pictures (`picChin` on the alpha profile: whole figure = top fifth, bust = half a head under the eyes), the same in prepare (which now awaits the two lead pictures first) and mount; geometric fallback without a picture. |
| A3 | **VS sat on the lead caption** after A2 at 1280x1024: "BATTLE BEAST" wrapped to two lines on the stage-width caption (W x 0.22) and the S hid its first letters. | In the crowd tier the front LEAD's caption is wider (`leadCapWidth`: W x 0.3; solo 0.36 and the stage 0.22 unchanged), and the caption room under "VS" comes from the names (`capLines`, char width measured live on the Titles face: 0.36-0.44 em). Live: one-line "BATTLE BEAST", VS glyph box 521-920 px vs caption top 859 at 1280x1024 with the S's ink above it, face clear. |
| A4 | **Long names on roster captions** wrapped to 3-4 lines and covered the whole panel (Machine Head and the GDA silhouette fully hidden), and "x4" / "x12" wrapped onto a line of their own. | `cellCaptionSize`: the size shrinks toward the 20 px floor until the name + xN fit two lines of the caption; CSS clamps the name to two lines (ellipsis past the floor) with the xN beside the last line (`flex-wrap: nowrap`, last-baseline). Live: at 1600x900 all four long names fit in two lines at ~20 px; at 1280x1024 they end in an ellipsis; short names keep their size. |
| A5 | **Big-haired / hunched whole figures lost the face** in a panel (Dupli-Kate: a panel of hair, face under the caption). | `cellFit` whole figure 2.7 -> 2.35 panel heights, top 0.1 -> 0.06: face visible (Dupli-Kate), Kursk / Iguana / Machine Head show head and chest. Busts unchanged. |
| A6 | **"+N" panel empty for ~1.2 s:** the panel popped in before the clash, its "+9" only slapped on after the captions. | The "+N" lands 170 ms after its own panel. |

### Checked, fine

- **Mystery-man silhouette** (GDA x12) in a panel: reads as a "?" head; caption and xN fine. Leaning poses (Battle Beast,
  Atom Eve, Iguana) crop to the head through `headU`.
- **4v4**: one panel per side in the corner, front row big; VS clear of Battle Beast's face after A2. **1v1**: unchanged
  look (not crowd tier), VS at 50 %, faces clear.
- **Eye strips 6v8**: unchanged code; equal band heights, eye line in the middle, eyes only, "+1" / "+25" and "x4" badges.
- **Late join** 2.5 s in (warm): seeks to the hold, captions and panels in place. Cold late join: silhouettes swap in one by
  one after the join (A1).
- **Static mode** (reduced motion): everything cut in at 0.1 s, same places, VS at its crowd place, strips fine.
- 1366x768: VS between chins and captions, captions one line.

### Not verified / left

- A bust as a crowd-tier foe lead (face low in the figure) with the window too short for both: "VS" then stops at the
  caption limit and can still cover the lower face; no such cast was played live.
- Panels baked for the silhouette size are not re-baked at the panel size until the swap (normal cost of the swap).
- GM-side seats and 60 Hz seats were not recorded for part A (the player view only).

### Webms (player view, after the fixes)

`C:\Users\santa\AppData\Local\Temp\claude\48dc353776a1781e\157e03a1-c212-4488-af5f-a72ab212e5d0\scratchpad\crowd-live\out\`:
vs-6v8-names, vs-6v8-long, vs-4v4-names, vs-1v1-names, vs-6v8-eyes, each `-1600x900.webm` and `-1280x1024.webm`
(the "before" set is in `..\before\`).

## Part B: perf, wave 2

### Setup

- ONE Foundry client while measuring: a headed Chrome GM seat (`claude`, lane 1) on the 165 Hz monitor, viewport 1904x1000
  @ dpr 1, a temp profile. No recorder, no second tab. moinen-maps `framePacing = display` for the runs (idle rAF 163.9 Hz,
  p50 6.10 ms); restored to `even` after every session (checked in the log). Budget 6.06 ms; "over9" = frames over 9.1 ms
  (at least one missed vsync); "missed" = the sum over those frames of round(ms / 6.06) - 1.
- The real path: the GM writes the show to the world setting, `prepareLook` in the 1200 ms lead, mount, clash, exit. Window:
  0.3 s before the write until 1 s after the end.
- **Cold** = `Page.reload` first (first show after load); **warm** = the same show again. Each scenario x temp run twice
  (24 runs before, 24 after, same order).
- Attribution: a Chrome trace of the same window. Page time is mapped to the trace by a `performance.mark`, and every frame
  over budget is listed with the main-thread work in it (JS by function@file:line, plus raster, GC and GPU waits).
- Scenarios:
  - VS 2v2 names; VS 6v8 crowd (names, roster panels, x3/x12, +N); VS 5v5 eye strips (real actors through the adapter:
    strips, frames and defaults mixed);
  - intro with pose; intro without pose;
  - the queue "intro then VS" (wave-2 item T8: the 6v8 VS is written while the intro plays, so its bake runs during the
    intro).
- Tools (scratchpad, not in the repo): `crowd-live/tools/perf2.mjs` driven by `drive.mjs`; JSON per run in
  `crowd-live/perf/{base,after,after2,ab}/`.

### What ran in the frames over budget (before)

| # | Work | When | Cost | Whose |
|---|---|---|---|---|
| B1 | **Panel bake** (VS `bakePanelStep`, intro `panelStep`): one layer of the window-size panel per idle slot, then `getImageData(0,0,1,1)` to raster it now. The read-back waits on the GPU process (`ReadbackImagePixels` / `CommandBufferHelper::Finish`, 2.5-8.7 ms) plus 5-6 ms more. | lead, -1190 to -1080 ms | 1-3 frames of 12-18 ms per show, in 23 of 24 runs | TH |
| B2 | **LETR impact paint-ahead** (`impact/index.mjs:570/644`, called by TH's `impact-ahead.mjs`): 7-12 ms of JS plus a 5-6 ms read-back. | about -1000 ms (VS) / -950 ms (intro) | 2-3 frames of 12 ms (once 18) in every show | moinen-maps LETR |
| B3 | **Mount** (`player.mjs:215` timer: building the DOM, 4-6 ms), forced style/layout and the PIXI ticker in the same frame. | +6 ms | 0-1 frame of 12 ms | TH + map ticker |
| B4 | **Queue (T8): VS mount right at the intro's end.** At 165 Hz the intro never leaves the >= 8 ms idle slot `bakeIdle` waits for, so the queued VS bakes nothing during the intro. Its mount then finishes the panel (11-15 ms frame), and LETR's late impact paint-ahead runs 18 ms later (MessagePort, 8-12 ms: an 18-24 ms frame). | intro end, +4500 ms | 2-3 frames of 12-24 ms | TH bake gate + LETR |
| B5 | Main thread idle, the PIXI ticker waiting for the GPU (`WaitForAvailableEntries`, up to 19 ms) right after the start. | +12 to +180 ms | 0-1 frame, 12-30 ms | GPU/compositor at the show's start; not attributable to a function |
| B6 | moinen-maps GL warm (`GLES2 GetProgramiv` 21-26 ms). | +500 ms, cold only | 1-3 frames, 12-30 ms | moinen-maps |
| B7 | Foundry `updateTimestamps` (`foundry.mjs:129601`) + a 4-8 ms layout, about every 10 s. | anywhere | 1 frame, 12-18 ms | Foundry core |
| B8 | GC (MajorGC 19 ms once; incremental marking 20 ms once), `Frame::Detach` after the 5v5 end, one 14 ms style recalc. | random | rare | V8 / Chrome |

### Fix

- **P-W2-1: panel bake in stripes** (`look-vs.mjs` `bakePanelStep`, `look-intro.mjs` `panelStep`,
  `bake-budget.mjs` `stripeRows` / `stripeStep`).
  - Each layer is painted in horizontal stripes on whole canvas rows (VS 6 stripes, intro 8). Each stripe is clipped and
    read back, one stripe per idle slot, every stripe of a layer before the next layer. The finished canvas is the same
    picture.
  - Checked live in the page with the module's own `paintPanel` (4 windows / sides / dpr 1, 1.5, 2):
    - the halftone and vignette layers are byte-identical;
    - the ray layer differs only in edge anti-aliasing (0.5 % of channels, at most 9/255), from Skia's path AA under a
      clip. Not visible.
  - In the lead the VS bake is now 36 idle slots instead of 6, and the intro 24 instead of 3. Both finish well inside the
    1200 ms lead, and the mount still finishes whatever the lead left (as before).
- **Tried and dropped:**
  - An adaptive switch to whole layers after a slow step. In this lead the slow part is the read-back waiting for the GPU
    process, not raster area: a whole layer read back in a quiet page costs 2-4.7 ms.
  - **Same-session A/B** (30 warm runs, modes interleaved): lead bake frames per VS were
    - whole layers 1-2 in 8 of 10 runs;
    - the adaptive switch 1-2 in 8 of 10;
    - one stripe per step 0 in 10 of 10.
  - `createImageBitmap` instead of the read-back: just as synchronous here (2.1-3.5 ms per layer), and it left more of
    the raster to the first displayed frame (6 vs 2 ms). Not used.
- Tests: `dev/test-spectacle-crowd-live.mjs`, "panel bake stripes" (stripeRows covers the canvas on whole rows; clip per
  stripe; layer order; stripeStep walk; both looks use it). All `dev/test-*.mjs` pass.

### Numbers, before -> after (165 Hz, ms; two runs each, separated by ";")

p50/p95/p99/max and over9 per run. "bake frames" = over-budget frames in the lead's panel-bake window (B1). "missed" =
missed vsyncs over the whole run.

| Scenario | Temp | Before p50/p95/p99/max, over9 | After p50/p95/p99/max, over9 | Bake frames | Missed |
|---|---|---|---|---|---|
| VS 2v2 names | cold | 6.1/6.2/6.3/24.3, 10; 6.1/6.2/6.2/12.2, 6 | 6.1/6.2/6.2/30.3, 10; 6.1/6.2/6.2/12.3, 5 | 2+2 -> 0+0 | 16+6 -> 14+5 |
| VS 2v2 names | warm | 6.1/6.2/6.2/12.2, 4; 6.1/6.2/6.2/12.2, 5 | 6.1/6.2/6.2/18.1, 4; 6.1/6.2/6.2/12.2, 4 | 0+1 -> 0+0 | 4+5 -> 5+4 |
| VS 6v8 crowd | cold | 6.1/6.2/6.2/18.2, 9; 6.1/6.2/6.2/18.1, 7 | 6.1/6.2/6.2/12.1, 6; 6.1/6.2/12.1/12.2, 17 | 2+2 -> 0+6 | 11+9 -> 6+17 |
| VS 6v8 crowd | warm | 6.1/6.2/6.3/12.2, 6; 6.1/6.2/6.2/18.2, 5 | 6.1/6.2/6.2/12.2, 5; 6.1/6.2/6.2/12.3, 4 | 2+0 -> 0+0 | 6+6 -> 5+4 |
| VS 5v5 eye strips | cold | 6.1/6.2/6.3/12.2, 9; 6.1/6.2/6.3/30.3, 11 | 6.1/6.2/6.3/12.2, 5; 6.1/6.2/6.3/30.3, 6 | 2+2 -> 0+0 | 9+14 -> 5+10 |
| VS 5v5 eye strips | warm | 6.1/6.2/6.2/18.1, 6; 6.1/6.2/6.3/24.3, 10 | 6.1/6.2/6.3/18.2, 4; 6.1/6.2/6.2/18.0, 4 | 2+2 -> 0+0 | 7+17 -> 6+5 |
| Intro with pose | cold | 6.1/6.2/6.3/24.1, 8; 6.1/6.2/6.2/12.2, 6 | 6.1/6.2/6.3/24.2, 6; 6.1/6.2/6.2/12.2, 4 | 1+2 -> 0+0 | 10+6 -> 8+4 |
| Intro with pose | warm | 6.1/6.2/6.2/18.1, 4; 6.1/6.2/6.3/12.3, 5 | 6.1/6.2/6.2/12.1, 2; 6.1/6.2/6.2/12.1, 3 | 1+2 -> 0+0 | 5+5 -> 2+3 |
| Intro without pose | cold | 6.1/6.2/6.2/12.1, 5; 6.1/6.2/6.3/12.2, 5 | 6.1/6.2/6.2/12.1, 4; 6.1/6.2/6.2/12.2, 4 | 1+2 -> 0+0 | 5+5 -> 4+4 |
| Intro without pose | warm | 6.1/6.2/6.2/12.1, 4; 6.1/6.2/6.2/12.1, 3 | 6.1/6.2/6.2/12.2, 3; 6.1/6.2/6.3/12.1, 3 | 1+1 -> 0+0 | 4+3 -> 3+3 |
| Queue intro then VS | cold | 6.1/6.2/6.3/24.2, 13; 6.1/6.2/6.3/24.2, 14 | 6.1/6.2/6.2/24.0, 8; 6.1/6.2/6.2/24.3, 6 | 2+2 -> 0+0 | 18+19 -> 12+11 |
| Queue intro then VS | warm | 6.1/6.2/6.2/24.2, 8; 6.1/6.2/6.2/24.3, 5 | 6.1/6.2/6.2/18.2, 8; 6.1/6.2/6.2/18.2, 6 | 3+1 -> 2+0 | 12+9 -> 10+8 |

**Totals over the 24 runs:**

- panel-bake frames in the lead: 46 -> 8;
- missed vsyncs: 211 -> 158 (-25 %).

The 8 that remain come from two runs in which every stripe's read-back waited about 8.4 ms on the GPU process:

- in "VS 6v8 crowd cold" (2nd run), 6 frames of 12 ms;
- in "queue warm" (1st run), 2.

That session state was not reproduced in the A/B (0 in 10). It is the one regression case: there, the bake costs more
12 ms frames than one layer per slot did, but each frame misses one vsync instead of two. The other maxima are B2/B5-B8,
not TH bakes: 30.3 = GL warm or the GPU wait at the start, 24 = the queue mount.

p50 and p95 are unchanged at 6.1 and 6.2: frame pacing holds outside the spikes.

**Compared with wave 1** (dev/reviews/wave1-perf.md):

- The 54-60 ms raster spikes of wave 1 (CSS panel gradients, P2) and the 27-29 ms `warm()` decodes (P1) stay gone.
- The worst TH frame in a single show is now the mount at about 12 ms (B3).
- The queue case: B4 below.

### Not fixed (reported)

- **B2, LETR impact paint-ahead** (2-3 frames of 12 ms in every VS and intro). The work is moinen-maps' `impact/index.mjs`
  (lane 1 runs `C:\mmwt-tactics`); TH only calls it ahead (`impact-ahead.mjs`). The fix would be on the LETR side: a
  finer split, or no synchronous read-back.
- **B4, the queue's VS mount at the intro's end:**
  - an 18-24 ms frame (the mount finishing the panel and figures in one go), then LETR's late paint-ahead 18 ms later;
  - cause: `bakeIdle` asks for a >= 8 ms slot while a show is on screen, which 165 Hz never gives;
  - possible change: a smaller `minMs` now that a stripe is small, but a read-back can still wait ~8 ms on the GPU, so it
    would move the frame into the intro rather than remove it;
  - left as is for a decision.
- B5 (GPU wait at the start), B6 (moinen-maps GL warm, cold only), B7 (Foundry `updateTimestamps` + layout), B8 (GC): not TH
  code.

### Not verified

- A 60 Hz seat and a player seat were not measured in part B (the GM seat only, as before).
- The striped bake was not checked on a real hi-dpi screen (only in-page canvases at k = 1.5 and 2).
