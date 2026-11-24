import { createHash, randomUUID } from "node:crypto";
import {
  GEMINI_PROVIDER,
  OPENAI_PROVIDER,
  getGeminiKey,
  getOpenaiKey,
  loadConfig,
} from "./config.js";
import {
  anchorPromptOpts,
  geminiModelIdOf,
  readAnchorBuffer,
  readBodyBaseBuffer,
  readParentTokenBuffer,
  readWorkshopProject,
  storeWorkshopResult,
  updateWorkshopBatches,
  workshopRefsFor,
  type WorkshopAnchorQuality,
  type WorkshopBatchRecord,
  type WorkshopModel,
  type WorkshopProject,
  type WorkshopRef,
} from "./workshop.js";
import {
  BODY_ROOT_ID,
  isAnchorViewTarget,
  isBodyTarget,
  isCustomBodyTarget,
  isDerivedBodyTarget,
  isDerivedTokenTarget,
  isExtraTarget,
  isStripTarget,
  isVttTokenTarget,
  workshopAnchorFromReferencePrompt,
  workshopAnchorPrompt,
  workshopAnchorViewOf,
  workshopAnchorViewPrompt,
  workshopBodyCustomPrompt,
  workshopBodyDerivedPrompt,
  workshopBodyPoseOf,
  workshopBodyPrompt,
  workshopExpressionOf,
  workshopExpressionPrompt,
  workshopStripPrompt,
  workshopVttTokenDerivedPrompt,
  workshopVttTokenOf,
  workshopVttTokenPrompt,
  workshopVttTokenTopdownPrompt,
  type WorkshopRefSpec,
} from "./workshopCatalog.js";
import { imageMimeOf } from "./imageGen.js";

/** Prompt frontu w batchu — wg REALNYCH buforów referencji (spójnie z sync:
 *  metadana referencji bez pliku nie może dać promptu „Using the reference
 *  image…" bez wysłanego obrazu; polerka #3). Lista refów = ta sama, z której
 *  składamy obrazy linii (workshopRefsFor). */
function anchorBatchPrompt(project: WorkshopProject, refs: WorkshopRef[]): string {
  const character = project.character.trim();
  const style = project.style.trim();
  const opts = anchorPromptOpts(project);
  return refs.length
    ? workshopAnchorFromReferencePrompt(character, style, opts, refs)
    : workshopAnchorPrompt(character, style, opts);
}

/**
 * Prompt jednej linii batcha dla targetu NIE-frontowego (ujęcie 3/4/profil,
 * mina, sylwetka body_* albo extras: token VTT / pasek VS) — jedno źródło doboru
 * promptu dla obu providerów. Front („anchor") ma własną logikę (referencja/opis)
 * w submit*. `refs` = DOKŁADNIE ta lista, z której powstają obrazy tej linii
 * (nazwy „refN" muszą numerować realnie wysłane obrazy — patrz kontrakt w
 * workshopCatalog.ts); prompty extras mają jedną referencję i nie używają nazw.
 */
function workshopBatchPromptOf(
  project: WorkshopProject,
  target: string,
  refs: WorkshopRefSpec[],
): string {
  if (isAnchorViewTarget(target)) {
    const view = workshopAnchorViewOf(target);
    if (!view) throw new Error(`Nieznane ujęcie kotwicy: ${target}`);
    return workshopAnchorViewPrompt(view.clause, refs);
  }
  if (isBodyTarget(target)) {
    // Poza custom: pochodna z gotowej Stojącej jak pozy presetowe, ale poza pochodzi
    // z tekstu usera (i opcjonalnie z obrazka-referencji pozy), nie z katalogu — więc
    // NIE ma wpisu w workshopBodyPoseOf. Rozstrzygamy ją PRZED lookupem pozy.
    if (isCustomBodyTarget(target)) {
      const cp = project.customPoses?.find((p) => p.id === target);
      if (!cp) throw new Error(`Nieznana poza custom: ${target}`);
      // hasPoseRef z FAKTYCZNIE dołączonych refów (poseRef znika, gdy plik pozy
      // przepadł) — spójnie z sync generateWorkshopImage.
      return workshopBodyCustomPrompt(
        cp.prompt || "",
        refs.some((r) => r.role === "poseRef"),
        anchorPromptOpts(project),
        refs,
      );
    }
    const pose = workshopBodyPoseOf(target);
    if (!pose) throw new Error(`Nieznana poza sylwetki: ${target}`);
    // Poza pochodna z gotowej Stojącej (bez opisu/stylu — niesie je baza); korzeń
    // („Stojąca") rozciąga kotwicę do figury z opisem/stylem. Sync dyspozycjonuje tak samo.
    return target === BODY_ROOT_ID
      ? workshopBodyPrompt(
          pose.clause,
          project.bodyDescription?.trim() || "",
          project.style.trim(),
          anchorPromptOpts(project),
          refs,
        )
      : workshopBodyDerivedPrompt(pose.clause, anchorPromptOpts(project), refs);
  }
  const token = workshopVttTokenOf(target);
  if (token) {
    // Topdown („Od góry") PRZED testem korzenia: to też korzeń (parent: null), ale
    // z DEDYKOWANYM promptem — inaczej batch dawałby mu prompt frontalny (sync i
    // podgląd katalogu dyspozycjonują tak samo, workshop.ts/route).
    return token.topdown
      ? workshopVttTokenTopdownPrompt()
      : isDerivedTokenTarget(target)
        ? workshopVttTokenDerivedPrompt(token)
        : workshopVttTokenPrompt(token.clause);
  }
  if (isStripTarget(target)) return workshopStripPrompt();
  const expr = workshopExpressionOf(target);
  if (!expr) throw new Error(`Nieznany target batcha: ${target}`);
  return workshopExpressionPrompt(expr.clause, refs);
}

