import { randomUUID } from "node:crypto";
import { RUNWARE_PROVIDER } from "../config.js";
import {
  GEN_TIMEOUT_MS,
  fetchImageBuffer,
  type ImageGenParams,
  type ImageGenResult,
} from "./shared.js";

/**
 * Presety per model Runware (AIR → jakość/negatyw/CFG/kroki/sampler). Wszystkie z rodziny
 * Illustrious (patrz skill runware). Prefix jakości idzie na początek positivePrompt,
 * negatyw do osobnego pola. NSFW=false → dokładamy do negatywu „nsfw, censored" (Illustrious
 * leakuje NSFW); NSFW=true → bez blokad (Runware nie ma bramki treści).
 */
interface RunwarePreset {
  label: string;
  positivePrefix: string;
  negative: string;
  CFGScale: number;
  steps: number;
  scheduler: string;
}

const RUNWARE_MODELS: Record<string, RunwarePreset> = {
  // Prefect Illustrious XL v8
  "roleplay:1@8": {
    label: "Prefect Illustrious XL v8",
    positivePrefix: "masterpiece, best quality, very aesthetic, absurdres, newest",
    negative: "worst quality, worst detail, bad quality, censored, sketch, jpeg artifacts",
    CFGScale: 5,
    steps: 26,
    scheduler: "Euler a",
  },
  // WAI NSFW Illustrious v17
  "roleplay:2@17": {
    label: "WAI NSFW Illustrious v17",
    positivePrefix: "masterpiece, best quality, amazing quality, very aesthetic, absurdres, newest",
    negative: "bad quality, worst quality, worst detail, censored, sketch, jpeg artifacts",
    CFGScale: 5,
    steps: 24,
    // Euler a — karta modelu WAI v17 i recenzje rekomendują Euler a (nie DPM++ 2M Karras);
    // DPM++ 2M Karras rozmywał sylwetki/akt na tym checkpoincie (research sylwetek).
    scheduler: "Euler a",
  },
  // RIN SoftSketch Illustrious v4 Niji
  "roleplay:3@4": {
    label: "RIN SoftSketch Illustrious v4 Niji",
    positivePrefix: "masterpiece, best quality, very aesthetic, absurdres, newest",
    negative: "worst quality, worst detail, bad quality, censored, sketch, jpeg artifacts",
    CFGScale: 5,
    steps: 24,
    scheduler: "Euler a",
  },
};

/** Fallback dla nieznanego AIR (gdyby ktoś wpisał własny model) — bezpieczne Illustrious. */
const RUNWARE_FALLBACK: RunwarePreset = RUNWARE_MODELS["roleplay:2@17"];

