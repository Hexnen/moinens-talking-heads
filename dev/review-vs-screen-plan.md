# Przegląd adwersarza: plan ekranu VS i przedstawień (2026-11-24)

Przedmiot: `dev/vs-screen-plan.md` (v1) i `dev/research/vs-intro-modules.md`.
Metoda: tylko czytanie kodu (Talking Heads, plus-ultra, LETR w moinen-maps, system `invincible`, rdzeń Foundry 14 w `C:\Program Files\Foundry Virtual Tabletop\resources\app`). Nic nie uruchamiano, więc wnioski o działaniu to lektura kodu, nie test.

Skrót ścieżek: `TH` = `modules/moinens-talking-heads`, `PU` = `modules/invincible-plus-ultra`, `MM` = `modules/moinen-maps`, `SYS` = `systems/invincible`, `CORE` = `resources/app`.

---

## Blokery

### B1. Plus-ultra zapyta o `busyUntil()` za wcześnie: baner startu i tak wyskoczy przed VS
- **Co jest źle.** Plan (3.4) każe banerowi startu plus-ultry zapytać `busyUntil()` i czekać. Ale baner i VS reagują na **to samo** `updateCombat`. Baner plus-ultry odpala się od razu w tym handlerze (`PU/scripts/combat/main.mjs:116-124`, rejestracja `:150`). VS powstaje dopiero wtedy, gdy pisarz policzy plan, zapisze ustawienie świata `show`, a serwer roześle je z powrotem (plan 2.1, 5). W chwili, gdy baner pyta, nikt jeszcze nie wie o pokazie, więc `busyUntil()` zwraca 0 u każdego gracza, a nawet u samego pisarza (kolejność handlerów tego samego hooka jest przypadkowa). Skutek: baner wjeżdża, a 1,2 s później VS go przykrywa. Dokładnie to, czego 3.4 miało uniknąć.
- **Poprawka.** Odpowiedź musi być znana **lokalnie i synchronicznie** w chwili `updateCombat`, bez czekania na zapis. Na przykład `api.vs.expected(combat, changes)`: prawda, gdy to przejście rundy 0 na ≥1, ustawienie świata „VS na starcie” jest włączone, a flaga walki nie wyłącza VS. Każdy klient policzy to sam z danych, które już ma. Plus-ultra wtedy od razu odkłada baner do `now + lead + maks. długość`, a hook `show` z fazą `end` albo `skip` zwalnia go wcześniej. Do tego potrzebny jest hook „VS jednak nie zagra” (błąd pisarza, brak pisarza), żeby baner nie czekał na darmo. Prościej: VS **zastępuje** baner startu (patrz brakujące decyzje, D2).

### B2. `api.show` już istnieje i znaczy „wystaw na scenę”
- **Dowód.** `TH/scripts/module.mjs` `buildApi()`: `show: async (target, opts = {}) => stageOp({ type: "show", ... })`. Plan 2.4 i 3.4 dokłada `api.show.vs()`, `api.show.intro()`, `api.show.stop()`, `api.show.busyUntil()`. To byłyby właściwości funkcji wystawiania. Działałoby to przypadkiem, ale `api.show.stop()` obok `api.hide()` myli. Wywołanie z plus-ultry `api?.show?.busyUntil?.()` wiąże obcy moduł z tym dziwactwem na stałe.
- **Poprawka.** Osobna przestrzeń nazw, np. `api.spectacle` albo `api.vs` + `api.intro`, z polem `apiVersion`. W plus-ultrze sprawdzać `api.apiVersion >= 2`.

