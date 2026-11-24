import fs from "node:fs";
import path from "node:path";
import type { Hono } from "hono";
import { currentUserId } from "../../../lib/userContext.js";
import { createZip } from "../../../lib/roleplay/zip.js";
import {
  activateWorkshopVersion,
  createWorkshopProject,
  deleteWorkshopCell,
  deleteWorkshopProject,
  favoriteWorkshopStyle,
  listWorkshopProjects,
  readWorkshopProject,
  updateWorkshopProject,
  workshopImageUrl,
  workshopProjectSpend,
  workshopProviderStats,
  workshopAnchorPromptFor,
  WORKSHOP_COST_ESTIMATES,
  WORKSHOP_MODELS,
  WORKSHOP_NSFW_MODELS,
  WORKSHOP_REFERENCE_CAP,
  type WorkshopGen,
} from "../../../lib/roleplay/workshop.js";
import {
  cancelPendingWorkshopJobs,
  listWorkshopQueue,
} from "../../../lib/roleplay/workshopQueue.js";
import {
  cancelWorkshopBatch,
  checkWorkshopBatches,
} from "../../../lib/roleplay/workshopBatch.js";
import {
  WORKSHOP_ANCHOR_VIEWS,
  WORKSHOP_DEFAULT_KEY_COLOR,
  WORKSHOP_DEFAULT_STYLE,
  WORKSHOP_EXPRESSIONS,
  WORKSHOP_GROUP_LABELS,
  WORKSHOP_KEY_COLORS,
  WORKSHOP_STRIP_ID,
  WORKSHOP_STRIP_LABEL,
  WORKSHOP_STRIP_RATIO,
  WORKSHOP_STYLEBOARD_ID,
  WORKSHOP_STYLEBOARD_LABEL,
  WORKSHOP_VTT_TOKENS,
  WORKSHOP_BODY_POSES,
  WORKSHOP_NSFW_POSES,
  workshopAnchorViewOf,
  workshopBodyPoseOf,
  workshopExpressionOf,
  workshopKeyColorOf,
  workshopNsfwPoseOf,
  workshopStripPrompt,
  workshopStyleBoardPrompt,
  workshopVttTokenOf,
  workshopVttTokenPrompt,
  workshopVttTokenTopdownPrompt,
  workshopVttTokenDerivedPrompt,
  nsfwNudeSourceOf,
  isAnchorViewTarget,
  isBodyTarget,
  isExtraTarget,
  isNsfwTarget,
} from "../../../lib/roleplay/workshopCatalog.js";
import {
  assetsDir,
  getApiKey,
  getGeminiKey,
  getOpenaiKey,
  getRunwareKey,
  getXaiKey,
  loadConfig,
} from "../../../lib/roleplay/config.js";
import { WORKSHOP_EDIT_CAPS } from "../../../lib/roleplay/workshopEditModels.js";
import {
  anchorViewPromptTemplateFor,
  bodyDerivedPromptTemplateFor,
  bodyPromptTemplateFor,
  exprPromptTemplatesFor,
  nsfwNudePromptTemplatesFor,
  nsfwPosePromptTemplatesFor,
  projectPayload,
  slugLabel,
} from "./helpers.js";

