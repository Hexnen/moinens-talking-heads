# Ekran VS i przedstawienia postaci: plan wdrożenia (v2, 2026-11-24)

Dwie osobne funkcje pokazowe dla wszystkich przy stole:

- **Ekran VS:** splash w stylu bijatyki, który gra na starcie walki i pokazuje obie strony starcia.
- **Przedstawienie** (intro): wejście jednej postaci z banerem, portretem i hasłem, jak w grze albo anime.

To tylko plan, bez kodu modułu. Wersja v2 uwzględnia przegląd adwersarza `dev/review-vs-screen-plan.md` (odpowiedź na każde znalezisko: sekcja 12).

Źródła:
- `dev/research/vs-intro-modules.md`: przegląd 12 modułów społeczności (Roll Call, Boss Splash, Herald, Scene Director i inne);
- `dev/proposal.md` i kod Talking Heads;
- kod plus-ultry, LETR (`moinen-maps/scripts/letters`), sketch-reveal, moinens-technical-break, systemu `invincible` i rdzenia Foundry 14 (`C:\Program Files\Foundry Virtual Tabletop\resources\app`).

Oznaczenia: **[zweryfikowane]** przeczytane w kodzie z podaną ścieżką (lektura, nie test na żywo); **[założenie]** nie sprawdzone, z fazą, w której to sprawdzimy. [R-…] wskazuje sekcję przeglądu modułów. Skróty ścieżek: `TH` = Talking Heads, `PU` = invincible-plus-ultra, `MM` = moinen-maps, `SYS` = `systems/invincible`, `CORE` = rdzeń Foundry.

---

## 0. Zakres v1 w skrócie

**v1 (to budujemy):**
1. Wspólny szkielet pokazu: stan w ustawieniu świata, jeden zapisujący, wspólny zegar, spóźnieni dołączają, pominięcie u mnie i u wszystkich, wersja statyczna.
2. **VS automatycznie na starcie walki** (Begin Combat i Tactics), przełącznik „bez VS” na konkretną walkę, przycisk ręcznej powtórki, przełącznik „poza VS” na uczestniku.
3. **Ręczne intro** jednej postaci: tytuł (imię), portret, hasło, kolor akcentu. Uruchamia je MG.
4. Mała zmiana w plus-ultrze: publiczna funkcja stron (`api.sides`) i koordynacja banera startu, „TWOJA TURA” i kamery z VS.

**Później** (po pierwszym graniu przy stole, osobna decyzja): okno „Obsada VS” i gwiazdki, sekwencja „wejście bossa + VS”, automatyczne intro (pierwsze wystawienie, dołączenie do walki), ślad w czacie, szablony domyślne per strona, pola `subtitle`/`color2`/`mood`/`side`, dźwięk na postać, głębia (parallax), tryb „pytaj”.

---

## 1. Gdzie to żyje

**Rekomendacja: w `moinens-talking-heads`, jako nowa warstwa „pokaz” (spectacle) obok sceny popiersi.** To pytanie P1 (sekcja 11).

Dlaczego tu:
1. **Grafika postaci już tu jest:** flaga `flags.moinens-talking-heads.art` i `entryFor()` (`TH/scripts/module.mjs`) **[zweryfikowane]**. Uwaga: VS dostaje **własną, ostrzejszą** kolejność obrazów (3.6), bo `entryFor()` bierze `actor.img` przed teksturą tokena i to może odsłonić sekretną tożsamość.
2. **Jest jeden zapisujący i synchronizacja:** `stageWriter()` = `game.users.getDesignatedUser(u => u.active && u.hasPermission("SETTINGS_MODIFY"))`, kolejka operacji, user queries v14 (`TH/scripts/writer.mjs`) **[zweryfikowane]**.
3. **Wspólny budżet GPU ze sceną popiersi** (płótno WebGL parallaxu, `TH/scripts/depth-aigen.mjs`) **[zweryfikowane]**. Pokaz musi umieć ją wstrzymać (2.3), a łatwiej to zrobić w jednym module.

Co pożyczamy z innych modułów, luźno i z wersją:
- **Strony walki:** z plus-ultry przez nowe, wersjonowane API `game.modules.get("invincible-plus-ultra").api.sides` (3.4). Plus-ultra ma więcej niż regułę `heroSide`/`allySide` (`PU/scripts/tactics/state-pure.mjs:30-38`): przywołańcy walczą po stronie przywołującego (`tactics/engine.mjs:52`, `system-adapter.mjs:159`), pojazd bierze stronę załogi (`combat/bar.mjs:137-139`), właściciel liczony przez `ownersOf()` **[zweryfikowane]**. Kopia tej logiki w TH by się rozjechała. Bez plus-ultry (albo przy starszej wersji API) działa prosty zapas w TH: „gracz-właściciel albo FRIENDLY = bohaterowie”.
- **Liternictwo i klatki uderzenia:** LETR przez `globalThis.MoinenLetters`, opcjonalnie. LETR jest w moinen-maps i jako kopia w plus-ultrze; strona używa najnowszej (`MM/scripts/letters/index.mjs:1-24`) **[zweryfikowane]**. Brak LETR = brak obu modułów; wtedy zastępczy napis i błysk CSS.
- **Fonty:** `Comic` (Komika z polskimi glifami) z `PU/styles/fonts.css` **[zweryfikowane]**; `Titles` (Special Gothic Condensed One) z CSS **systemu** `invincible` (`SYS/css/invincible.css`) **[zweryfikowane]**. Polskich glifów w `Titles` nikt nie sprawdził **[założenie; faza 2: render „ĄĆĘŁŃÓŚŹŻ ąćęłńóśźż”]**. Bez nich: font zastępczy.
- **Zegar:** zegar stołu LETR (`MM/scripts/letters/clock.mjs`) **[zweryfikowane, że istnieje]**, bez LETR `game.time.serverTime`.

Odrzucone warianty: **w plus-ultrze** (jest ogromna, a grafika postaci i budżet GPU są tutaj) i **nowy moduł** (dubluje flagę grafiki, pisarza i renderer).

Ton Invincible bez wiązania z systemem: pokaz ma „styl” (`comic` domyślnie). Strony liczy adapter: `api.sides` z plus-ultry, inaczej zapas.

---

## 2. Wspólny szkielet pokazu (VS i intro)

### 2.1 Stan pokazu
- **Ustawienie świata `spectacle`** (`config:false`), pisane wyłącznie przez pisarza z `writer.mjs`, jak `stage`:
  - kształt: `{ v, id, kind: "vs" | "intro", combatId, sceneId, at, until, tableMs, payload, stop }`;
  - `at`, `until` w czasie stołu (ms serwera);
  - `sceneId`: scena walki albo postaci; `null` dla walki bez sceny.
- **Payload to jawna, zamknięta lista pól** (ustawienie świata czyta każdy; ograniczony jest tylko zapis, `CORE/common/documents/setting.mjs` `#canModify` → `SETTINGS_MODIFY`) **[zweryfikowane]**:
  - VS: `{ layout, sides: { heroes: [card], foes: [card] } }`, `card = { name, img, count, color }`;
  - intro: `{ name, img, title, quote, color }`;
  - **bez UUID, id dokumentów i ścieżek czegokolwiek, co nie jest na ekranie.** Czysta funkcja `sanitizePayload` odrzuca każde inne pole (test Node).
