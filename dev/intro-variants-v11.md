# Intro variants v11: per-variant polish (cut-in, drop, smash, page) (2026-11-27)

Scope: the known weaknesses of v10 in cut-in, drop and page, plus the shared "static hold" critique (A7) in all four. Owner
decisions at the end of `dev/intro-critique-impeccable.md` respected (no new gadgets, one jolt per hit, the name owns the
peak). Not committed.

Clips: `dev/videos/intro-variants/v11/` (the v10 set for all four variants: 3.0, 4.5, 8.0, nopose-4.5, colors-a-4.5,
colors-b-4.5, long-name-nopose-4.5; `reel.webm` 15.9 MB VP9 = the four 4.5 s clips; `reel-colors.webm` 26.3 MB = the eight
colour clips). Before/after frames: `dev/screenshots/intro-v11/`. Test art: Omni-Man pose (temporary copy) on "Szara
Wampirzyca", no-pose Najemnik, long name "Thaddeus Grayson-Mortimer Niezłomny" (Kurierka renamed, prototype token too).
v10 clips used English quotes ("Think, Mark!"), v11 Polish ones, so the balloon/caption sizes differ between before/after.

## 1. drop: blue ovals at the feet (the "ink dust")

- **Cause:** `dustPlumes` drew two filled, symmetric half-ellipses in the accent colour; scaled out on the release they read
  as two blue blobs for half a second.
- **Fix:** `dustStrokes(w, h, seed, n)` (pure, exported, intro-v-drop.mjs): 5 seeded, tapered quadratic wedges per side,
  from his feet outward, irregular lengths, rising slightly, paper colour, no outline. One path. New track: shoot out in
  two frames on the release, flatten along the floor, gone at +340 ms. Test: thin (length > 6x root), inside the box, on
  their side, irregular, seeded (`dev/test-intro-v11.mjs`).
- Frames: `drop-dust-before.png` / `drop-dust-after.png` (0.4 s from the hit, 30 fps, feet crop).

## 2. page: the caption beat showed a cropped piece of cape

- **Cause:** the P3 view (`pageViews`) framed the caption panel alone; the strip of P2 it caught across the gutter was his
  cape and hand, his head was off the right edge.
- **Fix:** `p3TwoShot(W, H, P, g, ribBottom, ribL, opts)` (pure, exported): the view holds the page's bottom and takes the
  caption at its left and, across the gutter, his head and shoulders at its right; its top edge never cuts the name's
  ribbon; the caption is pushed right by at most 0.12 W. The beat then gets a gentle push (1.035, drifting toward him)
  instead of PUSH_MAX, which would cut the head again.
- **Iteration 2:** the first version only accepted a full head margin (1.35 head radii above the face). On the real cutout
  (`kind: "cut"`, face at y 0.35 H, just under the ribbon) no view fit, so the clip silently kept the old cape view (the
  first play in a fresh browser measures the silhouette `kind: "sil"` with a lower face, which is why a live probe showed a
  shot while the recording did not). Now the top edge may come down to the hair (the face, 0.6 head radius, always inside);
  the fullest margin that clears the ribbon wins. Tests cover both cases and the "ribbon under his head: no shot" case.
- Frames: `page-twoshot-before.png` / `page-twoshot-after.png` (3.0 s, 4.5 s clip). Checked in pose 3.0/4.5/8.0, nopose,
  long name: the face reads in the right panel in all of them; his hair is cropped by the top edge with the cutout pose.

## 3. All four: the moving hold (critique A7)

- **Cause:** each hold was the hit's settle followed by near-still layers: drop's hold was almost frozen (0.82 mean
  luma activity), smash pulsed between still and the beats.
- **Fix (no new elements):** one continuous glide from the release to the exit, the planes at their own rates, plus
  breathing on the figure. Pure helpers in intro-kit.mjs (one insertion): `holdU` (an eased hold share), `glideKeys`,
  `breathKeys`.
  - cut-in: the camera trucks up the path through the hold; he, his ghosts and his balloon keep pace (`along(pace*u)`), so
    he holds his place while path, streaks and streamer slide on (pace up to 0.035 W, bound by the title's room).
  - drop: the far panel slides toward the balloon's side and pushes in (1.05 -> 1.12; the slide is clamped inside the
    overscan on the side it uncovers), the sound words slide against it (0.035 W), he breathes from the feet (period 1.8 s),
    the camera pushes toward his head (1.04 + 0.04 k).
  - smash: the rays panel slides and pushes (1.03 -> 1.13, clamped the same way), he drifts against it, the sound words
    (new `near` wrapper) slide further, the focus lines slide between him and the panel; the balloon rides sideways with him.
  - page: breathing on the figure through the hold (period 2.2 s); the camera plan is otherwise unchanged.
- **Bug found and fixed in iteration 2:** smash's balloon disappeared for the whole hold (it was placed by
  `glideKeys(..., bAt)`, whose second argument is the time, so `bAt(u, t)` moved it thousands of px down). Then the
  balloon's upward drift pushed a long quote against the top edge; it now slides sideways only.
