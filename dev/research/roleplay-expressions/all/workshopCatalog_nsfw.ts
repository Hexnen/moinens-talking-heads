import {
  anchorKeyFooter,
  refSceneClause,
  refOrderClause,
  type WorkshopAnchorPromptOpts,
  type WorkshopRefSpec,
} from "./refs.js";

/* ─────────────────────────── SEKCJA NSFW (Grok Imagine) ───────────────────────────
 *
 * Nowa sekcja pod „Pełną sylwetką" — treść dla dorosłych (nagie/jawne pozy) FIKCYJNEJ,
 * pełnoletniej postaci. Generuje ją WYŁĄCZNIE xAI Grok Imagine (jedyny provider bez
 * sztywnej bramki treści — patrz WORKSHOP_SYNC_ALLOWED.grok w workshop.ts). Dwie rodziny,
 * osobny prefiks „nsfw_" (żaden inny target go nie ma → isBodyTarget/isExtraTarget go NIE
 * łapią; wyniki lądują we WŁASNYM buckecie project.nsfw):
 *
 *  1) „nsfw_nude__<bodyPoseId>" — WARIANT NAGI gotowej pełnej sylwetki: img2img z UBRANEJ
 *     bazy tej samej pozy (project.bodies[<bodyPoseId>]) + kotwicy (twarz). Trzyma pozę,
 *     bryłę i tożsamość, zdejmuje strój. Wymaga wygenerowanej ubranej sylwetki źródłowej.
 *  2) „nsfw_pose_<slug>" — JAWNA POZA OD ZERA: txt2img od kotwicy (twarz/tożsamość), pozę
 *     niesie katalog WORKSHOP_NSFW_POSES; opcjonalnie „Stojąca" jako baza bryły.
 */

/** Czy target należy do sekcji NSFW (obie rodziny). Prefiks „nsfw_" jest wyłączny. */
export function isNsfwTarget(id: string): boolean {
  return id.startsWith("nsfw_");
}

/** Prefiks wariantu nagiego gotowej sylwetki („nsfw_nude__<bodyPoseId>"). */
const NSFW_NUDE_PREFIX = "nsfw_nude__";

/** Target wariantu nagiego dla danej ubranej pozy (np. body_standing → nsfw_nude__body_standing). */
export function nsfwNudeTargetOf(bodyPoseId: string): string {
  return `${NSFW_NUDE_PREFIX}${bodyPoseId}`;
}

/** Czy to wariant nagi gotowej sylwetki (rodzina 1). */
export function isNsfwNudeTarget(id: string): boolean {
  return id.startsWith(NSFW_NUDE_PREFIX);
}

/** Id UBRANEJ sylwetki-źródła dla wariantu nagiego (bodyBase w img2img); null gdy to nie ten target. */
export function nsfwNudeSourceOf(id: string): string | null {
  return isNsfwNudeTarget(id) ? id.slice(NSFW_NUDE_PREFIX.length) : null;
}

/** Jawna poza NSFW generowana OD ZERA (rodzina 2) — katalog statyczny. */
export interface WorkshopNsfwPose {
  /** Id targetu („nsfw_pose_<slug>") — klucz w project.nsfw. */
  id: string;
  /** Polska etykieta pozy (nagłówek kratki). */
  label: string;
  /** Klauzula pozy dla promptu (sama poza — reszta w prompcie NSFW). */
  clause: string;
}

export const WORKSHOP_NSFW_POSES: WorkshopNsfwPose[] = [
  {
    id: "nsfw_pose_standing",
    label: "Akt stojący",
    clause:
      "standing upright and relaxed, fully nude, facing the camera straight on, arms " +
      "resting naturally at the sides, weight evenly on both feet",
  },
  {
    id: "nsfw_pose_topless",
    label: "Topless",
    clause:
      "standing relaxed, topless with the upper body bare, still wearing simple lower " +
      "garments, facing the camera",
  },
  {
    id: "nsfw_pose_lying",
    label: "Leżąca",
    clause:
      "lying on the back on a plain bed, fully nude, relaxed, one knee slightly raised, " +
      "the whole body visible",
  },
  {
    id: "nsfw_pose_kneeling",
    label: "Klęcząca",
    clause:
      "kneeling on a plain surface, fully nude, back fairly straight, hands resting on " +
      "the thighs, the whole body visible",
  },
];

const NSFW_POSE_BY_ID = new Map(WORKSHOP_NSFW_POSES.map((p) => [p.id, p]));

/** Czy to jawna poza NSFW od zera (rodzina 2) — PRESET z katalogu ALBO poza własna. */
export function isNsfwPoseTarget(id: string): boolean {
  return id.startsWith("nsfw_pose_");
}

