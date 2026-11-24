import { generateText, stepCountIs } from "ai";
import { eq } from "drizzle-orm";
import { db } from "../../../db/index.js";
import { rpPainterRuns, type RpPainterRunDetail } from "../../../db/schema.js";
import {
  API_PROVIDERS,
  PAINTER_DEFAULTS,
  buildProviderOptions,
  getApiKey,
  getFalKey,
  getRunwareKey,
  imageProviderOf,
  loadConfig,
  pinnedProviderOf,
  reasoningBudgetOf,
  type GenerationSettings,
} from "../config.js";
import { readFacesRegistry, resolveFacesScope, type FacesLocation } from "../faces.js";
import { makeChatClient } from "../client.js";
import { logUsage } from "../usage.js";
import { resolvePromptLanguage, type PromptLanguage } from "../i18n/language.js";
import { painterStrings } from "../i18n/painter.js";
import {
  PAINTER_KINDS,
  PAINTER_KIND_ORDER,
  type PainterKind,
} from "../painterKinds.js";
import type { Scope } from "../store.js";
import {
  modelWithLoras,
  normalizeGenParams,
  painterAgentProvider,
  painterFalModel,
  painterImageModel,
  painterImageProvider,
  painterModel,
  painterRunwareLoras,
  resolveRunwareCheckpoint,
  resolvedImageModel,
} from "./settings.js";
import { painterRunError, studioKey, studioRunByRegistry, studioRunning } from "./state.js";
import { clipPrompt } from "./text.js";
import { buildTools } from "./tools.js";
import type { PainterSettings, PresentCharacter } from "./types.js";

/**
 * Tryb studia: jednorazowa generacja stanu twarzy z panelu Twarzy (bez kontekstu
 * czatu i bez wpisów przypisań). Guard per rejestr (studioRunning). Fire-and-forget.
 */
export function runPainterStudio(args: {
  scope: Scope;
  characterRel: string;
  instruction: string;
  settings?: PainterSettings;
  /** Rodzaj generacji wybrany w panelu Malarza (pusty = agent wybiera z dozwolonych rodzajów). */
  kind?: PainterKind | null;
  /** Stany-źródła wskazane przez usera (references; pierwszy niesie tożsamość/look). */
  sources?: string[];
}): { started: boolean; reason?: string } {
  const loc = resolveFacesScope(args.scope, args.characterRel);
  // Klucz znamespace'owany userem — liczony RAZ (start i finally muszą użyć tego samego).
  const key = studioKey(loc.registryPath);
  if (studioRunning.has(key)) {
    return { started: false, reason: "studio już generuje" };
  }
  const settings = args.settings || {};
  const cfg = loadConfig();
  const provider = painterAgentProvider(settings);
  const apiKey = getApiKey(provider, cfg);
  if (!apiKey) return { started: false, reason: `brak klucza ${API_PROVIDERS[provider].label}` };

  const lang = resolvePromptLanguage(settings.promptLanguage);
  const startedAt = Date.now();
  studioRunning.add(key);
  const kind = args.kind ?? null;
  const sources = Array.isArray(args.sources) ? args.sources : [];
  void (async () => {
    try {
      await runStudio(loc, key, args.instruction, settings, apiKey, lang, startedAt, kind, sources);
    } catch (e) {
      console.error("[roleplay] painter studio error", e);
    } finally {
      studioRunning.delete(key);
    }
  })();
  return { started: true };
}

