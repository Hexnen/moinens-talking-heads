import {
  getApiKey,
  getGeminiKey,
  getOpenaiKey,
  getRunwareKey,
  getXaiKey,
  loadConfig,
} from "./config.js";
import {
  generateFaceImage,
  generateGptImage,
  generateGptImageViaOpenRouter,
  generateWithGeminiDirect,
  generateWithXai,
} from "./imageGen.js";
import { generateWithRunwareEdit, runwareEditSizeOf } from "./imageGen/runwareEdit.js";
import { geminiResponseCost } from "./workshopBatch.js";
import {
  BODY_ROOT_ID,
  isAnchorViewTarget,
  isBodyTarget,
  isCustomBodyTarget,
  isDerivedTokenTarget,
  isExtraTarget,
  isNsfwCustomPoseTarget,
  isNsfwNudeTarget,
  isNsfwTarget,
  isStripTarget,
  isStyleBoardTarget,
  isVttTokenTarget,
  workshopAnchorFromReferencePrompt,
  workshopAnchorPrompt,
  workshopAnchorViewOf,
  workshopAnchorViewPrompt,
  workshopBodyCustomPrompt,
  workshopBodyDerivedPrompt,
  workshopBodyPoseOf,
  workshopBodyPrompt,
  workshopExpressionOf,
  workshopExpressionPrompt,
  workshopNsfwNudePrompt,
  workshopNsfwPoseOf,
  workshopNsfwPosePrompt,
  workshopStripPrompt,
  workshopStyleBoardPrompt,
  workshopVttTokenDerivedPrompt,
  workshopVttTokenOf,
  workshopVttTokenPrompt,
  workshopVttTokenTopdownPrompt,
} from "./workshopCatalog.js";
import {
  GPT_OPENROUTER_SLUG,
  WORKSHOP_MODELS,
  geminiModelIdOf,
  type WorkshopAnchorQuality,
  type WorkshopModel,
  type WorkshopSyncProvider,
} from "./workshopModels.js";
import {
  anchorPromptOpts,
  readWorkshopProject,
  workshopCustomPoses,
  workshopNsfwCustomPoses,
  workshopReferences,
  writeProject,
} from "./workshopStore.js";
import { workshopRefsFor } from "./workshopRefs.js";
import { storeWorkshopResult } from "./workshopResult.js";
import type { WorkshopBatchRecord, WorkshopProject, WorkshopRef } from "./workshopTypes.js";

/**
 * Mutacja listy batchy projektu (świeży odczyt → mutator → zapis, bez await
 * pomiędzy) — wspólny prymityw workshopBatch.ts. Zwraca zapisany projekt.
 */
export function updateWorkshopBatches(
  slug: string,
  mutate: (batches: WorkshopBatchRecord[]) => void,
): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  p.batches = p.batches || [];
  mutate(p.batches);
  writeProject(p);
  return p;
}

/**
 * Wykonanie JEDNEJ generacji (kotwica, dodatkowe ujęcie albo mina) — wołane z pompy
 * kolejki (kontekst usera ustawia runWithUser w workshopQueue). Ujęcia i miny wymagają
 * kotwicy (jej bufor idzie jako referencja). Zapis robi storeWorkshopResult: podmieniony
 * gen NIE jest kasowany — ląduje w history[target] (kasowany jest dopiero nadmiar ponad
 * HISTORY_CAP), a projekt czytany jest tam PONOWNIE, żeby równoległe joby tej samej
 * postaci nie nadpisywały sobie komórek starą kopią JSON-a.
 */
