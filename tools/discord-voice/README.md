# Bot głosowy Discorda dla Talking Heads

Mały bot, który siedzi na Waszym kanale głosowym i mówi Foundry, **kto teraz mówi**. Popiersie tej osoby dostaje wtedy fokus u wszystkich graczy, tak jak przy pisaniu na czacie.

- Działa na komputerze MG, obok przeglądarki z Foundry.
- Wchodzi na kanał wyciszony (nie ma mikrofonu i nic nie mówi).
- **Nie nagrywa i nic nie zapisuje.** Biblioteka odszyfrowuje pakiety tylko po to, żeby wykryć mowę, a potem je wyrzuca. Bot nigdy nie podpina się pod strumień audio. Do Foundry idzie tylko „osoba X zaczęła / skończyła mówić”.
- Gracze nic nie instalują.
- Z botem łączy się tylko przeglądarka MG-pisarza sceny, po `ws://127.0.0.1` (ten sam komputer). Serwer Foundry za Cloudflare nie bierze w tym udziału.

## Wymagania

- Node.js **22.12 lub nowszy** (sprawdź: `node -v`).
- Uprawnienia na serwerze Discord, żeby zaprosić bota.
- Chrome albo inna przeglądarka oparta na Chromium (patrz „Chrome i dostęp do localhost”).

## 1. Załóż aplikację bota (Discord Developer Portal)

1. Wejdź na https://discord.com/developers/applications i kliknij **New Application**. Nazwa dowolna, np. „Talking Heads”.
2. Zakładka **Bot**:
   - kliknij **Reset Token**, skopiuj token i trzymaj go tylko w pliku `.env` (krok 4). Nikomu go nie pokazuj i nie wpisuj go w Foundry;
   - **Public Bot** możesz wyłączyć, żeby nikt inny go nie zaprosił;
   - **Privileged Gateway Intents** zostaw wyłączone. Bot używa tylko intencji *Guilds* i *Guild Voice States*, a one nie wymagają zgody.
3. Zakładka **OAuth2 → URL Generator**:
   - Scopes: zaznacz `bot`;
   - Bot Permissions: zaznacz **View Channels** i **Connect**. Nic więcej nie jest potrzebne (bot nie mówi, więc bez *Speak*);
   - otwórz wygenerowany link i dodaj bota do swojego serwera.

   Zamiast generatora możesz użyć linku (wstaw ID aplikacji z zakładki **General Information**):
   `https://discord.com/oauth2/authorize?client_id=ID_APLIKACJI&scope=bot&permissions=1049600`
4. Jeśli kanał głosowy ma własne uprawnienia (prywatny kanał), daj botowi albo jego roli **View Channel** i **Connect** na tym kanale.

## 2. Skopiuj ID serwera i kanału (tryb dewelopera)

1. W Discordzie: **Ustawienia użytkownika → Zaawansowane → Tryb dewelopera** (włącz).
2. Prawy klik na ikonę serwera → **Kopiuj ID serwera**. To `GUILD_ID`.
3. Prawy klik na kanał głosowy → **Kopiuj ID kanału**. To `VOICE_CHANNEL_ID`.

ID graczy nie są potrzebne: przypisanie osób robisz potem w oknie w Foundry, gdzie widać ich nazwy.

## 3. Zainstaluj zależności

W tym folderze (`modules/moinens-talking-heads/tools/discord-voice`):

```
npm install
```

Wersje są przypięte w `package.json`:

| Pakiet | Wersja | Po co |
|---|---|---|
| `discord.js` | 14.28.1 | logowanie bota, lista osób na kanale |
| `@discordjs/voice` | 0.19.2 | połączenie głosowe, zdarzenia „mówi / skończył” |
| `@snazzah/davey` | 0.1.12 | szyfrowanie end-to-end DAVE, które Discord wymaga od marca 2026 (gotowy plik dla Windows x64, bez kompilacji) |
| `ws` | 8.22.1 | lokalny WebSocket dla Foundry |

Osobna biblioteka szyfrowania (sodium itp.) nie jest potrzebna, bo Node ma wbudowane `aes-256-gcm`. Biblioteka Opus też nie, bo bot niczego nie dekoduje ani nie odtwarza.

## 4. Plik `.env`

1. Skopiuj `.env.example` jako `.env` (w tym samym folderze).
2. Wygeneruj sekret: `npm run secret` (wypisze losowy ciąg) i wklej go jako `WS_SECRET`.
3. Uzupełnij `DISCORD_TOKEN`, `GUILD_ID`, `VOICE_CHANNEL_ID`. `WS_PORT` zostaw `47321`, chyba że ten port jest zajęty.

`.env` jest w `.gitignore` i nigdy nie trafia do repozytorium.

## 5. Uruchom

- Dwuklik na **`start.cmd`**, albo
- w terminalu: `npm start`.

Bot pisze krótko w konsoli: zalogowanie, kto jest na kanale, wejścia i wyjścia, połączenie Foundry. Zamykasz go Ctrl+C albo zamykając okno. Po zerwaniu połączenia z Discordem wraca sam (ponawia co 2, 4, 8… do 60 s).