### B3. Wycieki tożsamości i ukrytych przez obraz i przez rozgrzewkę
1. **Kolejność obrazów odsłania sekretną tożsamość.** Plan 3.6 i `entryFor()` (`TH/scripts/module.mjs`, `const img = art.cutout || art.base || actor.img || token?.texture?.src`) biorą `actor.img` **przed** teksturą tokena. W grze o sekretnych tożsamościach token to często przebranie, a `actor.img` to prawdziwa twarz. Plan pilnuje nazwy („nazwa tokena, nigdy aktora”), ale obraz ucieka. Plus-ultra robi to odwrotnie: najpierw tekstura tokena (`PU/scripts/combat/bar.mjs:111-115` `pictureOf`).
   - **Poprawka.** W VS: `art.cutout` → `art.base` → **tekstura tokena** → `actor.img`. Do tego zasada, że `art` z aktora bazowego wolno brać tylko wtedy, gdy token nie ma własnego obrazu różnego od prototypu (albo flaga „ten token to przebranie”). Test Node: token z inną teksturą niż aktor nie dostaje `actor.img`.
2. **Rozgrzewka u każdego klienta pobiera grafikę ukrytych.** Plan 2.1: przy `createCombatant` każdy klient „po cichu pobiera ich grafikę”. Combatanci ukryci są w danych walki u graczy, więc przeglądarka gracza pobierze portret ukrytego złoczyńcy. Widać go w zakładce Sieć i w cache. To ten sam wyciek, przed którym broni test 4, tylko inną drogą.
   - **Poprawka.** Gracze rozgrzewają tylko to, co przejdzie ich własny filtr widoczności (ten sam co `seen()` plus-ultry, `bar.mjs:124-129`). Pełną listę rozgrzewa tylko MG. Albo rozgrzewka dopiero z `payload` (już oczyszczonego).
3. **Payload nie może nosić UUID ani ścieżek sekretnych.** Plan mówi „sylwetka i ???” dla SECRET, ale kształt `payload` (2.1) nie zakazuje `actorUuid`, `tokenUuid` ani ścieżki obrazu przy takim wpisie. Ustawienie świata czyta każdy (`CORE/common/documents/setting.mjs`: ograniczony jest tylko zapis, `SETTINGS_MODIFY`).
   - **Poprawka.** Jawna lista pól payloadu: `{ side, tier, name, img, count, color }`, bez UUID. Dla SECRET `name: "???"`, `img: ""`. Test Node na każdy z tych przypadków.

---

## Ważne

### W1. Twierdzenie „parallax stoi, gdy scena schowana” jest nieprawdziwe
- **Dowód.** `TH/scripts/depth-aigen.mjs:137-142`: `frame()` filtruje węzły po `n.entry?.depth && n.el.isConnected`, a nie po widoczności. Schowanie sceny to klasa `is-hidden` (`TH/scripts/stage.mjs:710`). Węzły zostają w DOM, więc pętla rysuje dalej co klatkę, a dodatkowo budzi ją każdy ruch myszy (`depth-aigen.mjs:79`). W walce domyślny widok to miniatury (`state.mjs` `combatView: "thumbs"`), czyli węzły są podłączone.
- **Dodatkowo:** „nie działają naraz dwa płótna WebGL” (2.3) i scenariusz testu 8 („jedno płótno WebGL”) pomijają, że mapa Foundry to też kontekst WebGL. Liczba kontekstów w czasie pokazu to co najmniej 2, i to zawsze.
- **Poprawka.** Dodać jawny przełącznik `depth.pause(true)` (pętla wychodzi, gdy `paused`) wołany na start pokazu. W teście 8 mierzyć „pętla parallaxu nie rysuje” (licznik klatek `draw()`), a nie liczbę kontekstów.

### W2. `L.impact` z `over: "ui"` i rodzajem `heavy`/`crit` zakryje sam VS
- **Dowód.** `MM/scripts/letters/impact/README.md`: klatki pełnego pola (`slam`, `window`, `tear`, `swap`…) rysują **negatyw sceny**, czyli mapy (l. 3-5, 82-96). `over: "ui"` kładzie je **nad każdym oknem** (l. 42), więc nad kompozycją VS. Bez `subject` środkiem jest „środek widoku” (l. 36). Mocne stopnie mają hit-stop, który zatrzymuje ticker płótna. Postacie VS zniknęłyby za negatywem mapy w najważniejszej chwili.
- **Poprawka.** `subject` = element DOM kadru VS (README: „an HTML element… `<img>` also gives the silhouette”) albo `keep` z prostokątem kompozycji, `figures: false`, własne `frames` bez typów zmieniających scenę (`pop`, `lines`, `dots`, `ring`, `cracks`), `hitstop: false`. To decyzja projektu fazy 2, więc wpisać ją jako ograniczenie, a nie jako „`heavy` albo `crit`”.

