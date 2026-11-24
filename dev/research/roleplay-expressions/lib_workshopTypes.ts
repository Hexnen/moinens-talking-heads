import type { WorkshopModel } from "./workshopModels.js";
import type { WorkshopKeyColor, WorkshopRefSpec } from "./workshopCatalog.js";

/** Jedna wykonana generacja (kotwica albo komórka matrycy) — z realnym kosztem i czasem. */
export interface WorkshopGen {
  /** Nazwa pliku w assets/workshop (bez ścieżki). */
  image: string;
  model: WorkshopModel;
  cost: number;
  /**
   * ATRYBUCJA: skąd fizycznie poszła generacja — "openai"/"openrouter"/"gemini" (sync)
   * albo "openai-batch"/"gemini-batch" (batch). Brak (stare geny) → UI mapuje z katalogu.
   */
  provider?: string;
  /** Czas generacji; null = niemierzalny (wyniki batch nie niosą czasu per obraz). */
  ms: number | null;
  createdAt: number;
  /**
   * Czy tło w kolorze klucza zostało FAKTYCZNIE wycięte przy zapisie
   * (chroma-cutout) — prawda z obrazu, nie z flagi projektu. Dla kotwicy steruje
   * blokadą toggle'a chroma w UI (baza wycięta ↔ nie można przełączyć bez
   * usunięcia przodu). Brak pola = stara generacja sprzed wycinania (jak false).
   */
  cut?: boolean;
  /**
   * ORYGINAŁ — plik sprzed przekształceń zapisu (w assets/workshop, obok `image`).
   * Istnieje, gdy zapis COKOLWIEK zmienił w obrazie: wycięcie chroma (cut === true)
   * ORAZ/ALBO deterministyczne przycięcie extras (okrąg tokenu / pas 4:1 paska VS).
   * Poza extras: istnieje dokładnie wtedy, gdy cut === true; przy cut === false
   * zapisany plik SAM jest oryginałem i to pole jest null.
   *
   * Trzymamy go z DWÓCH niezależnych powodów:
   *  1. REFERENCJE min/ujęć MUSZĄ iść z tłem w kolorze klucza. Prompt miny każe
   *     „trzymaj tło dokładnie jak w portrecie bazowym" — gdy referencją jest
   *     wycinek (tło przezroczyste), model dostaje portret BEZ klucza i oddaje
   *     minę na białym/neutralnym tle. Bramka detekcji w workshopChroma zwraca
   *     wtedy null i mina zapisuje się NIEPRZEZROCZYSTA (cut:false) — kotwica
   *     wycięta, 81 min z tłem, sprite'y VN przestają być wymienne 1:1.
   *     Dlatego readAnchorBuffer/readAnchorViewBuffers czytają WŁAŚNIE to pole.
   *  2. RE-WYCINANIE innym algorytmem BEZ REGENERACJI (opłacony obraz zostaje):
   *     wycinek jest stratny — z przezroczystego tła nie odzyskasz klucza.
   * Brak pola = generacja sprzed trzymania oryginału: czytelnicy schodzą wtedy do
   * `image` (dokładnie dawne zachowanie — stare projekty działają bez migracji).
   */
  rawImage?: string | null;
  /**
   * RODOWÓD: plik kotwicy (frontu), z której ta generacja powstała (miny i ujęcia).
   * Zmiana aktywnej kotwicy przełącza automatycznie cały zestaw na wersje z jej
   * rodowodu (alignLineage). null/brak = kotwica sama, referencja albo stare
   * generacje sprzed rodowodu (pasują do KAŻDEJ kotwicy — zgodność wstecz).
   */
  anchorImage?: string | null;
}

/**
 * Zlecenie BATCH (async u providera, −50%, do 24 h) — trwałe w project.json,
 * bo żyje dłużej niż proces (restart/hot-reload nie może go zgubić).
 */
