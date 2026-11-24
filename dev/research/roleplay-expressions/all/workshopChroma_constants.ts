/**
 * Stałe kalibracyjne chroma-keyingu warsztatu. Wydzielone z `workshopChroma.ts`
 * bez zmiany wartości ani komentarzy — patrz `chromaCutout` po ich użycie.
 */

/** Szerokość pasa brzegowego próbkowania (px). Dół pomijamy — sięgają tam ramiona. */
export const BAND = 8;
/**
 * Bramka przynależności do klucza: rzut chromy piksela na oś klucza (keyness).
 * 0 = szarość, 1 = kolor klucza. Wybrana zamiast kuli w chromatyczności, bo jest
 * KIERUNKOWA: dopuszcza „wyblakły" klucz (renderowana zieleń ma keyness 0.86 przy
 * dystansie chromy 0.18 od nominału), a odrzuca inne barwy niezależnie od nasycenia.
 * ZMIERZONE: tło 0.86–0.93, skóra/szarość ±0.03 → próg 0.5 leży w szerokiej dolinie.
 */
export const KEYNESS_GATE = 0.5;
/** Pas musi być w ≥60% w kolorze klucza, inaczej to nie jest render na chroma → null. */
export const DETECT_FRAC = 0.6;
/** Mediana pasa musi być WYRAŹNIE zielona, gdy klucza nie zadano (zgodność wsteczna). */
export const DETECT_GREENNESS = 60;
/**
 * Klucz musi być NASYCONY — dla szarości oś klucza nie istnieje (|k|→0, keyness
 * eksploduje). Chroni też przed zadaniem koloru tła-kontrolnego rgb(214,214,210).
 */
export const MIN_KEY_CHROMA = 20;
/**
 * Ramp alfy w chromatyczności rg. T_IN adaptacyjny (p99 dystansu w paśmie, patrz
 * niżej) w tych widełkach; T_OUT stały.
 * ZMIERZONE (mediana pasa jako klucz): dystans chromy tła p99 = 0.021 (magenta/cyan)
 * i 0.077 (zieleń — nano dithuje zielone tło znacznie mocniej), a piksele postaci
 * leżą przy 0.3–0.57. Stały T_IN=0.04 zostawiałby na zieleni ~9% tła w alfie 1–20
 * (zielona mgiełka), stąd kalibracja per obraz zamiast jednej stałej.
 * T_OUT=0.25: koniec rampu ma być PONIŻEJ barw postaci (≥0.3), a jednocześnie ramp
 * (0.04–0.25 ≈ 0.21) musi być szeroki — stara wersja miała ramp 24/222 ≈ 0.11 zakresu
 * w RGB i wychodziła binarna, co produkowało zieloną obwódkę.
 */
export const T_IN_MIN = 0.04;
export const T_IN_MAX = 0.1;
export const T_OUT = 0.25;
/**
 * Miękka bramka barwy (zamiast twardego `continue` starej wersji): piksel bez ŻADNEJ
 * domieszki klucza nie może zostać wycięty, choćby dystans chromy mówił inaczej.
 * W praktyce rzadko wiąże (kula chromy i rzut na oś zgadzają się dla nasyconych
 * kluczy) — to tania siatka bezpieczeństwa dla barw skrajnie odbarwionych.
 */
export const GATE_LO = 0.05;
export const GATE_HI = 0.25;
/**
 * Strażnik ciemnych pikseli: przy Y→0 chromatyczność to dzielenie przez ~0, więc
 * (r+g+b) rzędu kilkunastu daje losowe kierunki. Poniżej DARK_LO ufamy wyłącznie
 * jasności → pełna alfa. UWAGA: to próg BEZWZGLĘDNY, zakłada JASNY klucz (Y≈200+);
 * dla ciemnego klucza chroma-key i tak jest bezużyteczny (patrz MIN_KEY_CHROMA).
 */
export const DARK_LO = 8;
export const DARK_HI = 24;
/** Alfa poniżej progu = „przezroczyste" dla flood-filla (jak alpha_threshold=8). */
export const BG_ALPHA = 8 / 255;
/** Unpremultiply tylko powyżej tej alfy — niżej dzielenie wzmacnia szum do losowych barw. */
export const UNPREMUL_MIN = 0.03;
/** Despill sięga 2 px w głąb obszaru kryjącego — ZMIERZONY pierścień spillu to 4–6 px,
 *  ale głębiej niż 2 px od krawędzi keyness spada do 0.05–0.11 i tłumienie zaczyna
 *  zjadać legalne barwy (np. zielony sweter) bardziej, niż ratuje. */
export const DESPILL_DEPTH = 2;
/**
 * Od jakiej alfy piksel liczy się jako KRAWĘDŹ (kotwica pasma despillu). Nie „alpha < 1":
 * ramp bywa nieskończenie blisko 1 głęboko w postaci (ciemne ciepłe kreski leżą blisko
 * magenty w chromatyczności) i despill barwił wtedy kreskę ust na oliwkowo. Nie „alpha ≈ 0":
 * to z kolei gubiłoby WĄSKIE prześwity między kosmykami, które nigdy nie dochodzą do pełnej
 * przezroczystości, a spill niosą. 0.9 = „piksel jest w ≥10% tłem" — obie skrajności odpadają.
 */
export const BAND_SEED_ALPHA = 0.9;
/** Przebiegi rozlewania koloru w obszar a=0 (patrz „color bleed" niżej). */
export const BLEED_PASSES = 3;
/**
 * Próg „czy dziura wygląda jak tło" (patrz sekcja flood-fill): dopuszczalne odchylenie
 * mediany jasności dziury od jasności klucza. ZMIERZONE na 6 próbkach: KAŻDY legalny
 * prześwit ma odchylenie ≤0.07 (zwykle ≤0.025) — sygnał jest zaskakująco czysty, więc
 * próg 0.20 daje ~3× zapasu na winietowanie, a wciąż łapie ciemniejszy obiekt w barwie
 * klucza. Luźniej, gdy klucz ZADANY: user wybrał kolor pod postać, więc deklaruje brak
 * kolizji — wolno nam bardziej wierzyć, że wszystko w tej barwie to tło.
 */
export const HOLE_LUM_TOL = 0.2;
export const HOLE_LUM_TOL_KEYED = 0.3;
