import fs from "node:fs";
import path from "node:path";
import { imagesDir } from "./workshopStore.js";
import { referenceFileOf } from "./workshopImages.js";
import {
  readAnchorBuffer,
  readAnchorViewBuffers,
  readBodyBaseBuffer,
  readBodyReferenceBuffers,
  readCustomPoseRefBuffer,
  readNsfwNudeBaseBuffer,
  readParentTokenBuffer,
  readReferenceBuffers,
} from "./workshopBuffers.js";
import {
  BODY_ROOT_ID,
  isAnchorViewTarget,
  isBodyTarget,
  isCustomBodyTarget,
  isDerivedBodyTarget,
  isDerivedTokenTarget,
  isExtraTarget,
  isNsfwCustomPoseTarget,
  isNsfwNudeTarget,
  isNsfwTarget,
  isStyleBoardTarget,
  workshopRefName,
  type WorkshopRefRole,
} from "./workshopCatalog.js";
import type { WorkshopModel } from "./workshopModels.js";
import type { WorkshopProject, WorkshopRef } from "./workshopTypes.js";

/**
 * Czy MINY dostają dodatkowe ujęcia (3/4, profil) jako referencje bryły głowy —
 * decyzja KOSZTOWA, podjęta na MODELU (nie na providerze!), bo cena referencji
 * różni się o dwa rzędy wielkości (WORKSHOP_COST_ESTIMATES.perReference):
 *  • nano — referencja ≈ $0.0003, więc 2 ujęcia × 81 min ≈ +$0.05 na całą matrycę.
 *    Szum wobec ceny obrazów → spójność bryły głowy bierzemy praktycznie za darmo.
 *  • gpt — referencja = $0.0123, czyli ~30% ceny samego obrazu (medium $0.041):
 *    2 ujęcia × 81 min = +$1.99 na matrycę ($1.00 w batchu). User ŚWIADOMIE
 *    rezygnuje tu ze spójności z ujęć bocznych — jest za droga. Mina na gpt jedzie
 *    na SAMEJ kotwicy.
 * NIE „ujednolicaj" tego w żadną stronę — to nie jest niedopatrzenie.
 * UWAGA: WorkshopStudio.tsx ODWZOROWUJE tę decyzję, żeby policzyć „przewidywany
 * koszt" przed generacją (front nie woła backendu po szacunek). Zmiana tutaj bez
 * zmiany tam = UI po cichu pokazuje zły koszt matrycy.
 */
export function expressionUsesViews(model: WorkshopModel): boolean {
  // Wszystkie modele Gemini (nano/flash/pro) — referencja jest u nich tania, więc
  // ujęcia 3/4·profil idą do min jako dodatkowe refy tożsamości. Tylko gpt (droga
  // ref $0.0123 ×81) rezygnuje z nich świadomie.
  return model !== "gpt";
}