### W3. Skopiowanie dwóch linijek `allySide` rozjedzie strony z plus-ultrą
- **Dowód.** Plus-ultra ma więcej niż te dwie linijki:
  - przywołańce walczą po stronie przywołującego (`PU/scripts/tactics/system-adapter.mjs:159`, `engine.mjs:52`);
  - pojazd bierze stronę z siedzących w środku (`PU/scripts/combat/bar.mjs` `vehicleDisp`/`aboardSeen`);
  - `owned` liczy się przez `ownersOf()`, a nie `hasPlayerOwner`.
  Przywołaniec NPC z dyspozycją NEUTRAL wyląduje u VS po stronie złoczyńców.
- **Błędny opis w planie.** 3.3 mówi: „Przeciwnicy: … `superhero` bez właściciela”. W systemie nowy aktor `superhero` dostaje w prototypie dyspozycję **FRIENDLY** (`SYS/system/config/actors.mjs:41-46`, nakładane w `SYS/system/documents/actor.mjs:44-56` `_preCreate`). Złoczyńca typu `superhero` zrobiony przez MG bez zmiany dyspozycji stanie więc po stronie bohaterów (tak samo w plus-ultrze, D114 tego nie zmienia). Opis i macierz testów fazy 0 muszą mówić „bez właściciela **i** bez przyjaznego tokena”.
- **Poprawka.** W tej samej małej zmianie w plus-ultrze (3.4) wystawić `api.sideOf(combatant) -> "heroes" | "gm" | null`, czyli jedną regułę z przywołańcami i pojazdami. W walce Tactics brać `team` ze stanu walki. Kopia dwóch linijek zostaje tylko jako zapas bez plus-ultry. Tak sprzężenie to jedna funkcja, a nie dryfująca kopia.

### W4. Jeden pisarz + ustawienie świata gryzie się z regułą „walka sceny, którą ogląda klient”
- **Dowód.** Plan 3.1 bierze `relevant()` z plus-ultry, która jest **per klient** (`PU/scripts/combat/main.mjs` `relevant()`: scena oglądana przez ten klient albo `game.combat`). Ale w planie reaguje **tylko pisarz**, a ustawienie `show` dociera do wszystkich bez względu na scenę.
  - Gdy MG przygotowuje coś na innej scenie i startuje walkę z trackera, pisarz uzna walkę za nieistotną i VS nie zagra nikomu.
  - Gdy gracze są na innej scenie niż walka, VS zagra im cudzą walkę.
- **Poprawka.** Pisarz liczy plan zawsze dla walki, która ma scenę albo jest aktywna. Payload niesie `sceneId`, a każdy klient filtruje sam: gra tylko wtedy, gdy ogląda tę scenę (albo walka nie ma sceny). Test: gracz na innej scenie nie widzi VS.

