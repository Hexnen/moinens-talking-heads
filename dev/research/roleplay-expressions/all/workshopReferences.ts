import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import {
  deleteGenImages,
  deleteImage,
  imagesDir,
  readWorkshopProject,
  workshopBodyReferences,
  workshopCustomPoses,
  workshopNsfwCustomPoses,
  workshopReferences,
  writeProject,
} from "./workshopStore.js";
import { imageFileName, referenceToWebp } from "./workshopImages.js";
import { nsfwCustomPoseId } from "./workshopCatalog.js";
import { WORKSHOP_REFERENCE_CAP, WorkshopReferenceCapError } from "./workshopTypes.js";
import type { WorkshopCustomPose, WorkshopGen, WorkshopProject } from "./workshopTypes.js";

/**
 * DOPISANIE referencji postaci (lista rośnie, poprzednie ZOSTAJĄ): konwersja do
 * WebP (q85) → nowy plik `<slug>-reference-<nonce>.webp` → świeży odczyt projektu
 * → dopisek na KOŃCU listy. Świeży odczyt przed wpisem chroni przed nadpisaniem
 * równoległym jobem (jak storeWorkshopResult); przekroczony sufit sprząta świeżo
 * zapisany plik, żeby nie został sierotą.
 *
 * NIE WSTAWIAJ `await` MIĘDZY readWorkshopProject() A writeProject() — jedyny
 * await (sharp) leży PRZED odczytem, więc sekcja read→sprawdź cap→write biegnie
 * w jednym ticku i Node (jednowątkowy) serializuje ją za darmo; dlatego ta
 * funkcja NIE potrzebuje blokady w stylu withStylesLock. Await w środku od razu
 * otwiera lost-update: dwa równoległe uploady czytają to samo N, drugi nadpisuje
 * pierwszy (jego .webp zostaje sierotą — nic go nie zbiera), a przy N = cap-1
 * oba przechodzą check i cap zostaje ominięty. To NIE jest teoria: dokładnie ten
 * kształt (await copyFile w środku) wywrócił styles.json — patrz withStylesLock.
 * Zmieniasz tę sekcję na asynchroniczną → owiń całość taką blokadą.
 */
export async function addWorkshopReference(slug: string, buffer: Buffer): Promise<WorkshopProject> {
  const webp = await referenceToWebp(buffer);
  fs.mkdirSync(imagesDir(), { recursive: true });
  const file = imageFileName(slug, "reference");
  fs.writeFileSync(path.join(imagesDir(), file), webp);
  const fresh = readWorkshopProject(slug);
  if (!fresh) {
    deleteImage(file); // projekt zniknął w międzyczasie — nie osieracaj pliku
    throw new Error(`Nie znaleziono projektu: ${slug}`);
  }
  const list = workshopReferences(fresh);
  if (list.length >= WORKSHOP_REFERENCE_CAP) {
    deleteImage(file);
    throw new WorkshopReferenceCapError(
      `Limit referencji na projekt: ${WORKSHOP_REFERENCE_CAP}. Usuń którąś, żeby wgrać nową.`,
    );
  }
  fresh.references = [...list, { image: file, createdAt: Date.now() }];
  delete fresh.reference; // legacy pole nie wraca na dysk (migracja domknięta)
  writeProject(fresh);
  return fresh;
}

/**
 * Kasacja referencji postaci (wpis + plik). `image` podany → tylko ten wpis;
 * POMINIĘTY → WSZYSTKIE (zgodność wsteczna: starszy front woła bez body).
 * Bez referencji kotwica wraca do generacji z opisu.
 */
export function deleteWorkshopReference(slug: string, image?: string): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  const list = workshopReferences(p);
  const removed = image ? list.filter((r) => r.image === image) : list;
  if (image && !removed.length) throw new Error(`Nie znaleziono referencji: ${image}`);
  p.references = image ? list.filter((r) => r.image !== image) : [];
  delete p.reference;
  writeProject(p);
  for (const r of removed) deleteImage(r.image);
  return p;
}

/**
 * Zmiana KOLEJNOŚCI referencji (pozycja [0] = główna, prompt każe ją faworyzować).
 * `images` musi być permutacją istniejących nazw plików — inaczej wyjątek (400),
 * żeby literówka w UI nie zgubiła referencji.
 */
