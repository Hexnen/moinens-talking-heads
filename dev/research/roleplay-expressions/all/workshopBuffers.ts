import fs from "node:fs";
import path from "node:path";
import {
  imagesDir,
  workshopBodyReferences,
  workshopCustomPoses,
  workshopNsfwCustomPoses,
  workshopReferences,
} from "./workshopStore.js";
import { referenceFileOf } from "./workshopImages.js";
import {
  WORKSHOP_ANCHOR_VIEWS,
  nsfwNudeSourceOf,
  workshopBodyParentOf,
  workshopBodyPoseOf,
  workshopTokenParentOf,
  workshopVttTokenOf,
} from "./workshopCatalog.js";
import type { WorkshopProject } from "./workshopTypes.js";

/** Bajty aktualnej kotwicy projektu (referencja edycji min) — rzuca, gdy brak.
 *  Zwraca ORYGINAŁ Z TŁEM, jeśli jest (patrz referenceFileOf). */
export function readAnchorBuffer(project: WorkshopProject): Buffer {
  if (!project.anchor) throw new Error("Najpierw wygeneruj portret bazowy (kotwicę).");
  return fs.readFileSync(path.join(imagesDir(), referenceFileOf(project.anchor)));
}

/**
 * Bajty tokenu-RODZICA danego stanu (kaskada: Zdrowy → Ranny → Ciężko ranny →
 * Martwy — każdy stan jest edycją POPRZEDNIEGO, patrz WorkshopVttToken.parent).
 * Jak kotwica: ORYGINAŁ sprzed przycięcia do okręgu (referenceFileOf) — model
 * ma dostać pełny kwadrat z tłem, nie wycinek z przezroczystymi rogami.
 * Rzuca czytelnie (z NAZWĄ brakującego stanu), gdy rodzica jeszcze nie ma.
 */
export function readParentTokenBuffer(project: WorkshopProject, target: string): Buffer {
  const parentId = workshopTokenParentOf(target);
  if (!parentId) throw new Error(`Token ${target} nie ma rodzica w kaskadzie stanów.`);
  const gen = project.extras?.[parentId];
  if (!gen) {
    const parent = workshopVttTokenOf(parentId);
    throw new Error(
      `Najpierw wygeneruj token „${parent?.label ?? parentId}” — stany powstają kaskadą ` +
        "(Zdrowy → Ranny → Ciężko ranny → Martwy), każdy z poprzedniego.",
    );
  }
  return fs.readFileSync(path.join(imagesDir(), referenceFileOf(gen)));
}

/**
 * Bufor SYLWETKI-BAZY („Stojąca") dla pozy pochodnej (kaskada: reszta póz powstaje
 * ze Stojącej + kotwicy). Jak kotwica/token — ORYGINAŁ Z TŁEM (referenceFileOf),
 * żeby przy chromie klucz doszedł do modelu. Rzuca czytelnie z NAZWĄ bazy, gdy
 * Stojącej jeszcze nie ma.
 */
export function readBodyBaseBuffer(project: WorkshopProject, target: string): Buffer {
  const parentId = workshopBodyParentOf(target);
  if (!parentId) throw new Error(`Poza ${target} nie ma sylwetki-bazy w kaskadzie.`);
  const gen = project.bodies?.[parentId];
  if (!gen) {
    const parent = workshopBodyPoseOf(parentId);
    throw new Error(
      `Najpierw wygeneruj sylwetkę „${parent?.label ?? parentId}” — pozostałe pozy powstają z niej.`,
    );
  }
  return fs.readFileSync(path.join(imagesDir(), referenceFileOf(gen)));
}

/**
 * Bufor UBRANEJ sylwetki-źródła dla wariantu nagiego NSFW („nsfw_nude__<bodyPoseId>"):
 * bierze GOTOWĄ ubraną sylwetkę tej samej pozy z project.bodies i podaje jako bodyBase
 * do img2img (Grok zdejmuje strój, trzyma pozę/bryłę). ORYGINAŁ Z TŁEM (referenceFileOf)
 * jak inne bazy — klucz musi dojść do modelu. Rzuca czytelnie, gdy ubranej sylwetki brak.
 */
