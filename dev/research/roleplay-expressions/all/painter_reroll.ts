import { eq } from "drizzle-orm";
import { db } from "../../../db/index.js";
import { rpPainterRuns, type RpPainterRunDetail } from "../../../db/schema.js";
import {
  getApiKey,
  getFalKey,
  getRunwareKey,
  imageProviderOf,
  loadConfig,
  type SubjectType,
} from "../config.js";
import {
  addFaceState,
  findState,
  readFaceImage,
  readFacesRegistry,
  resolveFacesScope,
  type FaceStateEntry,
  type FacesRegistry,
} from "../faces.js";
import { PAINTER_KINDS, isRootOfKind, kindOfStatePath } from "../painterKinds.js";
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
import type { PainterSettings } from "./types.js";

// =================== REROLL (wariant bez agenta-decydenta) ===================

/** Powód „zajęte" dla rerollu/trybu bezpośredniego — dzieli guard studioRunning ze studiem. */
export const REROLL_BUSY = "studio już generuje lub trwa reroll";

/** Znormalizuj zapisany podmiot do SubjectType (nieznany → null). */
function subjectTypeOf(v: string | null | undefined): SubjectType | null {
  return v === "male" || v === "female" || v === "child" || v === "animal" ? v : null;
}

/**
 * Podmiot do rerollu: zapisany w stanie → dowolny inny stan rejestru z podmiotem → "female"
 * (fallback: stare rejestry bez pola `podmiot` — bezpieczny domyślny podmiot ludzki żeński).
 */
function rerollSubjectType(st: FaceStateEntry, reg: FacesRegistry): SubjectType {
  const own = subjectTypeOf(st.subjectType);
  if (own) return own;
  for (const s of reg.states) {
    const other = subjectTypeOf(s.subjectType);
    if (other) return other;
  }
  return "female";
}

/**
 * Parsuje atrybucję modelu z rejestru: string modelu może mieć sufiks LoRA doklejony przez
 * modelWithLoras („<base> +lora air×w, air×w"). Zwraca czysty checkpoint + listę LoRA.
 */
function parseModelAttribution(model: string): { base: string; loras: { air: string; weight: number }[] } {
  const marker = " +lora ";
  const idx = model.indexOf(marker);
  if (idx < 0) return { base: model.trim(), loras: [] };
  const base = model.slice(0, idx).trim();
  const loras = model
    .slice(idx + marker.length)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [air, w] = part.split("×");
      return { air: (air || "").trim(), weight: Number(w) || 1 };
    })
    .filter((l) => l.air);
  return { base, loras };
}

/**
 * Wolna nazwa wariantu-rodzeństwa: ostatni segment ścieżki + sufiks `_v2`,`_v3`… Korzeń
 * `body`→`body_v2` (nadal przechodzi kindOfStatePath jako ten sam rodzaj — sufiks po `_`),
 * stan potomny `base/angry`→`base/angry_v2`. Istniejący sufiks `_vN` zdejmujemy, by warianty
 * były rodzeństwem tego samego rdzenia (`body_v2` reroll → `body_v3`). Iteruj aż wolna ścieżka.
 */
export function nextVariantPath(reg: FacesRegistry, statePath: string): string {
  const segs = statePath.split("/");
  const baseSeg = segs[segs.length - 1].replace(/_v\d+$/, "");
  const build = (n: number) => [...segs.slice(0, -1), `${baseSeg}_v${n}`].join("/");
  for (let v = 2; v < 1000; v++) {
    if (!findState(reg, build(v))) return build(v);
  }
  return [...segs.slice(0, -1), `${baseSeg}_v${Date.now()}`].join("/");
}

/**
 * REROLL stanu — „wygeneruj jeszcze raz z tymi samymi parametrami", BEZ agenta-decydenta
 * (zero kosztu LLM). Odtwarza generację ze stanu rejestru (prompt, źródła, kind, subjectType,
 * provider/model z atrybucji) i zapisuje wynik jako NOWY stan-rodzeństwo (wariant) z NOWYM
 * (losowym) seedem. Fire-and-forget jak runPainterStudio, ten sam guard studioRunning.
 */
