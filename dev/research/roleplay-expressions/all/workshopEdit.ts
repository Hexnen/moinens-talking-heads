import fs from "node:fs";
import path from "node:path";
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
} from "./imageGen.js";
import { generateWithXai } from "./imageGen/xai.js";
import { generateWithRunwareEdit, runwareEditSizeOf } from "./imageGen/runwareEdit.js";
import { geminiResponseCost } from "./workshopBatch.js";
import { referenceFileOf } from "./workshopImages.js";
import {
  GPT_OPENROUTER_SLUG,
  WORKSHOP_MODELS,
  geminiModelIdOf,
  type WorkshopModel,
  type WorkshopSyncProvider,
} from "./workshopModels.js";
import { anchorPromptOpts, imagesDir, readWorkshopProject } from "./workshopStore.js";
import { storeWorkshopResult } from "./workshopResult.js";
import { workshopEditCapOf } from "./workshopEditModels.js";
import { takeWorkshopEditSpec } from "./workshopEditQueue.js";
import { workshopEditPrompt } from "./workshopEditPrompt.js";
import { sourceToPng } from "./workshopEditMask.js";
import {
  activeWorkshopGen,
  workshopAspectOf,
  workshopGptSizeOf,
  workshopTargetKind,
} from "./workshopEditTargets.js";

/**
 * WYKONANIE EDYCJI JEDNEGO OBRAZU — bliźniak generateWorkshopImage, ale zamiast
 * promptu z katalogu i drzewa referencji bierze INSTRUKCJĘ USERA i DOKŁADNIE JEDEN
 * obraz: aktualną zawartość edytowanej komórki. Wołane z pompy kolejki (kontekst
 * usera ustawia runWithUser w workshopQueue).
 *
 * DLACZEGO JEDNA REFERENCJA: maska OpenAI wiąże się z PIERWSZYM obrazem `image[]`,
 * więc doklejenie kotwicy/ujęć zmieniłoby znaczenie zaznaczenia. Bez maski też
 * zostajemy przy jednym — edycja ma trzymać się tego, co jest, a nie mieszać
 * tożsamości z innych obrazów (memory: „detal z referencji ciągnie pozę").
 *
 * ŹRÓDŁO = ORYGINAŁ Z TŁEM (referenceFileOf), nie plik wyświetlany w matrycy:
 * wersja wycięta nie ma klucza w tle, więc wynik edycji nie przeszedłby bramki
 * chroma i zapisałby się nieprzezroczysty, a extras (token/pasek) dostałyby drugie
 * przycięcie na już przyciętym kadrze. Front rysuje maskę na tym samym pliku.
 */
