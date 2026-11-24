# Recenzja adwersarza: `dev/expressions-plan.md` (2026-11-24)

Zakres: plan min i póz sprawdzony z kodem Talking Heads (TH), moinens-ai-gen (ai-gen), kopiami roleplay i dokumentacją Gemini. Tylko odczyt: nic nie zmieniałem i nic nie wywoływałem.

Oznaczenia: **[Z]** = sprawdzone w kodzie albo źródle, **[?]** = do potwierdzenia (pisze, jak to zrobić tanio).

---

## Blokery

### B1. `generateImage` nie zapisze plików tak, jak plan zakłada (bezstratnie, pod nazwą `<key>.r<rev>_raw`)
- **[Z] Nazwa:** `saveImageBlobEx` robi `slug(name)` plus znacznik czasu i losowy sufiks (`save-image.mjs:10-13, 158`). Z `smile.r3_raw` powstaje `smile-r3-raw-<czas><los>.webp`. Nazewnictwo z §3.2, dopasowanie po nazwie i lista „nieużywanych plików” oparte na nazwie nie zadziałają.
- **[Z] Jakość:** gdy ustawienie ai-gen `optimizeImages` jest wyłączone, `output` jest **ignorowane** i plik idzie przez `blobToWebp(blob, 0.92)`, czyli stratnie (`save-image.mjs:33-45, 155`). Gdy jest włączone, `optimizeForSave` przycina jakość do ≤ 1 (`optimize.mjs:129`). To, czy WebP przy `quality: 1` w Chromium jest bezstratny, jest **[?]** (zmiana Chromium https://codereview.chromium.org/1937433002 tak sugeruje, ale nie jest to gwarancja z API). Przy local-media-optimizer decyduje jego enkoder.
- **[Z] Dekontaminacja z portu chroma (pkt 6, „color bleed”, `lib_workshopChroma.ts:23-24`) nie przeżyje zapisu przez canvas 2D.** Canvas przechowuje piksele z przemnożoną alfą, więc piksele z a=0 tracą kolor (stają się czarne), a niskie alfy tracą precyzję. Renderer ai-gen wgrywa obraz bez przemnażania i z mipmapami (`parallax-gl.mjs:168-180`), więc czarne a=0 dadzą ciemną obwódkę przy pomniejszeniu.
- **Naprawa:** w fazie 2 dopisać zmianę w ai-gen: `saveTo.exactName` (bez sufiksu, z obsługą kolizji) i `output: { passthrough: true }` (zapis bajtów od dostawcy bez przekodowania, czyli PNG z OpenAI). Cutout z chroma kodować własnym enkoderem PNG/WebP z prostą alfą (np. vendorowany UPNG albo fast-png), a nie przez canvas. Dodać test: zapis, odczyt i porównanie, że a=0 zachowuje RGB.

### B2. Reguła „płótno = rozmiar od `fitSizeFor`, ±0,5%, inaczej odrzucenie” odrzuci każdy wynik Gemini
- **[Z]** Dla 941×1672 `fitSizeFor("gemini", …)` daje aspekt 9:16 i wymiary 864×1536 (`models.mjs:240-258`, `dimsForAspect`), a ai-gen wysyła do Gemini tylko `aspect_ratio` i `image_size` (`gemini.mjs:86, 159`).
- **[Z]** Gemini zwraca dla 9:16 rozmiar **768×1376** w 1K (Nano Banana 2.1, 3.1 Flash Image, 3 Pro; tabela w https://aistudio.google.com/docs/image-generation). 768/1376 = 0,5581, a płótno OpenAI 944/1680 = 0,5619 i portret 941/1672 = 0,5628. Różnica 0,7–0,8% przekracza próg ±0,5% z §4.3.1. Porównanie Gemini z Q8 nie przejdzie ani razu.
- **Naprawa:** płótnem zestawu ma być **rzeczywisty rozmiar zwróconej kotwicy**, a nie wynik `fitSizeFor`. Miny robić tym samym modelem co kotwicę i porównywać z kotwicą. Gdy model zmieni się w trakcie, zestaw dostaje status „inny model”. Portret dopasowujemy do płótna dopiero przy wyborze kotwicy, przez dopełnienie i zapis prostokąta, jak w §4.1.

---

## Ważne

### W1. `align.mjs` nie rozwiąże tego, co naprawdę zepsuje przenikanie: model przemalowuje całe popiersie
- Plan sam przyznaje (§4.1, §9), że edycja przemalowuje kreskę, kolor i światło całego obrazu. Nawet idealnie wyrównana mina różni się więc od kotwicy na całym tułowiu, a przenikanie co zmianę pokaże „falowanie” całej postaci, nie tylko twarzy. Dolne 45% i IoU ≥ 0,97 tego nie złapią.
- Autokorekta przesunięcia (§4.3.3) też szkodzi:
  - przesunięcie w górę odsłania pusty pas przy dolnej krawędzi, a popiersia stoją na dolnej krawędzi ekranu;
  - przy krawędziach kadru szerokość barków bywa nieokreślona;
  - każde przeskalowanie rozmywa obraz.
- **[Z] Dostawca OpenAI już przyjmuje `mask`** (`openai.mjs:24, 51`), tylko `generateImage` go nie przekazuje (`api.mjs:110-128`).
- **Naprawa (proponuję jako domyślną drogę):**
  1. Edycja z maską twarzy, jeśli model ją respektuje, ale **zawsze** wklejenie tylko łaty głowy z wyniku na kotwicę: rejestracja łaty (korelacja fazowa luminancji w prostokącie głowy), potem miękka elipsa.
  2. Tułów zostaje bit w bit z kotwicy. Wymiana jest wtedy 1:1 z definicji, nie z progów.
  3. Alfa i głębia też zostają z kotwicy (W3).
- `align.mjs` zostaje jako bramka „czy łata zarejestrowała się z błędem < X px”. To mniej kodu i mniej strojenia progów.

### W2. Brakuje decyzji użytkownika: czy na scenie zostaje oryginalny portret, czy przemalowana kotwica
- §4.1 rozstrzyga to sam: „neutralna to wycięta kotwica, nie oryginał”. Portret, który użytkownik wybrał (i ma do niego mapę głębi), znika ze sceny po pierwszym zestawie min, a jedna płatna edycja służy tylko do zrobienia tła.
- Alternatywa bez przemalowania:
  - cutout oryginału (ToonOut wygrał test w propozycji §7, ok. 0,5 s na GPU), nałożony na płaski kolor klucza, to surowa kotwica za $0;
  - neutralna = oryginał;
  - razem z W1 (łata twarzy) wszystkie miny mają kreskę i kolor oryginału.
- Koszt alternatywy: najpierw trzeba zbudować `tools/cutout.py`, czyli fazę 3 propozycji.
- **Naprawa:** dopisać to jako pytanie do użytkownika (Q0): „przemalowana kotwica teraz” albo „oryginał + ToonOut, po zbudowaniu narzędzia”. Q1 w obecnym brzmieniu to pytanie o technikę, a prawdziwy wybór dotyczy wyglądu.

### W3. Osobna mapa głębi na każdą minę to koszt i ryzyko „pływania”, a środek zaradczy jest zgadywaniem
- §9 proponuje dopasowanie zakresu i histogramu poza twarzą. To heurystyka bez testu.
- **[Z]** `api.depth.run` bez `typeKey` bierze ustawienia domyślne: maska BiRefNet lite włączona (`depth-settings.mjs:143`). Na RTX 3070 Ti ten model nie rusza (`depth/plan.mjs:13-14, 58-65`). Plan nie mówi, co wtedy z maską, a mamy idealną maskę z chroma.
- **Naprawa:** domyślnie **jedna mapa kotwicy dla wszystkich min**. Z W1 tułów jest identyczny, a mimika prawie nie zmienia głębi. Osobna mapa tylko na żądanie (przycisk „Głębia”), wywołana z `depth: { mask: { enabled: false } }`.
  - W `AigenDepthView` rozdzielić cache obrazów i map: dziś klucz to `${img}|${depth}` (`depth-aigen.mjs:74, 114-118`), więc ta sama mapa wczytałaby się na GPU osobno dla każdej miny.

### W4. Pamięć GPU: liczby zaniżone, a uwaga A10 z wcześniejszej recenzji pominięta
- **[Z]** Obraz idzie z mipmapami (`parallax-gl.mjs:178-179`): 944×1680×4 B × 1,33 ≈ 8,4 MB.
- **[Z]** Mapa to RGBA16F, czyli 8 B/px, przy dłuższym boku 1024 (`parallax-gl.mjs:194-203`, `depth-aigen.mjs:125`): 576×1024×8 ≈ 4,7 MB, a nie 2–4 MB.
- 24 zasoby LRU to ok. 315 MB VRAM na samą scenę.
- **[Z]** Limit tekstury to 4096 (`portrait-core.mjs:163-169`), więc „limit jak dziś” niczego nie ogranicza. Recenzja `review-depth-cutout.md:57-61` (A10, MAJOR) zalecała limit „wyświetlany rozmiar × 1,5” i podmianę w spoczynku (wygaś `look` do 0, podmień, wróć).
- **[Z] Założenie [A] o zwalnianiu jest już rozstrzygnięte:** `ParallaxRenderer` ma `dropImage` i `dropDepth` (`parallax-gl.mjs:187, 254`). Zmiana w ai-gen nie jest potrzebna.
- **Naprawa:** LRU liczone w MB (np. 128 MB), a nie w liczbie zasobów. Limit boku tekstury według wysokości sceny × DPR × 1,5. Wspólna mapa (W3).

### W5. Warunek „gracz widzi minę w ≤ 1 s” jest sprzeczny z limitem 1,5 s i z brakiem przeładowania u gracza
- §6.1 czeka do 1,5 s, a §6.3 mówi, że gracz bez prawa do aktora ładuje dopiero przy zmianie.
- Pliki są duże: bezstratny WebP 944×1680 z alfą to ok. 1,5–3 MB, a do tego mapa PNG16. Gracze łączą się z foundry.snieg.ovh za Cloudflare (pamięć projektu). 150–500 ms **[A]** jest optymistyczne, a test na lokalnym pasie tego nie pokaże.
- **Naprawa:**
  - warunek mierzyć przez prawdziwy host zdalny albo z dławieniem sieci w DevTools;
  - albo wpis sceny niesie listę ścieżek min dostępnych do przeładowania (tylko obrazy), żeby każdy klient przeładował je w tle. To ujawnia graczom listę min, co trzeba zaakceptować (W11);
  - przy wspólnej mapie (W3) zmiana miny ładuje tylko jeden obraz.

### W6. Ponowne wystawienie kasuje minę, a „ostatnia mina ze `slots`” wymaga zmiany reducera
- **[Z]** `toggleSelected` woła `show` także dla tokenów, które już stoją, gdy choć jeden z zaznaczonych jest poza sceną (`controls.mjs`, `toggleSelected`). Reducer nadpisuje wtedy `img`/`depth` z `entryFor` (`state.mjs:316-324`, `PATCH_KEYS`), czyli mina wraca do domyślnej.
- **[Z]** `normalizeState` trzyma w `slots` tylko `{l, r}` (`state.mjs:241-245`), więc zapamiętanie miny w `slots` jest niemożliwe bez zmiany reducera. To przeczy zdaniu z §3.3 „Reducer się nie zmienia”.
- **Naprawa:** w `show` dla wpisu, który już stoi, nie nadpisywać `img`/`depth`/`emotion`, chyba że wołający poda je jawnie. Pamięć miny albo dodać do `slots` (zmiana reducera i testy), albo odpuścić.

### W7. Klasyfikator Claude omija budżet ai-gen i opiera się na wewnętrznych plikach ai-gen
- **[Z]** Publiczne API ai-gen nie wystawia transportu Anthropic (`module.mjs:86-104` ai-gen). TH musiałby importować `scripts/anthropic/*.mjs` po URL, jak robi już z parallaxem.
- **[Z]** Limity dzienne i miesięczne (`limits.mjs`: `reserveBudget`, `recordCost`) dotyczą obrazów. Automatyczne płatne wywołanie przy każdej publicznej linii IC nie ma w planie limitu.
- **[Z]** Klucz Anthropic nie jest tylko „ustawieniem klienta”: jest w świecie, w skarbcu tylko dla MG (`key-store.mjs:1, 31`), dostępny przez `api.getKey`.
- **Brakuje w Q4:** linie czatu graczy trafią do zewnętrznego API. Gracze powinni o tym wiedzieć.
- **Naprawa:** wywołania przez `api.limits.reserveBudget` i `recordCost` (albo własny limit dzienny w TH, domyślnie np. $0,20). Transport: poprosić ai-gen o publiczne `api.anthropic.message()` zamiast importu plików wewnętrznych. Dopisać prywatność do Q4.

### W8. Q3 odwraca zapisaną decyzję i nie ma ochrony przed spamem
- **[Z]** Propozycja §2.7: „Wystawia tylko MG. Gracze nie wysyłają operacji na scenie” (decyzja 2026-11-24). Q3 to zmienia. Pytanie jest słuszne, ale plan powinien wprost napisać, że cofa decyzję.
- Każda kwerenda `expr` to zapis ustawienia świata rozsyłany do wszystkich (`writer.mjs:403-410`).
- **Naprawa:** limit u pisarza, np. 1 zmiana na 1 s na użytkownika, i odrzucanie wpisów bez `actorUuid`. Właściciela sprawdzać na aktorze bazowym **i** na aktorze tokena (niepołączone tokeny).

### W9. Faza 1 nie jest mała i nie da się jej sprawdzić bez plików, których nie ma
- Zakres fazy 1:
  - model v2 z migracją;
  - pracownia ApplicationV2 z wgrywaniem, folderem i głębią;
  - galeria i skróty;
  - przenikanie DOM i WebGL (oba renderery) z anulowaniem;
  - LRU;
  - odświeżanie po fladze.
- To więcej niż cała obecna `stage.mjs`.
- „Gotowe, gdy … 4 miny z głębią” wymaga 4 min wymienialnych 1:1 z mapami. Nie ma ich: eksport z roleplay to inne postacie, a okna konfiguracji `art` nie ma (fazy 3 propozycji nie wdrożono, `module.mjs:113` tylko czyta flagę).
- **[Z]** Bazy „6,2 ms p99” nie ma nigdzie w repozytorium (grep po `dev/`, `scripts/`), więc warunku „bez regresji” nie da się odtworzyć.
- **Naprawa:**
  - **1a:** model, API, galeria, przenikanie DOM i twarde cięcie w GL.
  - **1b:** przenikanie GL i LRU.
  - Dodać generator fikstur testowych: skrypt robi z cutoutu demo 4 „miny” z narysowanymi znacznikami na twarzy i jedną wspólną mapą.
  - Pracownia z fazy 1 ma zastąpić brakujące okno `art` (base, cutout, depth, heightMul, displayName), żeby nie budować go dwa razy.
  - Bazę p99 zmierzyć i zapisać przed startem.

### W10. `setFlag` scala obiekty, więc „Usuń z listy” i obcinanie historii nie usuną kluczy
- `actor.setFlag(MODULE_ID, "art", obj)` scala obiekt z zapisanym (`mergeObject`). Klucz `items.smile` albo stary wpis `history` zostanie we fladze.
- **Naprawa:** usuwanie przez `"-=key"` / `ForcedDeletion` albo `unsetFlag` + `setFlag` w jednej aktualizacji. Do tego test na żywo: usuń minę, przeładuj, sprawdź flagę.

### W11. Wyciek tożsamości przez ścieżki plików i dostęp graczy do flag
- **[Z]** Wpis sceny celowo trzyma `name` jako migawkę dla sekretnej tożsamości (`state.mjs:166-168`, `module.mjs:104`), ale `img` trafia do ustawienia świata, które czyta każdy klient.
- Folder z Q6 `talking-heads/<actorId>/` wkłada w ścieżkę id prawdziwego aktora. Gracz z konsolą robi `game.actors.get(id).name`, a nazwy kluczy (`zdrada.r2.webp`) też są widoczne.
- **[?]** Według mojej wiedzy Foundry wysyła dokumenty świata, w tym aktorów, do wszystkich klientów, a uprawnienia ograniczają UI i edycję. Wtedy cała `art.sets` jest czytelna dla gracza, a „bez ścieżek dla graczy” w `listExpressions` jest kosmetyką. Test: konsola Test Gracz 1, `game.actors.size` i `getFlag` na cudzym aktorze.
- **Naprawa:**
  - folder według losowego `setId` (np. `talking-heads/<randomID>/`), nie według `actorId`;
  - plik miny według `<losowy>.webp`, z kluczem tylko we fladze;
  - w pomocy napisać wprost, że miny nie są tajne.

### W12. Katalog roleplay kłóci się z wymianą 1:1
- **[Z]** Klauzule z grupy „Bazowy” na wybranym poziomie 2 ruszają głową:
  - sad L2: „…sorrowful eyes, lowered head” (`src_lib_roleplay_workshopCatalog_expressions.ts:66`);
  - laugh L3: „head tilted back” (`:57`);
  - dalsze grupy mają „tilted head” (`:176-178, 260`) i „hand on chin” (`:290-291`).
- Prompt planu mówi jednocześnie „keep head position… exactly”. Model dostaje sprzeczne polecenia, a gest dłoni wchodzi w dolne 45%.
- **Naprawa:** przy porcie przepisać klauzule dla popiersia (bez ruchu głowy i rąk) i dodać test w `test-expr-prompts.mjs`: żadna klauzula nie zawiera `head|hand|arm|tilt|turn`. To decyzja techniczna, nie pytanie do użytkownika.

---

## Drobne

1. **[Z]** `fitSizeFor` nie jest funkcją API najwyższego poziomu. Dla MG jest dostępny jako `api.providers.fitSizeFor`, a `generateImage` i tak sam zaokrągla do 16 i dopasowuje (`api.mjs:19, 32-45`). Dopasowanie po stronie TH jest zbędne poza dopełnieniem portretu.
2. **[Z]** `api.depth` powstaje dopiero w hooku `aiImageGen.ready` (`depth/entry.mjs:37-39`, `module.mjs:143` ai-gen). Pracownia musi sprawdzać jego obecność w chwili użycia, a nie przy `init`.
3. **Przenikanie DOM a `depth-live`:** `.depth-live .mth-img { opacity: 0 }` (`styles/module.css:63`). Animacja WAAPI nadpisze tę regułę i nowy `<img>` pokaże się płasko pod parallaxem. Przy `depth-live` animować tylko GL, a obraz w DOM podmieniać bez animacji.
4. **Przenikanie GL:** „stary pełny pod spodem, nowy narasta” w miękkich krawędziach i włosach daje sumę alf, która na końcu spada skokowo do alfy nowego obrazu. Ostatnie ~30% czasu wygaszać stary (`1−t`) albo mieszać w jednym przebiegu.
5. **Brak tekstury w trakcie:** gdy nowy zasób nie jest gotowy, `draw()` zdejmuje `depth-live` (`depth-aigen.mjs:181-183`) i pokazuje płaski obraz, a potem przeskakuje na parallax. Plan dopuszcza to po 1,5 s („mapa dochodzi później”). To widoczny podwójny skok: lepiej trzymać stary zasób do gotowości nowego.
6. **Limit $1 z Q8 nie istnieje w ai-gen,** który ma tylko limity dzienne i miesięczne (`limits.mjs`). Potrzebny licznik sesji w pracowni albo czasowe obniżenie limitu dziennego.
7. **Koszt:** ceny z roleplay dotyczą gpt-image-2. `models.mjs:36-41` mówi, że 2.6 przy low/medium jest ok. 4× droższy niż 2.5. Edycja 944×1680 medium na 2.6 to ok. 1449 tok. × $30/M ≈ $0,043 plus wejście, czyli ok. $0,05–0,06. 9 edycji z ok. 30% powtórek daje ok. $0,6–0,7, w limicie, ale plan powinien to policzyć sam.
8. **Znacznik `:klucz:`:**
   - może kolidować z modułami emoji (`:smile:`);
   - wiadomość z samym znacznikiem po zdjęciu jest pusta, więc trzeba ją anulować i i tak zastosować minę;
   - w szeptach znacznik zostaje w tekście (plan nie mówi, czy go zdejmować).
9. **Dwa źródła prawdy:** `art.cutout`/`art.depth` (v1) obok `sets.base.items[default]`. Ustawienie nowej domyślnej musi aktualizować oba pola albo `entryFor` ma czytać tylko v2.
10. **Over-build:**
    - `art.pose`, parametr `pose` w API zwracający błąd i lista póz w Q7 to rusztowanie pod fazę 5, której wymagania są jeszcze nieznane;
    - wystarczy `sets.base`, bez `pose` i bez pytania Q7 teraz;
    - to samo z Q5 (powrót po ciszy): opcja bez prośby użytkownika.
11. **`chromaKey` w ai-gen:** decyzja z propozycji §7 dotyczyła miejsca narzędzia ToonOut. Czysta funkcja chroma używana tylko przez TH może żyć w TH i oszczędzi zmian w drugim repozytorium. Do decyzji, ale nie jest to blokada.
12. **Brakujące scenariusze awarii:**
    - utrata kontekstu WebGL w trakcie przenikania (`webglcontextlost` tylko ustawia `lost`, `depth-aigen.mjs:81`);
    - aktor usunięty, gdy jego mina jest na scenie;
    - aktor z kompendium (flaga tylko do odczytu);
    - dwóch MG regenerujących ten sam zestaw (kolejka jest tylko w jednej przeglądarce);
    - padnięcie zapisu po opłaconej generacji (`e.candidates` z `api.mjs:162-166` trzeba obsłużyć, inaczej płacimy dwa razy).

---

## Pytania z planu: ocena

| Pytanie | Ocena |
|---|---|
| Q0 (brak) | **Dodać:** oryginał portretu na scenie (ToonOut + łata twarzy) czy przemalowana kotwica (W2). To prawdziwa decyzja o wyglądzie i koszcie. |
| Q1 chroma | Technicznie słuszne dla generowanych min, ale to nie jest pytanie do użytkownika. Prawdziwy wybór to Q0. |
| Q2 zestaw | OK, „shy” → „determined” to dobry pomysł. Przepisanie klauzul (W12) to praca techniczna, nie pytanie. |
| Q3 gracz | Pytanie słuszne, ale trzeba napisać, że cofa decyzję z propozycji §2.7 (W8). |
| Q4 automat | Dopisać limit wydatków i to, że czat graczy idzie do Anthropic (W7). |
| Q5 powrót | Zbędne teraz (Drobne 10). |
| Q6 folder | Rekomendacja z `<actorId>` zdradza tożsamość. Rekomendować losowy `setId` (W11). |
| Q7 pozy | Przedwczesne. Odłożyć do fazy 5. |
| Q8 test | Część Gemini nie przejdzie przy obecnej regule płótna (B2). Limit $1 trzeba zbudować (Drobne 6). |

---

## Co sprawdziłem

- **Talking Heads:** `module.mjs`, `state.mjs`, `writer.mjs`, `constants.mjs`, `stage.mjs`, `depth-aigen.mjs`, `depth-view.mjs` (nagłówek), `speaker.mjs`, `controls.mjs`, `styles/module.css`, `dev/proposal.md`, `review-depth-cutout.md`, `review-architecture.md`.
- **ai-gen:** `api.mjs`, `module.mjs`, `config-store.mjs` (`fitConfig`), `providers/models.mjs`, `providers/openai.mjs`, `providers/gemini.mjs`, `save-image.mjs`, `optimize.mjs`, `depth/entry.mjs`, `depth/run.mjs`, `depth/plan.mjs`, `depth-settings.mjs`, `parallax/parallax-gl.mjs`, `parallax/parallax-load.mjs`, `parallax/portrait-core.mjs`, `limits.mjs`, `key-store.mjs`, `anthropic/*`.
- **Roleplay:** `FINDINGS.md`, `lib_workshopChroma.ts`, `src_lib_roleplay_workshopCatalog_expressions.ts`.
- **Sieć:** tabela rozdzielczości Gemini (aistudio.google.com/docs/image-generation), zmiana Chromium o bezstratnym WebP (codereview.chromium.org/1937433002).
- **Niesprawdzone:**
  - czy Foundry wysyła graczom cudzych aktorów (W11);
  - czy Chromium koduje WebP bezstratnie przy jakości 1 (B1);
  - czy GPT 2.6 zwraca przy edycji dokładnie żądany rozmiar (pozostaje [A] planu).
