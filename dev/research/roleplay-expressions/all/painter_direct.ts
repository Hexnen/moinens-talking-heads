import { eq } from "drizzle-orm";
import { db } from "../../../db/index.js";
import { rpPainterRuns, type RpPainterRunDetail } from "../../../db/schema.js";
import {
  getApiKey,
  getFalKey,
  getRunwareKey,
  loadConfig,
  type SubjectType,
} from "../config.js";
import {
  addFaceState,
  findState,
  readFaceImage,
  readFacesRegistry,
  resolveFacesScope,
} from "../faces.js";
import {
  PAINTER_KINDS,
  isRootOfKind,
  kindOfStatePath,
  type PainterKind,
} from "../painterKinds.js";
import { generateFaceImage } from "../imageGen.js";
import { logImageUsage } from "../usage.js";
import type { Scope } from "../store.js";
import {
  modelWithLoras,
  normalizeGenParams,
  painterFalModel,
  painterImageModel,
  painterImageProvider,
  painterRunwareLoras,
  resolveRunwareCheckpoint,
} from "./settings.js";
import { composeGenerationPlan } from "./plan.js";
import { studioKey, studioRunByRegistry, studioRunning } from "./state.js";
import { REROLL_BUSY, nextVariantPath } from "./reroll.js";
import type { PainterSettings } from "./types.js";

// =================== TRYB BEZPOŚREDNI (bez agenta-decydenta) ===================

/**
 * Generacja stanu WPROST z parametrów usera — bez agenta-decydenta (zero kosztu LLM
 * i zero jego odmów: hy3 potrafi odmówić instrukcji NSFW zanim dotknie narzędzia,
 * runy #259–261). User podaje stan/rodzaj/podmiot/prompt/źródła sam; backend składa
 * plan przez composeGenerationPlan (te same scaffoldy stylu/negatywy/CFG co agent)
 * i woła generateFaceImage. Bramki STRUKTURALNE i BEZPIECZEŃSTWA (rodzaj↔korzeń,
 * głębokość, istniejący stan, NSFW-gate, twardy SFW dziecka) zostają; miękkie guardy
 * dyscyplinujące agenta (limity długości promptu, zakaz sekwencji/imion) NIE obowiązują
 * — w tym trybie prompt jest świadomą decyzją usera. Fire-and-forget, guard studioRunning.
 */