- Measured (4.5 s clips, hold 1.6-4.0 s; "activity" = mean abs luma diff per frame at 192x108; "drift" = mean / min diff
  between frames 0.5 s apart at 384x216):

  | variant | activity v10 -> v11 | drift mean v10 -> v11 | drift min v10 -> v11 |
  |---|---|---|---|
  | cut-in | 6.25 -> 6.29 | 30.5 -> 31.7 | 15.2 -> 17.4 |
  | drop | 0.82 -> 1.04 | 14.4 -> 16.0 | 10.4 -> 13.3 |
  | smash | 4.70 -> 4.74 | 20.2 -> 21.9 | 9.2 -> 12.1 |
  | page | 10.31 -> 9.08 | 39.0 -> 41.0 | 16.2 -> 17.3 |

  The stillest half-second rose in every variant (drift min); page's per-frame activity fell because its caption beat
  now pushes gently instead of hard. Frames: `hold-<variant>-before.png` / `-after.png` (four frames across the hold).
  The motion is slow by design (a glide, not events); these numbers say it moves, not that it reads as one energy curve.

## 4. cut-in: the name over the band's moving notch end

- **Cause:** the title's pre-pose for the unfurl was `translateX(-0.6em) scale(1.5,1) skewX(14deg)` about the slam
  origin: stretched leftward, its first letters lay over the swallow-tail notch while the band unfurled.
- **Fix:** `unfurlShift(ox, th, sx, k)` (pure, exported): the pre-pose is `translateX(unfurlShift + 0.03 th) scale(1.3, 1)
  skewX(10deg)`, shifted right exactly enough that the stretched, skewed first letter never sits left of its rest start.
  Test: the bound over origins and sizes.
- Frames: `cutin-unfurl-before.png` / `cutin-unfurl-after.png` (4 frames before the hit). Checked also on the long name
  (two lines) and on the exit (the band leaves with the name; the notch stays clear).

## First-play perf: cut-in (after the v10b fit change and v11)

Lane 1, one client at a time, fresh Chrome profile per session (cold = run 1), framePacing=display, 165 Hz (6.06 ms),
introLength 4500.

| session | show max (cold) | show drops (cold) | p99 | warm show max | lead frames > 1 vsync (cold) |
|---|---|---|---|---|---|
| GM fresh 1 | 6.3 | 0 | 6.2 | 6.2 | 18.1 @-925, 12.1-12.2 @-956..-889, 12.1 @-296 |
| GM fresh 2 | 6.3 | 0 | 6.2 | 6.3 | 30.2 @-895, 18.2-18.3 @-938/-865, 12.1 @-296 |
| player (`--here`) | 6.3 | 0 | 6.2 | 6.3 | 18.1 @-937, 12.0 @-961 |

The show itself is clean (every frame within one vsync). The lead frames sit at the known slots (LETR's paint ahead about
-930, the premount -300); they are before the show starts. v10's final had 12 ms there, earlier v10 baselines 24 ms; the
30.2 ms one is **not traced**, its cause is not verified. No WARM_VERSION bump: v11 adds no new kind of draw (only
keyframes and one path).

## Files

- Mine: `scripts/spectacle/intro-v-cutin.mjs`, `intro-v-drop.mjs`, `intro-v-smash.mjs`, `intro-v-page.mjs`.
- Shared, one insertion: `scripts/spectacle/intro-kit.mjs` (`holdU`, `glideKeys`, `breathKeys` after `contactKeys`;
  opt-in, nothing else calls them).
- Tests: `dev/test-intro-v11.mjs` (new), `dev/test-intro-v10.mjs` (the plumes test removed, pointing to v11). All 39
  `node dev/test-*.mjs` pass.
- No new strings (nothing user-facing added).

## NOT done / notes

- **Page, no-pose P1 close-up** shows only hair for the portrait art (the shared face finder's guess for portraits); same
  kind of "figure must read" problem, but in the shared kit, not touched.
- **Page with the cutout pose:** the two-shot crops the top of his hair (by design of the iteration-2 fallback).
- **Smash, long quote:** the balloon sits flush with the top edge of the window (layout, pre-existing; not drifting now).
- **LETR's slam drawing** runs off the left edge in cut-in (LETR's, not touched).
- **Cold picture:** one recording of cut-in long-name (first clip after renaming the prototype token) mounted the "?"
  silhouette instead of the picture; a re-record was correct. Not investigated.
- Lead-frame spike of 30 ms (above) not traced.
- The hold amounts (glide distances, breath 2.8 % / 1.8-2.2 s, two-shot push 1.035, max caption shift 0.12 W) are my
  provisional choices; no judge was run.
- Other sizes (1920x1080, 1280x720, 2560x1440) were not recorded for v11; `p3TwoShot` is tested at all four sizes in
  pure tests only.
- Housekeeping: Edge headless would not start on this machine during the session (cdp-drive used `--chrome chrome`);
  four hung Edge processes I had started were killed and their profiles removed. An older orphaned Edge
  (`mm-drive-edge-OgFurZ`, started 21:10, not mine) is still running.
- World restored: pose flag, intro flags removed, Kurierka name and token name, introLength 3000, introRecent as found;
  the copied pose file deleted; lane 1 stopped and released; slot given back.
