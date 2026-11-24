import {
  anchorKeyFooter,
  anchorSceneClause,
  joinNames,
  namesOf,
  refOrderClause,
  type WorkshopAnchorPromptOpts,
  type WorkshopRefSpec,
} from "./refs.js";

/**
 * PEŁNA SYLWETKA — całą postać (od stóp do głów) generujemy edycją Z KOTWICY,
 * która jest tylko popiersiem: model MUSI dorysować dolną część (nogi, stopy,
 * strój poniżej klatki). Tożsamość niesie kotwica (+ ewentualne zdjęcia osoby,
 * rola „charRef"), a dolną część i strój prowadzą OSOBNE referencje sylwetki
 * (rola „bodyRef", własna lista na projekcie) oraz DODATKOWY OPIS
 * (project.bodyDescription). Kadr pionowy 2:3 jak reszta; przy chromie tło idzie
 * płaskim kluczem (anchorSceneClause), więc sylwetka też wycina się na
 * przezroczystość. Id targetów „body_*" żyją obok min/ujęć/extras; generacje
 * lądują w project.bodies (NIE extras — extras biorą samą kotwicę i są
 * przycinane; sylwetka bierze [anchor, charRef…, bodyRef…] i nie jest cięta).
 *
 * Klauzule póz są BEZPŁCIOWE (jak w matrycy min) — wariant postaci niesie kotwica
 * i opis; klauzula opisuje wyłącznie samą pozę.
 *
 * KASKADA (decyzja usera): „Stojąca" to BAZA — powstaje z kotwicy (popiersie →
 * cała sylwetka) i ustala budowę, wzrost, proporcje i strój. Pozostałe pozy są
 * POCHODNE (pole `parent` = "body_standing"): powstają z gotowej Stojącej (bryła
 * i strój) RAZEM Z KOTWICĄ (twarz), zmieniając WYŁĄCZNIE pozę — inaczej każda
 * poza wymyślałaby dolną część od zera i sylwetki by się rozjeżdżały. Najpierw
 * generujemy Stojącą, potem resztę (gate w trasie/UI jak w kaskadzie tokenów).
 */
export interface WorkshopBodyPose {
  /** Id targetu (np. "body_standing") — klucz w project.bodies. */
  id: string;
  /** Polska etykieta pozy (nagłówek kratki). */
  label: string;
  /** Klauzula pozy dla promptu (sama poza — reszta w prompcie sylwetki). */
  clause: string;
  /**
   * RODZIC w kaskadzie: null = korzeń („Stojąca", z kotwicy); inaczej id sylwetki-
   * bazy, z której TA poza powstaje (dziś zawsze "body_standing"). Referencją pozy
   * pochodnej są bufory RODZICA (bodyBase) + KOTWICY (twarz).
   */
  parent: string | null;
}

export const WORKSHOP_BODY_POSES: WorkshopBodyPose[] = [
  {
    id: "body_standing",
    label: "Stojąca",
    parent: null,
    clause:
      "standing upright and relaxed, facing the camera straight on, arms resting " +
      "naturally at the sides, weight evenly on both feet",
  },
  {
    id: "body_contrapposto",
    label: "Kontrapost",
    parent: "body_standing",
    clause:
      "standing in a relaxed contrapposto — weight shifted onto one leg, hips and " +
      "shoulders gently counter-angled, one hand resting on the hip",
  },
  {
    id: "body_arms_crossed",
    label: "Ręce skrzyżowane",
    parent: "body_standing",
    clause:
      "standing confidently, arms crossed over the chest, feet about shoulder-width " +
      "apart, chin slightly raised",
  },
  {
    id: "body_sitting",
    label: "Siedząca",
    parent: "body_standing",
    clause:
      "seated on a plain simple stool, back fairly straight, hands resting on the " +
      "thighs, the lower legs and feet fully visible",
  },
  {
    id: "body_walking",
    label: "W ruchu",
    parent: "body_standing",
    clause:
      "captured mid-stride, walking toward the camera, one leg forward and the other " +
      "trailing, arms swinging naturally",
  },
  {
    id: "body_action",
    label: "Dynamiczna",
    parent: "body_standing",
    clause:
      "in a dynamic action pose — the body turned at an angle, knees bent and ready to " +
      "move, a strong sense of motion and energy",
  },
];