- **Dlaczego ustawienie, a nie socket:** `onChange` dochodzi do wszystkich, a przeładowany klient czyta je w `ready` i dołącza, gdy `now < until` (jak Comic Reveal [R-10]).
- **Kto gra u siebie:** każdy klient filtruje sam: gra tylko, gdy ogląda `sceneId` (albo `sceneId` jest puste i `game.combat?.id === combatId`), gdy przerwa techniczna nie jest aktywna (`game.settings.get("moinens-technical-break", "active")`, `moinens-technical-break/scripts/module.mjs:17, 352`) **[zweryfikowane]** i gdy jego ustawienie „Pokazy” nie jest „wyłączone”.
- **Plan liczy jeden klient** (pisarz), więc wszyscy widzą ten sam obraz.
- **Wyprzedzenie:** `at = teraz + lead` (ustawienie świata, domyślnie 1200 ms) na pobranie i dekodowanie obrazów. Klient niegotowy na `at` startuje z tym, co ma (sylwetka zamiast brakującego obrazu). **[założenie: 1200 ms wystarczy; zmierzyć w fazie 1, próg w 7]**.
- **Rozgrzewka:**
  - MG (każdy klient z rolą MG) rozgrzewa wszystkich uczestników walki oglądanej sceny przy `createCombatant`;
  - gracz rozgrzewa **tylko** uczestników, których sam może widzieć (ta sama reguła co `seen()` w `PU/scripts/combat/bar.mjs:122-129`: `c.visible`, nie ukryty token cudzy, nie SECRET) **[zweryfikowane]**, a resztę dopiero z `payload`;
  - rozgrzewka = `fetch` + `createImageBitmap(..., { resizeWidth/Height })` do dłuższego boku ≤ 1536 px, obrys wypiekany raz do bitmapy (nie filtrem CSS w ruchu);
  - pomija wzorce z `*` i wideo, jak `pictureOf` (`bar.mjs:111-116`) **[zweryfikowane]**.
- **Kolejka bez pamięci:** nowy pokaz zapisany od razu z `at = max(teraz + lead, poprzedni.until)`. Klient, który właśnie gra poprzedni, trzyma go lokalnie do końca. Dwa pokazy nigdy się nie nakładają [R-Big Moments].
- **„Już zagrane”:** dla VS flaga walki `flags.moinens-talking-heads.vs.playedAt` (zapis pisarza). Przetrwa przeładowanie pisarza.

### 2.2 Sterowanie
- **Pomiń u mnie:** klik w pokaz albo skrót (domyślnie nieprzypisany). Escape łapiemy tylko przy widocznym pokazie i poza polem tekstowym, jak sketch-reveal (`sketch-reveal/scripts/play.mjs:382`) **[zweryfikowane]**. Poza pokazem Escape rdzenia jest nietknięty.
- **Pomiń u wszystkich:** tylko MG, operacja pisarza `spectacleStop` (`stop: true`).
- **Prywatny podgląd MG:** ten sam pokaz lokalnie, bez zapisu [R-Introduce Me].
- **Nie blokuje gry:** `pointer-events` tylko do pominięcia, po końcu w DOM nie zostaje nic [R-Big Moments].

### 2.3 Ograniczony ruch, wydajność, dźwięk
- **Ograniczony ruch** (`reducedMotion()` z `constants.mjs`) **[zweryfikowane]**: gotowa kompozycja wchodzi cięciem, stoi `tableMs` i znika cięciem. LETR przy ograniczonym ruchu nie milknie, tylko pokazuje **jedną nieruchomą klatkę** w chwili uderzenia (`MM/scripts/letters/impact/README.md`, tabela limitów, wiersz „reduced motion”) **[zweryfikowane]**. Projekt wersji statycznej ją przewiduje.
- **Ustawienie klienta „Pokazy”:** `pełne` / `statyczne` / `wyłączone u mnie`.
- **Scena popiersi w czasie pokazu:** pętla parallaxu **nie** staje sama, bo `frame()` filtruje węzły po `n.el.isConnected`, a nie po widoczności (`TH/scripts/depth-aigen.mjs:137-142`), schowanie to tylko klasa `is-hidden` (`stage.mjs:710`), a w walce domyślny widok to miniatury (`state.mjs:64`) **[zweryfikowane]**. Dlatego: nowy przełącznik `pause(true)` w rendererze głębi (pętla wychodzi, `wake()` nic nie robi), wołany na start pokazu i zdejmowany na koniec. Mapa Foundry to osobny kontekst WebGL i działa dalej; pokaz v1 nie dodaje własnego.
- **Pokaz v1 to DOM + WAAPI** (`transform`, `opacity`), obrazy jako bitmapy z rozgrzewki na `<canvas>`. Słowa LETR i klatki uderzenia to płótna 2D silnika.
- **Dźwięk:**
  - v1: jeden dźwięk VS i jeden dźwięk intro, ustawienia świata (ścieżka w Data, puste = cisza, domyślnie puste);
  - każdy klient gra go sam w chwili zderzenia, nigdy nie rozsyłany (błąd podwójnego dźwięku w Boss Splash [R-2]), głośność `core.globalInterfaceVolume` jak w plus-ultrze;
  - rdzeń sam gra `startEncounter` u klikającego, gdy `core.combatTheme` ≠ none (`CORE/client/documents/combat.mjs:207-214, 544-554`) **[zweryfikowane]**, a Tactics robi to samo (`PU/scripts/tactics/combat-class.mjs:107`) **[zweryfikowane]**. Podpowiedź przy ustawieniu dźwięku VS: „ustaw motyw walki na brak, żeby nie grały dwa”;
  - gra przez Discord: dźwięk gra u każdego lokalnie, więc mikrofon MG bez słuchawek może go oddać drugi raz z opóźnieniem. Podpowiedź w ustawieniu, bez kodu;
  - przeładowany gracz, który nie kliknął jeszcze strony, nie usłyszy dźwięku (blokada autoodtwarzania przeglądarki). To akceptujemy.

### 2.4 API i hooki (wersjonowane)
Obecne `api.show` znaczy „wystaw na scenę” (`TH/scripts/module.mjs` `buildApi()`) **[zweryfikowane]**, więc pokaz dostaje własne przestrzenie nazw, a `api.apiVersion` rośnie z 1 do 2:
- `api.vs = { play(combat?, {force}), stop(), preview(combat?), expect(combat), busyMs() }`;
- `api.intro = { play(target), stop(), preview(target) }`;
- `expect(combat)` → `null` albo `{ deadlineMs }`: **synchroniczna, lokalna** odpowiedź „VS zaraz zagra dla tej walki”, liczona przez każdego klienta z danych, które już ma (warunki w 3.1). `deadlineMs` = ile ms czekać na fazę `start`, zanim uznać, że VS nie przyjdzie (`lead + 2000`);
- `busyMs()` → ile ms zostało do końca bieżącego pokazu **na tej stronie** (0 = nic nie gra). Bez dwuznaczności zegarów;
- hook `moinensTalkingHeads.spectacle` z `{ phase: "start" | "clash" | "end", kind, id, combatId, endsInMs }`. `end` przychodzi też przy pominięciu, przy „nie zagra u mnie” (filtr sceny, ustawienie klienta) i przy błędzie.

---

## 3. Ekran VS

