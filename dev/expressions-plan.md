# Miny i pozy w Talking Heads: plan wdrożenia (v2, 2026-11-24)

v2 = v1 poprawiony po recenzji adwersarza (`dev/review-expressions-plan.md`). Poprzednia wersja jest w historii git. Jak potraktowano każde znalezisko: sekcja 13 „Odpowiedź na recenzję”.

Prośba użytkownika: „Emocje i pozy”. Przenosimy proces z aplikacji roleplay do Foundry:
- MG robi z portretu postaci zestaw min (później póz);
- przełącza minę popiersia na scenie;
- opcjonalnie mina idzie za znacznikiem w czacie.

Mina podmienia się na popiersiu 1:1, w tym samym kadrze. Parallax, światło i miękkie krawędzie działają dalej.

**Najważniejsza zmiana względem v1:** model edytuje cały obraz, ale do miny bierzemy z wyniku **tylko łatę głowy** i wklejamy ją na kotwicę. Tułów, alfa poza łatą i mapa głębi zostają z kotwicy bit w bit. Wymiana jest więc 1:1 z definicji, a nie dzięki progom wyrównania (wzorzec: AI Tile w ai-gen też wycina z pełnego wyniku tylko swój prostokąt, `tile/tile-core.mjs` nagłówek W7-B).

Źródła:
- `dev/research/roleplay-expressions/` (FINDINGS.md i kod roleplay);
- `dev/research/expressions-modules.md` (inne moduły i narzędzia);
- `dev/proposal.md`, `dev/review-expressions-plan.md`;
- kod Talking Heads (TH), moinens-ai-gen (ai-gen) i rdzenia Foundry 14.363 (`resources/app`).

Oznaczenia: **[Z]** = zweryfikowane w kodzie (plik:linia albo funkcja), **[A]** = założenie do sprawdzenia (z opisem, jak), **[R]** = wniosek z researchu modułów.

---

## 1. Stan wyjściowy

### Talking Heads
- **[Z] Wpis sceny ma pole `emotion`** (`state.mjs` `cleanEntry`, limit `LIMITS.emotion`). `api.setEmotion(id, emotion)` (`module.mjs` `buildApi`) ustawia **tylko tekst**: nikt go nie czyta.
- **[Z] Obraz i mapa wpisu** pochodzą z flagi aktora bazowego `flags.moinens-talking-heads.art` (`module.mjs:113-116` `entryFor`): `img = art.cutout || art.base || actor.img`, `depth = art.depth`. Kopia trafia do stanu sceny (ustawienie świata), razem z `actorUuid` aktora bazowego.
- **[Z] Nie ma okna konfiguracji `art`.** Flaga jest tylko czytana (`module.mjs:113`). Faza 3 propozycji (cutout, konfiguracja aktora) nie jest wdrożona.
- **[Z] Ponowne `show` dla wpisu, który już stoi, nadpisuje `img`/`depth` z `entryFor`** (`state.mjs:160-163`, pętla po `PATCH_KEYS`). `toggleSelected` woła `show` dla wszystkich zaznaczonych, gdy choć jeden jest poza sceną (`controls.mjs:57`). Dziś to bez znaczenia, po minach zresetowałoby obraz do domyślnego (a `emotion` zostałoby stare).
- **[Z] `slots` trzyma tylko `{l, r}`** (`state.mjs:83-87`).
- **[Z] Zmiana `img` na scenie to twarde cięcie.** `stage.mjs:344-361` `apply()`: `n.img.src = e.img`; na mapę głębi (do 2,5 s) czeka tylko popiersie, które wchodzi (`n.waiting`).
- **[Z] Parallax** (`depth-aigen.mjs`): zasoby w `assets` z kluczem `${img}|${depth}` (`:74, :113-135`), bez limitu i bez sprzątania. Ten sam plik mapy dla dwóch obrazów wczytałby się na GPU dwa razy. Gdy zasób nie jest gotowy, `draw()` zdejmuje `depth-live` i popiersie jest płaskie (`:181-183`). Ruch (sprężyny) jest per wpis (`motions` po `id`), więc przeżyje zmianę obrazu. `webglcontextlost` tylko ustawia `lost` (`:81`).
- **[Z] Przy `depth-live` `<img>` ma `opacity: 0`** (`styles/module.css:63`), służy tylko jako prostokąt.
- **[Z] Pisarz** przyjmuje operacje tylko od MG (`writer.mjs:31-35`). Każda operacja to zapis ustawienia świata rozsyłany do wszystkich.
- **[Z] Portrety testowe** (`worlds/invincible/portraits`): 3 obrazy 941×1672 z tłem i `_depth.webp` do każdego. **Cutouty tych trzech portretów już są** (`dev/demo/*_cutout.webp`, 941×1672 RGBA, z testu ToonOut w propozycji §7).

### moinens-ai-gen
- **[Z] `api.generateImage({ typeKey, description, name, refs, width, height, count, pick, saveTo:{dir,name}, output:{maxEdge,quality,format}, caller, signal })`** (`api.mjs:110-200`), tylko MG:
  - rozmiar przechodzi przez `configFor` → `round16` → `fitConfig` (dopasowanie do modelu);
  - zwraca `{ paths, path, cost, candidates:[{index,path,cost}], failed, prompt }`; bez Blobów;
  - gdy po opłaconej generacji żaden zapis się nie uda, rzuca błąd z `e.candidates` (z Blobami) i `e.cost` (`api.mjs:160-166`);
  - **nie przekazuje `mask`**, choć `executeGeneration` i dostawca OpenAI ją przyjmują (`generate-flow.mjs:280, 327`; `openai.mjs:24, 51`).
- **[Z] Zapis (`save-image.mjs:151-166` `saveImageBlobEx`)**:
  - nazwa pliku = `slug(name)` + znacznik czasu + losowy sufiks, więc `smile.r3_raw` → `smile-r3-raw-<czas><los>.webp`;
  - przy wyłączonym `optimizeImages` `output` jest ignorowane i plik idzie przez `blobToWebp(blob, 0.92)` (stratnie);
  - przy włączonym jakość jest przycinana do ≤ 1 (`optimize.mjs:129`), a enkoder wybiera local-media-optimizer albo canvas.
- **[Z] ai-gen ma już czysty, bezstratny koder PNG:** `encodePng({width,height,colorType,bitDepth,raw})` i `deflateZlib` przez `CompressionStream` (`depth/post.mjs:308-375`), testowany w Node. Bez pobierania czegokolwiek.
- **[Z] Renderer** wgrywa obraz bez przemnażania alfy i z mipmapami (`parallax-gl.mjs:176-179`); mapa to RGBA16F (`:203-204`). Ma `dropImage` i `dropDepth` (`:187, :254`). Limit boku tekstury to naturalny rozmiar obrazu, najwyżej 4096 (`portrait-core.mjs:160-169`); dawną regułę „1,5 × wyświetlany rozmiar” ai-gen celowo usunął (W6-Q: tekstura była bardziej miękka niż sam obraz).
- **[Z] `fitSizeFor`** nie jest funkcją API najwyższego poziomu: dla MG jest `api.providers.fitSizeFor` (`module.mjs:93`). Dla Gemini daje najbliższy aspekt z listy (9:16 → 864×1536, `models.mjs:240-258`), a do Gemini idzie tylko `aspect_ratio` i `image_size` (`gemini.mjs:86, 159`), więc rozmiar wyjścia ustala dostawca.
- **[Z] Limity:** `api.limits.reserveBudget`, `recordCost` (dzienne i miesięczne, USD). Limitu „na sesję” nie ma.
- **[Z] Głębia:** `api.depth.run({ path, typeKey, depth, signal, recover })` powstaje dopiero w hooku `aiImageGen.ready` (`depth/entry.mjs:37-39`). Domyślnie maska BiRefNet lite włączona (`depth-settings.mjs:143`); na RTX 3070 Ti nie rusza (17 buforów zamiast 16) i jest pomijana z góry (`depth/plan.mjs:58-65`).
- **[Z] Anthropic:** publiczne API ai-gen nie wystawia transportu Anthropic (`module.mjs:86-108`); klucz jest w skarbcu świata tylko dla MG (`key-store.mjs:31`).
- **[Z] Maska przy edycji:** AI Tile porzucił maskę po teście na żywo („maska całego prostokąta = model rysuje kadr od nowa”, `tile/tile-core.mjs:34`).

### Rdzeń Foundry 14.363
- **[Z]** `foundry.data.operators.ForcedReplacement` i `ForcedDeletion`, skróty globalne `_replace` i `_del` (`client/client.mjs:68, 81`). Klucze `-=` są przestarzałe (`common/data/operators.mjs:17`). `setFlag` z obiektem scala go z zapisanym, więc usunięcia kluczy wymagają tych operatorów.

### Roleplay (wzorzec)
**[Z]** kotwica; miny = edycja wyłącznie kotwicy; tło w kolorze klucza i `chromaCutout` bez przycinania; surowy plik z kluczem jako referencja; rodowód `anchorImage`; 27 emocji × 3 poziomy, grupa „Bazowy” = neutral, smile, laugh, sad, angry, surprise, shy, worry. **[Z] Część klauzul rusza głową lub ręką** (np. sad L2 „lowered head”, laugh L3 „head tilted back”, dalsze grupy „tilted head”, „hand on chin”), a prompt roleplay pozwala na 15° obrotu głowy.

---

## 2. Co gdzie żyje

| Element | Moduł | Dlaczego |
|---|---|---|
| Dostawcy, edycje z referencją, budżet, log, szacunek kosztu | **ai-gen** (istnieje) | Jedno miejsce na klucze i wydatki. |
| Mała zmiana w `generateImage`: `saveTo.exactName` i `output.passthrough` | **ai-gen** (nowe, faza 2) | Bez tego surowy wynik zapisuje się stratnie i pod zmienioną nazwą (B1). |
| Chroma (`chromaKey(rgba,w,h,opts)`, czysta), łata głowy (`patch.mjs`), rejestracja (`align.mjs`), kotwica z cutoutu | **Talking Heads** `scripts/expr/` | Używa tego tylko TH. Decyzja z propozycji §7 dotyczyła narzędzia ToonOut, które dalej żyje w ai-gen. Funkcję można przenieść później, gdy będzie drugi użytkownik. |
| Zapis cutoutu min | **TH** przez `encodePng` z ai-gen (import po URL, jak parallax) i `FilePicker.upload` | Bezstratnie, z prostą alfą; canvas 2D tego nie gwarantuje. |
| Mapa głębi | **ai-gen** `api.depth.run` (istnieje) | Domyślnie jedna mapa na zestaw (mapa kotwicy). |
| `tools/cutout.py` (ToonOut) | **ai-gen** (faza 4, za zgodą Q6) | Decyzja propozycji §7. |
| Katalog min, prompty, model danych, pracownia, scena, czat | **Talking Heads** | Wiedza o popiersiach VN i synchronizacja sceny. |
| Typy obrazka `moinens-talking-heads.expression` (+ `.anchor` przy Q1=B) | **TH** rejestruje w ai-gen | Model, jakość i szablon MG ustawia w znanym oknie ai-gen. |

