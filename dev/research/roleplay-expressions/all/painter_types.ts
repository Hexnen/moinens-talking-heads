import type {
  ApiProvider,
  GenerationSettings,
  ImageProvider,
  PainterRunwareModels,
} from "../config.js";
import type { PainterKindsConfig } from "../painterKinds.js";
import type { FaceStateEntry, FacesLocation } from "../faces.js";

/** Ustawienia potrzebne malarzowi (podzbiór ustawień czatu). */
export interface PainterSettings {
  /** Provider API czatu — nieużywany do obrazów. Agent-DECYDENT (tekst) ma WŁASNY provider
   *  (painterApiProvider), a GENERACJA OBRAZÓW idzie na painterImageProvider (domyślnie runware). */
  apiProvider?: ApiProvider;
  /** Model agenta czatu — fallback nieistotny (malarz ma własny domyślny model). */
  model?: string;
  /** Pełne, osobne ustawienia malarza (model tekstowy, temperatura, routing…). */
  painter?: GenerationSettings;
  /** Provider agenta-DECYDENTA (model tekstowy dobierający stany): openrouter | nanogpt.
   *  Domyślnie OpenRouter (apiProviderOf mapuje puste/nieznane na openrouter). Osobny od
   *  providera OBRAZÓW (painterImageProvider). */
  painterApiProvider?: ApiProvider;
  /** Płaski skrót z UI (panel sceny zapisuje painterModel obok painterImageModel). */
  painterModel?: string;
  painterEnabled?: boolean;
  /** Ile ostatnich wiadomości malarz widzi (domyślnie 15). */
  painterContext?: number;
  /** Model obrazkowy (OpenRouter) — generacja base OD ZERA i edycje przy providerze openrouter. */
  painterImageModel?: string;
  /** Provider obrazkowy dla EDYCJI stanów (z referencjami): openrouter | fal. */
  painterImageProvider?: ImageProvider;
  /** Model fal.ai dla edycji z referencji (FLUX.2 klein edit); wymaga image_urls. */
  painterFalModel?: string;
  /** Globalny/fallback model Runware (AIR, np. roleplay:1@8) — txt2img base + img2img przy providerze runware. */
  painterRunwareModel?: string;
  /** Per-kategoria checkpointy Runware: base wg podmiotu (male/female/child/animal), miny osobno (expression).
   *  Puste sloty spadają na painterRunwareModel. Tylko przy providerze runware. */
  painterRunwareModels?: PainterRunwareModels;
  /** LoRA Runware (AIR + waga) dobierane OSOBNO od checkpointu — tylko przy providerze runware. */
  painterRunwareLoras?: { air: string; weight: number }[];
  /** fal.ai / runware: pozwól na NSFW. fal: enable_safety_checker=false; runware: bez bramki. */
  painterNsfw?: boolean;
  /** Styl portretów od zera (EN; pusty = SCRATCH_STYLE). */
  painterStyle?: string;
  /** Per-rodzaj nadpisania (provider/model/styl) rodzajów generacji: sheety, sylwetki…
   *  (patrz painterKinds.ts). Rodzaj face korzysta ze starych pól powyżej. */
  painterKinds?: PainterKindsConfig;
  /** Ręczne nadpisania parametrów generacji „jak w ComfyUI" z panelu Malarza — puste pole = automatyka
   *  (logika rodzaju/profilu/presetu). Dotyczą TYLKO Runware; openrouter/fal ignorują steps/seed/CFG,
   *  a strength działa jedynie przy referencjach (img2img). */
  painterGenParams?: { strength?: number; cfgScale?: number; steps?: number; seed?: number };
  jailbreak?: string;
  promptLanguage?: string;
}

/** Ręczne nadpisania parametrów generacji („jak w ComfyUI") — znormalizowane pola liczbowe.
 *  Puste/undefined = automatyka; clampy właściwe (strength 0.2–0.9, CFG 1–12, steps 10–50)
 *  nakładamy dopiero w miejscu użycia (generate_face / imageGen). */
export interface PainterGenParams {
  strength?: number;
  cfgScale?: number;
  steps?: number;
  seed?: number;
}

export interface PresentCharacter {
  path: string; // world-rel karta, np. "characters/alice.md"
  name: string;
  loc: FacesLocation;
  states: FaceStateEntry[];
  card?: string; // fragment karty (wygląd) — tylko dla postaci bez bazy (bootstrap od zera)
}
