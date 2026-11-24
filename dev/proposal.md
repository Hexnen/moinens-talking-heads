# Moinen's Talking Heads: propozycja architektury (v1, 2026-11-24)

Cel: portrety postaci jako wycięte popiersia ("theater of the mind"), pokazywane w rzędzie na dole ekranu, w stylu visual novel, zsynchronizowane dla wszystkich graczy.

Źródła:
- `dev/research/` to analiza kodu siedmiu modułów.
- `dev/cutout-test/` to test BiRefNet.
- `dev/review-architecture.md`, `review-depth-cutout.md` i `review-ux.md` to uwagi trzech adwersarzy do v0. Ta wersja je uwzględnia, a odwołania typu [A1], [D-A2] czy [UX-B3] wskazują konkretną uwagę.

## 1. Zakres
**v1:**
- Płaskie popiersia z cutoutem.
- Wystawianie postaci, kolejność, fokus mówiącego z czatu, „pisze…”, emocje (podmiana obrazka).
- Tryb walki, ukrycie lokalne, API.

**v2:** głębia i parallax (sekcja 6). Wymaga przebudowy renderera w ai-gen, więc nie blokuje v1 [UX: over-engineered].

**Później:** dymek z tekstem, lip-sync, widok dla OBS.

## 2. Tożsamość i dane
1. **Wpis na scenie to obsada, nie aktor** [UX-B3, A5]:
   - `entry = { id, actorUuid (bazowy), tokenUuid?, name, img, emotion, flip, scale, offsetY }`.
   - `name` i `img` to kopia z chwili wystawienia. Gracz nie musi mieć prawa do odczytu aktora, a tożsamość może być sekretna: domyślnie pokazujemy nazwę tokena, nie aktora, i MG może ją nadpisać [UX names].
   - Pięciu strażników z jednego aktora to pięć wpisów: każdy ma swój `tokenUuid` i nazwę tokena.
2. **Stan sceny** to ustawienie świata `stage = { v, order: entryId[], entries, pin: entryId|null }`, `config:false`, `onChange` przerysowuje.
3. **Jeden zapisujący** [A1, A4]:
   - Zapisuje „pisarz”: pierwszy aktywny użytkownik, który może zmieniać ustawienia świata (`game.users.activeGM` z kontrolą uprawnienia).
   - Pisarz trzyma stan w pamięci i obsługuje kolejkę operacji, które są zawsze absolutne („ustaw X”), nigdy przełączniki. Każda operacja to jeden zapis.
   - Inni MG i gracze nie piszą sami, tylko wysyłają operacje do pisarza.
   - Bez pisarza online akcje dają czytelny błąd zamiast cicho znikać.
4. **Żądania** idą przez v14 user queries (`CONFIG.queries["moinens-talking-heads.op"]` + `activeGM.query()`) [A2]:
   - nadawcę ustala serwer, a wołający dostaje wynik albo błąd;
   - pisarz sprawdza uprawnienia: właściciel aktora albo tokena oraz ustawienie świata `playerControl: none|own|request`;
   - socket (`"socket": true` w module.json) zostaje tylko do „pisze…”, a nadawcę bierzemy z argumentu handlera, nigdy z treści pakietu.
5. **Grafika aktora** w fladze `flags.moinens-talking-heads.art` aktora bazowego:
   - `{ base, cutout, emotions:[{key,label,img}], heightMul, offsetY, flip, displayName? }`.
   - Ścieżki rozwiązuje i zapisuje MG, więc gracze nie przeszukują dysku i nie ma zgadywania po nazwie pliku [A6, D-cutout].
   - Etykiety emocji są escapowane [A7].
   - Obrazki od graczy przyjmujemy tylko ze ścieżek w Data, bez zewnętrznych URL-i [A7].
6. **Zmiana sceny:** aktywacja nowej sceny czyści obsadę (decyzja 2026-11-24). Paleta obsady (sekcja 8) pozwala szybko ją odtworzyć.
7. **Wystawia tylko MG** (decyzja 2026-11-24). Gracze nie wysyłają operacji na scenie, więc `playerControl` i prośby graczy wypadają z v1. Zostaje tylko lokalne „ukryj u mnie”.