async function runStudio(
  loc: FacesLocation,
  /** Znamespace'owany userem klucz mapy studia (`${userId}:${registryPath}`). */
  key: string,
  instruction: string,
  settings: PainterSettings,
  apiKey: string,
  lang: PromptLanguage,
  startedAt: number,
  /** Rodzaj wybrany w panelu (null = agent wybiera z dozwolonych). */
  kind: PainterKind | null,
  /** Stany-źródła wskazane przez usera (references). */
  sources: string[],
): Promise<void> {
  const t = painterStrings(lang);
  const cfg: GenerationSettings = settings.painter || {};
  const model = painterModel(settings);
  // Provider agenta-decydenta (klucz przekazany z runPainterStudio należy do tego providera).
  const provider = painterAgentProvider(settings);
  const imageModel = painterImageModel(settings);
  const imageProvider = painterImageProvider(settings);
  const falModel = painterFalModel(settings);
  const cfgForKeys = loadConfig();
  const falKey = getFalKey(cfgForKeys) || "";
  const runwareKey = getRunwareKey(cfgForKeys) || "";
  // Klucz OpenRouter do OBRAZOW (Nano) - niezalezny od providera decydenta (bywa NanoGPT).
  const openrouterImageKey = getApiKey("openrouter", cfgForKeys) || "";
  const runwareLoras = imageProvider === "runware" ? painterRunwareLoras(settings) : [];
  const telemetry = { startedAt, detail: [] as RpPainterRunDetail[], imageCost: 0, lastError: "", imageError: "" };
  // Stempluj REALNIE rozwiązany model obrazkowy providera (nie zawsze gemini) + LoRA (runware).
  const runImageModel = modelWithLoras(resolvedImageModel(settings), runwareLoras);
  const run = db
    .insert(rpPainterRuns)
    .values({ chatId: null, messageId: null, startedAt, agentModel: model, imageModel: runImageModel, status: "running" })
    .returning({ id: rpPainterRuns.id })
    .get();
  studioRunByRegistry.set(key, run.id);

  // Nazwa + drzewo stanów istniejącej postaci (materiał do kompozycji).
  const reg = readFacesRegistry(loc.scope, loc.charRel);
  const name = reg?.name || loc.charRel.replace(/^characters\//, "").replace(/\.faces\.md$/, "");
  const ch: PresentCharacter = { path: loc.charRel, name, loc, states: reg?.states || [] };
  const charByPath = new Map([[loc.charRel, ch]]);

  const tree = ch.states.length
    ? ch.states
        .slice()
        .sort((a, b) => a.path.localeCompare(b.path))
        .map((s) => t.stateLine({ path: s.path, level: s.level, prompt: clipPrompt(s.prompt) }))
        .join("\n")
    : t.noStates;
  // Zadanie + (opcjonalnie) notka o wybranym rodzaju i wskazanych źródłach — doklejane w nowych
  // liniach, żeby agent wywołał generate_face z DOKŁADNIE tym kind/źródłami. Nota niesie też
  // ROZWIĄZANY provider rodzaju: od niego zależy reguła tożsamości (Nano/fal = referencja niesie
  // tożsamość, zero tagów wyglądu; Runware = model tagowy, tagi z promptu źródła).
  const kindProvider = (k: PainterKind): string => {
    const spec = PAINTER_KINDS[k];
    const cfgK = (settings.painterKinds || {})[k] || {};
    return k === "face"
      ? painterImageProvider(settings)
      : imageProviderOf(cfgK.provider ?? spec.provider);
  };
  const kindNote = kind
    ? `\n${t.studioKindNote({ label: PAINTER_KINDS[kind].label, kind, root: PAINTER_KINDS[kind].rootPrefix, provider: kindProvider(kind) })}`
    : "";
  const sourcesNote = sources.length ? `\n${t.studioSourcesNote(sources.join(", "))}` : "";
  // Jawny status NSFW: bramka i tak siedzi w narzędziu (errNsfwRequired), ale decydent (hy3)
  // bez tej informacji ZAKŁADAŁ „NSFW niewłączone" i odmawiał body_explicit zanim dotknął
  // narzędzia (runy #240/242/243 — odmowa wprost albo cicho w reasoningu, pusty przebieg).
  const nsfwNote = settings.painterNsfw === true ? t.nsfwEnabledNote : t.nsfwDisabledNote;
  const prompt = `${t.characterHeader({ name: ch.name, path: ch.path })}\n${t.stateTreeHeader}\n${tree}\n\n${nsfwNote}\n\n${t.studioTask(
    instruction,
  )}${kindNote}${sourcesNote}`;

  const jailbreak = (settings.jailbreak || "").trim();
  // Przewodnik po rodzajach (kindsGuide) w systemie studia — studio umie wszystkie rodzaje.
  const baseSystem = `${t.studioSystem}\n\n${t.kindsGuide}`;
  const system = jailbreak ? `${baseSystem}\n\n${jailbreak}` : baseSystem;

  // Studio nie ma wiadomości czatu — chatId/messageId nieistotne (studio: bez wpisów).
  const tools = buildTools({
    chatId: 0,
    messageId: 0,
    imageModel,
    apiKey,
    openrouterImageKey,
    imageProvider,
    falModel,
    falKey,
    resolveRunware: (target) => resolveRunwareCheckpoint(settings, target),
    runwareKey,
    runwareLoras,
    nsfw: settings.painterNsfw === true,
    charByPath,
    lang,
    // Wybrany rodzaj → tylko on; brak wyboru → agent może użyć każdego rodzaju.
    allowedKinds: kind ? [kind] : [...PAINTER_KIND_ORDER],
    kindsCfg: settings.painterKinds || {},
    genParams: normalizeGenParams(settings),
    studio: true,
    style: settings.painterStyle,
    telemetry,
  });
  const chatClient = makeChatClient(provider, apiKey, "Page Roleplay Painter");
  const reasoningBudget = reasoningBudgetOf(model, cfg.reasoningMaxTokens, cfg.reasoningEffort);

  try {
    const genParamsCall = {
      model: chatClient.chatModel(model),
      system,
      prompt,
      tools,
      stopWhen: [stepCountIs(4)],
      temperature: cfg.temperature ?? PAINTER_DEFAULTS.temperature,
      topP: cfg.topP ?? PAINTER_DEFAULTS.topP,
      maxOutputTokens: (cfg.maxOutputTokens ?? PAINTER_DEFAULTS.maxOutputTokens) + reasoningBudget,
      providerOptions: buildProviderOptions(
        cfg.providerRouting,
        provider,
        cfg.reasoningEffort,
        reasoningBudget,
      ),
    };
    let result = await generateText(genParamsCall);
    // hy3 potrafi skończyć bez ANI JEDNEGO tool-calla i bez tekstu (odmowa/deliberacja
    // zjedzona w reasoningu albo ucięta limitem) — jedna tania powtórka jak w przebiegu
    // czatowym, zamiast cichego pustego runu (runy #242/243).
    if (!telemetry.detail.length && !result.text?.trim()) {
      console.log(`[roleplay] malarz studio: zero akcji w przebiegu #${run.id} (finishReason=${result.finishReason}) — ponawiam raz`);
      result = await generateText(genParamsCall);
    }
    // Koszt agenta-decydenta studia (LLM) — wcześniej NIE był logowany. chatId=null,
    // atrybucja przez userId; koszt spływa z opóźnieniem i douzupełnia agentCost przebiegu.
    void logUsage({
      chatId: null,
      source: "painter",
      apiProvider: provider,
      model,
      fallbackProvider: pinnedProviderOf(cfg.providerRouting),
      apiKey,
      event: result,
    }).then((cost) => {
      if (cost != null) {
        db.update(rpPainterRuns).set({ agentCost: cost }).where(eq(rpPainterRuns.id, run.id)).run();
      }
    });
    db.update(rpPainterRuns)
      .set({
        finishedAt: Date.now(),
        status: "done",
        detail: telemetry.detail,
        imageCost: telemetry.imageCost,
        // Awaria obrazu (402/HTTP) ma priorytet — „obrazek nie przyszedł"; inaczej
        // pusty przebieg pokazuje ostatni powód odmowy tooli (diagnostyka; finishReason
        // odróżnia cichą odmowę w reasoningu od ucięcia limitem tokenów).
        error: painterRunError(telemetry, result.text, result.finishReason),
      })
      .where(eq(rpPainterRuns.id, run.id))
      .run();
  } catch (e: any) {
    db.update(rpPainterRuns)
      .set({
        finishedAt: Date.now(),
        status: "error",
        error: String(e?.message ?? e),
        detail: telemetry.detail,
      })
      .where(eq(rpPainterRuns.id, run.id))
      .run();
    throw e;
  }
}
