import { createHash } from "node:crypto";
import {
  anchorPromptOpts,
  workshopRefsFor,
  type WorkshopModel,
  type WorkshopProject,
  type WorkshopRef,
} from "../workshop.js";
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
} from "../workshopCatalog.js";

/** Prompt frontu w batchu — wg REALNYCH buforów referencji (spójnie z sync:
 *  metadana referencji bez pliku nie może dać promptu „Using the reference
 *  image…" bez wysłanego obrazu; polerka #3). Lista refów = ta sama, z której
 *  składamy obrazy linii (workshopRefsFor). */
export function anchorBatchPrompt(project: WorkshopProject, refs: WorkshopRef[]): string {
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
export function workshopBatchPromptOf(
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
export function gptSizeOf(target: string): "1024x1024" | "1536x1024" | "1024x1536" {
  if (isVttTokenTarget(target)) return "1024x1024";
  if (isStripTarget(target)) return "1536x1024";
  return "1024x1536";
}
export function nanoAspectOf(target: string): "1:1" | "3:2" | "2:3" {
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
export type RefKind = string;
export const refKindOf = (target: string): RefKind =>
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

export function batchRefsByKind(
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
export function assertHomogeneousTargets(targets: string[]): void {
  if (targets.includes("anchor") && targets.length > 1) {
    throw new Error(
      "Nie łącz przodu (kotwicy) z ujęciami/minami w jednym batchu — trasa powinna to odrzucić.",
    );
  }
}

/** Klucz deduplikacji uploadu = TREŚĆ obrazu (ten sam plik bywa w listach obu
 *  rodzajów — np. kotwica jest ref1 i dla ujęć, i dla min; wgrywamy go RAZ). */
export function refHash(ref: WorkshopRef): string {
  return createHash("sha1").update(ref.buffer).digest("hex");
}

/** Nazwa pliku uploadu — czysto diagnostyczna (provider wiąże obrazy po id/uri,
 *  nie po nazwie): rola + pozycja w liście refów. */
export function refUploadName(ref: WorkshopRef, i: number, mime: string): string {
  const role = ref.role === "charRef" ? "character-ref" : ref.role;
  return `${role}-${i}.${mime === "image/webp" ? "webp" : "png"}`;
}

export function nowIso(): string {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

export async function readError(res: Response): Promise<string> {
  try {
    return (await res.text()).slice(0, 500);
  } catch {
    return "(brak treści)";
  }
}
