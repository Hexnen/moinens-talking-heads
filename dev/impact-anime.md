# The hit of the intros and the clash of the VS: hand-drawn (2026-12-21/22)

The impact frames of the whole game became anime impact frames (LETR 1.9.43 on). Here they are the same drawings with the big
portraits as the figures, and a wave of their own, because the show is a screen above the map. Code: `scripts/spectacle/anime-hit.mjs`
(what is drawn, the wave) and `stand-in.mjs` (a picture handed to LETR as a figure); wired in intro-kit, look-intro, look-vs, stand-warm, gpu-warm.

- **When.** Only with LETR 1.9.46 or later (`L.impact.can.above`), its card ready, on a seat that plays full impacts. Otherwise the looks make exactly the call they
  made before (`hitSpec`, `oldImpact`), or none without LETR.
- **Length.** Four ticks (167 ms) from the clash, the looks' own hit-stop: the held picture is covered, never the reveal after it.
  Intro: crack 1, flare 2, negative 1. VS: core 1, blaze 2, negative 1.
- **Whom.** Intro: the figure is struck and bends. A framed portrait is a panel: it takes part, stays flat, and is hit where a face
  is. No picture: the silhouette the show has too. VS: the front rows of both sides (at most 8, leads first) or the eye strips;
  the lamp is the clash point. A picture that has not loaded in time is left out.
- **The wave.** `bendShow`: an SVG displacement filter on the show's layers for 460 ms after the last drawing: a ring runs out from
  the blow. The window's rim is held still, or the map would show behind a bent edge. The "VS" word and rumble words do not bend.
- **Cost.** Figures are worked out at 640 px in LETR's idle steps during the lead (stand-warm does the likely ones after the page loads).
  The wave's two pictures are made there too, in ~1 ms steps (`aheadWave`): made in the first show's mount they took 5 of its 10-15 ms and cost a frame.
- Checks: `dev/test-anime-hit.mjs`.