### 3.1 Kiedy gra
- **Moment:** przejście `combat.round` z 0 na ≥ 1 w `updateCombat`. Ten hook odpala u wszystkich po zapisie, a `combatStart` tylko u klikającego i przed zapisem (`CORE/client/documents/combat.mjs:207-214`; komentarz `PU/scripts/combat/main.mjs:5-13`) **[zweryfikowane w rdzeniu]**.
- **Ścieżka Tactics:** runda trafia do walki jednym `combat.update` na końcu `write()` (`PU/scripts/tactics/store.mjs:113-117`), pierwszy zapis stanu rundy nie zmienia (`:100`), start ustawia `startRound(W, 1)` (`ops-pure.mjs:444`), `combatStart` jest wołany po udanym żądaniu (`combat-class.mjs:108`), opcja `ipuTactics` nie wyłącza hooka **[zweryfikowane w kodzie; na żywo w fazie 3]**. Osobny hak na `combatStart` nie jest potrzebny.
- **Reaguje pisarz:** liczy plan i zapisuje `spectacle` dla walki, która ma scenę albo jest aktywna, **niezależnie od sceny, którą sam ogląda**. Każdy klient filtruje po `sceneId` (2.1). Gracz na innej scenie VS nie widzi.
- **Warunki `expect(combat)` (te same u pisarza i u każdego klienta):** TH aktywny; ustawienie świata „VS na starcie walki” włączone; flaga walki nie ma `vs.off`; flaga walki nie ma `vs.playedAt`; istnieje aktywny pisarz; walka dotyczy tego klienta (scena / `game.combat`); przerwa techniczna nieaktywna; ustawienie klienta „Pokazy” ≠ wyłączone.
- **Restart walki** (Tactics stop → `round: 0`, `store.mjs:93`, potem start) **[zweryfikowane]**: `playedAt` już jest, więc VS nie gra drugi raz; MG może go puścić przyciskiem. To pytanie P5.
- **Wyłączenie:** ustawienie świata (włączone / wyłączone) i przełącznik na konkretną walkę obok przycisków startu w trackerze, jak pole zaskoczenia plus-ultry (`combat-class.mjs` startField) **[zweryfikowane]**. Zapis: `flags.moinens-talking-heads.vs.off`.
- **Ręcznie:** przycisk „VS” w trackerze (MG) i makro `api.vs.play()` z `force` (pomija `playedAt`).
- **Pisarz nie odpowiada:** błąd dla MG nazywa użytkownika-pisarza. Pisarzem może zostać inne urządzenie MG (np. tablet z `gm-console`), bo `getDesignatedUser` wybiera po roli, potem po id (`CORE/client/documents/collections/users.mjs:87-97`) **[zweryfikowane]**.

### 3.2 Czy walka czeka
**Rekomendacja: dane walki nie czekają** (pytanie P4). Runda 1 zaczyna się normalnie, VS to nakładka. Opóźnienie samego startu wymagałoby drugiego owinięcia `Combat#startCombat`, które plus-ultra już owija (`combat-class.mjs`).

Czekają tylko rzeczy ekranowe plus-ultry (3.4): baner startu (albo zostaje pominięty, P3), „TWOJA TURA” i kamera akcji taktyki. Zwinięcie popiersi do miniatur dzieje się pod pokazem.

### 3.3 Kto stoi po której stronie
Czysty plik `scripts/spectacle/cast-pure.mjs` (testy w Node) dostaje płaską listę uczestników (już ze stroną z adaptera) i zwraca plan.

**Strona:**
- z `api.sides.sideOf(combatant)` plus-ultry: `"heroes" | "gm" | null` (`null` = rzecz bez strony: wyzwanie, pusty pojazd);
- zapas bez plus-ultry: gracz-właściciel albo FRIENDLY = bohaterowie, reszta = przeciwnicy.
- **Fakty z systemu:** nowy `superhero` dostaje w prototypie **FRIENDLY**, `npc` i `minions` NEUTRAL (`SYS/system/config/actors.mjs:41-58`, nakładane w `SYS/system/documents/actor.mjs` `_preCreate`) **[zweryfikowane]**. Wynika z tego:
  - złoczyńca typu `superhero` stoi u przeciwników tylko wtedy, gdy nie ma gracza-właściciela **i** jego token nie jest FRIENDLY. MG musi zmienić dyspozycję zaimportowanego złoczyńcy (tak samo działa plus-ultra, D114);
  - NEUTRAL `npc` = przeciwnik, więc cywile do uratowania też by nim byli. Na to jest przełącznik „poza VS” (niżej) i pytanie P6.
- `challenge` i pojazd bez załogi: poza ekranem. Pojazd z załogą idzie za załogą (przez `sideOf`).

**Prywatność (jeden obraz dla stołu):**
- poza ekranem: `combatant.hidden`, `token.hidden`, dyspozycja SECRET (jak pasek plus-ultry, `bar.mjs:122-129` `seen`) **[zweryfikowane]**, oraz uczestnik z flagą „poza VS”;
- wróg w ciemności albo za mgłą wojny nie jest `hidden`, więc VS go pokaże. Inne wyjście to pytanie P7; do decyzji obowiązuje powyższe;
- **nazwa:** `art.displayName` → `combatant.name` (MG może ją zmienić w trackerze; plus-ultra jej używa, `bar.mjs:104-110` `nameOf`) **[zweryfikowane]** → nazwa tokena. Nigdy nazwa aktora za tokenem ani `system.civilianName`.

**Grupowanie i kolejność:**
- grupa minionów (`minions`) = jedna karta „×N”, N = `system.derived.health.value` (jak plus-ultra) **[zweryfikowane]**;
- kilka tokenów jednego niepołączonego aktora = jedna karta „×N” [R-Roll Call groupKey];
- kolejność w stronie: postacie graczy, potem `superhero`/`npc`, potem grupy; w obrębie: inicjatywa malejąco, potem nazwa (rozstrzyga remis i brak inicjatywy przy Begin Combat bez rzutów).
- **Piętra i limity** (ile dużych postaci, ile małych, „+N”) to decyzja projektu fazy 2, nie logika fazy 0. Jedyny twardy wymóg: nikt nie znika po cichu: kto nie mieści się na ekranie, wchodzi do „+N”.

**Przełącznik „poza VS”** (v1): w HUD tokena (MG), flaga uczestnika `flags.moinens-talking-heads.vsOut`. Wystarcza do cywili i statystów bez okna „Obsada VS”.

### 3.4 Zmiana w plus-ultrze (mała, wersjonowana)
Robi ją agent plus-ultry według jej reguł (commit po każdej zmianie).

1. **`api.sides = { version: 1, sideOf(combatant) }`** w plus-ultrze: jedna reguła z przywołańcami, pojazdami i `team` ze stanu walki Tactics. TH sprawdza `api.sides?.version >= 1`, inaczej używa zapasu.
2. **Koordynacja z VS** — jedna funkcja pomocnicza `waitForSpectacle(combat)` w plus-ultrze, używana przez baner startu (`combat/main.mjs` `onUpdateCombat`), „TWOJA TURA” (`turn/main.mjs`) i kamerę akcji:
   - jeśli `th.api.apiVersion >= 2` i `th.api.vs.expect(combat)` zwraca termin: czekaj na hook `moinensTalkingHeads.spectacle` z `phase: "start"` i tym `combatId` najwyżej `deadlineMs`; gdy nie przyszedł, pokaż swoje normalnie (VS nie zagra);
   - gdy przyszedł: baner startu **jest pomijany** (rekomendacja P3), „TWOJA TURA” i kamera czekają na `phase: "end"` albo `endsInMs + 300`, z bezpiecznikiem 15 s;
   - bez TH albo ze starszym API nic się nie zmienia.
   - Dlaczego tak, a nie samo `busyUntil()`: baner plus-ultry odpala się synchronicznie w tym samym `updateCombat` (`PU/scripts/combat/main.mjs:116-124`), zanim pisarz cokolwiek zapisze, więc pytanie o „trwający pokaz” zawsze dostałoby 0 **[zweryfikowane]**.
3. Licznik uczestników w banerze startu i baner rund działają jak dotąd.

### 3.5 Wygląd i ruch: kierunek twórczy (cele i ograniczenia, nie scenopis)
Ton: komiks Invincible (Kirkman, Ottley, serial): duża czysta kreska, jaskrawe kostiumy, nagła przemoc w kadrze, plansza z ogromnym napisem. Inspiracja, nie kopia: bez logotypów i fontów marki.