export interface WorkshopBatchRecord {
  /** Lokalny id rekordu (unikalny w projekcie). */
  id: string;
  provider: "openai" | "gemini";
  model: WorkshopModel;
  /** Targety objęte batchem: front („anchor") SAM, albo ujęcia (3/4, profil) i/lub
   *  miny (zakaz mieszania frontu z resztą — rodowód; walidacja w trasie /batch). */
  targets: string[];
  status: "submitting" | "pending" | "done" | "error" | "cancelled";
  /** Id batcha u providera (OpenAI "batch_…" / Gemini "batches/…"). */
  remoteId: string | null;
  error: string | null;
  createdAt: number;
  submittedAt: number | null;
  completedAt: number | null;
  /** Throttling zdalnych odpytań (GET projektu sprawdza status co ≥20 s). */
  lastCheckedAt: number | null;
  /** Ile komórek wgrano z wyników + błędy per-target (z error file / linii błędów). */
  applied: number;
  failed: { target: string; error: string }[];
  /** Realny koszt batcha zsumowany z usage odpowiedzi (null dopóki nieukończony). */
  cost: number | null;
  /**
   * RODOWÓD: plik kotwicy w momencie ZŁOŻENIA batcha — jej bufor poszedł do
   * providera jako referencja, więc wszystkie miny z tego batcha mają ten rodowód.
   * null (albo brak w starych rekordach) = pasuje do każdej kotwicy (zgodność wstecz).
   */
  anchorImage?: string | null;
}

/**
 * Referencja postaci wgrana przez usera (plik w assets/workshop). Gdy obecna,
 * kotwica generuje się NA JEJ PODSTAWIE (podobieństwo osoby) zamiast czysto
 * z opisu. Brak pola = starszy projekt bez referencji (działa jak dotąd).
 */
export interface WorkshopReference {
  /** Nazwa pliku w assets/workshop (bez ścieżki). */
  image: string;
  createdAt: number;
}

/**
 * Sufit referencji na projekt — NIE limit API, tylko uwagi modelu: im więcej
 * zdjęć, tym słabiej każde z nich waży w jednej edycji. Limity ścieżek leżą
 * WYŻEJ, więc żadna nie obcina listy: OpenAI /images/edits — 16 obrazów (API
 * reference, parametr `image`: „You can provide up to 16 images.", dotyczy też
 * gpt-image-2; pilnuje OPENAI_EDIT_REFERENCE_LIMIT w imageGen.ts), Gemini —
 * kilkanaście inline_data w jednym `contents`. Podnosząc ten sufit sprawdź
 * OBIE ścieżki: projekt jest wspólny, a model wybiera się per generacja.
 */
export const WORKSHOP_REFERENCE_CAP = 6;

/** Przekroczony sufit referencji — trasa mapuje na 409 (reszta błędów = 400). */
export class WorkshopReferenceCapError extends Error {}

/** Próbka stylu: obraz kotwicy wygenerowany tym stylem (per model gpt/nano). */
export interface WorkshopStyleSample {
  /** Nazwa pliku w assets/workshop (kopia — NIE współdzielona z projektem). */
  image: string;
  createdAt: number;
}

/**
 * Wpis biblioteki stylów (globalny per user, między projektami). Zapisywany
 * automatycznie, gdy generacja KOTWICY użyje nowego promptu {STYL}. Trzyma pełny
 * prompt stylu + próbkę wygenerowanego obrazka osobno per model. Deduplikacja po
 * znormalizowanym stylu (trim + collapse whitespace, poza tym case-sensitive).
 */
export interface WorkshopStyleEntry {
  /** Slug z treści stylu (unikalny w bibliotece; kolizje sufiksem -2, -3…). */
  id: string;
  /** Pełny prompt stylu (trim). */
  style: string;
  createdAt: number;
  /** Próbki per model — pierwsza wygrywa (świadomie proste). */
  samples: Partial<Record<WorkshopModel, WorkshopStyleSample>>;
  /** Ulubiony = domyślny styl nowych projektów. CO NAJWYŻEJ JEDEN wpis w bibliotece
   *  (setWorkshopStyleFavorite gasi pozostałe). Brak pola = nie-ulubiony (stare wpisy). */
  favorite?: boolean;
}

/**
 * POZA CUSTOM — pełna sylwetka zdefiniowana przez usera (per projekt). Renderuje
 * się jak poza pochodna (baza „Stojąca" + kotwica), ale POZĘ niesie tekst usera
 * ORAZ/ALBO obrazek-referencja pozy (rola „poseRef"). Definicja żyje w
 * project.customPoses, a render — jak presety — ląduje w project.bodies pod tym
 * samym id (isCustomBodyTarget). Brak/pusto = projekt bez póz custom.
 */
