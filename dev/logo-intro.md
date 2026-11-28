# Logo intro ("Przelot"): a 10 s film-title splash

A new show kind, `logo`: 10 s, played for everyone in sync, skippable like the other shows. The camera stands at the
edge of a speedster's fight in a dark city at night. You never see her, only her light tearing past the lens out of
focus, an explosion off frame, quicker and quicker passes. Then everything is sucked into the middle, a breath of dark,
a sonic boom, and the logo stands in the white of it. It comes into focus, she circles it once, a sheen and a glint
cross it, and her last pass drags it out of frame.

Clips (all with sound): `dev/videos/logo-intro/`
- `reel.webm` (20.8 s, 7.2 MB, VP9 + Opus): the live GM take over the table, then the same film with a square logo.
- `live-gm.webm`: recorded live on lane 1 (GM seat, `api.logo.play`), from 0.4 s before the start to 0.4 s after the end.
- `render-invincible.webm`, `render-square-logo.webm`: the real renderer drawn offline at exact 30 fps frame times
  (`dev/render-logo.mjs`), for judging frame by frame. `render-invincible-sheet.png` has one frame every 1/3 s.

## Beat sheet (seconds; `BEATS` in `scripts/spectacle/logo-score.mjs`, copied to `dev/logo-intro/beats.json` for the mixer)

