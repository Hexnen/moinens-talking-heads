# Malarz — pipeline obrazkowy: HANDOFF (2026-07-08)

Stan pracy nad generowaniem obrazów postaci (malarz) — providerzy, modele, pipeline, artefakt. Do kontynuacji w innej rozmowie/przez agenta. Pełna wiedza też w pamięci projektu (`MEMORY.md` → malarz-*, modelslab-*, image-api-providers-landscape, model-benchmark-pipeline, malarz-pipeline-manual).

## Cel
Ocenić/zbudować pipeline generowania NSFW postaci: twarz → sheet → akt/pozy/miny, na wielu modelach. **Konwencja: każdy nowy model przechodzi PEŁNY pipeline (benchmark).** **Każdy obraz w artefakcie ma: provider + koszt + czas + prompt.**

## Providerzy (klucze w /config/workspace/programming/roleplay/)
| provider | klucz | koszt/obraz | uwagi |
|---|---|---|---|
| **ModelsLab** | api-modelslab-roleplay | $0,0047 | warm, NSFW bez bramki, katalog ZAMROŻONY na starych wersjach (Prefect v1.5, WAI stara). Endpoint v6 text2img/img2img/deepfake. |
| **Runware** ⭐ | api-runway-roleplay | ~$0,0019–0,0026 | warm ~5 s. AIR source konta=`roleplay`. **modelUpload** pozwala wciągnąć DOWOLNĄ najnowszą wersję z CivitAI. DZIAŁA (v8 potwierdzony). Konto zasilone. |
| **Nano Lite** | api-or-roleplay (OpenRouter) | $0,034 | `google/gemini-3.1-flash-lite-image`. Sheety/miny/twarze fikcyjne. Blokuje realistyczne seksowne + realne twarze (IMAGE_SAFETY). |
| **Nano Pro** | api-or-roleplay | $0,135 | `google/gemini-3-pro-image`. Fikcyjne foto (fic_a/b). |

**Granica:** NSFW tylko na fikcyjnych/wygenerowanych-od-zera twarzach. Realne rozpoznawalne osoby / nieletni = NIE. Modele CivitAI bez flagi `Rent` (Prefect v8, WAI v17) — hosting na Runware OK do PRYWATNYCH testów (private+delete), NIE pod komercję.

## Runware — skill (GOTOWY, działa)
`/config/workspace/programming/roleplay/.claude/skills/runware/` (SKILL.md + scripts/runware.sh).
- `source .claude/skills/runware/scripts/runware.sh`
- `rw_upload <digits@digits> <name> <ver> <downloadURL> <architecture>` → AIR `roleplay:<id>`. downloadURL = `civitai.com/api/download/models/<versionId>`. uniqueIdentifier = auto sha256. Onboarding kilka–kilkanaście min. Poll do READY.
- `rw_txt2img <AIR> <pos> <neg> <out> [w h steps cfg scheduler lorasJSON]`
- `rw_img2img <AIR> <seedImageURL> <strength> <pos> <neg> <out> ...` (seedImage=URL na fal CDN; strength 0.5–0.6 tożsamość, 0.72 rozbiera, 0.85 duża zmiana)
- `rw_search <query> [arch]`
- `rw_upscale <URL|UUID|localfile> <2|3|4> <out.png>` — dedykowany **`taskType:"upscale"`** (Real-ESRGAN/SwinIR, **NIE diffusion, NIE LoRA**). `inputImage`=URL/UUID/data URI (lokalny plik → base64 przez `jq --rawfile`). **Bez limitu 2048** (imageInference tnie do 2048) → jedyna droga na prawdziwe hires >2048. Koszt **$0,0013–0,0019/obraz**, ~10–12 s. Zwraca `taskType:"imageUpscale"` + `imageURL` + `cost`. Demo: `wai_card_front.png` 1152×2048 → ×2 = **2304×4096** ($0,0019, ~12 s), plik `ml/runware/wai_front_upscaled.png`.
- `rw_hires <AIR> <seedURL|UUID> <pos> <neg> <out> [w h strength=0.4 ...]` — img2img refine (low strength); to imageInference, więc **CAP 2048** — nie zastąpi upscale na >2048.
- Presety per-model w SKILL.md (WAI: CFG 5–7, Euler a, 20 kroków, rating tagi general/sensitive/nsfw/explicit, neg `censor`; Illustrious/Pony/realistic).

