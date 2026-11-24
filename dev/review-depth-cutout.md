# Adversarial review: depth parallax + cutout (proposal v0, sections 2.3, 3, 5, 6)

Reviewer angle: can `api.parallax.attach()` really be built on `moinens-ai-gen/scripts/parallax/portrait.mjs`, and what breaks once cutouts, parallax, many busts and real player hardware meet. All paths are relative to `modules/moinens-ai-gen/scripts/` unless stated otherwise. Nothing was run on a GPU and no model was downloaded.

Severity counts: 3 blockers, 13 major, 8 minor.

---

## A. The attach() API against portrait.mjs as it is

### A1. BLOCKER: in cutout mode the flat `<img>` stays visible under the overlay, so every displaced edge shows a double silhouette (proposal 5, 6)
- Evidence: `parallax/portrait.mjs:435` puts the canvas *after* the `<img>` and never hides the `<img>`. `:703-705` sets the canvas opacity from a spring. `portrait-core.mjs:262` fades the overlay in and out (`oT = m / FADE_AT`). The design depends on "canvas fully covers an opaque rectangle" (`portrait-core.mjs:182-191`: "the plain `<img>` shows and the canvas is transparent").
- What goes wrong: with an alpha cutout, parallax moves the hair or shoulder edge by about 5-11 CSS px. Where the moved canvas pixel is now transparent, the static flat cutout underneath shows through. The result is a permanent ghost halo of the original silhouette. During the opacity fade (`opacity` between 0 and 1) two semi-transparent silhouettes are blended, which doubles hair strands.
- Fix: in `alphaMode:"image"`, the host owns visibility. Hide the `<img>` (`visibility:hidden`, keeping layout) as soon as the first canvas frame lands, and remove the opacity cross-fade. Ease the *look* to 0 instead, then swap at zero displacement (look = 0 gives an identical image, see `cropForLook`).

### A2. BLOCKER: the existing hole fill paints the removed background back in, fully opaque (proposal 6, "holes transparent")
- Evidence: `parallax/parallax-gl.mjs:83-96` mixes only RGB (`c = mix(c, bgc, hole)`). Output alpha is always `src.a` from the near-side sample (`:119`). `bgc` is read from the far side of the edge, which in a cutout is alpha 0.
- What goes wrong: the RGB under alpha 0 is either the original background (PIL `putalpha`, `dev/cutout-test/birefnet_test.py:93`) or whatever libwebp left there (`save(lossless=True)` without `exact=True` lets the encoder rewrite fully transparent RGB). Either way, an opaque stripe of the old orange, gray-brown or black background appears beside the silhouette whenever the bust tilts.
- Fix: the shader needs a real alpha path. Use premultiplied sampling; take `bga` from the fill sample and output `mix(src.a, bga, hole)`. For `alphaMode:"image"` it is simpler to fill holes with alpha 0 at the silhouette and keep the RGB fill only where both sides have alpha > 0.5. Save cutouts with `exact=True` anyway.

### A3. BLOCKER: the asset model ties the drawn picture to the depth-lookup key, so attach cannot draw a cutout with the base image's map (proposal 2.3, 6)
- Evidence: `portrait.mjs:198` (`assetKey` uses `info.image`) and `:223` (`loadPortrait(info.image, ...)`). `info` is the object from `depthIndex.lookup()`, and `info.image` is the lookup key (`depth/depth-index.mjs:122-123`).
- What goes wrong: the proposal looks up the map by `art.base` but wants to draw `art.cutout`. The current code would upload and draw `art.base`, the opaque original, and would share that texture with the actor sheet of the same image.
- Fix: the asset key must be `(drawImage, depthPath, rev, alphaMode, conditioning)`, and `image` becomes a separate parameter. This is a refactor of `acquireAsset` and `buildAsset`, not an added export.

### A4. MAJOR: PortraitView is bound to an ApplicationV2 sheet, not to a host element (proposal 6)
- Evidence: `portrait.mjs:47` (`views` is keyed by `app`), `:639` (`this.app.rendered`, `this.app.minimized`), `:456` (`this.app.element`), `:558` (`typeParallaxOf(this.doc)` needs `doc.documentName` and `doc.type`), `:741-772` (the attach and drop lifecycle runs off render and close hooks), `:753` (views whose app is not rendered are dropped on every attach).
- What goes wrong: a stage head has no app. Faking one (`{rendered:true}`) works until something calls `refreshPortraits()` (`:782`), which only re-attaches `openActorSheets()`, or `dropAll()` on a setting change (`:785`). After a `depthIndex.onChange` or a `portraitParallax` toggle, stage heads are destroyed and never recreated.
- Fix: split PortraitView into an element-bound core with handle ownership (`attach` / `detach`), and keep a sheet adapter on top of it. `refreshPortraits` must notify handle owners, for example with a `handle.onInvalidate` callback, instead of only re-scanning sheets.