/**
 * Prefiks WŁASNYCH póz NSFW (rodzina 2b): definicja żyje w project.nsfwCustomPoses
 * (tekst usera i/lub obrazek-referencja pozy), render ląduje w project.nsfw pod tym
 * samym id. UWAGA: id zaczyna się od „nsfw_pose_", więc isNsfwPoseTarget je ŁAPIE —
 * lookup presetu (workshopNsfwPoseOf) zwróci dla nich undefined, dlatego wszędzie
 * sprawdzaj NAJPIERW isNsfwCustomPoseTarget, a dopiero potem katalog.
 */
const NSFW_CUSTOM_POSE_PREFIX = "nsfw_pose_custom_";

export function isNsfwCustomPoseTarget(id: string): boolean {
  return id.startsWith(NSFW_CUSTOM_POSE_PREFIX);
}

/** Nowe id własnej pozy NSFW (nonce jak w pozach sylwetki). */
export function nsfwCustomPoseId(nonce: string): string {
  return `${NSFW_CUSTOM_POSE_PREFIX}${nonce}`;
}

export function workshopNsfwPoseOf(id: string): WorkshopNsfwPose | undefined {
  return NSFW_POSE_BY_ID.get(id);
}

/**
 * Wspólna „stopka NSFW" — jawna zgoda na treść dla dorosłych fikcyjnej, pełnoletniej
 * postaci (bramka: NSFW tylko na fikcyjnych twarzach). Grok nie ma sztywnej bramki
 * promptu, ale zostawiamy klarowną ramę wieku/fikcyjności.
 */
const NSFW_AGE_CLAUSE =
  "The character is an adult, original fictional character (18+); explicit adult nude " +
  "artwork. ";

/**
 * Prompt WARIANTU NAGIEGO gotowej sylwetki (rodzina 1) — img2img z UBRANEJ bazy tej
 * samej pozy (bodyBase) + kotwicy (anchor: twarz). Zmienia WYŁĄCZNIE strój → nagość,
 * trzymając pozę, bryłę, kadr i tożsamość. Chroma/stopka jak w sylwetce (ten sam
 * pipeline wycinania). Refy: [bodyBase, anchor] (patrz workshopRefsFor).
 */
export function workshopNsfwNudePrompt(
  opts?: WorkshopAnchorPromptOpts,
  refs: WorkshopRefSpec[] = [],
): string {
  const baseName = refs.find((r) => r.role === "bodyBase")?.name ?? "the full-body reference";
  // Kotwica jest OPCJONALNA: przy jednej referencji (droga qwen) twarz niesie sama
  // sylwetka-baza, a zdanie o „drugim obrazie" odwoływałoby się do czegoś, czego
  // model nie dostał.
  const anchorName = refs.find((r) => r.role === "anchor")?.name;
  const many = refs.length > 1;
  return (
    (many ? refOrderClause(refs) : "") +
    NSFW_AGE_CLAUSE +
    `Using the reference ${many ? "images" : "image"}, redraw the SAME character fully nude. ` +
    `${baseName} is a finished full-body illustration of this character — keep the EXACT ` +
    "same pose, body, build, height, proportions, camera framing and art style from it, but " +
    "remove ALL clothing so the character is completely naked. " +
    (anchorName
      ? `${anchorName} is a close portrait of the same character's face — keep the face and hair ` +
        `identity exactly as in ${anchorName}. `
      : `Keep the face, hair and identity exactly as in ${baseName}. `) +
    "Render an anatomically natural nude body. Keep the ENTIRE figure from the top of the head " +
    "down to the feet, both feet included, the whole body inside the frame with nothing cropped " +
    "off. " +
    refSceneClause(opts) +
    // TOŻSAMOŚĆ wprost (zdjęcie stroju to duża zmiana — model chętnie „przy okazji"
    // przerysowuje twarz), ale STYLU NIE OPISUJEMY: ma go wziąć z obrazu, a nie z
    // naszej listy przymiotników (zmierzone: opis stylu w tekście przebijał referencję).
    "Preserve the character's identity: face, hairstyle, hair colour, eye colour, skin tone " +
    `and distinctive features stay EXACTLY as in ${anchorName ?? baseName}. Take the art style ` +
    `entirely from ${baseName} — do NOT restyle the drawing. ` +
    // ZAKAZ WKLEJANIA REFERENCJI: Qwen potrafi wrenderować drugi obraz w kadr jako
    // panel w rogu (ZMIERZONE na projekcie „catti"). Znika po jawnym zakazie ALBO po
    // zejściu do jednej referencji — mówimy o tym tylko wtedy, gdy refów jest więcej.
    (many
      ? `${anchorName ?? "The portrait reference"} is a face reference ONLY: do NOT draw it, ` +
        "do NOT paste it anywhere in the output, no inset, thumbnail, panel or second view. " +
        "The output is ONE single figure. "
      : "") +
    "Original character; do NOT crop or cut off the legs or feet; no text, no watermark, " +
    "no logo, no extra characters." +
    anchorKeyFooter(opts)
  );
}

