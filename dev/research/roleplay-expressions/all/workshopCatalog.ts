/**
 * Warsztat portretów — KATALOG min i sztywne prompty z manuala
 * (manual_portrety_miny_nano2lite.md). Bez agenta-malarza: treść promptów jest
 * stała, user podmienia tylko opis postaci ({character}) i styl ({STYL}).
 *
 * BARREL: publiczne API rozbite mechanicznie na moduły w `./workshopCatalog/*`
 * (bez zmiany zachowania). Ten plik re-eksportuje je 1:1 — importerzy nie ruszają
 * ścieżek. Wewnętrzne helpery promptów (anchorSceneClause/anchorKeyFooter i
 * helpery referencji) żyją w `./workshopCatalog/refs.ts` i NIE są tu re-eksportowane
 * (nie były publiczne), więc powierzchnia API zostaje identyczna.
 */

export * from "./workshopCatalog/keyColors.js";
export {
  workshopRefName,
  type WorkshopAnchorPromptOpts,
  type WorkshopRefRole,
  type WorkshopRefSpec,
} from "./workshopCatalog/refs.js";
export * from "./workshopCatalog/anchor.js";
export * from "./workshopCatalog/views.js";
export * from "./workshopCatalog/body.js";
export * from "./workshopCatalog/nsfw.js";
export * from "./workshopCatalog/tokens.js";
export * from "./workshopCatalog/extras.js";
export * from "./workshopCatalog/expressions.js";