export async function generateWithRunware(p: ImageGenParams): Promise<ImageGenResult> {
  const preset = RUNWARE_MODELS[p.model] ?? RUNWARE_FALLBACK;
  const positivePrompt = `${preset.positivePrefix}, ${p.prompt}`.trim();
  // Portrety/twarze/miny na białym tle → busy tło do negatywu (malarz nie generuje scen).
  // Białe tło + tagi jakości twarzy jadą w polu prompt (painter.ts), spójnie z fal/openrouter.
  const baseNegative = `${preset.negative}, detailed background, scenery, cluttered background`;
  // NSFW dozwolone (brak bramki). SFW → dorzuć nsfw do negatywu (Illustrious leakuje).
  // Kategoryczny negatyw profilu (negativeAdd) na końcu: male → 1girl/feminine…, animal → human…
  const negParts = [baseNegative];
  if (!p.nsfw) negParts.push("nsfw");
  if (p.negativeAdd?.trim()) negParts.push(p.negativeAdd.trim());
  const negativePrompt = negParts.join(", ");
  const refs = p.references || [];
  // CFG: profil podmiotu (≈6–6.5) nadpisuje płaski preset (5) — mocniejsze trzymanie promptu.
  const cfgScale = typeof p.cfgScale === "number" && p.cfgScale > 0 ? p.cfgScale : preset.CFGScale;
  // img2img strength: baza 0.5 — sprawdzona wartość z testów on-model min (artefakt): dość, by
  // MINA/POZA realnie się zmieniła, wciąż trzymając tożsamość i look bazy (skill: ~0.45–0.5).
  // Malarz może podbić do ~0.55 dla mocnych ekspresji (surprised/shock) — na twardych twarzach
  // 0.5 słabo je przebijał, a 0.55 nadal trzyma tożsamość (potwierdzone artefaktem). Rodzaje
  // sylwetek/sheetów (painterKinds) dają 0.72–0.85 (str0.72 „rozbiera" trzymając layout,
  // str0.85 duża zmiana kompozycji z zachowaniem tożsamości) — stąd cap 0.9, nie 0.6.
  const strength =
    typeof p.strength === "number" && p.strength > 0 ? Math.min(p.strength, 0.9) : 0.5;
  // Kroki: ręczne nadpisanie z panelu Malarza (clamp 10–50) nadpisuje kroki presetu modelu.
  const steps =
    typeof p.steps === "number" && p.steps > 0
      ? Math.min(50, Math.max(10, Math.round(p.steps)))
      : preset.steps;
  // Seed: gdy podany → deterministyczna powtarzalność; gdy brak → Runware losuje (pole nieobecne).
  const seedGiven = typeof p.seed === "number" && Number.isFinite(p.seed);

  // Wymiary per rodzaj generacji (painterKinds): twarz 1024×1024, sheety 1280×832, sylwetki
  // 832×1216 — wszystkie wielokrotności 64 (wymóg Runware), poniżej capa 2048 imageInference.
  const task: Record<string, unknown> = {
    taskType: "imageInference",
    taskUUID: randomUUID(),
    model: p.model,
    positivePrompt,
    negativePrompt,
    width: p.width ?? 1024,
    height: p.height ?? 1024,
    steps,
    CFGScale: cfgScale,
    scheduler: preset.scheduler,
    numberResults: 1,
    outputType: "URL",
    outputFormat: "PNG",
    includeCost: true,
  };
  // Seed tylko gdy podany (Runware przyjmuje pole `seed` w imageInference) — inaczej losowy.
  if (seedGiven) task.seed = p.seed;
  // Z referencją → img2img: pierwsza referencja jako seedImage (base64 data URI) + strength.
  if (refs.length) {
    task.seedImage = `data:image/png;base64,${refs[0].toString("base64")}`;
    task.strength = strength;
  }
  // LoRA (osobne od checkpointu) — Runware przyjmuje tablicę {model: AIR, weight}. Koszt
  // zwrócony przez Runware (includeCost) uwzględnia już LoRA, więc telemetria pozostaje wierna.
  const loras = (p.loras || []).filter((l) => l && typeof l.air === "string" && l.air);
  if (loras.length) {
    task.lora = loras.map((l) => ({ model: l.air, weight: Number(l.weight) || 1 }));
  }

  // Log realnie wysłanego promptu (positive+negative+CFG+strength) — podgląd kolejności
  // subject-first i kategorycznych negatywów per profil; diagnostyka różnorodności portretów.
  // Nadpisania (kroki/seed) dopisujemy do logu tylko gdy podane — zwykły przebieg loguje jak dotąd.
  const overrides = `${typeof p.steps === "number" && p.steps > 0 ? ` steps=${steps}` : ""}${seedGiven ? ` seed=${p.seed}` : ""}`;
  console.log(
    `[roleplay] Runware ${p.model} CFG=${cfgScale}${refs.length ? ` img2img strength=${strength}` : " txt2img"}${overrides}\n  (+) ${positivePrompt}\n  (-) ${negativePrompt}`,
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
  const cost = Number(item?.cost) || 0;
  return { buffer, cost, raw: json };
}