**Cele:**
1. Dwie strony to dwa kadry komiksu przedzielone ukośnym, poszarpanym rozcięciem. Bohaterowie z lewej, przeciwnicy z prawej.
2. Postacie wycięte są bohaterami kadru: duże, przycięte przez krawędź, z grubym obrysem (wypieczonym w rozgrzewce) i półtonem w tle strony.
3. „VS” to wydarzenie: wpada w chwili zderzenia jako liternictwo LETR (`L.play`) z klatką uderzenia `L.impact`. **Ograniczenia dla klatki uderzenia** (klatki pełnego pola rysują negatyw **mapy**, a `over: "ui"` kładzie je nad każdym oknem, czyli nad kompozycją VS: `MM/scripts/letters/impact/README.md`, opcje i typy klatek) **[zweryfikowane]**:
   - `subject` = element DOM kompozycji VS albo `keep` z jej prostokątem;
   - `frames` tylko z typów, które nie zmieniają sceny (np. `pop`, `lines`, `dots`, `ring`, `cracks`), `hitstop: false`, `figures: false`;
   - `startAt`/`blowAt` w `performance.now()` tej strony, przeliczone z czasu stołu.
4. Imiona fontem `Titles` (gdy ma polskie glify) albo `Comic`.
5. Kolory stron: z koloru intro gwiazdy albo z palety stron plus-ultry. Bez nasyconej czerwieni na pełnym polu (ta sama zasada co strażnik LETR).
6. Wyjście: kadry rozjeżdżają się albo pękają na boki. Po końcu nic nie zostaje.

**Ograniczenia:**
- Długość pełnej wersji 3,5–4,5 s (ustawienie świata, domyślnie 4 s).
- Postacie wchodzą z boków albo z dołu kadru, nigdy przez rozmycie w powietrzu.
- Pusta grafika = sylwetka w stylu, nigdy pusty prostokąt [R-Scene Director].
- Każda warstwa ma jeden rodzaj ruchu.
- Mierzalne progi: sekcja 7, faza 2.

**Proces projektu** (reguły użytkownika): projekt i każdą zmianę wizualną robi agent z pełnym skillem `impeccable` wklejonym do promptu; orkiestrator nie poprawia wyglądu ręcznie; autor ocenia ruch na nagraniu i pokazuje użytkownikowi webm; jeden sędzia na próbę.

### 3.6 Skąd obrazy (VS i intro)
Kolejność w pokazie, inna niż `entryFor()`:
1. Jeśli token ma **przebranie** (tekstura tokena różna od tekstury prototypu aktora i nie pasująca do jego wzorca `*`): tylko tekstura tokena. Ani `art`, ani `actor.img`.
2. W przeciwnym razie: `art.cutout` → `art.base` → tekstura tokena → `actor.img` → sylwetka.
3. Wzorce `*` i wideo pomijane (jak `pictureOf`).

Test Node: token z inną teksturą niż prototyp nigdy nie dostaje `art.*` ani `actor.img`. (Ta sama luka jest w `entryFor()` sceny popiersi; to osobna poprawka, poza tym planem, zapisana w ryzykach.)

Pełnoklatkowy obraz (bez przezroczystości) dostaje miękkie krawędzie jak `edgeFade(frame)` w `constants.mjs` **[zweryfikowane]**. Głębia z ai-gen: nie w v1.

---

## 4. Przedstawienia postaci (intro)

### 4.1 Własny projekt
Kompozycja jest inna niż VS: jedna postać, dużo miejsca, baner z imieniem i hasło do przeczytania. Wspólne: szkielet (2), źródło grafiki (3.6), fonty, język ruchu. Projekt intro to osobne zadanie dla agenta projektowego, tymi samymi regułami.

**Cele wyglądu:** postać wjeżdża z boku (cut-in); ukośny pas banera z imieniem przecina ekran; hasło jako podpis komiksowy (zwykły tekst w ramce; liternictwo LETR na hasło dopiero z polem `mood`, później); akcent w kolorze postaci; długość 2,5–3,5 s.

### 4.2 Jak się uruchamia (v1)
Tylko ręcznie, przez MG:
- przycisk w HUD tokena i pozycja w menu katalogu aktorów (te punkty już istnieją dla wystawiania w `controls.mjs`) **[zweryfikowane]**;
- makro `api.intro.play(token)`.

Gdy postać jest właśnie wystawiana na scenę popiersi i jednocześnie dostaje intro: najpierw intro, popiersie wchodzi po jego końcu (jedno wejście postaci naraz).

Później (poza v1): intro przy pierwszym wystawieniu, przy dołączeniu do walki, „wejście bossa” przed VS (sekwencja jednym zegarem; limit czekania plus-ultry liczony z `until`, nie stały).

### 4.3 Dane
- **Flaga aktora** `flags.moinens-talking-heads.intro = { title, quote, color }` (v1). Dla tokenów niepołączonych: nadpisanie we fladze tokena, odczyt jak w `entryFor()`.
  - `title`: tekst banera, domyślnie imię według 3.3;
  - `quote`: hasło;
  - `color`: `#rrggbb`.
- **Czyszczenie przy odczycie** (jak `cleanText` w `state.mjs`) **[zweryfikowane]**: tytuł ≤ 60, hasło ≤ 160 znaków, kolor tylko `#rrggbb`, tekst zawsze przez `textContent`.
- **Uprawnienia, uczciwie:** Foundry nie ma uprawnień na klucz flagi. Właściciel aktora może zapisać każdą flagę, także `art`, a w TH nie ma strażnika (`preUpdateActor`: brak) **[zweryfikowane]**. Hook na kliencie niczego nie zablokuje. To jest **zaufanie przy stole, nie zabezpieczenie.** Dlatego w danych intro gracza nie ma niczego, co zagra u wszystkich poza tekstem i kolorem (dźwięk intro to ustawienie świata MG).
- **Edycja (v1):** małe własne okno „Intro postaci” (ApplicationV2: trzy pola, podgląd prywatny „pokaż mi”), otwierane z HUD tokena i menu katalogu aktorów. Okna grafiki aktora z propozycji §7.2 jeszcze nie ma (jedyne ApplicationV2 w TH to `VoiceConfig`, `voice.mjs:319`) **[zweryfikowane]**, więc v1 od niego nie zależy; gdy powstanie, formularz intro staje się jego zakładką.
  - MG: dla każdej postaci;
  - gracz-właściciel: dla swojej postaci, jeśli P8 tak zdecyduje. Uruchomić intro może tylko MG.

### 4.4 Relacja z VS
VS czyta z danych intro tylko `color` gwiazdy. Intro i VS to osobne funkcje z osobnymi przyciskami; sekwencja obu to „później”.

---

## 5. Synchronizacja: szczegóły
- **Kanał:** ustawienie `spectacle` przez pisarza. Bez pisarza online pokazu nie ma, a MG dostaje błąd jak w `stageOp` **[zweryfikowane]**.
- **Zegar:** `at`/`until` w czasie stołu, lokalnie przeliczane przez zegar LETR, bez LETR przez `game.time.serverTime` **[założenie: dokładność `serverTime` wystarcza na ≤ 50 ms; faza 1]**. Słowa i klatki LETR dostają `startAt`/`blowAt` w `performance.now()` strony (konwencja LETR) **[zweryfikowane w README]**.
- **Spóźnieni:** oś czasu startuje w `now - at`; minione wejścia stoją od razu na miejscu; słowa LETR z przeszłym `startAt` same dołączają albo się pomijają (README LETR) **[zweryfikowane]**.
- **Ukryta karta:** wszystko liczone od zegara i na timerach, nic nie czeka na `animationend` (wzorzec banera plus-ultry, `combat/banner.mjs` nagłówek) **[zweryfikowane]**.
- **Gotowość:** bez potwierdzeń od graczy w v1; wyprzedzenie zastępuje protokół ping/go sketch-reveal. Jeśli pomiar w fazie 1 pokaże spóźnione wejścia, dodajemy go.

---

## 6. Pliki (plan)
Wszystko w `TH/scripts/spectacle/`, importowane z `module.mjs`. Style dopisane przez `@import url("spectacle.css")` na początku `styles/module.css` (`module.json` zna tylko `styles/module.css`) **[zweryfikowane]**, więc `module.json` się nie zmienia i nie trzeba restartu serwera.