/**
 * KADR per target — batch niesie go PER LINIA u obu providerów (OpenAI: `size`
 * w body linii; Gemini: `generation_config` w linii .jsonl), więc extras jadą
 * batchem tak samo jak miny. Tokeny VTT = kwadrat (zapis przycina do okręgu),
 * pasek VS = poziomy 3:2 (zapis wycina pas 4:1), reszta = pion 2:3.
 */
function gptSizeOf(target: string): "1024x1024" | "1536x1024" | "1024x1536" {
  if (isVttTokenTarget(target)) return "1024x1024";
  if (isStripTarget(target)) return "1536x1024";
  return "1024x1536";
}
function nanoAspectOf(target: string): "1:1" | "3:2" | "2:3" {
  if (isVttTokenTarget(target)) return "1:1";
  if (isStripTarget(target)) return "3:2";
  return "2:3";
}

/**
 * Listy refów dla paczki ujęć/min/extras: lista zależy od RODZAJU targetu i
 * modelu (wszystkie 81 min ma identyczną listę, oba ujęcia też), więc budujemy
 * ją RAZ per rodzaj zamiast czytać te same pliki 81 razy. Rodzaje: „view"
 * (ujęcia), „expr" (miny), „extra" (token Zdrowy + pasek — z kotwicy) oraz
 * „derived:<id>" PER TARGET — tokeny pochodne mają KAŻDY INNEGO rodzica
 * (kaskada Zdrowy → Ranny → Ciężko ranny → Martwy), więc wspólny klucz rodzaju
 * podstawiłby jednemu stanowi referencję drugiego. Sylwetki: korzeń „Stojąca" =
 * „body" ([kotwica, charRef…, bodyRef…]); pozy presetowe pochodne = „body-derived"
 * ([Stojąca, kotwica, charRef…]) — WSZYSTKIE dzielą jednego rodzica (Stojącą),
 * więc jeden wspólny klucz, inaczej niż tokeny. Pozy CUSTOM: każda MOŻE nieść inny
 * obrazek-referencję pozy, więc NIE mogą dzielić klucza „body-derived" (zakłada
 * identyczne listy refów) — dostają klucz PER TARGET „body-custom:<id>". Wspólne
 * bufory (Stojąca, kotwica) i tak wgrywają się RAZ dzięki dedupowi po treści.
 */
type RefKind = string;
const refKindOf = (target: string): RefKind =>
  isBodyTarget(target)
    ? isCustomBodyTarget(target)
      ? `body-custom:${target}`
      : isDerivedBodyTarget(target)
        ? "body-derived"
        : "body"
    : isAnchorViewTarget(target)
      ? "view"
      : isDerivedTokenTarget(target)
        ? `derived:${target}`
        : isExtraTarget(target)
          ? "extra"
          : "expr";

function batchRefsByKind(
  project: WorkshopProject,
  targets: string[],
  model: WorkshopModel,
): Map<RefKind, WorkshopRef[]> {
  const out = new Map<RefKind, WorkshopRef[]>();
  for (const target of targets) {
    const kind = refKindOf(target);
    if (!out.has(kind)) out.set(kind, workshopRefsFor(project, target, model));
  }
  return out;
}