export async function generateWorkshopImage(args: {
  slug: string;
  /** "anchor" albo id miny (np. "smile_2"). */
  target: string;
  model: WorkshopModel;
  /** Wybrany provider sync (tryb „teraz") — determinuje drogę i klucz. */
  provider: WorkshopSyncProvider;
  /** Jakość przodu GPT (tylko target "anchor" + model gpt); puste = high. */
  anchorQuality?: WorkshopAnchorQuality;
}): Promise<{ cost: number; ms: number }> {
  const { slug, target, model, provider } = args;
  const project = readWorkshopProject(slug);
  if (!project) throw new Error(`Nie znaleziono projektu: ${slug}`);
  // Opis postaci jest potrzebny wyłącznie kotwicy bez referencji ({character} nie
  // występuje w promptach min ani ujęć; wariant referencyjny działa z pustym opisem).
  if (target === "anchor" && !workshopReferences(project).length && !project.character.trim()) {
    throw new Error("Uzupełnij opis postaci albo wgraj referencję.");
  }

  const cfg = loadConfig();
  // KLUCZ wg WYBRANEGO providera (nie modelu): openai→OpenAI, openrouter→OpenRouter,
  // gemini→Google Gemini, xai→xAI (Grok/NSFW). Czytelny błąd per provider, gdy klucza brak.
  const apiKey =
    provider === "openai"
      ? getOpenaiKey(cfg)
      : provider === "gemini"
        ? getGeminiKey(cfg)
        : provider === "xai"
          ? getXaiKey(cfg)
          : provider === "runware"
            ? getRunwareKey(cfg)
            : getApiKey("openrouter", cfg);
  if (!apiKey) {
    throw new Error(
      provider === "openai"
        ? "Brak klucza OpenAI (env OPENAI_API_KEY lub plik api-openai-roleplay)."
        : provider === "gemini"
          ? "Brak klucza Google Gemini (env GEMINI_API_KEY lub plik api-google-gemini-roleplay)."
          : provider === "xai"
            ? "Brak klucza xAI (env XAI_API_KEY lub plik api-xai-roleplay)."
            : provider === "runware"
              ? "Brak klucza Runware (env RUNWARE_KEY lub plik api-runway-roleplay)."
              : "Brak klucza OpenRouter (Model → Klucze API).",
    );
  }

  // Referencje (kolejność, role, nazwy „refN") — WYŁĄCZNIE z workshopRefsFor:
  // ta sama lista karmi bufory i prompt, więc nie da się ich rozjechać.
  let prompt: string;
  let refs: WorkshopRef[];
  if (target === "anchor") {
    // Referencje postaci (jeśli wgrane) → kotwica NA ICH PODSTAWIE: dołącz obrazy
    // referencyjne i użyj wariantu promptu trzymającego tożsamość osoby. Bez
    // referencji (albo gdy pliki zniknęły) — czysty prompt z opisu jak dotąd.
    refs = workshopRefsFor(project, target, model);
    prompt = refs.length
      ? workshopAnchorFromReferencePrompt(
          project.character.trim(),
          project.style.trim(),
          anchorPromptOpts(project),
          refs,
        )
      : workshopAnchorPrompt(
          project.character.trim(),
          project.style.trim(),
          anchorPromptOpts(project),
        );
  } else if (isAnchorViewTarget(target)) {
    // Dodatkowe ujęcie (3/4, profil) = edycja NA PODSTAWIE frontu (spójność
    // tożsamości — manual: „ta sama postać, nie przeprojektowuj"). Wymaga frontu.
    // Wgrane referencje postaci (jeśli są) idą jako KOLEJNE referencje — przy
    // obrocie głowy front sam nie niesie pełnej tożsamości.
    const view = workshopAnchorViewOf(target);
    if (!view) throw new Error(`Nieznane ujęcie kotwicy: ${target}`);
    if (!project.anchor) {
      throw new Error("Najpierw wygeneruj ujęcie frontalne (przód) portretu bazowego.");
    }
    refs = workshopRefsFor(project, target, model);
    prompt = workshopAnchorViewPrompt(view.clause, refs);
  } else if (isStyleBoardTarget(target)) {
    // PLANSZA STYLU: txt2img z samego {STYL} — jedyny target extras BEZ kotwicy
    // (może powstać przed nią). Wymaga niepustego stylu, nie opisu postaci.
    if (!project.style.trim()) {
      throw new Error("Uzupełnij styl projektu ({STYL}) — plansza stylu powstaje z niego.");
    }
    refs = [];
    prompt = workshopStyleBoardPrompt(project.style.trim());
  } else if (isExtraTarget(target)) {
    // EXTRAS: token VTT (kwadrat 1:1, przycinany do okręgu przy zapisie) albo
    // pasek VS (poziomy 3:2, przycinany do pasa 4:1). Jedna referencja: kotwica
    // dla Zdrowego/paska, token POPRZEDNIEGO STANU dla pochodnych (kaskada
    // Zdrowy → Ranny → Ciężko ranny → Martwy; workshopRefsFor rzuca, gdy brak).
    if (!project.anchor) {
      throw new Error("Najpierw wygeneruj portret bazowy (kotwicę).");
    }
    refs = workshopRefsFor(project, target, model);
    const token = workshopVttTokenOf(target);
    // Token „Od góry" (topdown) MUSI iść przed testem korzenia: to też korzeń
    // (z kotwicy), ale z własnym promptem — wariant Zdrowego kazałby mu patrzeć
    // frontem w kamerę.
    prompt = !token
      ? workshopStripPrompt()
      : token.topdown
        ? workshopVttTokenTopdownPrompt()
        : isDerivedTokenTarget(target)
          ? workshopVttTokenDerivedPrompt(token)
          : workshopVttTokenPrompt(token.clause);
  } else if (isBodyTarget(target)) {
    // PEŁNA SYLWETKA (kaskada): „Stojąca" (korzeń) rozciąga popiersie kotwicy do
    // CAŁEJ figury z [kotwica, charRef…, bodyRef…] i opisu; pozy POCHODNE zmieniają
    // tylko pozę na bazie gotowej Stojącej [Stojąca, kotwica, charRef…]. Oba warianty
    // wymagają frontu; poza pochodna dodatkowo gotowej Stojącej (workshopRefsFor rzuca).
    if (!project.anchor) {
      throw new Error("Najpierw wygeneruj portret bazowy (kotwicę).");
    }
    refs = workshopRefsFor(project, target, model);
    if (target === BODY_ROOT_ID) {
      // KORZEŃ („Stojąca") — rozciągnięcie popiersia kotwicy do całej figury.
      const pose = workshopBodyPoseOf(target);
      if (!pose) throw new Error(`Nieznana poza sylwetki: ${target}`);
      prompt = workshopBodyPrompt(
        pose.clause,
        project.bodyDescription?.trim() || "",
        project.style.trim(),
        anchorPromptOpts(project),
        refs,
      );
    } else if (isCustomBodyTarget(target)) {
      // POZA CUSTOM — pozę niesie tekst usera i/lub obrazek-referencja pozy
      // (rola „poseRef" w refs); definicja żyje w project.customPoses.
      const cp = workshopCustomPoses(project).find((c) => c.id === target);
      if (!cp) throw new Error(`Nieznana poza sylwetki: ${target}`);
      // hasPoseRef z FAKTYCZNIE dołączonych refów, nie z `cp.reference`: gdy plik
      // pozy zniknął, workshopRefsFor pomija poseRef — prompt musi wtedy zejść do
      // wariantu tekstowego, a nie odwoływać się do nieobecnego obrazka.
      prompt = workshopBodyCustomPrompt(
        cp.prompt || "",
        refs.some((r) => r.role === "poseRef"),
        anchorPromptOpts(project),
        refs,
      );
    } else {
      // POZA POCHODNA PRESETU — zmiana samej pozy na bazie gotowej Stojącej.
      const pose = workshopBodyPoseOf(target);
      if (!pose) throw new Error(`Nieznana poza sylwetki: ${target}`);
      prompt = workshopBodyDerivedPrompt(pose.clause, anchorPromptOpts(project), refs);
    }
  } else if (isNsfwTarget(target)) {
    // SEKCJA NSFW (tylko Grok). Wymaga kotwicy (twarz/tożsamość). Dwie rodziny:
    if (!project.anchor) {
      throw new Error("Najpierw wygeneruj portret bazowy (kotwicę).");
    }
    refs = workshopRefsFor(project, target, model);
    if (isNsfwNudeTarget(target)) {
      // WARIANT NAGI — img2img z UBRANEJ sylwetki (workshopRefsFor rzuca, gdy jej brak).
      prompt = workshopNsfwNudePrompt(anchorPromptOpts(project), refs);
    } else {
      // JAWNA POZA: własna (definicja usera w project.nsfwCustomPoses — tekst i/lub
      // obrazek-referencja pozy) ALBO preset z katalogu WORKSHOP_NSFW_POSES. Test na
      // własną MUSI iść pierwszy: jej id też zaczyna się od „nsfw_pose_".
      // BEZ opisu stylu w tekście — styl ma iść z obrazu referencyjnego (patrz
      // workshopNsfwPosePrompt); {STYL} projektu prowadzi kotwicę i sylwetki, nie NSFW.
      const clause = isNsfwCustomPoseTarget(target)
        ? workshopNsfwCustomPoses(project).find((c) => c.id === target)?.prompt
        : workshopNsfwPoseOf(target)?.clause;
      if (clause === undefined) throw new Error(`Nieznana poza NSFW: ${target}`);
      prompt = workshopNsfwPosePrompt(
        clause,
        project.bodyDescription?.trim() || "",
        anchorPromptOpts(project),
        refs,
      );
    }
  } else {
    // MINY NIE DOSTAJĄ REFERENCJI POSTACI (zdjęcia osoby dojechały już do kotwicy i
    // ujęć — one niosą tożsamość dalej), a ujęcia dostają TYLKO na nano: na gpt
    // referencja kosztuje $0.0123 ×81 min. Cały dobór (i uzasadnienie liczbowe) siedzi
    // w workshopRefsFor/expressionUsesViews — NIE odtwarzaj go tutaj.
    const expr = workshopExpressionOf(target);
    if (!expr) throw new Error(`Nieznana mina: ${target}`);
    // workshopRefsFor rzuca „Najpierw wygeneruj portret bazowy (kotwicę)." bez frontu.
    refs = workshopRefsFor(project, target, model);
    prompt = workshopExpressionPrompt(expr.clause, refs);
  }
  const references = refs.map((r) => r.buffer);
  // Nazwy referencji dla providerów, które potrafią ETYKIETOWAĆ obrazy (Gemini,
  // OpenRouter chat) — reszta ma deklarację kolejności w treści promptu.
  const referenceNames = refs.map((r) => r.name);

  // KADR per target: tokeny VTT = kwadrat 1:1 (zapis przycina do okręgu), pasek
  // VS = poziomy 3:2 (zapis wycina środkowy pas 4:1 — patrz WORKSHOP_STRIP_RATIO),
  // reszta = pion 2:3 jak dotąd. Te same proporcje idą obiema drogami nano
  // (OpenRouter aspectRatio / Gemini image_config), a gpt dostaje odpowiedni size.
  const gptSize = isVttTokenTarget(target)
    ? ("1024x1024" as const)
    : isStripTarget(target) || isStyleBoardTarget(target)
      ? ("1536x1024" as const)
      : ("1024x1536" as const);
  const nanoAspect = isVttTokenTarget(target)
    ? ("1:1" as const)
    : isStripTarget(target) || isStyleBoardTarget(target)
      ? ("3:2" as const)
      : ("2:3" as const);

  const slugModel = WORKSHOP_MODELS[model].slug;
  console.log(`[roleplay] workshop ${slug}/${target} model=${slugModel} provider=${provider}`);
  const t0 = Date.now();
  let res;
  if (model === "gpt") {
    res =
      provider === "openrouter"
        ? // GPT Image 2 przez OpenRouter (chat/completions) — size/quality dropowane,
          // efektywnie quality high (~$0.21/obraz), koszt z usage.cost.
          await generateGptImageViaOpenRouter({
            apiKey,
            model: GPT_OPENROUTER_SLUG,
            prompt,
            references,
            referenceNames,
          })
        : // OpenAI direct (Images API) — pełne size/quality (kotwica high, reszta medium).
          await generateGptImage({
            apiKey,
            model: slugModel,
            prompt,
            references,
            size: gptSize,
            quality: target === "anchor" ? (args.anchorQuality ?? "high") : "medium",
          });
  } else if (provider === "gemini") {
    // Model Gemini (nano/flash/pro) przez Google Gemini direct — id z geminiModelIdOf,
    // koszt liczymy z usageMetadata (raw) po stawkach sync (batch:false, per model),
    // bo generateWithGeminiDirect zwraca 0.
    const r = await generateWithGeminiDirect({
      apiKey,
      model: geminiModelIdOf(model),
      prompt,
      references,
      referenceNames,
      aspectRatio: nanoAspect,
    });
    const cost = geminiResponseCost((r.raw as any)?.usageMetadata, { batch: false, model });
    res = { ...r, cost };
  } else if (provider === "runware") {
    // Qwen-Image-Edit-2511 przez Runware (model „qwen" + drugi silnik sekcji NSFW).
    // Model ma WYŁĄCZNIE edycję z referencji — targety bez referencji (kotwica bez
    // wgranych zdjęć, plansza stylu) dostają czytelny błąd z generateWithRunwareEdit,
    // zamiast 400 z API. Kadr = ten sam aspekt co u pozostałych modeli, przeliczony
    // na wymiary siatki 64. Koszt realny z odpowiedzi (includeCost).
    const { width, height } = runwareEditSizeOf(nanoAspect);
    res = await generateWithRunwareEdit({
      apiKey,
      model: slugModel,
      prompt,
      references,
      width,
      height,
    });
  } else if (provider === "xai") {
    // xAI Grok Imagine (model „grok" + sekcja NSFW). Bez referencji → txt2img, z
    // referencjami → img2img /images/edits (do 3). Aspekt jak nano (2:3 pion / 1:1
    // token / 3:2 pasek), rozdzielczość 1k. Koszt z cennika (generateWithXai).
    res = await generateWithXai({
      apiKey,
      model: slugModel,
      prompt,
      references,
      aspectRatio: nanoAspect,
      resolution: "1k",
    });
  } else {
    // Model Gemini (nano/flash) przez OpenRouter Images API (droga domyślna). UWAGA:
    // ta droga NIE POZWALA etykietować obrazów — `input_references` to płaska
    // tablica obok osobnego pola `prompt` (bez przeplotu jak w partach Gemini),
    // więc nazwy „refN" wiąże WYŁĄCZNIE deklaracja kolejności w treści promptu.
    res = await generateFaceImage({
      provider: "openrouter",
      apiKey,
      model: slugModel,
      prompt,
      references,
      // Pion 2:3 jak kotwica (mniejszy dryf kompozycji); extras mają własny kadr.
      aspectRatio: nanoAspect,
    });
  }
  const ms = Date.now() - t0;

  // RODOWÓD: miny i ujęcia powstały z kotwicy odczytanej NA POCZĄTKU generacji
  // (to jej bufor poszedł jako referencja) — zapisz jej plik jako anchorImage.
  // Target "anchor" nie ma rodowodu (sam jest kotwicą), plansza stylu też nie
  // (txt2img z {STYL} — pasuje do każdej kotwicy, przeżywa jej zmiany) → null.
  const anchorImage =
    target === "anchor" || isStyleBoardTarget(target) ? null : project.anchor!.image;
  await storeWorkshopResult({
    slug,
    target,
    buffer: res.buffer,
    model,
    cost: res.cost,
    // Atrybucja = wybrany provider sync (openai/openrouter/gemini).
    provider,
    ms,
    anchorImage,
  });
  console.log(
    `[roleplay] workshop ${slug}/${target} OK w ${(ms / 1000).toFixed(1)}s, koszt $${res.cost.toFixed(4)}`,
  );
  return { cost: res.cost, ms };
}
