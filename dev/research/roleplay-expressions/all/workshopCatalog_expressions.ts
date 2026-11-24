/**
 * Warsztat portretów — KATALOG min i sztywne prompty z manuala
 * (manual_portrety_miny_nano2lite.md). Bez agenta-malarza: treść promptów jest
 * stała, user podmienia tylko opis postaci ({character}) i styl ({STYL}).
 * 27 emocji × 3 poziomy (lekki/średni/mocny) = 81 klauzul; klauzule są
 * bezpłciowe — wariant postaci niesie wyłącznie kotwica (portret bazowy).
 */

import { joinNames, namesOf, refOrderClause, type WorkshopRefSpec } from "./refs.js";

export type WorkshopGroup = "base" | "extended" | "full";

export const WORKSHOP_GROUP_LABELS: Record<WorkshopGroup, string> = {
  base: "Bazowy",
  extended: "Rozszerzony",
  full: "Pełny (dating-sim)",
};

interface EmotionDef {
  key: string;
  /** Polska nazwa emocji (etykieta w matrycy). */
  label: string;
  group: WorkshopGroup;
  /** Klauzule poziomów 1→3 (lekki, średni, mocny) — dokładnie jak w manualu. */
  clauses: [string, string, string];
}

const EMOTIONS: EmotionDef[] = [
  // --- Bazowy ---
  {
    key: "neutral",
    label: "Neutralna",
    group: "base",
    clauses: [
      "neutral, calm relaxed face, faintly soft eyes",
      "plain neutral, composed, steady even gaze",
      "stony neutral, impassive, cold flat stare",
    ],
  },
  {
    key: "smile",
    label: "Uśmiech",
    group: "base",
    clauses: [
      "faint gentle smile, barely upturned lips, warm eyes",
      "clear pleasant smile, relaxed happy eyes",
      "broad happy smile, bright eyes, cheeks lifted",
    ],
  },
  {
    key: "laugh",
    label: "Śmiech",
    group: "base",
    clauses: [
      "light laugh, soft grin, crinkled eyes",
      "open laugh, wide smile, eyes bright and narrowed",
      "bursting into laughter, eyes squeezed shut, head tilted back, wide open mouth",
    ],
  },
  {
    key: "sad",
    label: "Smutek",
    group: "base",
    clauses: [
      "quietly sad, faint frown, slightly lowered gaze, wistful",
      "clearly sad, downturned mouth, sorrowful eyes, lowered head",
      "deeply sad, strong downturned mouth, drooping inner brows, glistening eyes",
    ],
  },
  {
    key: "angry",
    label: "Złość",
    group: "base",
    clauses: [
      "mildly annoyed, slight frown, narrowed eyes, tense jaw",
      "irritated, furrowed brows, firm scowl, hard eyes",
      "openly angry, deeply furrowed brows, gritted teeth, fierce glare",
    ],
  },
  {
    key: "surprise",
    label: "Zaskoczenie",
    group: "base",
    clauses: [
      "mildly surprised, slightly raised eyebrows, subtly widened eyes",
      "surprised, raised eyebrows, widened eyes, parted lips",
      "shocked, eyes wide open, eyebrows shot up, mouth open in a gasp",
    ],
  },
  {
    key: "shy",
    label: "Zawstydzenie",
    group: "base",
    clauses: [
      "faintly embarrassed, light blush, small awkward smile",
      "embarrassed, clear blush, shy smile, eyes glancing aside",
      "deeply embarrassed, strong blush across cheeks, eyes darting away, flustered",
    ],
  },
  {
    key: "worry",
    label: "Niepokój",
    group: "base",
    clauses: [
      "slightly uneasy, faint worry, tense brows",
      "worried, uneasy frown, furrowed brows, tense look",
      "very anxious, deep worried frown, a bead of sweat, restless fearful eyes",
    ],
  },
  // --- Rozszerzony ---
  {
    key: "smug",
    label: "Smug",
    group: "extended",
    clauses: [
      "subtle knowing smirk, faintly half-lidded eyes",
      "confident smirk, half-lidded eyes, slight chin lift",
      "pronounced cocky smirk, half-lidded eyes, chin up, one eyebrow raised",
    ],
  },
  {
    key: "cry",
    label: "Płacz",
    group: "extended",
    clauses: [
      "watery eyes, a single tear, quivering lip",
      "crying, tears on cheeks, trembling frown, teary eyes",
      "sobbing, streaming tears, screwed-up crying face, open mouth",
    ],
  },
  {
    key: "fear",
    label: "Przerażenie",
    group: "extended",
    clauses: [
      "uneasy fear, slightly widened eyes, tense",
      "frightened, wide eyes, tight mouth, tense fearful look",
      "terrified, huge wide eyes, mouth agape, pale, cold sweat",
    ],
  },
  {
    key: "disgust",
    label: "Obrzydzenie",
    group: "extended",
    clauses: [
      "mild distaste, slightly wrinkled nose, faint grimace",
      "disgusted, wrinkled nose, curled lip, narrowed eyes",
      "strong disgust, deeply wrinkled nose, curled lip, recoiling",
    ],
  },
  {
    key: "deadpan",
    label: "Znudzenie",
    group: "extended",
    clauses: [
      "mildly unimpressed, faintly half-lidded eyes, flat mouth",
      "bored, half-lidded eyes, flat blank expression",
      "total deadpan, dead-eyed blank stare, utterly flat",
    ],
  },
  {
    key: "determined",
    label: "Determinacja",
    group: "extended",
    clauses: [
      "quietly resolved, steady focused eyes, slight brow tension",
      "determined, focused gaze, set brows, firm mouth",
      "fiercely determined, furrowed brows, firm clenched jaw, burning eyes",
    ],
  },
  {
    key: "confused",
    label: "Dezorientacja",
    group: "extended",
    clauses: [
      "mildly puzzled, faint head tilt, one slightly raised brow",
      "confused, tilted head, knitted brows, slightly parted lips",
      "very confused, head tilted, both brows knotted, mouth slightly open",
    ],
  },
  {
    key: "sleepy",
    label: "Senność",
    group: "extended",
    clauses: [
      "a little sleepy, faintly heavy eyelids",
      "drowsy, half-lidded heavy eyes, relaxed face",
      "very drowsy, eyes half-closed and drooping, about to nod off",
    ],
  },
  // --- Pełny (dating-sim) ---
  {
    key: "love",
    label: "Zakochanie",
    group: "full",
    clauses: [
      "faintly smitten, soft warm gaze, light blush",
      "smitten, warm adoring eyes, gentle smile, blush",
      "utterly lovestruck, dreamy sparkling eyes, deep blush, blissful smile",
    ],
  },
  {
    key: "panic",
    label: "Panika",
    group: "full",
    clauses: [
      "rattled, slightly wide eyes, uneasy",
      "alarmed, wide eyes, tense mouth, sweat forming",
      "full panic, wide alarmed eyes, sweating, open mouth, frantic",
    ],
  },
  {
    key: "rage",
    label: "Wściekłość",
    group: "full",
    clauses: [
      "clearly irritated, hard frown, narrowed eyes",
      "angry, deep scowl, glaring eyes, tight jaw",
      "enraged, wide furious glare, bared gritted teeth, flushed with fury",
    ],
  },
  {
    key: "broken",
    label: "Załamanie",
    group: "full",
    clauses: [
      "downcast, defeated, dull heavy eyes, weak frown",
      "despairing, hollow eyes, deep frown, slumped look",
      "utterly devastated, hollow broken stare, streaming tears, crumpled face",
    ],
  },
  {
    key: "pout",
    label: "Dąsanie",
    group: "full",
    clauses: [
      "faint pout, eyes slightly averted",
      "pouting, puffed lips, averted eyes, mild frown",
      "full sulking pout, puffed cheeks, sharply averted eyes, faint blush",
    ],
  },
  {
    key: "bashful",
    label: "Nieśmiały uśmiech",
    group: "full",
    clauses: [
      "faint shy smile, eyes slightly lowered",
      "shy smile, soft blush, gaze lowered",
      "bashful tender smile, soft blush, gaze cast down, timid",
    ],
  },
  // Uzupełnienie z arkusza referencyjnego (anime-expression-grid): curious, proud,
  // speechless, contemplative, evil grin — klasyka anime expression sheet.
  {
    key: "curious",
    label: "Zaciekawienie",
    group: "full",
    clauses: [
      "mildly curious, slightly raised brows, attentive eyes",
      "curious, head tilted slightly, wide interested eyes, lips barely parted",
      "intensely curious, leaning in, sparkling wide eyes, mouth open in wonder",
    ],
  },
  {
    key: "proud",
    label: "Duma",
    group: "full",
    clauses: [
      "quietly proud, small satisfied smile, chin slightly lifted",
      "proud, content smile, eyes closed in satisfaction, chin raised",
      "beaming with pride, radiant smile, eyes closed, head held high",
    ],
  },
  {
    key: "speechless",
    label: "Osłupienie",
    group: "full",
    clauses: [
      "taken aback, blank frozen look, slightly parted lips",
      "speechless, stunned blank stare, tiny shrunken pupils, mouth slightly open",
      "utterly dumbfounded, hollow blank eyes, jaw dropped, frozen stiff",
    ],
  },
  {
    key: "contemplative",
    label: "Zaduma",
    group: "full",
    clauses: [
      "lightly pensive, soft thoughtful eyes glancing aside",
      "contemplative, thoughtful gaze into the distance, a hand raised to the chin",
      "deep in thought, brows knit in focus, hand on chin, narrowed distant eyes",
    ],
  },
  {
    key: "evil_grin",
    label: "Złowieszczy uśmiech",
    group: "full",
    clauses: [
      "sly mischievous grin, narrowed gleaming eyes",
      "villainous smirk baring teeth, sharp narrowed eyes, lowered brows",
      "full evil grin, wide manic smile baring teeth, wild gleaming eyes, shadowed brow",
    ],
  },
];

