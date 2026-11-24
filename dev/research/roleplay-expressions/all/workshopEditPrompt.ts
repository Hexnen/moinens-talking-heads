import { workshopKeyColorDef, type WorkshopKeyColor } from "./workshopCatalog.js";

/**
 * PROMPT EDYCJI — jedyny prompt warsztatu, którego TREŚĆ pisze user (instrukcja
 * zmiany), a nie katalog. Zadaniem otoczki jest wyłącznie: (a) powiedzieć, że
 * ref1 to obraz DO POPRAWKI, nie inspiracja, (b) wyliczyć, co ma zostać nietknięte,
 * (c) OCHRONIĆ TŁO W KOLORZE KLUCZA.
 *
 * (c) nie jest ozdobnikiem: cały zestaw sprite'ów jest wycinany chromą
 * (workshopChroma), a wycinanie ma BRAMKĘ detekcji — jeśli model odda edycję na
 * białym/przygaszonym tle albo dorzuci cień na kluczu, `chromaCutout` zwróci null,
 * obraz zapisze się NIEPRZEZROCZYSTY i wypadnie z zestawu. Klauzula jest tu więc
 * warunkiem poprawności, nie stylistyką.
 *
 * ŚWIADOMIE osobny plik (nie workshopCatalog): to prompt ZACHOWUJĄCY istniejący
 * obraz, a nie generujący nowy — anchorSceneClause każe tło STWORZYĆ, tutaj każemy
 * je ZOSTAWIĆ BEZ ZMIAN. Zależność ograniczona do `workshopKeyColorDef`, żeby
 * moduł przeżył trwający refaktor katalogu.
 *
 * BEZ WARUNKÓW „if the character has…" (memory: model dorysowuje cechy z warunku) —
 * mówimy wprost, co zachować, albo nie mówimy nic.
 */
export interface WorkshopEditPromptOpts {
  /** Flagi projektu — tło klucza chronimy tylko, gdy projekt go używa. */
  keyScreen?: boolean;
  keyGuard?: boolean;
  keyColor?: WorkshopKeyColor;
}

/** Sufit długości instrukcji usera (trasa odrzuca dłuższe — 400). */
export const WORKSHOP_EDIT_INSTRUCTION_CAP = 2000;

/** Zdanie ochrony tła klucza — wariant ZACHOWAJ (nie „stwórz", jak w kotwicy). */
function editKeyClause(opts?: WorkshopEditPromptOpts): string {
  if (!opts?.keyScreen) return "";
  const key = workshopKeyColorDef(opts.keyColor);
  return (
    `BACKGROUND: ref1 already stands on a single completely uniform flat pure ${key.name} ` +
    `(${key.hex}) background — keep it exactly as it is, edge-to-edge, the same colour, no ` +
    "gradients, no texture, no shading, no vignette and no new shadows cast onto it. " +
    "Do not replace the background and do not add anything to it. "
  );
}

/** Stopka zakazu koloru klucza NA POSTACI — jak w kotwicy, na samym końcu (recency). */
function editKeyFooter(opts?: WorkshopEditPromptOpts): string {
  if (!opts?.keyScreen || !opts?.keyGuard) return "";
  const key = workshopKeyColorDef(opts.keyColor);
  return (
    "\n--- TECHNICAL CONSTRAINT ---\n" +
    "This image will be processed by a chroma-key pipeline that REMOVES every pixel " +
    `close to ${key.hex}. Whatever you add or change must not contain that color or ` +
    `anything close to it — no ${key.name} clothing, eyes, jewelry, highlights or ` +
    `reflections; shift any ${key.name} element ${key.shift}. Pure ${key.name} is RESERVED ` +
    `for the background only. No ${key.name} light spill on the character, hair or outfit.`
  );
}

/**
 * Prompt edycji obrazu. `instruction` = tekst usera (już przycięty), `masked` =
 * czy do modelu leci maska (wtedy zmiana ogranicza się do jej przezroczystego
 * obszaru — patrz generateGptImage/mask). Referencja jest ZAWSZE jedna („ref1"):
 * edycja z maską wiąże ją z PIERWSZYM obrazem, więc nie dokładamy innych.
 */
export function workshopEditPrompt(
  instruction: string,
  masked: boolean,
  opts?: WorkshopEditPromptOpts,
): string {
  return (
    "ref1 is an existing finished illustration. Edit ref1 in place and return the edited " +
    `image. The requested change: ${instruction.trim()}. ` +
    // Zdanie o masce jest MOCNE świadomie: skoro OpenAI traktuje maskę jako
    // wskazówkę (a pomiar pokazał zmianę poza nią), to prompt jest DRUGIM — i w
    // praktyce silniejszym — kanałem tej samej informacji. Nie usuwaj go „bo maska
    // i tak to mówi": maska sama tego nie egzekwuje.
    (masked
      ? "A mask image is attached. The transparent area of the mask marks the ONLY place " +
        "you may change; keep everything outside that area exactly as it is in ref1. "
      : "") +
    "Everything the change does not explicitly require must stay exactly as in ref1: the same " +
    "character, facial identity and features, hairstyle, outfit, colours, body pose, camera " +
    "angle, framing and distance, lighting and art style. Do not redesign the character, do " +
    "not re-frame, do not re-pose, do not restyle and do not upscale or crop the image. " +
    editKeyClause(opts) +
    "Constraints: keep proportions natural; no text, no watermark, no logo, no extra characters." +
    editKeyFooter(opts)
  );
}