| plik | rola | testy | faza |
|---|---|---|---|
| `show-state.mjs` | reducer `spectacle`: start, stop, `at = max(...)`, okno spóźnionych, przesunięcie osi, `expect()` jako czysta funkcja warunków | Node | 0 |
| `cast-pure.mjs` | strony (zapas), widoczność, „poza VS”, przebranie i kolejność obrazów, grupowanie, kolejność, `sanitizePayload` | Node | 0 |
| `intro-data.mjs` | czyszczenie flagi `intro` | Node | 0 |
| `spectacle.mjs` | DOM, WAAPI, LETR, rozgrzewka, pomijanie, dźwięk, `pause` głębi | na żywo | 1 |
| `layout-vs.mjs` / `timeline.mjs` | piętra i oś czasu wynikające z projektu | Node | 2 |
| `vs-controls.mjs` | przełącznik w trackerze, przycisk „VS”, „poza VS” w HUD | na żywo | 3 |
| `intro-config.mjs` | okno „Intro postaci” | na żywo | 4 |
| `styles/spectacle.css` | wygląd | na żywo | 1–4 |

Plus w plus-ultrze: `api.sides` i `waitForSpectacle` (3.4), faza 3.

---

## 7. Fazy i definicja ukończenia

Zasada testów na żywo: **najwyżej dwa klienty Foundry naraz**, licząc karty przeglądarki, okna headless i rekordery (`dev/record-player.mjs` to też klient); jeden pas serwera z `dev/multi-foundry.ps1`, świat `invincible` (tylko testowy). Przed testem na żywo żadna inna karta Foundry nie jest otwarta. Bez pobierania i instalowania czegokolwiek; gdyby brakowało narzędzia (np. ffmpeg), pytamy użytkownika.

**Faza 0: rdzeń czysty** (`show-state`, `cast-pure`, `intro-data`). Gotowe, gdy `node dev/test-spectacle.mjs` przechodzi, w tym:
- strony zapasu dla każdego typu × dyspozycji × właściciela (w tym `superhero` bez właściciela i z FRIENDLY → bohaterowie, z HOSTILE → przeciwnicy);
- `hidden`, ukryty token, SECRET, „poza VS” → nieobecni w payloadzie;
- `sanitizePayload`: żadnego UUID, id ani ścieżki ukrytego; pole spoza listy odrzucone;
- przebranie: token z inną teksturą nie dostaje `art.*` ani `actor.img`; wzorce `*` i wideo pominięte;
- nazwa: `displayName` → `combatant.name` → token; nigdy nazwa aktora ani `civilianName`;
- miniony ×N, duplikaty ×N, kolejność z remisem i bez inicjatywy, ten sam plan z tego samego wejścia;
- reducer: start, stop, `at = max(now + lead, poprzedni.until)`, okno spóźnionych, zegar wstecz;
- `expect()`: każdy warunek z 3.1 osobno wyłącza wynik;
- intro: HTML, `javascript:`, za długie, zły kolor.

**Faza 1: szkielet synchronizacji z kartą zastępczą** (imiona i obrazki w dwóch kolumnach). Zakres: ustawienie, pisarz, rozgrzewka, zegar, pomijanie, wersja statyczna, `pause` głębi, hook, `busyMs`, filtr sceny. Gotowe, gdy na dwóch klientach (MG + Test Gracz 1, oba nagrywane na jednym komputerze):
- **zgodność startu:** w 10 próbach różnica chwili pojawienia się karty ≤ 3 klatki przy 60 fps, mierzona znacznikami czasu nagrania (zegar systemu tego samego komputera), nie śladem strony **[założenie: `record-player.mjs` zapisuje znaczniki czasu klatek z CDP; sprawdzić na początku fazy]**;
- przeładowany gracz dołącza w trakcie i kończy w ciągu 3 klatek od MG;
- pominięcie u gracza nie rusza MG; pominięcie MG zamyka oba w ≤ 1 s;
- gracz na innej scenie nie widzi pokazu;
- w czasie pokazu licznik wywołań `draw()` renderera głębi stoi na 0 (scena popiersi z ai-gen w trybie miniatur);
- `lead`: na pasie lokalnym z symulowanym opóźnieniem sieci (CDP `Network.emulateNetworkConditions`, 150 ms RTT, zimna pamięć podręczna obrazów) **[założenie: dopisać do narzędzia]** 20 prób; domyślny `lead` ≥ 95. percentyl czasu (zapis → `onChange` u gracza → obrazy zdekodowane). Pomiar na `foundry.snieg.ovh` tylko za zgodą (P10).

**Faza 2: wygląd VS.** Zakres: projekt agenta z pełnym skillem; LETR „VS” + `L.impact` w ograniczeniach z 3.5; zastępczy napis CSS bez LETR; piętra i oś czasu; układy 1 na 1, 3 na 3, 2 na 8 z grupą minionów. Gotowe, gdy:
- użytkownik zaakceptował webm;
- przy 1366×768 obliczony `font-size` imienia dużej postaci ≥ 26 px (wersaliki ok. 18 px), „+N” ≥ 20 px, nic nie wychodzi poza okno (sprawdzane skryptem w stronie, `getBoundingClientRect`);
- wydajność na komputerze użytkownika (GTX 1080), 1920×1080, mapa świata testowego z oświetleniem, DPR 1 i 2: w 10 ciepłych przebiegach żadna klatka > 33 ms, w pierwszym zimnym najwyżej jedna > 33 ms i żadna > 50 ms. Pomiar: znaczniki `requestAnimationFrame` zbierane w stronie przez czas pokazu (narzędzia `moinen-maps/dev` mierzą mapę, nie nakładkę DOM);
- wersja statyczna kończy się w tej samej chwili co pełna (±3 klatki);
- `Titles` sprawdzony na polskich znakach albo zastąpiony.

**Faza 3: wyzwalacze VS i koordynacja.** Zakres: auto na starcie (Begin i Tactics), przełącznik w trackerze, przycisk „VS”, „poza VS” w HUD, makro; w plus-ultrze `api.sides` i `waitForSpectacle`. Gotowe, gdy:
- Begin Combat i Tactics: VS gra dokładnie raz na walkę (także przy wielokrotnych aktualizacjach YZE), restart Tactics nie gra go ponownie (zgodnie z P5);
- baner startu plus-ultry się nie pojawia, gdy VS gra, i pojawia się, gdy VS jest wyłączony albo pisarza brak (po `deadlineMs`);
- „TWOJA TURA” pojawia się po końcu VS;
- ukryty token: brak w DOM gracza, w wartości ustawienia `spectacle` i w żądaniach sieci gracza (lista żądań CDP);
- strony VS zgadzają się z paskiem plus-ultry dla tej samej walki (przywołaniec, pojazd z załogą, FRIENDLY NPC).

**Faza 4: ręczne intro.** Zakres: flaga `intro`, okno „Intro postaci”, przyciski HUD i katalogu, makro, projekt intro przez agenta, podgląd prywatny. Gotowe, gdy:
- użytkownik zaakceptował webm;
- intro gra zgodnie na dwóch klientach (≤ 3 klatki, jak w fazie 1);
- formularz gracza pokazuje tylko tytuł, hasło i kolor (o ile P8 = tak);
- hasło z HTML pokazuje się jako tekst.