/**
 * JEDNO ŹRÓDŁO LISTY REFERENCJI dla targetu — kolejność, role i nazwy „refN".
 * Biorą z niej WSZYSCY: sync (generateWorkshopImage) i OBA submity batcha
 * (submitOpenAI/submitGemini) składają tablicę obrazów `refs.map(r => r.buffer)`,
 * a prompt dostaje TĘ SAMĄ listę (patrz kontrakt referencji w workshopCatalog.ts).
 * Dzięki temu buforów NIE DA SIĘ rozjechać z promptem: kolejność jest opisana
 * dokładnie tam, gdzie powstaje.
 *
 * DOBÓR (świadomy, nie zapominalstwo):
 *  • „anchor"            → [charRef…] — wgrane zdjęcia osoby (puste = kotwica z opisu);
 *  • ujęcia (3/4/profil) → [anchor, charRef…] — zdjęcia trzymają tożsamość przy obrocie
 *    głowy; to 2 obrazy na projekt, więc koszt referencji jest tu bez znaczenia;
 *  • miny (81)           → [anchor] + ujęcia TYLKO na nano (patrz expressionUsesViews).
 *    NIGDY char-refy: zdjęcia osoby docierają do min POŚREDNIO — przez kotwicę i ujęcia,
 *    które z nich powstały. Wpuszczenie ich tu wprost to koszt input ×81 na minę.
 *  • extras (token Zdrowy, pasek VS) → [SAMA kotwica]: targety frontalne, więc ujęcia
 *    boczne nic nie wnoszą, a tożsamość niesie kotwica (jak w minach — bez char-refów);
 *  • sylwetki (body_*) → [kotwica, charRef…, bodyRef…] — kotwica daje twarz, char-refy
 *    trzymają rysy przy pełnej figurze, a osobne body-refy prowadzą dolną część i strój;
 *    kilka referencji na projekt, więc ich koszt jest tu bez znaczenia (nie ×81 jak miny);
 *  • tokeny POCHODNE → [token POPRZEDNIEGO STANU] — kaskada Zdrowy → Ranny →
 *    Ciężko ranny → Martwy: rany narastają na poprzednich, kompozycja jedna
 *    (readParentTokenBuffer rzuca z nazwą brakującego rodzica).
 * `model` jest WYMAGANY, bo dobór refów min od niego zależy — nie domyślaj się.
 * Brakujące pliki referencji/ujęć są pomijane po cichu (patrz readers wyżej), więc
 * nazwy zawsze numerują obrazy FAKTYCZNIE wysłane — nigdy metadane bez pliku.
 */
