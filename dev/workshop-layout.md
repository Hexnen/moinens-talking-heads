# Layout pass: the workshop ("Miny") and the other Talking Heads windows (2026-11-26)

The owner's complaint was: "Wow. But so much empty space in this menu, and you still have to scroll."

The goal of this pass: each window uses its space, the GM scrolls much less, and nothing is hidden or harder to reach. Every function, price, tooltip and confirmation is kept.

## Windows covered

Talking Heads has four windows a GM or a player can see:

1. **The workshop "Miny"** (`scripts/expr/workshop.mjs`).
2. **The workshop's dialogs:**
   - the run confirmation;
   - the limit stop;
   - "follow Własny?" (`#toCustom`);
   - the reprocess confirm;
   - the paid-depth price question (`generate.mjs approveDepthPrice`).
3. **The "Przedstawienie postaci" window** (character intro, `scripts/spectacle/intro-config.mjs`), with the colour sampler.
4. **The "Talking Heads: głos z Discorda" settings menu** (`scripts/voice.mjs`).

The readiness board "Gotowość" is drawn by moinens-ai-gen. Talking Heads only registers cells into it, so it belongs to the ai-gen agent's pass and is not changed here. The small `DialogV2.confirm` / `wait` dialogs (limit stop, Własny, reprocess, depth price) are one or two sentences plus buttons and have no layout to fix. The run confirmation, the only long dialog, did get a fix.

## Results (measured live, lane 1, Polish UI, browser 1920×1080 unless noted)

"Body" is the scrolling part of the workshop between the title bar and the estimate/buttons bar.

| State | Before: window / content height | After: window / content height |
|---|---|---|
| Everything made (Szara Wampirzyca) | 860×1000, 2569 px in an 855 px view (3.0 screens) | 1100×1032, 936 px in an 887 px view (49 px of scroll) |
| Same, settings open ("Zmień…") | 3391 px | 1521 px |
| Empty, all selected (Białowłosa) | 2396 px in 833 | 989 px in 865 |
| Partly done (Atom Eve) | 2383 px in 833 | fits: the window opened at 902 px tall, no scroll |
| Errors (strip failed, pose refused, saved eye frame: Kursk) | 2477 px in 833 | 1039 px in 865 |
| Strip with its raw picture (crop band + slider: Rudy) | 2836 px in 833 | fits: the window opened at 967 px, no scroll |
| Window resized smaller (760×640) | 3245 px in 495 | 1577 px in 495 |
| 2560×1440 screen | (window capped at 1000 px tall) | everything fits; the window takes its content height (1070 / 1162 / 1212 px), no scroll |
| Run confirmation (5 parts) | 400 px wide | 540 px wide, 590 px tall |
| Intro window | 839 px tall | 809 px tall |
| Voice settings | 583 px tall | 582 px tall |

The run confirmation's "before" height was not measured; the screenshot `16-before` shows it.

On a 1080p screen, every section's controls are now visible without scrolling, except in the error and "everything made" states. There the end of the eye frame tool or of the pose history needs a short scroll (49–175 px). Before, the window was 2.5 to 3.5 screens long. On 1440p nothing scrolls.

## What changed and why

### Workshop window

- **Size.** Default width 860 → 1100 (still `min(1100, screen − 32)`). Maximum height 1000 → 1400 (`screen − 48`).
  - It is wide enough for the nine expression tiles in one row and for the strip and pose panels side by side.
  - **Fit to content:** when the window opens it takes its content's height, so a 1440p screen gets no empty band under short content. It grows again, up to the screen, when "Zmień…" or the eye frame fold opens, and shrinks when they close.
  - A height the GM set by resizing is never changed. Checked live: resized to 900, opening the settings kept 900.