### A5. MAJOR: the frame guard and the kill switch are page-wide and permanent (proposal 5, 6, "the same performance guard")
- Evidence: `portrait.mjs:57` (one `disabled` flag), `:61` (one `guard`), `:366-372` (`tooSlow` runs `dropAll()` for every view), `portrait-core.mjs:294` (`maxCostMs = 8` is the summed cost of all views).
- What goes wrong: the stage is always on screen and always animating (breathing). Six busts sum their cost into one 8 ms budget. On an iGPU this trips within about 4 seconds (20 warm-up frames plus a 60-frame window at 30 fps). Parallax then dies for the rest of the session on the stage *and* on every sheet, with one notification and no per-bust degradation. In the other direction, an expensive sheet portrait can kill the stage.
- Fix: guard per consumer, with graceful steps (lower backing resolution, then 15 fps idle, then fewer simultaneous parallax busts with only the speaker in depth, then flat). Use a separate guard or budget for `attach` handles. Re-arm the guard on scene change.

### A6. MAJOR: the guard's on/off probe freezes every bust for about 20 frames every 30 s on browsers without a GPU timer (proposal 5)
- Evidence: `portrait-core.mjs:313-317` (no GPU times and a slow page lead to `probe`) and `portrait.mjs:332-334` (while probing, `step = 0`: the motion clock pauses and nothing is drawn).
- What goes wrong: Firefox (no `EXT_disjoint_timer_query_webgl2`) on a heavy scene, such as moinen-maps destruction or weather, has a median gap above 55 ms. Every 30 s all busts on all such clients stop breathing for about 1 s, then resume. On sheets this was invisible because the pointer drove the motion. On an always-visible stage it is a visible hitch.
- Fix: for stage handles, measure cost without stopping the motion, for example by skipping draws while the motion clock keeps running, or measure with the CSS breathing fallback during the probe.

### A7. MAJOR: per-frame layout thrash plus backing-store reallocation when the host is CSS-transformed (proposal 5: CSS breathing scale, focus scale 1.04)
- Evidence: every `draw()` calls `#placement()`, which runs `getBoundingClientRect` on the img, on each clip ancestor and on the offsetParent (`portrait.mjs:584-626`), then *writes* left, top, width and height. Views are drawn in sequence (`:337-342`), so for N busts the reads and writes interleave and force N synchronous layouts per frame. `backingSize` is computed from `p.visible.w/h` (`:623`), which is the *screen* rect after transforms.
- What goes wrong: the WAAPI breathing scale (+1.8 %) and the focus scale (1.04 vs 0.97) change the screen rect every frame. The canvas `width` and `height` are reassigned almost every frame (`:624`), which reallocates and clears the 2D backing store per bust per frame. MutationObserver and ResizeObserver do not see WAAPI transforms, so placement is only correct because of these per-draw reads.
- Fix: for stage heads, put the canvas *inside* the transformed element at 100 % / 100 % and size the backing from layout size (`offsetWidth × dpr`), not from the transformed rect. Do all reads before all writes. Better still, see A8.