**Talking Heads działa bez ai-gen.** Faza 1 nie potrzebuje generacji; bez ai-gen przyciski generowania są ukryte.

---

## 3. Model danych

### 3.1 Flaga aktora bazowego
```js
flags["moinens-talking-heads"].art = {
  v: 2,
  // pola v1 (base, cutout, depth, heightMul, offsetY, flip, displayName): heightMul/offsetY/flip/displayName
  // zostają polami popiersia; base/cutout/depth czytamy tylko przy leniwej migracji do sets.base
  sets: {
    base: {                              // jedyny zestaw do fazy 5; nazwa "base" zostawia miejsce na pozy
      id: "k3j9x0pq",                    // losowy setId = nazwa folderu plików
      canvas: { w: 941, h: 1672 },       // RZECZYWISTY rozmiar kotwicy; wszystkie pliki zestawu mają ten rozmiar
      anchor: {
        id: "a1k2", origin: "original" | "repaint" | "upload",
        raw: "<kotwica na płaskim tle klucza>", cutout: "<kotwica z alfą>", depth: "<mapa>",
        key: "#00ff00", model?, at
      },
      face: { x, y, w, h } | null,       // prostokąt łaty głowy, ułamki płótna; ustawia MG (domyślny z alfy)
      default: "neutral",
      order: ["neutral", "smile", ...],
      items: {
        neutral: {
          label: "Neutralna",            // escapowana przy wyświetlaniu
          img: "<cutout miny, PNG z alfą>",
          raw: "<surowy wynik modelu>" | null,
          depth: null,                   // null = mapa kotwicy (domyślnie); ścieżka tylko po „Głębia” na żądanie
          anchorId: "a1k2",
          origin: "anchor" | "gen" | "upload",
          fit: { dx, dy, s, err } | null, // wynik rejestracji łaty (px płótna)
          status: "ok" | "shifted" | "nokey" | "oldAnchor",
          at, model?, cost?, level?
        }
      },
      history: { [key]: [{ img, raw, at }] } // najwyżej 3 wpisy na klucz
    }
  }
};
```
- **Klucz miny** pasuje do `^[a-z0-9_-]{1,40}$` (mieści się w `LIMITS.emotion`). Klucz jest stały, plik się zmienia [R: Shifting Faces Pair ID].
- **Zestaw po aktorze bazowym, nigdy po nazwie** [R: pułapka SillyTavern]. Pięciu strażników z jednego aktora dzieli zestaw, każdy wpis ma własną minę.
- **Jedno źródło prawdy:** `entryFor` czyta tylko `resolveExpression(normalizeArt(art))`. Pola v1 `base/cutout/depth` są wejściem migracji, nie drugim źródłem.
- **Leniwa migracja:** `normalizeArt()` robi z v1 zestaw `base` z jedną miną `neutral = { img: cutout||base, depth }`. Nic nie zapisujemy, dopóki MG czegoś nie zmieni.
- **`normalizeArt(raw)`**: czysta, testowana w Node; ścieżki przez `cleanPath`, etykiety przez `cleanText`, nieznane klucze odrzucone, historia obcięta do 3.
- **Pozy nie mają jeszcze pól** (`art.pose`, parametr `pose` w API): dojdą w fazie 5, gdy będą wymagania. Nazwa `sets.base` wystarcza, żeby nie migrować danych.
- **Zapis flagi zawsze w całości:** `actor.update({ "flags.moinens-talking-heads.art": _replace(art) })` [Z: operator w v14]. Dzięki temu „Usuń z listy” i obcięcie historii naprawdę usuwają klucze. Wszystkie zapisy idą przez jedną kolejkę w pracowni.

### 3.2 Pliki na dysku
- **Folder:** `moinens-talking-heads/sets/<setId>/` w katalogu Data (ten sam korzeń co cutouty w propozycji §7.2, wspólny dla wszystkich światów, jak `ai-image-gen/`).
- **Nazwy:** `<key>.<los6>.png` (cutout), `<key>.<los6>_raw.png` (surowy wynik), `anchor.<los6>_raw.png`, `anchor.<los6>.png`. Losowy sufiks zamiast `rev`: kopia aktora dzieli folder, a dwie regeneracje nie mogą trafić w tę samą nazwę (upload Foundry nadpisuje) [A: nadpisywanie przy uploadzie; i tak go unikamy].
- **Nigdy nie nadpisujemy.** Foundry nie kasuje plików. Pracownia pokazuje listę plików folderu, których nie wskazuje flaga (do ręcznego usunięcia).
- **Miny nie są tajne.** Stan sceny już dziś niesie `actorUuid` i ścieżki, a pliki w Data są dostępne po URL. Sekretna tożsamość opiera się tylko na migawce `name` (`state.mjs:8-10`). Klucze własnych min nie powinny zdradzać fabuły (uwaga w pomocy).