export function reorderWorkshopReferences(slug: string, images: string[]): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  const list = workshopReferences(p);
  const isPermutation =
    images.length === list.length &&
    new Set(images).size === images.length &&
    images.every((img) => list.some((r) => r.image === img));
  if (!isPermutation) {
    throw new Error("Kolejność referencji musi być permutacją istniejących obrazów.");
  }
  p.references = images.map((img) => list.find((r) => r.image === img)!);
  delete p.reference;
  writeProject(p);
  return p;
}
// =============================== REFERENCJE SYLWETKI ===============================
// Osobna lista od `references` (zdjęcia twarzy): tu żyją zdjęcia CAŁEJ sylwetki /
// stroju, karmiące targety body_* (rola „bodyRef"). Brand new field — bez legacy
// skalara jak `reference`, więc żadnej normalizacji przy odczycie. CRUD jest lustrem
// referencji postaci (ta sama concurrency-gotcha: sharp PRZED odczytem, read→cap→write
// bez await; ten sam sufit WORKSHOP_REFERENCE_CAP).
/**
 * DOPISANIE referencji sylwetki (lustro addWorkshopReference — osobna lista
 * `bodyReferences`, nazwa pliku `<slug>-body-reference-<nonce>.webp`, TEN SAM sufit
 * WORKSHOP_REFERENCE_CAP): konwersja do WebP (q85) → nowy plik → świeży odczyt
 * projektu → dopisek na KOŃCU listy. Świeży odczyt przed wpisem chroni przed
 * nadpisaniem równoległym jobem; przekroczony sufit sprząta świeżo zapisany plik,
 * żeby nie został sierotą. NIE dotyka legacy `reference` (to inna lista).
 *
 * NIE WSTAWIAJ `await` MIĘDZY readWorkshopProject() A writeProject() — jedyny
 * await (sharp) leży PRZED odczytem, więc sekcja read→sprawdź cap→write biegnie
 * w jednym ticku i Node (jednowątkowy) serializuje ją za darmo; dlatego ta
 * funkcja NIE potrzebuje blokady w stylu withStylesLock. Await w środku od razu
 * otwiera lost-update: dwa równoległe uploady czytają to samo N, drugi nadpisuje
 * pierwszy (jego .webp zostaje sierotą — nic go nie zbiera), a przy N = cap-1
 * oba przechodzą check i cap zostaje ominięty. To NIE jest teoria: dokładnie ten
 * kształt (await copyFile w środku) wywrócił styles.json — patrz withStylesLock.
 * Zmieniasz tę sekcję na asynchroniczną → owiń całość taką blokadą.
 */
export async function addWorkshopBodyReference(
  slug: string,
  buffer: Buffer,
): Promise<WorkshopProject> {
  const webp = await referenceToWebp(buffer);
  fs.mkdirSync(imagesDir(), { recursive: true });
  const file = imageFileName(slug, "body-reference");
  fs.writeFileSync(path.join(imagesDir(), file), webp);
  const fresh = readWorkshopProject(slug);
  if (!fresh) {
    deleteImage(file); // projekt zniknął w międzyczasie — nie osieracaj pliku
    throw new Error(`Nie znaleziono projektu: ${slug}`);
  }
  const list = workshopBodyReferences(fresh);
  if (list.length >= WORKSHOP_REFERENCE_CAP) {
    deleteImage(file);
    throw new WorkshopReferenceCapError(
      `Limit referencji sylwetki na projekt: ${WORKSHOP_REFERENCE_CAP}. Usuń którąś, żeby wgrać nową.`,
    );
  }
  fresh.bodyReferences = [...list, { image: file, createdAt: Date.now() }];
  writeProject(fresh);
  return fresh;
}

/**
 * Kasacja referencji sylwetki (wpis + plik). `image` podany → tylko ten wpis;
 * POMINIĘTY → WSZYSTKIE. Bez referencji sylwetka wraca do generacji z kotwicy + opisu.
 */
export function deleteWorkshopBodyReference(slug: string, image?: string): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  const list = workshopBodyReferences(p);
  const removed = image ? list.filter((r) => r.image === image) : list;
  if (image && !removed.length) throw new Error(`Nie znaleziono referencji sylwetki: ${image}`);
  p.bodyReferences = image ? list.filter((r) => r.image !== image) : [];
  writeProject(p);
  for (const r of removed) deleteImage(r.image);
  return p;
}

/**
 * Zmiana KOLEJNOŚCI referencji sylwetki (pozycja [0] = główna, prompt każe ją
 * faworyzować). `images` musi być permutacją istniejących nazw plików — inaczej
 * wyjątek (400), żeby literówka w UI nie zgubiła referencji.
 */