const BODY_POSE_BY_ID = new Map(WORKSHOP_BODY_POSES.map((p) => [p.id, p]));

/** Korzeń kaskady sylwetek — baza wszystkich póz (presetów i CUSTOM). */
export const BODY_ROOT_ID = "body_standing";

/**
 * Detekcja rodziny sylwetek jest PREFIKSOWA („body_"), nie po statycznej mapie —
 * bo POZY CUSTOM (dodane przez usera, id „body_custom_<nonce>") żyją w projekcie,
 * nie w katalogu. Żaden inny target warsztatu nie zaczyna się od „body_" (tokeny =
 * „token_", miny = „<emocja>_N", ujęcia = „anchor_*"), więc prefiks jest bezpieczny.
 * `workshopBodyPoseOf` zwraca WYŁĄCZNIE presety (custom rozwiązuje się z projektu).
 */
export function workshopBodyPoseOf(id: string): WorkshopBodyPose | undefined {
  return BODY_POSE_BY_ID.get(id);
}

/** Czy target to pełna sylwetka (preset LUB custom) — zapis w project.bodies. */
export function isBodyTarget(id: string): boolean {
  return id.startsWith("body_");
}

/** Czy to poza CUSTOM (definicja w project.customPoses, nie w katalogu). */
export function isCustomBodyTarget(id: string): boolean {
  return id.startsWith("body_custom_");
}

/** Rodzic pozy w kaskadzie: każda poza poza korzeniem (preset pochodny i custom)
 *  powstaje ze „Stojącej"; korzeń i nie-sylwetki → null. */
export function workshopBodyParentOf(id: string): string | null {
  return isBodyTarget(id) && id !== BODY_ROOT_ID ? BODY_ROOT_ID : null;
}

/** Czy poza jest POCHODNA (nie-korzeń) — generacja z gotowej Stojącej + kotwicy.
 *  Obejmuje presety pochodne ORAZ wszystkie pozy custom. */
export function isDerivedBodyTarget(id: string): boolean {
  return isBodyTarget(id) && id !== BODY_ROOT_ID;
}

/**
 * Prompt pełnej sylwetki — edycja z kotwicy (popiersie) rozciągnięta do CAŁEJ
 * postaci. ref1 = kotwica (twarz/tożsamość); char-refy (zdjęcia osoby) trzymają
 * rysy, body-refy (własna lista) i `description` prowadzą dolną część i strój.
 * Chroma i stopka guard jak w kotwicy (anchorSceneClause/anchorKeyFooter), więc
 * sylwetka wpina się w ten sam pipeline wycinania. BEZ warunków „if the character
 * has…" (memory: model dorysowuje warunkowe cechy) — cechy niesie referencja/opis,
 * prompt trzyma tylko twardy zakaz kadrowania nóg/stóp.
 */
