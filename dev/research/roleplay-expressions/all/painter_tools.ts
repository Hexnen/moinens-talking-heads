import { tool, type ToolSet } from "ai";
import { z } from "zod";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "../../../db/index.js";
import { rpMessageFaces, type RpPainterRunDetail } from "../../../db/schema.js";
import type { ImageProvider, SubjectType } from "../config.js";
import {
  addFaceState,
  faceImageUrl,
  findState,
  readFaceImage,
  readFacesRegistry,
} from "../faces.js";
import { generateFaceImage } from "../imageGen.js";
import {
  PAINTER_KIND_ORDER,
  PAINTER_KINDS,
  isRootOfKind,
  kindOfStatePath,
  type PainterKind,
  type PainterKindsConfig,
} from "../painterKinds.js";
import type { PromptLanguage } from "../i18n/language.js";
import { painterStrings } from "../i18n/painter.js";
import { logImageUsage } from "../usage.js";
import { composeGenerationPlan } from "./plan.js";
import { modelWithLoras } from "./settings.js";
import { recentFacesFor } from "./state.js";
import type { PainterGenParams, PresentCharacter } from "./types.js";

/** Wspólny zestaw narzędzi malarza (kontekst czatu + wpisy przypisań). */
export function buildTools(args: {
  chatId: number;
  messageId: number;
  imageModel: string;
  /** Klucz providera DECYDENTA (LLM) — od wyboru painterApiProvider bywa NanoGPT,
   *  więc NIE nadaje się do ścieżki obrazkowej OpenRouter Images (401). */
  apiKey: string;
  /** Klucz OpenRouter do GENERACJI OBRAZÓW (Nano) — rozwiązywany niezależnie od decydenta. */
  openrouterImageKey: string;
  /** Provider obrazkowy edycji stanów (z referencjami): openrouter | fal. */
  imageProvider: ImageProvider;
  /** Model fal.ai (edit) + klucz fal — używane tylko dla edycji z referencji przy imageProvider=fal. */
  falModel: string;
  falKey: string;
  /** Checkpoint Runware PER GENERACJĘ (base wg płci/wieku, miny osobnym modelem) — resolveRunwareCheckpoint. */
  resolveRunware: (target: { subjectType: SubjectType; isRootTarget: boolean }) => string;
  runwareKey: string;
  /** LoRA Runware (AIR + waga) — doklejane do generacji TYLKO przy imageProvider=runware. */
  runwareLoras: { air: string; weight: number }[];
  /** fal.ai / runware: pozwól na NSFW. */
  nsfw: boolean;
  charByPath: Map<string, PresentCharacter>;
  lang: PromptLanguage;
  /** Rodzaje generacji dozwolone w tym przebiegu (czat = tylko "face"; studio = wybrany albo wszystkie). */
  allowedKinds: PainterKind[];
  /** Per-rodzaj nadpisania usera (provider/model/styl) rodzajów innych niż face. */
  kindsCfg: PainterKindsConfig;
  /** Ręczne nadpisania parametrów generacji („jak w ComfyUI"): strength/CFG/steps/seed z panelu Malarza.
   *  Puste pola = automatyka (logika rodzaju/profilu/presetu). Dotyczą Runware (patrz normalizeGenParams). */
  genParams: PainterGenParams;
  /** Studio: bez use_face i bez wpisu przypisania (jedno-shot generacja). */
  studio?: boolean;
  /** Styl portretów od zera (nadpisuje domowy SCRATCH_STYLE). */
  style?: string;
  /** Rejestrator telemetrii przebiegu (detail per postać + offsety czasu + koszt obrazków). */
  telemetry: { startedAt: number; detail: RpPainterRunDetail[]; imageCost: number; lastError: string; imageError: string };
}): ToolSet {
  const { chatId, messageId, imageModel, openrouterImageKey, imageProvider, falModel, falKey, resolveRunware, runwareKey, runwareLoras, nsfw, charByPath, lang, allowedKinds, kindsCfg, genParams, studio, telemetry } = args;
  const t = painterStrings(lang);

  // „Dokładnie jedna akcja na postać": po przypisaniu use_face jest blokowany
  // (generate zostaje dozwolony — bootstrap to łańcuch base → emocja, a kolejne
  // przypisanie nadpisuje poprzednie w UI). Bez tego agent potrafi po trafnym
  // stanie dorzucić jeszcze use_face i zepsuć finalny wybór.
  const assignedChars = new Set<string>();
  // Postaci, dla których generacja obrazu padła (błąd API obrazków, np. 402).
  // NIE przypisujemy im nic w tym przebiegu — poprzedni portret zostaje (frontend
  // niesie ostatni użyty stan dalej), a downgrade do gorszego stanu jest blokowany.
  const imageFailed = new Set<string>();
  const insertAssignment = (
    ch: PresentCharacter,
    state: string,
    imageUrl: string,
    // Atrybucja obrazka (provider + model). Przy generacji znamy je wprost; przy use_face
    // (reużycie istniejącego stanu) doczytujemy z ostatniego przypisania tego stanu (niżej).
    attribution?: { provider?: string | null; imageModel?: string | null },
  ) => {
    if (studio) return;
    assignedChars.add(ch.path);
    db.insert(rpMessageFaces)
      .values({
        chatId,
        messageId,
        characterPath: ch.path,
        facesPath: ch.loc.registryPath,
        state,
        image: imageUrl,
        provider: attribution?.provider ?? null,
        imageModel: attribution?.imageModel ?? null,
      })
      .run();
  };

  // Atrybucja stanu reużywanego przez use_face: ostatnie przypisanie tego stanu (w rejestrze
  // twarzy tej postaci), które miało zapisany provider — przenosimy „kto namalował ten portret"
  // dalej. Stan wgrany/skadrowany przez usera (bez wcześniejszej generacji) → brak → null.
  const attributionOfState = (facesPath: string, state: string): { provider: string | null; imageModel: string | null } => {
    const row = db
      .select({ provider: rpMessageFaces.provider, imageModel: rpMessageFaces.imageModel })
      .from(rpMessageFaces)
      .where(
        and(
          // Zawężenie do bieżącego czatu (jak recentFacesFor) — inaczej reużycie stanu
          // przenosiłoby atrybucję (provider/imageModel) z CUDZEGO czatu/usera.
          eq(rpMessageFaces.chatId, chatId),
          eq(rpMessageFaces.facesPath, facesPath),
          eq(rpMessageFaces.state, state),
          isNotNull(rpMessageFaces.provider),
        ),
      )
      .orderBy(desc(rpMessageFaces.id))
      .limit(1)
      .get();
    return { provider: row?.provider ?? null, imageModel: row?.imageModel ?? null };
  };

  const generate_face = tool({
    description: t.generateFaceDesc,
    inputSchema: z.object({
      characterPath: z.string().describe(t.genCharParam),
      state: z.string().describe(t.genStateParam),
      kind: z
        .enum(PAINTER_KIND_ORDER as [PainterKind, ...PainterKind[]])
        .default("face")
        .describe(t.genKindParam),
      subjectType: z.enum(["male", "female", "child", "animal"]).describe(t.genSubjectParam),
      sources: z.array(z.string()).max(3).default([]).describe(t.genSourcesParam),
      prompt: z.string().describe(t.genPromptParam),
    }),
    execute: async ({ characterPath, state: stateRaw, kind, subjectType, sources: sourcesRaw, prompt }) => {
      const ch = charByPath.get(characterPath);
      if (!ch) return { ok: false, error: t.errUnknownCharacter(characterPath) };
      // NORMALIZACJA ścieżek stanów: LLM potrafi skleić ścieżkę rejestru/postaci ze ścieżką
      // stanu ("characters/river.faces.md/body/mischievous") — zdejmij znane prefiksy,
      // zamiast odbijać poprawną intencję błędem errStateMissing.
      const stripStatePrefix = (p: string): string => {
        let s = String(p).replace(/^\/+|\/+$/g, "");
        for (const pre of [ch.loc.charRel, ch.loc.registryPath, ch.path]) {
          if (pre && s.startsWith(`${pre}/`)) {
            s = s.slice(pre.length + 1);
            break;
          }
        }
        return s;
      };
      const state = stripStatePrefix(stateRaw);
      const sources = sourcesRaw.map(stripStatePrefix);
      // Obrazki tej postaci już padły w tym przebiegu — nie próbuj ponownie (i tak
      // padnie), zostaw jej poprzedni portret.
      if (imageFailed.has(ch.path)) return { ok: false, error: t.errImageUnavailable };
      // Świeży odczyt rejestru — mógł się zmienić w trakcie przebiegu (poprzednie
      // generate). Brak rejestru jest OK tylko przy generacji od zera (puste źródła).
      const reg = readFacesRegistry(ch.loc.scope, ch.loc.charRel);
      const spec = PAINTER_KINDS[kind];
      // Rodzaj musi być dozwolony w tym przebiegu (czat = tylko "face"; studio = wybrany/wszystkie).
      if (!allowedKinds.includes(kind)) {
        return { ok: false, error: t.errKindNotAllowed({ kind, allowed: allowedKinds.join(", ") }) };
      }
      // Korzeń ścieżki stanu MUSI należeć do rodzaju (base*→face, sheet*→face_sheet, body*→body…),
      // inaczej rejestr zmieszałby rodzaje w jednym drzewie i kindOfStatePath dałby zły rodzaj.
      if (kindOfStatePath(state) !== kind) {
        return { ok: false, error: t.errKindRoot({ state, kind, root: spec.rootPrefix }) };
      }
      // Korzeń rodzaju (jeden segment prefiksu) — generacja OD ZERA i (dla face) kadr frontalny tylko tu.
      const isRootTarget = isRootOfKind(state, kind);
      // Puste źródła = generacja OD ZERA — wyłącznie dla korzenia rodzaju.
      if (!sources.length && !isRootTarget) {
        return { ok: false, error: t.errScratchRootOnly(state) };
      }
      if (sources.length && !reg) return { ok: false, error: t.errStateMissing("base") };
      // Drzewo maks 2 poziomy pod bazą (głębsze twarze są zbyt zniekształcone, a look
      // zakopany w emocjach przestaje być reużywalny — od looków są bazy-warianty).
      if (state.split("/").length > 3) return { ok: false, error: t.errStateTooDeep(state) };
      // Istniejącego stanu nie nadpisujemy — od reużycia jest use_face, od odświeżenia
      // wariant pod nową nazwą (bez tego agent potrafi w kółko regenerować base).
      if (reg && findState(reg, state)) return { ok: false, error: t.errStateExists(state) };
      // Wczytaj obrazki-źródła (walidacja istnienia + poziomu ≤ 2 robi też addFaceState).
      const refs: Buffer[] = [];
      for (const src of sources) {
        const st = findState(reg!, src);
        if (!st) return { ok: false, error: t.errStateMissing(src) };
        if (st.level > 2) return { ok: false, error: `Źródło "${src}" jest za głębokie (poziom ${st.level}).` };
        try {
          refs.push(readFaceImage(st.image));
        } catch {
          return { ok: false, error: `Nie udało się wczytać obrazka źródła "${src}".` };
        }
      }
      // NSFW-gate rodzaju: body_explicit tylko przy włączonym NSFW i NIGDY dla dziecka
      // (twardy zakaz — patrz effNsfw, ale tu odrzucamy generację explicit dla dziecka wprost).
      if (spec.requiresNsfw) {
        if (subjectType === "child") return { ok: false, error: t.errChildExplicit };
        if (!nsfw) return { ok: false, error: t.errNsfwRequired };
      }
      // Prompt telegraficzny: face jak dotąd (od zera 700 / baza 300 / stan 200); rodzaje sylwetek
      // i sheetów niosą opis stroju/budowy z karty, więc mają własne limity ze spec.promptMax.
      const promptMax = !sources.length
        ? spec.promptMax[0]
        : kind === "face"
          ? isRootTarget
            ? 300
            : 200
          : spec.promptMax[1];
      if (prompt.length > promptMax) return { ok: false, error: t.errPromptTooLong(promptMax) };
      // Jeden zamrożony moment: sekwencje („then", „shifting to") dają komiks/kadr w kadrze.
      const seqHit = /\b(then|shifting (?:to|into)|turning into|becoming|followed by|changing (?:to|into)|transition(?:s|ing)? (?:to|into))\b/i.exec(
        prompt,
      );
      if (seqHit) return { ok: false, error: t.errPromptSequence(seqHit[0]) };
      // Bez imion: imię w promptcie = zapieczona scena/druga postać, stan traci reużywalność.
      const nameHit = [...charByPath.values()]
        .map((c) => c.name)
        .filter((n) => n && n.length > 1)
        .find((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(prompt));
      if (nameHit) return { ok: false, error: t.errPromptHasName(nameHit) };
      // Plan generacji (prompt/provider/model/negatyw/CFG/siła/wymiary) — wyodrębniony do
      // composeGenerationPlan (współdzielony z rerollem). Zachowanie bajt-w-bajt jak dawniej.
      const plan = composeGenerationPlan({
        kind,
        spec,
        subjectType,
        isRootTarget,
        hasRefs: refs.length > 0,
        state,
        prompt,
        imageProvider,
        imageModel,
        falModel,
        resolveRunware,
        kindsCfg,
        nsfw,
        genParams,
        style: args.style,
        runwareLoras,
      });
      // effNsfw: dziecko zawsze false (twardy guard SFW w planie).
      const effNsfw = plan.effNsfw;
      console.log(
        `[roleplay] malarz generate_face ${ch.name}: kind=${kind} subjectType=${subjectType} nsfw=${nsfw}→effNsfw=${effNsfw} state=${state} sources=[${sources.join(", ")}]`,
      );
      // Klucz providera obrazów: brak → oznacz „obraz padł", zostaw poprzedni portret (bez cofania do base).
      //  - runware: base OD ZERA (txt2img) i edycje (img2img), bez bramki NSFW.
      //  - fal: edycja WYMAGA referencji; base OD ZERA i tak idzie na OpenRouter (plan degraduje na openrouter).
      //  - openrouter (Nano): base i edycje, filtr NSFW sztywny.
      if (plan.provider === "runware" && !runwareKey) {
        telemetry.imageError = "brak klucza Runware";
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        return { ok: false, error: t.errImageUnavailable };
      }
      if (plan.provider === "fal" && !falKey) {
        telemetry.imageError = "brak klucza fal.ai";
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        return { ok: false, error: t.errImageUnavailable };
      }
      if (plan.provider === "openrouter" && !openrouterImageKey) {
        telemetry.imageError = "brak klucza OpenRouter (obrazy)";
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        return { ok: false, error: t.errImageUnavailable };
      }
      const genProvider = plan.provider;
      const genModel = plan.model;
      const genLoras = plan.loras;
      // NIGDY klucz decydenta (args.apiKey — bywa NanoGPT): OpenRouter Images 401.
      const genKey = genProvider === "runware" ? runwareKey : genProvider === "fal" ? falKey : openrouterImageKey;
      // Do logu/atrybucji doklejamy AIR-y LoRA do stringa modelu (checkpoint + LoRA).
      const logModel = modelWithLoras(genModel, genLoras);
      // Sama generacja obrazu w osobnym try — jej błąd (402/HTTP/sieć) NIE jest czymś, co agent
      // naprawi promptem: oznacz postać jako „obraz padł" i zostaw poprzedni portret.
      const imgStart = Date.now();
      let img;
      try {
        img = await generateFaceImage({
          provider: genProvider,
          apiKey: genKey,
          model: genModel,
          prompt: plan.finalPrompt,
          references: refs,
          // Runware/fal honorują NSFW; OpenRouter (Nano) ma sztywny filtr → nie ma po co.
          nsfw: genProvider === "openrouter" ? false : effNsfw,
          loras: genLoras,
          cfgScale: plan.cfgScale,
          negativeAdd: plan.negativeAdd,
          // Podbita siła edycji dla mocnych ekspresji (undefined → domyślne 0.5 w imageGen).
          strength: plan.strength,
          // Ręczne nadpisania „jak w ComfyUI" (Runware; openrouter/fal ignorują): kroki + seed.
          steps: genParams.steps,
          seed: genParams.seed,
          // Wymiary/aspekt per rodzaj (Runware width/height; OpenRouter/fal aspectRatio).
          width: plan.width,
          height: plan.height,
          aspectRatio: plan.aspectRatio,
        });
      } catch (e: any) {
        const msg = String(e?.message ?? e);
        telemetry.imageError = msg;
        imageFailed.add(ch.path);
        telemetry.detail.push({ characterPath: ch.path, state, action: "skip" });
        console.warn(`[roleplay] malarz: generacja obrazu padła (${ch.name}) — zostawiam poprzedni portret:`, msg);
        return { ok: false, error: t.errImageUnavailable };
      }
      try {
        const imageMs = Date.now() - imgStart;
        telemetry.imageCost += Number(img.cost) || 0;
        // Loguj REALNY provider + model (z LoRA), zawsze — także studio (chatId=null,
        // atrybucja przez userId; rp_usage.chatId jest już nullable).
        logImageUsage({
          chatId: studio ? null : chatId,
          model: logModel,
          cost: img.cost,
          provider: genProvider,
        });
        const added = addFaceState({
          scope: ch.loc.scope,
          charRel: ch.loc.charRel,
          statePath: state,
          imageBuffer: img.buffer,
          prompt,
          sources,
          characterName: ch.name,
          // Atrybucja W REJESTRZE (nod „czym generowany"): realny provider + model z LoRA —
          // spójna z logImageUsage/rp_message_faces (chat pokazuje to samo co kanwa Malarza).
          provider: genProvider,
          model: logModel,
          // Podmiot generacji — zapisywany do rerollu bez agenta (odtworzenie planu z rejestru).
          subjectType,
        });
        // Odśwież lokalne drzewo stanów (kolejne wywołania widzą nowy stan).
        ch.states = readFacesRegistry(ch.loc.scope, ch.loc.charRel)?.states || ch.states;
        // Atrybucja: realny provider + model (z LoRA), którym POWSTAŁ ten portret (nie hardcode Gemini).
        insertAssignment(ch, added.statePath, added.url, { provider: genProvider, imageModel: logModel });
        telemetry.detail.push({
          characterPath: ch.path,
          state: added.statePath,
          action: "generate",
          imageMs,
          swapMs: Date.now() - telemetry.startedAt,
        });
        return { ok: true, state: added.statePath, message: t.generateOk({ character: ch.name, state: added.statePath }) };
      } catch (e: any) {
        return { ok: false, error: String(e?.message ?? e) };
      }
    },
  });

  const skip_character = tool({
    description: t.skipDesc,
    inputSchema: z.object({
      characterPath: z.string().describe(t.skipCharParam),
      reason: z.string().optional().describe(t.skipReasonParam),
    }),
    execute: async ({ characterPath }) => {
      const ch = charByPath.get(characterPath);
      telemetry.detail.push({ characterPath: ch?.path ?? characterPath, action: "skip" });
      return { ok: true, message: t.skipOk };
    },
  });

  // Diagnostyka: każdy odrzut toola do logu + telemetrii — pusty przebieg pokaże
  // w panelu OSTATNI powód odmowy zamiast cichego „nic się nie stało".
  const wrap = <T extends { execute?: any }>(name: string, tl: T): T => {
    const orig = tl.execute;
    tl.execute = async (args: unknown, opts: unknown) => {
      const res = await orig(args, opts);
      if (res && res.ok === false && res.error) {
        telemetry.lastError = `${name}: ${res.error}`;
        console.warn(`[roleplay] malarz odrzut ${name}:`, res.error);
      }
      return res;
    };
    return tl;
  };
  wrap("generate_face", generate_face);

  if (studio) return { generate_face, skip_character };

  const use_face = tool({
    description: t.useFaceDesc,
    inputSchema: z.object({
      characterPath: z.string().describe(t.useFaceCharParam),
      state: z.string().describe(t.useFaceStateParam),
    }),
    execute: async ({ characterPath, state: stateRaw }) => {
      const ch = charByPath.get(characterPath);
      if (!ch) return { ok: false, error: t.errUnknownCharacter(characterPath) };
      // Jak w generate_face: zdejmij sklejony prefiks rejestru/postaci ze ścieżki stanu.
      const state = [ch.loc.charRel, ch.loc.registryPath, ch.path].reduce(
        (s, pre) => (pre && s.startsWith(`${pre}/`) ? s.slice(pre.length + 1) : s),
        String(stateRaw).replace(/^\/+|\/+$/g, ""),
      );
      if (assignedChars.has(ch.path)) return { ok: false, error: t.errAlreadyAssigned(ch.name) };
      // Po awarii obrazu blokujemy też use_face — inaczej agent zdegradowałby portret
      // do byle istniejącego stanu (np. base). Ma zostać poprzedni.
      if (imageFailed.has(ch.path)) return { ok: false, error: t.errImageUnavailable };
      const reg = readFacesRegistry(ch.loc.scope, ch.loc.charRel);
      const st = reg ? findState(reg, state) : undefined;
      if (!st) return { ok: false, error: t.errStateMissing(state) };
      // ANTY-MONOTONIA: dwa ostatnie przypisania tej postaci to ten sam stan → wymuś wariant.
      const last2 = recentFacesFor(chatId, ch.path, 2);
      if (last2.length === 2 && last2.every((r) => r.state === state)) {
        return { ok: false, error: t.errMonotony(state) };
      }
      // Reużycie: przenieś atrybucję (provider+model) z pierwotnej generacji tego stanu.
      insertAssignment(ch, state, faceImageUrl(st.image), attributionOfState(ch.loc.registryPath, state));
      telemetry.detail.push({
        characterPath: ch.path,
        state,
        action: "use",
        swapMs: Date.now() - telemetry.startedAt,
      });
      return { ok: true, state, message: t.useFaceOk({ character: ch.name, state }) };
    },
  });
  wrap("use_face", use_face);

  return { use_face, generate_face, skip_character };
}
