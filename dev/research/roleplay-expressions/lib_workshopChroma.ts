import sharp from "sharp";

/**
 * Wycinanie tła w kolorze klucza (chroma-key) z WYNIKÓW warsztatu — algorytm pod
 * PORTRETY VN z antyaliasingiem, nie pod ikony o twardych krawędziach (poprzednia
 * wersja była portem `icon_split.py` z rpg-helpera i dziedziczyła jego kalibrację).
 *
 * Pipeline — każdy etap O(px), bez nawrotów po pikselach. ZMIERZONE dla 848×1264:
 * ~250 ms całości, z czego ~115 ms to dekod+enkod PNG w sharpie (identyczny koszt miała
 * stara wersja: 145 ms łącznie). Sam algorytm ≈130 ms na ~1 Mpx: cena kilku przebiegów
 * (alfa, flood-fill, dziury, pasmo, despill, bleed) zamiast jednego progu. Warsztat
 * i tak czeka na model dziesiątki sekund na obraz, więc +110 ms jest bez znaczenia.
 *  1. próbka klucza z PASA BRZEGOWEGO (lewa/prawa/góra), mediana TYLKO z pikseli
 *     zdających bramkę „keyness" — włosy w rogu nie zatruwają mediany;
 *  2. alfa ze SMOOTHSTEPU po dystansie CHROMATYCZNOŚCI rg (nie po dystansie RGB):
 *     niezmiennicza względem jasności, więc cień/gradient na tle nie zostaje
 *     kryjącą łatą, a ramp jest szeroki (miękka krawędź zamiast binarnej);
 *  3. UNPREMULTIPLY krawędzi — odzyskanie prawdziwego koloru z C = a·F + (1−a)·K;
 *     to matematyka, nie heurystyka: usuwa obwódkę u źródła, zamiast ją maskować;
 *  4. despill w paśmie ~2 px W GŁĄB sylwetki (tam spill zostaje przy a=255);
 *  5. flood-fill z rozróżnianiem dziur: prześwity we włosach zostają przezroczyste,
 *     obszary „niepodobne do tła" wracają do pełnej alfy;
 *  6. color bleed w obszar a=0, żeby stratny zapis nie wylał koloru klucza z powrotem
 *     na widoczne krawędzie.
 *
 * Kroków 4–5 oryginału (largest-component, tight-crop + recenter) świadomie NIE
 * portujemy: kadr musi zostać nienaruszony, żeby sprite'y VN były wymienne 1:1.
 *
 * Klucz ZADANY (`opts.key`) traktujemy jako punkt wyjścia, nie jako gotową wartość:
 * generator renderuje „#00FF00" jako (24,240,20) — w chromatyczności to aż 0.18
 * obok nominału (ZMIERZONE), więc keying prosto z nominału dawałby półprzezroczyste
 * tło. Nominał służy do ROZPOZNANIA pasa, a keyingiem rządzi mediana próbki.
 */

/** Szerokość pasa brzegowego próbkowania (px). Dół pomijamy — sięgają tam ramiona. */
const BAND = 8;
/**
 * Bramka przynależności do klucza: rzut chromy piksela na oś klucza (keyness).
 * 0 = szarość, 1 = kolor klucza. Wybrana zamiast kuli w chromatyczności, bo jest
 * KIERUNKOWA: dopuszcza „wyblakły" klucz (renderowana zieleń ma keyness 0.86 przy
 * dystansie chromy 0.18 od nominału), a odrzuca inne barwy niezależnie od nasycenia.
 * ZMIERZONE: tło 0.86–0.93, skóra/szarość ±0.03 → próg 0.5 leży w szerokiej dolinie.
 */
const KEYNESS_GATE = 0.5;
/** Pas musi być w ≥60% w kolorze klucza, inaczej to nie jest render na chroma → null. */
const DETECT_FRAC = 0.6;
/** Mediana pasa musi być WYRAŹNIE zielona, gdy klucza nie zadano (zgodność wsteczna). */
const DETECT_GREENNESS = 60;
/**
 * Klucz musi być NASYCONY — dla szarości oś klucza nie istnieje (|k|→0, keyness
 * eksploduje). Chroni też przed zadaniem koloru tła-kontrolnego rgb(214,214,210).
 */
