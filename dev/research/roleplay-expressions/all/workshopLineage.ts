import { HISTORY_CAP } from "./workshopStore.js";
import {
  isAnchorViewTarget,
  isBodyTarget,
  isExtraTarget,
  isNsfwTarget,
} from "./workshopCatalog.js";
import type { WorkshopGen, WorkshopProject } from "./workshopTypes.js";

/**
 * Dopasowanie CAŁEGO zestawu do aktywnej kotwicy (rodowód): dla każdego ujęcia
 * i miny wybierz najnowszą wersję wygenerowaną z aktualnej kotwicy (albo
 * bez-rodowodową — stare projekty); resztę schowaj do historii. Brak wersji dla
 * tej kotwicy = komórka pusta (wróci po przełączeniu kotwicy z powrotem).
 * Mutuje projekt w miejscu; zwraca pliki wycięte capem historii (do kasacji
 * PO zapisie). Wołane przy każdej zmianie aktywnej kotwicy (reroll/activate).
 */
export function alignLineage(p: WorkshopProject): WorkshopGen[] {
  const anchorImg = p.anchor?.image ?? null;
  // Dopasowanie DWUPOZIOMOWE (polerka #2): najpierw DOKŁADNY rodowód, dopiero
  // potem legacy (anchorImage null — stare generacje pasują wszędzie). Bez tego
  // aktywna wersja legacy maskowałaby istniejącą wersję z rodowodu nowej kotwicy.
  const exact = (g: WorkshopGen) => g.anchorImage === anchorImg;
  const legacy = (g: WorkshopGen) => g.anchorImage == null;
  const overflow: WorkshopGen[] = [];
  const targets = new Set<string>([
    ...Object.keys(p.views || {}),
    ...Object.keys(p.cells),
    ...Object.keys(p.extras || {}),
    ...Object.keys(p.bodies || {}),
    ...Object.keys(p.nsfw || {}),
    ...Object.keys(p.history || {}),
  ]);
  targets.delete("anchor");
  for (const target of targets) {
    const isView = isAnchorViewTarget(target);
    const isExtra = isExtraTarget(target);
    const isBody = isBodyTarget(target);
    const isNsfw = isNsfwTarget(target);
    const active = isView
      ? p.views?.[target] ?? null
      : isExtra
        ? p.extras?.[target] ?? null
        : isBody
          ? p.bodies?.[target] ?? null
          : isNsfw
            ? p.nsfw?.[target] ?? null
            : p.cells[target] ?? null;
    if (active && exact(active)) continue; // już z tego rodowodu
    const hist = p.history?.[target] || [];
    // Najnowsza z DOKŁADNYM rodowodem; gdy brak — aktywna legacy zostaje,
    // a w ostateczności awansuje najnowsza legacy z historii.
    let idx = hist.findIndex(exact);
    if (idx < 0 && active && legacy(active)) continue;
    if (idx < 0) idx = hist.findIndex(legacy);
    const chosen = idx >= 0 ? hist.splice(idx, 1)[0] : null;
    if (active) hist.unshift(active); // dotychczasowa aktywna → historia
    if (chosen) {
      if (isView) (p.views = p.views || {})[target] = chosen;
      else if (isExtra) (p.extras = p.extras || {})[target] = chosen;
      else if (isBody) (p.bodies = p.bodies || {})[target] = chosen;
      else if (isNsfw) (p.nsfw = p.nsfw || {})[target] = chosen;
      else p.cells[target] = chosen;
    } else if (isView) {
      if (p.views) delete p.views[target];
    } else if (isExtra) {
      if (p.extras) delete p.extras[target];
    } else if (isBody) {
      if (p.bodies) delete p.bodies[target];
    } else if (isNsfw) {
      if (p.nsfw) delete p.nsfw[target];
    } else {
      delete p.cells[target];
    }
    if (hist.length) {
      overflow.push(...hist.slice(HISTORY_CAP));
      (p.history = p.history || {})[target] = hist.slice(0, HISTORY_CAP);
    } else if (p.history) {
      delete p.history[target];
    }
  }
  return overflow;
}