export function registerWorkshopProjectRoutes(routes: Hono) {
  /** Katalog matrycy: grupy + 81 min (id, emocja PL, poziom, klauzula) + modele
   *  (z providerem i dostępnością klucza — UI pokazuje, skąd idzie generacja).
   *  Szablonów promptów edycji tu NIE MA: zależą od modelu i od stanu PROJEKTU
   *  (liczba ujęć/referencji), więc globalny katalog mógłby je podać tylko w wersji
   *  ogólnej = kłamiąc; podgląd bierze je ze szczegółów projektu. */
  routes.get("/workshop/catalog", (c) => {
    const cfg = loadConfig();
    return c.json({
      groups: Object.entries(WORKSHOP_GROUP_LABELS).map(([key, label]) => ({ key, label })),
      expressions: WORKSHOP_EXPRESSIONS,
      // Ujęcia portretu bazowego: front + dodatkowe kąty (3/4, profil) z frontu.
      anchorViews: WORKSHOP_ANCHOR_VIEWS,
      // Tokeny VTT (4 stany zdrowia + widok z góry, przycinane do okręgu) — sekcja per postać.
      // Prompty są GLOBALNE (token bierze zawsze dokładnie jedną referencję), więc
      // każdy token jedzie z GOTOWYM promptem (hover/lightbox) — kaskada (pole
      // `parent`): Zdrowy z kotwicy, każdy kolejny stan z poprzedniego, a Martwy
      // ma dodatkowo własną pozę (leży, widok z góry) — szablon „{clause}" nie
      // udźwignąłby wariantów per token.
      vttTokens: WORKSHOP_VTT_TOKENS.map((t) => ({
        ...t,
        // Topdown przed testem parenta: korzeń (z kotwicy) z WŁASNYM promptem.
        prompt: t.topdown
          ? workshopVttTokenTopdownPrompt()
          : t.parent
            ? workshopVttTokenDerivedPrompt(t)
            : workshopVttTokenPrompt(t.clause),
      })),
      // Pasek VS (zbliżenie oczu, wycinany do pasa 1:ratio) — prompt sztywny (spec usera).
      strip: {
        id: WORKSHOP_STRIP_ID,
        label: WORKSHOP_STRIP_LABEL,
        ratio: WORKSHOP_STRIP_RATIO,
        prompt: workshopStripPrompt(),
      },
      // Plansza stylu (manual techniki z {STYL}, txt2img bez kotwicy) — prompt
      // zależy od stylu projektu, więc jedzie w szczegółach (styleBoardPrompt).
      styleBoard: { id: WORKSHOP_STYLEBOARD_ID, label: WORKSHOP_STYLEBOARD_LABEL },
      // Presety póz pełnej sylwetki (rodzina „body_*") — sekcja per postać.
      bodyPoses: WORKSHOP_BODY_POSES,
      // Jawne pozy NSFW od zera (rodzina „nsfw_pose_*") — sekcja NSFW (Grok).
      nsfwPoses: WORKSHOP_NSFW_POSES,
      models: Object.entries(WORKSHOP_MODELS).map(([key, m]) => ({ key, ...m })),
      // Silniki dopuszczone w sekcji NSFW (providery BEZ bramki treści) — front
      // ogranicza NIMI swój select, zamiast hardkodować „tylko Grok". Ta sama lista
      // waliduje żądania w trasach generacji i edycji (workshopNsfwModelAllowed).
      nsfwModels: WORKSHOP_NSFW_MODELS,
      // Dostępność kluczy: PER PROVIDER (nie per model) — UI bierze klucz WYBRANEGO
      // providera (openai/openrouter/gemini/xai). Batch: gpt→openai, nano→gemini.
      keys: {
        openai: Boolean(getOpenaiKey(cfg)),
        openrouter: Boolean(getApiKey("openrouter", cfg)),
        gemini: Boolean(getGeminiKey(cfg)),
        xai: Boolean(getXaiKey(cfg)),
        runware: Boolean(getRunwareKey(cfg)),
      },
      // Szacunki do kalkulacji przewidywanego kosztu operacji w UI (realny koszt
      // zawsze z usage odpowiedzi).
      estimates: WORKSHOP_COST_ESTIMATES,
      // Zdolności EDYCJI obrazu per droga („<model>:<provider>" → {edit, mask}).
      // Front NIE hardkoduje tej macierzy: to backend wie, że maskę (inpainting)
      // ma wyłącznie gpt przez OpenAI direct.
      editCaps: WORKSHOP_EDIT_CAPS,
      // Sufit referencji postaci na projekt — front nie hardkoduje liczby.
      referenceCap: WORKSHOP_REFERENCE_CAP,
      // Paleta kluczy chroma + domyślny — picker w UI bierze JE STĄD, nie hardkoduje.
      // Paleta jest ZAMKNIĘTA (nie dowolny hex): uzasadnienie przy WORKSHOP_KEY_COLORS.
      keyColors: WORKSHOP_KEY_COLORS,
      defaultKeyColor: WORKSHOP_DEFAULT_KEY_COLOR,
      defaultStyle: WORKSHOP_DEFAULT_STYLE,
      // Ulubiony styl z biblioteki — prefill pola stylu w nowym projekcie.
      favoriteStyle: favoriteWorkshopStyle(),
    });
  });

  /** Estymaty czasu z własnej historii (per provider): średni czas generacji sync
   *  i średni czas trwania batcha. UI robi z tego ETA zamiast sztywnego „do 24 h". */
  routes.get("/workshop/estimates", (c) => c.json(workshopProviderStats()));

  routes.get("/workshop/projects", (c) => {
    // Aktywna praca per postać do menu bocznego: joby kolejki sync (pending/running)
    // liczone per slug + czy jest aktywny batch. Kolejka jest per proces (in-memory),
    // batch trwały w project.json.
    const jobs = listWorkshopQueue(currentUserId());
    const activeBySlug = new Map<string, number>();
    for (const j of jobs) {
      if (j.status === "pending" || j.status === "running") {
        activeBySlug.set(j.slug, (activeBySlug.get(j.slug) ?? 0) + 1);
      }
    }
    const projects = listWorkshopProjects().map((p) => ({
      slug: p.slug,
      name: p.name,
      createdAt: p.createdAt,
      hasAnchor: Boolean(p.anchor),
      filled: Object.keys(p.cells).length,
      total: WORKSHOP_EXPRESSIONS.length,
      cost: workshopProjectSpend(p),
      anchorUrl: p.anchor ? workshopImageUrl(p.anchor.image) : null,
      // Coś się generuje w tej postaci (spinner w menu) + osobno flaga batcha (badge).
      activeJobs: activeBySlug.get(p.slug) ?? 0,
      activeBatch: (p.batches ?? []).some(
        (b) => b.status === "pending" || b.status === "submitting",
      ),
    }));
    return c.json({ projects });
  });

  routes.post("/workshop/projects", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const name = String(body.name || "").trim();
    if (!name) return c.json({ error: "Wymagane: name" }, 400);
    const project = createWorkshopProject({
      name,
      character: String(body.character || ""),
      style: String(body.style || "").trim() || favoriteWorkshopStyle() || WORKSHOP_DEFAULT_STYLE,
    });
    return c.json({ project: projectPayload(project) });
  });

  /** Szczegóły projektu + joby kolejki (jeden strzał na cykl pollingu). Przy okazji
   *  ODPala (bez await — ingest 81 obrazów mieli dziesiątki sekund, GET nie może
   *  wisieć) sprawdzenie aktywnych batchy; wyniki dopełniają projekt w tle i
   *  kolejne polle widzą postęp. Kontekst ALS przenosi się do odczepionej obietnicy. */
  routes.get("/workshop/projects/:slug", (c) => {
    const slug = c.req.param("slug");
    void checkWorkshopBatches(slug).catch(() => {});
    const p = readWorkshopProject(slug);
    if (!p) return c.json({ error: "Nie znaleziono projektu" }, 404);
    return c.json({
      project: projectPayload(p),
      jobs: listWorkshopQueue(currentUserId(), slug),
      // Podgląd realnego promptu kotwicy (wariant z referencją, gdy wgrana).
      anchorPrompt: workshopAnchorPromptFor(p),
      // Podglądy promptów edycji dla TEGO projektu ("{clause}" = miejsce klauzuli
      // z katalogu): miny per model (dobór refów zależy od modelu), ujęcia — jeden.
      exprPromptTemplates: exprPromptTemplatesFor(p),
      anchorViewPromptTemplate: anchorViewPromptTemplateFor(p),
      // Prompty pełnej sylwetki ("{clause}" = klauzula pozy, front podmienia per poza):
      // KORZEŃ „Stojąca" (z kotwicy) vs POZY POCHODNE (ze Stojącej + kotwicy) — front
      // wybiera szablon po polu `parent` pozy.
      bodyPromptTemplate: bodyPromptTemplateFor(p),
      bodyDerivedPromptTemplate: bodyDerivedPromptTemplateFor(p),
      // Prompt planszy stylu — zależy od {STYL} projektu (pusty styl → placeholder,
      // sam przycisk i tak jest wtedy zablokowany).
      styleBoardPrompt: workshopStyleBoardPrompt(p.style.trim() || "{STYL}"),
      // Prompty sekcji NSFW PER MODEL (jak exprPromptTemplates): liczba referencji
      // zależy od modelu — qwen dostaje jedną kanwę — a od niej zależy treść promptu.
      // Wariant nagi bez „{clause}" (pozę niesie obrazek bazy), jawna poza z „{clause}".
      nsfwNudePromptTemplates: nsfwNudePromptTemplatesFor(p),
      nsfwPosePromptTemplates: nsfwPosePromptTemplatesFor(p),
    });
  });

  /**
   * EKSPORT WSZYSTKICH OBRAZÓW: jeden ZIP z aktywnymi generacjami projektu, ułożony
   * w foldery (ujecia/, miny/, tokeny/, sylwetki/) z czytelnymi nazwami. Zawiera
   * WYŁĄCZNIE aktywne geny (bez referencji usera i bez historii wersji). Plik, którego
   * nie da się odczytać, POMIJAMY (nie wywala całego eksportu). Zero obrazów → 400.
   */
  routes.get("/workshop/projects/:slug/export", (c) => {
    const slug = c.req.param("slug");
    const p = readWorkshopProject(slug);
    if (!p) return c.json({ error: "Nie znaleziono projektu" }, 404);

    const dir = path.join(assetsDir(), "workshop");
    const entries: { name: string; data: Buffer }[] = [];
    const used = new Set<string>();

    /** De-duplikacja pełnej ścieżki: kolizja → sufiks „-2", „-3"… przed „.webp". */
    const uniqueName = (name: string): string => {
      if (!used.has(name)) {
        used.add(name);
        return name;
      }
      const dot = name.lastIndexOf(".");
      const stem = dot >= 0 ? name.slice(0, dot) : name;
      const ext = dot >= 0 ? name.slice(dot) : "";
      for (let i = 2; ; i++) {
        const candidate = `${stem}-${i}${ext}`;
        if (!used.has(candidate)) {
          used.add(candidate);
          return candidate;
        }
      }
    };

    /** Dodaj plik geny pod nazwą (pomiń, gdy pusty albo nieczytelny). */
    const add = (gen: WorkshopGen | null | undefined, name: string) => {
      if (!gen?.image) return;
      let data: Buffer;
      try {
        data = fs.readFileSync(path.join(dir, gen.image));
      } catch {
        return; // brak/nieczytelny plik — pomijamy, eksport leci dalej
      }
      entries.push({ name: uniqueName(name), data });
    };

    // Kotwica (front) → przod.webp
    add(p.anchor, "przod.webp");
    // Dodatkowe ujęcia (3/4, profil) → ujecia/<slug-etykiety>.webp
    for (const [id, gen] of Object.entries(p.views || {})) {
      const label = workshopAnchorViewOf(id)?.label || id;
      add(gen, `ujecia/${slugLabel(label) || slugLabel(id) || id}.webp`);
    }
    // Miny (81 stanów) → miny/<id>.webp (id typu „smile_2" jest już unikalny/stabilny)
    for (const [id, gen] of Object.entries(p.cells || {})) {
      add(gen, `miny/${slugLabel(id) || id}.webp`);
    }
    // Extras: tokeny VTT → tokeny/<slug>.webp, pasek VS → pasek-vs.webp, plansza → plansza-stylu.webp
    for (const [id, gen] of Object.entries(p.extras || {})) {
      let name: string;
      if (id === WORKSHOP_STRIP_ID) {
        name = "pasek-vs.webp";
      } else if (id === WORKSHOP_STYLEBOARD_ID) {
        name = "plansza-stylu.webp";
      } else {
        const label = workshopVttTokenOf(id)?.label || id;
        name = `tokeny/${slugLabel(label) || slugLabel(id) || id}.webp`;
      }
      add(gen, name);
    }
    // Pełne sylwetki (presety + pozy custom) → sylwetki/<slug-etykiety>.webp
    for (const [id, gen] of Object.entries(p.bodies || {})) {
      const label =
        workshopBodyPoseOf(id)?.label || p.customPoses?.find((cp) => cp.id === id)?.label || id;
      add(gen, `sylwetki/${slugLabel(label) || slugLabel(id) || id}.webp`);
    }
    // Sekcja NSFW (warianty nagie + jawne pozy) → nsfw/<slug-etykiety>.webp
    for (const [id, gen] of Object.entries(p.nsfw || {})) {
      const src = nsfwNudeSourceOf(id);
      const label = src
        ? `akt-${workshopBodyPoseOf(src)?.label || p.customPoses?.find((cp) => cp.id === src)?.label || src}`
        : // Jawna poza: własna (definicja w projekcie) albo preset z katalogu.
          p.nsfwCustomPoses?.find((cp) => cp.id === id)?.label ||
          workshopNsfwPoseOf(id)?.label ||
          id;
      add(gen, `nsfw/${slugLabel(label) || slugLabel(id) || id}.webp`);
    }

    if (!entries.length) {
      return c.json({ error: "Brak obrazów do eksportu — najpierw coś wygeneruj." }, 400);
    }

    const buf = createZip(entries);
    // Ciało binarne jak przy serwowaniu assetów (config.ts): kopiujemy do świeżego
    // ArrayBuffer — node Buffer nie jest wprost akceptowany jako BodyInit (typy DOM),
    // a `.buffer` pooled bufora mógłby nieść cudze bajty.
    return c.body(new Uint8Array(buf).buffer as ArrayBuffer, 200, {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${slug}-obrazy.zip"`,
    });
  });

  routes.patch("/workshop/projects/:slug", async (c) => {
    const slug = c.req.param("slug");
    const body = await c.req.json().catch(() => ({}));
    if (!readWorkshopProject(slug)) return c.json({ error: "Nie znaleziono projektu" }, 404);
    // Kolor spoza palety to błąd WALIDACJI (400), nie konflikt stanu — catch niżej
    // mapuje wszystko na 409, więc odsiewamy go tutaj (store i tak rzuca, jako zapora).
    if (body.keyColor !== undefined && !workshopKeyColorOf(body.keyColor)) {
      return c.json({ error: `Nieznany kolor klucza: ${body.keyColor}` }, 400);
    }
    try {
      const p = updateWorkshopProject(slug, body);
      return c.json({ project: projectPayload(p) });
    } catch (e: any) {
      // Projekt istnieje → zostaje konflikt stanu (blokada chroma przy gotowym przodzie).
      return c.json({ error: e.message }, 409);
    }
  });

  routes.delete("/workshop/projects/:slug", async (c) => {
    const slug = c.req.param("slug");
    const p = readWorkshopProject(slug);
    if (!p) return c.json({ error: "Nie znaleziono projektu" }, 404);
    cancelPendingWorkshopJobs(currentUserId(), slug);
    // Aktywne batche ANULUJ u providera przed kasacją (audyt: bez tego zdalny batch
    // dalej się liczy i płaci, a rekord znika z dyskiem → wyników nikt nie odbierze).
    for (const b of p?.batches || []) {
      if (b.status === "pending" || b.status === "submitting") {
        await cancelWorkshopBatch(slug, b.id).catch(() => {
          /* best-effort — kasujemy mimo wszystko */
        });
      }
    }
    deleteWorkshopProject(slug);
    return c.json({ deleted: true });
  });

  /** Skasuj pojedynczą komórkę matrycy (albo kotwicę: target="anchor"). */
  routes.post("/workshop/projects/:slug/delete-cell", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const target = String(body.target || "");
    if (!target) return c.json({ error: "Wymagane: target" }, 400);
    // Walidacja jak w /generate (polerka #2: śmieciowy target był cichym no-opem).
    if (
      target !== "anchor" &&
      !isAnchorViewTarget(target) &&
      !workshopExpressionOf(target) &&
      !isExtraTarget(target) &&
      !isBodyTarget(target) &&
      !isNsfwTarget(target)
    ) {
      return c.json({ error: `Nieznany target: ${target}` }, 400);
    }
    try {
      const p = deleteWorkshopCell(c.req.param("slug"), target);
      return c.json({ project: projectPayload(p) });
    } catch (e: any) {
      return c.json({ error: e.message }, 404);
    }
  });

  /**
   * Historia wersji: ustaw starszą wersję (z history[target]) jako aktywną. SWAP —
   * dotychczasowy aktywny gen wraca do historii, wybrany wpis staje się aktywny.
   * Zła para target/image → 404 z czytelnym komunikatem. Zwraca pełny payload.
   */
  routes.post("/workshop/projects/:slug/history/activate", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const target = String(body.target || "");
    const image = String(body.image || "");
    if (!target || !image) return c.json({ error: "Wymagane: target, image" }, 400);
    try {
      const p = activateWorkshopVersion(c.req.param("slug"), target, image);
      return c.json({ project: projectPayload(p) });
    } catch (e: any) {
      return c.json({ error: e.message }, 404);
    }
  });
}
