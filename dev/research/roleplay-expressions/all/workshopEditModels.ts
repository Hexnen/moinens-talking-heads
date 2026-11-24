import type { WorkshopModel, WorkshopSyncProvider } from "./workshopModels.js";

/**
 * ZDOLNOŚCI EDYCJI OBRAZU per DROGA (model + provider sync) — jedyne źródło prawdy
 * dla backendu i dla UI (jedzie do frontu w `/workshop/catalog` jako `editCaps`,
 * front NICZEGO tu nie hardkoduje).
 *
 * `edit` = da się wysłać istniejący obraz + instrukcję zmiany (img2img).
 * `mask`  = API przyjmuje osobny plik maski wskazujący obszar.
 *
 * ⚠️ MASKA TO WSKAZÓWKA, NIE GRANICA — i to jest stanowisko OpenAI, nie nasze
 * przypuszczenie. Dokumentacja („Image generation", sekcja edycji z maską):
 * „Masking with GPT Image is entirely prompt-based. The model uses the mask as
 * guidance, but may not follow its exact shape with complete precision."
 * ZMIERZONE u nas (2026-08-04, gpt-image-2, projekt „ref"/smug_3, $0.05061):
 * maska obejmowała WYŁĄCZNIE lewy górny róg tła, a instrukcja „add a silver
 * pendant necklace" i tak dorysowała naszyjnik NA KLATCE PIERSIOWEJ, czyli poza
 * maską. Model przy okazji przerysowuje CAŁY obraz (wejście 848×1264 → wyjście
 * 1024×1536 wg `size`), więc piksele poza zaznaczeniem NIE wracają nietknięte.
 * Wniosek: maskę wysyłamy, bo to jedyny kanał „gdzie", jaki API ma — ale UI nie
 * może obiecywać, że zmiana ograniczy się do zamalowanego obszaru.
 *
 * MASKA JEST DOKŁADNIE JEDNA: `gpt` przez OpenAI direct — tylko `/images/edits`
 * ma pole `mask` (PNG RGBA, wymiary i format obrazu, PRZEZROCZYSTE piksele =
 * obszar do regeneracji; przy kilku obrazach wiąże się z PIERWSZYM). Pozostałe
 * drogi nie mają ŻADNEGO pola maski:
 *   • gpt przez OpenRouter — chat/completions z modalities (size/quality też dropuje);
 *   • nano/flash/pro (OpenRouter Images / Gemini generateContent) — obrazy wchodzą
 *     jako referencje, bez kanału „gdzie";
 *   • grok (xAI /images/edits) — JSON z `image_url` (do 3 obrazów), bez maski;
 *   • qwen (Runware imageInference) — obrazy w `referenceImages` (1–3), bez maski.
 * Wysłanie maski jako „kolejnego obrazu" z prośbą w prompcie („zmieniaj tylko
 * czerwone") tym bardziej nie jest inpaintingiem — skoro NATYWNA maska bywa
 * ignorowana, to obrazek-podpowiedź nie zadziała lepiej. Świadomie tego NIE
 * robimy: UI mówi wprost, że na tej drodze edycja obejmuje cały obraz.
 */
export interface WorkshopEditCap {
  edit: boolean;
  mask: boolean;
}

/** Klucz macierzy: „<model>:<provider>" (ta sama forma po obu stronach API). */
export function workshopEditKey(model: WorkshopModel, provider: WorkshopSyncProvider): string {
  return `${model}:${provider}`;
}

export const WORKSHOP_EDIT_CAPS: Record<string, WorkshopEditCap> = {
  // JEDYNA droga z realnym inpaintingiem.
  "gpt:openai": { edit: true, mask: true },
  "gpt:openrouter": { edit: true, mask: false },
  "nano:openrouter": { edit: true, mask: false },
  "nano:gemini": { edit: true, mask: false },
  "flash:openrouter": { edit: true, mask: false },
  "flash:gemini": { edit: true, mask: false },
  "pro:gemini": { edit: true, mask: false },
  // Grok Imagine: i2i idzie przez xAI /images/edits (patrz generateWithXai).
  "grok:xai": { edit: true, mask: false },
  // Qwen-Image-Edit-2511 na Runware: model JEST edytorem (io:image-to-image, bez
  // txt2img) — obraz wchodzi w `referenceImages`, maski API nie ma (patrz
  // generateWithRunwareEdit).
  "qwen:runware": { edit: true, mask: false },
};

/** Zdolności drogi; nieznana kombinacja (np. odrzucona przez walidację providera)
 *  → brak edycji, nie „domyślnie wolno". */
export function workshopEditCapOf(
  model: WorkshopModel,
  provider: WorkshopSyncProvider,
): WorkshopEditCap {
  return WORKSHOP_EDIT_CAPS[workshopEditKey(model, provider)] ?? { edit: false, mask: false };
}
