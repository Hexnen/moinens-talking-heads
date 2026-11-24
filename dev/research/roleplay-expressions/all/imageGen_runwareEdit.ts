import { randomUUID } from "node:crypto";
import { RUNWARE_PROVIDER } from "../config.js";
import {
  GEN_TIMEOUT_MS,
  fetchImageBuffer,
  imageMimeOf,
  type ImageGenResult,
} from "./shared.js";

/**
 * RUNWARE — MODELE EDYCJI Z REFERENCJAMI (Qwen-Image-Edit-2511 i rodzina
 * `qwen_image_edit_plus`). To INNA DROGA niż generateWithRunware (imageGen/runware.ts):
 * tam checkpoint SDXL/Illustrious dostaje JEDEN `seedImage` + `strength` (klasyczne
 * img2img), tu model instrukcyjny dostaje TABLICĘ `referenceImages` i zmienia obraz
 * WEDŁUG POLECENIA, trzymając tożsamość postaci. Bez `strength` — siłę zmiany niesie
 * sam prompt (dlatego ta sama funkcja obsługuje „zdejmij ubranie z tej sylwetki"
 * i „narysuj tę postać w innej pozie").
 *
 * ZMIERZONE 2026-08-04 realnym kluczem (postać `bak` z warsztatu, 832×1216):
 *  • kształt requestu = PŁASKIE pole `referenceImages` (tablica data-URI) w tasku
 *    `imageInference` — działa; zagnieżdżone `inputs.referenceImages` z docs modelu
 *    nie było potrzebne;
 *  • 1 ref, 30 kroków → $0.01162; 1 ref, 20 kroków → $0.00812; 2 refy, 30 kroków →
 *    $0.01974. Czyli koszt rośnie z KROKAMI i z LICZBĄ REFERENCJI (~$0.00035/krok,
 *    +~$0.008 za drugą referencję), a nie jest płaski jak u xAI;
 *  • czas: ~11 s przy 20 krokach (sync, warm);
 *  • BRAK bramki treści: prompt „explicit adult nude artwork… remove ALL clothing"
 *    przeszedł bez odmowy i bez rozmycia, trzymając twarz, brodę, pozę i styl bazy.
 *    Model bywa jednak ZACHOWAWCZY w anatomii intymnej (wygładza krocze) — to
 *    właściwość modelu, nie filtr Runware.
 *
 * Granica projektu bez zmian: NSFW wyłącznie na FIKCYJNYCH, pełnoletnich postaciach.
 */

/** Sufit referencji `referenceImages` dla rodziny Qwen Edit (docs modelu: 1–3).
 *  Nadmiar RZUCA, nigdy nie obcina — prompt nazywa refy „ref1…refN" po kolei, więc
 *  urwana lista zostawiłaby model z instrukcjami o obrazach, których nie dostał. */
export const RUNWARE_EDIT_MAX_REFERENCES = 3;

/** Kroki: docs modelu dopuszczają 1–50, `defaultSteps` katalogu = 30 (i tyle bierzemy —
 *  20 też daje dobry wynik i jest ~30% tańsze, ale gorzej trzyma tło bazy). */
const DEFAULT_STEPS = 30;
const MIN_STEPS = 1;
const MAX_STEPS = 50;
/** CFG: docs 1–20; Qwen Edit pracuje nisko (~4) — wyżej przepala kontrast i „zapieka" prompt. */
const DEFAULT_CFG = 4;

/**
 * Negatyw domyślny. Qwen liczy CFG z negatywem, więc TU rzeczowniki realnie TŁUMIĄ
 * (odwrotnie niż w promptach gpt/nano, gdzie nazwanie rzeczy ją dorysowuje — memory:
 * „prompty obrazkowe — bez warunków"). Stąd wprost nazwana cenzura/mozaika: bez tego
 * model lubi zasłonić krocze smugą.
 */
const DEFAULT_NEGATIVE =
  "blurry, low quality, worst quality, jpeg artifacts, censored, mosaic censoring, " +
  "bar censor, deformed hands, extra limbs, extra fingers, text, watermark, signature, " +
  // ANTY-WKLEJKA REFERENCJI: przy kilku referencjach Qwen potrafi wrenderować drugi
  // obraz w kadr jako panel/miniaturę w rogu (ZMIERZONE 2026-08-04 na projekcie
  // „catti": portret kotwicy wklejony w prawy górny róg aktu). Negatyw jest tu drugą
  // linią obrony — pierwszą jest jedna referencja na wejściu (workshopRefsFor).
  "inset, picture-in-picture, collage, split panel, side-by-side panels, character sheet, " +
  "second image, duplicate face, floating head, portrait thumbnail in the corner";

/**
 * KADR warsztatu → wymiary Runware. Warsztat mówi aspektami (kotwica/sylwetka/NSFW =
 * pion 2:3, token VTT = 1:1, pasek VS = 3:2), a Runware chce liczb w siatce 64.
 * Te same pary co malarz (832×1216 pion), żeby wyniki obu zakładek się zgadzały.
 */
