# Pose reference for the intro pose (2026-11-26)

The GM can now give a character a **pose reference**: a picture from which the intro pose copies only the body pose (stance, limbs, camera angle). Face, identity, outfit, colours and art style still come from the character's own references, as before. With no pose reference set, the prompt and the references are exactly what they were before; a test checks this.

## How it works for the GM

- Workshop, "Poza intro postaci" panel, row **Referencja pozy** (Pose reference):
  - With none set, it shows an empty placeholder and the line "Brak: wbudowana dramatyczna poza…". The line also gives the price of adding one: "Jedna referencja więcej: +$0.005 za pozę." This is the estimate with the reference minus the estimate without it, for the model selected.
  - **Wybierz… / Zmień…** opens Foundry's file picker (image type), so the GM can pick any world or Data file or upload one. The choice is stored per actor and costs nothing.
  - When one is set, the picture is shown in the row with its file name. Clicking the thumbnail opens it full size (Foundry ImagePopout). **✕** removes it; poses already made keep the record of which reference they used.
- The ref line of the pose panel and the confirmation dialog say "wzorzec [+ arkusz referencyjny] + referencja pozy". **The confirmation dialog also shows the pose reference picture**, captioned "Referencja pozy wysłana do modelu: <file> (kopiowana jest tylko poza ciała)", because it is model input.
- History: a version made with a pose reference gets a small person-walking badge on its thumbnail. Its tooltip, and the info line of the current pose, say "poza z <file>".
- Readiness board ("Gotowość"): the pose cell's tooltip adds "Referencja pozy: <file>". The plan line reads "Poza intro · jakość średnia, poza z <file>", and its price includes the extra reference. Clicking the cell opens the workshop on the pose panel, where the picture is shown.
- Players: nothing new is reachable. The workshop opens only for a GM, `canGenerate()` requires a GM, and choosing or clearing the reference re-checks `game.user.isGM`.

## Storage

- `flags.moinens-talking-heads.art.introPoseRef`: the path, cleaned by `cleanPath` (`data:`, `javascript:`, quotes and similar are refused).
- `art.introPoseGen.poseRef` and `history[].poseRef`: the reference that version used. It is kept only together with a raw picture. `pickPose` brings it back with the version.
- Batch items carry `payload.poseRef`. `onBatchResult` passes it on to `processPose`, so a Batch pose records it too.

## Prompt wording (pose.mjs)

Without a pose reference the prompt is unchanged: the built-in "JoJo" dramatic pose.

With a pose reference, the references go in this order: [anchor keyed picture or portrait, reference sheet (if set), pose reference (always last)]. The prompt:

> Using the reference images, draw this SAME character in EXACTLY the body pose of the pose reference, as the opening splash page of their comic introduction. There are TWO|THREE reference images. The FIRST is the character as drawn for this game: take the face, the identity, the body type, the hairstyle, the outfit, the colours and the art style from it. [The SECOND is the character's full-body reference sheet: take the COMPLETE outfit from it, from head to toe, including everything the first image does not show (the lower half of the outfit, legs and footwear); never invent any part of the outfit.] The SECOND|THIRD is the POSE REFERENCE: copy ONLY the body pose from it - the stance, the angle of the torso, head and hips, the position of the arms, hands, legs and feet, the weight and balance, and the camera angle and foreshortening. Take NOTHING else from the pose reference: not its face, identity, body type, hair, clothing, colours, props, background, lighting or drawing style; whoever it shows is only a pose model. If it shows several figures, use the most prominent one; if it does not show the whole body, continue the pose naturally for the parts it hides. Draw it in the first reference's OWN comic art style (the same line work, colouring, shading and rendering), never in the pose reference's style. Keep the same face, identity, age, body type, hairstyle, outfit and colours as the character's own reference. Copy the outfit EXACTLY as designed in the character's own reference (never from the pose reference): …(the user's outfit + anatomy clause, unchanged otherwise)… Framing: the WHOLE figure … No text, no speech bubbles, no motion lines, no effects, no props that are not in the character's own reference (ignore anything held in the pose reference), no floor, no cast shadow. BACKGROUND: a single completely uniform flat pure <key> … + key footer (unchanged).

