import {
  GEMINI_PROVIDER,
  OPENAI_PROVIDER,
  getGeminiKey,
  getOpenaiKey,
  loadConfig,
} from "../config.js";
import { updateWorkshopBatches } from "../workshop.js";
import { UPLOAD_TIMEOUT_MS } from "./constants.js";
import type { BatchRecord } from "./types.js";

/**
 * Zapis postępu ingestu po każdym wgranym targecie. false = rekord na dysku
 * przestał być „pending" (user anulował albo projekt zniknął) → ingest przerywamy.
 */
export function markIngested(slug: string, id: string, targets: Set<string>, cost: number): boolean {
  try {
    const saved = patchBatch(
      slug,
      id,
      { ingest: { targets: [...targets], cost } },
      { onlyActive: true },
    );
    return saved.status === "pending";
  } catch (e: any) {
    console.warn(
      `[roleplay] workshop batch ${slug}/${id}: nie zapisałem postępu ingestu:`,
      e?.message ?? e,
    );
    return false;
  }
}

/**
 * Patch rekordu batcha ze STRAŻĄ statusu: `onlyActive` nakłada zmiany tylko, gdy
 * rekord NA DYSKU jest wciąż aktywny (submitting/pending). Bez tego anulowanie
 * w trakcie trwającego checku/wysyłki jest cofane — check trzyma stary obiekt
 * rekordu przez cały await i ślepo dopisuje „done" na anulowanym batchu.
 * Zwraca rekord z dysku PO operacji (przy pominięciu: niezmieniony).
 */
export function patchBatch(
  slug: string,
  id: string,
  patch: Partial<BatchRecord>,
  opts: { onlyActive?: boolean } = {},
): BatchRecord {
  let updated: BatchRecord | undefined;
  updateWorkshopBatches(slug, (batches) => {
    const rec = batches.find((b) => b.id === id) as BatchRecord | undefined;
    if (!rec) return;
    updated = rec;
    if (opts.onlyActive && rec.status !== "submitting" && rec.status !== "pending") return;
    Object.assign(rec, patch);
  });
  if (!updated) throw new Error(`Nie znaleziono batcha ${id} w projekcie ${slug}`);
  return updated;
}

/** Wycofanie zlecenia u providera (best-effort — brak klucza/błąd sieci tylko logujemy). */
export async function cancelRemoteBatch(
  provider: "openai" | "gemini",
  remoteId: string,
): Promise<void> {
  try {
    if (provider === "openai") {
      const apiKey = getOpenaiKey(loadConfig());
      if (!apiKey) return;
      await fetch(`${OPENAI_PROVIDER.baseURL}/batches/${remoteId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
    } else {
      const apiKey = getGeminiKey(loadConfig());
      if (!apiKey) return;
      await fetch(`${GEMINI_PROVIDER.baseURL}/v1beta/${remoteId}:cancel`, {
        method: "POST",
        headers: { "x-goog-api-key": apiKey },
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
    }
  } catch (e: any) {
    console.warn(`[roleplay] workshop batch cancel ${remoteId}:`, e?.message ?? e);
  }
}
