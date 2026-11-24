import { deleteGenImages, readWorkshopProject, writeProject } from "./workshopStore.js";
import { alignLineage } from "./workshopLineage.js";
import {
  isAnchorViewTarget,
  isBodyTarget,
  isExtraTarget,
  isNsfwTarget,
} from "./workshopCatalog.js";
import type { WorkshopGen, WorkshopProject } from "./workshopTypes.js";

/**
 * Skasuj pojedynczą komórkę (albo kotwicę — target "anchor") wraz z plikiem obrazu
 * ORAZ całą historią targetu (pliki + wpis) — pełne czyszczenie komórki.
 */
export function deleteWorkshopCell(slug: string, target: string): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  if (target === "anchor") {
    deleteGenImages(p.anchor);
    p.anchor = null;
  } else if (isAnchorViewTarget(target)) {
    deleteGenImages(p.views?.[target]);
    if (p.views) delete p.views[target];
  } else if (isExtraTarget(target)) {
    deleteGenImages(p.extras?.[target]);
    if (p.extras) delete p.extras[target];
  } else if (isBodyTarget(target)) {
    deleteGenImages(p.bodies?.[target]);
    if (p.bodies) delete p.bodies[target];
  } else if (isNsfwTarget(target)) {
    deleteGenImages(p.nsfw?.[target]);
    if (p.nsfw) delete p.nsfw[target];
  } else {
    deleteGenImages(p.cells[target]);
    delete p.cells[target];
  }
  // Cała historia targetu — pliki + wpis (komórka znika w całości). ŚWIADOME:
  // kasujemy WSZYSTKIE rodowody tego targetu (nie tylko dopasowane do aktywnej
  // kotwicy) — „usuń komórkę" ma czyścić ją do zera, nie tylko bieżący rodowód.
  if (p.history?.[target]) {
    for (const g of p.history[target]) deleteGenImages(g);
    delete p.history[target];
  }
  writeProject(p);
  return p;
}

/**
 * Ustaw starszą wersję (z history[target]) jako aktywną — SWAP: dotychczasowy
 * aktywny gen wraca do historii (na początek), wybrany wpis staje się aktywny
 * (anchor/views/cells wg targetu). Pliki NIETKNIĘTE (tylko przepięcie wskaźników).
 * Zła para target/image → wyjątek (trasa zwraca 404).
 */
export function activateWorkshopVersion(
  slug: string,
  target: string,
  image: string,
): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  const list = p.history?.[target];
  const idx = list ? list.findIndex((g) => g.image === image) : -1;
  if (!list || idx < 0) {
    throw new Error(`Wersja "${image}" nie istnieje w historii targetu "${target}".`);
  }
  const chosen = list[idx];
  // Bieżący aktywny gen (wg targetu) — trafi do historii na początek.
  let active: WorkshopGen | null;
  if (target === "anchor") active = p.anchor;
  else if (isAnchorViewTarget(target)) active = p.views?.[target] ?? null;
  else if (isExtraTarget(target)) active = p.extras?.[target] ?? null;
  else if (isBodyTarget(target)) active = p.bodies?.[target] ?? null;
  else if (isNsfwTarget(target)) active = p.nsfw?.[target] ?? null;
  else active = p.cells[target] ?? null;
  // Wybrany wypada z historii; aktywny wchodzi na początek (najnowsza pierwsza).
  list.splice(idx, 1);
  if (active) list.unshift(active);
  p.history![target] = list;
  // Wybrany → aktywny.
  if (target === "anchor") {
    p.anchor = chosen;
  } else if (isAnchorViewTarget(target)) {
    p.views = p.views || {};
    p.views[target] = chosen;
  } else if (isExtraTarget(target)) {
    p.extras = p.extras || {};
    p.extras[target] = chosen;
  } else if (isBodyTarget(target)) {
    p.bodies = p.bodies || {};
    p.bodies[target] = chosen;
  } else if (isNsfwTarget(target)) {
    p.nsfw = p.nsfw || {};
    p.nsfw[target] = chosen;
  } else {
    p.cells[target] = chosen;
  }
  // Przełączenie KOTWICY przełącza cały zestaw na jej rodowód (miny + ujęcia).
  const overflow = target === "anchor" ? alignLineage(p) : [];
  writeProject(p);
  for (const g of overflow) deleteGenImages(g);
  return p;
}