## Cost

A pose reference counts as one more reference picture everywhere: workshop estimate, run confirmation, readiness plan, and the per-run cap.

- 2.6 Sunburst: `pose26Cost` already scaled with the number of references. The new `extraRefsUsd` adds 576 tokens at $8/M, about **+$0.0046 sync** per extra reference (half that in Batch). Medium: 1 ref $0.0463, 2 refs $0.0509, 3 refs $0.0555.
- 2.5 Sunburst (measured figure): **changed**. The measured figure used to ignore extra references, including the existing reference sheet. It now adds the same per-reference amount. ai-gen's models.mjs says 2.5 and 2.6 have the same token rates. Medium Now: 1 ref $0.023, 2 refs $0.0276, 3 refs $0.0322; Batch is half.
- The live run showed that ai-gen shrinks every extra reference to a 512 long edge (the pose reference arrived at the provider as 336×512 webp). The 512-tier token figure therefore matches what is really sent.

## Native alpha (multi-reference trap)

`cutPose` always tries `alphaCutout` first, whatever the number of references, and falls back to chroma. Only the comment changed. Checked live with 2 references (anchor + pose reference) and 3 references (anchor + sheet + pose reference) returning an already transparent RGBA PNG: the console said "came back transparent; its own alpha is used", the corner pixel had alpha 0 and the body alpha 255. A flat cyan answer with 3 references still goes through chroma and cuts out correctly. A node test covers the native-alpha path as well.

## Files changed

- `scripts/expr/pose.mjs`: `poseRefClause`, `POSE_OUTFIT_CLAUSE_REF`, `posePrompt(key, {sheet, pose})`, `poseRefOf(..., pose)`, `poseRefPaths` (pose reference last), `posePromptOpts`, `fileLabel`, `extraRefsUsd`, 2.5 cost with extra references.
- `scripts/expr/art.mjs`: `introPoseRef` in `normalizeArt`, `poseRef` on pose entries, `putPose({poseRef})`, `setPoseRef(art, path|null)`.
- `scripts/expr/generate.mjs`: `poseRefFor` passes `art.introPoseRef`; Now and Batch use `posePromptOpts(ref)`; `processPose({poseRef})`; batch `payload.poseRef`.
- `scripts/expr/workshop.mjs`: pose reference row (`#poseRefHTML`), actions `poseRefPick` / `poseRefView` / `poseRefClear`, honest extra price, confirmation line with the picture (`#poseConfirmLine`), history badge and tooltip.
- `scripts/expr/readiness.mjs`: plan label `MTH.Ready.Plan.poseRef` with the file name; the pose cell tooltip names the reference.
- `styles/module.css`: one block after the pose panel rules (`.mth-ws-poseref*`, `.mth-ws-pose-mark`).
- `lang/en.json`, `lang/pl.json`: `MTH.Gen.PoseRef.*` (12 keys), `MTH.Ready.Plan.poseRef`, `MTH.Ready.PoseRefTip`.
- `dev/test-expr-pose.mjs`: 8 new tests.
- Line endings: `workshop.mjs` and `module.css` were CRLF and stay CRLF. `art.mjs` is CRLF again after an edit briefly mixed LF lines into it.

## Verified

- **Node, all 30 `dev/test-*.mjs` pass.** New tests in `test-expr-pose.mjs`:
  - the prompt is identical without a pose reference;
  - the 2-picture and 3-picture prompts;
  - reference order and de-duplication;
  - the cost with 1, 2 and 3 references (2.6 and 2.5, Now and Batch, learned figures untouched);
  - `introPoseRef` cleaning, set and clear, and that history keeps `poseRef`;
  - `fileLabel`;
  - native alpha versus the flat key colour.
