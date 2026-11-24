import { generateText, stepCountIs } from "ai";
import { eq } from "drizzle-orm";
import { db } from "../../../db/index.js";
import { rpChats, rpPainterRuns, type RpPainterRunDetail } from "../../../db/schema.js";
import {
  API_PROVIDERS,
  PAINTER_DEFAULTS,
  buildProviderOptions,
  getApiKey,
  getFalKey,
  getRunwareKey,
  loadConfig,
  pinnedProviderOf,
  reasoningBudgetOf,
  type GenerationSettings,
} from "../config.js";
import { loadActiveMessages } from "../messages.js";
import { scopeOf, worldOfChat } from "../worlds.js";
import { readFile, type Scope } from "../store.js";
import { readFacesRegistry, resolveFacesScope } from "../faces.js";
import { makeChatClient } from "../client.js";
import { logUsage } from "../usage.js";
import { resolvePromptLanguage, type PromptLanguage } from "../i18n/language.js";
import { painterStrings } from "../i18n/painter.js";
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
import { painterRunError, recentFacesFor, runningChats } from "./state.js";
import { appearanceExcerpt, clip, clipPrompt } from "./text.js";
import { buildTools } from "./tools.js";
import type { PainterSettings, PresentCharacter } from "./types.js";

/** Obecne w scenie postacie (nie-pending); bez rejestru → kandydatki na bootstrap od zera. */
function collectPresentCharacters(chatId: number): { scope: Scope; chars: PresentCharacter[] } | null {
  const chat = db.select().from(rpChats).where(eq(rpChats.id, chatId)).get();
  if (!chat) return null;
  let scope: Scope;
  try {
    scope = scopeOf(worldOfChat(chat));
  } catch {
    return null;
  }
  const s = (chat.settings || {}) as {
    activeCharacterPaths?: string[];
    pendingIntros?: { path: string }[];
  };
  const pending = new Set((s.pendingIntros || []).map((p) => p.path));
  const chars: PresentCharacter[] = [];
  for (const p of s.activeCharacterPaths || []) {
    if (!p.startsWith("characters/") || pending.has(p)) continue;
    let f;
    try {
      f = readFile(scope, p);
    } catch {
      f = null;
    }
    if (!f) continue;
    const loc = resolveFacesScope(scope, p);
    const reg = readFacesRegistry(loc.scope, loc.charRel);
    const states = reg?.states || [];
    // Bez korzenia base: postać zostaje — agent wygeneruje base OD ZERA z opisu
    // wyglądu z karty (fragment ciała karty jako materiał do promptu).
    const card = states.some((st) => st.level === 0) ? undefined : appearanceExcerpt(f.body || "");
    chars.push({ path: p, name: f.name, loc, states, card });
  }
  return { scope, chars };
}

/**
 * Uruchamia malarza po odpowiedzi agenta (w tle). Dla każdej obecnej postaci
 * przypisuje stan twarzy do najnowszej wiadomości asystenta (lub generuje nowy).
 */
export async function maybeRunPainter(
  chatId: number,
  settings: PainterSettings,
  opts: { force?: boolean; messageId?: number } = {},
): Promise<{ started: boolean; reason?: string }> {
  // startedAt = „od kiedy mamy najnowszą wiadomość" (moment startu maybeRunPainter).
  const startedAt = Date.now();
  if (!opts.force && settings.painterEnabled === false) {
    return { started: false, reason: "malarz wyłączony" };
  }
  if (runningChats.has(chatId)) return { started: false, reason: "malarz już pracuje" };

  // Agent-decydent malarza (model tekstowy hy3) działa na WYBRANYM providerze (domyślnie
  // OpenRouter) — stąd wymóg jego klucza do startu. Sama GENERACJA OBRAZÓW idzie na osobny
  // provider (runware/fal/openrouter), z własnym kluczem (patrz buildTools / generateFaceImage).
  const cfg = loadConfig();
  const provider = painterAgentProvider(settings);
  const apiKey = getApiKey(provider, cfg);
  if (!apiKey) {
    return { started: false, reason: `brak klucza ${API_PROVIDERS[provider].label}` };
  }

  // Cel: przekazana wiadomość albo najnowsza aktywna odpowiedź asystenta.
  let targetId = opts.messageId;
  if (targetId == null) {
    const msgs = loadActiveMessages(chatId);
    const lastAssistant = [...msgs].reverse().find((m) => m.role === "assistant");
    if (!lastAssistant) return { started: false, reason: "brak odpowiedzi narratora" };
    targetId = lastAssistant.id;
  }

  const collected = collectPresentCharacters(chatId);
  if (!collected || !collected.chars.length) {
    return { started: false, reason: "brak obecnych postaci" };
  }

  const lang = resolvePromptLanguage(settings.promptLanguage);
  const context = Math.max(2, settings.painterContext ?? PAINTER_DEFAULTS.context);

  runningChats.add(chatId);
  void (async () => {
    try {
      await runPainter(chatId, targetId!, settings, apiKey, collected.chars, context, lang, startedAt);
    } catch (e) {
      console.error("[roleplay] painter error", e);
    } finally {
      runningChats.delete(chatId);
    }
  })();
  return { started: true };
}

