import {
  PAINTER_DEFAULTS,
  apiProviderOf,
  imageProviderOf,
  type ApiProvider,
  type ImageProvider,
  type PainterRunwareModels,
  type SubjectType,
} from "../config.js";
import type { PainterGenParams, PainterSettings } from "./types.js";

/** Model tekstowy malarza: własne pole → domyślny (nie dziedziczy po czacie —
 *  sluggi czatu bywają z przestrzeni NanoGPT). */
export function painterModel(settings: PainterSettings): string {
  return settings.painterModel || settings.painter?.model || PAINTER_DEFAULTS.model;
}

/** Provider agenta-DECYDENTA (model tekstowy) — wybieralny w panelu Malarza, domyślnie OpenRouter. */
export function painterAgentProvider(settings: PainterSettings): ApiProvider {
  return apiProviderOf(settings.painterApiProvider);
}

export function painterImageModel(settings: PainterSettings): string {
  return settings.painterImageModel || PAINTER_DEFAULTS.imageModel;
}

/** Wybrany provider obrazkowy malarza. runware/openrouter robią też base OD ZERA (txt2img);
 *  fal umie tylko edycję z referencji, więc base przy fal spada na OpenRouter (patrz dispatch). */
export function painterImageProvider(settings: PainterSettings): ImageProvider {
  return imageProviderOf(settings.painterImageProvider ?? PAINTER_DEFAULTS.imageProvider);
}

export function painterFalModel(settings: PainterSettings): string {
  return settings.painterFalModel || PAINTER_DEFAULTS.falModel;
}

export function painterRunwareModel(settings: PainterSettings): string {
  return settings.painterRunwareModel || PAINTER_DEFAULTS.runwareModel;
}

/**
 * Checkpoint Runware dobierany PER GENERACJĘ (tylko przy providerze runware).
 *  - Korzeń/base OD ZERA (empty sources) → wg subjectType: male/female/child/animal biorą swój slot
 *    z painterRunwareModels (animal domyślnie WAI v17 — v8 ubierał zwierzęta, WAI je renderuje gołe).
 *  - Edycja non-root (img2img z referencji: miny/stany emocji oraz warianty bazy) → slot expression.
 *  Fallback każdej ścieżki: slot kategorii → globalny painterRunwareModel → PAINTER_DEFAULTS.runwareModel.
 *
 * CROSS-MODEL REALITY: baza na v8 + jej stan-emocja na WAI v17 dla TEJ SAMEJ postaci jest OK —
 * img2img przy strength ~0.5 trzyma strukturę seeda (kadr/twarz/sylwetkę), a lekki delta stylu
 * między checkpointami jest oczekiwany i zamierzony (best-per-task: v8 do baz, WAI v17 do min).
 */
export function resolveRunwareCheckpoint(
  settings: PainterSettings,
  target: { subjectType: SubjectType; isRootTarget: boolean },
): string {
  const cats = settings.painterRunwareModels ?? {};
  const global = painterRunwareModel(settings);
  // Klucz slotu per-kategoria: korzeń wg podmiotu (male/female/child/animal), non-root = expression.
  // `animal` ma WŁASNY slot (domyślnie WAI v17) — v8 ubierał zwierzęta, WAI renderuje czyste gołe.
  const slotKey: keyof PainterRunwareModels | undefined = target.isRootTarget
    ? target.subjectType
    : "expression";
  // Fallback slotu: ustawienie czatu → HARDCODE PAINTER_DEFAULTS.runwareModels (backend autorytatywny,
  // nie tylko seed frontu) → globalny painterRunwareModel → PAINTER_DEFAULTS.runwareModel. Dzięki temu
  // czat BEZ painterRunwareModels i tak routuje bazy male/female/child na v8, a miny na WAI v17.
  const slot = slotKey
    ? cats[slotKey]?.trim() || PAINTER_DEFAULTS.runwareModels[slotKey]?.trim()
    : undefined;
  return slot || global || PAINTER_DEFAULTS.runwareModel;
}

/** Znormalizuj ręczne nadpisania z ustawień: odfiltruj nie-liczby/NaN (puste pole panelu → undefined,
 *  czyli dotychczasowa automatyka). Zero nadpisań → wszystkie pola undefined (ścieżka bez zmian). */
export function normalizeGenParams(settings: PainterSettings): PainterGenParams {
  const g = settings.painterGenParams;
  if (!g || typeof g !== "object") return {};
  const num = (v: unknown): number | undefined =>
    typeof v === "number" && Number.isFinite(v) ? v : undefined;
  return {
    strength: num(g.strength),
    cfgScale: num(g.cfgScale),
    steps: num(g.steps),
    seed: num(g.seed),
  };
}

/** LoRA Runware z ustawień (walidacja kształtu) — puste dla nie-runware / braku wyboru. */
export function painterRunwareLoras(settings: PainterSettings): { air: string; weight: number }[] {
  const arr = settings.painterRunwareLoras;
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((l) => l && typeof l.air === "string" && l.air.trim())
    .map((l) => ({ air: l.air, weight: Number(l.weight) || 1 }));
}

/** Model obrazkowy REALNIE użyty przy danym providerze — do wiernego stemplowania telemetrii
 *  (rp_painter_runs.imageModel), zamiast zawsze domyślnego modelu OpenRoutera (gemini).
 *  Runware: to STEMPEL RUNU (globalny/fallback checkpoint) — jeden run może dobrać różne
 *  checkpointy per postać/stan (v8 base + WAI v17 mina). REALNY per-kategoria checkpoint każdej
 *  wygenerowanej twarzy zapisuje rp_message_faces.imageModel (genModel z resolveRunwareCheckpoint). */
export function resolvedImageModel(settings: PainterSettings): string {
  const provider = painterImageProvider(settings);
  if (provider === "runware") return painterRunwareModel(settings);
  if (provider === "fal") return painterFalModel(settings);
  return painterImageModel(settings);
}

/** Doklej AIR-y LoRA do stringa modelu (atrybucja: checkpoint + LoRA) — tylko dla runware. */
export function modelWithLoras(model: string, loras: { air: string; weight: number }[]): string {
  return loras.length
    ? `${model} +lora ${loras.map((l) => `${l.air}×${l.weight}`).join(", ")}`
    : model;
}