export function directGenerateFaceState(args: {
  scope: Scope;
  characterRel: string;
  /** Docelowa ścieżka stanu (korzeń rodzaju albo potomek istniejącego drzewa). */
  state: string;
  kind: PainterKind;
  subjectType: SubjectType;
  /** Rdzeń treści promptu (EN; dla Runware tagi danbooru) — scaffold dokłada plan. */
  prompt: string;
  /** Stany-źródła (referencje img2img); puste = generacja od zera (tylko korzeń). */
  sources?: string[];
  settings?: PainterSettings;
  /** Nazwa postaci do nagłówka rejestru (gdy powstaje od zera). */
  characterName?: string;
}): { started: boolean; reason?: string } {
  const loc = resolveFacesScope(args.scope, args.characterRel);
  // Klucz znamespace'owany userem — liczony RAZ (start i finally muszą użyć tego samego).
  const key = studioKey(loc.registryPath);
  if (studioRunning.has(key)) return { started: false, reason: REROLL_BUSY };

  const state = String(args.state).replace(/^\/+|\/+$/g, "");
  const prompt = args.prompt.trim();
  if (!state || !prompt) return { started: false, reason: "wymagane: stan i prompt" };
  const kind = args.kind;
  const spec = PAINTER_KINDS[kind];
  // Korzeń ścieżki stanu MUSI należeć do rodzaju (base*→face, body*→body…) — jak w generate_face.
  if (kindOfStatePath(state) !== kind) {
    return {
      started: false,
      reason: `stan „${state}" nie należy do rodzaju ${kind} (korzeń: ${spec.rootPrefix})`,
    };
  }
  const isRootTarget = isRootOfKind(state, kind);
  if (state.split("/").length > 3) {
    return { started: false, reason: "drzewo stanów ma maks. 3 poziomy" };
  }

  const reg = readFacesRegistry(loc.scope, loc.charRel);
  // Zajęta nazwa → wolny wariant-rodzeństwo (_v2/_v3…), jak w rerollu. Kolejne „Maluj"
  // w to samo pole ma dawać NOWY nod, nie błąd (user klikał 4× w „explicit" — joby #3–6).
  const targetState = reg && findState(reg, state) ? nextVariantPath(reg, state) : state;

  const sources = (args.sources ?? [])
    .map((s) => String(s).replace(/^\/+|\/+$/g, ""))
    .filter(Boolean)
    .slice(0, 3);
  // Puste źródła = generacja OD ZERA — wyłącznie dla korzenia rodzaju (jak w generate_face).
  if (!sources.length && !isRootTarget) {
    return { started: false, reason: `stan potomny „${state}" wymaga źródeł (referencji)` };
  }
  if (sources.length && !reg) {
    return { started: false, reason: "brak rejestru twarzy — najpierw wygeneruj korzeń" };
  }
  const refs: Buffer[] = [];
  for (const src of sources) {
    const st = findState(reg!, src);
    if (!st) return { started: false, reason: `źródło „${src}" nie istnieje w rejestrze` };
    if (st.level > 2) {
      return { started: false, reason: `źródło „${src}" jest za głębokie (poziom ${st.level})` };
    }
    try {
      refs.push(readFaceImage(st.image));
    } catch {
      return { started: false, reason: `nie udało się wczytać obrazka źródła „${src}"` };
    }
  }
  const hasRefs = refs.length > 0;

  const settings = args.settings || {};
  const subjectType = args.subjectType;
  const nsfw = settings.painterNsfw === true;
  // NSFW-gate rodzaju: explicit tylko przy włączonym NSFW i NIGDY dla dziecka (twardy SFW).
  if (spec.requiresNsfw) {
    if (subjectType === "child") return { started: false, reason: "akt (explicit) dla dziecka jest zablokowany" };
    if (!nsfw) return { started: false, reason: "ten rodzaj wymaga włączonego NSFW" };
  }

  // Plan generacji jak w generate_face — ale seed usera HONOROWANY (w rerollu losowy).
  const imageProvider = painterImageProvider(settings);
  const genParams = normalizeGenParams(settings);
  const plan = composeGenerationPlan({
    kind,
    spec,
    subjectType,
    isRootTarget,
    hasRefs,
    state: targetState,
    prompt,
    imageProvider,
    imageModel: painterImageModel(settings),
    falModel: painterFalModel(settings),
    resolveRunware: (target) => resolveRunwareCheckpoint(settings, target),
    kindsCfg: settings.painterKinds || {},
    nsfw,
    genParams,
    style: settings.painterStyle,
    runwareLoras: imageProvider === "runware" ? painterRunwareLoras(settings) : [],
  });

  // Klucz API providera obrazów (fal bez referencji plan degraduje na openrouter sam).
  const cfg = loadConfig();
  const genKey =
    plan.provider === "runware"
      ? getRunwareKey(cfg)
      : plan.provider === "fal"
        ? getFalKey(cfg)
        : getApiKey("openrouter", cfg);
  if (!genKey) return { started: false, reason: `brak klucza providera obrazów (${plan.provider})` };

  const logModel = modelWithLoras(plan.model, plan.loras);
  const effNsfw = plan.effNsfw;
  const characterName =
    args.characterName ||
    reg?.name ||
    loc.charRel.replace(/^characters\//, "").replace(/\.faces\.md$/, "");

  console.log(
    `[roleplay] malarz direct ${characterName}: kind=${kind} subjectType=${subjectType} nsfw=${nsfw}→effNsfw=${effNsfw} state=${targetState}${targetState !== state ? ` (wariant zajętego „${state}")` : ""} sources=[${sources.join(", ")}] provider=${plan.provider} model=${logModel}`,
  );

  const startedAt = Date.now();
  studioRunning.add(key);
  void (async () => {
    // Wiersz telemetrii przebiegu (agentModel „(direct)", chatId/messageId null — atrybucja userId).
    const run = db
      .insert(rpPainterRuns)
      .values({ chatId: null, messageId: null, startedAt, agentModel: "(direct)", imageModel: logModel, status: "running" })
      .returning({ id: rpPainterRuns.id })
      .get();
    studioRunByRegistry.set(key, run.id);
    try {
      const imgStart = Date.now();
      const img = await generateFaceImage({
        provider: plan.provider,
        apiKey: genKey,
        model: plan.model,
        prompt: plan.finalPrompt,
        references: refs,
        nsfw: plan.provider === "openrouter" ? false : effNsfw,
        loras: plan.loras,
        cfgScale: plan.cfgScale,
        negativeAdd: plan.negativeAdd,
        strength: plan.strength,
        steps: genParams.steps,
        // Seed z panelu (jeśli ustawiony) — tryb bezpośredni ma być w pełni sterowalny.
        seed: genParams.seed,
        width: plan.width,
        height: plan.height,
        aspectRatio: plan.aspectRatio,
      });
      const imageMs = Date.now() - imgStart;
      // Loguj REALNY provider + model (z LoRA) — chatId=null (studio/direct), atrybucja przez userId.
      logImageUsage({ chatId: null, model: logModel, cost: img.cost, provider: plan.provider });
      const added = addFaceState({
        scope: loc.scope,
        charRel: loc.charRel,
        statePath: targetState,
        imageBuffer: img.buffer,
        prompt,
        sources,
        characterName,
        provider: plan.provider,
        model: logModel,
        subjectType,
      });
      const detail: RpPainterRunDetail[] = [
        { characterPath: loc.charRel, state: added.statePath, action: "generate", imageMs, swapMs: Date.now() - startedAt },
      ];
      db.update(rpPainterRuns)
        .set({ finishedAt: Date.now(), status: "done", detail, imageCost: Number(img.cost) || 0 })
        .where(eq(rpPainterRuns.id, run.id))
        .run();
    } catch (e: any) {
      db.update(rpPainterRuns)
        .set({ finishedAt: Date.now(), status: "error", error: String(e?.message ?? e) })
        .where(eq(rpPainterRuns.id, run.id))
        .run();
      console.error("[roleplay] painter direct error", e);
    } finally {
      studioRunning.delete(key);
    }
  })();
  return { started: true };
}
