# Przegląd modułów: ekran VS i przedstawienia postaci (2026-11-24)

Cel: zobaczyć, jak społeczność Foundry robi ekrany „versus” na start walki, splashe bossów i przedstawienia postaci z banerem i hasłem, zanim zaplanujemy własne (`dev/vs-screen-plan.md`).

Metoda: strony pakietów na foundryvtt.com, README na GitHubie, a dla dwóch modułów surowe pliki źródłowe przez raw.githubusercontent.com i API GitHuba. Tylko czytanie: nic nie pobrano, nic nie sklonowano, nic nie zainstalowano. Nic nie było uruchamiane, więc wszystko poniżej to lektura, a nie test.

Oznaczenia: **[kod]** przeczytane w źródle, **[strona]** tylko opis na stronie pakietu lub w README.

## 1. Roll Call (Sayshal, v1.1.0, Foundry 14) — jedyny prawdziwy ekran VS
Źródło: https://github.com/Sayshal/roll-call, pliki `scripts/features/vs-screen.mjs`, `styles/vs.css`, `templates/vs/screen.hbs`, `scripts/utils/combat.mjs`. **[kod]**

- **Wyzwalacz:** hook `combatTurnChange`. Ekran gra, gdy `prior.round === 0 && current.round === 1`, czyli na pierwszej turze pierwszej rundy, a nie na `combatStart`. Każdy klient pokazuje go sam ze swojego hooka.
- **Powtórka:** `VsScreen.replay(combat)` woła hook lokalnie i rozsyła ten sam hook do innych klientów (`#relay.broadcast`). Brak sprawdzenia, czy woła MG.
- **Strony:** `isAlly(c) = c.hasPlayerOwner || dyspozycja === FRIENDLY`, a dyspozycja pochodzi z tokena, potem z prototypu, potem domyślnie NEUTRAL. Wszystko inne (wrogowie, neutralni, sekretni) trafia na prawą stronę.
- **Kolejność:** według `combat.turns`, czyli kolejności inicjatywy w obrębie strony.
- **Grupowanie:** `adapter.groupKey(combatant)`: powtórzony klucz zwiększa licznik „×N” na istniejącym kafelku.
- **Limit:** brak. Kolumna ma `max-height: 80vh; overflow: hidden`, więc nadmiar jest po prostu ucięty.
- **Prywatność:** pokazuje tylko `combatant.visible`, a nazwę, obrazek i inicjatywę maskuje osobno (`canSee(user, c, 'name' | 'initiative')`). Bez obrazka jest „?”.
- **Wygląd:** pełny ekran, siatka trzech kolumn (`1fr auto 1fr`), sojusznicy z lewej, wrogowie z prawej, „VS” 9rem w środku. Kafelki to poziome karty (miniatura 3,25rem, nazwa, ×N, inicjatywa). Tło to przyciemniający radialny gradient.
- **Ruch:** CSS keyframes. Tło wjeżdża przez fade 260 ms. Kafelki wsuwają się z boków po 420 ms z opóźnieniem 160 + 70 ms × indeks. „VS” skaluje się z 2,4 do 1 z overshootem w 520 ms.
- **Czas i pomijanie:** stałe 6500 ms, potem fade 300 ms. Klik w dowolne miejsce zamyka lokalnie. MG nie ma „pomiń dla wszystkich”. Brak dźwięku.
- **Ograniczony ruch:** `prefers-reduced-motion` skraca wszystkie animacje do 1 ms.
- **Sygnały od użytkowników:** w issues nic o ekranie VS (najbliższe #13 i #18 dotyczą doku).

**Co bierzemy:**
- start na przejściu rundy 0 → 1;
- reguła stron „właściciel-gracz albo przyjazny”, u nas zastąpiona regułą plus-ultry;
- kolejność z inicjatywy, grupowanie ×N, maskowanie ukrytych;
- klik = pomiń u mnie.

**Czego nie bierzemy:**
- ucinanie nadmiaru bez informacji (u nas „+N”);
- brak pomijania przez MG;
- brak synchronizacji czasu (każdy klient startuje, kiedy dostanie hook);
- karty-tabelki zamiast postaci, które nie mają tonu komiksu.

## 2. Boss Splash Screen (LostPhoenix / jsavko, v1.2.3, Foundry 10–14)
Źródło: https://github.com/jsavko/boss-splash, `boss-splash.js` **[kod]** i README **[strona]**.

- **Wyzwalacze:** przycisk w HUD tokena, menu katalogu aktorów (`getActorContextOptions`), makro `game.bossSplash.splashBoss(options)`.
- **Synchronizacja:** surowy `game.socket.emit("module.boss-splash", options)` i lokalne wywołanie u nadawcy. Brak wspólnego zegara: każdy startuje, gdy pakiet dojdzie.
- **Uprawnienia:** ustawienie `permissions-emit` porównywane z `game.user.role` jako indeks tablicy. Domyślnie przepuszcza tylko MG. Przy zmianie progu wygląda to na błąd.
- **Dane:** brak flag aktora. Wszystko to opcje wywołania albo ustawienia świata: trzy kolory pasków, kolor i cień fontu, font, rozmiar, komunikat z `{{name}}`, podtekst, czas, opóźnienie, dźwięk, wideo zamiast obrazka.
- **Render:** `Application` (v1) z `popOut:false`, szablon Handlebars, CSS. Dla wideo jest osobny szablon.
- **Czas:** domyślnie 5 s, a `timer:0` znaczy „do zamknięcia”. `close:true` zamyka u wszystkich. Kliknięcie nie zamyka.
- **Dźwięk:** `AudioHelper.play(..., true)` rozsyła dźwięk do wszystkich, a jednocześnie każdy odbiorca odtwarza go sam. Z kodu wygląda to na podwójne odtwarzanie (wniosek, nie test).
- **Zakaz dubli:** gdy splash już trwa, nowy jest odrzucany z ostrzeżeniem.
- **Prośby użytkowników (issues):** #7 „pokaż kilka obrazków” (czyli brak trybu grupowego, który daje ekran VS) i #26 „notatki NPC w drugiej linii” (tekst na postać).

**Co bierzemy:**
- trzy wejścia MG (HUD, menu aktora, makro);
- „zamknij u wszystkich”;
- tekst z podstawieniem nazwy.

**Czego unikamy:**
- dane w opcjach zamiast przy postaci;
- dźwięk wysyłany dwa razy;
- brak wspólnego zegara;
- brak pomijania przez gracza.

## 3. Boss Beat (ArdisFoxx, v1.9.1, v13+, weryfikowany na 14) **[strona]**
Łączy Boss Splash z Boss Bar.
- MG ustawia znacznik na bicie utworu. „Run” gra muzykę z odliczaniem, a na znaczniku jednocześnie odpala splash, odkrywa pasek HP, odkrywa token i robi pan i zoom kamery.
- Zmienia nazwę tokena i aktora na tekst splasha, żeby pasek pasował. To efekt uboczny na danych.
- Przycisk tworzy makro z zapisanym ustawieniem.

**Wniosek:** największa frajda to zgranie z muzyką i odkrycie tokena w tym samym momencie. U nas jeden haczyk dźwięku w momencie zderzenia i opcjonalne odkrycie tokena to pomysł na później. Nigdy nie zmieniamy danych aktora dla efektu.

## 4. Cinematic Cut-ins (GlitchSmith, v3.0.3, v13–14, tylko Patreon) **[strona]**
Najbogatszy, ale zamknięty kod.
- **Wyzwalacze:** użycie przedmiotu, atak, krytyk, słowa kluczowe, stany, a także start walki, start rundy, start i koniec tury oraz koniec walki z filtrem rund.
- **Na aktora:** kilka presetów cut-in (tekst główny i dodatkowy z fontem, rozmiarem, kolorem i przesunięciem; obraz albo wideo z losowymi wariantami; warstwy z trybami mieszania i maskami; audio).
- **„All-Out Attack”:** gracze głosują dołączeniem, potem gra zsynchronizowana pełnoekranowa sekwencja. Opcjonalnie czeka na zakończenie animacji Dice So Nice.
- **Panel MG** „Cinematic Control” z presetami i inspektor wiadomości czatu do budowania wyzwalaczy.

**Wniosek:**
- dane cut-inów przy aktorze z wariantami to dobry model dla przedstawień;
- czekanie na kostki to ten sam problem, który plus-ultra rozwiązuje w `moment.mjs`;
- ogrom ustawień to koszt, którego nie chcemy w v1.

## 5. Herald (esterlinej, v1.3.2, Foundry 14, wzorzec PF2e) **[strona]**
Zapowiedzi aktorów i NPC z animowanym wejściem portretu.
- **Wyzwalacze:** HUD tokena albo katalog aktorów, tylko MG.
- **Szablony:** dwa w ustawieniach (PC oraz NPC i stwory) i nadpisanie na aktora w konfiguracji prototypu tokena. Tekst z `{{ścieżka}}` do pól systemu i wybierak pól.
- **Obraz:** awatar albo tekstura tokena, także wideo. Tło opcjonalne.
- **Ruch:** cztery wejścia (slide, drop, fade i jedno nienazwane), pięć pozycji ekranu.
- **Rozmiar karty** wspólny dla stołu.
- **Karta w czacie:** każda zapowiedź zostawia kartę w logu, a klik w portret powiększa go lokalnie.

**Wniosek:**
- szablon domyślny z nadpisaniem na postać to dobry model danych przedstawienia;
- ślad w czacie przydaje się spóźnionym i jako „kto to był?”;
- tekst z pól systemu tak, ale u nas nigdy z `civilianName` (sekretna tożsamość).

## 6. Introduce Me (p4535992, v0.9.12, Foundry 11–12, porzucony) **[strona]**
- HUD tokena albo makra. „Fanfara” z imieniem i krótkim tekstem smaku na aktora.
- Po przedstawieniu imię pokazuje się po najechaniu na token.
- „Private Preview” pozwala MG zobaczyć efekt bez graczy.

**Wniosek:**
- podgląd prywatny MG to coś, czego brakuje innym;
- przedstawienie może zmieniać stan gry („teraz już znamy imię”). U nas odpowiednikiem jest znacznik „przedstawiony” na postaci.

## 7. Yakuza-fy (WiNG-CoMM, v1.2.1, Foundry 12–13, GPL-3) **[strona]**
- Pełnoekranowe przedstawienie w stylu noir z dziennika: obraz z pierwszej strony, tytuł i dwa podtytuły z nazw stron.
- Wymaga socketlib.
- **Zamykanie:** gracz klika. MG zamyka u wszystkich skrótem Alt+Y albo zgodnie z ustawieniem „Ask/Always/Never close for others”.

**Wniosek:**
- wybór, czy zamknięcie przez MG zamyka u wszystkich, to realna potrzeba;
- dane w dzienniku są wygodne do pisania, ale oderwane od postaci. My trzymamy je przy aktorze.

## 8. Big Moments (Senyi Labs, v0.2.0, v13+, dnd5e/pf2e) **[strona]**
- Splash na naturalne 20 i 1, awans, spadek do 0 HP i powrót. Portret, tytuł, krótki dźwięk.
- Kolejka, gdy kilka zdarzeń przyjdzie naraz.
- Czeka na Dice So Nice. Ukryte i szeptane rzuty nie odpalają splasha.
- **Nie blokuje gry:** autor podkreśla, że można dalej klikać w trakcie.

**Wniosek:**
- nie blokować wejścia;
- kolejka zamiast nakładania;
- szanować prywatność rzutów (plus-ultra robi to już w `seen.mjs`).

## 9. Scene Director (LucasChlz, v1.1.3, v13) **[strona]**
- Animowane sceny otwarcia sesji i walki w dwóch stylach (Rebel, Chronicle) z paletą.
- Scena walki wypełnia lidera, wrogów, drużynę, nazwy, liczbę wrogów i rundy.
- **Ukryci wrogowie nigdy się nie pojawiają.** Bez grafiki jest sylwetka w stylu.
- MG ręcznie wybiera lidera i kolejność drużyny.
- „Boss entrances” są w płatnym dodatku.

**Wniosek:**
- sylwetka zamiast pustego miejsca;
- ręczny wybór lidera i kolejności;
- ukryci nigdy nie trafiają na ekran.

## 10. Pozostałe, krótko
- **Comic Reveal** (Anthonywhitebeard, v1.0.2, Foundry 14) **[strona]:** pełnoekranowy komiks z kadrami, zsynchronizowany. Stan prezentacji przeżywa ponowne połączenie (spóźnieni widzą ten sam kadr). Przewija tylko MG. To ten sam problem spóźnionych co u nas.
- **Genga / anime-agnostic-animations** (ChasarooniZ, v1.3.6) **[strona]:** przejścia w stylu anime („Demon Slayer Transitions”) z dźwiękami, odpalane makrem. README nie opisuje techniki.
- **Combat Ready** (Teshynil, v5.0.2, porzucony na v11) **[strona]:** animacja i dźwięk „twoja tura”, motywy. Ta sama nisza co YOUR TURN w plus-ultrze.
- **Footlights, Cinebars, On Screen Effects, Exalted Scenes** pojawiły się w wynikach wyszukiwania, ale nie zostały przeczytane.

## 11. Wnioski dla planu
1. **Ekran VS istnieje tylko w Roll Call** i jest prosty: tabelki, bez wspólnego zegara i bez grafiki postaci. Pole dla komiksowego, zsynchronizowanego ekranu z wyciętymi postaciami jest wolne.
2. **Start na przejściu rundy 0 → 1 na każdym kliencie** (Roll Call) zgadza się z tym, co plus-ultra ustaliła dla banera (`combat/main.mjs`: `combatStart` odpala tylko u klikającego). Bierzemy to.
3. **Strony:** prosta reguła „gracz albo przyjazny” zawodzi w tym systemie, bo NPC i miniony mają domyślnie dyspozycję NEUTRAL (`systems/invincible/system/config/actors.mjs`). Bierzemy regułę `allySide` z plus-ultry.
4. **Dane postaci** trzymamy przy postaci (Herald, Cut-ins), nie w opcjach wywołania (Boss Splash) ani w dzienniku (Yakuza-fy). Potrzebne są szablon domyślny i nadpisanie.
5. **Sterowanie:**
   - pomijanie lokalne przez gracza (Roll Call, Yakuza-fy);
   - „zamknij u wszystkich” dla MG (Boss Splash, Yakuza-fy);
   - prywatny podgląd MG (Introduce Me);
   - nieblokowanie gry (Big Moments).
6. **Prywatność:** ukryci nigdy nie trafiają na ekran (Scene Director, Roll Call), a bez grafiki jest sylwetka.
7. **Dźwięk** gra lokalnie u każdego w ustalonej chwili, nigdy jednocześnie lokalnie i rozsyłany (błąd Boss Splash).
8. **Nikt nie synchronizuje czasu startu.** My mamy wspólny zegar (plus-ultra `shared-clock.mjs`, LETR `L.clock`) i protokół gotowości z sketch-reveal. To nasza przewaga, którą warto wykorzystać.
9. **Najczęstsza prośba** to wiele postaci naraz (Boss Splash #7). Ekran VS z grupowaniem ją spełnia.

## Źródła
- Roll Call: https://foundryvtt.com/packages/roll-call, https://github.com/Sayshal/roll-call (wiki: https://wiki.3deathsaves.com/roll-call/)
- Boss Splash: https://foundryvtt.com/packages/boss-splash, https://github.com/jsavko/boss-splash
- Boss Beat: https://foundryvtt.com/packages/boss-beat, https://github.com/ArdisFoxx/boss-beat
- Cinematic Cut-ins: https://foundryvtt.com/packages/cinematic-cut-ins
- Herald: https://foundryvtt.com/packages/herald, https://github.com/esterlinej/herald
- Introduce Me: https://foundryvtt.com/packages/introduce-me, https://github.com/p4535992/foundryvtt-introduce-me
- Yakuza-fy: https://foundryvtt.com/packages/yakuza-fy, https://github.com/WiNG-CoMM/yakuza-fy
- Big Moments: https://foundryvtt.com/packages/big-moments
- Scene Director: https://foundryvtt.com/packages/scene-director
- Comic Reveal: https://foundryvtt.com/packages/comic-reveal
- Genga: https://foundryvtt.com/packages/genga, https://github.com/ChasarooniZ/anime-agnostic-animations
- Combat Ready: https://foundryvtt.com/packages/combatready