const MIN_KEY_CHROMA = 20;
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
const T_IN_MIN = 0.04;
const T_IN_MAX = 0.1;
const T_OUT = 0.25;
/**
 * Miękka bramka barwy (zamiast twardego `continue` starej wersji): piksel bez ŻADNEJ
 * domieszki klucza nie może zostać wycięty, choćby dystans chromy mówił inaczej.
 * W praktyce rzadko wiąże (kula chromy i rzut na oś zgadzają się dla nasyconych
 * kluczy) — to tania siatka bezpieczeństwa dla barw skrajnie odbarwionych.
 */
const GATE_LO = 0.05;
const GATE_HI = 0.25;
/**
 * Strażnik ciemnych pikseli: przy Y→0 chromatyczność to dzielenie przez ~0, więc
 * (r+g+b) rzędu kilkunastu daje losowe kierunki. Poniżej DARK_LO ufamy wyłącznie
 * jasności → pełna alfa. UWAGA: to próg BEZWZGLĘDNY, zakłada JASNY klucz (Y≈200+);
 * dla ciemnego klucza chroma-key i tak jest bezużyteczny (patrz MIN_KEY_CHROMA).
 */
const DARK_LO = 8;
const DARK_HI = 24;
/** Alfa poniżej progu = „przezroczyste" dla flood-filla (jak alpha_threshold=8). */
const BG_ALPHA = 8 / 255;
/** Unpremultiply tylko powyżej tej alfy — niżej dzielenie wzmacnia szum do losowych barw. */
const UNPREMUL_MIN = 0.03;
/** Despill sięga 2 px w głąb obszaru kryjącego — ZMIERZONY pierścień spillu to 4–6 px,
 *  ale głębiej niż 2 px od krawędzi keyness spada do 0.05–0.11 i tłumienie zaczyna
 *  zjadać legalne barwy (np. zielony sweter) bardziej, niż ratuje. */
const DESPILL_DEPTH = 2;
/**
 * Od jakiej alfy piksel liczy się jako KRAWĘDŹ (kotwica pasma despillu). Nie „alpha < 1":
 * ramp bywa nieskończenie blisko 1 głęboko w postaci (ciemne ciepłe kreski leżą blisko
 * magenty w chromatyczności) i despill barwił wtedy kreskę ust na oliwkowo. Nie „alpha ≈ 0":
 * to z kolei gubiłoby WĄSKIE prześwity między kosmykami, które nigdy nie dochodzą do pełnej
 * przezroczystości, a spill niosą. 0.9 = „piksel jest w ≥10% tłem" — obie skrajności odpadają.
 */
const BAND_SEED_ALPHA = 0.9;
/** Przebiegi rozlewania koloru w obszar a=0 (patrz „color bleed" niżej). */
const BLEED_PASSES = 3;
/**
 * Próg „czy dziura wygląda jak tło" (patrz sekcja flood-fill): dopuszczalne odchylenie
 * mediany jasności dziury od jasności klucza. ZMIERZONE na 6 próbkach: KAŻDY legalny
 * prześwit ma odchylenie ≤0.07 (zwykle ≤0.025) — sygnał jest zaskakująco czysty, więc
 * próg 0.20 daje ~3× zapasu na winietowanie, a wciąż łapie ciemniejszy obiekt w barwie
 * klucza. Luźniej, gdy klucz ZADANY: user wybrał kolor pod postać, więc deklaruje brak
 * kolizji — wolno nam bardziej wierzyć, że wszystko w tej barwie to tło.
 */
const HOLE_LUM_TOL = 0.2;
const HOLE_LUM_TOL_KEYED = 0.3;

export type ChromaKey = { r: number; g: number; b: number };