### W5. Model danych intro obiecuje granicę uprawnień, której Foundry nie ma
- **Dowód.** Flagi nie mają uprawnień na klucz: właściciel aktora może zapisać **każdą** flagę, także `flags.moinens-talking-heads.art`. Kod TH nie ma żadnego strażnika (`grep preUpdateActor` w `TH/scripts`: brak). DoD fazy 4 („gracz … nie może zmienić ścieżek grafiki”) jest więc nie do spełnienia, a co najwyżej do spełnienia w interfejsie. Ponadto `intro.sound`, `intro.auto`, `intro.side` i `intro.mood` leżą w tej samej fladze, którą gracz ma edytować. Gracz może ustawić dowolny plik z Data jako dźwięk, który zagra **u wszystkich**.
- **Brakująca zależność.** Zakładka „Intro w oknie konfiguracji grafiki aktora (propozycja §7.2)” wskazuje okno, którego jeszcze nie ma. W `TH/scripts` jedyne ApplicationV2 to `VoiceConfig` (`voice.mjs:319`), a okno grafiki to faza 3 propozycji. Faza 4 planu VS stoi więc na niezbudowanej fazie innego planu.
- **Poprawka.**
  - Uczciwie nazwać to zaufaniem przy stole, nie zabezpieczeniem, i przepisać DoD na: „formularz gracza nie pokazuje pól grafiki ani dźwięku”.
  - Dźwięk intro zamienić na klucz z listy MG (ustawienie świata), a nie na wolną ścieżkę, więc gracz wybiera tylko z tego, co MG dopuścił.
  - `auto`, `side` i `introducedAt` pisze tylko MG, przez operację pisarza.
  - Wpisać zależność od okna grafiki z propozycji.

### W6. Pamięć „ten sam id nie gra drugi raz” i kolejka żyją w pamięci pisarza
- **Dowód.** `show` to **jedna** wartość (2.1). Kolejka (2.1) i zbiór zagranych `id` nie mają miejsca w danych. Przeładowanie pisarza gubi kolejkę i pamięć zagranych. Kolejny zapis nadpisuje poprzedni pokaz, więc spóźniony klient nie zobaczy tego, który jeszcze trwa. Tactics umie zatrzymać walkę z powrotem do rundy 0 i wystartować ją znowu (`PU/scripts/tactics/store.mjs:93`, `round: 0`). Wtedy przejście 0→1 przychodzi drugi raz.
- **Poprawka.**
  - „Zagrane” jako flaga walki `flags.moinens-talking-heads.vs.playedAt` (zapis MG).
  - Kolejka bez pamięci: nowy pokaz od razu zapisany z `at = max(now + lead, poprzedni.until)`. Klient, który właśnie gra poprzedni, trzyma go lokalnie do końca.
  - Zdecydować i zapisać, czy restart Tactics gra VS ponownie.

### W7. Limit 8 s w plus-ultrze jest krótszy niż sekwencja z planu
- **Dowód.** Intro do 4 s (4.1) + VS do 4,5 s (3.5) + `lead` 1,2 s = ok. 9,7 s, a plus-ultra ma czekać „najwyżej 8 s” (3.4). Baner wjedzie w środek VS.
- **Poprawka.** Limit liczony z `until` pokazu plus margines, z górnym bezpiecznikiem ok. 15 s. Albo bez `seq` w v1 (patrz W10).

### W8. Definicje ukończenia częściowo niemierzalne albo mierzone tym samym zegarem
- **„Start różni się ≤ 50 ms według śladu czasów”** (faza 1): ślad zapisuje każde miejsce swoim zegarem, czyli tym samym, który się synchronizuje. Błąd zegara jest w nim niewidoczny. LETR mierzył to na zegarze filmu: nagranie obu miejsc na jednym ekranie (`MM/scripts/letters/impact/README.md` ok. l. 227-235).
  - **Poprawka:** dwie przeglądarki na jednym komputerze, jedno nagranie 60 fps, różnica w klatkach ≤ 3.
- **„Zmierzony `lead` na serwerze zdalnym”:** bez progu. Dopisać: `lead` ≥ 95. percentyl (zapis + rozesłanie + dekodowanie) z 20 prób.
- **„1366×768 czytelne”:** dopisać liczbę, np. wysokość wersalików imienia gwiazdy ≥ 18 px, a „+N” ≥ 14 px.
- **„Bez klatek ≥ 33 ms”:** dopisać warunki (mapa z pogodą i światłem, DPR 1 i 2, 10 przebiegów, zimna i ciepła pamięć podręczna). Narzędzia `moinen-maps/dev` mierzą mapę, a nie nakładkę DOM, więc trzeba wskazać, które narzędzie mierzy klatki pokazu.
- **Faza 3, „ukryty token MG nie istnieje w DOM gracza”:** dopisać „ani w ustawieniu `show`, ani w żądaniach sieci gracza” (B3).