export function runwareEditSizeOf(aspect: "1:1" | "2:3" | "3:2"): {
  width: number;
  height: number;
} {
  if (aspect === "1:1") return { width: 1024, height: 1024 };
  return aspect === "3:2" ? { width: 1216, height: 832 } : { width: 832, height: 1216 };
}

/** Wymiar do siatki Runware: wielokrotność 64, zakres 512–2048 (limit imageInference). */
function snapDimension(v: number | undefined, fallback: number): number {
  const raw = typeof v === "number" && v > 0 ? v : fallback;
  return Math.min(2048, Math.max(512, Math.round(raw / 64) * 64));
}

export interface RunwareEditParams {
  apiKey: string;
  /** AIR modelu (np. „alibaba:qwen-image-edit@2511"). */
  model: string;
  prompt: string;
  /** Obrazy wejściowe — WYMAGANE (model ma tylko io:image-to-image, bez txt2img). */
  references: Buffer[];
  width?: number;
  height?: number;
  steps?: number;
  CFGScale?: number;
  /** Dodatkowe tagi negatywu doklejane do DEFAULT_NEGATIVE. */
  negativeAdd?: string;
  /** LoRA (AIR + waga) — Runware wymaga zgodnej architektury (`qwen_image_edit_plus`
   *  dla 2511). Koszt zwracany przez API już je uwzględnia. */
  loras?: { air: string; weight: number }[];
  /** Ziarno; puste = Runware losuje (pole nieobecne w tasku). */
  seed?: number;
}

export async function generateWithRunwareEdit(p: RunwareEditParams): Promise<ImageGenResult> {
  const refs = p.references || [];
  if (!refs.length) {
    throw new Error(
      `Runware ${p.model}: model edycji wymaga co najmniej jednej referencji ` +
        "(nie ma trybu txt2img) — wygeneruj najpierw obraz bazowy.",
    );
  }
  if (refs.length > RUNWARE_EDIT_MAX_REFERENCES) {
    throw new Error(
      `Runware ${p.model}: ${refs.length} referencji przekracza limit ` +
        `(${RUNWARE_EDIT_MAX_REFERENCES}). Usuń nadmiar w projekcie.`,
    );
  }

  const steps = Math.min(
    MAX_STEPS,
    Math.max(MIN_STEPS, Math.round(typeof p.steps === "number" && p.steps > 0 ? p.steps : DEFAULT_STEPS)),
  );
  const cfg = typeof p.CFGScale === "number" && p.CFGScale > 0 ? p.CFGScale : DEFAULT_CFG;
  const width = snapDimension(p.width, 1024);
  const height = snapDimension(p.height, 1024);
  const negativePrompt = p.negativeAdd?.trim()
    ? `${DEFAULT_NEGATIVE}, ${p.negativeAdd.trim()}`
    : DEFAULT_NEGATIVE;

  const task: Record<string, unknown> = {
    taskType: "imageInference",
    taskUUID: randomUUID(),
    model: p.model,
    // Płaskie `referenceImages` (data-URI) — ZMIERZONY kształt, patrz nagłówek pliku.
    referenceImages: refs.map(
      (buf) => `data:${imageMimeOf(buf)};base64,${buf.toString("base64")}`,
    ),
    positivePrompt: p.prompt,
    negativePrompt,
    width,
    height,
    steps,
    CFGScale: cfg,
    numberResults: 1,
    outputType: "URL",
    outputFormat: "PNG",
    includeCost: true,
  };
  if (typeof p.seed === "number" && Number.isFinite(p.seed)) task.seed = p.seed;
  const loras = (p.loras || []).filter((l) => l && typeof l.air === "string" && l.air);
  if (loras.length) {
    task.lora = loras.map((l) => ({ model: l.air, weight: Number(l.weight) || 1 }));
  }

  console.log(
    `[roleplay] Runware edit ${p.model} ${width}×${height} steps=${steps} CFG=${cfg} ` +
      `refs=${refs.length}${loras.length ? ` lora=${loras.length}` : ""}`,
  );

  const res = await fetch(RUNWARE_PROVIDER.baseURL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${p.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([task]),
    signal: AbortSignal.timeout(GEN_TIMEOUT_MS),
  });

  if (!res.ok) {
    let detail = "";
    try {
      detail = await res.text();
    } catch {
      /* brak treści */
    }
    throw new Error(`Runware ${p.model} ${res.status}: ${detail.slice(0, 500)}`);
  }

  const json: any = await res.json();
  const item =
    json?.data?.find?.((d: any) => d?.taskType === "imageInference") ?? json?.data?.[0];
  const url: unknown = item?.imageURL;
  if (typeof url !== "string" || !url) {
    const err = json?.errors?.[0];
    const reason = err ? `${err.code}: ${err.message}` : JSON.stringify(json).slice(0, 300);
    throw new Error(`Runware: brak imageURL w odpowiedzi (${reason})`);
  }
  const buffer = await fetchImageBuffer(url);
  // Koszt REALNY z odpowiedzi (includeCost) — obejmuje kroki, referencje i LoRA.
  const cost = Number(item?.cost) || 0;
  return { buffer, cost, raw: json };
}
