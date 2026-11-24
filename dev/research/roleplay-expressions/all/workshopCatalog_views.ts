import { joinNames, namesOf, refOrderClause, type WorkshopRefSpec } from "./refs.js";

/**
 * Ujęcia portretu bazowego (kotwicy). Front („anchor") to podstawowe ujęcie en
 * face — DNA postaci (patrz workshopAnchorPrompt). Dodatkowe ujęcia („anchor_3q"
 * / „anchor_profile") tej samej twarzy robimy z FRONTU przez images.edit (manual,
 * CZĘŚĆ A, uwaga o dodatkowych kątach): „ta sama postać, nie przeprojektowuj".
 * Miny biorą front ZAWSZE, a dodatkowe ujęcia TYLKO na nano — na gpt referencja
 * kosztuje $0.0123 ×81 (decyzja i liczby: expressionUsesViews w workshop.ts).
 */
export type WorkshopAnchorViewId = "anchor" | "anchor_3q" | "anchor_profile";

export interface WorkshopAnchorView {
  id: WorkshopAnchorViewId;
  /** Polska etykieta ujęcia (nagłówek kratki). */
  label: string;
  /** Klauzula kąta dla promptu edycji; pusta dla frontu (ma własny prompt). */
  clause: string;
}

// Kierunek obrotu ujęć = kierunek bazowej pozy (w lewo postaci): 20° (front) →
// 45° (3/4) → 90° (profil) — spójna drabinka kątów tej samej głowy; na nano ujęcia
// idą potem jako EXTRA referencje min (trzymają bryłę przy poluzowanej pozie głowy).
export const WORKSHOP_ANCHOR_VIEWS: WorkshopAnchorView[] = [
  { id: "anchor", label: "Przód", clause: "" },
  {
    id: "anchor_3q",
    label: "Trzy czwarte",
    clause: "a three-quarter view, head and body turned about 45 degrees to the subject's left",
  },
  {
    id: "anchor_profile",
    label: "Profil",
    clause:
      "a side profile view, the subject turned 90 degrees to their left, " +
      "showing the right side of the face",
  },
];

const ANCHOR_VIEW_BY_ID = new Map<string, WorkshopAnchorView>(
  WORKSHOP_ANCHOR_VIEWS.map((v) => [v.id, v]),
);

/** Ujęcie kotwicy po id (obejmuje też front „anchor"); undefined = nieznane. */
export function workshopAnchorViewOf(id: string): WorkshopAnchorView | undefined {
  return ANCHOR_VIEW_BY_ID.get(id);
}

/** Czy target to DODATKOWE ujęcie kotwicy (3/4 lub profil) — generacja z frontu. */
export function isAnchorViewTarget(id: string): boolean {
  return id === "anchor_3q" || id === "anchor_profile";
}

/**
 * Chudy prompt edycji DODATKOWEGO ujęcia kotwicy (manual, CZĘŚĆ A) — bierze front
 * jako referencję i pokazuje TĘ SAMĄ postać z innego kąta; „nie przeprojektowuj"
 * trzyma tożsamość, styl/strój/tło/światło niesie referencja. Kilka referencji =
 * obok frontu idą wgrane referencje postaci (układ: [anchor, charRef…] — patrz
 * kontrakt referencji wyżej): pilnują tożsamości przy obrocie ORAZ miny.
 * MINA ZE ZDJĘCIA: przy KILKU referencjach wskazujemy JEDNO zdjęcie (pierwszy
 * char-ref, czyli referencję główną) — zdjęcia różnią się minami, więc „odwzoruj
 * wyraz z NICH" byłoby instrukcją sprzeczną (model dostaje N różnych min naraz).
 * Pierwsza referencja = ta sama, którą kotwica ma faworyzować przy rozbieżnościach,
 * więc wyraz twarzy zostaje spójny z całym rodowodem.
 */
export function workshopAnchorViewPrompt(
  viewClause: string,
  refs: WorkshopRefSpec[] = [],
): string {
  const chars = namesOf(refs, "charRef");
  // Wariant mnogi ma sens tylko z char-refami (inaczej nie ma czego opisywać) —
  // bez nich schodzimy do prostego wariantu „sam front", jak dotąd.
  if (refs.length > 1 && chars.length) {
    const base = refs[0].name;
    const rest = chars.slice(1);
    return (
      refOrderClause(refs) +
      `${base} is the base portrait; show the SAME character from ${viewClause}. ` +
      `${joinNames(chars)} ${chars.length > 1 ? "show" : "shows"} the original look of this ` +
      `character — use ${chars.length > 1 ? "them" : "it"} to keep the identity and facial ` +
      "features consistent when the head turns, and reproduce the facial expression from " +
      `${chars[0]} COMPLETELY: apart from the change of viewing angle, the expression ` +
      "(eyes, brows, mouth, overall mood) must match that one photo exactly" +
      (rest.length ? `; ignore the expressions in ${joinNames(rest)}` : "") +
      ". Keep the face, identity, hairstyle, outfit, lighting, background and art style " +
      `exactly as in ${base}; do not redesign the character.`
    );
  }
  return (
    `Using the reference image, show the SAME character from ${viewClause}. ` +
    "Keep the face, identity, hairstyle, outfit, lighting, background and art style " +
    "exactly as in the reference; do not redesign the character."
  );
}