### W9. Faza 0 za duża i częściowo przedwczesna
- `timeline.mjs` (chwile wejścia, zderzenia i wyjścia) to wynik projektu z fazy 2. Pisany przed projektem będzie przepisany.
- `intro-data.mjs` zależy od P6 i od okna grafiki (W5).
- Piętra (3 gwiazdy, 6 w pasku, „+N”, „maleją do 4”) to też decyzje projektu, a nie logika. Do tego jest sprzeczność: „gracze zawsze są gwiazdami” kontra „maks. 4 na stronę”, gdy graczy jest 5 lub więcej.
- **Poprawka.** Faza 0 = `show-state` + część `cast-pure` bez pięter: strony, widoczność, grupowanie, kolejność, czysty payload. Piętra i oś czasu po akceptacji projektu.

### W10. Zakres v1 przerośnięty
Nie są potrzebne do pierwszej wartości:
- tryb „pytaj” (przełącznik na walkę wystarcza, a pytanie w chwili startu i tak przychodzi po starcie rundy);
- okno „Obsada VS” (ukrycie załatwia `token.hidden`, a gwiazdkę może dać przycisk w HUD tokena);
- `seq` boss + VS;
- automatyczne intro „przy pierwszym wystawieniu” i „przy dołączeniu do walki”;
- ślad w czacie;
- szablony domyślne per strona;
- pola `color2`, `mood`, `side`;
- dźwięk per postać.

**Proponowane v1:**
- auto VS z przełącznikiem na walkę i powtórką ręczną;
- ręczne intro (tytuł, hasło, kolor);
- reszta jako faza „później” po pierwszym graniu przy stole.

### W11. Obrazy: wildcardy, wideo i limit 1536 px
- Tekstura tokena bywa wzorcem z `*` albo wideo. Plus-ultra je pomija (`PU/scripts/combat/bar.mjs:111-115`), a plan wstawia `token.texture.src` do `<img>` i `decode()`, co na nich pada.
- „Limit tekstury ≤ 1536 px” (2.3) nie da się wymusić w czystym DOM bez przeskalowania (`createImageBitmap` z `resizeWidth` albo płótno). Plan nie mówi, kto skaluje i kiedy, a to kosztuje przy 15 obrazach.
- Gruby obrys cutoutów przez CSS `filter: drop-shadow` na dużych obrazach z alfą to znany koszt rasteryzacji przy animacji.
- **Poprawka.**
  - Filtr jak w `pictureOf`.
  - Przeskalowanie w rozgrzewce do bitmapy ≤ 1536 px.
  - Obrys wypiekany raz do bitmapy, nie filtrem w ruchu.
  - Dopisać to do ryzyk wydajności.

### W12. Widoczność per gracz: jeden obraz dla stołu nie umie wzroku tokenów
- **Dowód.** Plan filtruje tylko `hidden` i SECRET. Kamera taktyki plus-ultry traktuje „NPC niewidzianego przez jednego bohatera” jako informację ukrytą (`PU/scripts/tactics/check-cam.mjs`, nagłówek, część C). Wróg w ciemności albo za mgłą wojny nie jest `hidden`, a VS pokaże go wszystkim. Do tego SECRET jako „???” zdradza, że ktoś taki jest i ilu ich jest, a pasek inicjatywy plus-ultry pomija takie tokeny całkiem (`bar.mjs:124-129` `seen`: `!td?.isSecret`). Gracz dostanie dwie sprzeczne informacje.
- Ponadto plan ignoruje `combatant.name`, który MG może zmienić w trackerze (np. „Tajemniczy osobnik”). To ta nazwa jest widoczna dla graczy, a plus-ultra jej używa (`bar.mjs:105-110` `nameOf`).
- **Poprawka.** Nazwa: `art.displayName` → `combatant.name` → nazwa tokena. Wybór dla wzroku i SECRET to decyzja użytkownika (D1 niżej). Do czasu decyzji: SECRET poza ekranem, tak jak w pasku plus-ultry.