export interface WorkshopExpression {
  /** Id komórki matrycy, np. "smile_2" — klucz w project.cells i nazwa stanu w VN. */
  id: string;
  emotionKey: string;
  /** Polska nazwa emocji (wspólna dla trzech poziomów). */
  emotion: string;
  group: WorkshopGroup;
  level: 1 | 2 | 3;
  clause: string;
}

/** Spłaszczona lista 81 min w kolejności manuala (grupy → emocje → poziomy). */
export const WORKSHOP_EXPRESSIONS: WorkshopExpression[] = EMOTIONS.flatMap((e) =>
  e.clauses.map((clause, i) => ({
    id: `${e.key}_${i + 1}`,
    emotionKey: e.key,
    emotion: e.label,
    group: e.group,
    level: (i + 1) as 1 | 2 | 3,
    clause,
  })),
);

const EXPRESSION_BY_ID = new Map(WORKSHOP_EXPRESSIONS.map((e) => [e.id, e]));

export function workshopExpressionOf(id: string): WorkshopExpression | undefined {
  return EXPRESSION_BY_ID.get(id);
}

/** Domyślny styl VN z manuala — edytowalny per projekt. */
export const WORKSHOP_DEFAULT_STYLE = "clean anime illustration, cel-shaded";

/**
 * Chudy prompt edycji miny (manual, CZĘŚĆ B) — ekspresja + „reszta bez zmian";
 * DNA stylu/kadru niesie kotwica, powtarzanie go tutaj zaprasza dryf.
 * POLUZOWANA POZA GŁOWY (arkusz referencyjny wypadał żywiej): dopuszczamy lekki
 * przechył/obrót głowy (~15°) i wędrówkę spojrzenia za emocją oraz gest dłoni,
 * jeśli klauzula go jawnie nazywa (np. zaduma — dłoń przy brodzie). Kadr, ciało,
 * światło i styl dalej sztywno z kotwicy. Kilka referencji = obok frontu idą
 * dodatkowe ujęcia (3/4, profil) jako referencje bryły głowy — prompt mówi
 * modelowi, czym są, NAZYWAJĄC je (układ: [anchor, view…]).
 *
 * MINY NIE DOSTAJĄ CHAR-REFÓW (zdjęć osoby) — ŚWIADOMIE, na obu modelach:
 * zdjęcia idą wyłącznie do kotwicy i ujęć, a te niosą tożsamość dalej do min.
 * Rola „charRef" w tym prompcie NIE ISTNIEJE; gdyby ktoś ją tu wpuścił, doszłaby
 * trzecia rola (fotografia ≠ ilustracja) i koszt input ×81 na gpt. NIE „naprawiaj".
 */