export function workshopRefsFor(
  project: WorkshopProject,
  target: string,
  model: WorkshopModel,
): WorkshopRef[] {
  const parts: { buffer: Buffer; role: WorkshopRefRole }[] = [];
  if (target === "anchor") {
    for (const buffer of readReferenceBuffers(project)) parts.push({ buffer, role: "charRef" });
  } else if (isAnchorViewTarget(target)) {
    parts.push({ buffer: readAnchorBuffer(project), role: "anchor" });
    for (const buffer of readReferenceBuffers(project)) parts.push({ buffer, role: "charRef" });
  } else if (isStyleBoardTarget(target)) {
    // Plansza stylu = txt2img z samego {STYL} — ŻADNYCH referencji (celowo:
    // jakikolwiek obraz sugerowałby kontent, a plansza ma nieść czystą technikę).
  } else if (isExtraTarget(target)) {
    parts.push({
      buffer: isDerivedTokenTarget(target)
        ? readParentTokenBuffer(project, target)
        : readAnchorBuffer(project),
      role: "anchor",
    });
  } else if (isBodyTarget(target)) {
    // SYLWETKI NIE DOSTAJĄ CHAR-REFÓW (zdjęć osoby) — jak miny: tożsamość dojeżdża
    // POŚREDNIO przez kotwicę (a dla póz pochodnych też przez Stojącą), które z tych
    // zdjęć powstały. Wpuszczenie char-refów wprost do pozy ciągnęłoby kompozycję/
    // pozę ku zdjęciom (memory: „detal z referencji ciągnie pozę"). Twarz niesie
    // kotwica, bryłę/strój — Stojąca i body-refy.
    if (isDerivedBodyTarget(target)) {
      // Poza POCHODNA = [Stojąca, kotwica, (poseRef?)]: Stojąca niesie bryłę/strój/
      // proporcje, kotwica twarz. Pozy CUSTOM z obrazkiem-referencją pozy wpuszczają
      // go (rola „poseRef") — model bierze z niego wyłącznie układ ciała.
      parts.push({ buffer: readBodyBaseBuffer(project, target), role: "bodyBase" });
      parts.push({ buffer: readAnchorBuffer(project), role: "anchor" });
      if (isCustomBodyTarget(target)) {
        const poseRef = readCustomPoseRefBuffer(project, target);
        if (poseRef) parts.push({ buffer: poseRef, role: "poseRef" });
      }
    } else {
      // KORZEŃ („Stojąca") = [kotwica, bodyRef…]: kotwica niesie twarz/tożsamość
      // (sama powstała ze zdjęć), body-refy (WŁASNA lista) prowadzą dolną część i
      // strój, których popiersie nie pokazuje.
      parts.push({ buffer: readAnchorBuffer(project), role: "anchor" });
      for (const buffer of readBodyReferenceBuffers(project)) parts.push({ buffer, role: "bodyRef" });
    }
  } else if (isNsfwTarget(target)) {
    // SEKCJA NSFW (Grok / Qwen). Dwie rodziny — i RÓŻNA liczba referencji per model.
    //
    // QWEN (Runware) DOSTAJE JEDNĄ KANWĘ. Nie jest to oszczędność, tylko wynik pomiaru
    // (2026-08-04, stały seed, projekty „bak" i „catti"): druga referencja — bliski
    // portret kotwicy — psuła u Qwena trzy rzeczy naraz:
    //   • KADR: model godził dwa kadry i ucinał sylwetkę w połowie ud;
    //   • STYL: schodził z kreski projektu na własny, gładki render;
    //   • WKLEJKĘ: potrafił wrenderować kotwicę w róg obrazu jako panel/inset.
    // Z jedną referencją (gotowa sylwetka) wszystkie trzy znikały, a obraz był 45%
    // tańszy i dwa razy szybszy ($0.0126/17 s vs $0.0206/31 s). Tożsamość i tak
    // pochodzi POŚREDNIO z kotwicy — sylwetka sama z niej powstała.
    // Grok tego problemu nie ma, więc zostaje przy dwóch referencjach.
    const oneCanvas = model === "qwen";
    if (isNsfwNudeTarget(target)) {
      // WARIANT NAGI = [bodyBase (UBRANA sylwetka tej samej pozy), (kotwica)]: model
      // zdejmuje strój, trzymając pozę/bryłę/kadr z bazy. Bez char-refów (jak sylwetki).
      parts.push({ buffer: readNsfwNudeBaseBuffer(project, target), role: "bodyBase" });
      if (!oneCanvas) parts.push({ buffer: readAnchorBuffer(project), role: "anchor" });
    } else {
      // JAWNA POZA: [kotwica, (Stojąca?)] — kotwica niesie twarz, „Stojąca" bryłę.
      // Na qwenie ODWROTNIE: gdy „Stojąca" istnieje, jedzie SAMA jako kanwa do edycji
      // pozy; bez niej zostaje sama kotwica (nie ma z czego edytować).
      const standing = project.bodies?.[BODY_ROOT_ID];
      // „Stojąca" jest korzeniem (readBodyBaseBuffer rzuca dla korzenia) — czytamy jej
      // ORYGINAŁ Z TŁEM wprost (referenceFileOf), jak inne bazy.
      const standingBuffer = standing
        ? fs.readFileSync(path.join(imagesDir(), referenceFileOf(standing)))
        : null;
      if (oneCanvas && standingBuffer) {
        parts.push({ buffer: standingBuffer, role: "bodyBase" });
      } else {
        parts.push({ buffer: readAnchorBuffer(project), role: "anchor" });
        if (standingBuffer) parts.push({ buffer: standingBuffer, role: "bodyBase" });
      }
      // WŁASNA poza NSFW z obrazkiem-referencją pozy: dokładamy go NA KOŃCU (rola
      // „poseRef" — model bierze z niego wyłącznie układ ciała). Idzie także na
      // qwenie, mimo zasady jednej kanwy: bez tego obrazka poza jest nie do oddania,
      // a prompt wprost zabrania go rysować (patrz workshopNsfwPosePrompt).
      if (isNsfwCustomPoseTarget(target)) {
        const poseRef = readCustomPoseRefBuffer(project, target);
        if (poseRef) parts.push({ buffer: poseRef, role: "poseRef" });
      }
    }
  } else {
    parts.push({ buffer: readAnchorBuffer(project), role: "anchor" });
    if (expressionUsesViews(model)) {
      for (const buffer of readAnchorViewBuffers(project)) parts.push({ buffer, role: "view" });
    }
  }
  return parts.map((p, i) => ({ name: workshopRefName(i), role: p.role, buffer: p.buffer }));
}
