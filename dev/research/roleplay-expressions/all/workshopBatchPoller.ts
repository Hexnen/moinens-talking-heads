import fs from "node:fs";
import { runWithUser } from "../userContext.js";
import { usersDataRoot } from "./config.js";
import { listWorkshopProjects } from "./workshop.js";
import { checkWorkshopBatches } from "./workshopBatch.js";

/**
 * TŁO POLLUJĄCE BATCHE — żeby wynik batcha „wskoczył" nawet wtedy, gdy NIKT nie ma
 * projektu otwartego w UI. `checkWorkshopBatches` odpala się per żądanie GET
 * projektu (poll UI co 20 s), ale tylko dla OTWARTEGO projektu; zamknięta apka =
 * batch dojrzewa u providera, a wynik nie trafia do projektu, dopóki ktoś go nie
 * otworzy. To tło skanuje projekty WSZYSTKICH userów niezależnie od UI.
 *
 * NIE dubluje ingestu z pollem UI: `checkWorkshopBatches` ma per-batch throttling
 * (CHECK_EVERY_MS 20 s) + lock in-flight (`checking`), więc nakładające się wywołania
 * schodzą się do jednego. Rekord batcha + marker ingestu żyją w project.json, więc
 * całość jest odporna na restart (tsx watch) — przemiecenie po starcie wznawia
 * niedokończone.
 */

/** Co ile skanujemy wszystkie projekty z aktywnym batchem. Batche OpenAI/Gemini
 *  mielą minuty–godziny, więc minuta jest responsywna i tania. */
const SWEEP_EVERY_MS = 60_000;
/** Pierwszy przelot krótko po starcie (restart-resume) — nie czekamy pełnej minuty. */
const FIRST_SWEEP_MS = 8_000;

/**
 * Id userów z katalogiem danych (`data/users/<id>`). Czysty odczyt fs, BEZ kontekstu
 * ALS (tło działa poza żądaniem). Nieistniejący root / nienumeryczne wpisy pomijamy.
 */
function usersWithData(): number[] {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(usersDataRoot(), { withFileTypes: true });
  } catch {
    return [];
  }
  const ids: number[] = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const id = Number(e.name);
    if (Number.isInteger(id) && id > 0) ids.push(id);
  }
  return ids;
}

/**
 * Jedno przemiecenie: dla każdego usera (w JEGO kontekście ALS — listWorkshopProjects
 * i readWorkshopProject sięgają po userRoleplayDir) sprawdź projekty z aktywnym
 * batchem. Błąd pojedynczego usera/projektu nie zatrzymuje reszty.
 */
async function sweepPendingBatches(): Promise<void> {
  for (const userId of usersWithData()) {
    try {
      await runWithUser({ userId }, async () => {
        let projects;
        try {
          projects = listWorkshopProjects();
        } catch {
          return;
        }
        for (const p of projects) {
          const active = (p.batches ?? []).some(
            (b) => b.status === "pending" || b.status === "submitting",
          );
          if (!active) continue;
          // checkWorkshopBatches sam throttluje i lockuje — błąd sieci zostawia
          // batch pending do następnego przelotu.
          await checkWorkshopBatches(p.slug).catch(() => {});
        }
      });
    } catch (e: any) {
      console.warn(`[roleplay] batch-poller: user ${userId} padł:`, e?.message ?? e);
    }
  }
}

let started = false;
let sweeping = false;

/** Odpal jedno przemiecenie z re-entrancy guardem (poprzednie może biec dłużej niż interwał). */
function kick(): void {
  if (sweeping) return;
  sweeping = true;
  void sweepPendingBatches().finally(() => {
    sweeping = false;
  });
}

/**
 * Start tła pollującego batche wszystkich userów. Idempotentne (jeden timer na
 * proces). Wołane raz przy starcie serwera (index.ts).
 */
export function startWorkshopBatchPoller(): void {
  if (started) return;
  started = true;
  setTimeout(kick, FIRST_SWEEP_MS);
  setInterval(kick, SWEEP_EVERY_MS);
  console.log(`[roleplay] batch-poller: start (przemiatanie co ${SWEEP_EVERY_MS / 1000}s)`);
}
