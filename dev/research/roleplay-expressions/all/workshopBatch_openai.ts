import { OPENAI_PROVIDER, getOpenaiKey, loadConfig } from "../config.js";
import {
  storeWorkshopResult,
  workshopRefsFor,
  type WorkshopAnchorQuality,
  type WorkshopProject,
  type WorkshopRef,
} from "../workshop.js";
import { imageMimeOf } from "../imageGen.js";
import { DOWNLOAD_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from "./constants.js";
import { OPENAI_BATCH_IMAGE_IN, OPENAI_BATCH_OUT, OPENAI_BATCH_TEXT_IN } from "./cost.js";
import {
  anchorBatchPrompt,
  assertHomogeneousTargets,
  batchRefsByKind,
  gptSizeOf,
  nowIso,
  readError,
  refHash,
  refKindOf,
  refUploadName,
  workshopBatchPromptOf,
  type RefKind,
} from "./helpers.js";
import { markIngested, patchBatch } from "./record.js";
import type { BatchRecord, IngestResult } from "./types.js";

// ============================ OPENAI (gpt) ============================

/** Upload pliku do OpenAI Files API (multipart). Zwraca file id. */
async function openaiUploadFile(
  apiKey: string,
  purpose: string,
  filename: string,
  bytes: Buffer | string,
  mime: string,
): Promise<string> {
  const form = new FormData();
  form.set("purpose", purpose);
  const blob =
    typeof bytes === "string"
      ? new Blob([bytes], { type: mime })
      : new Blob([new Uint8Array(bytes)], { type: mime });
  form.set("file", blob, filename);
  const res = await fetch(`${OPENAI_PROVIDER.baseURL}/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OpenAI files (${purpose}) ${res.status}: ${await readError(res)}`);
  const json: any = await res.json();
  if (!json?.id) throw new Error("OpenAI files: brak id w odpowiedzi");
  return json.id as string;
}

/**
 * Złożenie batcha OpenAI (model ZAWSZE „gpt" — ta droga obsługuje tylko GPT Image 2).
 * UWAGA: OpenAI wymaga JEDNEGO endpointu na batch (endpoint w /batches musi = url
 * wszystkich linii). Zakaz mieszania frontu z ujęciami/minami (walidacja w trasie)
 * gwarantuje jednorodność endpointu:
 *   • front („anchor") sam → z referencją: /v1/images/edits (ref=referencje postaci);
 *     bez referencji: /v1/images/generations (txt2img z opisu), quality high (hero);
 *   • ujęcia (3/4, profil) + miny → /v1/images/edits, quality medium.
 * Obrazy każdej linii i jej prompt biorą się z workshopRefsFor (jedna lista refów) —
 * na gpt mina dostaje przez to SAMĄ kotwicę (bez ujęć: $0.0123/ref ×81).
 * images/edits NIE przyjmuje etykiet przy obrazach (płaska tablica), więc nazwy
 * „refN" wiąże deklaracja kolejności w treści promptu.
 */
export async function submitOpenAI(
  slug: string,
  targets: string[],
  project: WorkshopProject,
  anchorQuality?: WorkshopAnchorQuality,
): Promise<string> {
  const apiKey = getOpenaiKey(loadConfig());
  if (!apiKey) {
    throw new Error("Brak klucza OpenAI (Model → Klucze API albo env OPENAI_API_KEY).");
  }
  assertHomogeneousTargets(targets);
  const isFront = targets.includes("anchor");
  // Upload RAZ per OBRAZ (dedup po treści): .jsonl niesie tylko file_id, a ten sam
  // plik bywa w listach refów obu rodzajów (kotwica = ref1 ujęć I min).
  const fileIds = new Map<string, string>();
  const idsFor = async (refs: WorkshopRef[]): Promise<string[]> => {
    const out: string[] = [];
    for (const [i, ref] of refs.entries()) {
      const key = refHash(ref);
      let id = fileIds.get(key);
      if (!id) {
        const mime = imageMimeOf(ref.buffer);
        id = await openaiUploadFile(apiKey, "vision", refUploadName(ref, i, mime), ref.buffer, mime);
        fileIds.set(key, id);
      }
      out.push(id);
    }
    return out;
  };

  let endpoint: string;
  let lines: string[];

  if (isFront) {
    // Front sam w batchu (zakaz mieszania → jedna linia „anchor").
    const refs = workshopRefsFor(project, "anchor", "gpt");
    const prompt = anchorBatchPrompt(project, refs);
    if (refs.length) {
      // Z referencjami postaci → edits, ref=WSZYSTKIE referencje (jak sync).
      const ids = await idsFor(refs);
      endpoint = "/v1/images/edits";
      lines = [
        JSON.stringify({
          custom_id: "anchor",
          method: "POST",
          url: endpoint,
          body: {
            model: "gpt-image-2",
            prompt,
            images: ids.map((id) => ({ file_id: id })),
            size: "1024x1536",
            quality: anchorQuality ?? "high",
            n: 1,
            output_format: "png",
          },
        }),
      ];
    } else {
      // Bez referencji → txt2img /v1/images/generations (edits bez obrazu nie istnieje).
      endpoint = "/v1/images/generations";
      lines = [
        JSON.stringify({
          custom_id: "anchor",
          method: "POST",
          url: endpoint,
          body: {
            model: "gpt-image-2",
            prompt,
            size: "1024x1536",
            quality: anchorQuality ?? "high",
            n: 1,
            output_format: "png",
          },
        }),
      ];
    }
  } else {
    // Ujęcia/miny → edits. Listy refów RAZ per rodzaj, pliki wgrane RAZ per obraz.
    const refsByKind = batchRefsByKind(project, targets, "gpt");
    const idsByKind = new Map<RefKind, string[]>();
    for (const [kind, refs] of refsByKind) idsByKind.set(kind, await idsFor(refs));
    endpoint = "/v1/images/edits";
    lines = targets.map((target) => {
      const kind = refKindOf(target);
      const refs = refsByKind.get(kind)!;
      const ids = idsByKind.get(kind)!;
      return JSON.stringify({
        custom_id: target,
        method: "POST",
        url: endpoint,
        body: {
          model: "gpt-image-2",
          // Prompt z TEJ SAMEJ listy, z której poszły obrazy (nazwy „refN" = ids poniżej).
          prompt: workshopBatchPromptOf(project, target, refs),
          images: ids.map((id) => ({ file_id: id })),
          // Kadr per linia — extras (tokeny 1:1, pasek 3:2) jadą obok min (2:3).
          size: gptSizeOf(target),
          quality: "medium",
          n: 1,
          output_format: "png",
        },
      });
    });
  }

  const jsonlId = await openaiUploadFile(
    apiKey,
    "batch",
    `workshop-${slug}-${nowIso()}.jsonl`,
    lines.join("\n"),
    "application/jsonl",
  );
  // Utworzenie batcha (endpoint musi się zgadzać z url w liniach — stąd jednorodność).
  const res = await fetch(`${OPENAI_PROVIDER.baseURL}/batches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      input_file_id: jsonlId,
      endpoint,
      completion_window: "24h",
    }),
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OpenAI batches ${res.status}: ${await readError(res)}`);
  const json: any = await res.json();
  if (!json?.id) throw new Error("OpenAI batches: brak id w odpowiedzi");
  console.log(
    `[roleplay] workshop batch ${slug}: OpenAI ${json.id} (${targets.length} obrazów, ${endpoint})`,
  );
  return json.id as string;
}

/** Pobranie treści pliku OpenAI (output/error .jsonl). */
async function openaiFileContent(apiKey: string, fileId: string): Promise<string> {
  const res = await fetch(`${OPENAI_PROVIDER.baseURL}/files/${fileId}/content`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OpenAI files/content ${res.status}: ${await readError(res)}`);
  return res.text();
}

/** Ingest ukończonego batcha OpenAI: wyniki → komórki, koszt z usage (stawki batch). */
async function ingestOpenAI(slug: string, rec: BatchRecord): Promise<IngestResult> {
  const apiKey = getOpenaiKey(loadConfig());
  if (!apiKey) throw new Error("Brak klucza OpenAI przy odbiorze batcha.");
  const statusRes = await fetch(`${OPENAI_PROVIDER.baseURL}/batches/${rec.remoteId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!statusRes.ok) throw new Error(`OpenAI batches/get ${statusRes.status}`);
  const batch: any = await statusRes.json();
  const done = new Set(rec.ingest?.targets ?? []);
  const out: IngestResult = { applied: done.size, failed: [], cost: rec.ingest?.cost ?? 0 };
  if (batch.output_file_id) {
    const text = await openaiFileContent(apiKey, batch.output_file_id);
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      let row: any;
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      const target = String(row?.custom_id || "");
      if (!target) continue;
      if (done.has(target)) continue; // wgrane w poprzednim podejściu (marker ingestu)
      const body = row?.response?.body;
      const b64 = body?.data?.[0]?.b64_json;
      if (!b64) {
        out.failed.push({ target, error: "brak obrazu w odpowiedzi batcha" });
        continue;
      }
      const u = body?.usage || {};
      const inTok = Number(u?.input_tokens) || 0;
      const outTok = Number(u?.output_tokens) || 0;
      // Rozbicie text/image tylko gdy odpowiedź je niesie — jak w generateGptImage
      // (ta sama zasada: bez `input_tokens_details` nie zgadujemy proporcji, cały
      // input po $4/M = górna granica).
      const det = u?.input_tokens_details;
      const imgInTok = Number(det?.image_tokens);
      const txtInTok = Number(det?.text_tokens);
      const inCost =
        isFinite(imgInTok) && isFinite(txtInTok) && imgInTok + txtInTok > 0
          ? imgInTok * OPENAI_BATCH_IMAGE_IN + txtInTok * OPENAI_BATCH_TEXT_IN
          : inTok * OPENAI_BATCH_IMAGE_IN;
      const cost = inCost + outTok * OPENAI_BATCH_OUT;
      // ms: batch nie mierzy czasu pojedynczego obrazu — null (UI pokaże „?").
      // Rodowód: kotwica z momentu złożenia batcha (stare rekordy bez pola → null);
      // target „anchor" sam jest kotwicą → bez rodowodu.
      await storeWorkshopResult({
        slug,
        target,
        buffer: Buffer.from(b64, "base64"),
        model: "gpt",
        cost,
        provider: "openai-batch",
        ms: null,
        anchorImage: target === "anchor" ? null : rec.anchorImage ?? null,
      });
      done.add(target);
      out.applied = done.size;
      out.cost += cost;
      if (!markIngested(slug, rec.id, done, out.cost)) break;
    }
  }
  if (batch.error_file_id) {
    const text = await openaiFileContent(apiKey, batch.error_file_id);
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        const row: any = JSON.parse(line);
        out.failed.push({
          target: String(row?.custom_id || "?"),
          error: String(row?.error?.message || row?.response?.body?.error?.message || "błąd"),
        });
      } catch {
        /* nieparsowalna linia błędu */
      }
    }
  }
  return out;
}