export interface WorkshopCustomPose {
  /** Id targetu „body_custom_<8hex>" — klucz w project.bodies i nazwa stanu. */
  id: string;
  /** Etykieta pozy (nagłówek kratki). */
  label: string;
  /** Tekst pozy od usera; może być "" gdy pozę niesie obrazek-referencja. */
  prompt: string;
  /** Nazwa pliku obrazka-referencji pozy w assets/workshop; null/brak = tylko tekst. */
  reference?: string | null;
  createdAt: number;
}

export interface WorkshopProject {
  slug: string;
  name: string;
  /** Opis postaci ({character} w promptach manuala). */
  character: string;
  /** Styl VN ({STYL}). */
  style: string;
  createdAt: number;
  updatedAt: number;
  anchor: WorkshopGen | null;
  /**
   * Dodatkowe ujęcia kotwicy (3/4, profil) generowane z frontu: klucz
   * "anchor_3q"/"anchor_profile" → generacja. Front zostaje w polu `anchor`
   * (pełna zgodność wstecz); brak pola = starszy projekt bez dodatkowych ujęć.
   */
  views?: Record<string, WorkshopGen>;
  /** Komórki matrycy: id miny (np. "smile_2") → generacja. */
  cells: Record<string, WorkshopGen>;
  /**
   * EXTRAS per postać: tokeny VTT ("token_*", 4 stany zdrowia, przycinane do
   * okręgu) + pasek VS ("strip", zbliżenie oczu przycinane do pasa 4:1) —
   * generowane z kotwicy jak miny, ale poza matrycą. Klucz = id targetu
   * (isExtraTarget). Brak pola = starszy projekt bez extras.
   */
  extras?: Record<string, WorkshopGen>;
  /**
   * PEŁNA SYLWETKA per postać: rendery całej figury ("body_*", pozy stojąca/
   * siedząca/dynamiczna itd.) generowane z kotwicy jak miny — target id „body_*"
   * → generacja. NIE extras (extras biorą samą kotwicę i są przycinane) i nie
   * przycinane. Brak pola = starszy projekt bez sylwetek.
   */
  bodies?: Record<string, WorkshopGen>;
  /**
   * SEKCJA NSFW per postać (osobny bucket od `bodies`): warianty nagie gotowych
   * sylwetek ("nsfw_nude__<bodyPoseId>") + jawne pozy od zera ("nsfw_pose_*"),
   * generowane WYŁĄCZNIE przez xAI Grok Imagine. Target id „nsfw_*" → generacja.
   * Brak pola = projekt bez treści NSFW.
   */
  nsfw?: Record<string, WorkshopGen>;
  /**
   * Referencje SYLWETKI (dolna część, budowa, strój — osobna lista od `references`,
   * które są zdjęciami TWARZY osoby). Prowadzą figurę i ubiór poniżej klatki, gdzie
   * popiersie kotwicy nic nie mówi. Pusto/brak = sylwetka z kotwicy + opisu.
   */
  bodyReferences?: WorkshopReference[];
  /**
   * DODATKOWY OPIS do sylwetki: strój/obuwie/budowa niewidoczne w popiersiu kotwicy
   * (kadr chest-up). Wpuszczany do promptu sylwetki obok referencji body. Edytowalny
   * w każdej chwili (NIE część blokady chroma). Brak/pusty = sylwetka bez dopisku.
   */
  bodyDescription?: string;
  /**
   * POZY CUSTOM per postać: definicje póz sylwetki dodane przez usera (id
   * „body_custom_*", tekst pozy i/lub obrazek-referencja). Renderują się jak pozy
   * pochodne — z bazy „Stojąca" + kotwicy — a wyniki lądują w project.bodies pod
   * tym samym id (jak presety body_*). Osobna lista od `bodyReferences` (tamte to
   * zdjęcia CAŁEJ sylwetki karmiące każdą pozę; te definiują pojedyncze pozy).
   * Pusto/brak = starszy projekt bez póz custom.
   */
  customPoses?: WorkshopCustomPose[];
  /**
   * POZY CUSTOM SEKCJI NSFW: to samo co `customPoses`, ale dla jawnych póz 18+ (id
   * „nsfw_pose_custom_*", render ląduje w `nsfw` pod tym samym id). OSOBNA lista, bo
   * to inny bucket i inna bramka modeli — pozy sylwetki są SFW i jadą każdym modelem,
   * te wymagają silnika bez bramki treści (Grok/Qwen). Pusto/brak = brak własnych póz NSFW.
   */
  nsfwCustomPoses?: WorkshopCustomPose[];
  /**
   * Historia wersji per target (reroll nie kasuje — poprzednia wersja tu ląduje):
   * klucz = target ("anchor"/"anchor_3q"/"anchor_profile"/id miny), wartość =
   * starsze wersje NAJNOWSZA PIERWSZA (cap HISTORY_CAP na target). Brak pola =
   * starszy projekt bez historii (działa bez zmian).
   */
  history?: Record<string, WorkshopGen[]>;
  /** Zlecenia batch (najnowsze pierwsze); brak pola = starszy projekt bez batchy. */
  batches?: WorkshopBatchRecord[];
  /**
   * LEGACY: pojedyncza referencja starszych projektów; czytaj przez
   * workshopReferences(), NIE zapisuj (readWorkshopProject normalizuje pole do
   * `references` przy odczycie).
   */
  reference?: WorkshopReference | null;
  /**
   * Referencje postaci (podstawa generacji kotwicy i ujęć); pusto/brak = kotwica
   * z opisu. KOLEJNOŚĆ ZNACZĄCA: [0] = główna — prompt każe faworyzować pierwszą.
   */
  references?: WorkshopReference[];
  /**
   * Tło chroma-key W KOLORZE KLUCZA (`keyColor`) w prompcie kotwicy — backend
   * wycina je automatycznie na przezroczystość przy zapisie wyniku
   * (workshopChroma.ts). Miny/ujęcia dziedziczą tło z kotwicy (prompty edycji
   * każą trzymać tło bez zmian) i też są wycinane. Obowiązuje od NASTĘPNEJ
   * generacji przodu; brak pola = starszy projekt (neutralne studio jak dotąd).
   *
   * To włącznik chromy, NIE „zielonego ekranu" — sam kolor niesie osobne pole
   * `keyColor` i domyślnie jest cyjanem.
   */
  keyScreen?: boolean;
  /** Twardy zakaz KOLORU KLUCZA na postaci (stopka TECHNICAL CONSTRAINT w
   *  prompcie kotwicy) — osobny toggle do testów; działa tylko z keyScreen. */
  keyGuard?: boolean;
  /**
   * LEGACY: nazwy sprzed palety kluczy (klucz był wtedy zawsze zielony). Czytaj
   * przez keyScreen/keyGuard, NIE zapisuj — readWorkshopProject normalizuje je
   * przy odczycie, a plik na dysku dostaje nowe nazwy przy najbliższym zapisie.
   */
  greenScreen?: boolean;
  /** LEGACY: patrz greenScreen — normalizowane do `keyGuard` przy odczycie. */
  greenGuard?: boolean;
  /**
   * KOLOR KLUCZA chroma (id z palety WORKSHOP_KEY_COLORS) — dobierany POD POSTAĆ,
   * bo żaden stały klucz nie jest bezpieczny: user maluje postacie na zielono, a
   * różowe/magentowe włosy to w anime norma. Nowe projekty dostają domyślny
   * (cyjan — najlepszy zmierzony, patrz WORKSHOP_KEY_COLORS).
   *
   * BRAK POLA = projekt sprzed kolorów klucza → readWorkshopProject migruje go na
   * ZIELEŃ, jeśli miał chromę włączoną (jego kotwica jest już na zieleni
   * wygenerowana, a miny dziedziczą jej tło — podmiana klucza pod ręką
   * rozjechałaby wycinanie całego rodowodu). Reszta starych projektów (chroma
   * nigdy nie włączona, więc nie ma czego chronić) dostaje domyślny cyjan.
   *
   * USTALONY dla wygenerowanego przodu — jak keyScreen/keyGuard (blokada w
   * updateWorkshopProject).
   */
  keyColor?: WorkshopKeyColor;
  /**
   * Kolor tła PODGLĄDU w UI pod wyciętymi (przezroczystymi) portretami — czysto
   * wizualny, nie dotyka generacji ani plików; null/brak = szachownica
   * przezroczystości. Hex #rrggbb.
   */
  previewBg?: string | null;
  /**
   * Koszt POBRANY mimo niepowodzenia generacji (np. xAI kasuje za obraz odrzucony
   * przez moderację) — akumulator, bo takie zdarzenie nie ma pliku obrazu. Wliczany
   * w workshopProjectSpend, żeby spend projektu był uczciwy. Brak = 0.
   */
  wastedCost?: number;
}
/** Referencja gotowa do wysłania: nazwa („ref1"…) + rola + bajty. */
export interface WorkshopRef extends WorkshopRefSpec {
  buffer: Buffer;
}