---

## Drobne

1. **`Titles` to nie Komika.** `Titles` to Special Gothic Condensed One z CSS systemu (`SYS/css/invincible.css`, `@font-face{font-family:Titles;src:url(../fonts/SpecialGothicCondensedOne-Regular.ttf)}`). `PU/styles/fonts.css` definiuje tylko `Comic` (Komika z polskimi glifami). Polskich znaków w `Titles` nikt nie sprawdził, a font zależy od systemu, nie od plus-ultry. Poprawić 1 i 3.5 i sprawdzić glify, renderując „ĄĆĘŁŃÓŚŹŻ”.
2. **Założenie o Tactics da się zamknąć już teraz.**
   - `PU/scripts/tactics/store.mjs:113-116`: runda trafia do walki jednym `combat.update` (`data.round = state.round`). Pierwszy zapis stanu (`:100`) rundy nie zmienia.
   - `combat-class.mjs:108`: `combatStart` jest wołany **po** udanym żądaniu.
   - `UPDATE_OPT = { ipuTactics: true }` (`store.mjs:22`) nie wyłącza `updateCombat`.
   - Pozostaje sprawdzić na żywo, czy start daje `state.round = 1` w jednym kroku (`ops-pure.mjs:179`).
3. **Dwa „[zweryfikowane]” opisane nietrafnie.**
   - `splash/seat-share.mjs` to nie „jeden klient liczy plan”, tylko odwrotnie: każde miejsce zgłasza swoje panele, a wszyscy liczą z sumy.
   - Deduplikacja w `combat/main.mjs` to pamiętana runda + klucz zdarzenia przez 1,5 s, a nie „`id` raz na zawsze”.
   - Wniosek planu jest w porządku, ale etykieta myli.
4. **Rdzeń potwierdzony.** `combatStart` odpala u klikającego, przed zapisem (`CORE/client/documents/combat.mjs:207-214`, `client/hooks.mjs:1211-1218`). `combatTurnChange` odpala u wszystkich po zapisie (`combat.mjs:878-890`). Plan może przenieść to do „zweryfikowane”.
5. **LETR jest też w plus-ultrze** (kopia vendorowana, `globalThis.MoinenLetters` wybiera najnowszą, `MM/scripts/letters/index.mjs:1-24`). Wiersz ryzyka „LETR nieaktywny (moinen-maps wyłączony)” jest nieścisły: brak LETR to dopiero brak **obu** modułów.
6. **Przerwę techniczną da się wykryć po ustawieniu, nie po DOM:** `game.settings.get("moinens-technical-break", "active")` (`modules/moinens-technical-break/scripts/module.mjs:352`), jest też `api` (`:389`). Zdjąć „[założenie]”.
7. **Podwójny dźwięk startu.** Rdzeń gra `startEncounter` u klikającego (`CORE/client/documents/combat.mjs:208, 544-554`, gdy `core.combatTheme` ≠ none), a 1,2 s później gra dźwięk VS. Zdecydować, czy VS go wycisza, czy MG ustawia motyw „brak”.
8. **`styles/show.css` się nie załaduje** bez wpisu w `module.json` (`styles`), a plan (6) mówi, że `module.json` się nie zmienia. Dopisać style do `styles/module.css` albo wstrzyknąć `<link>` z JS.
9. **Autoodtwarzanie.** Przeładowany gracz nie klikał jeszcze strony, więc przeglądarka zablokuje dźwięk VS. To nic groźnego, ale warto o tym wiedzieć w teście 5.
10. **Pisarzem może zostać inne urządzenie MG.** `getDesignatedUser` wybiera według roli, a potem id (`CORE/client/documents/collections/users.mjs:87-97`). Gdy MG ma drugie urządzenie zalogowane jako MG (np. tablet z `gm-console`), które śpi w tle, VS nie zagra, choć pisarz jest „aktywny”. Komunikat błędu powinien to nazwać.
11. **`busyUntil()` zwraca „czas lokalny”,** ale nie wiadomo, który. Ustalić `performance.now()` albo `Date.now()` i nazwać to w API.
12. **Ograniczony ruch w LETR nie wycisza klatek uderzenia,** tylko pokazuje jedną nieruchomą klatkę na chwilę zderzenia (`impact/README.md` l. 364). Opis 2.3 to upraszcza. Projekt musi przewidzieć ten obrazek w wersji statycznej.
13. **Intro przy wystawieniu** chowa scenę popiersi (2.3) w chwili, gdy to samo popiersie wjeżdża. Dwa wejścia jednej postaci naraz. Ustalić kolejność: intro, potem popiersie.
14. **Kolejność w Begin Combat bez rzutów** (`combat.turns` z inicjatywą null) jest przypadkowa, więc „gwiazdy w kolejności inicjatywy” nic nie znaczą. Dodać rozstrzygnięcie remisu (np. postać przypisana graczowi, potem nazwa).