export function workshopBodyPrompt(
  poseClause: string,
  description: string,
  style: string,
  opts?: WorkshopAnchorPromptOpts,
  refs: WorkshopRefSpec[] = [],
): string {
  const anchorName = refs.find((r) => r.role === "anchor")?.name ?? "the reference image";
  const chars = namesOf(refs, "charRef");
  const bodies = namesOf(refs, "bodyRef");
  const many = refs.length > 1;
  const roleClauses: string[] = [];
  if (chars.length) {
    roleClauses.push(
      `${joinNames(chars)} ${chars.length > 1 ? "are photographs" : "is a photograph"} of the ` +
        `SAME person — use ${chars.length > 1 ? "them" : "it"} to keep the facial identity and ` +
        "features consistent.",
    );
  }
  if (bodies.length) {
    roleClauses.push(
      `${joinNames(bodies)} ${bodies.length > 1 ? "show" : "shows"} this character's full body, ` +
        `build and outfit — follow ${bodies.length > 1 ? "them" : "it"} for the figure, ` +
        "proportions and clothing below the chest.",
    );
  }
  const desc = description.trim();
  return (
    (many ? refOrderClause(refs) : "") +
    `Using the reference ${many ? "images" : "image"}, draw the SAME character as a single ` +
    "full-body illustration for a visual novel: the ENTIRE figure from the top of the head down " +
    "to the feet, both feet included, the whole body inside the frame with nothing cropped off. " +
    `${anchorName} is the base portrait — take the face, hair and identity from it. ` +
    (roleClauses.length ? roleClauses.join(" ") + " " : "") +
    `Pose: ${poseClause}. ` +
    (desc ? `Additional character details (body, outfit, footwear): ${desc}. ` : "") +
    anchorSceneClause(opts) +
    `Details: ${style}; clean line, consistent character design; full-length composition, ` +
    "natural body proportions. " +
    `Constraints: keep the same facial identity, hairstyle and art style as ${anchorName}; ` +
    "original character; keep proportions natural; do NOT crop or cut off the legs or feet; " +
    "no text, no watermark, no logo, no extra characters." +
    anchorKeyFooter(opts)
  );
}

/**
 * Prompt pozy POCHODNEJ — edycja z GOTOWEJ SYLWETKI „Stojąca" (bodyBase: bryła,
 * wzrost, proporcje, strój, styl) RAZEM Z KOTWICĄ (anchor: twarz/tożsamość),
 * zmieniająca WYŁĄCZNIE pozę. Dzięki bazie strój i budowa nie są wymyślane od
 * zera przy każdej pozie (spójność sylwetek). Opis/styl NIE wchodzą — niesie je
 * już baza. Refy: [bodyBase, anchor, charRef…] (patrz workshopRefsFor). Chroma i
 * stopka guard jak wszędzie; twardy zakaz kadrowania nóg/stóp.
 */
export function workshopBodyDerivedPrompt(
  poseClause: string,
  opts?: WorkshopAnchorPromptOpts,
  refs: WorkshopRefSpec[] = [],
): string {
  const baseName = refs.find((r) => r.role === "bodyBase")?.name ?? "the full-body reference";
  const anchorName = refs.find((r) => r.role === "anchor")?.name ?? "the portrait reference";
  const chars = namesOf(refs, "charRef");
  const many = refs.length > 1;
  return (
    (many ? refOrderClause(refs) : "") +
    "Using the reference images, redraw the SAME character in a new pose. " +
    `${baseName} is a finished full-body illustration of this character — take the body, build, ` +
    "height, proportions, outfit, footwear and art style EXACTLY from it. " +
    `${anchorName} is a close portrait of the same character's face — keep the face and hair ` +
    `identity exactly as in ${anchorName}. ` +
    (chars.length
      ? `${joinNames(chars)} ${chars.length > 1 ? "are extra photographs" : "is an extra photograph"} ` +
        `of the same person — use ${chars.length > 1 ? "them" : "it"} only to keep the identity. `
      : "") +
    `Change ONLY the pose to: ${poseClause}. Keep the ENTIRE figure from the top of the head down ` +
    "to the feet, both feet included, the whole body inside the frame with nothing cropped off. " +
    anchorSceneClause(opts) +
    `Keep the outfit, colours, proportions and art style consistent with ${baseName}; original ` +
    "character; do NOT crop or cut off the legs or feet; no text, no watermark, no logo, " +
    "no extra characters." +
    anchorKeyFooter(opts)
  );
}

