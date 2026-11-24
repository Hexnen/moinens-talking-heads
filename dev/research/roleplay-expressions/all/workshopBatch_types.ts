import type { WorkshopBatchRecord } from "../workshop.js";

export interface IngestResult {
  applied: number;
  failed: { target: string; error: string }[];
  cost: number;
}

/**
 * Rekord batcha + POSTĘP INGESTU (`ingest`) — pole żyje w project.json obok reszty
 * rekordu (odczyt/zapis idzie po całym JSON-ie, więc workshop.ts nie musi go znać).
 * Trzyma targety już wgrane i ich koszt: restart procesu w trakcie ingestu (tsx
 * watch!) zostawia rekord w „pending", a kolejny check wznawia wgrywanie OD TEGO
 * MIEJSCA zamiast dublować pliki i liczyć koszt drugi raz. Brak pola (stare rekordy)
 * = ingest od zera, czyli zachowanie sprzed markera.
 */
export type BatchRecord = WorkshopBatchRecord & {
  ingest?: { targets: string[]; cost: number };
};