---

## Pytania do użytkownika: ocena

| pytanie | ocena |
|---|---|
| P1 (gdzie mieszka) | Rekomendacja rozsądna, ale tylko z poprawkami B2 (nazwy API) i W3 (`sideOf` z plus-ultry zamiast kopii). |
| P2 (auto na każdym starcie) | Dobra. Tryb „pytaj” wyrzucić (W10). |
| P3 (długość) | To nie decyzja użytkownika, tylko ustawienie z rozsądnym domyślnym. Można zamknąć bez pytania. |
| P4 (czy walka czeka) | Rekomendacja słuszna, ale opis „baner czeka” nie działa bez B1. |
| P5 (wyzwania, pojazdy) | Raczej techniczna. Pojazd z załogą powinien iść za stroną załogi jak w plus-ultrze (W3). |
| P6 (kto edytuje intro) | Rekomendacja obiecuje granicę, której nie ma (W5). Przeformułować: „gracz edytuje tekst i kolor w formularzu; to zaufanie, nie blokada”. |
| P7 (kiedy intro samo) | W porządku, ale całość poza v1 (W10). |
| P8 (parallax) | Decyzja techniczna, nie użytkownika. Rekomendacja „nie w v1” jest dobra. |
| P9 (dźwięk) | Dobra. Dopisać listę dźwięków MG zamiast wolnej ścieżki (W5). |
| P10 („VS” czy „KONTRA”) | Prawdziwa decyzja użytkownika, rekomendacja słuszna. |
| P11 (ślad w czacie) | Zbędne pytanie: domyślnie wyłączone i poza v1. |

### Brakujące decyzje użytkownika
- **D1. Co VS pokazuje o wrogach, których gracze nie widzą** (ciemność, mgła wojny, dyspozycja SECRET)? Do wyboru:
  - (a) tylko nie-`hidden` i nie-SECRET, czyli jak pasek plus-ultry;
  - (b) dodatkowo tylko tych, których widzi co najmniej jeden gracz;
  - (c) „???” dla SECRET.
  - Rekomendacja: (a) w v1.
- **D2. VS zamiast banera startu plus-ultry czy przed nim?** Oba mówią „walka się zaczyna”. Baner po VS to kolejne ok. 3 s (`PU/scripts/combat/banner.mjs:19`, `HOLD.start = 2700`) tej samej informacji. Rekomendacja: gdy VS gra, baner startu się pomija, a baner rund działa normalnie. To usuwa też większość problemu B1.
- **D3. Gdzie stoją cywile i neutralni świadkowie?** Reguła „NEUTRAL = przeciwnik” (3.3) postawi cywili do uratowania po stronie złoczyńców. W Invincible ratowanie cywili jest częste. Do wyboru: osobna kategoria „poza ekranem”, przełącznik MG albo „neutralni nie występują”.
- **D4. Czy restart walki (Tactics: stop i start) gra VS ponownie?** (W6)
