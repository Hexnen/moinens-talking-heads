# Miny i pozy w istniejących narzędziach (research, 2026-11-24)

Cel: zobaczyć, jak inni przechowują i przełączają miny (expressions/emotes) i pozy, jaki mają UI dla MG i graczy, czy czat steruje miną, jak wygląda przejście i synchronizacja, oraz co chwalą i na co narzekają użytkownicy. Wnioski zasilają `dev/expressions-plan.md`.

Metoda i pewność:
- **[K]** = przeczytany kod (wcześniejsza analiza w `dev/research/sec-*.md`, z numerami linii).
- **[S]** = strona pakietu, README albo dokumentacja (WebFetch, 2026-11-24). Kodu nie czytałem, więc mechanizm jest z opisu autora.
- Nic nie było pobierane ani instalowane.

## 1. Moduły Foundry

### Theatre Inserts (theatre) [K: sec-theatre.md]
- **Dane:** flaga aktora `emotes: { [nazwa|customN]: { insert?: ścieżka, label?, image?, settings? } }`, scalana z ~1000 linii domyślnych emotek (`getDefaultEmotes`). Emotka to opcjonalny inny obraz portretu plus „rigging” (nakładki: łzy, pot, bąbelki) animowany przez własny DSL tweenów.
- **UI:** menu emotek pod polem czatu, podgląd w tooltipie (osobna aplikacja PIXI 140×140).
- **Czat:** emotka jest stanem insertu i jedzie z wiadomością; ostatnia emotka zapisywana w aktorze dopiero przy zejściu ze sceny.
- **Przejście:** podmiana tekstury, bez przenikania.
- **Skargi (issues na GitHubie, tytuły):**
  - #124 zdjęcie i ponowne wystawienie aktora z aktywną emotką psuje stan;
  - #59 miny nie zapisują się w PF1;
  - #125 i PR #131 podgląd emotki w tooltipie nie działa albo jest źle ustawiony;
  - PR #138 Polyglot psuł emotki.
  - Morał: stan miny przy wejściu i zejściu ze sceny oraz integracje z innymi modułami czatu to typowe źródło błędów.

### Ginzzzu's Portraits & NPC Dock [K: sec-ginzzzu.md]
- **Dane:** flaga `portraitEmotion` (klucz albo `custom_<idx>`) i tablica `customEmotions [{emoji, name, imagePath, animation, colorIntensity, heightMultiplier, verticalOffsetPercent}]`. Standardowe emocje to tylko filtry koloru i ruch CSS bez osobnego obrazu. Własna emocja może mieć własny obraz i mnożnik wysokości.
- **UI:**
  - pasek emocji przy portrecie, widoczny dla `gm|all|none`;
  - menu katalogu aktorów „zmień emocję”;
  - API `changePortraitEmotion`.
