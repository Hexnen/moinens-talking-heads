# Roleplay repo: expressions and poses pipeline (findings, 2026-11-24)

Source files: the user's private GitHub roleplay app. Copies of the relevant files are in this folder; `all/` holds the larger set and `tree.txt` the repo tree. A short digest follows.

## Workshop (character art pipeline)
- **One anchor portrait per character.** It is made with gpt-image-2 at 1024×1536 from up to 6 reference photos. Naming contract: the prompt refers to the photos as `ref1..refN` (lib_workshopCatalog_refs.ts, lib_workshopCatalog_anchor.ts).
- **Expressions.** The catalogue has 27 emotions × 3 intensities = 81 (src_lib_roleplay_workshopCatalog_expressions.ts).
  - Every expression is an EDIT of the anchor only. Expressions are never chained, i.e. never edited from another expression.
  - Prompt shape: "Using the reference image, change the facial expression to: {clause}", plus a keep-everything clause (same person, outfit, framing, lighting, background).
- **Views and poses.**
  - Views at 20°, 45° and 90°.
  - The pose cascade starts from the standing pose and goes to contrapposto, arms_crossed, sitting, walking and action.
  - Custom poses come from a pose image, prompted with "Take ONLY the pose".
- **Background removal.** Generations use a chroma-key background (lib_workshopCatalog_keyColors.ts). `chromaCutout` (lib_workshopChroma.ts) removes it WITHOUT cropping, so VN sprites swap 1:1 at the same size and position. A `-raw` copy is kept. Lineage and history are recorded.
- **Batch.** There is batch generation (lib_workshopBatch.ts) with cost estimates.

## Faces tab (use at play time)
- An LLM "painter" picks `use_face` per chat message (lib_painter*.ts).
- FadePortrait crossfades between faces (MessageBubble_FadePortrait.tsx).
- FacesPanel / FacesBasePicker / FacesCropDialog: choose the base and crop it.

## Porting notes (mine, not decisions)
- Drop the roleplay's 15° head-tilt allowance: busts must swap 1:1.
- Each expression needs its own cutout and depth map: `{key, label, img, depth?}`.
- Start with about 8 base emotions, not 81.
- moinens-ai-gen already has providers that accept reference images: OpenAI edits, OpenRouter input_references, Gemini inline_data. It also has batch and depth maps, and the cutout tool lives there too (one ToonOut mask for cutout and depth).
