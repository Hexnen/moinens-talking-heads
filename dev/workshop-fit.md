# Fit pass: the workshop ("Miny") fits the screen (2026-11-27)

This pass follows `dev/workshop-layout.md`. That pass left these gaps:

- At 1080p the default state scrolled 49 px.
- The error and "everything made" states scrolled up to 175 px.
- A 760×640 window scrolled a lot.

This pass's goal: every state of the workshop fits without scrolling at 1920×1080 and 2560×1440. In small windows the scrolling stays short and sensible: the actions stay fixed and nothing important sits below the fold. Nothing is crammed in.

Every function, price, tooltip and confirmation is kept. Not committed.

## Results (measured live)

Setup:

- Lane 1, GM "claude", Polish UI.
- Own headless Chrome through CDP, one browser at a time.
- Every request to another host was refused in the page. None happened.

"Scroll" is how far the body under the title bar scrolls (`scrollHeight − clientHeight`). The bar with the estimate and the buttons does not scroll.

The "before" figures come from the same run with the original `workshop.mjs` and `module.css` served in place of the new ones. No files were swapped on disk. The "before" 1080p numbers match the earlier report: 49, 124 and 174 px.

States (all real data in the test-only world, except where a state says "fake"):

| State | Actor and setup |
|---|---|
| full | Szara Wampirzyca, everything made |
| full + eye frame | the same, with the "Ręczna ramka oczu" fold opened |
| settings | the same, with "Zmień…" open |
| empty | Białowłosa, with "Zaznacz brakujące" |
| partial | Atom Eve |
| errors | Kursk, everything selected. Fake (client only, never written): strip failed (502) and pose refused (moderation). The saved eye frame is real. |
| crop | Rudy, with a fake raw strip picture (client only), so the band and slider show |
| focus eyes | `openWorkshop(actor, {focus: "eyes"})` |

### Scroll in px, before → after

| State | 1920×1080 | 2560×1440 | 1280×720 | 760×640 window (1080p screen) |
|---|---|---|---|---|
| full | 49 → **0** | 0 → 0 | 409 → 162 | 1082 → 827 |
| full + eye frame | 228 → **0** | 0 → 0 | 588 → 338 | 1395 → 1058 |
| settings | 634 → **0** | 274 → **0** | 994 → 350 | 1950 → 1095 |
| empty | 124 → **0** | 0 → 0 | 484 → 261 | 1205 → 979 |
| partial | 0 → 0 | 0 → 0 | 223 → 146 | 902 → 800 |
| errors | 174 → **0** | 0 → 0 | 534 → 281 | 1245 → 998 |
| crop | 0 → 0 | 0 → 0 | 271 → 129 | 992 → 826 |
| focus eyes | 228 → **0** | 0 → 0 | 588 → 338 | 1395 → 1058 |

Window heights after the change, at 1080p (they size to their content):

- full: 892
- empty: 1003
- partial: 856
- errors: 1039
- crop: 860
- full + eye frame, settings and focus eyes: 1064 (the cap: the screen less 16 px)

At 1440p the windows are 856–1157 px tall. Before, the settings state there filled 1392 px and still scrolled 274.

Small screens:

- **1280×720:** what is visible without scrolling is the head (recipe, prices), all nine tiles with their checkboxes, prices, levels and buttons, the top of the strip and pose panels, and the bar. The bar holds the estimate, the money meter and Generuj.
- **760×640 window:** the head, the first row of five tiles, the start of the second row, and the bar are visible.

What lies below the fold in both is secondary: the strip and pose panels and the eye frame tool.

### The other windows touched by the earlier pass

| Window | 1080p | 1440p | 720p |
|---|---|---|---|
| Intro ("Przedstawienie postaci") | 809 px, fits | 809 px, fits | before: 720 px tall with 89 px of inner scroll, and "Pokaż mi / Wyczyść / Zapisz" were below the fold. After: 704 px, the form scrolls 111 px and the three buttons stay at the bottom. |
| Voice ("głos z Discorda") | 583 px, fits | 583 px, fits | 583 px, fits; nothing to change |

## What changed and why

### Workshop window (`scripts/expr/workshop.mjs`, `styles/module.css`)

- **Height cap.** The screen less 16 px (`maxHeight()`), the same margin as the CSS `max-height: calc(100vh − 16px)`. It was the screen less 48. The window still opens at its content's height and never past the screen, and a height the GM set by resizing is still kept.
- **Bar: one row less.**
  - The money meter and the three buttons share a row when the window is wide enough. Narrow, they wrap back to two rows.
  - A short "Nic nie wybrano." hint joins that row too. A real estimate keeps its own line above.
  - The bar went from 80 px to 35 px with nothing selected, and from 102 to 85 with an estimate.
  - Every price, the meter, its limit link and all buttons are unchanged.
- **Tiles.**
  - A thumbnail is at most `clamp(140px, 15vh, 240px)` tall: 162 px at 1080p, 140 at 720p. At 1440p the cap is above the natural size, so nothing changes there.
  - The picture keeps the set's shape (no empty bands). It gets narrower inside its tile rather than taller.
  - The status pill ("gotowa / brak / błąd…") sits on the picture's bottom-left corner, on a dark chip, instead of on a line of its own.
  - The price/info line, the level select and the four buttons are unchanged.