export async function checkOpenAI(slug: string, rec: BatchRecord): Promise<void> {
  const apiKey = getOpenaiKey(loadConfig());
  if (!apiKey) return;
  const res = await fetch(`${OPENAI_PROVIDER.baseURL}/batches/${rec.remoteId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`OpenAI batches/get ${res.status}`);
  const batch: any = await res.json();
  const status = String(batch?.status || "");
  if (status === "completed") {
    let r: IngestResult;
    try {
      r = await ingestOpenAI(slug, rec);
    } catch (e: any) {
      // Pliki wynikowe OpenAI żyją 30 dni — po wygaśnięciu (404/410) batch nie może
      // wisieć w pending na zawsze: oznacz błąd z czytelnym powodem.
      if (/files\/content (404|410)/.test(String(e?.message ?? ""))) {
        patchBatch(
          slug,
          rec.id,
          {
            status: "error",
            error: "wyniki batcha wygasły u OpenAI (pliki żyją 30 dni) — zleć ponownie",
            completedAt: Date.now(),
            ingest: undefined,
          },
          { onlyActive: true },
        );
        return;
      }
      throw e; // błąd przejściowy — zostaje pending, kolejna próba za CHECK_EVERY_MS
    }
    const saved = patchBatch(
      slug,
      rec.id,
      {
        status: "done",
        completedAt: Date.now(),
        applied: r.applied,
        failed: r.failed,
        cost: r.cost,
        ingest: undefined,
      },
      { onlyActive: true },
    );
    if (saved.status === "done") {
      console.log(
        `[roleplay] workshop batch ${slug}/${rec.id}: OpenAI done, ${r.applied} min, $${r.cost.toFixed(4)}`,
      );
    }
  } else if (["failed", "expired", "cancelled"].includes(status)) {
    // expired: część mogła się policzyć — spróbuj zebrać co jest, zanim oznaczysz błąd.
    const r = batch?.output_file_id ? await ingestOpenAI(slug, rec).catch(() => null) : null;
    patchBatch(
      slug,
      rec.id,
      {
        status: status === "cancelled" ? "cancelled" : "error",
        error: status === "failed" ? JSON.stringify(batch?.errors || {}).slice(0, 300) : status,
        completedAt: Date.now(),
        applied: r?.applied ?? 0,
        failed: r?.failed ?? [],
        cost: r?.cost ?? null,
        ingest: undefined,
      },
      { onlyActive: true },
    );
  }
  // validating/in_progress/finalizing → czekamy dalej.
}
