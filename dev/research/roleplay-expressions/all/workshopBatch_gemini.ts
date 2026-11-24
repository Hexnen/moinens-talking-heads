import { randomUUID } from "node:crypto";
import { GEMINI_PROVIDER, getGeminiKey, loadConfig } from "../config.js";
import {
  geminiModelIdOf,
  storeWorkshopResult,
  workshopRefsFor,
  type WorkshopModel,
  type WorkshopProject,
  type WorkshopRef,
} from "../workshop.js";
import { imageMimeOf } from "../imageGen.js";
import { DOWNLOAD_TIMEOUT_MS, UPLOAD_TIMEOUT_MS } from "./constants.js";
import { geminiResponseCost } from "./cost.js";
import {
  anchorBatchPrompt,
  assertHomogeneousTargets,
  batchRefsByKind,
  nanoAspectOf,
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

// ============================ GEMINI (nano) ============================

/** Upload pliku do Gemini File API (multipart related). Zwraca {name, uri}. */
async function geminiUploadFile(
  apiKey: string,
  displayName: string,
  bytes: Buffer | string,
  mime: string,
): Promise<{ name: string; uri: string }> {
  // multipart/related: część 1 = metadata JSON, część 2 = media.
  const boundary = `rp-${randomUUID()}`;
  const meta = JSON.stringify({ file: { display_name: displayName } });
  const media = typeof bytes === "string" ? Buffer.from(bytes) : bytes;
  const body = Buffer.concat([
    Buffer.from(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
        `--${boundary}\r\nContent-Type: ${mime}\r\n\r\n`,
    ),
    media,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const res = await fetch(
    `${GEMINI_PROVIDER.baseURL}/upload/v1beta/files?uploadType=multipart`,
    {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
      body: new Uint8Array(body),
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    },
  );
  if (!res.ok) throw new Error(`Gemini files upload ${res.status}: ${await readError(res)}`);
  const json: any = await res.json();
  const file = json?.file;
  if (!file?.name || !file?.uri) throw new Error("Gemini files: brak name/uri w odpowiedzi");
  return { name: file.name as string, uri: file.uri as string };
}

/**
 * Złożenie batcha Gemini (model = nano/flash/pro — id z geminiModelIdOf; batch
 * rodziny Gemini idzie tylko tą drogą).
 * JSONL nie ma ograniczenia „jeden endpoint na batch", więc parts dobieramy per target:
 *   • front z referencjami: etykiety+file_data referencji + prompt referencyjny;
 *   • front bez referencji: sam text (prompt z opisu);
 *   • ujęcia/miny: etykiety+file_data z workshopRefsFor + odpowiedni prompt.
 * ETYKIETY: parts przyjmują przeplot tekstu i obrazów, więc nazwę wysyłamy DOSŁOWNIE
 * tuż przed jej obrazem ({text:"ref1:"}, {file_data:…}, {text:"ref2:"}, …) — model
 * widzi wiązanie nazwa↔obraz wprost, nie tylko z deklaracji kolejności w prompcie.
 */
export async function submitGemini(
  slug: string,
  targets: string[],
  project: WorkshopProject,
  model: WorkshopModel,
): Promise<string> {
  const apiKey = getGeminiKey(loadConfig());
  if (!apiKey) {
    throw new Error(
      "Brak klucza Google Gemini (Model → Klucze API albo env GEMINI_API_KEY) — batch Nano idzie bezpośrednio przez Gemini API, nie OpenRouter.",
    );
  }
  assertHomogeneousTargets(targets);
  const isFront = targets.includes("anchor");
  // Konfiguracja generacji PER LINIA .jsonl (batch Gemini nie ma wspólnego configu
  // paczki) — ta sama prośba co sync (generateWithGeminiDirect): zadany aspekt w 1K.
  // Dla 2:3 realnie wraca 848×1264 (zmierzone 2026-07-15), nie 1024×1536.
  const genConfigFor = (target: string) => ({
    response_modalities: ["IMAGE"],
    image_config: { aspect_ratio: nanoAspectOf(target), image_size: "1K" },
  });
  // Upload RAZ per OBRAZ (dedup po treści) — pliki File API żyją 48 h, a ten sam
  // obraz bywa w listach refów obu rodzajów (kotwica = ref1 ujęć I min).
  const uploads = new Map<string, { uri: string; mime: string }>();
  const upload = async (ref: WorkshopRef, i: number) => {
    const key = refHash(ref);
    let up = uploads.get(key);
    if (!up) {
      const mime = imageMimeOf(ref.buffer);
      const file = await geminiUploadFile(
        apiKey,
        `workshop-${slug}-${refUploadName(ref, i, mime)}`,
        ref.buffer,
        mime,
      );
      up = { uri: file.uri, mime };
      uploads.set(key, up);
    }
    return up;
  };
  /** Parts jednej linii: etykieta+obraz per referencja (kolejność = lista refów), prompt na końcu. */
  const partsFor = (refs: WorkshopRef[], ups: { uri: string; mime: string }[], prompt: string) => {
    const parts: any[] = [];
    refs.forEach((ref, i) => {
      parts.push({ text: `${ref.name}:` });
      parts.push({ file_data: { file_uri: ups[i].uri, mime_type: ups[i].mime } });
    });
    parts.push({ text: prompt });
    return parts;
  };
  let lines: string[];

  if (isFront) {
    // Front sam w batchu (zakaz mieszania → jedna linia „anchor").
    const refs = workshopRefsFor(project, "anchor", model);
    const prompt = anchorBatchPrompt(project, refs);
    const ups: { uri: string; mime: string }[] = [];
    for (const [i, ref] of refs.entries()) ups.push(await upload(ref, i));
    lines = [
      JSON.stringify({
        key: "anchor",
        request: {
          contents: [{ parts: partsFor(refs, ups, prompt) }],
          generation_config: genConfigFor("anchor"),
        },
      }),
    ];
  } else {
    // Ujęcia/miny → listy refów RAZ per rodzaj, pliki wgrane RAZ per obraz.
    const refsByKind = batchRefsByKind(project, targets, model);
    const upsByKind = new Map<RefKind, { uri: string; mime: string }[]>();
    for (const [kind, refs] of refsByKind) {
      const ups: { uri: string; mime: string }[] = [];
      for (const [i, ref] of refs.entries()) ups.push(await upload(ref, i));
      upsByKind.set(kind, ups);
    }
    lines = targets.map((target) => {
      const kind = refKindOf(target);
      const refs = refsByKind.get(kind)!;
      const ups = upsByKind.get(kind)!;
      // Prompt z TEJ SAMEJ listy, z której powstały etykiety i obrazy tej linii.
      const prompt = workshopBatchPromptOf(project, target, refs);
      return JSON.stringify({
        key: target,
        request: {
          contents: [{ parts: partsFor(refs, ups, prompt) }],
          generation_config: genConfigFor(target),
        },
      });
    });
  }
  const jsonl = await geminiUploadFile(
    apiKey,
    `workshop-${slug}-${nowIso()}.jsonl`,
    lines.join("\n"),
    "application/jsonl",
  );
  // 3. Utworzenie batcha na modelu obrazkowym (id per model warsztatu).
  const res = await fetch(
    `${GEMINI_PROVIDER.baseURL}/v1beta/models/${geminiModelIdOf(model)}:batchGenerateContent`,
    {
      method: "POST",
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        batch: {
          display_name: `workshop-${slug}`,
          input_config: { file_name: jsonl.name },
        },
      }),
      signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
    },
  );
  if (!res.ok) throw new Error(`Gemini batch create ${res.status}: ${await readError(res)}`);
  const json: any = await res.json();
  const name = json?.name;
  if (!name) throw new Error("Gemini batch: brak name operacji w odpowiedzi");
  console.log(`[roleplay] workshop batch ${slug}: Gemini ${name} (${targets.length} obrazów)`);
  return name as string;
}

/** Ingest ukończonego batcha Gemini: responsesFile → .jsonl → komórki + koszt z usageMetadata. */
async function ingestGemini(
  slug: string,
  rec: BatchRecord,
  op: any,
): Promise<IngestResult> {
  const apiKey = getGeminiKey(loadConfig());
  if (!apiKey) throw new Error("Brak klucza Gemini przy odbiorze batcha.");
  const done = new Set(rec.ingest?.targets ?? []);
  const out: IngestResult = { applied: done.size, failed: [], cost: rec.ingest?.cost ?? 0 };
  // Wyniki: plik odpowiedzi (wariant plikowy) — nazwa w response/dest (parsujemy odpornie).
  const respFile =
    op?.response?.responsesFile ||
    op?.response?.responses_file ||
    op?.metadata?.output?.responsesFile ||
    op?.response?.dest?.fileName ||
    op?.response?.dest?.file_name;
  if (!respFile) {
    throw new Error(
      `Gemini batch: nie znalazłem pliku wyników w operacji (${JSON.stringify(op).slice(0, 300)})`,
    );
  }
  const dl = await fetch(
    `${GEMINI_PROVIDER.baseURL}/download/v1beta/${respFile}:download?alt=media`,
    { headers: { "x-goog-api-key": apiKey }, signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) },
  );
  if (!dl.ok) throw new Error(`Gemini download ${dl.status}: ${await readError(dl)}`);
  const text = await dl.text();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    let row: any;
    try {
      row = JSON.parse(line);
    } catch {
      continue;
    }
    const target = String(row?.key || row?.metadata?.key || "");
    if (!target) continue;
    if (done.has(target)) continue; // wgrane w poprzednim podejściu (marker ingestu)
    if (row?.error) {
      out.failed.push({ target, error: String(row.error?.message || "błąd batcha") });
      continue;
    }
    const resp = row?.response || row;
    const parts = resp?.candidates?.[0]?.content?.parts || [];
    const img = parts.find((p: any) => p?.inlineData?.data || p?.inline_data?.data);
    const b64 = img?.inlineData?.data || img?.inline_data?.data;
    if (!b64) {
      out.failed.push({ target, error: "brak obrazu w odpowiedzi batcha" });
      continue;
    }
    const u = resp?.usageMetadata || resp?.usage_metadata || {};
    const cost = geminiResponseCost(u, { batch: true, model: rec.model });
    // Rodowód: kotwica z momentu złożenia batcha (stare rekordy bez pola → null);
    // target „anchor" sam jest kotwicą → bez rodowodu.
    await storeWorkshopResult({
      slug,
      target,
      buffer: Buffer.from(b64, "base64"),
      model: rec.model,
      cost,
      provider: "gemini-batch",
      ms: null,
      anchorImage: target === "anchor" ? null : rec.anchorImage ?? null,
    });
    done.add(target);
    out.applied = done.size;
    out.cost += cost;
    if (!markIngested(slug, rec.id, done, out.cost)) break;
  }
  return out;
}

export async function checkGemini(slug: string, rec: BatchRecord): Promise<void> {
  const apiKey = getGeminiKey(loadConfig());
  if (!apiKey) return;
  const res = await fetch(`${GEMINI_PROVIDER.baseURL}/v1beta/${rec.remoteId}`, {
    headers: { "x-goog-api-key": apiKey },
    signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Gemini batches/get ${res.status}`);
  const op: any = await res.json();
  const state = String(op?.metadata?.state || op?.state || "");
  if (state.endsWith("SUCCEEDED")) {
    const r = await ingestGemini(slug, rec, op);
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
        `[roleplay] workshop batch ${slug}/${rec.id}: Gemini done, ${r.applied} min, $${r.cost.toFixed(4)}`,
      );
    }
  } else if (/FAILED|CANCELLED|EXPIRED/.test(state)) {
    patchBatch(
      slug,
      rec.id,
      {
        status: state.endsWith("CANCELLED") ? "cancelled" : "error",
        error: String(op?.error?.message || state),
        completedAt: Date.now(),
        ingest: undefined,
      },
      { onlyActive: true },
    );
  }
  // PENDING/RUNNING → czekamy dalej.
}