## 6. Włącz w Foundry

1. Jako MG: **Ustawienia gry → Konfiguruj ustawienia → Moinen's Talking Heads → Głos z Discorda → Konfiguruj**.
2. Zaznacz **Łącz z botem głosowym**, wpisz port i ten sam **sekret** co `WS_SECRET`, kliknij **Zapisz**. Te trzy ustawienia są zapisane tylko w tej przeglądarce.
3. Chrome zapyta o dostęp do urządzeń w sieci lokalnej (opis niżej). Zezwól.
4. Stan zmieni się na „połączony”, a na liście pojawią się osoby z kanału. Każdej przypisz użytkownika Foundry i zapisz:
   - **gracz** podświetla swoją przypisaną postać (Konfiguracja użytkownika → Postać), o ile jej popiersie jest na scenie;
   - **MG** podświetla popiersie wybrane w „mów jako”, a bez wyboru nic (narrator).

Łączy się tylko przeglądarka **pisarza sceny** (pierwszy aktywny MG). Jeśli grasz z kilkoma MG, bot musi działać na komputerze tego MG, który jest pisarzem.

## Chrome i dostęp do localhost

Foundry jest na `https://` (zdalny serwer), a bot na `ws://127.0.0.1`. Stan na listopad 2026:

- **Mixed content nie blokuje** połączenia: `ws://` do adresu pętli zwrotnej podanego jako IP (`127.0.0.1`) jest wyjątkiem.
- **Local Network Access (LNA):** od Chrome 142 (fetch) i Chrome 147 (WebSockety) strona z publicznego adresu musi dostać zgodę na łączenie z siecią lokalną i z `127.0.0.1`. Przy pierwszej próbie Chrome pokaże pod paskiem adresu pytanie w stylu *„foundry… chce mieć dostęp do innych aplikacji i usług na tym urządzeniu”* (Zezwól / Blokuj). Wybierz **Zezwól**: zgoda zostaje zapamiętana dla tej strony.
- Gdy przez pomyłkę klikniesz **Blokuj**: ikona kłódki (albo ustawień witryny) obok adresu → **Ustawienia witryny** → przy pozycji **Sieć lokalna** / **Sieć pętli zwrotnej** (*Local network* / *Loopback network*) ustaw **Zezwalaj**, potem przeładuj Foundry albo kliknij **Połącz ponownie** w oknie konfiguracji. Moduł sam wykrywa blokadę (uprawnienie `loopback-network`) i pokazuje jedno powiadomienie zamiast ponawiać bez końca.
- Dodatkowe nagłówki po stronie bota nie są potrzebne. Opcja `targetAddressSpace` działa tylko dla `fetch`, nie dla WebSocketów.
- Inne przeglądarki (Firefox, Safari) nie były sprawdzane.

## Bezpieczeństwo

- WebSocket słucha tylko na `127.0.0.1`, więc nikt z sieci się nie połączy.
- Każdy klient musi w ciągu 3 s wysłać poprawny sekret, inaczej zostaje rozłączony. Zły sekret = natychmiastowe rozłączenie. Naraz najwyżej 4 klienty.
- Token Discorda jest tylko w `.env` na Twoim komputerze. W Foundry jest jedynie lokalny sekret.

## Gdy coś nie działa

| Objaw | Co sprawdzić |
|---|---|
| `Błędna konfiguracja .env` | Komunikat wymienia, które pole jest złe (bez pokazywania wartości). |
| `logowanie nieudane` | Token jest zły albo został zresetowany; skopiuj nowy z zakładki Bot. |
| `nie widzę serwera GUILD_ID` | Bot nie jest zaproszony na ten serwer albo ID jest złe. |
| Bot nie wchodzi na kanał w 30 s | Brak uprawnień View Channel / Connect na kanale albo kanał jest pełny. |
| Bot jest na kanale, ale nic się nie świeci | Czy osoba jest przypisana w oknie konfiguracji? Czy gracz ma przypisaną postać i jej popiersie jest na scenie? Bota nie wolno wyciszyć „na serwerze” (server deafen), bo wtedy Discord nie wysyła mu dźwięku. |
| W Foundry „brak połączenia” | Czy bot działa? Czy port i sekret są takie same jak w `.env`? Czy Chrome nie zablokował dostępu (patrz wyżej)? |
| `Port … jest zajęty` | Bot już działa w innym oknie albo inny program używa portu; zmień `WS_PORT` w `.env` i w Foundry. |
| Błąd o bibliotece Opus przy starcie | Nie powinien wystąpić (bot nie dekoduje dźwięku). Gdyby jednak: `npm install opusscript` (po zgodzie na instalację). |

## Dla twórców

- `protocol.mjs` to cała logika bez zależności (konfiguracja, sekret, protokół, heartbeat), testowana przez `node dev/test-voice.mjs` w folderze modułu.
- `bot.mjs` to cienka warstwa Discord + WebSocket.
- Protokół (JSON): klient → bot `auth {secret}`, `pong`; bot → klient `hello {members, discord}`, `members {members}`, `speaking {id, on}`, `state {discord}`, `ping`.