export function readNsfwNudeBaseBuffer(project: WorkshopProject, target: string): Buffer {
  const sourceId = nsfwNudeSourceOf(target);
  if (!sourceId) throw new Error(`Target ${target} nie jest wariantem nagim sylwetki.`);
  const gen = project.bodies?.[sourceId];
  if (!gen) {
    const pose = workshopBodyPoseOf(sourceId);
    throw new Error(
      `Najpierw wygeneruj UBRANĄ sylwetkę „${pose?.label ?? sourceId}” — wariant nagi powstaje z niej.`,
    );
  }
  return fs.readFileSync(path.join(imagesDir(), referenceFileOf(gen)));
}

/**
 * Bufory DODATKOWYCH ujęć kotwicy (3/4, profil — kolejność katalogu) jako EXTRA
 * referencje edycji min: przy poluzowanej pozie głowy trzymają jej bryłę i rysy
 * z innych kątów. Jak kotwica — wersje Z TŁEM (referenceFileOf). Brakujące/
 * uszkodzone pliki są pomijane — miny działają też bez ujęć (sama kotwica).
 */
export function readAnchorViewBuffers(project: WorkshopProject): Buffer[] {
  const out: Buffer[] = [];
  for (const view of WORKSHOP_ANCHOR_VIEWS) {
    if (view.id === "anchor") continue;
    const gen = project.views?.[view.id];
    if (!gen) continue;
    try {
      out.push(fs.readFileSync(path.join(imagesDir(), referenceFileOf(gen))));
    } catch {
      /* plik zniknął — mina pojedzie bez tego ujęcia */
    }
  }
  return out;
}
/**
 * Bajty WSZYSTKICH referencji postaci w kolejności listy ([0] = główna) — pusta
 * tablica, gdy brak referencji. Brakujące/uszkodzone pliki POMIJAMY po cichu
 * (jak readAnchorViewBuffers): metadana bez pliku nie może wysypać generacji.
 */
export function readReferenceBuffers(project: WorkshopProject): Buffer[] {
  const out: Buffer[] = [];
  for (const ref of workshopReferences(project)) {
    try {
      out.push(fs.readFileSync(path.join(imagesDir(), ref.image)));
    } catch {
      /* plik zniknął — kotwica/ujęcie pojedzie bez tej referencji */
    }
  }
  return out;
}
/**
 * Bajty WSZYSTKICH referencji sylwetki w kolejności listy ([0] = główna) — pusta
 * tablica, gdy brak. Brakujące/uszkodzone pliki POMIJAMY po cichu (jak
 * readReferenceBuffers): metadana bez pliku nie może wysypać generacji.
 */
export function readBodyReferenceBuffers(project: WorkshopProject): Buffer[] {
  const out: Buffer[] = [];
  for (const ref of workshopBodyReferences(project)) {
    try {
      out.push(fs.readFileSync(path.join(imagesDir(), ref.image)));
    } catch {
      /* plik zniknął — sylwetka pojedzie bez tej referencji */
    }
  }
  return out;
}
/**
 * Bufor obrazka-referencji POZY dla pozy custom (rola „poseRef") — model bierze
 * z niego WYŁĄCZNIE układ ciała. null, gdy pozy nie ma, nie ma referencji albo
 * plik zniknął (błąd odczytu łykamy po cichu, jak readAnchorViewBuffers).
 */
export function readCustomPoseRefBuffer(project: WorkshopProject, target: string): Buffer | null {
  // Szukamy w OBU listach póz własnych: sylwetkowych („body_custom_*") i NSFW
  // („nsfw_pose_custom_*") — id są rozłączne, więc jedno przeszukanie wystarczy.
  const pose =
    workshopCustomPoses(project).find((c) => c.id === target) ??
    workshopNsfwCustomPoses(project).find((c) => c.id === target);
  if (!pose?.reference) return null;
  try {
    return fs.readFileSync(path.join(imagesDir(), pose.reference));
  } catch {
    return null; // plik zniknął — poza pojedzie bez obrazka-referencji
  }
}