**Stan faz (2026-11-24, agent silnika; pas 1, świat testowy, MG + Test Gracz 1 nagrywani headless na jednym komputerze):**
- **Faza 0: gotowa.** `node dev/test-spectacle.mjs`: 23 testy OK (wszystkie punkty listy wyżej).
- **Faza 1: gotowa z kartą zastępczą (magentowy znacznik PLACEHOLDER).** Zgodność startu, 10 prób (`dev/spectacle-sync.mjs`, znaczniki klatek CDP): różnice 24, -12, -18, 6, 0, -6, 0, 0, -6, 0 ms, maks. 24 ms = 1,4 klatki, mediana 6 ms (odstępy klatek screencastu 6-85 ms ograniczają dokładność; montaż w stronie ≤ 5 ms). Przeładowany gracz (przeładowanie 300 ms przed startem, dołączył 2,3 s po starcie) skończył 2 ms po MG. Pominięcie u gracza: MG grał do końca. Stop MG dla wszystkich: gracz zamknięty po 5 ms. Gracz na innej scenie: brak pokazu, hook `end` przy odbiorze. Licznik klatek głębi (`frame()` AigenDepthView, kursor w ruchu): przed pokazem ok. 4 kl./s, w pokazie 0 przez 3,3 s, po pokazie wraca. `lead` (19 zimnych prób, `--net rtt150`): gotowość 300-428 ms, p95 428 ms < `lead` 1200 ms; uwaga: CDP nie opóźnia websocketu (odbiór 3-11 ms), więc to mierzy tylko obrazy. `foundry.snieg.ovh`: nie mierzone (P10).
- **Faza 2: nie zaczęta** (wygląd: agent projektu; kontrakt `api.spectacle.registerLook` w nagłówku `scripts/spectacle/player.mjs`). Wersja statyczna już teraz kończy się z MG (±1 ms).
- **Faza 3: gotowa (bez wyglądu).** Begin Combat i Tactics (`startCombat({tactics:true})`): VS raz, baner startu plus-ultry niewidoczny, „Your turn” 2-4 ms po końcu VS; restart Tactics (runda 0 → start): bez VS, baner wraca; `vs.off`: baner, bez VS. Ukryty token / SECRET / „poza VS”: brak w ustawieniu `spectacle` i w payloadzie; w sieci gracza `terror.svg` (tekstura ukrytego tokenu) pochodzi z rdzenia Foundry (gracz dostaje dane ukrytych tokenów i tworzy ich niewidoczne placeable), nie z tego modułu. Strony vs pasek plus-ultry: tylko testy węzłowe (`scripts/combat/check-sides.mjs`, 39), na żywo nie porównane; ścieżka „brak pisarza → baner po `deadlineMs`” i przerwa techniczna: tylko testy węzłowe.
- **Faza 4: wyzwalacz i dane gotowe** (flaga `intro`, okno „Intro postaci”, HUD, katalog aktorów, makro `api.intro.play`, podgląd prywatny; HTML w haśle jako tekst, sprawdzone u gracza). Projekt intro: agent projektu. Nagranie zgodności intro: nie mierzone osobno (ten sam mechanizm co VS).

Po każdej fazie: commit lokalny (bez push), wpis w dzienniku, przegląd adwersarza dla faz 1, 3 i 4; znalezione błędy od razu do naprawiającego.

**Później** (lista w sekcji 0): każda pozycja jako osobna mała faza, po decyzji użytkownika po pierwszym graniu. Głębia tylko po benchmarku (DPR 1 i 2, GTX 1080, słaby laptop).

---

## 8. Plan testów

**Node** (`dev/test-spectacle.mjs`, jak `dev/test-state.mjs`): lista z fazy 0, potem piętra i oś czasu z fazy 2 (1, 2, 3, 5, 8, 14, 30 uczestników; „+N” nigdy nie gubi nikogo).

**Na żywo** (dwa klienty, jak w 7). Trzeciego miejsca nie sprawdzamy naraz: zastępuje je test Node, że plan to czysta funkcja wejścia, i drugi przebieg z Test Gracz 2 zamiast Test Gracz 1.

Scenariusze:
1. Begin Combat, 3 bohaterów na 1 bossa: gra raz, zgodność ≤ 3 klatki.
2. Tactics z zaskoczeniem: gra raz, baner startu pominięty, „TWOJA TURA” po VS. Stop i start: VS nie gra ponownie.
3. 2 na 8 + grupa minionów + przywołaniec: strony jak w pasku plus-ultry, ×N, „+N”, czytelne w 1366×768.
4. Ukryty token przeciwnika i token SECRET: brak u gracza (DOM, ustawienie, żądania sieci).
5. Gracz przeładowuje w połowie: dołącza i kończy razem z MG (bez dźwięku: blokada autoodtwarzania).
6. Gracz z ograniczonym ruchem: wersja statyczna, ten sam koniec.
7. Pominięcie u gracza, potem MG pomija u wszystkich.
8. VS przy scenie popiersi z głębią w trybie miniatur: `draw()` stoi w czasie pokazu, po pokazie rusza.
9. Gracz na innej scenie: nic nie widzi, plus-ultra pokazuje mu swoje normalnie.
10. Przerwa techniczna aktywna: VS nie gra, baner plus-ultry gra normalnie.
11. Intro ręczne z hasłem wpisanym przez gracza.
12. Perf i pamięć: 10 pokazów z rzędu, pamięć JS przed i po (bez wzrostu > 10 MB po GC).

---

## 9. Ryzyka
| ryzyko | skutek | co robimy |
|---|---|---|
| Zapis ustawienia przez Cloudflare (`foundry.snieg.ovh`) trwa dłużej niż `lead` | spóźnione wejście u graczy | pomiar z symulacją w fazie 1, `lead` w ustawieniach, spóźnieni dołączają w miejscu osi; pomiar na żywo za zgodą (P10) |
| Ukryty przeciwnik wycieka przez payload albo rozgrzewkę | spoiler | zamknięta lista pól, filtr przed planem, rozgrzewka gracza tylko z `seen()`; testy fazy 0 i 3. Uwaga: dane aktorów i tokenów są w kliencie gracza tak czy inaczej **[założenie, wiedza ogólna o Foundry]**; bronimy obrazu i sieci, nie konsoli |
| Prawdziwa twarz zamiast przebrania | wyciek sekretnej tożsamości | kolejność obrazów 3.6; ta sama luka w `entryFor()` sceny popiersi do osobnej poprawki |
| Inny klient MG (tablet) jest pisarzem i śpi | VS nie gra | błąd nazywa pisarza; `expect()` + `deadlineMs`, więc plus-ultra i tak pokaże baner |
| `sideOf` plus-ultry zmieni sygnaturę | złe strony | `api.sides.version`; zapas w TH; test fazy 3 porównuje z paskiem |
| Kolizja z innymi nakładkami (splash rzutu, sketch-reveal, Hot Pan, DSN) | dwa pokazy naraz | kolejka w TH, `waitForSpectacle` w plus-ultrze; przerwa techniczna ma pierwszeństwo (ustawienie `active`) |
| Klatka uderzenia LETR zakryje kompozycję | postacie znikają w chwili zderzenia | ograniczenia z 3.5 pkt 3 |
| Escape połknięty poza pokazem | zepsute skróty rdzenia | Escape tylko przy widocznym pokazie; reszta przez nieprzypisany skrót |
| Dużo dużych obrazów | przycięcie przy starcie | bitmapy ≤ 1536 px z rozgrzewki, obrys wypiekany raz, `decode` przed `at` |
| Dwa dźwięki startu (rdzeń + VS) albo echo przez Discord | hałas | dźwięk VS domyślnie pusty, podpowiedzi przy ustawieniu |
| VS przy każdej drobnej walce nuży | wyłączanie funkcji | przełącznik na walkę, krótki czas, pomijanie |
| Brak LETR (moinen-maps i plus-ultra wyłączone) | brak liternictwa „VS” | napis i błysk CSS |
| Ton „Invincible” za blisko marki | licencja w publicznym repo | inspiracja, bez logo i fontów marki |
| Gracz zmienia flagi, których nie powinien | np. ścieżka grafiki | zaufanie przy stole, nazwane wprost (4.3); w intro gracza nie ma nic, co gra u wszystkich poza tekstem i kolorem |

---

## 10. Co zweryfikowane, a co założone (zbiorczo)