/**
 * STRAŻ JEDNORODNOŚCI PACZKI — wołana przez OBA providery (submitOpenAI/submitGemini),
 * bo oba opierają się na tym samym założeniu: „anchor" w paczce ⇒ paczka to SAM front.
 *
 * DLACZEGO RZUT, a nie emisja linii dla wszystkich targetów: mieszanka łamie RODOWÓD.
 * Rekord batcha ma JEDNO pole `anchorImage` i dla paczki z frontem jest ono null (front
 * dopiero powstaje), więc ujęcia/miny z tej samej paczki zapisałyby się bez rodowodu —
 * a i tak wyszłyby ze STAREJ kotwicy jako referencji (nowa nie istnieje w chwili
 * składania .jsonl). Wynik: obrazy referujące do kotwicy, której już nie ma, i bez
 * śladu, z której powstały. Do tego OpenAI wymaga JEDNEGO endpointu na batch, a front
 * bez referencji idzie na /v1/images/generations zamiast /v1/images/edits — mieszanka
 * bywa wprost niewysyłalna. Poprawnej semantyki tu NIE MA: „pełne pokrycie" wyprodukowałoby
 * ciche kłamstwo o rodowodzie zamiast cichej straty targetu. Jedyne uczciwe wyjście to
 * odmowa — trasa i tak każe zlecić front osobno, a ujęcia/miny (z jednym rodowodem) potem.
 *
 * Wcześniej ten warunek stał TYLKO w submitOpenAI: gemini na ["anchor","smile_1"] szło
 * gałęzią frontu i emitowało JEDNĄ linię („anchor"), a rekord twierdził, że objął oba —
 * „smile_1" znikał bez linii, bez błędu, bez wpisu w `failed` (ta sama klasa co usunięty
 * slice(0,4)). Straż jest wspólna, żeby providery nie mogły się znów rozjechać.
 */
function assertHomogeneousTargets(targets: string[]): void {
  if (targets.includes("anchor") && targets.length > 1) {
    throw new Error(
      "Nie łącz przodu (kotwicy) z ujęciami/minami w jednym batchu — trasa powinna to odrzucić.",
    );
  }
}

/** Klucz deduplikacji uploadu = TREŚĆ obrazu (ten sam plik bywa w listach obu
 *  rodzajów — np. kotwica jest ref1 i dla ujęć, i dla min; wgrywamy go RAZ). */
function refHash(ref: WorkshopRef): string {
  return createHash("sha1").update(ref.buffer).digest("hex");
}

/** Nazwa pliku uploadu — czysto diagnostyczna (provider wiąże obrazy po id/uri,
 *  nie po nazwie): rola + pozycja w liście refów. */
function refUploadName(ref: WorkshopRef, i: number, mime: string): string {
  const role = ref.role === "charRef" ? "character-ref" : ref.role;
  return `${role}-${i}.${mime === "image/webp" ? "webp" : "png"}`;
}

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

const UPLOAD_TIMEOUT_MS = 180_000;
/** Wynikowy .jsonl niesie base64 wszystkich obrazów (~3 MB × N) — hojny timeout. */
const DOWNLOAD_TIMEOUT_MS = 300_000;
const CHECK_EVERY_MS = 20_000;
/** „submitting" starsze niż to = przerwane restartem w trakcie wysyłki → błąd. */
const STALE_SUBMITTING_MS = 15 * 60 * 1000;

/**
 * Stawki batch OpenAI za 1M tokenów = DOKŁADNIE sync ÷ 2, z tego samego cennika
 * co generateGptImage — cytat z https://developers.openai.com/api/docs/pricing#image-generation
 * (pobrany 2026-07-15): text input **$2.50**, image input **$4**, image output
 * **$15**. Jedno źródło stawek dla sync i batch — bez tego koszt kotwicy (sync)
 * i min (batch) liczyłby się wg rozjechanych cenników (audyt).
 *
 * NIE „poprawiać" outputu z powrotem na $16/M (siedziało tu do 2026-07-15,
 * ~6,7% za dużo). WERYFIKACJA na zapisanym batchu „men" (men.json, 2026-07-14):
 * wszystkie 10/10 min wychodzi CO DO GROSZA jako 1536 image_tokens × $4/M +
 * 81–87 text_tokens × $2.50/M + 1372 tok. obrazu × $15/M — np. $0.0269340 przy
 * 84 tok. tekstu, a same koszty min różnią się skokami po $0.0000025 = dokładnie
 * jeden token tekstu. Po $16/M i bez rozbicia ta sama mina dawałaby $0.0284320 —
 * kwoty, której nie ma w ŻADNYM zapisanym rekordzie.
 */