/**
 * Prompt pozy CUSTOM (dodanej przez usera) — jak poza pochodna (bodyBase = bryła/
 * strój ze „Stojącej", anchor = twarz), ale ŹRÓDŁEM POZY jest opis tekstowy usera
 * ORAZ/ALBO obrazek-referencja pozy (rola „poseRef"). Trzy tryby:
 *  • sam tekst        → „Change the pose to: <tekst>";
 *  • sam obrazek pozy → skopiuj układ ciała z poseRef (ale IGNORUJ jego postać/
 *    strój/twarz/tło — to WYŁĄCZNIE wzór pozy);
 *  • miks             → poza z obrazka, doprecyzowana tekstem.
 * `promptText` bywa pusty (tryb sam-obrazek); `hasPoseRef` mówi, czy w refs jest
 * rola „poseRef". Refy: [bodyBase, anchor, poseRef?, charRef…] (patrz workshopRefsFor).
 */
export function workshopBodyCustomPrompt(
  promptText: string,
  hasPoseRef: boolean,
  opts?: WorkshopAnchorPromptOpts,
  refs: WorkshopRefSpec[] = [],
): string {
  const baseName = refs.find((r) => r.role === "bodyBase")?.name ?? "the full-body reference";
  const anchorName = refs.find((r) => r.role === "anchor")?.name ?? "the portrait reference";
  const poseName = refs.find((r) => r.role === "poseRef")?.name ?? "the pose reference";
  const chars = namesOf(refs, "charRef");
  const many = refs.length > 1;
  const text = promptText.trim();
  // Zdanie źródła pozy — obrazek ma priorytet (niesie układ ciała). Z opisem: poza
  // z obrazka DOPRECYZOWANA tekstem. BEZ opisu (sam obrazek): poza ma być
  // ODWZOROWANA DOKŁADNIE — bez tekstu nic jej nie „rozluźnia", więc egzekwujemy
  // 1:1 (recency: to zdanie i tak stoi tuż przed resztą ograniczeń).
  const ignorePoseSource =
    `Take ONLY the pose from ${poseName} — IGNORE its character, face, clothing, colours and ` +
    "background; it is a pose guide, not the character. ";
  const poseClause = hasPoseRef
    ? text
      ? `Put the character into the body pose shown in ${poseName}: copy its posture, the position ` +
        `of the arms, legs, hands and the body orientation, then adjust it so that: ${text}. ` +
        ignorePoseSource
      : `Reproduce the pose from ${poseName} EXACTLY, one-to-one: match the posture precisely — ` +
        "the exact position and angle of the head, torso, shoulders, arms, hands, fingers, hips, " +
        "legs and feet, and the exact body orientation. Match the PERSPECTIVE just as exactly: the " +
        "same camera viewpoint, angle and height, the same foreshortening and the same framing/" +
        "distance to the figure as in " +
        `${poseName}. Do NOT alter, simplify, mirror, relax or reinterpret the pose or the ` +
        `viewpoint in any way; it must read as the SAME pose from the SAME angle as in ${poseName}. ` +
        ignorePoseSource
    : `Change the pose to: ${text}. `;
  return (
    (many ? refOrderClause(refs) : "") +
    "Using the reference images, redraw the SAME character in a new pose. " +
    `${baseName} is a finished full-body illustration of this character — take the body, build, ` +
    "height, proportions, outfit, footwear and art style EXACTLY from it. " +
    `${anchorName} is a close portrait of the same character's face — keep the face and hair ` +
    `identity exactly as in ${anchorName}. ` +
    (chars.length
      ? `${joinNames(chars)} ${chars.length > 1 ? "are extra photographs" : "is an extra photograph"} ` +
        `of the same person — use ${chars.length > 1 ? "them" : "it"} only to keep the identity. `
      : "") +
    poseClause +
    "Keep the ENTIRE figure from the top of the head down to the feet, both feet included, the " +
    "whole body inside the frame with nothing cropped off. " +
    anchorSceneClause(opts) +
    `Keep the outfit, colours, proportions and art style consistent with ${baseName}; original ` +
    "character; do NOT crop or cut off the legs or feet; no text, no watermark, no logo, " +
    "no extra characters." +
    anchorKeyFooter(opts)
  );
}