**Zweryfikowane w kodzie (lektura):**
- flaga `art`, `entryFor()` i jej kolejność obrazów (`actor.img` przed tokenem);
- pisarz, queries, `getDesignatedUser` (rola, potem id);
- `api.show` = wystawianie; `apiVersion: 1`;
- `reducedMotion()`, `EDGE`/`edgeFade`;
- pętla parallaxu filtruje po `isConnected`, nie po widoczności; schowanie = klasa `is-hidden`; domyślny widok walki = miniatury;
- `heroSide`/`allySide`, przywołańcy, pojazd za załogą, `ownersOf`;
- dyspozycje prototypów: `superhero` FRIENDLY, `npc`/`minions` NEUTRAL;
- `civilianName`, liczenie minionów z `derived.health.value`;
- `seen()`, `nameOf()`, `pictureOf()` w pasku plus-ultry;
- baner startu odpala synchronicznie w `updateCombat`; `HOLD.start = 2700`;
- `combatStart` u klikającego przed zapisem, `updateCombat` u wszystkich (rdzeń);
- Tactics: runda w jednym `combat.update`, `combatStart` po udanym żądaniu, stop → `round: 0`;
- dźwięk `startEncounter` w rdzeniu i w Tactics;
- ustawienie świata czytelne dla każdego, zapis tylko z `SETTINGS_MODIFY`;
- API `L.impact` (`subject`, `keep`, `over`, `frames`, `hitstop`, `startAt`, `blowAt`, `tableMs`, ograniczony ruch = jedna nieruchoma klatka);
- LETR w obu modułach, wybór najnowszej kopii;
- `Titles` z systemu, `Comic` z plus-ultry;
- przerwa techniczna: ustawienie `active` i `api`;
- Escape w sketch-reveal; jedyne ApplicationV2 w TH to `VoiceConfig`; brak `preUpdateActor` w TH;
- `module.json` TH ładuje tylko `styles/module.css`.

**Założone (z fazą sprawdzenia):**
- Tactics na żywo daje przejście 0 → 1 jedną aktualizacją (faza 3);
- `lead` 1200 ms wystarcza przez Cloudflare (faza 1 + P10);
- `game.time.serverTime` wystarcza jako zegar zapasowy (faza 1);
- `record-player.mjs` daje znaczniki czasu klatek z zegara systemu; symulacja opóźnienia do dopisania (faza 1);
- polskie glify w `Titles` (faza 2);
- dane aktorów nienależących do gracza i tak są w jego kliencie (wiedza ogólna, bez znaczenia dla planu).

---

## 11. Pytania do użytkownika (z rekomendacją)

1. **P1. Gdzie mieszka VS i intro?** Rekomendacja: w Talking Heads, z małą zmianą w plus-ultrze (`api.sides` i czekanie banerów). Powód: grafika postaci, pisarz i budżet GPU są już w Talking Heads.
2. **P2. Czy VS gra automatycznie na każdym starcie walki?** Rekomendacja: tak, z przełącznikiem „bez VS” na walkę i przyciskiem ręcznej powtórki. Powód: przełącznik wystarcza na drobne walki, a tryb „pytaj” przychodziłby i tak już po starcie rundy.
3. **P3. VS zamiast banera startu plus-ultry czy przed nim?** Rekomendacja: zamiast; baner rund działa jak dotąd. Powód: oba mówią „walka się zaczyna”, a baner po VS to kolejne ok. 3 s tej samej informacji.
4. **P4. Czy walka (dane, tury) ma czekać na koniec VS?** Rekomendacja: nie; czekają tylko „TWOJA TURA” i kamera. Powód: czekanie wymaga drugiego owinięcia startu walki, które plus-ultra już owija.
5. **P5. Czy restart walki (Tactics: stop i start) gra VS ponownie?** Rekomendacja: nie, MG może puścić go przyciskiem. Powód: restart to zwykle poprawka MG, nie nowa scena.
6. **P6. Gdzie stoją cywile i neutralni świadkowie?** Rekomendacja: jak plus-ultra (neutralny = przeciwnik), a cywili MG wyłącza przełącznikiem „poza VS” w HUD tokena. Powód: złoczyńcy z książki mają domyślnie dyspozycję neutralną, więc reguła „neutralni nie występują” zgubiłaby ich.
7. **P7. Co VS pokazuje o wrogach, których gracze nie widzą?** (a) wszystkich nie-ukrytych i nie-SECRET, jak pasek plus-ultry; (b) dodatkowo tylko tych, których widzi co najmniej jeden bohater; (c) SECRET jako „???”. Rekomendacja: (a). Powód: zgodne z paskiem inicjatywy, który gracze i tak widzą w tej samej chwili.
8. **P8. Czy gracz sam wpisuje hasło i kolor swojej postaci?** Rekomendacja: tak, we własnym małym formularzu; uruchamia intro tylko MG. Powód: hasło to część postaci gracza, a Foundry i tak pozwala mu zmieniać flagi swojego aktora (to zaufanie, nie blokada).
9. **P9. Dźwięk VS i intro.** Rekomendacja: v1 bez dołączonych plików; Ty wybierasz po jednym pliku z Data (puste = cisza). Generowanie lokalne (Stable Audio) tylko za osobną zgodą. Powód: zero pobrań i zero ryzyka licencji.
10. **P10. Czy możemy zmierzyć wyprzedzenie na `foundry.snieg.ovh`?** Rekomendacja: tak, raz, krótko, z jednym kontem testowym w świecie testowym w uzgodnionym terminie; do tego czasu pomiar lokalny z symulacją. Powód: opóźnienie Cloudflare to główna niewiadoma synchronizacji, a to Twój serwer z prawdziwymi danymi.
11. **P11. Napis „VS” czy po polsku?** Rekomendacja: „VS”. Powód: krótkie, czytelne i gatunkowe; „KONTRA” jest dłuższe i słabsze w liternictwie.
12. **P12. Zakres v1 (sekcja 0).** Rekomendacja: auto VS + ręczne intro; reszta („wejście bossa”, automatyczne intro, okno obsady, ślad w czacie, dźwięk na postać, głębia) po pierwszym graniu przy stole. Powód: v1 da się zbudować i przetestować na dwóch klientach, a reszta zależy od tego, jak VS sprawdzi się przy stole.

Zamknięte bez pytania (decyzje techniczne z rozsądnym domyślnym): długość VS (ustawienie, domyślnie 4 s), wyzwania i pojazdy (wyzwanie poza ekranem, pojazd za załogą), głębia (nie w v1), ślad w czacie (poza v1).

---

## 12. Odpowiedź na recenzję

Każde znalezisko sprawdzone w kodzie przed decyzją.

**Blokery**
- B1 (baner pyta za wcześnie): przyjęte. Potwierdzone (`PU/combat/main.mjs:116-124`). Synchroniczne `api.vs.expect()` + hook `start` z terminem, baner startu pomijany (P3); 2.4, 3.4.
- B2 (`api.show` zajęte): przyjęte. Potwierdzone w `buildApi()`. Przestrzenie `api.vs`, `api.intro`, `apiVersion: 2`; 2.4.
- B3.1 (obraz odsłania tożsamość): przyjęte. Reguła przebrania i token przed `actor.img`; 3.6, test fazy 0. Luka w `entryFor()` zapisana w ryzykach.
- B3.2 (rozgrzewka ukrytych): przyjęte z zastrzeżeniem: dane aktora i tak są w kliencie, ale pobranie obrazu to widoczny ślad. Gracz rozgrzewa tylko `seen()`, resztę z payloadu; 2.1.
- B3.3 (UUID w payloadzie): przyjęte. Zamknięta lista pól i `sanitizePayload`; 2.1, faza 0.