- **Live, lane 1, GM "claude", in Polish.** `fetch` was mocked for every provider host, with a fake key in the client setting `moinens-ai-gen.apiKey.openai`. Every call (15) carried the fake key. No request left the browser. The fake key was cleared afterwards and no world key store was created.
  - **File picker:** choosing a file stored the reference; the thumbnail, file name and price change ($0.046 → $0.051) appeared.
  - **Full-size view** opened.
  - **Confirmation dialog** showed the picture.
  - **Now, 2.6:** a real click on Generuj, with the mocked provider.
    - The request went to /v1/images/edits with 2 images (anchor 864×1536 png, pose reference 336×512 webp).
    - The prompt held the pose clause and no JoJo text.
    - The pose was applied (native alpha) with `introPoseGen.poseRef` recorded.
  - **3 references:** the reference sheet was set (as a test value) and the run repeated. Three images were sent, with the THREE/THIRD prompt. Both the native-alpha answer and the flat cyan (chroma) answer were cut out correctly.
  - **Batch, 2.5 Sunburst**, run from the console (`submitPose`):
    - the JSONL line had 3 `images` and the THIRD clause;
    - the mocked batch was then completed and `checkBatches` applied it (status done);
    - `poseRef` was recorded from the payload.
  - **History:** the badges and the tooltip "poza z v8test-omni.png" appeared.
  - **Readiness board:** the cell tooltip named the reference. With the recipe set to Bohater, "Pokaż plan" showed "Poza intro · jakość średnia, poza z v8test-omni.png … do ~$0.051". No plan was started; the selection was cleared and the recipe set back to the default.
  - **Player** (Test Gracz 1): `canGenerate()` false, `openWorkshop` returns null, no workshop.
- Screenshots: `dev/screenshots/pose-ref/01` to `09` (`01-panel-empty-pl`, `02-poseref-set-pl`, `02b` zoom, `03-filepicker`, `04-confirm-with-poseref-pl`, `05-now-result-pl`, `06-history-three-refs-batch-pl`, `07-view-full-size`, `08-board-tooltip-pl`, `09-board-plan-pl`).

## Not done or not verified

- **No real paid generation was run.** Whether gpt-image-2.6 / 2.5 really copies only the pose (and not the face, clothes or style of the pose model) is unverified. The mock returned a fixed silhouette.
- The +1-reference prices are extrapolated from the measured one-reference figure plus token rates, not measured with a pose reference.
- The batch run was started from the console, not with the workshop's Batch button (that button calls the same `submitPose`). The board's Teraz run was only planned, not started.
- The English UI was not looked at live (the en strings exist; tests and the first page load used en).
- The player test used a player who owns no character with art. Gating does not depend on ownership (GM-only), but an owner was not tried live.
- A pose reference that is deleted from disk later makes the next try fail. It goes through the normal pose failure note; no pre-check was added.
- If the GM changes the pose reference between approving a board plan and its turn to run, the run uses the current reference, and the price may differ by one reference. The board does not re-check the pose price, as before.

## Provisional choices

- Stored per actor as `art.introPoseRef`, chosen with Foundry's file picker. There is no drag and drop, and no list of world images beyond the picker.
- The pose reference is always the last reference.
- Polish name: "Referencja pozy", matching the existing "arkusz referencyjny".
- 2.5 Sunburst's measured price now also counts extra references, so the reference sheet path costs a little more than it used to show.

## Test leftovers in the lane-1 world copy (test-only)

Szara Wampirzyca now has:
- `refSheet` = its portrait (a fake sheet);
- `introPoseRef` = `moinens-talking-heads/poses/v8test-omni.png`;
- 4 silhouette poses.

Atom Eve has the same `introPoseRef` and its pose cleared.

The mock files are in `%LOCALAPPDATA%\FoundryVTT-1\Data\moinens-talking-heads\poses\szara-wampirzyca-FtxZl2ve7PGup6Gj.*`. They exist only in the lane's Data, not in the main Data.
