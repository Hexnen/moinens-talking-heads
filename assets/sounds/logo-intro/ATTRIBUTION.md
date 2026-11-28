# Logo intro soundtrack: sources

`logo-intro.ogg` (v3: 23.0 s, stereo, 48 kHz, Opus; v2 was 20.0 s) is a piece of music with sound effects from one film clip laid on
it. Neither is our recording and neither is licensed for redistribution: this is a private module. The owner decided on
2026-11-27 to take the effects from the film ("to jest prywatny moduł, bierzemy z eternals") and to use the first 19-20 s
of the song as the intro's music ("weź z tego pierwsze 19-20 sekund jako intro"). Replace both before any public release.

## Music (v2)

- Song: "Runnin'" (feat. A$AP Rocky & Jacob Banks), *Creed II* soundtrack (Mike WiLL Made-It, 2018).
- Source: YouTube https://www.youtube.com/watch?v=3v0dxEvLZt4, its first 21 s downloaded with the owner's approval to
  `dev/videos/ref-logo/intro-ref3.webm` (gitignored, local only; its picture, a still cover, is not used).
- Used: 0:00.00-0:20.00 as is (its own silence until the first boom at 1.02 s), at the timeline's 0. Out point: after
  the last loud beat (19.45 s) the track decays on its own; a 0.55 s fade to silence ends at 20.0 s. Under the sonic boom
  (17.85 s) the music ducks by 30 % for ~0.35 s so the boom lands.
- The intro's beats are laid on this track's accents (scripts/spectacle/logo-score.mjs BEATS): first boom 1.02, second
  section 5.85, sub hits 8.56 / 9.11, third section 13.05, climax 17.85.

### v3 (logo presence, 2026-11-28)

- Used: 0:00.00-0:21.00, the track's whole decay after its last loud beat (to ~-40 dB at 21.0; v2 faded it out at 20.0).
- "tail": the last loud bar (0:18.95-0:19.62) rung out through a long synthetic room (wet only, ~6.5 s decay, low-passed;
  processing only, no new notes). It carries the logo's hold (19.6-22.05) after the track has let go and dies away
  under the exit.

## Sound effects

- Film: *Eternals* (Marvel Studios, 2021), the Makkari scenes.
- Source clip: YouTube, "Makkari Powers & Fight Scenes | Eternals", the part from 2:05 to 2:45, downloaded with the
  owner's approval to `dev/videos/ref-logo/makkari-speed.webm` (gitignored, local only).
- The mix is made by `dev/logo-mix.py` (buses: music, sfx, and an empty "crowd" bus kept for later; every layer, its source seconds, gain, filters and place on the timeline are
  in that file; `dev/logo-intro/mix-layers.json` is the last run's list). Rebuild: `node dev/logo-beats.mjs` then
  `python -I dev/logo-mix.py`.

Source seconds below are seconds into the clip file; the YouTube time is 2:05 plus that.

| Layer | Clip seconds | YouTube | Used as |
|---|---|---|---|
| bed | 12.30-17.80 (percussive part) | 2:17.3-2:22.8 | the fight heard off screen, muffled, opening up |
| far glint 1 / 2 | 12.00-12.32, 18.10-18.36 | 2:17.0, 2:23.1 | far zips (high-passed) |
| pass 1 | 25.12-26.30 | 2:30.1-2:31.3 | the golden streak tearing past |
| impact | 20.42-21.40 | 2:25.4-2:26.4 | the meteor's crack and blast, off frame |
| rally 1-6 | 27.30-27.78, 10.75-11.25, 28.25-28.70, 32.45-32.88, 36.45-36.85, 18.00-18.42 | 2:32.3, 2:15.8, 2:33.3, 2:37.5, 2:41.5, 2:23.0 | zips across, quicker and quicker |
| thud 1 / 2 | 13.15-13.75, 7.75-8.30 | 2:18.2, 2:12.8 | distant slams (low-passed) |
| inhale | 30.33-31.95, reversed | 2:35.3-2:37.0 | the boom's tail backwards, sucked in |
| hit | 30.29-32.90 | 2:35.3-2:37.9 | the sonic boom and the score's hit after it |
| hit body | 21.42-22.70 | 2:26.4-2:27.7 | a second boom under the hit |
| hit crack | 7.79-8.15 | 2:12.8 | the crack on top (high-passed) |
| orbit | 9.95-10.85 (percussive part) | 2:14.9-2:15.9 | the streak circling the logo |
| sheen | 12.05-12.45, reversed | 2:17.1-2:17.5 | a sizzle swelling into the glint (high-passed) |
| glint / glint 2 | 13.99-14.32, 27.87-28.05 | 2:19.0, 2:32.9 | the glints' ticks (high-passed) |
| far glint 3 | 12.00-12.32 | 2:17.0 | a third far zip (v2) |
| far zip 1 / 2 | 27.30-27.75 | 2:32.3 | two far zips before the first pass (v2) |
| impact 2 / body | 20.42-21.40, 21.42-22.30 | 2:25.4, 2:26.4 | the nearer blast, left, on the third section (v2) |
| rally B 1-6 | the rally's six zips, rotated | | the second rally, before the inhale (v2) |
| exit | 27.65-28.35 | 2:32.7-2:33.4 | the last pass that takes the logo |
| back (v3) | 27.30-27.75 | 2:32.3 | her pass behind the logo on the music's last loud beat (19.40) |
| exit swell (v3) | 12.05-12.45, reversed | 2:17.1-2:17.5 | a sizzle drawn into the exit (high-passed) |
| exit thump (v3) | 21.42-22.40 | 2:26.4-2:27.4 | a low thump under the grab (low-passed) |

Dialogue: none used. The clip's possible voice spots (pitch glides near 8.5 s, 34.5-35.5 s and 37.0-37.7 s) were left
out. "Percussive part" / "tonal part" = a harmonic / percussive split (librosa HPSS) that keeps the film's score low
under the sound effects. v2: the film's score is no longer used on purpose (v1's "hold" layer is gone: the song carries the
music); exact timeline positions of every layer are in `dev/logo-intro/mix-layers.json` (`python -I dev/logo-mix.py --report`).