- **Przejście:** dekodowanie nowego obrazu, a potem nakładka-rodzeństwo. Stary obraz znika w połowie czasu z lekkim przesunięciem (−6 px, skala 1.03), nowy wchodzi z +6 px i skalą 0.985. Czas `emotionImageTransitionMs` 320 ms. Nowsze przejście unieważnia starsze przez token.
- **Przeładowanie:** `new Image()` + `decode()`, z ponowieniem bez CORS przy błędzie (issue #53).
- **Synchronizacja:** przez `updateActor`, bo emocja siedzi w fladze aktora.
- **Problemy:**
  - filtry emocji z `!important` zjadają cień, ton sceny i fokus;
  - `validateEmotion` gubi `heightMultiplier`;
  - wydajność: animowane `@property` liczą się na głównym wątku (issue #51).

### Game Faces [K: sec-others.md]
- **Dane:** lista nazwanych min (etykieta + obraz) w fladze aktora.
- **UI:** właściciel klika obrazek w pasku albo w oknie DialogV2. MG zmienia minę aktorów zaznaczonych tokenów. Komenda czatu `/gf <etykieta>`.
- **Morał:** najtańsze „API emocji”: nazwana lista na aktorze plus komenda czatu.

### ViNo (Visual Novel) [K: sec-others.md]
- **Dane:** flaga aktora `emotes.<mood>.{image, font, name}` i flaga wiadomości `vino.mood`. Domyślne nastroje świata: `[mad, sad, joy, fear]`.
- **Czat:** komenda `/vino <mood>`, a mina jedzie we fladze wiadomości.
- **Synchronizacja:** nic jawnego. Każdy klient reaguje na `createChatMessage`, więc wiadomość jest kanałem synchronizacji. Lista emotek pożyczona z Theatre.
- **Morał:** mina w fladze wiadomości daje odtworzenie historii i spójność dla spóźnionych.

### Cast & Scene [K: sec-castscene.md]
- „Warianty” to osobne obrazy i to one są całym systemem emocji. Nie ma filtrów ani ruchu.

### EmotiveHUD (buster-bronco/emotive-hud, v12–14) [S]
- **Dane:** wszystkie portrety postaci w jednym folderze. Upload bez wskazania folderu trafia do `/emotive-hud-portraits/<nazwa aktora>/`, a plik o tej samej nazwie jest nadpisywany.
- **UI:** gracz zmienia minę swojej postaci prawym klikiem na portrecie; jest „Reset to Default”. MG konfiguruje HUD.
- **Czat:** `/say` i `/do` dołączają do wiadomości bieżącą minę.
- **Synchronizacja:** przez WebSocket. To zmiana tylko wyświetlania, portret na karcie aktora się nie zmienia.
- **Inne:**
  - README zaleca spójne wymiary obrazów;
  - limit 15 aktorów;
  - moduł jest w trakcie migracji do ApplicationV2.

### Exalted Scenes (Wand & Widgets, płatny, v13–14) [S]
- **Dane:**
  - import całego folderu min jako postaci („character from a folder of emotion portraits”);
  - „looks” grupują miny i pozy dla różnych strojów czy zbroi;
  - etykiety plus wyszukiwarka póz.
- **UI:**
  - MG ma „Directing Desk”: sceny | obsada | sterowanie;
  - gracze mają własny panel, a MG decyduje, co każdy gracz może zmieniać;
  - prywatny podgląd, a potem „Play” dla stołu.
- Przejścia między minami nie są opisane.

### Sephral's Vista Portrait Switcher (v14) [S]
- **Dane:** galeria portretów na postać, z nazwami, kolejnością i **własną wysokością każdego portretu**. Import z folderu i automatyczne podpowiedzi.
- **UI:**
  - MG zmienia minę przyciskiem w HUD tokena;
  - galeria zostaje otwarta, żeby szybko przełączać kolejne;
  - gracze przełączają tylko swoich bohaterów.
- **Przejścia:** fade, swirl, morph, hologram i inne.
- **Zachowanie:** postać pamięta wybraną minę, a nowe tokeny startują z nią.

### Shifting Faces (v14) [S]
- **Dane:** ścieżki z wildcardami (`art/portraits/warrior-portrait*.jpg`). Pary token↔portret łączone po końcowym numerze pliku. Każda para ma stałe Pair ID, które przeżywa zmianę ścieżki.
- **UI:** przycisk w HUD tokena (widoczny, gdy są co najmniej 2 obrazy), galeria z wyszukiwarką i „losowy”.
- **API:** `switchPair(target, pairId)`, `getPairs`.
- **Zasady:** token niezlinkowany ma własny portret, a przy zlinkowanych wygrywa ostatnia zmiana.

### Actor Image Gallery, Token Variant Art [S, tylko lista wyników]
- Wiele wyglądów aktora i szybkie przełączanie portretu, tokena albo obu. To zmiana dokumentu, nie warstwa sceny.

## 2. Spoza Foundry

### SillyTavern: Character Expressions [S: docs.sillytavern.app/extensions/expression-images]
- **Pliki:** `characters/<nazwa>/<mina>.png`. Kilka sprite'ów na minę przez sufiks (`joy-1.png`, `joy.expressive.png`) i losowy wybór z opcją „nie powtarzaj”.
- **Zestaw sprite'ów:** dobierany po **nazwie wyświetlanej**, więc postaci o tej samej nazwie dzielą sprite'y (znana pułapka). Do tego override folderu i `/costume <folder>`, co działa jak stroje i pozy.
- **Klasyfikacja po każdej odpowiedzi:**
  - lokalny model sentymentu (distilbert go-emotions, 28 etykiet, ~100 MB);
  - albo LLM z głównego API, w wariancie „Limited Context” (ostatnia wiadomość + instrukcja) lub „Full Context”;
  - przy streamingu co jakiś czas.
- **Ograniczenia:**
  - klasyfikator zwraca jedną najbardziej prawdopodobną etykietę;
  - własne miny działają automatycznie tylko z klasyfikatorem LLM;
  - brak obrazu dla etykiety daje fallback (wybrana mina, nic albo emoji).
- **Ręcznie:** klik w sprite albo `/expression-set <nazwa>`.

### Ren'Py: layeredimage [S: renpy.org/doc/html/layeredimage.html]
- Atrybuty w grupach wzajemnie wykluczających się (np. `face`, `outfit`, `pose`). `show eileen happy` zmienia tylko grupę, do której należy `happy`, a reszta zostaje.
- Atrybut `default` w grupie, automatyczne nazwy plików `<obraz>_<grupa>_<atrybut>.png`.
- **Morał:** mina i poza to dwie niezależne osie. Zmiana miny nie rusza pozy i odwrotnie.

### Roleplay (aplikacja użytkownika) [K: roleplay-expressions/FINDINGS.md i kod]
- **Generowanie:**
  - kotwica z referencji;
  - miny to edycje WYŁĄCZNIE kotwicy (nigdy łańcuchem);
  - tło chroma bez kadrowania, więc wymiana jest 1:1;
  - zachowywany jest surowy plik z tłem klucza (`rawImage`) jako referencja dla dalszych edycji;
  - rodowód `anchorImage`.
- **Wybór miny:** LLM „malarz” wybiera `use_face` po wiadomości (jedna akcja na postać na przebieg). Po błędzie generacji zostaje poprzednia mina.
- **Wyświetlanie:** FadePortrait przenika miny: stary obraz zostaje pod spodem, nowy wjeżdża z opacity 0→1 i po końcu przejścia przechodzi na spód. Powrót do starego źródła w trakcie przejścia anuluje warstwę górną.

## 3. Co bierzemy do planu (i skąd)

| Wniosek | Źródło | W planie |
|---|---|---|
| Nazwana lista min na aktorze (klucz, etykieta, obraz) to najprostszy, sprawdzony model | Game Faces, ViNo, Theatre, Ginzzzu | §3 model danych, `art.expressions` |
| Mina i poza to niezależne osie; zmiana miny nie rusza pozy | Ren'Py layeredimage, Exalted Scenes „looks” | §3: `art.poses[p].expressions[e]`, pozy w fazie 5 |
| Stały identyfikator miny przeżywa podmianę pliku (regeneracja = nowy plik, ten sam klucz) | Shifting Faces Pair ID | §3 `key` + `rev` |
| Nie dobieramy zestawu po nazwie (pułapka SillyTavern), tylko po aktorze bazowym | SillyTavern | §3 |
| Przejście: dekoduj najpierw, potem przenikanie nakładką; nowsze przejście anuluje starsze; powrót w trakcie anuluje | Ginzzzu, FadePortrait | §6 |
| Bez przesunięcia i skali przy zmianie miny (Ginzzzu ±6 px) | nasz wymóg 1:1 | §6: najwyżej opcjonalne „kiwnięcie” w osobnej warstwie |
| Mina musi przeżyć zejście i powrót na scenę (Theatre #124) i spóźnionego gracza | Theatre, ViNo | §3, §6, testy |
| Filtry emocji nie mogą zjadać fokusu i cieni (Ginzzzu `!important`) | Ginzzzu | §6: tylko obraz, bez filtrów CSS |
| Szybki wybór: galeria zostaje otwarta, miniatury | Vista | §5 picker |
| Gracz może zmieniać tylko swoją postać, MG decyduje | EmotiveHUD, Vista, Exalted | §5, pytanie Q3 |
| Komenda czatu i znacznik w wiadomości (deterministycznie, za darmo) | Game Faces `/gf`, ViNo `/vino`, SillyTavern `/expression-set` | §5 czat, poziom 1 |
| LLM „limited context”: ostatnia wiadomość + lista dostępnych min, jedna etykieta, fallback = bez zmiany | SillyTavern, roleplay painter | §5 czat, poziom 2 |
| Własne etykiety działają automatycznie tylko przez LLM, nie przez klasyfikator sentymentu | SillyTavern | §5: bez lokalnego klasyfikatora |
| Własna wysokość na portret | Vista, Ginzzzu `heightMultiplier` | nie dla min (1:1); potrzebne dopiero dla póz |
| Import folderu min | Exalted, EmotiveHUD | §5 faza 1: „wczytaj folder” po nazwach plików |
| Miny generowane z kotwicy, bez łańcucha, tło klucza, surowy plik, rodowód | roleplay | §4 |

## Źródła
- [Theatre Inserts: issues „emote”](https://github.com/League-of-Foundry-Developers/fvtt-module-theatre/issues?q=emote)
- [EmotiveHUD: pakiet](https://foundryvtt.com/packages/emotive-hud), [GitHub](https://github.com/buster-bronco/emotive-hud)
- [Exalted Scenes](https://foundryvtt.com/packages/exalted-scenes)
- [Sephral's Vista Portrait Switcher](https://foundryvtt.com/packages/sephrals-vista-portrait-switcher)
- [Shifting Faces](https://foundryvtt.com/packages/shifting-faces)
- [Game Faces](https://foundryvtt.com/packages/game-faces), [Actor Image Gallery](https://foundryvtt.com/packages/actor-image-gallery), [Token Variant Art](https://foundryvtt.com/packages/token-variants)
- [SillyTavern: Character Expressions](https://docs.sillytavern.app/extensions/expression-images/)
- [Ren'Py: Layered Images](https://www.renpy.org/doc/html/layeredimage.html)
- Wcześniejsza analiza kodu: `dev/research/sec-theatre.md`, `sec-ginzzzu.md`, `sec-castscene.md`, `sec-others.md`.