| t | Picture | Sound |
|---|---|---|
| 0-0.35 | Fade from the table to black, 2.39:1 scope bars slide in | Silence, then the fight heard muffled through a wall (low-passed bed) |
| 0.9, 1.25 | Two far glints, tiny gold zips high on the right | Two far, high-passed zips |
| 1.6-2.0 | Pass 1: a big gold streak tears low across the frame, near and out of focus (white core, filaments, sparks) | Her pass, panned left to right |
| 2.6 | Explosion off frame right: an amber flood from the edge, embers thrown over the field, camera shake | The meteor's crack and blast; the bed starts opening up (its low-pass sweeps up) |
| 3.55-4.82 | The rally: six passes from all sides, each quicker than the last; bokeh pulses with each; two distant thuds (3.8, 4.4) | Six zips, alternating pans, louder each time; two low-passed slams |
| 4.9-5.42 | The inhale: the field is pulled into the middle and shrinks, her light spirals inward | A reversed boom tail swelling in |
| 5.42-5.5 | A breath of black (exposure down) | A gap of near silence (~50 ms) |
| 5.5 | The boom: white flash, shock ring that warps the picture, sparks burst out; the logo stands backlit in the white | The sonic boom + the score's hit, a second boom under it, a crack on top |
| 5.5-6.25 | Rack focus: the logo comes sharp, the field goes softer and dimmer | The boom's tail |
| 5.78-7.05 | She circles the logo once (behind it); the rim light on its edges follows her | A pass circling (pan follows) |
| 6.6-7.12 | A sheen band crosses the logo and ends in a glint star on its upper right | A reversed sizzle swelling into a tick |
| 7.1-8.9 | The hold: the logo lit, embers rise past it, a far zip at 8.05, a second glint at 8.4 | The score under the logo (the only place the film's music is used on purpose), a far zip, a tick |
| 8.95-9.27 | The exit: her last pass in front of the logo, right to left; the logo is dragged and smeared after her and gone | The last pass, panned right to left |
| 9.55-10 | Fade back to the table | Fade |

## How the references were translated

GTA V (`dev/videos/ref-logo/gta5-intro.webm`): its intro is darkness, out-of-focus city lights pulsing with
off-screen events (sirens, gunshots), a headlight streak, a warm flash, and the logo resolving out of it, all locked to
the sound. Taken: the structure (dark, events heard before they are seen, bokeh that reacts to them, a streak, a flash,
the logo resolving, a streak takes it out), the long lens look (defocused discs with hard aperture edges, cat's eye at
the edges, anamorphic flare, grain, 2.39 bars), and the idea that the sound drives the picture. Not taken: no Rockstar
or GTA logo, star, mark, colour scheme of the police lights or any shot.

Eternals, Makkari (`makkari-speed.webm`, from 2:07): her speed is a golden streak with a white core, amber sparks and
thin crackling filaments, with booms when she breaks the sound barrier. The police red/blue of GTA became gold against
steel blue: her light against a cold night. All sounds are hers (see below).

## How it is drawn (`scripts/spectacle/logo-gl.mjs`, `logo-score.mjs`)

- `logo-score.mjs` (pure, no DOM): every light of every frame as a function of time: the bokeh field (28 lights), far
  glints, the explosion and its embers, the thuds, the passes (trail capsules, white core, filaments, shed sparks), the
  inhale spiral, the boom's sparks, the orbit, rising embers; the camera (breathing, push-in, shakes); the logo's state
  (focus, smear, rim light position, halo, sheen, glints, flash, shock ring); exposure, cover and bars. Allocation-free,
  0.06 ms a frame in node; at most ~160 lights.
- `logo-gl.mjs` (WebGL2, one canvas reused for every show): lights as instanced capsules / bokeh discs into a half-res
  HDR target (RGBA16F; an 8-bit fallback with a scale), a bright pass at 1/4 that also contains the lit logo, a
  four-pass horizontal anamorphic streak, a dual-filter bloom pyramid, and a final pass: shock-ring warp, chromatic
  aberration, the logo (12-tap defocus + smear, a bevel key light, a rim lit from her position, light wrap, a back halo,
  the sheen band, glint stars), ACES tone map, vignette, 24 fps grain, the bars, the show's opacity.
- Any logo: transparent PNG / WebP, wide or square. `fitLogo` sizes wide logos by width and square ones by height,
  always inside the bars; the glint points are picked from the logo's alpha (its upper right and upper left edges). The
  texture gets a transparent border so blur, halo and edge reads spread outside the picture's box. Checked with the
  Invincible logo (3.1:1) and a square d20 logo, at 16:9 and 21:9 windows (`render-square-logo.webm`).

## Sound (`assets/sounds/logo-intro/logo-intro.ogg`, 10 s, Opus 160k, -15.4 LUFS, peak -1.0 dBFS)

Cut and mixed from the Eternals clip only (YouTube "Makkari Powers & Fight Scenes | Eternals", 2:05-2:45, the local
file `dev/videos/ref-logo/makkari-speed.webm`; file second s = YouTube 2:05 + s). Built by `dev/logo-mix.py` (numpy /
scipy / librosa): a harmonic/percussive split (HPSS) so the film's score stays low under the effects, time-varying
filters, equal-power pans, an expander, a synthetic room reverb, a reversed boom, loudness to -15 LUFS and a limiter.
The full edit list with source times is in `assets/sounds/logo-intro/ATTRIBUTION.md` (and `dev/logo-intro/mix-layers.json`
from the last run). No dialogue: the clip's possible voice spots (8.5 s, 34.5-35.5 s, 37.0-37.7 s) are not used.
Rebuild: `node dev/logo-beats.mjs` then `python -I dev/logo-mix.py`.

In play: decoded once (at world load, see below), started as an AudioBufferSource through Foundry's interface volume
(`game.audio.interface.gainNode`), scheduled with `getOutputTimestamp` so the file's 0 is heard on the picture's 0. The
look is premounted 450 ms before the start (player.mjs `premountMs`), so the start is scheduled ahead, not late. A seat
that joins late starts the file at its offset. A seat that has not clicked yet (Foundry has no audio context before a
gesture) gets the picture without sound, like every Foundry sound.

## Trigger, settings, skip

- GM: the clapperboard button in the Talking Heads scene controls ("Play the logo intro for everyone"), the keybinding
  "Logo intro: play for everyone" (no default key, GM only), or `game.modules.get("moinens-talking-heads").api.logo.play()`.
  `api.logo.preview(img?)` plays it on this seat only; `api.logo.stop()` stops it for everyone.
- World setting "Logo intro: picture" (file picker, images; empty = the Invincible logo).
- Skip: a click skips it on that seat, Shift+click (GM) or `api.logo.stop()` for everyone, as the other shows. Static
  mode ("spectacleMode": static) and reduced motion show one still of the lit logo for the show's length.
- Warm-up: once per page at world load (idle, 4 s after ready, not while a show runs, respects `mth.gpuWarm` = off):
  the renderer, the logo texture, the decoded sound, every pass drawn once at the window size, then a 4 px corner at
  1/250 opacity for 6 frames so the compositor has drawn the layer once.

## Files

New: `scripts/spectacle/logo-score.mjs`, `logo-gl.mjs`, `logo-intro.mjs`; `assets/sounds/logo-intro/logo-intro.ogg` +
`ATTRIBUTION.md`; `dev/test-logo-intro.mjs`, `dev/logo-beats.mjs`, `dev/logo-mix.py`, `dev/render-logo.mjs`,
`dev/record-logo.mjs`, `dev/perf-logo.mjs`, `dev/logo-intro/` (beats.json, mix-layers.json, render.html, perf results).
Small insertions in shared files: `show-state.mjs` (kind + length), `cast-pure.mjs` (payload), `player.mjs` (look kind,
no intro sound for it), `show-writer.mjs` (`opLogo`), `index.mjs` (api, registration, warm-up), `lang/en.json`,
`lang/pl.json`, `dev/perf-intro-run.mjs` (`--module`, `--gesture`, maps-free info line; defaults unchanged).

## Verified

Live on lane 1 (world "invincible", GM "claude", player "Test Gracz 1"), fresh Chrome profiles:
- GM `api.logo.play()`: plays, no console errors, sound started with offset 0, scheduled 0.38-0.45 s ahead (`live-gm.json`).
- The scene-control button exists in Talking Heads (between Hide and Settings) and plays the show; `api.logo.stop()` ends it.
- The setting is a FilePathField (IMAGE) with the right name; the keybinding is registered, GM only.
- A click skips it on the seat (`end: "skipped"`); static mode shows the still (frame checked); settings restored.
- Player seat: local play (`api.logo.preview`) with sound, measured below.
- Offline renders of both logos at 1600x900, 1920x1080 and 1680x720 (21:9), looked at frame by frame (two rounds of
  fixes after looking: a too-bright, too-busy bokeh field; beaded trails; a rectangular plate and vertical streaks from
  the halo; a box-shaped rim on the defocused logo; the boom's first frame not yet white; the logo too small).
- `node dev/test-*.mjs`: all pass (12 new tests in `test-logo-intro.mjs`).

First-play perf (cold: a fresh Chrome profile per session, one client, 1584x892 window, 165 Hz display, budget 6.06 ms):

| Seat | Run | p50 | p99 | max | frames over 9 ms | renderer CPU per frame |
|---|---|---|---|---|---|---|
| GM, no sound context | cold | 6.1 | 6.2 | 12.1 | 1 (at 3.24 s) | 0.1 ms (max 0.4) |
| GM, with sound | cold | 6.1 | 6.2 | 6.2 | 0 | 0.1 ms (max 0.3) |
| Player, local, with sound | cold | 6.1 | 6.2 | 12.0 | 1 (at 0.70 s) | 0.1 ms (max 0.3) |
| Player, local, with sound + trace | cold | 6.1 | 6.2 | 6.2 | 0 | |
| every warm run | warm | 6.1 | 6.2 | 6.2 | 0 | |

Two of four cold sessions had one missed vsync (one 12 ms frame), at different moments, not repeated in the traced
run; no long animation frames (>50 ms) in any run. Results: `dev/logo-intro/perf-*/logo.json`.

## Not done / not verified

- I cannot listen. The mix was judged from spectrograms, momentary-loudness curves and the layer timing against the
  beats, not by ear. The owner should listen to `reel.webm` first.
- GM and player watching the same show at once: not run (the two-instance limit: lane server + one browser). The player
  was checked with local playback through the same player path, not by receiving the GM's show.
- The headless recorder is muted, so the clips' sound track is the soundtrack file placed at the show's recorded start
  (the same file, started by the seat at that moment per `logoDebug`), not a capture of the page's output.
- Perf measured on this machine only (RTX 3070 Ti); not on a weaker GPU. Lane 1 was taken as a light slot as briefed,
  though the slot tool calls recording and perf heavy work.
- The Shift+click "stop for everyone" path is shared code with the other shows and was not clicked here.

## Provisional decisions (for the owner)

- Fixed length 10 s (not a setting); one sequence for every logo.
- Sound plays through Foundry's interface volume.
- The logo show covers the whole table (black film, fades in and out), for everyone on every scene.
- No default key for the keybinding (the module avoids core key conflicts).

## Proposal (needs the owner's OK; not done)

- A source-separation model (e.g. Demucs) to lift Makkari's effects cleanly off the film's score and room tone. The
  current split (HPSS) is a filter, not a separation: some score still sits under the effects.

## v2: frosted glass (2026-11-27)

The owner on v1's reel: the lights were to be blurred and they are "strasznie ostre", they should look as if seen
through frosted glass; the lights are rigid, with no fluidity and no animation craft; the logo reads doubled for a moment
at the sonic boom. Then: use the first 19-20 s of "Runnin'" (Creed II) as the intro's music and lay the film on it;
keep the soundtrack open for a later melody or a scream / crowd layer.

Clips (all with sound): `dev/videos/logo-intro/v2/`
- `reel.webm` (40 s, 5.3 MB): the offline render at 16:9, then at 21:9 (scope bars inside a wide window).
- `render-invincible.webm` (1600x900) + `render-invincible-sheet.png` (one frame every 1/3 s), `render-scope-21x9.webm`
  (1680x720): the real renderer drawn offline at exact 30 fps frame times (`dev/render-logo.mjs`).
- `side-by-side-gta.png`: top two rows the GTA V reference (`gta5-intro.webm` 19.5-25 s, its frosted section), bottom
  two rows ours at 2.6, 5.85, 8.8, 11.6 / 13.3, 15.75, 18.0, 18.7 s.

### The look: frosted glass (`logo-gl.mjs`)
- A new diffusion pyramid between the lights and everything else: the half-res scene is taken down to 1/4, 1/8, 1/16,
  1/32, 1/64 and back up, each level mixed into the one above with a constant-alpha blend (weights 0.94 / 0.89 / 0.84 /
  0.79 from the top, so most of the light ends in the widest levels; the sum keeps the energy). The final pass shows
  96 % of that (99 % after the boom) and 4 % of the plain scene, so no light keeps an edge. The bright pass (bloom,
  anamorphic streak) now reads the diffused light too, so they never see a hard core either.
- The glass itself: a fixed (not per frame) 3 px pebble pattern: each pixel reads the diffused light a hair off and is
  mottled +-4 %; it only shows where there is light. The anamorphic streak is down to 40 % (a soft smear).
- The light shader: every light is a gaussian with a smeared edge (`u_edge` 0.4-0.6), no aperture disc, rim or onion
  rings. A long capsule drops its round caps and cross-fades with the next link (the caps doubled the light at every
  joint: a string of pearls along every trail).
- The authored lights are wider and dimmer (a frosted light never has a thin line): pass heads and trails x2.4 wider,
  x0.42 the light, the core 0.7 of that; sparks, embers and the boom's sparks are soft motes; the field is 15 big
  masses (radius 0.12-0.34 of the frame height) in more saturated steel blue, violet, teal, amber and ember (the GTA
  frames' big colour masses), not 28 small discs.
- The logo stays crisp: the glare (bloom, streak) is kept 75 % off its face (`g_logoA`), the light wrap is lower, and the
  diffusion is never applied to it. The contrast (soft world, sharp title) is the point.

### The boom's double logo (fixed)
Cause: at the boom the logo was drawn defocused with 12 taps on a mip level two steps too sharp for their spacing (12
faint copies), backlit to a dark negative, with a bright rim drawn round the soft edge (a second outline) and the
halo / bloom of the flash washing over it. Now: the mip level matches the taps' spacing (no copies); the logo comes up
inside the flash (alpha 0 to 1 over hit +0.02..+0.11 s), lit from the front by the flash; the rim is off while the edge
is out of focus; the flash is two soft gaussians instead of a saturated disc and the shock ring a soft swell; the halo
pulse is lower. Looked at frame by frame 17.85-18.35 (`render-invincible.webm`): one logo throughout.

### Motion (`logo-score.mjs`): animation craft instead of rulers
- Arcs and speed curves: every pass runs a bowed path; the head is slower entering and leaving the frame and fastest
  in the middle (slow in / slow out, `speedAt`). The trail is the head's own history, so it stretches when she is fast
  and bunches when she slows (squash and stretch); the hot core is stretched by speed and thinner when fast.
- Anticipation: a glow swells at the entry edge for ~0.4 s before every pass; a glimmer before each blast; before the
  exit her light comes up on the logo's right edge, the rim catches it and the logo leans toward it (+0.014) before it
  is yanked left.
- Follow-through and drag: each trail has a 0.55 s afterglow that lingers, widens, lifts a little and cools (white-gold,
  amber, ember); the camera swings after near passes and blasts on damped springs and settles; the field is thrown out
  by the boom on a spring that overshoots back in; the logo arrives a touch large and settles on a spring.
- Overlapping action: every pass stirs the field a beat late, by distance (lights flare and are nudged along her wake,
  then settle); each blast has two later pops; the blasts swell (ease out) while their colour cools.
- Secondary motion: the field drifts and breathes on fractal noise at its own depth (parallax through the camera), with
  organic flicker; embers drift on noise; the camera breathes and drifts on slow noise (no sines).
- The inhale swirls the field into the middle (an arc), not a straight pull.

### Music and the new timing (20 s)
The intro now runs on the first 20 s of "Runnin'" (source, cut and rights in `assets/sounds/logo-intro/ATTRIBUTION.md`).
Length 20 s (`LOGO_MS` 20000, `show-state.mjs` LENGTH.logo 20000): the owner asked for 19-20 s, and the track has a
natural end there (its loudest stretch 17.0-19.45 s, then it decays by itself; a 0.55 s fade ends at 20.0). A shorter
edit would cut the build in the middle (the climax is at 17.85). The track was measured with librosa (onsets per band,
RMS, spectrogram; ~101 bpm) and the beats laid on its accents:

| t | Music | Picture |
|---|---|---|
| 0-1.0 | silence | fade in, bars; the fight heard muffled |
| 1.02 | the first boom | the city's lights bloom up |
| 1.3-5.2 | quiet piano and strings | a slow far light drifts across; far glints on 2.0, 3.18, 3.77; far zips 4.64, 4.95 |
| 5.85 | second section's sub hit | pass 1, near, left to right |
| 8.56, 9.11 | two big sub hits | the blast off frame right; a distant slam |
| 10.07-12.14 | build, eighth-note pulse | the rally: six passes on the beat, gaps 0.59, 0.59, 0.30, 0.30, 0.29 |
| 12.47 | sub hit | a distant slam |
| 13.05 | third section | a nearer blast off frame left, camera shove |
| 14.22-16.6 | build | the second rally, nearer and brighter, quickening |
| 16.9-17.77 | the crescendo | the inhale: everything swirls into the middle |
| 17.85 | the climax | the sonic boom, the logo stands there; sharp at 18.45 |
| 18.02-18.95 | loud tail | she circles the logo |
| 18.75-19.34 | | the sheen, the glint (19.18, a high accent), a small second glint |
| 19.46-19.76 | the last loud beat, the decay | her last pass takes the logo |
| 19.6-20.0 | fade | fade to the table |

### Sound (`dev/logo-mix.py`)
- Buses: `music` (the song), `sfx` (Makkari's effects from the Eternals clip, as before, re-timed to the new beats; v1's
  score "hold" layer is gone), `crowd` (reserved, empty). Each non-music bus is set to the music's loudness, then offset
  (`BUS_DB`: sfx -5 dB, crowd -12 dB); the music ducks 30 % for ~0.35 s under the boom; master -15 LUFS, peak -1 dBFS.
  `--stems <dir>` writes each bus as a wav. Measured per 0.5 s: the music sits above the effects except on the hits
  (pass 1, the blasts, the boom, the exit), where the effects are level with it or a few dB over.
- To add a melody later: one `place(..., bus="music")` layer (or a new "melody" bus in `BUSES` / `BUS_DB`).
- To add screams / a crowd later: `place(..., bus="crowd")` in section 11 of the mixer. Where they would sit: far and
  filtered under the quiet opening (1.0-5.6 s, like the bed), a swell of screams after each blast (8.56, 13.05), and
  gone by the inhale (16.9) so the climax is the music and the boom alone.
- Rebuild: `node dev/logo-beats.mjs` then `python -I dev/logo-mix.py --report`.

### Other changes
`logo-intro.mjs`: the static (reduced-motion) still is drawn at the glint (was 7.6 s). `logo-gl.mjs` warm() draws 5.85,
17.9, 19.2. `dev/render-logo.mjs` defaults to 20 s; `dev/record-logo.mjs` waits 20 s. `dev/test-logo-intro.mjs`
updated: 20 s length, beats on the music's accents, sections in order, rallies quicken, the breath before the hit.
All `node dev/test-*.mjs` pass.

### First-play perf (lane 1, GM, one client, 1584x892, 165 Hz)
`node dev/perf-intro-run.mjs --module perf-logo.mjs --variants logo --runs 2 --settle 25000 --size 1584x892`
(results in `dev/logo-intro/perf-v2/`). Cold first play, 20 s: 3303 frames, p50 6.1 / p95 6.1 / p99 6.2 / max 6.2 ms,
0 drops, no long tasks, render CPU p99 0.2 ms; float targets on, no context loss. Warm run is the same (one 12.1 ms frame
128 ms after the film ended, during teardown). The frame interval is vsync-bound, so this shows the budget is never
missed; it is not a GPU-time measurement of the frost pyramid itself (the cold trace was recorded but too big to keep,
464 MB, and was deleted).

### Not verified (v2)
- The mix was judged by measurement (LUFS, peak, per-0.5 s levels, onset alignment), not by ear.
- The perf run muted audio (`--mute-audio`), so sound lag under load is not measured.
- No live two-seat play (GM + player) of v2; the player view and its perf were not measured this round.
- The reel is the offline headless render (`dev/render-logo.mjs`), not a live Foundry recording; the offline render ran
  without the browser slot (headless Chrome, no Foundry client).
- Only one GPU (this PC) and one resolution (+ the 21:9 render) were checked.
- Music: the 20 s cut of "Runnin'" is used for a private module only; its licence is not cleared for distribution.

## v3: logo presence (2026-11-28)

The owner on v2: "Nie za krótko mamy logo nasze?" In v2 the logo came at the boom (17.85 s), was sharp from 18.45 and
her last pass took it at 19.46: about 1.0 s sharp, 1.6 s on screen in a 20 s film, so the payoff of the whole build
was gone before it could be read.

Clips: `dev/videos/logo-intro/v3/`
- `reel.webm` (23.0 s, 7.4 MB, VP9 + Opus): the offline render at 1600x900 with the new soundtrack (`dev/render-logo.mjs`).
- `reel-logo-sheet.png`: the logo section, one frame every 0.2 s from 17.4 to 23.0 (labelled).

### The choice, and why
- **The reveal stays on the boom (17.85).** I measured the music again (librosa: RMS per 0.1 s, onsets, sub and high
  bands). 17.85 is the loudest moment of the 21 s we have (the crescendo 16.9-17.77 lands there); the only other
  strong accents are 13.05 / 14.3 (third section), which are steps in the build, not its peak. Revealing the logo
  there would spend the payoff in the middle of the build and leave the climax with nothing new to show.
- **It lasts longer at both ends instead.** Quicker rack focus (sharp at 18.2 instead of 18.45). On the music's last
  loud beat (19.39) she no longer takes the logo; she tears past **behind** it (a second stage: the logo is re-lit,
  its rim follows her head across it, a halo flare after her). Then **the hold**: the music lets go on its own decay
  and the logo stays alone and lit for ~2.5 s; her last pass takes it at 22.05, the full stop, out of the quiet.
- **GTA V** (`gta5-intro.webm`): a point of light cues it at ~23.75 s, the logo arrives on a flash at ~24.75 s, holds
  ~1.75 s, a streak knocks it off at ~26.5, it returns on a second flash at ~27.0 and holds ~1.5 s more, then fades
  into the dark by ~28.75: about **4 s of logo, in two stages, out of a ~14 s intro** (~30 %). v3: 4.4 s of logo in
  23 s, also in two stages (the boom, then the backlit pass on the last beat) with a quiet hold after, so the logo
  holds about as long as Rockstar's and the second stage plays the same role as its streak and second flash.
- **Length 23 s** (`LOGO_MS` 23000, `show-state.mjs` LENGTH.logo 23000; was 20). The extra 3 s are only the logo's hold;
  the build before the boom is unchanged to the frame.

### Beat table (v3; only the logo section changed, 0-17.85 is v2's)

| t | Music | Picture | Sound |
|---|---|---|---|
| 16.9-17.77 | the crescendo | the inhale (v2) | the reversed boom (v2) |
| 17.85 | the climax | the sonic boom; the logo comes up inside the flash | boom, body, crack (v2) |
| 17.85-18.2 | | rack focus: the logo sharp at 18.2 (was 18.45) | |
| 18.02-18.95 | the loud tail's beats | she circles the logo once (v2) | the orbit (v2) |
| 18.75-19.18 | | the sheen and the glint (v2) | sizzle into a tick (v2) |
| 19.24-19.56 | the last loud beat (19.39) | **new:** she tears past behind the logo, left to right; the logo hides her, its rim follows her across, a halo flare after her, the frame swings a little after her | **new:** her pass, muffled (behind it), panned left to right |
| 19.6-22.05 | the track's own decay (to ~-40 dB at 21.0) | **new, the hold:** the logo alone, sharp and lit; the field behind it breathes up again and its warm and cold masses swell in turn (the GTA intro's lights pulsing behind its title); a lingering light drifts once over the logo's top (its rim moves, never frozen); embers keep rising; a slow push-in (5 % over the logo's time) | **new:** the music's decay kept whole + "tail": its last bar rung out in a long dark room (wet only), dying away under the exit |
| 20.9 | | **moved:** the small second glint (upper left), in the hold | its tick |
| 21.65-22.05 | | her light comes up on the logo's right edge, the logo leans toward it (v2's anticipation) | **new:** a sizzle drawn backwards into the exit |
| 22.05-22.35 | | her last pass, in front, takes the logo (v2's exit) | the exit whoosh + **new:** a low thump under the grab |
| 22.25-23.0 | | fade to the table | fade |

**How long the logo is on screen** (from `logoAt`, the Invincible logo at 16:9): visible (alpha > 0.05) 17.88-22.24 =
**4.36 s** (v2: ~1.6 s); sharp (no defocus, no smear, full alpha) 18.0-22.17 = **~4.2 s** (by eye sharp from ~18.15:
~4 s; v2: ~1.0 s). It is on screen through the music's last 3 s and ~2 s past the music's end.

### Sound (`dev/logo-mix.py`, rebuilt; 23.0 s, -15.1 LUFS, peak -1.0 dBFS)
- music: 0-21.0 (was cut with a fade at 20.0): the track's own decay after the last loud beat is kept whole.
- tail (music bus): the last loud bar 18.95-19.62 through a wet-only synthetic room (rt 6.5 s, low-passed 2.4 kHz):
  levels per 0.25 s in the mix: -18 dB at 20.0, -22 at 20.5, -25 at 21.0, -34 at 21.5, then the exit (-20 at 22.25).
- sfx: back pass (19.40), glint 2 moved to 20.9, exit swell, exit thump; the exit moved to 22.2. `place()` got `rt` and
  `pad` (a reverb can ring past its source).
- The crowd slot still works: the bus is there and empty, the header now also names the hold (19.6-22.05) as a place for
  a far crowd roar under the tail, cut by the exit. `ATTRIBUTION.md` lists the new layers.

### Files changed
`scripts/spectacle/logo-score.mjs` (LOGO_MS, BEATS: focus, back, glint2, hold, exit, fadeOut; the "back" pass before
the exit in `passes()`; `logoAt` rim / halo / front in the back pass and the hold, the drifting rim light; the field's
hold level and warm / cold alternation; the camera swing after the back pass and the push-in; rising embers spread over
3 s), `show-state.mjs` (LENGTH.logo 23000, one line + comment), `dev/logo-intro/beats.json`, `dev/logo-mix.py`,
`assets/sounds/logo-intro/logo-intro.ogg` + `ATTRIBUTION.md`, `dev/test-logo-intro.mjs` (23 s; the back pass on the
last loud beat, the hold between it and the exit, the logo outlasting the music, on screen >= 4 s and sharp >= 3.5 s),
`dev/render-logo.mjs` (default to 23), `dev/record-logo.mjs` (23 s waits). `logo-gl.mjs` and `logo-intro.mjs`
unchanged (the static still is still drawn at the glint, 19.18). All `node dev/test-*.mjs` pass.

### Iterations (looked at in motion: 15 fps strips of the back pass and the exit, 4-6 fps strips of the hold, stills)
1. First cut: the back pass read well (behind the logo, the rim and halo answering), but the hold was a dim, nearly
   static brown-blue: the world died behind the title, and the rim light sat still on one corner. The tail layer was
   inaudible (the reverb decayed to -60 dB by 21.0) and the back pass's whoosh was buried under the music.
2. The field comes back up by half in the hold with a stronger, depth-staggered warm / cold alternation; a lingering
   light drifts over the logo's top so its rim moves; the rim no longer jumps to her head when she is still far off
   (blended by how close she is). The tail: longer room, a rising envelope that takes over as the track decays; the
   back whoosh +11 dB and no expander (now ~6 dB under the music at its peak, like the rally's zips).

### Perf (v3)
- Not measured live this round. Lane 1's browser slot was held by another agent ("lead-letr-m", up to 150 min) for the
  whole hour I queued, and the two-instance limit left no other lane, so I dropped out of the queue. To run it:
  `node C:/mmwt-ultra/slot.mjs take <name> 30 --lane 1`, then
  `node dev/perf-intro-run.mjs --module perf-logo.mjs --variants logo --runs 2 --settle 25000 --size 1584x892 --user 3dzfyqQ1n98OkCwE --out dev/logo-intro/perf-v3`
  (`perf-logo.mjs` reads `LOGO_MS`, so it waits the full 23 s).
- What changed for the GPU: nothing in `logo-gl.mjs` (same passes, same targets, same shaders). The score: at most 115
  lights a frame (at 5.08 s, v2's busiest moment; the back pass and the hold peak at 81), 0.021 ms a frame in node at
  165 Hz frame times. v2's cold first play was clean (p99 6.2 ms, 0 drops), so v3 is expected to be too, but that
  is an expectation, not a measurement.

### Not verified (v3)
- The cold first-play perf (above). **Measured since: see "v3 perf (measured)" at the end.**
- The mix by ear: judged by per-0.25 s levels of the mix and its stems (`--stems`), not by listening. The owner should
  listen to `reel.webm`, especially the tail under the hold (is it audible enough on table speakers?) and the back
  pass's whoosh (about 6 dB under the music's last beat, may read as part of the music).
- No live Foundry play of v3 (GM or player); the reel is the offline headless render. The show length (23 s) goes
  through the show framework (tests pass), not checked live.
- Only the Invincible logo at 16:9 was looked at; square logos and 21:9 were not re-rendered for v3.
- The owner originally asked for 19-20 s; v3 is 23 s (the extra 3 s are the logo's hold). If the length must stay at
  20 s, the alternative is to compress the build before the boom, which breaks its lock to the music; I did not do that.

## v3 perf (measured, 2026-11-28)

**Result: the cold first play of v3 fits 165 Hz (6.06 ms per frame) for GM and player, at 1920x1080 and 2560x1440.**
- Untraced cold plays: 9 of 10 had no dropped frame in the 23 s show. The 10th had one 12.2 ms frame.
- The lead-in had no drop on the GM seat. The player seat had one 12.1 ms frame in 5 cold plays, before the film was visible.
- The film's own cost per frame is at most 0.2 ms CPU (p99) and about 0.3-0.45 ms GPU.
- Every dropped frame that was traced was V8 major GC of the whole page, or moinen-maps' PIXI frame, not the film.

No code in `logo-gl.mjs`, `logo-intro.mjs` or `logo-score.mjs` was changed, because there was no film-side cause to fix.

### Method
- **Lane and setup:**
  - lane 1, world `invincible`;
  - GM "claude" `http://127.0.0.11:30001`, `api.logo.play`;
  - player "Test Gracz 1" `http://127.0.0.13:30001`, `api.logo.preview`, which is this seat only;
  - Invincible logo (`logoIntroImage` = the default), `spectacleMode` full;
  - Chrome 158, RTX 3070 Ti (ANGLE D3D11), 165 Hz on the 2560x1440 screen;
  - moinen-maps `framePacing=display`, set inside the throwaway profiles only.
- **Each trial:**
  - a FRESH Chrome profile, which is a cold browser: no GPU program cache, fonts or decoded images;
  - join, then 25 s settle (the logo's world-load warm-up ran in every trial: `before.warmed` true);
  - one real click, so the AudioContext runs and the sound path is exercised (audio muted at the output);
  - **run 1 = cold first play**, run 2 = warm.
  - The GM trials cleared the world's show queue first. The server was not restarted between trials, so there were no phantom shows.
  - One client at a time.
- **Sizes:**
  - 1920x1080 is a window. The first GM trial got 1904x1072 before the window size was corrected.
  - 2560x1440 is Chrome fullscreen.
- **Tools** (in `dev/perf/logo-v3/tools/`):
  - `trial.sh` and `batch.sh`;
  - `run.mjs`, a copy of `perf-intro-run.mjs` with `--fullscreen`, `--gpu`, `--trace-all`, and the raw trace events kept round each spike;
  - `sum.mjs` and `spike-win.mjs`.
- **Changes to shared dev tools** (dev only, additive):
  - `dev/perf-logo.mjs` gained `{ gpu: true }`: the film's GPU time per frame via `EXT_disjoint_timer_query_webgl2` round `render()`, with a histogram;
  - `dev/perf-trace.mjs` gives each long frame its show ms.
- **Data:** per-trial `logo.json` in `dev/perf/logo-v3/<trial>/`, all rows in `summary.txt`, raw event windows in `tra-g1440-2/spikes-run*.json`.
- **Numbers:**
  - Frame times are rAF intervals from the call to end + 400 ms, so they are vsync-bound: 6.1 means on time.
  - A "drop" is a frame over 9 ms.
  - "Lead" means from the play call to the show's 0: about 1.2-1.5 s, including the 450 ms premount.

### Results: untraced (10 sessions = 10 cold + 10 warm plays, 23 s, ~3800 frames each)

| seat | size | cold show: max / drops | warm show: max / drops | lead (cold): max | render CPU p99 / max | film GPU p50 / p95 |
|---|---|---|---|---|---|---|
| GM | 1920x1080 (x3) | 6.3 / 0, 6.3 / 0, 6.2 / 0 | 6.3 / 0, 6.3 / 0, 12.1 / 1 (@19473, hold) | 6.3, 6.3, 6.2 | 0.2 / 1.4 | 0.27-0.34 / 0.43 or 4.2 * |
| player | 1920x1080 (x3) | 6.4 / 0, 6.3 / 0, 6.3 / 0 | 6.3 / 0 (x3) | 6.3, 6.2, 6.3 | 0.2 / 1.5 | 0.34-0.35 / 0.42-0.44 |
| GM | 2560x1440 (x2) | **12.2 / 1 (@10816, rally)**, 6.5 / 0 | 6.3 / 0, 12.0 / 1 (@12705, rally) | 6.2, 6.3 | 0.2 / 0.5 | 0.30-0.34 / 4.2 * |
| player | 2560x1440 (x2) | 6.3 / 0, 6.3 / 0 | 6.3 / 0, 6.3 / 0 | 6.2, **12.1 (@-1220)** | 0.2 / 0.3 | 0.31-0.35 / 4.2 * |

- Every phase (dark, impact, rally, hit, hold, exit) had p50 6.1 and p99 6.2 in every run. The only exceptions are the single frames listed.
- **The sound:** it started -0.6 to -0.8 ms from the picture's 0 in every run (AudioContext running, output latency 40 ms).
- **Float targets:** on in every run, with no context loss.
- **\* The GPU timer:** the query reads two clusters.
  - The lower cluster is 0.27-0.35 ms (p50), 0.42-0.44 (p95), and up to 2.6 ms (max). This is the film's work: at 2560x1440 it is the same as at 1080.
  - Some sessions also show a second cluster at a fixed 4.1-4.6 ms in 20-31 % of frames. These are all 1440 sessions and two of the three GM 1080 sessions.
  - The second cluster comes at the same level in the dark opening, where almost nothing is drawn. It does not grow with resolution, and those sessions drop no more frames.
  - So I read it as the query also timing waits on other GPU work: the compositor, the map's canvas and the present. That reading is **not verified**.
  - The worst single reading in all runs was 5.27 ms, which is still under 6.06.

### What the dropped frames are (traced: 4 cold-only sessions + 3 sessions with every run traced)
- **Tracing perturbs the result.** The CPU profiler allocates, so traced sessions drop more frames (up to 4 per play) than untraced ones (0-1). Traced numbers are used only to attribute frames, never as the result.
- **Traced cold plays at 1440:** all 5 were clean (0 drops). Traced cold plays at 1080: two of two had 4 single drops, all at GC moments.
- **Every in-show drop that was traced (13 frames in 6 plays) falls on a V8 major GC**:
  - background marking for 10-33 ms on the worker threads, then on the main thread `V8.GCFinalizeMC` (5-9 ms) or `GCIncrementalMarking` with embedder tracing (6-14 ms);
  - this sits on top of the map's 3-5 ms rAF frame, so that frame misses its vsync.
  - The one 18.2 ms frame (traced, 1080 cold @8179) is GC plus a 6.7 ms `DXGISwapChainImageBacking::Present`.
  - Raw windows are in `tra-g1440-2/spikes-run*.json`; run `node tools/spike-win.mjs` on them.
- **One drop (@19540) is a 9.1 ms rAF callback of moinen-maps' PIXI frame** (`_renderWithCulling` / `getBounds`; a pixel-vfx `player.mjs` tick in it). The film's `render()` in that frame took 0.1-0.2 ms.
- **The film is not the cause of the GC:**
  - its score allocates about 266 bytes per frame (node, all of `frameLights` / `logoAt` / `cameraAt` / exposure / cover / bars / frost over 23 s at 165 Hz), about 44 KB/s;
  - its `render()` CPU is p99 0.2 ms.
  - The GC comes from the whole page (Foundry, PIXI, moinen-maps). intro-perf-v9 found the same.
- **The lead-in:**
  - GM: clean in all untraced runs.
  - Player: one 12.1 ms frame at -1220 ms in one cold run, which is the moment of the `preview` call. It was not traced, so its cause is unverified.
  - In traced runs, the lead frames before the show were:
    - Foundry's chat clock (`updateTimestamps`, a 10.5 ms layout) at -1502, just before the play call. The show was not "busy" yet, so `quietChatClock` cannot hold it;
    - the trace's own `CpuProfiler::StartProfiling`.
  - Both are on the map, before anything of the film is visible.
- **After the end:** one 11-13 ms frame about 570-640 ms after the end in every traced run. This is `perf-logo.mjs`'s own processing of its samples (`phase`, `run` in the trace): an artefact of the tool, not the module.

### Verified vs not
- **Verified live** (lane 1, Chrome 158, RTX 3070 Ti, 165 Hz):
  - the cold first play and the warm play, GM and player, at 1920x1080 and 2560x1440, with the Invincible logo: 0 drops in 9 of 10 untraced cold shows, the 10th with one 12.2 ms frame;
  - the film's CPU per frame;
  - the attribution of every traced drop (GC or the map), from trace events.
- **Not verified:**
  - The cause of the untraced single drops: cold 1440 GM @10816, two warm drops, and the player's lead frame @-1220. By the traced pattern they are probably GC, but that is unproven.
  - The meaning of the GPU timer's 4.2 ms cluster.
  - The player seat ran the show through `api.logo.preview` (this seat only), not through a GM's world write. A two-seat run would break the one-client-while-measuring rule. The look, `prepare` and renderer are the same; only the trigger differs.
  - Pipeline compiles were not counted: there were no Skia trace categories. Cold and warm plays give the same numbers, which is the evidence that nothing compiles in the show.
  - A play started before the world-load warm-up finished (in the first ~5 s after load). Square logos and 21:9. Other GPUs or browsers.
  - Sound under load was heard by nobody (output muted). Only its start offset was measured.