## 3. Mówiący (fokus): liczy każdy klient sam, bez zapisów
Zamiast zapisów do `stage` [A3, UX-B1, UX-B2]:
- **Filtr wiadomości** (testowany w Node):
  - fokus dają tylko publiczne wiadomości IC i emote;
  - bez szeptów, bez blind/self/gmroll, bez rzutów;
  - bez kart systemu i plus-ultry (obrażenia, chargen, kostki taktyki);
  - komendy OOC i `/w` są pomijane.
- **Kto mówi:** najpierw `speaker.token`, potem `speaker.actor`. Linia bez aktora (narrator MG) gasi fokus [UX narrator].
- **Każdy klient** wylicza fokus z czatu, który sam widzi. Szept nigdy nie wycieka, bo nie trafia do czatu tych, którzy go nie dostali.
- **Spóźniony gracz** bierze ostatnią kwalifikującą się wiadomość z logu.
- **Minimalny czas fokusu** 1,5 s chroni przed migotaniem. Fokus gaśnie lokalnie po N s (domyślnie 20 s, 0 = trzymaj).
- **Pin od MG** (środkowy klik albo pasek nad popiersiem) jest trwały w `stage.pin` i ma pierwszeństwo nad czatem.
- **„Mów jako”:** klik na popiersie (MG/właściciel) ustawia jawny wybór mówiącego. Nie zgadujemy z zaznaczonego tokena (błąd Theatre #200/#110).
- **Głos z Discorda** daje fokus automatycznie (sekcja 3a). Kolejność pierwszeństwa: pin MG > głos > czat.

## 3a. Discord: kto mówi na kanale głosowym (decyzja 2026-11-24: własny bot)
- **Bot `tools/discord-voice/`** (Node, discord.js + @discordjs/voice z obsługą szyfrowania DAVE):
  - działa na PC MG i wchodzi na wskazany kanał głosowy wyciszony (self-mute);
  - nasłuchuje zdarzeń „zaczął/skończył mówić” per użytkownik Discorda;
  - nie nagrywa i nie zapisuje dźwięku: pakiety audio są odrzucane, liczy się tylko ich obecność.
- **Token bota** siedzi w lokalnym `.env` (gitignore), nigdy w ustawieniach Foundry. Aplikację bota zakładasz sam w Discord Developer Portal.
- **Przekaz do Foundry:**
  - bot wystawia WebSocket na `ws://127.0.0.1:<port>` ze wspólnym sekretem;
  - łączy się z nim tylko przeglądarka MG-pisarza;
  - MG rozsyła stan socketem Foundry `voice {userId, on}` (zdarzenie chwilowe, throttle);
  - gracze nic nie instalują.
  - Do sprawdzenia na żywo: połączenie strony https (foundry.snieg.ovh) z `ws://127.0.0.1` w Chrome (localhost jest wyjątkiem od mixed content, ale Private Network Access może wymagać nagłówków).
- **Mapowanie:**
  - ustawienie świata `discordUsers = { discordUserId: foundryUserId }`, ustawiane przez MG w oknie z listą osób na kanale;
  - gracz → jego przypisana postać (`user.character`), o ile jest na scenie;
  - MG → popiersie z „mów jako” (aktualnie grany NPC), a bez wyboru: narrator, czyli bez fokusu.
- **Wygląd:**
  - mówiący dostaje podświetlenie i delikatny puls;
  - kilka osób naraz to kilka podświetleń;
  - podtrzymanie 300 ms po ciszy, żeby nie migało.
- **Bez bota** (wyłączony, brak połączenia): działa fokus z czatu i ręczny, a MG widzi stan połączenia na pasku sceny.

## 4. „Pisze…”
- Kropki wysyłamy tylko przy publicznym wpisywaniu, bez komend (`/w`, `/gmr`, `/r` i inne) [UX-B4].
- Dotyczy tylko aktorów na scenie.
- Kropki MG są domyślnie wyłączone.
- Wysyłka max raz na 500 ms, timeout 3 s.
- Nasłuch `input` przez `renderChatInput` z guardem na ten sam element, bo hook odpala się przy każdym przełączeniu zakładki [A hooks].

## 5. Układ, kliki i kolizje
- `#mth-stage` w `#interface` z `position:absolute` (`#interface` to flex) [A8].
- Kliki przechodzą przez obraz na mapę: `pointer-events:auto` mają tylko tabliczka z imieniem i pasek nad popiersiem. Klik w samo popiersie robi test alfy na małej kopii obrazka, a przezroczysty piksel przepuszcza [UX-B5].
- **Bezpieczny prostokąt** [A8, UX-B5]:
  - mierzone elementy: `#scene-controls`, `#sidebar` (po `transitionend`), `#hotbar` albo `#invincible-tactics-dock` z plus-ultry, `#players`, unoszące się pole czatu i powiadomienia;
  - dodatkowo elementy z list dolnego UI, których plus-ultra już używa (`party/main.mjs:208`, `challenges/main.mjs:273`, `splash/stage.mjs:156`);
  - panel kamer jest poza `#interface`, więc nie odejmujemy go podwójnie.
- **Kolejność warstw** względem dolnego UI plus-ultry jest do sprawdzenia na żywo w fazie 1. Plus-ultra celowo trzyma je pod warstwą interfejsu.
- **Rozmiar:**
  - domyślnie 45% bezpiecznej wysokości, ustawienie klienta 30–75%;
  - fit-to-row, a powyżej 6 popierść reszta zwija się do paska miniatur [UX 8 NPC];
  - kotwica dół-środek, ale rząd ma ustawienie: środek / lewo / prawo, bo środek to miejsce akcji dla Hot Pan [UX coverage].
- **Tryb walki** (decyzja 2026-11-24): na starcie walki popiersia zwijają się do miniatur. MG ma na pasku sceny przełącznik miniatury / pełny rozmiar / schowane (stan w `stage.combatView`), a po walce wszystko wraca do normalnego rozmiaru.
- **Lokalne ukrycie:** przycisk „ukryj u mnie” na pasku sceny dla każdego i skrót.
- **Tabliczka z imieniem** stoi nad głową, wysokość z alfa-skanu.
- **Ograniczony ruch:** `prefers-reduced-motion` albo ustawienie klienta wyłącza oddech, skale i przejścia; zostają tylko cięcia [UX a11y].

## 6. Głębia i parallax (v2): wymagania do ai-gen
Obecny `portrait.mjs` nie nadaje się do bezpośredniego `attach` [D-A1..A3, D-major, A9]. Przed v2 ai-gen potrzebuje osobnego renderera sceny:
- **Jedno płótno WebGL** na cały rząd popierść zamiast kopiowania każdego popiersia do 2D. Układ pochodzi z prostokątów DOM.
- **Obraz i mapa niezależnie:** `{ image: cutout, depth: mapa oryginału }`. Mapę próbkujemy po współrzędnych względnych, a proporcje są sprawdzane [D-A3, A6].
- **Tryb cutout:**
  - dziury za krawędzią przezroczyste, z mieszaniem alfy, a nie tylko RGB [D-A2];
  - `<img>` pod spodem ukryty przy aktywnym parallaxie [D-A1];
  - przemieszczenie wygaszane przy dolnej krawędzi kadru, żeby uciętego dołu popiersia nie rozmazywać [D];
  - mapa dociągana maską cutoutu: tło usunięte, normalizacja i fokus tylko na postaci [D].
- **Własny strażnik wydajności i budżet**, niezależny od arkuszy i ich cyklu życia. Limit tekstur (np. ≤ 1536 px) i limit pamięci [D-perf].
- **Mapy z ai-gen dla popierść** liczone z maską ToonOut zamiast lite, czyli zmiana w ai-gen [D].
- **Najpierw benchmark:** 6 popierść, DPR 1 i 2, GTX 1080 i słaby laptop. Bez dobrego wyniku v2 nie wchodzi.
- Talking Heads sprawdza obecność API, a bez niego pokazuje płaskie popiersia.

## 7. Cutout
Test na trzech portretach:
- ToonOut najlepszy, ok. 0,5 s na GPU;
- pełny BiRefNet ONNX prawie równy, 7–18 s na CPU;
- lite odpada (dziura w tułowiu).

Licencje MIT, dataset ToonOut CC-BY 4.0, wpis w ATTRIBUTION.

**Narzędzie żyje w moinens-ai-gen** (decyzja 2026-11-24), jako silnik masek obok głębi. Jedna maska ToonOut służy do cutoutu i do dociągania mapy głębi (zamiast BiRefNet lite). Talking Heads tylko czyta `art.cutout`.
1. **`moinens-ai-gen/tools/cutout.py`** (ToonOut, fallback pełny ONNX):
   - zapisuje lokalnie `<nazwa>_cutout.webp` (bezstratny, z alfą);
   - czyści kolor tła w półprzezroczystych krawędziach (dekontaminacja koloru), bo inaczej zostaje kolorowa obwódka [D];
   - sprawdza, czy wagi załadowały się w całości (0 brakujących kluczy).
   Poza cutoutem zapisuje też `<nazwa>_mask.png`, z którego korzysta głębia w ai-gen.
2. **Wgranie:** okno konfiguracji aktora (w Talking Heads, a docelowo w ai-gen obok „Generuj głębię”) przyjmuje upuszczony plik i wgrywa go przez FilePicker do `moinens-talking-heads/cutouts/`, potem zapisuje ścieżkę we fladze. Działa też z serwerem zdalnym (foundry.snieg.ovh), na który narzędzie nie zapisze bezpośrednio [D].
3. **Obraz już przezroczysty:** poznajemy po udziale przezroczystych pikseli (> 5% pikseli z alfą < 10), a nie po rogach. Rogi zawodzą w obie strony: popiersia mają nieprzezroczyste dolne rogi, a okrągłe tokeny przezroczyste [D].
4. **Nowe portrety:** typ obrazka ai-gen `moinens-talking-heads.bust` z przezroczystym tłem. Dla GPT Image 2.6 przezroczystość jest jeszcze niesprawdzona; 2.5 działa.
5. **Fallback:** karta w ramce z wygaszeniem dołu.

## 8. Wystawianie (szybkość)
- **Paleta obsady:** panel MG z przygotowanymi popiersiami, przypinanymi do sceny albo dziennika. Jeden klik wystawia [UX staging].
- **Przeciągnij i upuść:** aktor z katalogu albo token z mapy na pasek sceny.
- **HUD tokena** (`renderTokenHUD`, HTMLElement) i menu katalogu (`getActorContextOptions`) [A hooks].
- **Skróty**, domyślnie nieprzypisane:
  - wystaw/zdejmij zaznaczone tokeny;
  - wyczyść scenę;
  - fokus następny/poprzedni;
  - ukryj u mnie.
- **Pasek nad popiersiem:** emocja, odbicie, pin, „mów jako”, zdejmij.
- **API:** `show`, `hide`, `clear`, `pin`, `setEmotion`, `getState`. **Hooki:** `mth.stageChanged`, `mth.speaker`.

## 9. Fazy
0. Szkielet i reducer stanu z kolejką pisarza, filtr wiadomości. Testy w Node.
1. Płaska scena: układ, bezpieczny prostokąt, kolizje z plus-ultrą (test na żywo), kliki przez alfę, tryb walki, ukrycie lokalne.
2. Fokus z czatu, „pisze…”, test z Test Gracz 1/2: szept nie może wyciec.
2b. Bot Discord: `tools/discord-voice`, połączenie z przeglądarką MG, mapowanie użytkowników, test na prawdziwym kanale.
3. Cutout: narzędzie w ai-gen (ToonOut, maska dla głębi), wgrywanie, konfiguracja aktora, paleta obsady.
4. Emocje i szlify.
5. (v2) Renderer sceny w ai-gen z benchmarkiem, potem parallax.

## 10. Testy akceptacyjne (z review-ux)
- Szept MG do jednego gracza nie zapala popiersia u pozostałych.
- Rzut w walce nie przeskakuje fokusu.
- Pięciu strażników z jednego aktora wystawionych osobno.
- 1366×768: rząd nie zasłania tokenów w środku ani doku taktyki.
- Gracz bez prawa do aktora widzi nazwę i obrazek.
- Spóźniony gracz widzi ten sam stan i ten sam fokus.

## 11. Decyzje użytkownika (2026-11-24)
1. **Głos:** gramy na Discordzie, więc mówiącego wskazuje własny bot (sekcja 3a).
2. **Zmiana sceny** czyści obsadę.
3. **Wystawia tylko MG.**
4. **Walka:** miniatury, a MG może je powiększyć albo schować całkiem.
5. **Narzędzie cutout** żyje w moinens-ai-gen.