**Ważne**
- W1 (parallax nie staje): przyjęte. Potwierdzone (`depth-aigen.mjs:137-142`). `pause()` głębi, test licznika `draw()`, poprawiony opis kontekstów WebGL; 2.3, faza 1.
- W2 (`L.impact` zakryje VS): przyjęte. Ograniczenia klatki uderzenia w 3.5 pkt 3.
- W3 (kopia `allySide` się rozjedzie): przyjęte. `api.sides.sideOf` w plus-ultrze, zapas w TH; poprawiony opis `superhero` (FRIENDLY w prototypie); 1, 3.3, 3.4.
- W4 (pisarz kontra scena klienta): przyjęte. `sceneId` w stanie, filtr u klienta, test „inna scena”; 2.1, 3.1.
- W5 (granica uprawnień, której nie ma): przyjęte. Nazwane jako zaufanie, dźwięk tylko z ustawienia MG, własne małe okno zamiast niezbudowanego okna grafiki; 4.3, P8.
- W6 (pamięć i kolejka w pamięci pisarza): przyjęte. `playedAt` we fladze walki, `at = max(...)`, restart jako P5.
- W7 (limit 8 s za krótki): przyjęte. Bez sekwencji w v1, czekanie z `endsInMs` i bezpiecznik 15 s; 3.4.
- W8 (niemierzalne DoD): przyjęte. Zegar nagrania, percentyl `lead`, progi px i ms, sieć gracza; sekcja 7. Pomiar dopasowany do limitu dwóch klientów.
- W9 (faza 0 za duża): przyjęte. Piętra i oś czasu przeniesione do fazy 2; sprzeczność „gracze zawsze gwiazdami” usunięta (piętra = projekt, twardy wymóg „+N”).
- W10 (zakres v1): przyjęte z jednym wyjątkiem. „`token.hidden` zastępuje okno obsady” odrzucone: chowa token także z mapy, więc v1 dostaje mały przełącznik „poza VS” w HUD (potrzebny też do P6).
- W11 (wildcardy, wideo, 1536 px): przyjęte. Filtr jak `pictureOf`, bitmapy ≤ 1536 px i obrys wypiekany w rozgrzewce; 2.1, ryzyka.
- W12 (wzrok tokenów, SECRET, `combatant.name`): przyjęte. SECRET poza ekranem, nazwa z `combatant.name`, wybór dla wzroku jako P7.

**Drobne**
- 1 (`Titles` z systemu): przyjęte, sprawdzenie glifów w fazie 2.
- 2 (Tactics da się zamknąć): przyjęte, zweryfikowane w kodzie; zapasowy hak `combatStart` usunięty; test na żywo zostaje.
- 3 (dwie błędne etykiety): przyjęte, usunięte opisy `seat-share` i deduplikacji.
- 4 (rdzeń potwierdzony): przyjęte, przeniesione do zweryfikowanych.
- 5 (LETR w dwóch modułach): przyjęte, poprawiony wiersz ryzyka.
- 6 (przerwa techniczna po ustawieniu): przyjęte; 2.1.
- 7 (podwójny dźwięk startu): przyjęte; domyślnie pusty dźwięk VS i podpowiedź; dodane echo przez Discord.
- 8 (`show.css` się nie załaduje): przyjęte; `@import` w `module.css`.
- 9 (autoodtwarzanie): przyjęte; 2.3 i scenariusz 5.
- 10 (pisarz na innym urządzeniu): przyjęte; komunikat i `deadlineMs`.
- 11 (który czas w `busyUntil`): przyjęte; zastąpione `busyMs()`.
- 12 (ograniczony ruch w LETR = jedna klatka): przyjęte; 2.3.
- 13 (intro i wejście popiersia naraz): przyjęte; najpierw intro; 4.2.
- 14 (kolejność bez inicjatywy): przyjęte; remis po nazwie; 3.3.

**Ocena pytań**
- P3 (długość), P8 (parallax), P11 (ślad w czacie): przyjęte, zamknięte bez pytania.
- P5 (wyzwania, pojazdy): przyjęte, technicznie przez `sideOf`.
- P6 (kto edytuje): przeformułowane (teraz P8).
- P7 (kiedy intro samo): poza v1, wchodzi do P12.
- P9 (dźwięk): przyjęte z poprawką (tylko ustawienia MG w v1).
- P1, P2, P4, P10: zostają (P1, P2, P4, P11).
- D1–D4: dodane jako P7, P3, P6, P5.
- Nowe: P10 (pomiar na serwerze zdalnym, bo to prawdziwy serwer użytkownika) i P12 (zakres v1).

## Decyzje użytkownika (2026-11-24)
- **P1–P10:** przyjęte rekomendacje, bez zmian.
- **P11 (napis „VS”) i P12 (zakres v1):** bez odpowiedzi. Na razie obowiązują rekomendacje: napis „VS”, a w v1 automatyczny VS i prezentacja postaci odpalana ręcznie.

## Faza 2: stan (2026-11-24, look VS)

- Look `comic-vs` (`scripts/spectacle/look-vs.mjs`, czysta część `vs-layout.mjs` z testami) zastąpił placeholder tylko dla "vs"; intro nadal placeholder.
- Dwa warianty, ustawienie świata `vsNames` (MG, domyślnie włączone): z imionami = dwa panele z postaciami i podpisami; bez imion = paski oczu (pole `art.vsStrip` w fladze grafiki Talking Heads, w payloadzie karta ma `strip`; brak paska = pas wycięty wokół twarzy z obrazu; ikona svg = sylwetka). ×N zostaje jako plakietka, "+N" w rogu strony.
- Mały skład (do 2 na stronę) = pełnoszerokie pasy (bohaterowie nad, wrogowie pod linią starcia); większy = kolumny pasów po obu stronach rozdarcia, do 5 na stronę.
- Opcjonalne `look.prepare(payload, { warm, startPage })`: przy nadejściu pokazu look piecze postacie w wolnych chwilach, przerywa 250 ms przed startem.
- Demo paski: 5 postaci w `Data/moinens-talking-heads/strips/` (Invincible odrzucony przez moderację OpenAI, ma pas zastępczy).
- Niezweryfikowane: pole `vsStrip` ustawione na prawdziwym aktorze (sprawdzone testami jednostkowymi i payloadem ręcznym), 4K, pierwszy (zimny) pokaz na wolnym stanowisku może się spóźnić o długą pierwszą klatkę.

## Pozy do intro: test i otwarte sprawy (2026-11-25)

- Test 2.5 Sunburst, pozy w stylu JoJo, 1024x1536, chroma + wycięcie: Omni-Man i Szara w low/medium/high, razem $0.172 (sync). Batch to połowa ceny: low ~$0.006–0.009, medium ~$0.009–0.011, high ~$0.024–0.027.
- Użytkownik: Omni-Man wyszedł dobrze.
- **Na potem (użytkownik):** Szara ma we wszystkich trzech jakościach trzy nogi. To błąd anatomii modelu, nie jakości. Do rozwiązania później: sprawdzanie anatomii, poprawka promptu albo ponowna generacja.
- Domyślnie pozy: 2.6 Sunburst medium, od razu (2.6 nie ma batcha); decyzja użytkownika 2026-11-25 (najpierw 2.5 medium, potem 2.6 low, ostatecznie 2.6 medium). Kadr: cała postać od głowy do stóp.
- Test promptu (Szara, medium): dopisek o wiernym stroju i anatomii usunął trzecią nogę na 2.5 ($0.023), 2.6 też poprawny ($0.047), ale portret Szarej to biust, więc dół stroju model zgaduje (body / spodnie / kozaki zmieniają się co generację). Dopisek trafia do promptu póz.
- **Plan użytkownika:** później powstanie *character reference sheet* każdej postaci (cała sylwetka). Pozy biorą go jako drugą referencję, gdy istnieje (pole w fladze grafiki); do tego czasu dół stroju u postaci z portretem-biustem pozostaje zgadywany.

- 2026-11-25 decision (user): a renamed (not disguised) enemy keeps its real portrait, eye strip and eye frame in the VS; "przemianowany i tak ma swój token" (the token on the map shows it anyway). Only the name/title/quote/colour are masked. Title plate size in the intro stays as is.