## Modele wgrane na Runware (roleplay:...)
| model | AIR | CivitAI versionId | status |
|---|---|---|---|
| Prefect Illustrious XL **v8** | `roleplay:1@8` | 2864868 | ✅ READY + PEŁNY pipeline (24 obrazy, ~$0,048) |
| WAI NSFW Illustrious **v17** | `roleplay:2@17` | 2883731 | ✅ READY + PEŁNY pipeline (24 obrazy, ~$0,048) |
| RIN SoftSketch Illustrious **v4.0_Niji** | `roleplay:3@4` | 3029105 | ✅ READY + PEŁNY pipeline (24 obrazy, ~$0,048) |
| CyberIllustrious Semi-Realistic **Play V4** | `roleplay:4@4` | 3090637 | ⚠️ upload UTKNĄŁ (>25 min, brak READY) — watcher w tle, rerun gdy wejdzie |
Logi uploadu: scratchpad/ml/runware/up_*.out (grep READY).

### LoRA wgrane na Runware (category=lora)
| LoRA (nazwa z karty) | AIR | CivitAI versionId | plik | status |
|---|---|---|---|---|
| Lhata4564_illu | `roleplay:10@1` | 1154896 | Lhata4564_illu.safetensors | ✅ READY |
| Semi-Realism_Illustrious | `roleplay:11@1` | 1340291 | Semi-Realism_Illustrious.safetensors | ✅ READY |
| 96YOTTEA-WAI | — | 1082928 | 96YOTTEA-WAI.safetensors | ⛔ token-gated (401), pominięte (brak CIVITAI_TOKEN) |
| Toa | — | — | — | ⛔ brak pewnego dopasowania w katalogu CivitAI, pominięte |

Użycie: `rw_txt2img "roleplay:2@17" "$POS" "$NEG" out.png 1152 2048 20 4 "DPM++ 2M Karras" '[{"model":"roleplay:10@1","weight":0.85},{"model":"roleplay:11@1","weight":0.5}]'`.
Reprodukcja karty CivitAI (WAI v17): bez LoRA `ml/runware/wai_card.png` + z LoRA (2/4) `ml/runware/wai_card_lora.png` (seed 275023594, ~$0,005/obraz). Sekcja „WAI v17 — reprodukcja karty CivitAI" + sekcja „Upscale / hires (Runware)" (baza vs ×2, `ml/runware/wai_front_upscaled.png` 2304×4096) dodane do artefaktu (**phase2.html 7,46 MB**). W builderze node() pokazuje realny czas albo „?" (usunięto typowe wartości TYP); 4 kafle WAI mają zmierzone cost/ms.

**Pipeline Runware (2026-07-08):** skrypt `scratchpad/runware_pipeline.sh <TAG> <AIR>` (adaptacja add_smoothmix.sh — Nano+cdn() 1:1, kroki modelowe → rw_txt2img/rw_img2img). **GOTCHA: Runware wymaga w/h w wielokrotności 64** (1264×848 → `invalidWidth`; sheety = 1280×832). 3 modele gotowe (rw_v8/rw_wai17/rw_softsketch), rw_cyber czeka na READY (watcher `scratchpad/cyber_watch.sh` auto-uruchomi pipeline+rebuild). Artefakt przebudowany: **scratchpad/phase2.html 7,27 MB** (18 modeli), do publikacji przez głównego agenta.

## NASTĘPNY KROK (to trzeba zrobić — deleguj agentowi)
Dla KAŻDEGO z 4 modeli Runware uruchom **pełny pipeline** (jak drzewko `prefect-illustrious-xl-v1.5` w artefakcie), kroki modelowe na Runware (rw_txt2img/rw_img2img z presetami Illustrious), Nano-kroki na OpenRouter. Wzorzec skryptu: `scratchpad/add_smoothmix.sh` (przerób ML `i2i/t2i` na `rw_img2img/rw_txt2img`; img2img wymaga uploadu init na fal CDN → URL). Kroki (tag np. `rw_v8`, `rw_wai17`, `rw_softsketch`, `rw_cyber`):
1. twarz♀ (rw_txt2img, prefix Illustrious, 1024×1344)
2. Nano ref v1 (Nano Lite z twarzy) → A/C/naga-ref/poza1/poza2 (rw_img2img str0.85 z Nano-ref)
3. Nano sheet v2 (Nano) → nagi sheet (rw_img2img str0.72, 1264×848, preserve layout+naked)
4. X (rw_img2img z twarzy, sheet-prompt, str0.8) · Y (rw_txt2img sheet)
5. miny (Nano Lite z twarzy: surprised/angry/happy)
6. adapt5 + raw5 (rw_img2img str0.6 z 5 fikcyjnych twarzy: fic_a/b/male/black/asian w scratchpad/ml/newchar)
Zapisuj czasy (ms) i koszty. Pliki do scratchpad/ml/p2 z prefiksem tagu, żeby builder je złapał.