export function reorderWorkshopBodyReferences(slug: string, images: string[]): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  const list = workshopBodyReferences(p);
  const isPermutation =
    images.length === list.length &&
    new Set(images).size === images.length &&
    images.every((img) => list.some((r) => r.image === img));
  if (!isPermutation) {
    throw new Error("Kolejność referencji sylwetki musi być permutacją istniejących obrazów.");
  }
  p.bodyReferences = images.map((img) => list.find((r) => r.image === img)!);
  writeProject(p);
  return p;
}
// ================================ POZY CUSTOM ================================
// Definicje póz sylwetki dodane przez usera (project.customPoses). Renderują się
// jak pozy pochodne (baza „Stojąca" + kotwica), a wynik ląduje w project.bodies
// pod tym samym id (isCustomBodyTarget). CRUD jest lustrem referencji sylwetki
// (ta sama concurrency-gotcha: sharp PRZED odczytem, read→write bez await).
/**
 * DODANIE pozy custom (lustro addWorkshopReference): opcjonalny obrazek-referencję
 * pozy konwertujemy do WebP (q85) i zapisujemy jako `<slug>-poseref-<nonce>.webp`,
 * potem świeży odczyt projektu → dopisek definicji na KOŃCU listy. Świeży odczyt
 * przed wpisem chroni przed nadpisaniem równoległym jobem; gdy projekt zniknął —
 * sprzątamy świeżo zapisany plik, żeby nie został sierotą.
 *
 * NIE WSTAWIAJ `await` MIĘDZY readWorkshopProject() A writeProject() — jedyny
 * await (sharp) leży PRZED odczytem, więc sekcja read→write biegnie w jednym ticku
 * i Node (jednowątkowy) serializuje ją za darmo (jak addWorkshopReference). Await
 * w środku od razu otwiera lost-update — patrz withStylesLock.
 */
/**
 * RODZAJ pozy własnej — jedna implementacja CRUD dla dwóch sekcji:
 *  • "body" → lista project.customPoses, id „body_custom_*", render w project.bodies;
 *  • "nsfw" → lista project.nsfwCustomPoses, id „nsfw_pose_custom_*", render w project.nsfw.
 * Reszta (walidacja, plik referencji pozy, concurrency) jest identyczna, więc nie ma
 * powodu jej duplikować.
 */
export type WorkshopPoseKind = "body" | "nsfw";

/** Lista definicji + bucket renderów dla rodzaju (jedno miejsce mapowania). */
function poseListOf(p: WorkshopProject, kind: WorkshopPoseKind): WorkshopCustomPose[] {
  return kind === "nsfw" ? workshopNsfwCustomPoses(p) : workshopCustomPoses(p);
}
function setPoseList(p: WorkshopProject, kind: WorkshopPoseKind, list: WorkshopCustomPose[]): void {
  if (kind === "nsfw") p.nsfwCustomPoses = list;
  else p.customPoses = list;
}
function poseBucketOf(
  p: WorkshopProject,
  kind: WorkshopPoseKind,
): Record<string, WorkshopGen> | undefined {
  return kind === "nsfw" ? p.nsfw : p.bodies;
}

export async function addWorkshopCustomPose(
  slug: string,
  args: {
    label?: string;
    prompt?: string;
    referenceBuffer?: Buffer | null;
    kind?: WorkshopPoseKind;
  },
): Promise<WorkshopProject> {
  const kind: WorkshopPoseKind = args.kind === "nsfw" ? "nsfw" : "body";
  const prompt = args.prompt?.trim() || "";
  // Lekka bramka (trasa waliduje twardo): poza musi mieć CZYM opisać układ ciała.
  if (!prompt && !args.referenceBuffer) {
    throw new Error("Poza custom wymaga opisu tekstowego albo obrazka-referencji pozy.");
  }
  let file: string | null = null;
  if (args.referenceBuffer) {
    const webp = await referenceToWebp(args.referenceBuffer);
    fs.mkdirSync(imagesDir(), { recursive: true });
    file = imageFileName(slug, "poseref");
    fs.writeFileSync(path.join(imagesDir(), file), webp);
  }
  const fresh = readWorkshopProject(slug);
  if (!fresh) {
    deleteImage(file); // projekt zniknął w międzyczasie — nie osieracaj pliku
    throw new Error(`Nie znaleziono projektu: ${slug}`);
  }
  const nonce = randomUUID().slice(0, 8);
  const id = kind === "nsfw" ? nsfwCustomPoseId(nonce) : `body_custom_${nonce}`;
  const list = poseListOf(fresh, kind);
  const label = args.label?.trim() || `Poza ${list.length + 1}`;
  setPoseList(fresh, kind, [...list, { id, label, prompt, reference: file, createdAt: Date.now() }]);
  writeProject(fresh);
  return fresh;
}