### 3.3 Wpis sceny i synchronizacja
- **Wpis dostaje kopie pól** `emotion` (klucz), `img` i `depth` miny w chwili wyboru (`depth` miny albo mapa kotwicy).
- **`api.setExpression(idOrTarget, key)`**: MG rozwiązuje klucz na pliki i wysyła istniejące `set {emotion, img, depth}` (jedna operacja, jeden zapis). `key = null` → mina domyślna. Błędy: `noActor`, `noKey`, `notReady` (status ≠ ok).
- **Zmiana reducera (jawna, z testami):** `show` dla wpisu, który już stoi, nie nadpisuje `img`, `depth` i `emotion`, chyba że wołający poda je w `opts.entry`. Ponowne wystawienie zachowuje minę. Pamięci miny między zejściem a wejściem nie robimy (wejście = mina domyślna).
- **Regeneracja miny, która jest na scenie:** pisarz w `updateActor` odświeża wpisy tego aktora, które pokazują zmieniony klucz.
- **Spóźniony gracz** widzi stan sceny, czyli aktualną minę [R: Theatre #124, ViNo].
- **Przeładowanie u graczy:** zależy od tego, czy gracz dostaje flagi cudzego aktora. **[A]** Wg wiedzy recenzenta Foundry wysyła klientom wszystkich aktorów świata. Test w fazie 1a: konsola Test Gracz 1, `game.actors.get(id)?.getFlag("moinens-talking-heads","art")` dla aktora bez uprawnień. Tak → gracz przeładowuje obrazy min z flagi. Nie → wpis sceny dostaje opcjonalną listę `pre` (same ścieżki obrazów).

---

## 4. Generowanie (faza 2)

### 4.1 Kotwica: dwie drogi (decyzja Q1)
Obie kończą się tym samym: `canvas` = rozmiar kotwicy, `anchor.raw` (płaskie tło klucza), `anchor.cutout` (alfa), `anchor.depth`.

**A. Oryginał + cutout (rekomendowane, $0):**
1. Wejście: portret i jego cutout (gotowy dla 3 portretów testowych; dla innych wgrany przez MG z dowolnego narzędzia, a od fazy 4 z `tools/cutout.py`).
2. `anchorFromCutout(cutout, key)` (czysta): kompozycja cutoutu na płaskim kolorze klucza = `anchor.raw`. `canvas` = rozmiar portretu.
3. `anchor.depth` = istniejąca mapa oryginału (`art.depth`). Neutralna = cutout oryginału.
4. Wszystkie miny mają kreskę i kolor oryginału poza łatą głowy.

**B. Przemalowana kotwica (jedna płatna edycja):**
1. Edycja portretu: „replace the background with a single uniform flat {key}, keep everything else exactly” + stopka zakazu koloru klucza (`anchorKeyFooter`).
2. `canvas` = **rzeczywisty rozmiar zwróconego obrazu** (nie wynik `fitSizeFor`).
3. Cutout kotwicy chromą, nowa mapa głębi kotwicy (`api.depth.run` z `depth: { mask: { enabled: false } }`).
4. Neutralna = cutout kotwicy. Oryginał zostaje w `art.base`, ale nie wraca na scenę, bo różniłby się od min kreską i światłem.

**Kolor klucza:** paleta jak `lib_workshopCatalog_keyColors.ts`, domyślnie zielony. Pracownia ostrzega, gdy barwy postaci (próbka z alfy kotwicy) są blisko klucza.

**Prostokąt głowy `face`:** domyślnie z alfy kotwicy (od pierwszego nieprzezroczystego wiersza w dół o ok. 1,3 szerokości głowy, szerokość z profilu alfy) [A: heurystyka do sprawdzenia na 3 portretach]. MG może go przeciągnąć w pracowni raz na zestaw.

### 4.2 Edycja miny
- **Zawsze z `anchor.raw`**, nigdy z innej miny ani z cutoutu [Z: roleplay `rawImage`].
- **Wejście do modelu:** `anchor.raw` dopasowany do rozmiaru, który ai-gen wyśle (`api.providers.fitSizeFor`), przez skalowanie i dopełnienie kolorem klucza. Transformację (skala, prostokąt dopełnienia) zapisujemy, żeby wynik odwzorować z powrotem na `canvas`.
- **Bez maski:** AI Tile pokazał, że maska nie trzyma modelu [Z]; łata głowy robi to deterministycznie.
- **Prompt:** port `workshopExpressionPrompt`, jedna referencja, bez przyzwolenia na obrót głowy:
  > Using the reference image, change ONLY the facial expression to: {clause}. Keep the head position, size, angle and tilt exactly as in the reference; change only the eyes, brows, mouth and cheeks. Keep the face, identity, hairstyle, outfit, body pose, camera distance, framing, lighting, the flat {key name} background and art style exactly as in the reference. Keep facial proportions natural; no caricature.
  - plus stopka zakazu koloru klucza; szablon w typie `moinens-talking-heads.expression`, edytowalny w oknie ai-gen.
- **Katalog:** port 27 × 3 klauzul do `scripts/expr/catalog.mjs`. **Klauzule przepisane dla popiersia:** bez ruchu głowy, rąk i ramion (np. sad L2 bez „lowered head”, laugh L3 bez „head tilted back”). Start: 8 min „Bazowy” na poziomie 2 (Q2). Własne miny: klucz, etykieta, klauzula.
- **Wywołanie:**
  ```js
  api.generateImage({
    typeKey: "moinens-talking-heads.expression",
    description: prompt, refs: [inputBlob],
    width: fit.w, height: fit.h,
    saveTo: { dir: `moinens-talking-heads/sets/${set.id}`, name: `${key}.${rnd}_raw`, exactName: true },  // exactName: nowe w ai-gen
    output: { passthrough: true },                                                                       // nowe w ai-gen
    caller: "moinens-talking-heads", signal
  })
  ```
  - `passthrough`: zapis bajtów od dostawcy bez przekodowania (OpenAI zwraca PNG), z flagą `optimized: true` dla local-media-optimizer.
  - `exactName`: nazwa bez sufiksu ai-gen; kolizja → błąd (nazwę i tak losuje TH).
  - Błąd zapisu z `e.candidates`: TH zapisuje Blob sam (opłacony obraz nie przepada).

### 4.3 Po wygenerowaniu (przeglądarka MG, bez płatnych kroków)
1. **Odwzorowanie na płótno:** wynik → odwrotność transformacji wejścia. Proporcje wyniku różne od wysłanych o > 2% → odrzucenie z komunikatem. Mniejsze różnice (np. Gemini zwraca własny rozmiar [A]) wchłania krok 3.
2. **Chroma** (`chromaKey`, port `lib_workshopChroma.ts` z dekontaminacją koloru): alfa łaty; `null`, gdy brzeg łaty nie ma tła klucza → status `nokey`.
3. **Rejestracja łaty** (`align.mjs`, czyste): korelacja fazowa luminancji w pierścieniu prostokąta `face` (włosy, uszy, linia szczęki; bez oczu i ust), potem dopasowanie skali w zakresie ±3%. Błąd resztkowy ≤ 2 px płótna → `ok`; więcej → `shifted`, mina niedostępna na scenie, przycisk „Regeneruj”. **[A]** progi do strojenia na pierwszych wynikach.
4. **Wklejenie:** łata wyniku na `anchor.cutout` przez miękką elipsę (pióro ok. 6% boku prostokąta). Poza elipsą RGB i alfa kotwicy bit w bit; w elipsie RGB wyniku i alfa z chromy, mieszane tą samą wagą. **[A]** Ryzyko szwu (model przesuwa barwy całego obrazu): dopasowanie średniej i odchylenia kanałów łaty do kotwicy w pierścieniu pióra.
5. **Zapis cutoutu:** `encodePng` (RGBA 8 bit, prosta alfa) + `FilePicker.upload` jako `<key>.<los6>.png`. Test Node: zapis → dekodowanie → piksele z a=0 zachowują RGB.
6. **Głębia:** `depth = null` (mapa kotwicy). Mimika prawie nie zmienia głębi, a tułów jest identyczny. „Głębia” na żądanie liczy osobną mapę miny przez `api.depth.run({ path, depth: { mask: { enabled: false } } })`.
7. **Wpis do flagi:** przez kolejkę pracowni, zapis całej flagi `_replace`.

### 4.4 Koszt, kolejka, batch
- **Przed startem:** `estimateGeneration({ typeKey, count, refsCount: 1, width, height })` i zgoda MG. ai-gen pilnuje limitów dziennych i miesięcznych.
- **Limit sesji pracowni:** TH sumuje `cost` z wyników i zatrzymuje kolejkę po przekroczeniu kwoty wpisanej przy starcie (np. $1 dla testu z Q5). Tego limitu nie ma w ai-gen [Z].
- **Szacunek własny [A]:** GPT Image 2.6 medium przy ok. 944×1680 to ok. 1449 tokenów wyjścia (`models.mjs:36`) plus wejście z referencją, czyli ok. $0,05–0,06 za edycję (wyliczenie recenzenta, nie sprawdzone ceną z API). 8 min z ok. 30% powtórek ≈ $0,55–0,65; droga B dokłada jedną edycję. Rzeczywisty koszt pokaże log ai-gen.
- **Tryb „Teraz”:** równoległość 2, anulowanie (`signal`), postęp na kafelkach.
- **Dwóch MG:** zestaw ma blokadę doradczą w pracowni (`set.lock = { userId, at }`, ważna 10 min); drugi MG dostaje ostrzeżenie zamiast startu.
- **Regeneracja jednej miny:** nowy plik, poprzedni do `history` (3), powrót jednym klikiem bez kosztu.
- **Rodowód:** każda mina ma `anchorId`; nowa kotwica oznacza stare miny `oldAnchor` (działają, pracownia proponuje „Regeneruj wszystkie (N, ~$X)”).
- **Batch:** faza 4 (wymaga ogólnego `registerBatchApply` w ai-gen; dziś batch zapisuje tylko do dokumentu albo kafla [Z]).

---

## 5. UI

### 5.1 Pracownia min (ApplicationV2, tylko MG; faza 1b, generowanie od fazy 2)
Wejścia: menu katalogu aktorów „Miny…”, menu popiersia „Miny…”, `api.openWorkshop(actor)`.
- **Zastępuje brakujące okno `art`:** pola popiersia (`displayName`, `heightMul`, `offsetY`, `flip`), portret, cutout, mapa.
- **Góra:** kotwica (miniatura, droga A/B, kolor klucza, płótno, prostokąt `face`, model z typu ai-gen).
- **Siatka kafelków:** miniatura, etykieta, status (brak / w kolejce / generuje / ok / przesunięta / brak tła klucza / stara kotwica), akcje: Generuj, Regeneruj, Historia, Wgraj plik, Głębia, Domyślna, Usuń z listy (pliku nie kasujemy).
- **Stopka:** „Generuj brakujące (N) ~ $X”, „Wczytaj folder” (dopasowanie po nazwie klucza, np. `smile.png`) [R: Exalted, EmotiveHUD], „Dodaj własną minę”, „Nieużywane pliki”.
- **Bez ai-gen** zostają wgrywanie i wczytywanie folderu. Obecność `api.depth` i `api.generateImage` sprawdzana w chwili użycia (powstają w `aiImageGen.ready`).
- **Aktor z kompendium:** pracownia tylko do odczytu.

### 5.2 Zmiana miny na scenie (MG)
- **Menu popiersia** (istniejący pasek) dostaje „Mina” (`fa-face-smile`): galeria miniatur pod popiersiem, otwarta do Esc lub kliknięcia obok [R: Vista]; aktywna podświetlona; klawisze 1–9 działają tylko przy otwartej galerii (bez kolizji z rdzeniem).
- **Skróty** (domyślnie nieprzypisane): następna/poprzednia mina popiersia w fokusie, mina domyślna.
- **API:** `setExpression(target, key)`, `listExpressions(target)`.
- **Gracz:** tylko jeśli Q3 = tak (cofa decyzję propozycji §2.7). Wtedy: osobna kwerenda `moinens-talking-heads.expr` z samym kluczem; pisarz sprawdza właściciela aktora bazowego **i** aktora tokena (niepołączone tokeny), odrzuca wpisy bez `actorUuid`, limit 1 zmiana/s na użytkownika; gracz nigdy nie podaje ścieżki.

### 5.3 Mina z czatu (faza 3)
Działa tylko dla **publicznych wiadomości IC** według `classifyMessage` (`speaker.mjs:24` odrzuca szepty i ślepe).
- **Znacznik `:klucz:` albo `:etykieta:`** na początku wiadomości (deterministyczny, darmowy) [R: Game Faces, ViNo, SillyTavern]:
  - `preCreateChatMessage` u autora zdejmuje znacznik i zapisuje go we fladze wiadomości;
  - wiadomość z samym znacznikiem jest anulowana, a mina i tak zmieniona (przez kwerendę do pisarza);
  - w szepcie znacznik też jest zdejmowany, ale nie zmienia popiersia (nie zdradza treści);
  - rozpoznajemy tylko klucze z zestawu mówiącej postaci, więc `:smile:` modułu emoji przechodzi bez zmian, gdy postać nie ma takiej miny; przy kolizji wygrywa mina (opisane w pomocy) [A: sprawdzić, czy zainstalowany jest moduł emoji];
  - autor: MG zawsze; gracz tylko przy Q3 = tak.
- **Klasyfikator Claude:** poza zakresem do decyzji Q4. Jeśli kiedyś: przez publiczne `api.anthropic.message()` w ai-gen (nie import plików wewnętrznych), `api.limits.reserveBudget/recordCost` plus limit dzienny TH (domyślnie $0,20), informacja dla graczy, że ich linie IC idą do Anthropic.

---

## 6. Podmiana na scenie

### 6.1 DOM (płaskie popiersie, bez `depth-live`)
1. `apply()` wykrywa zmianę `img` u popiersia, które stoi (`!n.waiting`).
2. **Przeładowanie:** `probe(newImg)` i `Image.decode()`. Przenikanie rusza dopiero po dekodowaniu (bez limitu czasu: do tego momentu stoi stary obraz).
3. **Przenikanie:** nowy `<img class="mth-img mth-img-next">` nad starym w tym samym `.mth-breath`, opacity 0→1 przez 240 ms; stary pod spodem pełny przez pierwsze 70%, potem wygasa (1→0), żeby suma alf w miękkich krawędziach nie skakała na końcu. Potem stary znika, nowy staje się `n.img`.
4. **Nowsze przejście anuluje starsze** (token per węzeł). Powrót do poprzedniego obrazu w trakcie zdejmuje warstwę górną [R: FadePortrait, Ginzzzu].
5. **Bez przeliczania układu.** Różnica proporcji > 0,5% → układ jak dziś i ostrzeżenie w konsoli.
6. **Po przejściu:** `--mth-head-top`, `is-frame`, `alphaMap` na nowy obraz; zmiana `head-top` < 1% wysokości → zostaje stara wartość (tabliczka nie drga).
7. **Ograniczony ruch:** cięcie po dekodowaniu.
8. **Bez filtrów CSS na minach** [R: błąd Ginzzzu z `!important`].

### 6.2 Głębia (WebGL, `depth-aigen.mjs`)
- **Przy `depth-live` animuje tylko GL.** `<img>` w DOM (ukryty, `opacity: 0`) podmieniamy bez animacji; WAAPI nadpisałoby regułę CSS i pokazało płaski obraz.
- **Rozdzielony cache:** obrazy po ścieżce `img`, mapy po ścieżce `depth`, para tylko łączy klucze. Zestaw ze wspólną mapą trzyma jedną mapę na GPU.
- **Stary zasób trzymamy do gotowości nowego** (`n.prev = { img, depth }`): `depth-live` nie gaśnie w trakcie ładowania, więc nie ma podwójnego skoku płasko→parallax.
- **Faza 1a:** cięcie w GL w chwili gotowości nowego zasobu. **Faza 1b:** przenikanie: popiersie w przejściu rysuje się dwa razy w tym samym pudełku i z tym samym ruchem `M`; nowy z `uOpacity = op·t`, stary z `op·(t<0,7 ? 1 : (1−t)/0,3)`.
- **Utrata kontekstu w trakcie:** przejście kończy się cięciem; po przywróceniu kontekstu zasoby wczytują się od nowa.
- **Pamięć (faza 1b):** LRU liczone w MB, domyślnie 128 MB, przez `dropImage`/`dropDepth` [Z: istnieją]. Liczymy realnie: obraz 941×1672×4 B × 1,33 (mipmapy) ≈ 8,4 MB, mapa 576×1024×8 B (RGBA16F) ≈ 4,7 MB. Chronione: zasoby popierść na scenie i ich `prev`. Limitu boku tekstury nie zmieniamy (decyzja ai-gen W6-Q).

### 6.3 Przeładowanie min
- **MG** przeładowuje w tle obrazy min (dekodowanie, cache przeglądarki) popiersia w fokusie. Tekstury GL ładują się przy zmianie.
- **Gracz:** zależnie od testu z §3.3: z flagi albo z listy `pre`. Przy wspólnej mapie zmiana miny ładuje tylko jeden obraz.

---

## 7. Pozy (faza 5, tylko szkic)

Poza zmienia sylwetkę, często proporcje i wysokość głowy. To nowy kadr, nowa kotwica, nowa mapa i inne przejście (FLIP zamiast przenikania), a koszt rośnie jako poza × miny. Roleplay robi pozy całej sylwetki, a do popiersia pasują tylko pozy górnej połowy.

Teraz robimy tylko jedno: zestaw nazywa się `sets.base`, więc kolejne pozy to kolejne zestawy bez migracji. Pola `pose`, parametr API i lista póz dojdą w fazie 5, po rozmowie z użytkownikiem o wymaganiach.

---

## 8. Fazy

### Przed fazą 1a: pomiar bazy
- Pas z `moinen-pixel-vfx/dev/multi-foundry.ps1` [Z: plik istnieje], świat `invincible`, 8 popierść z głębią, 60 s bezczynności i 60 s ruchu kursora: p50/p99 czasu klatki z `depth-aigen`. Wynik dopisujemy do tego planu (sekcja 8, „Baza”). Bez tej liczby warunek „bez regresji” nie obowiązuje.

### Faza 1a: przełączanie min z gotowych plików
**Zakres:**
- `scripts/expr/art.mjs`: `normalizeArt`, `resolveExpression`, leniwa migracja; `entryFor` czyta tylko v2;
- reducer: `show` dla stojącego wpisu nie nadpisuje `img/depth/emotion` (+ testy w `dev/test-state.mjs`);
- `api.setExpression`, `api.listExpressions`;
- DOM: przenikanie (bez `depth-live`); GL: rozdzielony cache, stary zasób do gotowości nowego, cięcie;
- `dev/make-expr-fixture.*`: z cutoutu demo robi 4 „miny” (różne kolorowe znaczniki na twarzy, reszta pikseli identyczna) i jedną wspólną mapę; makro dev zapisuje flagę v2 na aktorze testowym. Bez pracowni.
- test widoczności flag u gracza (§3.3).

**Gotowe, gdy (każdy punkt mierzalny):**
1. `node dev/test-expr-art.mjs` i `node dev/test-state.mjs` przechodzą (w tym: ponowne `show` zachowuje minę; v1 → v2; zła ścieżka odrzucona).
2. Na pasie MG woła `setExpression` po kolei na 4 miny × 2 popiersia: u Test Gracz 1 każda zmiana kończy się (obraz/zasób zgodny z kluczem) w ≤ 1,0 s od zapisu stanu u MG (oba klienty na tym samym PC, `Date.now()` w logu obu stron) i w ≤ 2,5 s z dławieniem sieci DevTools „Fast 4G” u gracza.
3. Prostokąt popiersia (`getBoundingClientRect` `.mth-img`) przed i po zmianie różni się o ≤ 0,5 px w każdym boku.
4. W nagraniu webm (`dev/record-player.mjs`) gracza: 0 klatek, w których popiersie znika albo spada do płaskiego obrazu (przegląd klatek wokół każdej zmiany).
5. Spóźniony gracz po przeładowaniu ma `img` wpisu = bieżąca mina.
6. `toggleSelected` z jednym nowym tokenem nie zmienia miny tokenów, które stoją.
7. Ograniczony ruch: 0 klatek pośrednich (obie warstwy naraz) w nagraniu.
8. Wynik testu widoczności flag zapisany w planie.

#### Faza 1a: stan (2026-11-24, zrobione, bez commitu)
**Zmiany względem planu wg §14:** mina = cały obraz w rozmiarze portretu, z własnym cutoutem i **własną mapą głębi** (`items[key] = {label, img, depth, origin, at}`; bez `anchor`, `face`, łaty; `depth: ""` = mina płaska, bez dziedziczenia mapy). 9 min (`EMOTIONS`). Gracz zmienia minę swojej postaci przy ustawieniu świata `playerExpressions` (domyślnie wyłączone). Brak min z czatu. **Mina przeżywa zejście ze sceny** (wymóg zlecenia, zmienia §3.3 „wejście = mina domyślna”): pamięć slotu (`state.slots[k].emotion`) trzyma klucz, `entryFor` przy ponownym `show` rozwiązuje go znowu na pliki (po regeneracji wraca z nowymi plikami; usunięta mina → domyślna). Przenikanie GL (planowane na 1b) jest już w 1a, bo zlecenie wymaga przenikania w obu ścieżkach.

**Zbudowane:**
- `scripts/expr/art.mjs` (czyste): `normalizeArt` (v1 → v2 leniwie), `resolveExpression`, `listExpressions`, `expressionPatch`, `expressionDenied`, `makeThrottle` (1 zmiana/s na gracza, seria kończy się na ostatniej prośbie).
- `scripts/expr/expressions.mjs`: `api.setExpression(target, key)`, `api.listExpressions(target)` (`setEmotion` = alias), kwerenda `moinens-talking-heads.expr` (gracz wysyła tylko `{id, key}`; pisarz sprawdza ustawienie, właściciela aktora bazowego i aktora tokena, sam rozwiązuje ścieżki), ustawienie świata `playerExpressions`.
- `scripts/expr/swap.mjs` (czyste): wagi przenikania wspólne dla DOM i obu rendererów GL; nowa warstwa dochodzi do pełnej w 70% czasu (300 ms) nad starą, stara gaśnie dopiero potem (suma alf nigdy nie spada: test), `planSwap` (nowsza prośba wygrywa, powrót do pokazanej = zdjęcie warstwy).
- reducer: `show` stojącego wpisu nie nadpisuje `img/depth/emotion` (chyba że w `op.explicit`); `rememberSlots` zapamiętuje `emotion`.
- `stage.mjs`: `n.look` = to, co popiersie RYSUJE; stary obraz stoi do zdekodowania nowego (i wgrania na GPU); przenikanie GL albo dwie warstwy `<img>`; zegar przenikania GL to Web Animation (szanuje spowolnienie); ograniczony ruch = cięcie; tabliczka nie skacze (< 1% wysokości). Pasek PPM: przycisk „Mina” z listą min (GM; gracz tylko na swoim popiersiu przy włączonym ustawieniu). Galeria miniatur i klawisze 1–9 zostają w 1b.
- `depth-aigen.mjs` i `depth-view.mjs`: rysują `n.look`, w przenikaniu oba zasoby w tym samym pudełku z tym samym ruchem; `has(look)`.
- Hook pomiarowy `moinensTalkingHeads.look` `{id, img, depth, phase: ready|done, ms, at}`.
- Fikstury TESTOWE: `dev/make-expr-fixture.py` (Python/PIL, deterministycznie, bez sieci): z 3 cutoutów demo po 9 min 941×1672 (przesunięcie głowy, kolorowy znacznik na czole, pas „TEST FIXTURE: <klucz>”) + własna mapa (ta sama deformacja) + `art.json`. Wynik w `dev/fixtures/` (w `.gitignore`; odtwarza się skryptem). Na pasie 1 (świat testowy) flagi v2 fikstur mają aktorzy Rudy z mackami, Szara Wampirzyca, Kurierka; Białowłosa zostaje na v1 (test migracji).
- `dev/record-player.mjs`: krok akcji `save` (pełny wynik do pliku) i `--net fast4g`.

**Kryteria (pas 1, GM w panelu przeglądarki + Test Gracz 1 w nagrywarce headless, ten sam PC):**
1. Testy Node: `test-expr-art` 11/11, `test-expr-swap` 6/6, `test-state` 17/17 (3 nowe), `test-speaker` 12/12, `test-voice` 13/13. ✔
2. 4 miny × 2 popiersia (GL): u gracza nowa mina zaczyna się rysować (ready) 250–271 ms po zapisie u MG, przenikanie kończy się (done) w 553–583 ms (n = 8, run2; run3 podobnie, max 468/776 ms). „Fast 4G” (9/1,5 Mbit/s, 165 ms, dławienie fetch obrazów; WebSocket stanu w CDP nie jest dławiony): ready 575–743 ms, done 862–1057 ms (n = 8). ✔ (≤ 1,0 s / ≤ 2,5 s)
3. Prostokąt `.mth-img` przed/po: maks. 0,18 px (12 zmian, 3 popiersia, oddech/kiwanie zamrożone na czas pomiaru). ✔
4. Monitor rAF gracza (klasa `has-depth` bez `depth-live` i bez warstwy DOM = spadek do płaskiego): 0 klatek w oknach zmian min we wszystkich przebiegach; jedyne „płaskie” klatki to pierwsze 1–2 s po wejściu gracza (ładowanie startowe, sprzed min). Przegląd klatek: przenikanie GL widoczne (run4 ×0,25), bez zniknięcia i bez skoku kadru. ✔
5. Spóźniony gracz: po wejściu `img` każdego wpisu = bieżąca mina (Rudy „laugh”), obraz na ekranie zgodny. ✔
6. `toggleSelected` z jednym nowym tokenem: stojący token zachował „angry”, nowy dostał domyślną. ✔ Pamięć po `hide` i po `clear`: mina wraca. ✔
7. Ograniczony ruch: 0 klatek z dwiema warstwami, ready→done 0–1 ms (cięcie). Ścieżka płaska (głębia wyłączona): 4 przenikania DOM 310–353 ms, 0 klatek płaskich/pustych. ✔
8. Flagi u gracza: Test Gracz 1 widzi aktora bez uprawnień (`default: 0`, „Cień Wampirzycy”) i jego flagę `art` (`getFlag` ≠ null). Gracze mogą więc w przyszłości przeładowywać miny z flagi; lista `pre` niepotrzebna. ✔
- Uprawnienia gracza (ustawienie włączone): wybór „Smile” w pasku PPM na własnym popiersiu zmienia minę u wszystkich; 5 próśb w 1 s → 2 zapisy (pierwsza od razu, ostatnia po sekundzie, pośrednie `{superseded}`); cudze popiersie → `notOwner`, także przy kwerendzie wysłanej z pominięciem API. ✔

**Niezweryfikowane / do 1b:** przeładowanie min z wyprzedzeniem (serwer pasa zwraca `Cache-Control: no-store`, więc tylko zasoby GL by pomogły, a to pamięć: 1b z LRU); LRU zasobów GL (każda mina = osobny obraz + mapa na GPU, bez sprzątania); p99 klatki vs baza (pomiaru bazy nie było); prototyp `depth-view.mjs` (bez ai-gen) nie był uruchomiony na żywo, tylko `node --check`; przenikanie mieszane GL↔płaska (mina bez mapy obok miny z mapą) idzie ścieżką DOM, stara mina na ten czas płaska (nie testowane na żywo); czas u gracza przez prawdziwy zdalny host; karta w tle zatrzymuje oś czasu animacji, więc przenikanie kończy się po powrocie karty albo przy następnej zmianie.

### Faza 1b: przenikanie GL, pamięć, UI
**Zakres:** przenikanie GL (z poprawką alfy), LRU w MB, galeria w menu popiersia, skróty, pracownia minimalna (pola `art`, wgranie pliku, „Wczytaj folder”, etykieta, domyślna, usuń z listy, „Głębia” przez ai-gen, lista nieużywanych plików), zapis flagi `_replace`, odświeżanie wpisów po `updateActor`.

**Gotowe, gdy:**
1. Testy Node przechodzą (`test-expr-art`, `test-expr-swap`: start, anulowanie, powrót w trakcie, ograniczony ruch).
2. Kryteria 2–7 fazy 1a dalej spełnione, teraz z przenikaniem.
3. 8 popierść × 3 zmiany miny: p99 klatki ≤ baza + 10%.
4. 3 zestawy po 8 min wczytane i przełączone po kolei: suma zasobów GL (licznik w `depth-aigen`) ≤ 128 MB.
5. „Usuń z listy”, przeładowanie świata: klucza nie ma we fladze (`getFlag`).
6. MG ustawia popiersie aktora od zera (portret, cutout, mapa) w pracowni, bez konsoli.

#### Faza 1b: stan (2026-11-24, część scenowa: pamięć, przeładowanie, przenikania, pomiar; bez commitu)
Pracownia (pkt 5–6) należy do agenta fazy 2 (`scripts/expr/workshop.mjs`); tu: scena i renderery.

**Zbudowane:**
- `scripts/expr/lru.mjs` (czyste): `SizedLru` liczone w bajtach; nic nie wylatuje przy wstawieniu, `trim(chronione)` po załadowaniu i po zakończeniu przejścia; chronione = to, co popiersie pokazuje, do czego przechodzi, co ładuje, wpis czekający (`swap.mjs` `looksInUse`). `GPU_BUDGET` 128 MB. Obraz = RGBA8 z mipmapami (941×1672 → 8,0 MiB), mapa ai-gen = RGBA16F (576×1024 → 4,5 MiB).
- `depth-aigen.mjs`: rozdzielony cache (obraz po ścieżce `img`, mapa po ścieżce `depth`; wspólna mapa wgrana raz), LRU, `dropImage`/`dropDepth` przy eksmisji, `memory()`; utrata kontekstu → popiersia płaskie, przywrócenie → nowy renderer, zasoby od nowa. `depth-view.mjs` (bez ai-gen): to samo LRU (klucze `c:<img>`, `d:<depth>|<img>`).
- `scripts/expr/preload.mjs`: przeładowanie **bajtów plików** (blob URL) wszystkich min popierść na scenie, u każdego klienta, po kolei, budżet 48 MB, start po uspokojeniu sceny (nic nie czeka na wejście i każda pokazana mina jest na GPU). Powód: serwer Foundry wysyła `Cache-Control: no-store`, więc bez tego każda zmiana pobiera plik od nowa; tekstur całych zestawów nie przeładowujemy (9 min ≈ 118 MB GPU). Wszystkie ładowania (warstwa `<img>`, `probe`, oba renderery) idą przez `urlFor`.
- Przenikania mieszane (`swap.mjs` `xfMode`/`glLayers`/`xfHold`): mina z mapą ↔ płaska. GL rysuje stronę z mapą, `<img>` płaską; płótno leży nad rzędem, więc przy GL→płaska stara warstwa jest na wierzchu i dostaje długą część (próg 0,3 zamiast 0,7). Suma alf nie spada w żadnym trybie (test). Po zakończeniu `depth-live` ustawiane od razu (bez klatki płaskiej).
- Karta w tle: przenikanie kończy się od razu. `visibilitychange` nie wystarcza: w panelu przeglądarki aplikacji `visibilityState` zostaje „visible”, a oś czasu dokumentu stoi (zmierzone: 14 s postoju). Strażnik `watchXf`: co 500 ms, jeśli oś czasu się nie ruszyła, przejście kończy się cięciem; zwolnione tempo (nagrywarka `--slow`) oś przesuwa, więc nie przeszkadza.
- Pasek PPM i lista min (uwaga użytkownika do wideo 1a: lista zasłaniała popiersie): pasek stoi OBOK nieprzezroczystych pikseli popiersia (strona kliknięcia, inaczej druga, inaczej nad nim), jako wąska kolumna; podąża za popiersiem, póki otwarty; nad podniesionym dolnym UI w widoku miniatur.
- Dev: `dev/perf-depth.mjs` (A/B klas rendererów na tych samych popiersiach: `ab()`, zmiany min na żywym widoku: `swaps()`), `dev/expr-monitor.mjs` (klasyfikacja każdej klatki u klienta), `stageDebug()` w `stage.mjs`.

**Wyniki (pas 1, RTX 3070 Ti, ekran 165 Hz, panel 1600×900; w tle działała gra Enshrouded, która zajmowała GPU):**
1. Testy Node: `test-expr-lru` 7/7 (nowy), `test-expr-swap` 10/10 (4 nowe: tryb mieszany, warstwy GL, zasoby w użyciu), `test-expr-art` 11/11, `test-state` 17/17, `test-speaker` 12/12, `test-voice` 13/13, `test-expr-gen` 19/19 (agent fazy 2). ✔
2. Kryteria 1a z przenikaniem, u gracza (nagrywarka headless, 8 popierść, sekwencja 10 zmian: GL, mieszane w obie strony, DOM): ready 27–331 ms, done 337–644 ms (przebieg bez obciążenia); monitor: 0 klatek VANISH, 0 klatek FALLBACK w oknach zmian (FALLBACK tylko w 0–3 s po wejściu gracza, ładowanie startowe, jak w 1a). Renderer zapasowy `depth-view.mjs` uruchomiony na żywo u MG (8 popierść, 13 zmian, wszystkie tryby): 0 VANISH/FALLBACK, ready 22–95 ms, done 331–391 ms. ✔ (prostokąt ±0,5 px i spóźniony gracz nie były mierzone ponownie: ta część kodu się nie zmieniła)
3. Czas klatki, 8 popierść z głębią, A/B klasy renderera na tych samych popiersiach (2 rundy × 20 s bezczynnie + 20 s ruchu kursora, plus runda w odwrotnej kolejności): koszt CPU `draw()` p50/p99: baza (a06315f~1) 0,4/1,5 ms, 1a 0,4/1,5–1,7 ms, 1b 0,4–0,5/1,6 ms; czas GPU (zapytania czasowe) p50 0,34 ms we wszystkich trzech. Odstęp rAF p50 6,1 ms (165 Hz) we wszystkich; p99 30–66 ms we wszystkich wariantach, zależny od chwili, nie od wariantu (w odwrotnej kolejności 1b miał najlepszy wynik: 30,3 ms wobec 48,5 bazy) — to obciążenie GPU przez grę w tle, więc bazy 6,1/6,2 ms nie dało się dziś odtworzyć. Podczas 24 zmian min (8 popierść × 3) p99 rAF w oknach zmian = p99 całego przebiegu (54,5 ms), `draw()` p99 1,8 ms. Wniosek: brak regresji kosztu klatki (CPU i GPU) wobec bazy; warunek „p99 ≤ baza + 10%” na odstępie rAF niezweryfikowany przy czystym GPU.
4. Pamięć GL: 24 zmiany na 8 popiersiach i 27 zmian po kolei przez 3 zestawy po 9 min: maks. 125,1 MB (licznik `memory()`, liczba tekstur w rendererze = liczbie w liczniku, czyli zwolnione naprawdę); renderer zapasowy maks. 120 MB. ✔ Przeładowanie: 60 plików, 10,6 MB bajtów. Utrata i przywrócenie kontekstu WebGL: 8 → 0 → 8 popierść w głębi. ✔
5–6. Pracownia: agent fazy 2.
- Karta w tle (panel aplikacji, oś czasu stoi): zmiana zakończona po 722 ms od wywołania (wcześniej wisiała do kolejnej zmiany). ✔
- Pasek PPM: MG, pierwsze i ostatnie popiersie, widok pełny i miniatur: pasek z listą nie nachodzi na prostokąt obrazka popiersia (0 px), kilka zmian z rzędu, pasek zostaje i podąża. ✔

**Niezweryfikowane:** p99 rAF wobec 6,1/6,2 ms bez obciążenia GPU; czas u gracza przez prawdziwy zdalny host (przeładowanie bajtów powinno go skrócić najbardziej); zachowanie prawdziwej karty w tle w Chrome (`visibilitychange` + strażnik; testowany tylko panel aplikacji); galeria miniatur i klawisze 1–9 z zakresu 1b nie zrobione (lista tekstowa została, przeniesiona obok popiersia). Fikstury są syntetyczne (ta sama twarz z przesuniętą głową): nagrania z nimi służą tylko do kontroli technicznej, nie pokazują wyglądu funkcji.

### Faza 2: generowanie min
**Zakres:**
- ai-gen: `saveTo.exactName`, `output.passthrough` (+ test w `dev/` ai-gen);
- TH: `chroma.mjs`, `patch.mjs` (łata + wklejenie), `align.mjs`, `anchorFromCutout`; typ `expression` (+ `anchor` przy Q1=B); katalog 8 bazowych z przepisanymi klauzulami; kolejka z kosztem, zgodą i limitem sesji; regeneracja z historią; rodowód.

**Gotowe, gdy:**
1. Testy Node: chroma (przypadki z roleplay: zielony (24,240,20), dziury we włosach, ciemne piksele, brak klucza → null, rozmiar wejścia = wyjścia); łata (poza elipsą piksele = kotwica bit w bit); rejestracja (syntetyczne przesunięcia 0,5/1/3/5%, skala 0,98 → oczekiwane statusy); zapis PNG (a=0 zachowuje RGB); prompty (żadna klauzula i prompt miny nie zawiera słów `\b(head|hand|hands|arm|arms|tilt|tilted|turn|turned)\b`; stopka klucza na końcu; brak `charRef`).
2. Za zgodą Q5: jeden portret Invincible daje 8 min; ≥ 6 ze statusem `ok` za pierwszym razem; koszt z logu ai-gen ≤ $1.
3. Skrypt porównania: poza elipsą łaty różnica pikseli miny i kotwicy = 0.
4. Użytkownik ocenił wideo przełączania (webm).

**Stan (2026-11-24, agent fazy 2): zbudowane według §14, czeka na ocenę wideo i zgodę na model głębi.** Łata głowy, rejestracja i `anchorFromCutout` (punkty 1 częściowo i 3) są nieaktualne wobec §14: mina to edycja CAŁEGO obrazu kotwicy, głowa może się ruszać, więc nie ma elipsy ani statusu `shifted`.
- ai-gen: `saveTo.exactName` + `output.passthrough` (bezstratnie, dokładna nazwa), `editImage` (pełny rozmiar), nadpisanie provider/model/quality, `estimateGeneration({mode:"batch"})`, `submitImageBatch` + `registerBatchApply` (batch dla innych modułów), `encodePng` RGBA; test `dev/test-api-exact-batch.mjs`.
- TH: `expr/catalog.mjs`, `chroma.mjs`, `gen-plan.mjs`, `generate.mjs`, `workshop.mjs` (pracownia: model, tryb teraz/batch, jakości, kolor klucza, limit $, siatka 9 min z poziomem, regeneracją, cofnięciem i głębią, koszt i zgoda przed zapłatą); test `dev/test-expr-gen.mjs` (20).
- Na żywo (pas 1): Szara Wampirzyca, kotwica high + 8 min medium, Flare 2.5 batch: 9/9 za pierwszym razem, 0 błędów, koszt $0.1086 (szacunek $0.109), pliki u dostawcy usunięte; lista 1a, scena i cofnięcie działają. Status `flat`, bo model głębi nie jest w pamięci przeglądarki pasa (pobranie bez zgody zabronione).
- Rudy z mackami: gotowy zestaw z testu Flare 2.5 przepuszczony przez ten sam potok, głębia zastępcza (mapa portretu × alfa miny); nagranie gracza w scratchpad `expr2/rudy-expressions-*.webm`.

**Głębia min (2026-11-24, po zgodzie na model): zrobione, bez commitu.**
- Model: Depth Anything V2 Large fp16 ONNX (`onnx-community/depth-anything-v2-large`, 669 MB, CC BY-NC 4.0), pobrany RAZ przez silnik ai-gen w przeglądarce pasa 1 (origin `127.0.0.11:30001`). Inne pliki: `config.json` (38 B) i `preprocessor_config.json` (461 B) tego repo. Nic więcej (bez maski BiRefNet, bez V2 Small, bez DA3).
- **Cache Storage panelu aplikacji nie przyjmuje pliku 669 MB** (`cache.put` → „Unexpected internal error”, odtworzone na syntetycznym buforze 669 MB). Model żyje więc tylko w pamięci strony; po przeładowaniu karty panel pobrałby go od nowa. W zwykłym Chrome niesprawdzone.
- Wejście: **obraz z tłem klucza** (`keyed`, rozmiar portretu, nieprzezroczysty), nie cutout: jak portret (obraz nieprzezroczysty), a mapa pokrywa się piksel w piksel z cutoutem; zgodnie z §4.1 B.3 / §4.3.6 i recenzją cutoutu („głębia z obrazu bazowego, nie z przezroczystego”).
- Ustawienia: ustawienia głębi typu `moinens-talking-heads.expression` w ai-gen (= domyślne ai-gen, te same co typy aktorów: V2 Large fp16, 518, ta sama obróbka, PNG 16 bit), z wymuszonym silnikiem `browser` (generatywny = płatny), maską wyłączoną (na 3070 Ti i tak pomijana) i bez zapasowego modelu (inne pobranie). Mapy portretów testowych (`_depth.webp`) nie pochodzą z ai-gen (brak sidecara i wpisu w indeksie, stratne 8 bit), więc ich ustawień nie da się odtworzyć; nowe mapy są gładsze niż tamte.
- Szara Wampirzyca i Rudy z mackami: 18 map (9 + 9, z kotwicą), każda z własnego `keyed`; stare mapy zastępcze Rudy'ego zostają na dysku (`*.imp001_depth.png`), flaga wskazuje nowe; wszystkie statusy `ok`.
- Pracownia: mapa liczy się sama po cutoucie (`processResult` → `depthFor`, kolejka po jednej mapie). Bez modelu w pamięci/cache przeglądarki: mina zapisana płasko + JEDEN komunikat na problem (`MTH.Gen.DepthProblem.*`) i linia stanu głębi w pracowni; przycisk „Głębia” pyta (oknem ai-gen) o pobranie. Czyste części w `scripts/expr/depth-plan.mjs`, test `dev/test-expr-depth.mjs` (7). ai-gen: `engine.isLoaded()`, a `run.mjs` nie pyta o pobranie modelu, który jest już załadowany w stronie.
- Czas mapy (pas 1, RTX 3070 Ti, w tle gra Enshrouded: GPU 87–99%, VRAM 7,7/8 GB): pierwsze załadowanie modelu 97 s (pobranie + sesja WebGPU), wnioskowanie 5,6–6,2 s seriami, 24–43 s gdy gra obciążała GPU; obróbka 0,7–0,9 s (jedna przerwa wątku ok. 1 s na mapę), kodowanie 0,13 s. Na wolnym GPU niezmierzone.
- U gracza (nagrywarka, 18 zmian Rudy + Szara co 2,6 s, start 45 s po wejściu gracza): wszystkie 18 narysowane w głębi (ready 0,33–1,23 s, done 0,8–2,0 s), FALLBACK tylko w 0–3 s po wejściu. Pierwsze zmiany wcześniej niż ok. 30 s po wejściu bywają wyprzedzane kolejną (pierwsze ładowanie 1–5 s pod obciążeniem GPU).
- Niezweryfikowane na żywo: automatyczna ścieżka „mapa zaraz po cutoucie” z modelem w pamięci (strona miała starą wersję silnika bez `isLoaded`; przeładowanie = drugie pobranie); sprawdzono ścieżkę ręczną (ta sama funkcja po bramce) i ścieżkę „brak modelu” (komunikat, 0 żądań sieci).

**Głębia przez API (2026-11-24, test + podłączenie, bez commitu).** Depth Anything V2 Large dawał rozmyte mapy; sprawdzony silnik „generative” ai-gen (model obrazu rysuje mapę). Reguła użytkownika: każde żądanie wysyła jako przykład stylu (`gen.styleRef` + `GEN_STYLE_PREFIX`) jedną z NASZYCH dobrych map: mina = mapa własnej postaci (portretu, a bez niej wzorca), nowa postać = mapa Szarej Wampirzycy.
- Test (Rudy z mackami: wzorzec, smutek, śmiech; przykład stylu = mapa portretu Rudy'ego; format żądania = `generative.mjs`; obróbka = prawdziwy `post.mjs` ai-gen w Node). Koszt z `usage`: GPT Image 2.6 Sunburst low (sync) **0,0236 $ / mapę** (1152 tok. obrazu + 195 tekstu wejścia, 446 wyjścia, 720×1280, ok. 17 s); GPT Image 2.5 Flare low (Batch API) **0,0067 $ / mapę** (106 tok. wyjścia, batch ok. 2,4 min). Razem z próbą „nowa postać” 0,114 $ (limit 0,50 $). Tabela ai-gen szacuje 0,050 $ (2.6 sync) i 0,0156 $ (2.5 batch): zawyża ok. 2×, dopóki nie nauczy się z 3 prawdziwych kosztów.
- Jakość: obie mapy API ostre jak ręcznie dobrane mapy portretów (ostrość krawędzi w figurze 33–37 wobec 34–36 map portretu; Depth Anything 12–14), z detalem włosów, mackami na szyi, klamrami pasków i NOWĄ miną (otwarte usta śmiechu, opuszczona głowa smutku). Sylwetka vs alfa cutoutu: IoU 0,96–0,99 przy przesunięciu 0–3 px (Depth Anything 0,91–0,96). Położenie lokalne vs mapa Depth Anything tego samego obrazu (z definicji wyrównana): 2.6 twarz/pasy ≤ 4–6 px; 2.5 Flare do 13–15 px na paskach wzorca i przesunięte usta śmiechu. Zalecenie: **2.6 Sunburst low**.
- Pełna obróbka ai-gen (latające piksele, filtr prowadzony, wygładzanie: przepis pod 518 px Depth Anything) rozmywa mapę modelu (ostrość krawędzi 37 → 29). TH wymusza więc dla ścieżki API tylko normalizację + gammę (`GEN_POST`).
- Nowa postać (wzorzec Rudy'ego z mapą Szarej jako przykładem): sylwetka równie dobra (IoU 0,985), ale rozkład głębi inny: korelacja z mapą „z własnym przykładem” 0,76, średnia różnica 0,075, głowa cofnięta (0,64 vs 0,71), tułów bliżej. Przykład stylu wyraźnie kształtuje rozkład tonów; spójność zestawu daje dopiero mapa wzorca jako przykład dla min.
- Podłączenie: pracownia ma wybór „Mapy głębi”: w tej przeglądarce (domyślnie, bez zmian) albo model przez API. Przy API: linia z modelem, ceną mapy i przykładem stylu (wzorzec / miny); koszt map doliczony do szacunku, limitu i okna zgody generowania; przycisk Głębia i nowy „Głębia zaznaczonych” najpierw pokazują koszt i przykłady stylu, potem płacą. Pytanie ai-gen o każdą mapę TH odpowiada „tak” tylko w granicy zatwierdzonej ceny (×1,5). Batch: zatwierdzona cena mapy jedzie w ładunku batcha, więc mapy po powrocie wyników robią się bez drugiego pytania. Przykład dla nowej postaci: ustawienie świata „Domyślny przykład stylu głębi” (domyślnie mapa Szarej). Czysta logika w `depth-plan.mjs` (`pickStyleRef`, `genExprDepthSettings`, `genDepthCost`, `withinApproved`, `depthKeys`), test `dev/test-expr-depth.mjs` (17).
- Niezweryfikowane: na żywo w Foundry nic (pas 1 zajęty przez agenta VS); ścieżka z batcha; odczyt mapy portretu z indeksu ai-gen / pliku obok portretu w przeglądarce. Wyniki i arkusz: scratchpad `depth-api/`.
- **Decyzja użytkownika (2026-11-24, po drugim teście): domyślnie GPT Image 2.5 Sunburst low przez Batch API.** Test na wzorcu/smutku/śmiechu Rudy'ego z jego mapą jako przykładem: **0,0067 $ / mapę** (ok. 1347 tok. wejścia, 106 wyjścia, 720×1280), IoU sylwetki 0,975–0,984, lokalne przesunięcia twarzy/pasów 0–4 px: tak dobre jak 2.6 Sunburst sync (0,0236 $), dużo lepiej wyrównane niż 2.5 Flare batch (13–15 px). Wdrożenie: ai-gen domyślny model głębi = 2.5 Sunburst low (schemat v4; nietknięty domyślny v3 2.6 Sunburst low przechodzi raz na 2.5, wybór MG zostaje) + `depth/gen-batch.mjs` (to samo żądanie co sync, przez Batch API; sync działa jak dotąd). TH: wybór „Mapy głębi” = **API batch (domyślnie)** / API teraz / w tej przeglądarce; zapisane stare preferencje (`depthEngine: "browser"` bez `depthV`) przechodzą RAZ na batch, potem wybór MG zostaje. Mapy jednego przebiegu idą jednym batchem (Teraz: po ostatnim obrazie; Batch obrazów: po każdym wyniku); obraz modelu zapisany bezstratnie obok `_key` (`<stem>.<r>_gendepth.png`), mapa z niego przez `runDepth({recover})` (bez nowego wywołania), pozycja dostaje `depth`; handler rejestrowany przy każdym starcie, więc działa po przeładowaniu. Obraz zmieniony od zamówienia, brak aktora, płaska mapa: błąd trwały z nazwą zachowanego pliku; nieudane mapy z batcha: jedno ostrzeżenie. Model bez Batch API (2.6) w ustawieniach typu: batch idzie na 2.5 Sunburst. Testy: ai-gen `dev/test-depth-gen-batch.mjs`, TH `dev/test-expr-depth.mjs` + `dev/test-expr-depth-batch.mjs`. Ograniczenie: gdy portret nie ma mapy, a mapa wzorca jest jeszcze w batchu, miny dostają przykład domyślny (Szara). Niezweryfikowane na żywo.

### Faza 3: znacznik z czatu (+ kwerenda gracza przy Q3 = tak)
**Gotowe, gdy:**
1. `node dev/test-expr-chat.mjs`: znacznik (`:złość:`, polskie znaki, nieznany klucz zostaje w tekście, `[[1d6]]` nietknięty, wiadomość z samym znacznikiem anulowana), filtr szeptów.
2. Na pasie: znacznik MG zmienia minę postaci; szept MG→gracz 1 ze znacznikiem: u gracza 2 brak zmiany i brak znacznika w tekście u gracza 1.
3. Przy Q3 = tak: znacznik gracza zmienia minę jego postaci; na cudzej postaci odrzucony; 5 zmian w 1 s → 1 zapis stanu.

### Faza 4: ToonOut, kotwica ze zdjęć, pełny katalog, batch
`tools/cutout.py` w ai-gen (za zgodą Q6); „Ze zdjęć” (do 6 referencji); poziomy 1–3 i grupy; `registerBatchApply` w ai-gen. **Gotowe, gdy:** cutout nowego portretu powstaje lokalnie i wchodzi przez pracownię; batch 8 min przeżywa restart przeglądarki MG; kotwica ze zdjęć oceniona przez użytkownika.

### Faza 5: pozy (§7), wymagania do ustalenia.

---

## 9. Ryzyka

| Ryzyko | Skutek | Środek zaradczy |
|---|---|---|
| Model przesuwa lub skaluje postać | Mina „skacze” | Tułów zawsze z kotwicy (łata głowy); rejestracja łaty ±3%; status `shifted` i regeneracja |
| Model przemalowuje barwy całego obrazu | Szew na brzegu łaty | Dopasowanie średniej/odchylenia w pierścieniu pióra [A]; szersze pióro; ocena na wideo w fazie 2 |
| Mina zmienia kontur głowy (włosy) poza elipsą | Ucięte kosmyki | Prostokąt `face` z zapasem, ustawiany przez MG; klauzule bez ruchu głowy |
| Rozmiar wyjścia inny niż wysłany (Gemini ma własne rozmiary) [A] | Zestaw niespójny | `canvas` = kotwica; wynik odwzorowany transformacją wejścia, reszta w rejestracji; > 2% proporcji → odrzucenie |
| Kolor klucza na postaci | Dziury w łacie | Wybór koloru, stopka zakazu, ostrzeżenie; chroma dotyczy tylko łaty, reszta alfy z kotwicy |
| Stratny zapis | Kolorowa obwódka | `passthrough` dla surowego, własny PNG z prostą alfą dla cutoutu, test a=0 |
| Pamięć GPU | Spadek klatek, utrata kontekstu | Wspólna mapa, LRU 128 MB, cięcie przy utracie kontekstu |
| Wolna sieć gracza (zdalny host za Cloudflare) | Opóźniona mina | Stary obraz stoi do dekodowania nowego; przeładowanie min; pomiar z dławieniem |
| Szept zmienia publiczne popiersie | Wyciek treści | Tylko `classifyMessage`; test z Test Gracz 1/2 |
| Opłacony obraz bez zapisu | Podwójna płatność | Obsługa `e.candidates` |
| Dwóch MG w jednym zestawie | Nadpisane miny | Blokada doradcza + kolejka + `_replace` |
| Aktor usunięty, gdy mina stoi | Błąd przy zmianie | Wpis zostaje z migawką; `setExpression` zwraca `noActor` |
| Foundry nie kasuje plików | Pliki rosną | Lista nieużywanych w pracowni |
| Miny nie są tajne (URL, `actorUuid` w stanie) | Gracz z konsolą widzi zestaw | Uwaga w pomocy; klucze bez treści fabularnej |

---

## 10. Testy

### Node (jak `dev/test-state.mjs`)
- `dev/test-expr-art.mjs`: `normalizeArt` (v1→v2, złe ścieżki i klucze, limit historii), `resolveExpression` (domyślna, brak klucza, mapa kotwicy gdy `depth: null`), `setExpression` → operacja `set`.
- `dev/test-state.mjs` (rozszerzony): `show` na stojącym wpisie zachowuje `img/depth/emotion`, chyba że podane jawnie.
- `dev/test-expr-swap.mjs`: maszyna stanów przejścia.
- `dev/test-expr-chroma.mjs`, `dev/test-expr-patch.mjs`, `dev/test-expr-align.mjs`, `dev/test-expr-png.mjs`, `dev/test-expr-prompts.mjs` (faza 2, treść w kryteriach).
- `dev/test-expr-chat.mjs` (faza 3).
- ai-gen: test `exactName`/`passthrough` (faza 2).

### Na żywo
- Pas z `moinen-pixel-vfx/dev/multi-foundry.ps1`, najwyżej dwie przeglądarki naraz, Test Gracz 1/2, nagrania `dev/record-player.mjs` (webm).
- Każda faza: kryteria z sekcji 8.

### Czego nie robimy bez zgody
Płatne wywołania (generacja, LLM), pobieranie modeli i pakietów (ToonOut, modele głębi), npm, commit/push.

---

## 11. Pytania do użytkownika (z rekomendacją)

1. **Q1. Co stoi na scenie: oryginalny portret czy przemalowana kotwica?**
   - A: oryginał + cutout, model zmienia tylko łatę głowy. B: jedna płatna edycja przemalowuje cały portret na tło klucza, oryginał znika ze sceny.
   - **Rekomendacja: A.** Zostaje wybrany portret i jego mapa głębi, kotwica kosztuje $0; dla nowych portretów potrzebny cutout (wgrany albo z ToonOut, Q6).
2. **Q2. Zestaw startowy.**
   - **Rekomendacja: 8 min „Bazowy” na poziomie 2, z „shy” zamienionym na „determined”.** Superbohaterowie częściej są zdeterminowani niż zawstydzeni; reszta katalogu w fazie 4.
3. **Q3. Czy gracz może zmieniać minę swojej postaci?** To cofa decyzję z propozycji §2.7 („gracze nie wysyłają operacji na scenie”).
   - **Rekomendacja: nie teraz.** Gramy na głosie Discord, więc MG i tak prowadzi scenę; wrócimy do tego po fazie 3.
4. **Q4. Automat min z czatu.**
   - **Rekomendacja: tylko znacznik `:klucz:` (MG), klasyfikator Claude odłożony.** Na głosie linii IC w czacie jest mało; klasyfikator wysyłałby czat graczy do Anthropic i potrzebuje własnego limitu kosztu.
5. **Q5. Zgoda na pierwszy płatny test w fazie 2.**
   - **Rekomendacja: tak, jeden portret Invincible, 8 min na GPT Image 2.6 medium, limit sesji $1 (szacunek ok. $0,6).** Porównanie z Gemini (osobne $0,50) dopiero, gdy OpenAI przejdzie kryteria.
6. **Q6. Zgoda na instalację ToonOut (`tools/cutout.py` w ai-gen: pakiety Python i wagi modelu) w fazie 4.**
   - **Rekomendacja: tak, w fazie 4.** Bez niego droga A działa tylko dla 3 portretów z gotowym cutoutem albo z cutoutem wgranym ręcznie [A: czy wagi z testu w propozycji §7 są jeszcze na dysku].

Usunięte z v1 (decyzje techniczne albo przedwczesne): sposób wycinania (chroma łaty, §4.3), folder plików (§3.2), powrót do miny po ciszy (nikt o to nie prosił), lista póz (faza 5).

---

## 12. Co sprawdziłem, a co zakładam

**Sprawdzone w kodzie [Z]:** wszystkie punkty sekcji 1 z podanymi plikami; w tym `saveImageBlobEx` (nazwa, `blobToWebp 0.92`), `optimizeForSave` (jakość ≤ 1), `encodePng` w `depth/post.mjs`, `dropImage/dropDepth`, mipmapy i RGBA16F, `portraitTextureSide` (cap 4096, W6-Q), `api.providers.fitSizeFor`, `dimsForAspect` (9:16 → 864×1536), brak `mask` w `generateImage`, `e.candidates`, porzucona maska AI Tile, brak publicznego transportu Anthropic, `api.limits`, `api.depth` w `aiImageGen.ready`, maska BiRefNet lite domyślnie włączona i pomijana na 3070 Ti, `show`/`PATCH_KEYS`/`toggleSelected`, `slots {l,r}`, `.depth-live .mth-img { opacity: 0 }`, klauzule katalogu z głową i ręką, `_replace`/`_del` w Foundry 14.363, gotowe cutouty 3 portretów, plik `multi-foundry.ps1`.

**Założenia [A]:**
- rozmiar wyjścia edycji GPT 2.6 i Gemini (recenzent podaje dla Gemini 9:16 1K 768×1376 z dokumentacji Google; nie sprawdzałem);
- czy gracz dostaje flagi cudzego aktora (test w fazie 1a);
- heurystyka prostokąta głowy, progi rejestracji, szew łaty;
- czy upload Foundry nadpisuje plik o tej samej nazwie (unikamy tego losową nazwą);
- ceny 2.6 (bierzemy z `estimateGeneration` i logu);
- czas podmiany u gracza przez zdalny host;
- obecność modułu emoji kolidującego z `:klucz:`;
- czy wagi ToonOut z testu są jeszcze na dysku.

---

## 13. Odpowiedź na recenzję

Recenzja: `dev/review-expressions-plan.md`. Numery linii recenzenta dla `state.mjs` (241-245, 316-324) i `writer.mjs` (403-410) nie istnieją (pliki mają 225 i 51 linii); treść zarzutów W6 i W8 sprawdziłem pod prawdziwymi liniami i jest trafna.

**Blokery**
- **B1 (zapis stratny, zmieniona nazwa, alfa przez canvas): przyjęte.** [Z] `save-image.mjs:151-166`, `optimize.mjs:129`. Naprawa: `saveTo.exactName` + `output.passthrough` w ai-gen (§4.2), cutout przez istniejący `encodePng` z ai-gen zamiast vendorowanego UPNG/fast-png (bez pobierania), test a=0 (§8 faza 2).
- **B2 (płótno z `fitSizeFor` odrzuci Gemini): przyjęte.** [Z] `dimsForAspect` 9:16 → 864×1536, do Gemini idzie tylko aspekt. `canvas` = rzeczywisty rozmiar kotwicy, wynik odwzorowany transformacją wejścia, resztę wchłania rejestracja łaty (§4.1–4.3). Rozmiar 768×1376 z dokumentacji Google zostaje [A]; naprawa od niego nie zależy.

**Ważne**
- **W1 (przemalowanie całego popiersia, autokorekta szkodzi): przyjęte jako domyślna droga, bez maski.** Łata głowy na kotwicę, tułów bit w bit (§4.3). Maskę odrzucam: AI Tile porzucił ją po teście na żywo [Z] `tile-core.mjs:34`. `align.mjs` zostaje tylko jako bramka rejestracji łaty.
- **W2 (brak decyzji: oryginał czy przemalowana kotwica): przyjęte.** Nowe Q1 z rekomendacją A. Recenzent pominął, że cutouty 3 portretów testowych już są (`dev/demo`), więc droga A nie czeka na `tools/cutout.py`.
- **W3 (mapa na każdą minę, maska lite): przyjęte.** Domyślnie mapa kotwicy, osobna tylko na żądanie z `mask.enabled: false`; cache obrazów i map rozdzielony (§4.3.6, §6.2).
- **W4 (pamięć GPU): przyjęte częściowo.** Liczby poprawione, [A] o zwalnianiu skreślone (`dropImage/dropDepth` istnieją), LRU w MB. Odrzucone: limit boku „wysokość × DPR × 1,5”, bo ai-gen celowo usunął tę regułę (W6-Q, `portrait-core.mjs:157-160`: tekstura była miększa niż obraz). Odrzucone też „podmiana w spoczynku”: obie miny rysują się z tym samym stanem ruchu `M`, kadr jest ten sam.
- **W5 (≤ 1 s sprzeczne z ładowaniem u gracza): przyjęte.** Stary obraz stoi do dekodowania nowego (bez limitu 1,5 s), kryterium mierzone lokalnie i z dławieniem „Fast 4G”, wspólna mapa skraca ładowanie, przeładowanie u graczy zależne od testu flag (§3.3, §8 faza 1a). Pomiar przez prawdziwy zdalny host odrzucam jako warunek fazy: agenci go nie mają; dławienie zastępuje.
- **W6 (ponowne wystawienie kasuje minę; `slots` tylko `{l,r}`): przyjęte.** [Z] `state.mjs:160-163, 83-87`, `controls.mjs:57`. Jawna zmiana reducera z testem (§3.3); pamięć miny w `slots` odpuszczona.
- **W7 (Claude omija budżet, import plików wewnętrznych, prywatność): przyjęte.** [Z] brak transportu w API ai-gen, `api.limits` istnieje. Klasyfikator odłożony (Q4); warunki na przyszłość w §5.3.
- **W8 (Q3 cofa decyzję, spam): przyjęte.** Q3 mówi wprost o §2.7, rekomendacja zmieniona na „nie teraz”; limit 1/s i sprawdzenie obu aktorów w §5.2 na wypadek „tak”.
- **W9 (faza 1 za duża, brak plików, brak bazy p99): przyjęte.** Podział 1a/1b, generator fikstur, pomiar bazy przed 1a, pracownia zastępuje brakujące okno `art` (§8). [Z] „6,2 ms” nie ma w repozytorium.
- **W10 (`setFlag` scala, usunięcia nie działają): przyjęte.** Zapis całej flagi przez `_replace` [Z: Foundry 14.363 `client.mjs:81`], test usunięcia w kryteriach 1b.
- **W11 (tożsamość przez ścieżki): przyjęte częściowo.** Folder po losowym `setId`, uwaga „miny nie są tajne”. Odrzucone jako ochrona: `actorUuid` jest w stanie sceny już dziś (`module.mjs:116`), więc ukrywanie id w ścieżce nic nie chroni; losowy sufiks nazw plików zostaje, ale z powodu kolizji (kopia aktora), nie tajności. Widoczność flag u gracza: test w 1a.
- **W12 (klauzule z ruchem głowy i rąk): przyjęte.** [Z] linie 57, 66, 176-178, 260, 290-291. Klauzule przepisane, test słów z granicami `\b` (regex recenzenta `arm` trafiłby w „warm” z klauzuli smile).

**Drobne**
- **D1 (`fitSizeFor` w `api.providers`): przyjęte** (§1, §4.2).
- **D2 (`api.depth` dopiero w `aiImageGen.ready`): przyjęte** (§5.1).
- **D3 (WAAPI przy `depth-live`): przyjęte** (§6.2: animuje tylko GL).
- **D4 (suma alf przy przenikaniu): przyjęte** (§6.1.3, §6.2: wygaszanie starego od 70%).
- **D5 (podwójny skok, gdy nowy zasób niegotowy): przyjęte** (stary zasób do gotowości nowego).
- **D6 (limit $1 nie istnieje w ai-gen): przyjęte** (limit sesji w pracowni, §4.4).
- **D7 (koszt 2.6): przyjęte** (szacunek w §4.4 i Q5, oznaczony [A]).
- **D8 (znacznik: emoji, pusta wiadomość, szepty): przyjęte** (§5.3).
- **D9 (dwa źródła prawdy v1/v2): przyjęte** (`entryFor` czyta tylko v2, §3.1).
- **D10 (rusztowanie póz, Q5, Q7): przyjęte.** Bez `art.pose` i parametru `pose`; Q5 i Q7 usunięte. Zostaje tylko nazwa `sets.base` (zero kodu, brak migracji później).
- **D11 (chroma może żyć w TH): przyjęte** (§2); ToonOut zostaje w ai-gen zgodnie z §7 propozycji.
- **D12 (brakujące awarie): przyjęte** (kontekst GL §6.2, aktor usunięty i kompendium §5.1/§9, dwóch MG §4.4, `e.candidates` §4.2).

**Ocena pytań przez recenzenta:** Q0 dodane jako Q1; stare Q1 (technika) usunięte; Q2 bez zmian; Q3 z odwołaniem do §2.7; Q4 z prywatnością i limitem; Q5 i Q7 usunięte; Q6 rozstrzygnięte technicznie (losowy `setId`); Q8 (teraz Q5) z limitem sesji i Gemini dopiero po OpenAI. Dodane Q6: zgoda na instalację ToonOut (wymóg „pytaj przed pobraniem”).

## 14. Decyzje użytkownika (2026-11-24)
- **Bez „podmiany tylko głowy”.** Mina to nie tylko wyraz twarzy, może się zmienić też pozycja głowy. Każda mina jest więc całym obrazem: wariacją na temat portretu, o DOKŁADNIE tym samym rozmiarze co portret (np. rozmiar portretu 1024×1536 → mina też 1024×1536). Wynik modelu jest dopasowywany do wymiarów portretu. Każda mina ma własne wycięcie i własną mapę głębi. Sekcje planu o łacie głowy (head patch) są nieaktualne i trzeba je przepisać.
- **Q1:** PRZEMALOWANY WZORZEC. Najpierw jedna płatna przeróbka portretu na jednolitym tle kluczującym, w rozmiarze portretu. Ona jest miną neutralną na scenie i bazą wszystkich min (każda mina = edycja wzorca, nigdy innej miny). Wycinanie chroma działa od razu, bez ToonOut.
- **Q2:** 9 emocji: 8 bazowych plus „zdeterminowany” (nieśmiały zostaje).
- **Q3:** tak, gracz może zmieniać minę swojej postaci, jeśli MG włączy to ustawieniem świata.
- **Q4:** bez min z czatu, ani znacznika `:klucz:`, ani klasyfikatora. Minę zmienia się tylko ręcznie.
- **Q5:** tak, pierwszy płatny test zatwierdzony (jeden portret z Invincible, GPT Image 2.6 medium, limit 1 $).
- **Q6:** tak, ToonOut w fazie 4 (instalacja/pobranie i tak dopiero za osobną zgodą w momencie instalacji).
- **Jakość (2026-11-24):** domyślnie MEDIUM; MG może wybrać high. Zmierzone na Flare 2.5 batch: medium 0,0105 $ / minę (280 tok. wyjścia), high 0,0238 $ / minę (1162 tok.).