export function workshopExpressionPrompt(clause: string, refs: WorkshopRefSpec[] = []): string {
  const views = namesOf(refs, "view");
  // Wariant mnogi ma sens tylko z ujęciami (inaczej nie ma czego opisywać).
  if (refs.length > 1 && views.length) {
    const base = refs[0].name;
    return (
      refOrderClause(refs) +
      `Using ${base} as the base portrait, change the facial expression to: ${clause}. ` +
      `${joinNames(views)} ${
        views.length > 1 ? "show the SAME character from other angles" : "shows the SAME character from another angle"
      } — use ${views.length > 1 ? "them" : "it"} only to keep the head's 3D shape and ` +
      `facial features consistent; take the art style, colours and rendering from ${base}. ` +
      expressionTail(base, base)
    );
  }
  return (
    `Using the reference image, change the facial expression to: ${clause}. ` +
    expressionTail("the base portrait", "the reference")
  );
}

/**
 * Ogon promptu miny (wspólny dla wariantu z jedną referencją i z nazwami) —
 * `base` to nazwa portretu bazowego („ref1" albo „the base portrait"), `refWord`
 * to sposób odwołania się do referencji w ostatnim zdaniu. Jedno źródło tekstu:
 * inaczej dwa warianty rozjeżdżałyby się przy każdej korekcie treści.
 */
function expressionTail(base: string, refWord: string): string {
  return (
    `A slight natural head tilt or turn (up to about 15 degrees away from ${base}) is ` +
    "allowed where it makes the emotion read better; the gaze may follow the emotion. " +
    "Keep the face, identity, hairstyle, outfit, body pose, camera distance, framing, " +
    `lighting, background and art style exactly as in ${base} — change ` +
    "nothing except the expression, that slight head movement, and any hand gesture " +
    "explicitly named in the expression description. Keep facial proportions natural " +
    `and consistent with ${refWord}; no caricature, no exaggeration.`
  );
}