- **Head.** The portrait is 64 px wide instead of 96. The recipe line, the depth line (price per map and the style examples, still visible) and the notes ("Nie ma jeszcze wzorca", no portrait, no ai-gen) now sit in the column beside the portrait. Before, they were stacked under a tall portrait with a paragraph of help beside it.
- **Long explanations behind "?"** next to each section title:
  - the anchor/expressions text ("Wzorzec to jedna przeróbka…");
  - the strip text (`Strip.About`);
  - the pose text (`Pose.About`, including the hint about the extra arm or leg);
  - the eye frame instructions (`Eyes.About`).

  The text is unchanged and shows in Foundry's tooltip on hover, and on keyboard focus (the "?" is focusable and has the full text as its `aria-label`). Before, these were 3–5 line paragraphs that pushed every control down. Short notes stay visible: state notes, errors, warnings, the pose reference's "what is copied" line, and all prices.
- **Expressions get a titled frame**, "Wzorzec i miny" (new key `MTH.Gen.GridTitle`, PL/EN), like the strip and pose panels.
  - **Tiles take the set's own shape** (`--mth-ar` from the canvas, clamped 1:2–1:1) instead of a fixed 9:16. That removes the empty band above and below a 941×1672 or 2:3 picture.
  - **Columns:** nine tiles in one row in the default window, 5 + 4 at middle widths, 3 × 3 when narrow (container queries).
  - **Tile chrome is tighter.** The level select takes its own line, the four buttons fit on one line at 23 px, and names no longer break mid-word.
  - **Tile info line:** it now starts with the price ("$0.011 · L2 · medium · model") so the price is never cut. A narrow tile ends the line with "…", and the whole line is in its tooltip.
- **Strip and pose side by side.** When the body is 900 px or wider they sit next to each other; when narrower they stack.
  - **Strip:** the raw 3:2 picture with the band (220 px) sits left, with the strip it gives, the slider and "Zastosuj" beside it. Before, these were three full-width blocks of 205 + 280 + 30 px.
  - **No strip:** a one-line "Brak paska…" replaces the empty 4:1 box (205 px of nothing).
  - **Pose:** the picture sits left (150 px; empty: a 110 px placeholder instead of a 200 px checkerboard). The pose reference row, the error note and the history sit beside it, where the screenshot showed a big empty area.
  - In both panels, the pick, status and buttons are on the first line, with the info and reference lines (with their prices) under it.
- **The eye frame is its own fold** (`<details>`) under the strip.
  - It is open while the character has no strip (the frame is used only then) or the saved frame is stale.
  - When closed, its summary line still says the frame's state ("Brak ramki… / Ramka zapisana", "ta postać ma wygenerowany pasek…").
  - The GM's open/close choice is kept across re-renders.
  - The readiness board's "eyes" cell opens it. Checked live: `openWorkshop(actor, {focus: "eyes"})` gives an open fold.
  - The picture box is 320 px (was 380); 2× / 4× zoom are unchanged.
- **Settings ("Zmień…", or always without ai-gen recipes)** are two columns when the body is 760 px or wider. All hints are kept.
- **Run confirmation:** 540 px wide (was 400) and one 8 px rhythm instead of a 16 px gap plus paragraph margins. All lines, prices, the pose reference picture and the total are unchanged.
- **Kept as before:** the estimate/wallet/buttons bar, and every action, tooltip, price and confirmation.

### Intro window ("Przedstawienie postaci")

The colour sampler drew the pose, centred, in a 388×200 box. A standing figure came out 133 px wide between two dark bands, with "Wstaw do" and the swatches under it. Now the picture keeps its own shape in a box of at most 210×240, and "Wstaw do" and "Propozycje" sit in a column beside it.

- `intro-config.mjs`: `SAMPLER` box size and a `.mth-ic-side` wrapper.
- CSS: three rules at the end of `styles/module.css`. They were deliberately not put in `spectacle.css`, which another agent owns. `module.css` loads after its `@import`, so the rules win at equal specificity.

### Voice settings

The form now has Foundry's `standard-form` class. Labels sit beside their fields, the checkbox is on its label's line, and "Połącz ponownie" / "Zapisz" are one row instead of two stacked buttons. The height is unchanged; it reads as a core settings form.

## Files