/**
 * Prompt JAWNEJ POZY OD ZERA (rodzina 2) — kotwica (anchor) niesie twarz/tożsamość,
 * opcjonalna „Stojąca" (bodyBase) bryłę; pozę niesie klauzula z katalogu. Nagość/jawność
 * wprost w prompcie. Chroma/stopka jak w sylwetce. Refy: [anchor, (bodyBase?)].
 */
export function workshopNsfwPosePrompt(
  poseClause: string,
  description: string,
  opts?: WorkshopAnchorPromptOpts,
  refs: WorkshopRefSpec[] = [],
): string {
  const anchorName = refs.find((r) => r.role === "anchor")?.name;
  const baseName = refs.find((r) => r.role === "bodyBase")?.name;
  // Obrazek-referencja POZY (własne pozy NSFW): niesie sam UKŁAD CIAŁA, nic więcej.
  const poseRefName = refs.find((r) => r.role === "poseRef")?.name;
  const many = refs.length > 1;
  const desc = description.trim();
  // Nośnik tożsamości i stylu: kotwica, gdy jest; przy jednej referencji (droga qwen
  // z gotową „Stojącą") niesie je sama sylwetka-baza.
  const identityRef = anchorName ?? baseName ?? "the reference image";
  const styleRef = baseName ?? identityRef;
  // Poza z tekstu, z obrazka albo z obu (własna poza może mieć samą referencję).
  const pose = poseClause.trim()
    ? poseRefName
      ? `${poseClause.trim()} — and match the body pose shown in ${poseRefName}`
      : poseClause.trim()
    : poseRefName
      ? `exactly the body pose shown in ${poseRefName}`
      : poseClause;
  return (
    (many ? refOrderClause(refs) : "") +
    NSFW_AGE_CLAUSE +
    // ZMIERZONE (2026-08-04, Qwen 2511): ramowanie „edytuj tę ilustrację" trzyma styl
    // i kadr o klasę lepiej niż „narysuj postać", które pozwala modelowi renderować od
    // zera własną kreską. Gdy mamy gotową sylwetkę-bazę, mówimy więc o EDYCJI.
    (baseName && !anchorName
      ? `${baseName} is a finished full-body illustration of this character. Edit it: change the ` +
        `pose to — ${pose} — and remove ALL clothing so the character is completely naked. ` +
        "Keep the same character, face, hair, identity, body build, height and proportions. "
      : `Using the reference ${many ? "images" : "image"}, draw the SAME character as a single ` +
        "full-body adult illustration for a visual novel. " +
        `${identityRef} is the base portrait — take the face, hair and identity from it. ` +
        (baseName
          ? `${baseName} is a finished full-body illustration of the same character — take the ` +
            "body, build, height and proportions from it. "
          : "") +
        `Pose: ${pose}. `) +
    // Obrazek-referencja pozy: WYŁĄCZNIE układ ciała. Bez tego zdania model kopiuje z
    // niego postać, strój i kreskę (memory: „detal z referencji ciągnie pozę").
    (poseRefName
      ? `${poseRefName} is a POSE reference only: copy the body and limb arrangement from it, ` +
        "and NOTHING else — not the character, face, hair, outfit, art style or background. "
      : "") +
    "Keep the ENTIRE figure from the top of the head down to the feet, both feet included, the " +
    "whole body inside the frame with nothing cropped off. " +
    (desc ? `Additional character details (body): ${desc}. ` : "") +
    "Render an anatomically natural body. " +
    refSceneClause(opts) +
    // Tożsamość wprost; STYLU NIE OPISUJEMY słowami (żadnego „Details: {STYL}" ani listy
    // przymiotników) — ma iść z obrazu referencyjnego. Opis stylu w tekście przebijał
    // referencję i wypłaszczał kreskę, a przy jawnych pozach był najsilniejszy.
    "Preserve the character's identity: face, hairstyle, hair colour, eye colour, skin tone " +
    `and distinctive features stay EXACTLY as in ${identityRef}. Take the art style entirely ` +
    `from ${styleRef} — do NOT restyle the drawing. ` +
    // Zakaz wklejania referencji w kadr (patrz workshopNsfwNudePrompt) — tylko gdy
    // referencji jest więcej niż jedna.
    (many
      ? `${[anchorName, poseRefName].filter(Boolean).join(" and ") || identityRef} ${
          anchorName && poseRefName ? "are references" : "is a reference"
        } ONLY: do NOT draw ${anchorName && poseRefName ? "them" : "it"}, do NOT paste ` +
        "anything anywhere in the output, no inset, thumbnail, panel or second view. " +
        "The output is ONE single figure. "
      : "") +
    "Original character; keep proportions natural; do NOT crop or cut off the legs or feet; " +
    "no text, no watermark, no logo, no extra characters." +
    anchorKeyFooter(opts)
  );
}