- **Settings ("Zmień…").** Before, two columns of label, field and a 2–5 line hint, about 600 px in all.
  - Each field's hint now sits behind a "?" next to its label, with the same text, hover and keyboard focus as the other sections' "?".
  - The fields flow in rows. Each field is as wide as its chosen option (`field-sizing: content`), so no model name is cut. The settings are about 190 px in three rows.
  - While the settings are open they lead, and the thumbnails step down (`clamp(110px, 11vh, 240px)`, 119 px at 1080p), so the window still fits. They return to normal size when the settings close.
- **Pose reference.**
  - The explanation of what the reference copies ("tylko pozę ciała…; twarz, strój… zostaną postaci") moved behind a "?" by "Referencja pozy", with the same text.
  - Still visible: the picture, the file name, the "Brak: wbudowana dramatyczna poza." state and the price "Jedna referencja więcej: +$0.005 za pozę.".
  - New lang key: `MTH.Gen.PoseRef.OffShort` (PL/EN, a verbatim substring of the old `PoseRef.Off`).
- **Strip and pose panels.**
  - The two columns are now equal: 1fr 1fr instead of 1.15fr 1fr. The pose column was the taller one, and its lines wrap less now.
  - The strip preview is at most 440 px wide (110 px tall) instead of 560.
  - The pose picture is 130 px wide instead of 150.
  - The history thumbnails are 52 px wide instead of 64.
- **Eye frame tool.** The picture box is `min(320, max(200, 22% of screen height))`: 320 at 1440p (unchanged), 238 at 1080p, 200 at 720p. The 2×/4× zoom and the drag/resize behaviour are unchanged; the JS and the CSS read the same number.
- **Head.** The portrait thumbnail is cropped to at most 80 px tall, the top of the picture (`object-fit: cover`). The size caption "Portret · W×H" stays.

### Intro window (`styles/module.css` only; `scripts/spectacle/*` not touched)

- The window keeps to the screen (`max-height: calc(100vh − 16px)`), and its content scrolls.
- On screens up to 860 px tall the footer ("Pokaż mi / Wyczyść / Zapisz") is sticky at the bottom.
- Taller screens are unchanged: still 809 px.

### Voice settings

Nothing to change: 583 px fits at every size tested.

## Files

- `scripts/expr/workshop.mjs` (CRLF kept): `eyesView()`, `maxHeight()`, tile `.mth-ws-media` wrapper, settings hints → `helpIcon`, pose reference text and "?".
- `styles/module.css` (CRLF kept): workshop rules (bar row, thumbnail cap, pill overlay, settings rows, pair columns, strip/pose/history sizes, eye view variable, portrait crop) and three intro rules at the end.
- `lang/pl.json`, `lang/en.json` (LF kept): `MTH.Gen.PoseRef.OffShort`, inserted next to `PoseRef.Off`.
- `dev/measure-workshop-fit.mjs`: the measuring driver. It runs headless Chrome through CDP, refuses outside requests, forces the Polish UI, sets up the states, and writes the screenshots and `<tag>-measure.json`.
  - `--before` serves the original files from `$WSORIG`.
  - It is not a `test-*` file and needs a lane.
- Screenshots: `dev/screenshots/workshop-fit/`.
  - Names: `{before|after}-{1920x1080|2560x1440|1280x720}-{state}.jpg`, the `-bottom` variants (scrolled to the end), `1920x1080-win760x640-*` (the small window), and `-intro` / `-voice`.
  - Numbers: `before-measure.json` and `after-measure.json`.

## Verified

- All 39 `node dev/test-*.mjs` pass after the last change. Both lang files parse.
- The live numbers in the tables above at 1920×1080, 2560×1440, 1280×720 and the 760×640 window, in Polish, before and after, from the same driver.
- I looked at the screenshots of every state at 1080p, settings at 1080p and 1440p, the small window, and the 720p intro. No horizontal scroll and no cut model names. The settings selects show their full option text.
- No request left the lane (0 refused requests logged). No API key was set. No world data was written: the error and crop states were faked in the client context only.
- Clean-up:
  - The lane-1 server was stopped and `Config/options.json.lock` checked (absent).
  - The lease and the browser slot were released.
  - No headless Chrome is left; the throw-away profiles were deleted.

## Not verified

- **Keyboard:** a real Tab walk to the new "?" icons in the settings and the pose reference. They use the same `helpIcon` and focus handler as the earlier pass, which was only checked synthetically.
- **English UI.** The longer or shorter labels may wrap the settings rows differently.
- **Live progress states** on tiles ("W toku", "czeka na wzorzec" pills on the picture) and a real generation run. No paid calls were made.
- **The settings fieldset without a recipes-capable ai-gen** (then it is always open, so the thumbnails are always at the smaller settings size).
- **A screen with a key set.** The red "Moinens AI Gen nie ma … klucza" note is in every shot, because the lane has no key. With a key, the head and the estimate are one line shorter.
- **The pose reference thumbnail** `v8test-omni.png` is still a broken image on lane 1. This is old and not caused by this pass.
- **A GM-resized window** was not re-tested. The code path (`#autoH`) is unchanged.