/**
 * Kasacja pozy custom: usuwa definicję z project.customPoses, plik jej referencji
 * pozy, render w project.bodies[id] ORAZ historię history[id] (pliki też) — pełne
 * czyszczenie targetu, jak deleteWorkshopCell dla sylwetki. Nieznane id → no-op.
 */
export function deleteWorkshopCustomPose(
  slug: string,
  id: string,
  kind: WorkshopPoseKind = "body",
): WorkshopProject {
  const p = readWorkshopProject(slug);
  if (!p) throw new Error(`Nie znaleziono projektu: ${slug}`);
  const list = poseListOf(p, kind);
  const pose = list.find((c) => c.id === id);
  if (!pose) return p; // nieznana poza — nic do zrobienia
  setPoseList(
    p,
    kind,
    list.filter((c) => c.id !== id),
  );
  deleteImage(pose.reference);
  // Render pozy + cała jej historia (pliki + wpisy) — target znika w całości.
  const bucket = poseBucketOf(p, kind);
  deleteGenImages(bucket?.[id]);
  if (bucket) delete bucket[id];
  if (p.history?.[id]) {
    for (const g of p.history[id]) deleteGenImages(g);
    delete p.history[id];
  }
  writeProject(p);
  return p;
}

/**
 * EDYCJA pozy custom (label / opis / obrazek-referencji pozy) BEZ zmiany id —
 * render i historia targetu zostają (po edycji user rerolluje, żeby zastosować
 * nową definicję; jak edycja opisu/stylu nie kasuje kotwicy). Warianty referencji:
 *  • referenceBuffer podany → podmiana pliku (stary kasowany PO zapisie);
 *  • clearReference → usunięcie obrazka (poza wraca na sam opis);
 *  • żadne → referencja bez zmian.
 * Po edycji poza MUSI mieć czym opisać pozę (opis ALBO obrazek) — inaczej błąd.
 * Ta sama zasada concurrency co add: jedyny await (sharp) PRZED odczytem, sekcja
 * read→write bez await.
 */
export async function updateWorkshopCustomPose(
  slug: string,
  id: string,
  args: {
    label?: string;
    prompt?: string;
    referenceBuffer?: Buffer | null;
    clearReference?: boolean;
    kind?: WorkshopPoseKind;
  },
): Promise<WorkshopProject> {
  const kind: WorkshopPoseKind = args.kind === "nsfw" ? "nsfw" : "body";
  // Nowy plik referencji (jeśli jest) PRZED odczytem projektu — trzyma invariant
  // „bez await między read a write".
  let newFile: string | null = null;
  if (args.referenceBuffer) {
    const webp = await referenceToWebp(args.referenceBuffer);
    fs.mkdirSync(imagesDir(), { recursive: true });
    newFile = imageFileName(slug, "poseref");
    fs.writeFileSync(path.join(imagesDir(), newFile), webp);
  }
  const fresh = readWorkshopProject(slug);
  if (!fresh) {
    deleteImage(newFile);
    throw new Error(`Nie znaleziono projektu: ${slug}`);
  }
  const list = poseListOf(fresh, kind);
  const pose = list.find((c) => c.id === id);
  if (!pose) {
    deleteImage(newFile);
    throw new Error(`Nie znaleziono pozy custom: ${id}`);
  }
  const oldRef = pose.reference ?? null;
  const nextPrompt = args.prompt !== undefined ? args.prompt.trim() : pose.prompt;
  const nextLabel =
    typeof args.label === "string" && args.label.trim() ? args.label.trim() : pose.label;
  // Referencja: podmiana > wyczyszczenie > bez zmian.
  const nextRef = newFile ? newFile : args.clearReference ? null : oldRef;
  if (!nextPrompt && !nextRef) {
    deleteImage(newFile); // wycofaj świeży plik — edycja odrzucona
    throw new Error("Poza custom wymaga opisu tekstowego albo obrazka-referencji pozy.");
  }
  setPoseList(
    fresh,
    kind,
    list.map((c) =>
      c.id === id ? { ...c, label: nextLabel, prompt: nextPrompt, reference: nextRef } : c,
    ),
  );
  writeProject(fresh);
  // Stary plik referencji sprzątamy PO zapisie (gdy podmieniony albo wyczyszczony).
  if (oldRef && oldRef !== nextRef) deleteImage(oldRef);
  return fresh;
}
