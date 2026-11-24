import {
  anchorKeyFooter,
  anchorSceneClause,
  refOrderClause,
  type WorkshopAnchorPromptOpts,
  type WorkshopRefSpec,
} from "./refs.js";

/**
 * BAZOWA POZA kotwicy — jedno źródło definicji dla obu wariantów promptu (opis /
 * referencja). Zdefiniowana DOKŁADNIE i replikowalnie (stałe kąty i kierunek),
 * żeby reroll kotwicy trzymał tę samą kompozycję: barki lekko obrócone (nie
 * sztywny en face), twarz delikatnie za nimi, ale spojrzenie prosto w kamerę.
 */
const ANCHOR_POSE =
  "Pose (exact, repeatable): shoulders and upper body rotated about 20 degrees to the " +
  "subject's left, so the right shoulder is slightly closer to the camera; head turned " +
  "about 10 degrees in the same direction; eyes looking straight into the camera. " +
  "Neutral calm expression with a relaxed mouth. ";

/**
 * Prompt kotwicy (portret bazowy) — manual, CZĘŚĆ A, Opcja 1. Stała kolejność
 * gpt-image-2: zastosowanie → scena/tło → temat → detale → ograniczenia.
 */
export function workshopAnchorPrompt(
  character: string,
  style: string,
  opts?: WorkshopAnchorPromptOpts,
): string {
  return (
    "Character portrait for a visual novel, illustration. " +
    anchorSceneClause(opts) +
    `Subject: ${character}, shown from the chest up, eye-level, centered. ` +
    ANCHOR_POSE +
    `Details: ${style}; clean line, consistent character design; ` +
    "subtle natural facial asymmetry, lively expressive eyes. " +
    "Constraints: keep proportions natural; original character; avoid caricature; " +
    "no puffy or bloated face, no plastic airbrushed skin, no flat emotionless eyes; " +
    "no text, no watermark, no logo, no extra characters." +
    anchorKeyFooter(opts)
  );
}

/**
 * Wariant promptu kotwicy Z REFERENCJAMI — gdy user wgrał zdjęcia postaci, kotwica
 * powstaje na ich podstawie (podobieństwo osoby), a nie czysto z opisu.
 * Struktura jak workshopAnchorPrompt (zastosowanie → scena → temat → detale →
 * ograniczenia), ale otwiera instrukcją użycia referencji, a {character} służy
 * doprecyzowaniu (np. stroju). Dodatkowy constraint pilnuje tożsamości twarzy.
 * KILKA referencji = kilka zdjęć TEJ SAMEJ osoby (różne kąty/światło/chwile):
 * model ma je scalić w jedną tożsamość, a w razie rozbieżności faworyzować ref1
 * (referencję główną — pozycja [0] listy, patrz kontrakt referencji wyżej).
 */
export function workshopAnchorFromReferencePrompt(
  character: string,
  style: string,
  opts?: WorkshopAnchorPromptOpts,
  refs: WorkshopRefSpec[] = [],
): string {
  const many = refs.length > 1;
  const refIntro = many
    ? refOrderClause(refs) +
      "They ALL show the SAME person from different angles, lighting and moments. Using them, " +
      "create a character portrait of that person for a visual novel, illustration. Combine them " +
      `into one coherent likeness; where they disagree, favour ${refs[0].name}. ` +
      "Ignore differences of camera, lighting and background between them. "
    : "Using the reference image, create a character portrait of the SAME person for a " +
      "visual novel, illustration. ";
  return (
    refIntro +
    anchorSceneClause(opts) +
    `Subject: ${character}, shown from the chest up, eye-level, centered. ` +
    ANCHOR_POSE +
    `Details: ${style}; clean line, consistent character design; ` +
    "subtle natural facial asymmetry, lively expressive eyes. " +
    `Constraints: keep the same facial identity and likeness as the reference ${
      many ? "images" : "image"
    }; ` +
    "keep proportions natural; original character; avoid caricature; " +
    "no puffy or bloated face, no plastic airbrushed skin, no flat emotionless eyes; " +
    "no text, no watermark, no logo, no extra characters." +
    anchorKeyFooter(opts)
  );
}