function clamp255(v: number): number {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

function median(values: number[]): number {
  values.sort((a, b) => a - b);
  return values[values.length >> 1];
}

/** Luma BT.601 — używana tylko do progów jasności (strażnik ciemności, test dziur). */
function luma(r: number, g: number, b: number): number {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Oś klucza w przestrzeni chromy: k = K − mean(K). Rzut piksela na tę oś (keyness)
 * daje „ile w pikselu klucza" niezależnie od jasności; k sumuje się do zera, więc
 * odjęcie krotności k NIE zmienia sumy kanałów (despill zachowuje jasność).
 */
function keyAxis(key: ChromaKey) {
  const m = (key.r + key.g + key.b) / 3;
  const kr = key.r - m;
  const kg = key.g - m;
  const kb = key.b - m;
  const kk = kr * kr + kg * kg + kb * kb;
  return { kr, kg, kb, kk, mag: Math.sqrt(kk) };
}

/** Chromatyczność rg: r/(r+g+b), g/(r+g+b). Suma 0 → zwracamy środek (szarość). */
function chroma(r: number, g: number, b: number): [number, number] {
  const s = r + g + b;
  return s > 0 ? [r / s, g / s] : [1 / 3, 1 / 3];
}

/**
 * Wytnij tło w kolorze klucza na przezroczystość. Zwraca PNG RGBA albo null, gdy
 * w obrazie NIE MA tła w kolorze klucza (nie zgadujemy — caller zapisuje oryginał).
 *
 * @param opts.key kolor klucza z pola projektu. Podany → punkt wyjścia detekcji
 *   (doprecyzowany medianą próbki, patrz nagłówek). Pominięty → zachowanie wsteczne:
 *   próbkujemy pas i tniemy tylko tło WYRAŹNIE zielone.
 */
export async function chromaCutout(
  input: Buffer,
  opts?: { key?: ChromaKey },
): Promise<Buffer | null> {
  const { data, info } = await sharp(input)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const w = info.width;
  const h = info.height;
  const n = w * h;
  if (info.channels !== 4 || w < BAND * 4 || h < BAND * 4) return null;

  // ── 1. KLUCZ: hint → bramka keyness na pasie → mediana zdających ──────────────
  //
  // Hint tylko WSKAZUJE oś barwy; wartość keyingu bierzemy z próbki, bo generator
  // renderuje klucz z odchyłką (patrz nagłówek). Bez hintu: mediana całego pasa musi
  // być wyraźnie zielona — stare projekty i neutralne tła przechodzą nietknięte.
  const bandIdx: number[] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < BAND; x++) {
      bandIdx.push(y * w + x, y * w + (w - 1 - x));
    }
  }
  for (let x = BAND; x < w - BAND; x++) {
    for (let y = 0; y < BAND; y++) bandIdx.push(y * w + x);
  }

  const keyed = !!opts?.key;
  let hint: ChromaKey;
  if (opts?.key) {
    hint = opts.key;
  } else {
    const rs: number[] = [];
    const gs: number[] = [];
    const bs: number[] = [];
    for (const px of bandIdx) {
      const i = px * 4;
      rs.push(data[i]);
      gs.push(data[i + 1]);
      bs.push(data[i + 2]);
    }
    hint = { r: median(rs), g: median(gs), b: median(bs) };
    if (hint.g - Math.max(hint.r, hint.b) < DETECT_GREENNESS) return null;
  }

  const hintAxis = keyAxis(hint);
  if (hintAxis.mag < MIN_KEY_CHROMA) return null; // klucz nienasycony → nie da się keyować

  // Bramka: keyness liczony względem HINTU (nominału), nie względem próbki.
  const passR: number[] = [];
  const passG: number[] = [];
  const passB: number[] = [];
  for (const px of bandIdx) {
    const i = px * 4;
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const m = (r + g + b) / 3;
    const kn =
      ((r - m) * hintAxis.kr + (g - m) * hintAxis.kg + (b - m) * hintAxis.kb) / hintAxis.kk;
    if (kn >= KEYNESS_GATE) {
      passR.push(r);
      passG.push(g);
      passB.push(b);
    }
  }
  if (passR.length < bandIdx.length * DETECT_FRAC) return null; // pas nie jest tłem klucza

  // Mediany liczymy na KOPIACH: median() sortuje w miejscu, a passR/G/B muszą zostać
  // w kolejności pikseli — niżej łączymy je w trójki (r,g,b) TEGO SAMEGO piksela.
  const key: ChromaKey = {
    r: median(passR.slice()),
    g: median(passG.slice()),
    b: median(passB.slice()),
  };
  const axis = keyAxis(key);
  if (axis.mag < MIN_KEY_CHROMA) return null;
  const [kcr, kcg] = chroma(key.r, key.g, key.b);
  const keyY = luma(key.r, key.g, key.b);

  // T_IN adaptacyjny: p99 dystansu chromy W PASIE (czyli „tak bardzo potrafi się
  // wahać TO tło") — kalibruje próg do szumu konkretnego renderu zamiast zgadywać
  // jedną stałą dla zieleni (szum 0.077) i magenty (0.021) naraz.
  const bandDist: number[] = [];
  for (let i = 0; i < passR.length; i++) {
    const [cr, cg] = chroma(passR[i], passG[i], passB[i]);
    bandDist.push(Math.sqrt((cr - kcr) ** 2 + (cg - kcg) ** 2));
  }
  bandDist.sort((a, b) => a - b);
  const p99 = bandDist[Math.min(bandDist.length - 1, Math.floor(bandDist.length * 0.99))];
  const tIn = Math.min(T_IN_MAX, Math.max(T_IN_MIN, p99));

  // ── 2. ALFA: smoothstep po dystansie chromy × miękka bramka × strażnik ciemności ─
  //
  // a = 1 − trust·(1 − aChroma): tam, gdzie chromatyczności NIE ufamy (piksel prawie
  // czarny albo bez śladu klucza), alfa dąży do pełnej — „nie wiem" znaczy „zostaw".
  const alpha = new Float32Array(n);
  for (let px = 0, i = 0; px < n; px++, i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    // Chroma/keyness inline i Math.sqrt zamiast Math.hypot: to pętla po 1 Mpx, więc
    // alokacja pary na piksel i wolniejszy (odporny na przepełnienie) hypot kosztują
    // razem ~5× więcej niż cała reszta etapu. Zakres wartości jest tu bezpieczny.
    const s = r + g + b;
    const cr = s > 0 ? r / s : 1 / 3;
    const cg = s > 0 ? g / s : 1 / 3;
    const dr = cr - kcr;
    const dg = cg - kcg;
    const aChroma = smoothstep(tIn, T_OUT, Math.sqrt(dr * dr + dg * dg));
    const m = s / 3;
    const kn = ((r - m) * axis.kr + (g - m) * axis.kg + (b - m) * axis.kb) / axis.kk;
    const trust = smoothstep(GATE_LO, GATE_HI, kn) * smoothstep(DARK_LO, DARK_HI, luma(r, g, b));
    alpha[px] = 1 - trust * (1 - aChroma);
  }

  // ── 3. FLOOD-FILL: co jest tłem połączonym z brzegiem ─────────────────────────
  const bg = new Uint8Array(n);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  for (let y = 0; y < h; y++) {
    for (const px of [y * w, y * w + w - 1]) {
      if (alpha[px] < BG_ALPHA && !bg[px]) {
        bg[px] = 1;
        queue[tail++] = px;
      }
    }
  }
  for (let x = 0; x < w; x++) {
    for (const px of [x, (h - 1) * w + x]) {
      if (alpha[px] < BG_ALPHA && !bg[px]) {
        bg[px] = 1;
        queue[tail++] = px;
      }
    }
  }
  while (head < tail) {
    const px = queue[head++];
    const x = px % w;
    for (let k = 0; k < 4; k++) {
      const j =
        k === 0 ? (x > 0 ? px - 1 : -1) : k === 1 ? (x < w - 1 ? px + 1 : -1) : k === 2 ? px - w : px + w;
      if (j < 0 || j >= n || bg[j] || alpha[j] >= BG_ALPHA) continue;
      bg[j] = 1;
      queue[tail++] = j;
    }
  }
  if (!tail) return null; // brzeg nie wycięty mimo zdanej detekcji → zostaw oryginał

  // ── 4. DZIURY: prześwity we włosach ZOSTAJĄ przezroczyste ─────────────────────
  //
  // Stara wersja przywracała pełną alfę KAŻDEJ przezroczystości niepołączonej z rogami
  // — a prześwity między kosmykami i wnętrza pętli kolczyków to TŁO (ZMIERZONE: 14–15
  // obszarów, 2–3% obrazu). Odwracamy domyślną odpowiedź: dziura zostaje przezroczysta,
  // chyba że NIE wygląda jak tło.
  //
  // Czym mierzymy „wygląda jak tło"? NIE ciasnością dopasowania chromy — każdy piksel
  // dziury ma z definicji dystans < T_IN, więc taki test byłby TAUTOLOGIĄ. Mierzymy
  // MEDIANĄ JASNOŚCI, bo alfa jest z założenia ślepa na jasność (to fix na gradient
  // tła), więc jedyny realny fałszywy alarm to obszar w barwie klucza, ale o innej
  // jasności (cień/cel-shading). ZMIERZONE: każdy legalny prześwit ma medianę Y w
  // granicach 7% jasności klucza — sygnał czysty, próg HOLE_LUM_TOL z zapasem.
  //
  // ODRZUCONE po pomiarach: test „jednorodności Y wewnątrz dziury" (miał łapać obiekty
  // teksturowane). Legalne prześwity mają odchylenie Y od 1.6 do 34.8 — tło MIĘDZY
  // kosmykami jest zacienione, więc test wywalał prawdziwe prześwity (2-magenta: 9.6 tys.
  // px w barwie klucza wracało jako kryjące), a płaskiego cel-shadingu i tak by nie złapał.
  //
  // UCZCIWIE: dyskryminator jest SŁABY przy domyślnym cel-shadingu. Płaska plama
  // w barwie klucza ORAZ w jasności klucza (zielone oko na zielonym tle) przejdzie test
  // i zostanie wycięta — lokalnie jest nieodróżnialna od tła. Próg powierzchni nie
  // pomoże (pętla kolczyka i oko mają ten sam rząd wielkości). Obrona jest po stronie
  // usera: klucz dobiera się pod postać — i po to jest pole klucza w projekcie.
  const lumTol = keyed ? HOLE_LUM_TOL_KEYED : HOLE_LUM_TOL;
  const seen = new Uint8Array(n);
  const comp = new Int32Array(n);
  for (let start = 0; start < n; start++) {
    if (bg[start] || seen[start] || alpha[start] >= BG_ALPHA) continue;
    let ch = 0;
    let ct = 0;
    comp[ct++] = start;
    seen[start] = 1;
    const ys: number[] = [];
    while (ch < ct) {
      const px = comp[ch++];
      const i = px * 4;
      ys.push(luma(data[i], data[i + 1], data[i + 2]));
      const x = px % w;
      for (let k = 0; k < 4; k++) {
        const j =
          k === 0 ? (x > 0 ? px - 1 : -1) : k === 1 ? (x < w - 1 ? px + 1 : -1) : k === 2 ? px - w : px + w;
        if (j < 0 || j >= n || seen[j] || bg[j] || alpha[j] >= BG_ALPHA) continue;
        seen[j] = 1;
        comp[ct++] = j;
      }
    }
    const medY = median(ys);
    const looksLikeBg = Math.abs(medY - keyY) / (keyY || 1) <= lumTol;
    if (!looksLikeBg) for (let k = 0; k < ct; k++) alpha[comp[k]] = 1;
  }

  // Tło połączone z brzegiem: dociśnij do zera (resztki 1–7/255 są niewidoczne, ale
  // zerowa alfa jest warunkiem sensownego color bleedu niżej).
  for (let px = 0; px < n; px++) if (bg[px]) alpha[px] = 0;

  // ── 5. PASMO DESPILLU: pierścień PRZY TLE + DESPILL_DEPTH px w głąb ──────────
  //
  // Stara wersja despillowała tylko przy 0 < a < 255 — czyli dokładnie tam, gdzie jej
  // binarna alfa NIGDY nie trafiała (halo miało a=255). Dylatujemy pasmo w głąb, bo
  // ZMIERZONY pierścień spillu (keyness 0.46–0.59 przy krawędzi) leży w obszarze
  // w pełni kryjącym.
  //
  // Pasmo KOTWICZYMY W KRAWĘDZI (alfa < BAND_SEED_ALPHA), nie w „każdym pikselu o alfie
  // < 1" i nie w „pikselach zerowej alfy" — patrz BAND_SEED_ALPHA: pierwsze barwiło kreskę
  // ust na oliwkowo, drugie gubiło wąskie prześwity między kosmykami (ZAOBSERWOWANE
  // odpowiednio na 2-magenta i 3-cyan).
  //
  // Kolejka rusza z SAMEJ GRANICY: wnętrze tła (~450 tys. px) nic nie wnosi, bo despill
  // i tak działa tylko przy a > 0.
  const band = new Uint8Array(n);
  const depth = new Uint8Array(n);
  let bh = 0;
  let bt = 0;
  for (let px = 0; px < n; px++) {
    if (alpha[px] >= BAND_SEED_ALPHA) continue;
    const x = px % w;
    if (
      (x > 0 && alpha[px - 1] >= BAND_SEED_ALPHA) ||
      (x < w - 1 && alpha[px + 1] >= BAND_SEED_ALPHA) ||
      (px >= w && alpha[px - w] >= BAND_SEED_ALPHA) ||
      (px < n - w && alpha[px + w] >= BAND_SEED_ALPHA)
    ) {
      band[px] = 1;
      queue[bt++] = px;
    }
  }
  while (bh < bt) {
    const px = queue[bh++];
    const d = depth[px];
    const x = px % w;
    for (let k = 0; k < 4; k++) {
      const j =
        k === 0 ? (x > 0 ? px - 1 : -1) : k === 1 ? (x < w - 1 ? px + 1 : -1) : k === 2 ? px - w : px + w;
      // Przez wnętrze tła nie wędrujemy (nic tam nie despillujemy, a to 450 tys. px);
      // jego granica i tak trafiła do kolejki wyżej.
      if (j < 0 || j >= n || band[j] || alpha[j] < BG_ALPHA) continue;
      if (alpha[j] < BAND_SEED_ALPHA) {
        // Wciąż krawędź — idziemy dalej za darmo, głębokość się nie nalicza.
        band[j] = 1;
        depth[j] = 0;
        queue[bt++] = j;
      } else if (d < DESPILL_DEPTH) {
        band[j] = 1;
        depth[j] = d + 1;
        queue[bt++] = j;
      }
    }
  }

  // ── 6. UNPREMULTIPLY + DESPILL + zapis alfy ──────────────────────────────────
  for (let px = 0, i = 0; px < n; px++, i += 4) {
    const a = alpha[px];
    let r = data[i];
    let g = data[i + 1];
    let b = data[i + 2];

    // Unpremultiply: piksel krawędzi to C = a·F + (1−a)·K przy ZNANYM K (klucz) i a,
    // więc F wyliczamy wprost. Bez tego kolor klucza zostaje w kanale RGB i wychodzi
    // obwódką na każdym tle innym niż klucz.
    if (a > UNPREMUL_MIN && a < 1) {
      r = clamp255((r - (1 - a) * key.r) / a);
      g = clamp255((g - (1 - a) * key.g) / a);
      b = clamp255((b - (1 - a) * key.b) / a);
    }

    // Despill wariantu „maximum", ale GENERYCZNY względem klucza: zamiast
    // `g = min(g, max(r,b))` (działa wyłącznie dla zieleni) zbijamy do zera rzut na oś
    // klucza. Dla zieleni daje to niemal identyczny wynik co klasyk, a dla magenty/cyanu
    // w ogóle działa. Bonus: k sumuje się do zera, więc jasność piksela zostaje.
    if (band[px] && a > 0) {
      const m = (r + g + b) / 3;
      const kn = ((r - m) * axis.kr + (g - m) * axis.kg + (b - m) * axis.kb) / axis.kk;
      if (kn > 0) {
        r = clamp255(r - kn * axis.kr);
        g = clamp255(g - kn * axis.kg);
        b = clamp255(b - kn * axis.kb);
      }
    }

    data[i] = r;
    data[i + 1] = g;
    data[i + 2] = b;
    data[i + 3] = Math.round(a * 255);
  }

  // ── 7. COLOR BLEED: rozlej kolor w obszar a=0 ────────────────────────────────
  //
  // Piksele w pełni przezroczyste zachowują kolor klucza, którego nikt nie widzi —
  // dopóki wynik nie pójdzie przez stratny zapis (WebP), gdzie podpróbkowanie chromy
  // wciąga ten kolor z powrotem na widoczne krawędzie. Rozlewamy kolor z sąsiadów
  // kryjących; BLEED_PASSES px wystarcza na typowe 2×2 podpróbkowanie.
  //
  // Idziemy FRONTEM (kolejka), nie skanem całego obrazu na przebieg: rozlanie dotyczy
  // ~3 px wokół sylwetki, więc skan 3× po 1 Mpx byłby 20× droższy niż praca do wykonania.
  const bleed = new Uint8Array(n);
  for (let px = 0; px < n; px++) bleed[px] = data[px * 4 + 3] > 0 ? 1 : 0;
  const queued = new Uint8Array(n); // żeby ten sam piksel nie trafił na front dwa razy
  let frontier: number[] = [];
  for (let px = 0; px < n; px++) {
    if (bleed[px]) continue;
    const x = px % w;
    if (
      (x > 0 && bleed[px - 1]) ||
      (x < w - 1 && bleed[px + 1]) ||
      (px >= w && bleed[px - w]) ||
      (px < n - w && bleed[px + w])
    ) {
      frontier.push(px);
    }
  }
  for (let pass = 0; pass < BLEED_PASSES && frontier.length; pass++) {
    // Kolor liczymy dla CAŁEGO frontu przed oznaczeniem go jako wypełniony, żeby
    // piksele z tego samego przebiegu nie zasilały się nawzajem (rozmyłoby to kolor).
    for (const px of frontier) {
      const x = px % w;
      let sr = 0;
      let sg = 0;
      let sb = 0;
      let cnt = 0;
      for (let k = 0; k < 4; k++) {
        const j =
          k === 0 ? (x > 0 ? px - 1 : -1) : k === 1 ? (x < w - 1 ? px + 1 : -1) : k === 2 ? px - w : px + w;
        if (j < 0 || j >= n || !bleed[j]) continue;
        const o = j * 4;
        sr += data[o];
        sg += data[o + 1];
        sb += data[o + 2];
        cnt++;
      }
      if (!cnt) continue;
      const o = px * 4;
      data[o] = Math.round(sr / cnt);
      data[o + 1] = Math.round(sg / cnt);
      data[o + 2] = Math.round(sb / cnt);
    }
    const nextFrontier: number[] = [];
    for (const px of frontier) bleed[px] = 1;
    for (const px of frontier) {
      const x = px % w;
      for (let k = 0; k < 4; k++) {
        const j =
          k === 0 ? (x > 0 ? px - 1 : -1) : k === 1 ? (x < w - 1 ? px + 1 : -1) : k === 2 ? px - w : px + w;
        if (j < 0 || j >= n || bleed[j] || queued[j]) continue;
        queued[j] = 1;
        nextFrontier.push(j);
      }
    }
    frontier = nextFrontier;
  }

  return sharp(data, { raw: { width: w, height: h, channels: 4 } })
    .png()
    .toBuffer();
}
