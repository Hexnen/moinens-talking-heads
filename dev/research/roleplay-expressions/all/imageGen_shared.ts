import type { ImageProvider } from "../config.js";

/** Timeouty fetch (ms): bez nich zawieszony provider trzymałby guard runu (runningChats/
 *  studioRunning) w nieskończoność — AbortSignal.timeout ujawnia błąd, guard się zwalnia
 *  (błąd abort łapią te same try/catch co inne błędy fetch). Generacja hojniej niż pobranie. */
export const GEN_TIMEOUT_MS = 120_000;
export const DOWNLOAD_TIMEOUT_MS = 60_000;

/** GPT Image 2 potrafi mielić grubo ponad minutę na quality=high — hojniejszy timeout. */
export const GPT_IMAGE_TIMEOUT_MS = 180_000;

export interface ImageGenResult {
  buffer: Buffer;
  cost: number;
  raw: unknown;
}

/** MIME obrazu po magic bytes (warsztat trzyma WebP, malarz PNG) — do data URL/multipart. */
export function imageMimeOf(buf: Buffer): "image/webp" | "image/png" {
  return buf.length > 11 &&
    buf.toString("ascii", 0, 4) === "RIFF" &&
    buf.toString("ascii", 8, 12) === "WEBP"
    ? "image/webp"
    : "image/png";
}

export interface ImageGenParams {
  provider: ImageProvider;
  apiKey: string;
  model: string;
  prompt: string;
  /** Obrazki-źródła do kompozycji (PNG). Puste = czysta generacja z promptu (tylko openrouter). */
  references?: Buffer[];
  /** fal.ai: gdy true, wyłącza post-genowy safety checker (enable_safety_checker=false). */
  nsfw?: boolean;
  /** LoRA Runware (AIR + waga) doklejane do taska imageInference — NIEZALEŻNE od checkpointu.
   *  Ignorowane przez fal/openrouter (nie mają tego mechanizmu). */
  loras?: { air: string; weight: number }[];
  /** Nadpisanie CFGScale (Runware) — profil podmiotu daje wyższy CFG (≈6–6.5) niż płaski preset 5,
   *  dla mocniejszego trzymania promptu (podmiot/mina). Puste = preset modelu. */
  cfgScale?: number;
  /** Dodatkowe tagi negatywu (Runware) — kategoryczne per profil podmiotu (np. male → 1girl,
   *  feminine features). Doklejane do negativePrompt. Ignorowane przez fal/openrouter. */
  negativeAdd?: string;
  /** Nadpisanie siły img2img (Runware, tylko przy referencjach). Domyślnie 0.5; malarz podbija
   *  do ~0.55 dla mocnych ekspresji (surprised/shock), a rodzaje sylwetek/sheetów dają 0.72–0.85
   *  (duża zmiana kompozycji przy trzymaniu tożsamości). Ignorowane przez fal/openrouter i txt2img. */
  strength?: number;
  /** Wymiary generacji (Runware; wielokrotność 64, ≤2048). Puste = 1024×1024 (portret twarzy). */
  width?: number;
  height?: number;
  /** Nadpisanie liczby kroków samplera (Runware; clamp 10–50). Puste = kroki z presetu modelu.
   *  Ignorowane przez openrouter/fal (nie mają tego pola). */
  steps?: number;
  /** Ziarno generacji (Runware) — deterministyczna powtarzalność (te same parametry → ten sam
   *  obraz). Puste = losowe (Runware losuje seed, gdy pole nieobecne). Ignorowane przez openrouter/fal. */
  seed?: number;
  /** Aspekt dla OpenRouter Images / fal (mapowany na image_size). Puste = "1:1". */
  aspectRatio?: "1:1" | "2:3" | "3:2";
}

/** Obraz z odpowiedzi providera: data URI (sync_mode) → dekoduj base64; http URL → pobierz bajty. */
export async function fetchImageBuffer(url: string): Promise<Buffer> {
  if (url.startsWith("data:")) {
    const b64 = url.slice(url.indexOf(",") + 1);
    return Buffer.from(b64, "base64");
  }
  const res = await fetch(url, { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Pobranie obrazu ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