- `scripts/expr/workshop.mjs` (CRLF kept): `helpIcon`, `EYES_VIEW`, width / height, `#fitHeight` / `#autoH` / `#refit`, head / grid / pair / fold markup, tile info order, keyboard tooltips, eye fold toggle, focus "eyes" opens the fold, confirmation width.
- `styles/module.css` (CRLF kept): workshop rules (head, help icon, grid / tiles, settings columns, pair, strip body, pose side, eye fold, confirmation), plus the 3 intro-window rules at the end.
- `scripts/spectacle/intro-config.mjs` (LF kept): `SAMPLER` box and the side wrapper.
- `scripts/voice.mjs`: the `standard-form` class.
- `lang/pl.json`, `lang/en.json`: `MTH.Gen.GridTitle` ("Wzorzec i miny" / "Anchor and expressions").
- Screenshots: `dev/screenshots/workshop-layout/NN-before-*.jpg` and `NN-after-*.jpg`. Each pair is the same browser size (1920×1080), same actor and same scroll target.
  - 01–04: everything made: top, strip, eye frame, pose.
  - 05: settings open.
  - 06–07: empty.
  - 08–09: partly done.
  - 10: errors.
  - 11: strip crop.
  - 12–13: the window resized to 760×640.
  - 14: intro window.
  - 15: voice settings.
  - 16: run confirmation.
  - 17-after: 1440p.

## Verified

- **Node:** all 30 `dev/test-*.mjs` pass after the last change.
- **Live on lane 1** (GM "claude", Polish, own headless Chrome through CDP, one browser at a time). The Browser-pane tab was closed before the headless runs. The "before" shots were taken with the original files put back for the run, then the new files were restored and compared byte for byte.
  - Heights in the table above, at both 1920×1080 and 2560×1440.
  - **Tooltips:** the "?" tooltip appears on hover, and on `focusin` (the handler was checked by dispatching `focusin`; headless Chrome does not fire focus events on an unfocused page).
  - **Eye fold:** it is closed with a strip and open without one. A first render does not count as the GM's choice. The choice survives a re-render. Opened, the picture is sized again and the frame shows. Focus "eyes" opens it.
  - **Fit height:** shrinks on open; grows on "Zmień…" and the fold; a GM resize is respected; the window stays on screen.
  - **Selection still drives the estimate:** checking "Uśmiech" gives "1 × mina $0.011 + 1 × mapa głębi $0.007 … Generuj zaznaczone ($0.017)".
  - **Run confirmation:** opened by a real click on Generuj with five parts selected. It used a fake client key in a throw-away profile, and every outside request was refused in the page. It was answered "Anuluj" and the key was cleared. No API call was made.
  - Intro window and voice settings were opened.
- **Test-only world state was restored.** Kursk got a fake strip/pose error and Rudy a fake raw strip picture for the error/crop shots; both flags were put back and the restore was checked (`[true, true]`).

## Not verified or not done

- **Not verified:**
  - A real keyboard Tab walk in a focused browser (the focus handler was checked synthetically).
  - The English UI (strings exist; the layout uses no fixed text widths).
  - A real generation run, and the live "W toku" / progress states on tiles. They use the same tile and pill markup, untouched.
- **Known gaps:**
  - **Short scroll at 1080p:** the "everything made" and error states still scroll 49–175 px. The rest is the pose history and the open eye frame tool. Shrinking further would mean hiding prices or model-input lines, which the rules forbid.
  - **Empty tiles keep their full picture slot.** On an empty set they show nine image placeholders. Kept, so the grid does not jump when pictures arrive.
  - **The 760×640 window still scrolls a lot** (1577 px). There the tiles are 5 + 4 at about 140 px wide; nine in one row would be too narrow for their controls.
- **Not mine, seen in passing:**
  - The pose reference thumbnail (`moinens-talking-heads/poses/v8test-omni.png`) is a broken image on lane 1: the earlier test file is missing there. This was the same before the change.
  - `Moinens AI Gen nie ma w tej przeglądarce klucza` shows in every shot because the lane has no key.
- **Leftover:** the Browser-pane profile now keeps `core.language = pl` for the lane-1 origin (client setting). The headless profiles were deleted. No browser or recorder is left running. The lane-1 lease and the browser slot were released.