### A8. MAJOR: N detached-canvas-to-2D copies per frame is the wrong shape for a single bottom strip (proposal 5, 6)
- Evidence: `portrait.mjs:679-701`. The host canvas grows to the largest view and never shrinks (`:680`). Each view clears it (`parallax-gl.mjs:285-286`), draws, then `ctx.drawImage(hc, ...)` into its own 2D canvas. The context is `preserveDrawingBuffer:true` (`parallax-gl.mjs:127`).
- What goes wrong: with 6 busts, every frame does 6 full GL passes, 6 WebGL-to-2D transfers (each a cross-context sync in Chrome's GPU process), and 6 accelerated 2D canvases plus a preserved WebGL buffer kept in memory. This scales with bust count times DPR², and nobody has measured it. The old use case was one or two sheet portraits on pointer hover only.
- Fix: one stage-wide WebGL2 canvas, one draw call per bust into its own viewport, and no copies. Brightness, tone, blue tint and the focus scale become uniforms. DOM elements stay only for hit-testing, nameplates and the control bar. Overlap order is the draw order. The shared shader and `parallax-gl.mjs` remain reusable; only `portrait.mjs`'s overlay mechanism is the wrong tool. Before choosing either design, benchmark 6 busts at DPR 1 and 2 with `portraitApi.benchmark` on a GTX 1080 and on an Intel UHD 620-class laptop.

### A9. MAJOR: the iGPU budget is plausible to blow at common laptop DPRs (proposal 5)
- Estimate from the code: at strength 0.5, `offsetFor` gives about 28 source px on a 941-px-wide image. The depth texture is capped to about 576×1024 (`DEPTH_SIDE`), so `stepsFor` gives about 18 linear steps, plus 6 bisections, 4 gradient taps, up to 15 hole-fill taps and 4 light taps: roughly 35-45 texture fetches per pixel.
- Bust size: 70 % of about 950 px safe height is about 665×374 CSS px, or 0.25 MP. At DPR 1.5 (a 1080p laptop at 150 %) that is 0.56 MP per bust and about 3.4 MP for six. 3.4 MP × 40 fetches is about 135 M fetches per frame. On a UHD 620 that is several ms per frame, which already approaches the 8 ms guard (A5) without the Foundry canvas.
- `backingSize(..., {cap:4, maxPixels:8.3e6})` (`portrait.mjs:623`) allows up to 8.3 MP *per bust* on 4K or DPR 2.
- Fix: in stage mode, cap backing at DPR 1 or about 0.5 MP per bust (the depth effect is soft, and full DPR buys nothing). Cap steps lower when idle. Animate only the speaker in depth and keep the others on cheap CSS breathing.

### A10. MAJOR: the texture budget is not "shared"; emotions and crossfades double it (proposal 5, emotion crossfade 320 ms)
- Evidence: `portraitTextureSide` uploads at *natural* size up to 4096 with mipmaps (`portrait-core.mjs:163-169`, `parallax-gl.mjs:178-179`). Assets linger 10 s after release (`portrait.mjs:52`, `:266`).
- Numbers: about 8 MB per 941×1672 RGBA image plus about 4.7 MB of RGBA16F depth per bust. A 2048×3640 portrait is about 40 MB. Six busts with emotions, each crossfade holding two assets, plus 10 s lingering puts several hundred MB of VRAM on top of Foundry's own textures on 2-4 GB laptops.
- The "crossfade colour + depth at once" needs either two draws per bust (twice the cost during the fade) or a new two-texture shader. Two different maps also produce two different displacements, so the fade ghosts unless the look is eased to 0 first.
- Fix: cap stage textures at the displayed size times 1.5 (the old W6-N rule, removed for sheets in W6-Q). Emotion change: ease the look to 0, swap at rest, then ease back.

### A11. MINOR: breathing is in lockstep and means something different from what the proposal says (proposal 5)
- Evidence: `portrait.mjs:644` calls `breathLook(clock, 1)` with no phase. `parallax-fx.mjs:85` supports a `phase`, and tokens use `phaseOf()` (`token-parallax.mjs:373`). ai-gen's "breathing" is a slow *tilt*, while the proposal's is a +1.8 % *scale* at the feet.
- What goes wrong: all busts tilt in sync, which contradicts "random phase per bust". When both breathing layers are on they are not one designed motion.
- Fix: pass a phase per handle, and decide which breathing owns the bust in depth mode.

### A12. MINOR: pointer and drive plumbing does not fit `#mth-stage` with `pointer-events: none` (proposal 4, 6)
- Evidence: the pointer comes from `pointermove` on the sheet root (`portrait.mjs:442`).
- What goes wrong: the stage root receives no events. `drive:"pointer"` would see nothing.
- Fix: `drive:"external"` only. The host feeds `setLook`. Drop `"pointer"` from v1.

### A13. MINOR: settings coupling
- Evidence: the world setting `portraitParallax` and the `portrait.*` fx world settings gate attach handles too (`portrait.mjs:87-89`, `:70-77`).
- What goes wrong: a GM who turns off sheet parallax also loses the stage's.
- Fix: a separate `stage` target in `FX_DEFAULTS` and in the settings.

---

## B. Cutout plus depth: what goes wrong at the edges

### B1. MAJOR: the busts are cut by the image frame, and the cut edge is the part that moves most (proposal 3, 6 "no overscan, transparent outside")
- Evidence: all three test portraits end in an opaque body at the bottom, and Szara is also cut at the left and right (`compare-szara-wampirzyca.jpg`). The depth maps are *nearest* at the bottom: bottom-row mean 171 / 214 / 171 out of 255, and the bottom-right corner of rudy's map is 235 (measured on `worlds/invincible/portraits/*_depth.webp`). With no overscan the shader clamps (`parallax-gl.mjs:70`, `CLAMP_TO_EDGE` at `:264`).
- What goes wrong: tilting down stretches the last row into a smeared band. With "transparent outside", tilting up lifts the body off the anchor and opens a see-through gap at the bottom of the bust. Cut arms (Szara) tear the same way at the sides. Hair displaced past the top or side of the box is cut off, because the canvas equals the image box.
- Fix: per-edge policy. Edges where alpha touches the frame (detect from the alpha of the outermost rows and columns) keep a small overscan or clamp and get a soft alpha fade of about 3 % of the height (the "card" mask, applied to cutouts too). Free edges get a transparent padding margin of `overscanFor` px so displaced hair is not clipped.

### B2. MAJOR: depth edge and alpha edge do not coincide, causing tearing of thin strands and erosion of the silhouette (proposal 2.3, 3)
- Evidence: maps are smooth around the silhouette and are downscaled to ≤ 1024 (`DEPTH_SIDE`) then dilated by 2 texels (`portraitCondition`, `parallax-core.mjs:398-404`). Cutout alpha comes from BiRefNet at 1024² resized bilinearly (`birefnet_test.py:16`, `:23`). The three maps are *lossy* VP8 (`VP8X/ICCP/VP8` chunks, R≠G≠B: chroma noise and ringing exactly at the silhouette).
- What goes wrong, part 1: thin hair strands (Białowłosa and Rudy have many, see `zoom-edges.jpg`) are alpha 1 but sit at background depth. They slide at background speed against the head and visibly detach.
- What goes wrong, part 2: in the dilated ring, alpha is 0 but depth is foreground. The ray hits transparent texels, so the silhouette erodes on the leading side.
- Fix: condition the depth *with the cutout alpha as the mask* (the B channel already exists: `conditionDepth` `mask`, `parallax-core.mjs:441-488`). Then:
  1. Normalise over the figure only (`normalizeRobust` with mask, `depth/post.mjs:45-50`).
  2. Push-pull or inpaint foreground depth outward past the alpha edge, so every alpha > 0 texel carries the nearest figure depth.
  3. Set alpha-0 regions to the inpainted figure depth, not to the background.
  4. Generate maps as lossless PNG (ai-gen's own `png16`), not lossy WebP.

### B3. MAJOR: removed-background depth still drives normalisation and focus, so the whole bust slides instead of turning (proposal 6)
- Evidence: robust normalisation runs over the whole map with no mask (gray8 maps have `mask: null`, `parallax-core.mjs:314-322`). `focus` defaults to 0.45 (`viewDefaults`).
- What goes wrong: once the background is invisible, nearly the whole figure is in front of the focus plane. All of it moves in the same direction. That reads as a cardboard cutout sliding (and pulling its anchored bottom edge, see B1), not as a head turning.
- Fix: renormalise over the alpha mask and set the focus at the figure's median or the face depth. Better, use a per-bust focus from the depth at the alpha-weighted centroid of the top third.

### B4. MAJOR: ai-gen's own depth runs bake a *different* segmentation into the map (proposal 3: "Lite cuts holes, rejected")
- Evidence: depth runs use a BiRefNet **lite** figure mask and `snapToMask` (`depth/engine.mjs:131-149`, `depth/post.mjs:184-210`, `depth/plan.mjs:9`), the same lite model the proposal rejected for cutting a hole in Szara's mesh torso.
- What goes wrong: a map generated with the mask has the mesh pushed to background depth. A ToonOut cutout keeps the mesh opaque, so the mesh slides like background behind the torso and shears.
- Fix: when a cutout exists, feed the cutout alpha into the depth run instead of the lite mask (or skip snapping), and record in the sidecar which mask was used.

### B5. MINOR: the 1671 vs 1672 map is harmless in itself, but the "fits 1:1" claim is unchecked in general (proposal 2.3)
- Evidence: `bialowlosa-w-pomaranczu_depth.webp` is 941×1671 while the image is 941×1672. The shader samples depth in normalised uv, so the scale error is 0.06 % (under 1 px). Nothing in lookup or load compares sizes or aspect ratios.
- What goes wrong: a map generated from a padded, cropped or 518-multiple input is silently stretched onto the cutout, misaligned by tens of px.
- Fix: at load, reject or warn when |aspect(map) − aspect(image)| > 0.5 %. Record the source size in the sidecar.

### B6. MAJOR: lookup is keyed on one exact path, and the proposal's chain breaks it (proposal 2.2, 2.3)
- Evidence: `depthIndex.lookup(src)` is an exact normalised key (`depth/depth-index.mjs:328-342`). Disk discovery only knows `<base>_depth.png` and W6-R run names (`depth/post.mjs:457`, `:471-478`). `_depth.webp` is **never** found by browsing. The three sample maps resolve *only* because the world index already holds entries for them (`gray8`, found in `worlds/invincible/data/settings/000281.ldb`). Players see only index entries (`depth-index.mjs:298`).
- What goes wrong:
  - A GM who drops `<name>_depth.webp` next to a new portrait gets no parallax, for anyone.
  - If `actor.img` is set to the cutout (a natural thing to do), lookup misses unless `art.base` is filled in.
  - The sheet's "Generate depth" button keys the new map on `doc.img`, which is the cutout (`portrait.mjs:794-797`), so the map is generated *from a transparent image* and stored under the cutout key, which TH's `lookup(art.base)` misses.
- Fix: look up `[art.cutout, art.base, actor.img]` in order. Have TH call `api.depthMaps.remember(cutout, sameInfo)` when the GM pairs them. Make "Generate depth" use the base image when a cutout exists. Document that hand-made maps must be registered through the depth window, not by name.

---

## C. Cutout workflow

### C1. MAJOR: a local Python tool writes "next to the original" on the GM's disk, which is not the server for a remote or hosted world (proposal 3.2)
- What goes wrong: the user already runs a remote host (foundry.snieg.ovh behind Cloudflare; see the gm-console memory note). Forge and other hosted servers are the same: files written on the GM's PC never reach `Data/`. Even locally, the tool needs Python, torch with CUDA, the BiRefNet code checkout and the ToonOut `.pth`.
- The test loaded the weights with key-renaming regexes and `strict=False` (`birefnet_test.py:51-52`), printing missing and unexpected counts that were never asserted as 0. A partially loaded model fails silently.
- Fix: the tool emits files, and the actor-config window uploads them (`FilePicker.upload`, GM). Put `assert not missing and not unexpected` in the tool. Ship a pinned requirements file plus a one-line ONNX-CPU fallback (the full BiRefNet ONNX ran at 7-18 s per image, acceptable for batches).

### C2. MAJOR: discovering files by naming convention means 404 probes for every player (proposal 3.2)
- Evidence: players cannot browse files (`FILES_BROWSE` is TRUSTED+ by default). That is exactly why ai-gen built an index (`depth-index.mjs:11-17`).
- What goes wrong: probing `<name>_cutout.webp` by fetch or HEAD for every staged actor on every client produces console 404 noise and a delay before entry.
- Fix: only the GM resolves the convention, once (browse), and writes `flags...art.cutout`. Players read only flags.

### C3. MAJOR: the naming convention collides and has nowhere to go for read-only sources (proposal 3.2)
- What goes wrong:
  - `szara-wampirzyca.png` and `szara-wampirzyca.webp` in one folder share `szara-wampirzyca_cutout.webp` (the same bug ai-gen fixed in W6-R with hashed names).
  - Art in `systems/`, `modules/`, compendium art, URLs or S3 cannot have a file written "next to" it, and a module update deletes anything written there.
  - Overwriting a cutout under the same name is served stale from browser and Cloudflare caches.
- Fix: reuse ai-gen's `depthPathsFor`-style naming (hash plus fallback dir `ai-image-gen/_depth/`-like) and add a `?v=rev` cache-buster stored in the flag.

### C4. MAJOR: no colour decontamination, so fringe haloes appear (proposal 3)
- Evidence: `birefnet_test.py:92-93` just `putalpha`s on the original RGB. Semi-transparent hair and edge pixels keep the original background colour mixed in (orange for Białowłosa, gray-brown for Szara). `zoom-edges.jpg` shows darkened, tinted outlines over green.
- What goes wrong: over a dark Foundry map, with brightness 0.6 and a blue tint, each bust gets a visible coloured rim.
- Fix: foreground colour estimation before saving (for example, multi-level foreground estimation such as pymatting `estimate_foreground_ml`), `exact=True` in the save, and premultiplied-correct sampling in the shader (A2).

### C5. MINOR: 1024² squash and bilinear alpha upsampling soften hair (proposal 3)
- Evidence: `birefnet_test.py:16` resizes 941×1672 to 1024×1024, a 1.63× vertical squash, and `:23` upsamples the alpha bilinearly.
- Fix: guided-filter upsampling of the alpha with the RGB as guide, or an HR variant or tiled inference for tall portraits.

### C6. MAJOR: the four-corner alpha test misclassifies both ways (proposal 3.1)
- False negatives: a real transparent bust is cut at the frame, so its bottom corners are opaque (all three test cutouts are). The test says "not transparent", and the card fallback masks and frames a real cutout.
- False positives: the fallback chain ends at `prototypeToken.texture.src` (proposal 2.2). Round token art with transparent corners is very common, and it would be treated as a cutout, giving a floating ring token as a "bust".
- Fix: test the **top** corners and top edge for transparency, and require overall alpha coverage below about 85 %. Reject when the alpha boundary is a circle or ring (an alpha-radius test). Never auto-use token textures as busts. Let the GM's explicit `art.cutout` override everything.
- Reading pixels for this, and for the nameplate scan, needs same-origin or CORS images. Cross-origin assets (Forge CDN, S3) taint the canvas.

### C7. MINOR: the card fallback with depth is undefined (proposal 3.5)
- Problem: it is not stated whether a rectangular card with a map uses the opaque overscan path (the current sheet behaviour) or `alphaMode:"image"` with `mask-image`. `mask-image` applies to the DOM element, so it works over the overlay canvas only if the canvas is inside the masked element (see A7).
- Fix: state that cards use the opaque path inside the masked container.

### C8. MINOR: transparent generation on GPT Image 2.6 is unverified (proposal 3.4)
- Evidence: `providers/models.mjs:83-89` marks 2.6 Flare and Sunburst `transparent: true` with "unverified live". Only 2.5 is documented. The user's openai-image2 skill also warns that gpt-image-2 rejects `transparent`.
- Fix: default the bust type to 2.5 until 2.6 is verified live. Generated busts should be composed with the bottom cut by the frame on purpose, and B1 handled.

### C9. MINOR: licensing is fine, with an attribution duty
- Checked on Hugging Face (2026-11-24):
  - `joelseytre/toonout`: MIT, base ZhengPeng7/BiRefNet. Its training data (the ToonOut dataset) is CC-BY 4.0.
  - `ZhengPeng7/BiRefNet`: MIT.
  - `onnx-community/BiRefNet-ONNX`: MIT. Its variant and resolution are undocumented.
- No non-commercial terms. Record all three, plus the BiRefNet code checkout's licence, in ATTRIBUTION. Pin the exact ONNX file hash, because the ONNX card does not say which BiRefNet variant it is.

### C10. MINOR: download size per player (proposal 2.2, 5)
- Problem: lossless alpha WebP at natural size is about 1-3 MB per pose. With emotions times busts, the entry animation (250 ms) runs before the image or map has loaded (A10).
- Fix: preload all poses of staged actors on `stage` change. Enter only after decode, or enter flat and upgrade to depth later. The overlay already loads asynchronously; make the flat-to-depth swap invisible (A1).

---

## Recommended changes to the proposal, short form

1. Section 6: replace "reuse portrait.mjs overlays" with **one stage-wide WebGL canvas in ai-gen** (`api.parallax.stage(hostEl)` returning per-bust handles). It reuses `parallax-gl.mjs` and the depth pipeline, has its own guard with graceful steps, a DPR-1 cap, and a phase per bust. Measure 6 busts on a GTX 1080 and on a UHD 620 before committing.
2. Add an **alpha-aware shader path**: premultiplied sampling, alpha-aware hole fill, per-edge frame policy (clamp plus fade on frame-cut edges, transparent padding on free edges), and the cutout alpha as the depth mask with inpainted figure depth and figure-only normalisation and focus.
3. Section 2.3: lookup chain `[cutout, base, img]`, `remember()` pairing, an aspect-ratio check, and "Generate depth" from the base image with the cutout as mask.
4. Section 3: GM-side resolution into flags, upload via FilePicker, hashed names plus fallback dir plus rev, colour decontamination, strict weight loading, and a top-edge plus coverage alpha test with no token textures.