const OPENAI_BATCH_TEXT_IN = 2.5 / 1e6;
const OPENAI_BATCH_IMAGE_IN = 4 / 1e6;
const OPENAI_BATCH_OUT = 15 / 1e6;
/**
 * Stawki Gemini Flash Lite Image za 1M tokenów (cennik ai.google.dev 2026-07-14,
 * zweryfikowany fetchem): input $0.25, output OBRAZ $30, output TEKST $1.50 —
 * batch = dokładnie ÷2. UWAGA: wyjście modelu miewa obok obrazu też tokeny
 * TEKSTOWE (candidatesTokensDetails) — liczone po stawce tekstowej, nie
 * obrazkowej (wcześniejszy błąd zawyżał koszt miny o ~$0.005).
 *
 * TARYFĘ wyznacza ENDPOINT (research 2026-07-14): batchGenerateContent = −50%
 * automatycznie; pole usageMetadata.serviceTier jest wyłącznie informacyjne i w
 * batchu ZAWSZE pokazuje SERVICE_TIER_STANDARD (enum zna tylko tiery interaktywne
 * standard/flex/priority — „batch" nie jest jego wartością). NIE wnioskować
 * taryfy z tego pola — caller mówi, którą drogą poszło żądanie.
 *
 * STAWKI PER MODEL (USD za 1M tokenów, cennik Google zweryfikowany dla input +
 * obraz-output; batch = dokładnie ÷2 standardu):
 *  - nano (Flash Lite): in $0.25, obraz $30, tekst $1.50;
 *  - flash (Flash):      in $0.50, obraz $60, tekst $3.00;
 *  - pro (Pro):          in $2.00, obraz $120, tekst $12.00.
 * outText dla flash/pro jest WYPROWADZONY (×2/×4 skala Lite) i przy generacji
 * obrazu pomijalny — tokeny tekstowe wyjścia są nieliczne. gpt nie idzie tą drogą.
 */
const GEMINI_RATES: Record<
  "nano" | "flash" | "pro",
  { standard: { in: number; outImage: number; outText: number }; batch: { in: number; outImage: number; outText: number } }
> = {
  nano: {
    standard: { in: 0.25 / 1e6, outImage: 30 / 1e6, outText: 1.5 / 1e6 },
    batch: { in: 0.125 / 1e6, outImage: 15 / 1e6, outText: 0.75 / 1e6 },
  },
  flash: {
    standard: { in: 0.5 / 1e6, outImage: 60 / 1e6, outText: 3.0 / 1e6 },
    batch: { in: 0.25 / 1e6, outImage: 30 / 1e6, outText: 1.5 / 1e6 },
  },
  pro: {
    standard: { in: 2.0 / 1e6, outImage: 120 / 1e6, outText: 12.0 / 1e6 },
    batch: { in: 1.0 / 1e6, outImage: 60 / 1e6, outText: 6.0 / 1e6 },
  },
};

/** Koszt jednej odpowiedzi Gemini z usageMetadata (rozbicie modalności; taryfę
 *  podaje caller — batch=true dla wyników z batchGenerateContent, model wybiera
 *  tabelę stawek). „gpt" nie ma stawek Gemini (nigdy tu nie trafia → fallback nano). */
export function geminiResponseCost(
  u: any,
  opts: { batch: boolean; model: WorkshopModel },
): number {
  const table = GEMINI_RATES[opts.model as "nano" | "flash" | "pro"] ?? GEMINI_RATES.nano;
  const rates = opts.batch ? table.batch : table.standard;
  const inTok = Number(u?.promptTokenCount ?? u?.prompt_token_count) || 0;
  const outTok = Number(u?.candidatesTokenCount ?? u?.candidates_token_count) || 0;
  const details = u?.candidatesTokensDetails ?? u?.candidates_tokens_details ?? [];
  const outImg = Array.isArray(details)
    ? details
        .filter((d: any) => d?.modality === "IMAGE")
        .reduce((s: number, d: any) => s + (Number(d?.tokenCount ?? d?.token_count) || 0), 0)
    : 0;
  const img = outImg || outTok; // brak rozbicia → potraktuj całość jak obraz (górna granica)
  const text = Math.max(0, outTok - img);
  return inTok * rates.in + img * rates.outImage + text * rates.outText;
}