## Artefakt (MANUAL)
URL: https://claude.ai/code/artifact/bdb1e2c7-0cac-4542-b64d-8d2514fa90cd
Builder: `scratchpad/phase2_html.cjs` (Node + sharp→WebP). `node phase2_html.cjs` → phase2.html → publikuj przez Artifact tool z tym samym URL.
- Struktura: MANUAL (przepisy) · Źródła (5 fikcyjnych twarzy) · Krok0 adapt+raw grid · drzewka per model (15: MODELS array).
- **node()** pokazuje: provider (badge, z PROV[cost]) + koszt + czas + prompt. Koszty: ML/LITE/PRO/**RW=$0,0019**. Hover-zoom ×2.4.
- Dodać: 4 modele Runware do MODELS array + ich pliki (tag rw_*). Provider=Runware (RW cost) automatycznie.

## Kluczowe pliki (scratchpad = /tmp/claude-1000/-config-workspace-programming-roleplay/7d051efd-.../scratchpad)
- ml/scratch/fs_<tag>_f.png — twarze od zera (14 modeli)
- ml/p2/ — cały pipeline (nano_, a_, c_, bref_, bp1/2_, nano2_, a2sheet_, sheetX/Y_, adapt*_, raw*_)
- ml/expr/ — miny
- ml/newchar/ — 5 fikcyjnych twarzy (fic_a/b/male/black/asian)
- ml/runware/ — testy Runware
- add_smoothmix.sh — wzorzec pełnego pipeline per model
- phase2_html.cjs — builder artefaktu

## Providerzy — landscape (skrót; pełne w memory image-api-providers-landscape)
Najnowsze wersje CivitAI (Prefect v8, WAI v17) NIE ma na żadnym warm+NSFW API off-the-shelf → **Runware modelUpload = jedyna droga** (i działa). ModelsLab=stare wersje ale zero-tarcia. RunningHub v3 (workflow API). Tensor=SFW. Runware wygrywa.

## Miny ON-MODEL (Runware img2img) — 2026-07-08
Miny generowane bezpośrednio na modelu przez Runware img2img z jego własnej twarzy (init = twarz modelu), zamiast przez Nano Lite. Skrypt: `$SCRATCH/gen_expr_model.sh`. Parametry: **strength 0.45**, 896×1152, 26 kroków, CFG 5, Euler a. Prompt = `masterpiece, best quality, very aesthetic, absurdres, newest, sensitive, 1girl, solo, ` + detal miny (surprised/angry/happy). Testowane na 3 modelach (rw_v8, rw_wai17, rw_softsketch) × 3 miny = 9 obrazów, pliki w `$SCRATCH/ml/expr_model/` + `manifest.tsv`.
**Koszt ~$0,0009/obraz** (łącznie 9 = $0,0082) vs Nano Lite realnie ~$0,034/obraz → **~37× taniej**. Jakość: rw_wai17 najczystsze, rw_v8 mocne miny (lekko przepalone oczy), rw_softsketch angry słabsze (niji zmiękcza w pout). Sekcja w artefakcie: „Miny — na modelu (Runware) vs Nano Lite".

- Klein 4b (fal-ai/flux-2/klein/4b/edit) — miny/edit ~$0,0105/MP (1 MP -> billable 1.0); najlepiej trzyma tozsamosc (edytuje TYLKO mine), ALE bramka NSFW na WYJSCIU blankuje open-mouth/teeth (nsfw=true -> czarny kwadrat 3129 B); enable_safety_checker:false NIE omija; biluje tez odrzuty. W tescie WAI v17 przeszlo tylko happy (surprised/angry zblankowane).

- Phase2 HTML: on-model miny każdego drzewka Runware rozszerzone o 2 miny NSFW (💦 cumming, 👅 droplets, str0.5, ~$0,0013/img) — dane w ml/expr_model2; rw_v8/rw_softsketch on-model = 5 kafli, wai17 on-model row = 5 (strip5), Nano/Klein zostają 3-wide; Nano/Klein blokują NSFW → te dwie tylko on-model.

- phase2.html: on-model miny → 5 par baza↔wariant (wariant po prawej), 15 wariantów niuansu z expr_model3 (img2img str0.42) wstrzyknięte do rw_v8/rw_softsketch + wai17 on-model; Nano/Klein wai17 bez zmian (3-wide).

- Zakres modeli (phase2.html #zakres): 3 modele Runware × 3 podmioty od zera (txt2img) — męski portret / pies / scena bez postaci. Wszystkie 3 modele Illustrious (v8, WAI v17, SoftSketch) dają przekonujące non-1girl podmioty bez dryfu w anime-dziewczynę; koszt $0,0013–0,0019/obraz, ~3–10 s.
