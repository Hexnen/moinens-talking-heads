/**
 * Warsztat portretów — projekty i generacja BEZ agenta-malarza (czyste prompty
 * z manuala). Projekt = jedna postać: kotwica (portret bazowy) + matryca 81 min.
 * Metadane w data/users/<id>/roleplay/workshop/<slug>.json (zapis atomowy),
 * obrazy w assets/workshop/ (płaskie nazwy [a-z0-9-].webp — serwuje istniejąca
 * trasa /api/roleplay/assets; nonce w nazwie pliku omija cache przeglądarki
 * po rerollu, bo trasa daje Cache-Control na dobę).
 *
 * Ten plik jest BARRELEM: po podziale na moduły-rodzeństwo re-eksportuje całe
 * publiczne API warsztatu, żeby importerzy (trasy, workshopBatch/Queue itd.)
 * dalej pisali `from "./workshop.js"`. Implementacje żyją w workshop*.ts obok.
 */
export * from "./workshopModels.js";
export * from "./workshopTypes.js";
export * from "./workshopStore.js";
export * from "./workshopImages.js";
export * from "./workshopStyles.js";
export * from "./workshopLineage.js";
export * from "./workshopBuffers.js";
export * from "./workshopVersions.js";
export * from "./workshopResult.js";
export * from "./workshopReferences.js";
export * from "./workshopRefs.js";
export * from "./workshopGenerate.js";