export async function runWorkshopEdit(editId: number): Promise<{ cost: number; ms: number }> {
  const spec = takeWorkshopEditSpec(editId);
  if (!spec) {
    throw new Error("Zlecenie edycji wygasło (zbyt długo czekało w kolejce) — powtórz je.");
  }
  const { slug, target, model, provider } = spec;
  const project = readWorkshopProject(slug);
  if (!project) throw new Error(`Nie znaleziono projektu: ${slug}`);

  // Świeży odczyt genu: między zleceniem a wykonaniem komórka mogła się zmienić
  // (reroll, przywrócenie wersji). Edytujemy TO, CO JEST TERAZ — inaczej wynik
  // podmieniłby obraz, którego user już nie widzi.
  const src = activeWorkshopGen(project, target);
  if (!src) {
    throw new Error(`Komórka „${target}” jest pusta — nie ma czego edytować.`);
  }
  let source: Buffer;
  try {
    source = fs.readFileSync(path.join(imagesDir(), referenceFileOf(src)));
  } catch {
    throw new Error(`Plik obrazu komórki „${target}” zniknął — wygeneruj ją ponownie.`);
  }

  const cap = workshopEditCapOf(model, provider);
  if (!cap.edit) {
    throw new Error(`Edycja obrazu nie działa na tej drodze (${model} przez ${provider}).`);
  }
  // Maska mogła przyjść tylko drogą, która ją obsługuje (trasa waliduje), ale
  // wykonawca też nie może jej po cichu wysłać tam, gdzie jest ignorowana.
  const mask = cap.mask ? spec.mask : null;

  const cfg = loadConfig();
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

  const prompt = workshopEditPrompt(spec.instruction, Boolean(mask), anchorPromptOpts(project));
  // KADR jak przy generacji tego targetu — edycja nie może zmienić proporcji, bo
  // wynik wypadłby z zestawu (i extras przycięłyby się z innego kadru).
  const kind = workshopTargetKind(target);
  const slugModel = WORKSHOP_MODELS[model].slug;
  console.log(
    `[roleplay] workshop EDIT ${slug}/${target} model=${slugModel} provider=${provider}` +
      `${mask ? " (maska)" : ""}`,
  );
  const t0 = Date.now();
  let res;
  if (model === "gpt") {
    res =
      provider === "openrouter"
        ? await generateGptImageViaOpenRouter({
            apiKey,
            model: GPT_OPENROUTER_SLUG,
            prompt,
            references: [source],
            referenceNames: ["ref1"],
          })
        : await generateGptImage({
            apiKey,
            model: slugModel,
            prompt,
            // Z maską obie strony idą jako PNG (patrz sourceToPng) — para o
            // zgodnym kanale alfa zdejmuje klasę błędów „mask does not match".
            references: [mask ? await sourceToPng(source) : source],
            mask: mask ?? undefined,
            size: workshopGptSizeOf(kind),
            quality: target === "anchor" ? (spec.anchorQuality ?? "high") : "medium",
          });
  } else if (provider === "gemini") {
    const r = await generateWithGeminiDirect({
      apiKey,
      model: geminiModelIdOf(model),
      prompt,
      references: [source],
      referenceNames: ["ref1"],
      aspectRatio: workshopAspectOf(kind),
    });
    const cost = geminiResponseCost((r.raw as any)?.usageMetadata, { batch: false, model });
    res = { ...r, cost };
  } else if (provider === "runware") {
    // Qwen-Image-Edit-2511 (Runware): edytowany obraz wchodzi jako jedyna referencja
    // — instrukcja usera niesie zmianę. Maski ta droga nie ma (workshopEditCapOf).
    const { width, height } = runwareEditSizeOf(workshopAspectOf(kind));
    res = await generateWithRunwareEdit({
      apiKey,
      model: slugModel,
      prompt,
      references: [source],
      width,
      height,
    });
  } else if (provider === "xai") {
    res = await generateWithXai({
      apiKey,
      model: slugModel,
      prompt,
      references: [source],
      aspectRatio: workshopAspectOf(kind),
      resolution: "1k",
    });
  } else {
    res = await generateFaceImage({
      provider: "openrouter",
      apiKey,
      model: slugModel,
      prompt,
      references: [source],
      aspectRatio: workshopAspectOf(kind),
    });
  }
  const ms = Date.now() - t0;

  // RODOWÓD z EDYTOWANEGO GENU, nie z bieżącej kotwicy: edycja starszej wersji
  // (przywróconej strzałkami) nie może jej przestemplować na aktualny rodowód.
  // Gdy kotwica zmieniła się w międzyczasie, storeWorkshopResult sam odłoży wynik
  // do historii (lineageMismatch) zamiast wstawiać go w cudzy zestaw.
  const anchorImage = target === "anchor" ? null : (src.anchorImage ?? null);
  await storeWorkshopResult({
    slug,
    target,
    buffer: res.buffer,
    model,
    cost: res.cost,
    provider,
    ms,
    anchorImage,
  });
  console.log(
    `[roleplay] workshop EDIT ${slug}/${target} OK w ${(ms / 1000).toFixed(1)}s, ` +
      `koszt $${res.cost.toFixed(4)}`,
  );
  return { cost: res.cost, ms };
}

/** Re-eksport typów używanych przez trasę (jedno miejsce importu dla routerów). */
export type { WorkshopModel, WorkshopSyncProvider };