export function rerollFaceState(args: {
  scope: Scope;
  characterRel: string;
  state: string;
  settings?: PainterSettings;
}): { started: boolean; reason?: string } {
  const loc = resolveFacesScope(args.scope, args.characterRel);
  // Klucz znamespace'owany userem — liczony RAZ (start i finally muszą użyć tego samego).
  const key = studioKey(loc.registryPath);
  if (studioRunning.has(key)) return { started: false, reason: REROLL_BUSY };

  const reg = readFacesRegistry(loc.scope, loc.charRel);
  const st = reg ? findState(reg, args.state) : undefined;
  if (!reg || !st) return { started: false, reason: "nie znaleziono stanu do rerollu" };
  // Baza wgrana ręcznie (bez promptu generacji) — nie da się odtworzyć.
  if (st.prompt === "(skadrowane przez użytkownika)") {
    return { started: false, reason: "bazy wgranej ręcznie nie da się rerollować" };
  }

  const kind = kindOfStatePath(st.path);
  const spec = PAINTER_KINDS[kind];
  const isRootTarget = isRootOfKind(st.path, kind);
  const subjectType = rerollSubjectType(st, reg);

  const settings = args.settings || {};
  const nsfw = settings.painterNsfw === true;
  // NSFW-gate rodzaju: explicit tylko przy włączonym NSFW i NIGDY dla dziecka.
  if (spec.requiresNsfw) {
    if (subjectType === "child") return { started: false, reason: "akt (explicit) dla dziecka jest zablokowany" };
    if (!nsfw) return { started: false, reason: "ten rodzaj wymaga włączonego NSFW" };
  }

  // Wczytaj obrazki-źródła (brak źródła → czytelny reason, bez startu).
  const refs: Buffer[] = [];
  for (const src of st.sources) {
    const s2 = findState(reg, src);
    if (!s2) return { started: false, reason: `źródło „${src}" nie istnieje w rejestrze` };
    try {
      refs.push(readFaceImage(s2.image));
    } catch {
      return { started: false, reason: `nie udało się wczytać obrazka źródła „${src}"` };
    }
  }
  const hasRefs = refs.length > 0;

  // Plan generacji z BIEŻĄCYCH ustawień (prompt/negatyw/wymiary/CFG per kind+subjectType).
  // Seed ZAWSZE losowy — reroll z tym samym seedem dałby identyczny obraz (bez sensu).
  const imageProvider = painterImageProvider(settings);
  const genParams = { ...normalizeGenParams(settings), seed: undefined };
  const plan = composeGenerationPlan({
    kind,
    spec,
    subjectType,
    isRootTarget,
    hasRefs,
    state: st.path,
    prompt: st.prompt,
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

  // Provider/model/loras: ze STAREJ atrybucji stanu gdy jest (odtworzenie „czym generowano"),
  // inaczej z planu (rozwiązanie jak generate_face z bieżących ustawień).
  let genProvider = plan.provider;
  let genModel = plan.model;
  let genLoras = plan.loras;
  if (st.provider && st.model) {
    const parsed = parseModelAttribution(st.model);
    genProvider = imageProviderOf(st.provider);
    genModel = parsed.base;
    genLoras = parsed.loras;
  }
  // fal edytuje wyłącznie z referencji — bez nich zejdź komunikatem (imageGen i tak by rzucił).
  if (genProvider === "fal" && !hasRefs) {
    return { started: false, reason: "fal.ai wymaga referencji — reroll bez źródeł niemożliwy" };
  }

  // Klucz API providera obrazów (jak w studio) — brak → reason.
  const cfg = loadConfig();
  const genKey =
    genProvider === "runware"
      ? getRunwareKey(cfg)
      : genProvider === "fal"
        ? getFalKey(cfg)
        : getApiKey("openrouter", cfg);
  if (!genKey) return { started: false, reason: `brak klucza providera obrazów (${genProvider})` };

  const variant = nextVariantPath(reg, st.path);
  const logModel = modelWithLoras(genModel, genLoras);
  const effNsfw = plan.effNsfw;
  const characterName = reg.name;

  const startedAt = Date.now();
  studioRunning.add(key);
  void (async () => {
    // Wiersz telemetrii przebiegu (agentModel „(reroll)", chatId/messageId null — atrybucja userId).
    const run = db
      .insert(rpPainterRuns)
      .values({ chatId: null, messageId: null, startedAt, agentModel: "(reroll)", imageModel: logModel, status: "running" })
      .returning({ id: rpPainterRuns.id })
      .get();
    studioRunByRegistry.set(key, run.id);
    try {
      const imgStart = Date.now();
      const img = await generateFaceImage({
        provider: genProvider,
        apiKey: genKey,
        model: genModel,
        prompt: plan.finalPrompt,
        references: refs,
        nsfw: genProvider === "openrouter" ? false : effNsfw,
        loras: genLoras,
        cfgScale: plan.cfgScale,
        negativeAdd: plan.negativeAdd,
        strength: plan.strength,
        steps: genParams.steps,
        // Seed NIEUSTAWIONY — Runware losuje (reroll ma dać INNY obraz).
        seed: undefined,
        width: plan.width,
        height: plan.height,
        aspectRatio: plan.aspectRatio,
      });
      const imageMs = Date.now() - imgStart;
      // Loguj REALNY provider + model (z LoRA) — chatId=null (studio/reroll), atrybucja przez userId.
      logImageUsage({ chatId: null, model: logModel, cost: img.cost, provider: genProvider });
      const added = addFaceState({
        scope: loc.scope,
        charRel: loc.charRel,
        statePath: variant,
        imageBuffer: img.buffer,
        prompt: st.prompt,
        sources: st.sources,
        characterName,
        provider: genProvider,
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
      console.error("[roleplay] painter reroll error", e);
    } finally {
      studioRunning.delete(key);
    }
  })();
  return { started: true };
}