function nowIso(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function readError(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return "(brak treści)";
  }
}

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
async function submitOpenAI(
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

interface IngestResult {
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
type BatchRecord = WorkshopBatchRecord & {
  ingest?: { targets: string[]; cost: number };
};

/**
 * Zapis postępu ingestu po każdym wgranym targecie. false = rekord na dysku
 * przestał być „pending" (user anulował albo projekt zniknął) → ingest przerywamy.
 */
function markIngested(slug: string, id: string, targets: Set<string>, cost: number): boolean {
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
async function submitGemini(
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

// ============================ WSPÓLNE ============================

/**
 * Złożenie batcha: rekord "submitting" → upload/utworzenie u providera →
 * "pending". Wysyłka biegnie w żądaniu HTTP (upload kotwicy ~2 MB + .jsonl KB —
 * pojedyncze sekundy); błąd wysyłki zapisuje się w rekordzie (widoczny w UI).
 */
export async function submitWorkshopBatch(args: {
  slug: string;
  targets: string[];
  model: WorkshopModel;
  /** Jakość przodu GPT w batchu (tylko paczka ["anchor"]); puste = high. */
  anchorQuality?: WorkshopAnchorQuality;
}): Promise<WorkshopBatchRecord> {
  const { slug, targets, model } = args;
  const project = readWorkshopProject(slug);
  if (!project) throw new Error(`Nie znaleziono projektu: ${slug}`);
  // Front sam w batchu nie potrzebuje kotwicy (dopiero ją tworzy); ujęcia/miny/
  // extras wymagają istniejącego frontu jako referencji, a tokeny POCHODNE —
  // dodatkowo gotowego tokenu POPRZEDNIEGO STANU (kaskada Zdrowy → Ranny →
  // Ciężko ranny → Martwy; bufor rodzica idzie do providera w chwili złożenia).
  // Sprawdzamy PRZED zapisem rekordu (readery rzucają czytelnym błędem). Bufory
  // referencji składa potem workshopRefsFor per target, w submitOpenAI/submitGemini.
  const isFront = targets.includes("anchor");
  if (!isFront) readAnchorBuffer(project);
  for (const t of targets) {
    if (isDerivedTokenTarget(t)) readParentTokenBuffer(project, t);
    // Poza pochodna wymaga GOTOWEJ Stojącej (jej bufor idzie jako bodyBase).
    if (isDerivedBodyTarget(t)) readBodyBaseBuffer(project, t);
  }
  const provider = model === "gpt" ? "openai" : "gemini";
  const rec: WorkshopBatchRecord = {
    id: randomUUID().slice(0, 8),
    provider,
    model,
    targets,
    status: "submitting",
    remoteId: null,
    error: null,
    createdAt: Date.now(),
    submittedAt: null,
    completedAt: null,
    lastCheckedAt: null,
    applied: 0,
    failed: [],
    cost: null,
    // Rodowód: kotwica z momentu złożenia batcha (jej bufor = referencja ujęć/min).
    // Batch samego frontu nie ma rodowodu (front dopiero powstaje) → null.
    anchorImage: isFront ? null : project.anchor?.image ?? null,
  };
  updateWorkshopBatches(slug, (b) => b.unshift(rec));
  let remoteId: string;
  try {
    remoteId =
      model === "gpt"
        ? await submitOpenAI(slug, targets, project, args.anchorQuality)
        : await submitGemini(slug, targets, project, model);
  } catch (e: any) {
    // Zapis błędu jest best-effort: projekt mógł w międzyczasie zniknąć (kasacja
    // w locie), a wtedy patchBatch rzuca i PRZYKRYŁBY prawdziwą przyczynę.
    try {
      patchBatch(
        slug,
        rec.id,
        { status: "error", error: String(e?.message ?? e) },
        { onlyActive: true },
      );
    } catch (e2: any) {
      console.warn(
        `[roleplay] workshop batch ${slug}/${rec.id}: nie zapisałem błędu wysyłki:`,
        e2?.message ?? e2,
      );
    }
    throw e;
  }
  // Wysyłka się udała → rekord MUSI dostać remoteId. Jeśli w locie zniknął (kasacja
  // projektu) albo został anulowany, zdalny batch dalej by się liczył i płacił —
  // ubijamy go od razu, skoro mamy świeży id.
  try {
    const saved = patchBatch(
      slug,
      rec.id,
      { status: "pending", remoteId, submittedAt: Date.now() },
      { onlyActive: true },
    );
    if (saved.status === "pending") return saved;
  } catch (e: any) {
    console.warn(
      `[roleplay] workshop batch ${slug}/${rec.id}: rekord zniknął w trakcie wysyłki:`,
      e?.message ?? e,
    );
  }
  await cancelRemoteBatch(provider, remoteId);
  throw new Error("Batch anulowany w trakcie wysyłki — zdalne zlecenie zostało wycofane.");
}

/**
 * Patch rekordu batcha ze STRAŻĄ statusu: `onlyActive` nakłada zmiany tylko, gdy
 * rekord NA DYSKU jest wciąż aktywny (submitting/pending). Bez tego anulowanie
 * w trakcie trwającego checku/wysyłki jest cofane — check trzyma stary obiekt
 * rekordu przez cały await i ślepo dopisuje „done" na anulowanym batchu.
 * Zwraca rekord z dysku PO operacji (przy pominięciu: niezmieniony).
 */
function patchBatch(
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

/** Batche z ingestem W TOKU (klucz slug:id) — throttling lastCheckedAt nie chroni
 *  przed nakładającym się ingestem (ingest 81 obrazów trwa dłużej niż 20 s okna),
 *  więc drugi GET wszedłby w równoległe pobieranie/zapisy tych samych wyników. */
const checking = new Set<string>();

/**
 * Sprawdzenie aktywnych batchy projektu (throttling CHECK_EVERY_MS per batch +
 * lock in-flight) — wołane z GET projektu BEZ await (fire-and-forget): ingest
 * potrafi mielić dziesiątki sekund, a polling ma dostawać świeży (stopniowo
 * dopełniany) projekt, nie wisieć. Błąd sieci przy sprawdzaniu NIE ubija batcha
 * (zostaje pending, spróbujemy ponownie).
 */
export async function checkWorkshopBatches(slug: string): Promise<void> {
  const project = readWorkshopProject(slug);
  if (!project?.batches?.length) return;
  const now = Date.now();
  for (const rec of project.batches as BatchRecord[]) {
    if (rec.status === "submitting") {
      if (now - rec.createdAt > STALE_SUBMITTING_MS) {
        patchBatch(
          slug,
          rec.id,
          {
            status: "error",
            error: "wysyłka przerwana (restart serwera w trakcie) — zleć batch ponownie",
          },
          { onlyActive: true },
        );
      }
      continue;
    }
    if (rec.status !== "pending" || !rec.remoteId) continue;
    if (rec.lastCheckedAt && now - rec.lastCheckedAt < CHECK_EVERY_MS) continue;
    const key = `${slug}:${rec.id}`;
    if (checking.has(key)) continue; // ingest tego batcha już biegnie
    checking.add(key);
    patchBatch(slug, rec.id, { lastCheckedAt: now }, { onlyActive: true });
    try {
      if (rec.provider === "openai") await checkOpenAI(slug, rec);
      else await checkGemini(slug, rec);
    } catch (e: any) {
      // Błąd sieci/odczytu — loguj i zostaw pending (kolejna próba za CHECK_EVERY_MS).
      console.warn(`[roleplay] workshop batch ${slug}/${rec.id}: check padł:`, e?.message ?? e);
    } finally {
      checking.delete(key);
    }
  }
}

async function checkOpenAI(slug: string, rec: BatchRecord): Promise<void> {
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

async function checkGemini(slug: string, rec: BatchRecord): Promise<void> {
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

/** Wycofanie zlecenia u providera (best-effort — brak klucza/błąd sieci tylko logujemy). */
async function cancelRemoteBatch(provider: "openai" | "gemini", remoteId: string): Promise<void> {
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

/** Anulowanie batcha u providera + oznaczenie rekordu (best-effort). */
export async function cancelWorkshopBatch(slug: string, id: string): Promise<WorkshopBatchRecord> {
  const project = readWorkshopProject(slug);
  const rec = project?.batches?.find((b) => b.id === id);
  if (!rec) throw new Error(`Nie znaleziono batcha ${id}`);
  if (rec.status !== "pending" && rec.status !== "submitting") return rec;
  if (rec.remoteId) await cancelRemoteBatch(rec.provider, rec.remoteId);
  // Straż statusu: check mógł w międzyczasie domknąć batch („done") — nie cofamy
  // go w „cancelled" (rekord z dysku wraca wtedy nietknięty).
  return patchBatch(
    slug,
    id,
    { status: "cancelled", completedAt: Date.now() },
    { onlyActive: true },
  );
}