async function runPainter(
  chatId: number,
  messageId: number,
  settings: PainterSettings,
  apiKey: string,
  chars: PresentCharacter[],
  context: number,
  lang: PromptLanguage,
  startedAt: number,
): Promise<void> {
  const t = painterStrings(lang);
  const cfg: GenerationSettings = settings.painter || {};
  const model = painterModel(settings);
  // Provider agenta-decydenta (klucz przekazany z maybeRunPainter należy do tego providera).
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
  const charByPath = new Map(chars.map((c) => [c.path, c]));

  // Telemetria przebiegu: wiersz status=running na starcie, detail rośnie w toolach.
  const telemetry = { startedAt, detail: [] as RpPainterRunDetail[], imageCost: 0, lastError: "", imageError: "" };
  // Stempluj REALNIE rozwiązany model obrazkowy providera (nie zawsze gemini) + LoRA (runware).
  const runImageModel = modelWithLoras(resolvedImageModel(settings), runwareLoras);
  const run = db
    .insert(rpPainterRuns)
    .values({ chatId, messageId, startedAt, agentModel: model, imageModel: runImageModel, status: "running" })
    .returning({ id: rpPainterRuns.id })
    .get();

  // Blok postaci: pełne drzewo stanów (ścieżka + zapisany prompt) + ostatnie 2 przypisania.
  const charBlocks = chars.map((ch) => {
    const tree = ch.states.length
      ? ch.states
          .slice()
          .sort((a, b) => a.path.localeCompare(b.path))
          .map((s) => t.stateLine({ path: s.path, level: s.level, prompt: clipPrompt(s.prompt) }))
          .join("\n")
      : t.noStates;
    const recent = recentFacesFor(chatId, ch.path, 2)
      .reverse()
      .map((r) => r.state)
      .join(", ");
    const recentLine = recent ? t.recentAssignments(recent) : t.noAssignments;
    // Postać bez bazy: fragment karty (wygląd) + jawna instrukcja bootstrapu.
    const cardBlock = ch.card ? `\n${t.bootstrapNote}\n${t.cardExcerpt(ch.card)}` : "";
    return `${t.characterHeader({ name: ch.name, path: ch.path })}\n${t.stateTreeHeader}\n${tree}\n${recentLine}${cardBlock}`;
  });

  const msgs = loadActiveMessages(chatId).slice(-context);
  const transcript = msgs
    .map((m) => `${m.role === "user" ? t.player : t.narrator}: ${clip(m.content || "") || t.noText}`)
    .join("\n\n");

  // Jawny status NSFW także w przebiegu czatowym (twarze) — bez niego decydent bywa
  // nadgorliwy przy stanach sugestywnych („no indication NSFW is enabled" → cicha odmowa).
  const nsfwNote = settings.painterNsfw === true ? t.nsfwEnabledNote : t.nsfwDisabledNote;
  const prompt = `${t.charactersHeader}\n\n${charBlocks.join("\n\n")}\n\n${nsfwNote}\n\n${t.transcriptHeader(
    msgs.length,
  )} ${t.latestNote}\n\n${transcript}`;

  const jailbreak = (settings.jailbreak || "").trim();
  const system = jailbreak ? `${t.system}\n\n${jailbreak}` : t.system;

  const tools = buildTools({
    chatId,
    messageId,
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
    // Czatowy malarz NIE generuje sylwetek/sheetów — tylko portrety twarzy (rodzaj face).
    allowedKinds: ["face"],
    kindsCfg: settings.painterKinds || {},
    genParams: normalizeGenParams(settings),
    style: settings.painterStyle,
    telemetry,
  });
  const chatClient = makeChatClient(provider, apiKey, "Page Roleplay Painter");
  const reasoningBudget = reasoningBudgetOf(model, cfg.reasoningMaxTokens, cfg.reasoningEffort);

  try {
    const genParams = {
      model: chatClient.chatModel(model),
      system,
      prompt,
      tools,
      // ~2 kroki na postać (use_face/generate_face + zapas na poprawkę) + bufor.
      stopWhen: [stepCountIs(2 * chars.length + 2)],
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
    let result = await generateText(genParams);
    // hy3 potrafi (rzadko) skończyć bez ANI JEDNEGO tool-calla — jedna tania powtórka
    // zamiast cichego braku portretu.
    if (!telemetry.detail.length) {
      console.log(`[roleplay] malarz: zero akcji w przebiegu #${run.id} — ponawiam raz`);
      result = await generateText(genParams);
    }

    // Koszt agenta spływa z opóźnieniem (generation stats) — douzupełniamy wiersz
    // przebiegu po fakcie; panel malarza polluje, więc koszt „doskoczy".
    void logUsage({
      chatId,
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
