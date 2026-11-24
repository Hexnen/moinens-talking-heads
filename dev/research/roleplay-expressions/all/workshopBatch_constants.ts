/**
 * Tryb BATCH warsztatu — asynchroniczna generacja u providera z rabatem −50%,
 * wyniki do 24 h (zwykle szybciej). Implementacja WG RESEARCHU (2026-07-14,
 * oficjalne doki; szczegóły w raportach agentów):
 *
 *  GPT Image 2 → OpenAI Batch API: /v1/batches wspiera /v1/images/edits.
 *  Referencję (kotwicę) wgrywamy RAZ do /v1/files (purpose "vision") i w każdej
 *  linii .jsonl podajemy images:[{file_id}] — inline base64 ×81 otarłoby się
 *  o limit 200 MB pliku batch. Wyniki: output_file_id → .jsonl, obraz w
 *  response.body.data[0].b64_json, koszt z response.body.usage × stawki batch.
 *
 *  Nano Banana 2 Lite → Google Gemini API Batch Mode (OpenRouter NIE ma batcha):
 *  model gemini-3.1-flash-lite-image, auth nagłówkiem x-goog-api-key. Referencja
 *  RAZ przez File API (multipart), linie .jsonl {key, request:{contents:[parts:
 *  file_data+text], generation_config:{response_modalities:["IMAGE"],
 *  image_config:{aspect_ratio:"2:3"}}}}; .jsonl też przez File API; batch przez
 *  models/<model>:batchGenerateContent {batch:{input_config:{file_name}}}.
 *  Wynik: responsesFile → download .jsonl, obraz w candidates[0].content.parts
 *  [].inlineData.data, koszt z usageMetadata × stawki batch. UWAGA: pliki File
 *  API żyją 48 h — batch (SLO 24 h) mieści się w oknie.
 *
 * Stan batcha jest TRWAŁY (project.json, patrz WorkshopBatchRecord) — restart
 * procesu nie gubi zlecenia. Sprawdzanie statusu robi GET projektu (throttling
 * CHECK_EVERY_MS), nie osobny worker.
 *
 * Batch Nano wymaga klucza Gemini-direct (OpenRouter nie ma batcha) — user
 * dostarczył go 2026-07-14 (plik api-google-gemini-roleplay), więc ścieżka
 * gemini jest AKTYWNA. Sync Nano dalej idzie przez OpenRouter.
 */

export const UPLOAD_TIMEOUT_MS = 180_000;
/** Wynikowy .jsonl niesie base64 wszystkich obrazów (~3 MB × N) — hojny timeout. */
export const DOWNLOAD_TIMEOUT_MS = 300_000;
export const CHECK_EVERY_MS = 20_000;
/** „submitting" starsze niż to = przerwane restartem w trakcie wysyłki → błąd. */
export const STALE_SUBMITTING_MS = 15 * 60 * 1000;
