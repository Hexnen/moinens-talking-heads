# Manual: portrety + miny VN na Nano Banana 2 Lite

Architektura dwustopniowa, dwa modele:
1. **Generator postaci → `gpt-image-2`** (lepszy w spójności twarzy i realizmie). Tworzy *kotwicę* — neutralny portret en face. Całe DNA (styl, kadr, światło, tło) siedzi TU. Krok jednorazowy na postać.
2. **Edycja miny → Nano Banana 2 Lite** (tanio, szybko, batch). Chudy prompt bierze kotwicę i zmienia **wyłącznie ekspresję**. Żadnych opisów kamery/kadru/stylu — kotwica już je niesie, a powtarzanie ich w edycji zaprasza dryf.

Wariant męski/żeński = **wyłącznie to, którą kotwicę dołączysz**. Prompt miny jest bezpłciowy.

---

## CZĘŚĆ A — Generator postaci w `gpt-image-2`

Model chce promptu w stałej kolejności: **zastosowanie → scena/tło → temat → detale → ograniczenia**. Temat dawaj wcześnie (schowany na końcu = model gubi fokus). Styl podawaj jawnie jako medium; parametry lensa działają tu jako klimat, nie fizyka.

Parametry: `model="gpt-image-2"`, `size="1024x1536"` (HD portret), `quality="high"` dla kotwicy (`medium` dla szybszych prób), `n` = ile wariantów naraz. **`input_fidelity` pomiń** — dla tego modelu jest wyłączone. Na przezroczysty sprite: generuj `background="opaque"` i usuń tło osobnym krokiem.

### Opcja 1 — osobny portret (podstawowa kotwica)
```
Character portrait for a visual novel, illustration.
Plain soft neutral studio backdrop, clean even lighting with a soft key from the left.
Subject: {character}, shown from the chest up, front view, eye-level, centered,
looking at the camera, neutral calm expression with a relaxed mouth.
Details: {STYL} art style; clean line, consistent character design;
subtle natural facial asymmetry, lively expressive eyes.
Constraints: keep proportions natural; original character; avoid caricature;
no puffy or bloated face, no plastic airbrushed skin, no flat emotionless eyes;
no text, no watermark, no logo, no extra characters.
```

### Opcja 2 — 3-view character sheet (kotwica wieloujęciowa, zalecana)
Jeden obraz z trzema ujęciami = mocniejsza referencja 3D dla min w Nano.
```
Character design sheet for a visual novel, illustration.
Plain white background. Three views of the SAME character side by side:
front view, three-quarter view, and side profile, consistent across all three.
Subject: {character}, neutral calm expression, chest-up framing, eye-level.
Details: {STYL} art style; clean line, consistent proportions and outfit across views;
subtle natural facial asymmetry, lively expressive eyes.
Constraints: identical character in all three views; original character;
avoid caricature; no puffy or bloated face, no plastic airbrushed skin;
no text, no labels, no watermark, no logo.
```

Przykładowe `{character}`:
- **męski:** `a young man in his early twenties, short tousled dark-brown hair, warm brown eyes, defined jawline, light stubble, wearing a charcoal hoodie`
- **żeński:** `a young woman in her early twenties, shoulder-length wavy auburn hair, green eyes, soft features, wearing a cream knit sweater`

Wynik zapisujesz jako `anchor_m.png` / `anchor_f.png` (lub `sheet_m/f.png`) — to referencja dla wszystkich edycji min w Nano.

> `gpt-image-2` jest mocny w spójności twarzy z referencji — jeśli chcesz dodatkowe kąty tej samej twarzy, użyj `images.edit` z gotową kotwicą i poproś o nowy widok, powtarzając „ta sama postać, nie przeprojektowuj".

---

## CZĘŚĆ B — Edycja miny (chudy prompt)

Ten sam prompt dla obu płci; podmieniasz tylko `{clause}` i dołączaną kotwicę.

```
Using the reference image, change ONLY the facial expression to: {clause}.
Keep the face, identity, hairstyle, outfit, head pose, camera angle, framing,
lighting, background and art style exactly as in the reference — change nothing
except the expression. Keep facial proportions natural and consistent with the
reference; no caricature, no exaggeration.
```

### 66 klauzul min (wspólne dla obu kotwic)
Poziomy: **`_1` lekki → `_2` średni → `_3` mocny**.

#### Bazowy
| ID | Emocja | Poz. | clause |
|---|---|---|---|
| neutral_1 | Neutralna | 1 | `neutral, calm relaxed face, faintly soft eyes` |
| neutral_2 | Neutralna | 2 | `plain neutral, composed, steady even gaze` |
| neutral_3 | Neutralna | 3 | `stony neutral, impassive, cold flat stare` |
| smile_1 | Uśmiech | 1 | `faint gentle smile, barely upturned lips, warm eyes` |
| smile_2 | Uśmiech | 2 | `clear pleasant smile, relaxed happy eyes` |
| smile_3 | Uśmiech | 3 | `broad happy smile, bright eyes, cheeks lifted` |
| laugh_1 | Śmiech | 1 | `light laugh, soft grin, crinkled eyes` |
| laugh_2 | Śmiech | 2 | `open laugh, wide smile, eyes bright and narrowed` |
| laugh_3 | Śmiech | 3 | `bursting into laughter, eyes squeezed shut, head tilted back, wide open mouth` |
| sad_1 | Smutek | 1 | `quietly sad, faint frown, slightly lowered gaze, wistful` |
| sad_2 | Smutek | 2 | `clearly sad, downturned mouth, sorrowful eyes, lowered head` |
| sad_3 | Smutek | 3 | `deeply sad, strong downturned mouth, drooping inner brows, glistening eyes` |
| angry_1 | Złość | 1 | `mildly annoyed, slight frown, narrowed eyes, tense jaw` |
| angry_2 | Złość | 2 | `irritated, furrowed brows, firm scowl, hard eyes` |
| angry_3 | Złość | 3 | `openly angry, deeply furrowed brows, gritted teeth, fierce glare` |
| surprise_1 | Zaskoczenie | 1 | `mildly surprised, slightly raised eyebrows, subtly widened eyes` |
| surprise_2 | Zaskoczenie | 2 | `surprised, raised eyebrows, widened eyes, parted lips` |
| surprise_3 | Zaskoczenie | 3 | `shocked, eyes wide open, eyebrows shot up, mouth open in a gasp` |
| shy_1 | Zawstydzenie | 1 | `faintly embarrassed, light blush, small awkward smile` |
| shy_2 | Zawstydzenie | 2 | `embarrassed, clear blush, shy smile, eyes glancing aside` |
| shy_3 | Zawstydzenie | 3 | `deeply embarrassed, strong blush across cheeks, eyes darting away, flustered` |
| worry_1 | Niepokój | 1 | `slightly uneasy, faint worry, tense brows` |
| worry_2 | Niepokój | 2 | `worried, uneasy frown, furrowed brows, tense look` |
| worry_3 | Niepokój | 3 | `very anxious, deep worried frown, a bead of sweat, restless fearful eyes` |

#### Rozszerzony
| ID | Emocja | Poz. | clause |
|---|---|---|---|
| smug_1 | Smug | 1 | `subtle knowing smirk, faintly half-lidded eyes` |
| smug_2 | Smug | 2 | `confident smirk, half-lidded eyes, slight chin lift` |
| smug_3 | Smug | 3 | `pronounced cocky smirk, half-lidded eyes, chin up, one eyebrow raised` |
| cry_1 | Płacz | 1 | `watery eyes, a single tear, quivering lip` |
| cry_2 | Płacz | 2 | `crying, tears on cheeks, trembling frown, teary eyes` |
| cry_3 | Płacz | 3 | `sobbing, streaming tears, screwed-up crying face, open mouth` |
| fear_1 | Przerażenie | 1 | `uneasy fear, slightly widened eyes, tense` |
| fear_2 | Przerażenie | 2 | `frightened, wide eyes, tight mouth, tense fearful look` |
| fear_3 | Przerażenie | 3 | `terrified, huge wide eyes, mouth agape, pale, cold sweat` |
| disgust_1 | Obrzydzenie | 1 | `mild distaste, slightly wrinkled nose, faint grimace` |
| disgust_2 | Obrzydzenie | 2 | `disgusted, wrinkled nose, curled lip, narrowed eyes` |
| disgust_3 | Obrzydzenie | 3 | `strong disgust, deeply wrinkled nose, curled lip, recoiling` |
| deadpan_1 | Znudzenie | 1 | `mildly unimpressed, faintly half-lidded eyes, flat mouth` |
| deadpan_2 | Znudzenie | 2 | `bored, half-lidded eyes, flat blank expression` |
| deadpan_3 | Znudzenie | 3 | `total deadpan, dead-eyed blank stare, utterly flat` |
| determined_1 | Determinacja | 1 | `quietly resolved, steady focused eyes, slight brow tension` |
| determined_2 | Determinacja | 2 | `determined, focused gaze, set brows, firm mouth` |
| determined_3 | Determinacja | 3 | `fiercely determined, furrowed brows, firm clenched jaw, burning eyes` |
| confused_1 | Dezorientacja | 1 | `mildly puzzled, faint head tilt, one slightly raised brow` |
| confused_2 | Dezorientacja | 2 | `confused, tilted head, knitted brows, slightly parted lips` |
| confused_3 | Dezorientacja | 3 | `very confused, head tilted, both brows knotted, mouth slightly open` |
| sleepy_1 | Senność | 1 | `a little sleepy, faintly heavy eyelids` |
| sleepy_2 | Senność | 2 | `drowsy, half-lidded heavy eyes, relaxed face` |
| sleepy_3 | Senność | 3 | `very drowsy, eyes half-closed and drooping, about to nod off` |

#### Pełny (dating-sim)
| ID | Emocja | Poz. | clause |
|---|---|---|---|
| love_1 | Zakochanie | 1 | `faintly smitten, soft warm gaze, light blush` |
| love_2 | Zakochanie | 2 | `smitten, warm adoring eyes, gentle smile, blush` |
| love_3 | Zakochanie | 3 | `utterly lovestruck, dreamy sparkling eyes, deep blush, blissful smile` |
| panic_1 | Panika | 1 | `rattled, slightly wide eyes, uneasy` |
| panic_2 | Panika | 2 | `alarmed, wide eyes, tense mouth, sweat forming` |
| panic_3 | Panika | 3 | `full panic, wide alarmed eyes, sweating, open mouth, frantic` |
| rage_1 | Wściekłość | 1 | `clearly irritated, hard frown, narrowed eyes` |
| rage_2 | Wściekłość | 2 | `angry, deep scowl, glaring eyes, tight jaw` |
| rage_3 | Wściekłość | 3 | `enraged, wide furious glare, bared gritted teeth, flushed with fury` |
| broken_1 | Załamanie | 1 | `downcast, defeated, dull heavy eyes, weak frown` |
| broken_2 | Załamanie | 2 | `despairing, hollow eyes, deep frown, slumped look` |
| broken_3 | Załamanie | 3 | `utterly devastated, hollow broken stare, streaming tears, crumpled face` |
| pout_1 | Dąsanie | 1 | `faint pout, eyes slightly averted` |
| pout_2 | Dąsanie | 2 | `pouting, puffed lips, averted eyes, mild frown` |
| pout_3 | Dąsanie | 3 | `full sulking pout, puffed cheeks, sharply averted eyes, faint blush` |
| bashful_1 | Nieśmiały uśmiech | 1 | `faint shy smile, eyes slightly lowered` |
| bashful_2 | Nieśmiały uśmiech | 2 | `shy smile, soft blush, gaze lowered` |
| bashful_3 | Nieśmiały uśmiech | 3 | `bashful tender smile, soft blush, gaze cast down, timid` |

---

## Kod

Krok 1 (bazy) idzie przez OpenAI `gpt-image-2` — osobno, nie w batchu Nano. Krok 2 (miny) to batch Nano Lite.

```python
# --- KROK 1: bazy/kotwice w gpt-image-2 (OpenAI) ---
from openai import OpenAI
import base64
client = OpenAI()

STYL = "clean anime illustration, cel-shaded"  # <- Twój styl VN

def base_prompt(character: str) -> str:
    return (
        "Character portrait for a visual novel, illustration. "
        "Plain soft neutral studio backdrop, clean even lighting with a soft key from the left. "
        f"Subject: {character}, shown from the chest up, front view, eye-level, centered, "
        "looking at the camera, neutral calm expression with a relaxed mouth. "
        f"Details: {STYL}; clean line, consistent character design; "
        "subtle natural facial asymmetry, lively expressive eyes. "
        "Constraints: keep proportions natural; original character; avoid caricature; "
        "no puffy or bloated face, no plastic airbrushed skin, no flat emotionless eyes; "
        "no text, no watermark, no logo, no extra characters."
    )

CHARACTERS = {
    "m": "a young man in his early twenties, short tousled dark-brown hair, warm brown eyes, defined jawline, light stubble, wearing a charcoal hoodie",
    "f": "a young woman in her early twenties, shoulder-length wavy auburn hair, green eyes, soft features, wearing a cream knit sweater",
}

for key, character in CHARACTERS.items():
    res = client.images.generate(
        model="gpt-image-2",
        prompt=base_prompt(character),
        size="1024x1536",   # HD portret
        quality="high",     # hero kotwica; "medium" do szybszych prób
        n=1,                # podnieś, by wybrać najlepszy wariant
        # input_fidelity pomijamy — wyłączone dla gpt-image-2
    )
    with open(f"anchor_{key}.png", "wb") as f:
        f.write(base64.b64decode(res.data[0].b64_json))
# -> anchor_m.png / anchor_f.png = referencja dla min

# --- KROK 2: edycje min (batch Nano Banana 2 Lite, 132 = 66 x 2 kotwice) ---
EDIT_PROMPT = (
    "Using the reference image, change ONLY the facial expression to: {clause}. "
    "Keep the face, identity, hairstyle, outfit, head pose, camera angle, framing, "
    "lighting, background and art style exactly as in the reference, change nothing "
    "except the expression. Keep facial proportions natural and consistent with the "
    "reference; no caricature, no exaggeration."
)

ANCHORS = {
    "m": "anchor_m.png",
    "f": "anchor_f.png",
}

EXPRESSIONS = [
    ("neutral_1",    "neutral, calm relaxed face, faintly soft eyes"),
    ("neutral_2",    "plain neutral, composed, steady even gaze"),
    ("neutral_3",    "stony neutral, impassive, cold flat stare"),
    ("smile_1",      "faint gentle smile, barely upturned lips, warm eyes"),
    ("smile_2",      "clear pleasant smile, relaxed happy eyes"),
    ("smile_3",      "broad happy smile, bright eyes, cheeks lifted"),
    ("laugh_1",      "light laugh, soft grin, crinkled eyes"),
    ("laugh_2",      "open laugh, wide smile, eyes bright and narrowed"),
    ("laugh_3",      "bursting into laughter, eyes squeezed shut, head tilted back, wide open mouth"),
    ("sad_1",        "quietly sad, faint frown, slightly lowered gaze, wistful"),
    ("sad_2",        "clearly sad, downturned mouth, sorrowful eyes, lowered head"),
    ("sad_3",        "deeply sad, strong downturned mouth, drooping inner brows, glistening eyes"),
    ("angry_1",      "mildly annoyed, slight frown, narrowed eyes, tense jaw"),
    ("angry_2",      "irritated, furrowed brows, firm scowl, hard eyes"),
    ("angry_3",      "openly angry, deeply furrowed brows, gritted teeth, fierce glare"),
    ("surprise_1",   "mildly surprised, slightly raised eyebrows, subtly widened eyes"),
    ("surprise_2",   "surprised, raised eyebrows, widened eyes, parted lips"),
    ("surprise_3",   "shocked, eyes wide open, eyebrows shot up, mouth open in a gasp"),
    ("shy_1",        "faintly embarrassed, light blush, small awkward smile"),
    ("shy_2",        "embarrassed, clear blush, shy smile, eyes glancing aside"),
    ("shy_3",        "deeply embarrassed, strong blush across cheeks, eyes darting away, flustered"),
    ("worry_1",      "slightly uneasy, faint worry, tense brows"),
    ("worry_2",      "worried, uneasy frown, furrowed brows, tense look"),
    ("worry_3",      "very anxious, deep worried frown, a bead of sweat, restless fearful eyes"),
    ("smug_1",       "subtle knowing smirk, faintly half-lidded eyes"),
    ("smug_2",       "confident smirk, half-lidded eyes, slight chin lift"),
    ("smug_3",       "pronounced cocky smirk, half-lidded eyes, chin up, one eyebrow raised"),
    ("cry_1",        "watery eyes, a single tear, quivering lip"),
    ("cry_2",        "crying, tears on cheeks, trembling frown, teary eyes"),
    ("cry_3",        "sobbing, streaming tears, screwed-up crying face, open mouth"),
    ("fear_1",       "uneasy fear, slightly widened eyes, tense"),
    ("fear_2",       "frightened, wide eyes, tight mouth, tense fearful look"),
    ("fear_3",       "terrified, huge wide eyes, mouth agape, pale, cold sweat"),
    ("disgust_1",    "mild distaste, slightly wrinkled nose, faint grimace"),
    ("disgust_2",    "disgusted, wrinkled nose, curled lip, narrowed eyes"),
    ("disgust_3",    "strong disgust, deeply wrinkled nose, curled lip, recoiling"),
    ("deadpan_1",    "mildly unimpressed, faintly half-lidded eyes, flat mouth"),
    ("deadpan_2",    "bored, half-lidded eyes, flat blank expression"),
    ("deadpan_3",    "total deadpan, dead-eyed blank stare, utterly flat"),
    ("determined_1", "quietly resolved, steady focused eyes, slight brow tension"),
    ("determined_2", "determined, focused gaze, set brows, firm mouth"),
    ("determined_3", "fiercely determined, furrowed brows, firm clenched jaw, burning eyes"),
    ("confused_1",   "mildly puzzled, faint head tilt, one slightly raised brow"),
    ("confused_2",   "confused, tilted head, knitted brows, slightly parted lips"),
    ("confused_3",   "very confused, head tilted, both brows knotted, mouth slightly open"),
    ("sleepy_1",     "a little sleepy, faintly heavy eyelids"),
    ("sleepy_2",     "drowsy, half-lidded heavy eyes, relaxed face"),
    ("sleepy_3",     "very drowsy, eyes half-closed and drooping, about to nod off"),
    ("love_1",       "faintly smitten, soft warm gaze, light blush"),
    ("love_2",       "smitten, warm adoring eyes, gentle smile, blush"),
    ("love_3",       "utterly lovestruck, dreamy sparkling eyes, deep blush, blissful smile"),
    ("panic_1",      "rattled, slightly wide eyes, uneasy"),
    ("panic_2",      "alarmed, wide eyes, tense mouth, sweat forming"),
    ("panic_3",      "full panic, wide alarmed eyes, sweating, open mouth, frantic"),
    ("rage_1",       "clearly irritated, hard frown, narrowed eyes"),
    ("rage_2",       "angry, deep scowl, glaring eyes, tight jaw"),
    ("rage_3",       "enraged, wide furious glare, bared gritted teeth, flushed with fury"),
    ("broken_1",     "downcast, defeated, dull heavy eyes, weak frown"),
    ("broken_2",     "despairing, hollow eyes, deep frown, slumped look"),
    ("broken_3",     "utterly devastated, hollow broken stare, streaming tears, crumpled face"),
    ("pout_1",       "faint pout, eyes slightly averted"),
    ("pout_2",       "pouting, puffed lips, averted eyes, mild frown"),
    ("pout_3",       "full sulking pout, puffed cheeks, sharply averted eyes, faint blush"),
    ("bashful_1",    "faint shy smile, eyes slightly lowered"),
    ("bashful_2",    "shy smile, soft blush, gaze lowered"),
    ("bashful_3",    "bashful tender smile, soft blush, gaze cast down, timid"),
]

# 132 zadania: (nazwa_outputu, prompt_edycji, kotwica_do_dołączenia)
jobs = []
for vkey, anchor in ANCHORS.items():
    for id_, clause in EXPRESSIONS:
        jobs.append((f"{vkey}_{id_}", EDIT_PROMPT.format(clause=clause), anchor))
# w każdym żądaniu do modelu: prompt = job[1], reference image = job[2]
```

---

## Best practices (z research)

**Bazy — `gpt-image-2`**
- **Kolejność promptu:** zastosowanie → scena/tło → temat → detale → ograniczenia. Temat wcześnie, bo schowany na końcu = utrata fokusu.
- **Precyzyjny brief > łańcuch słów-kluczy.** Nazwij zadanie i zdefiniuj „sukces" — model wtedy trzyma strukturę.
- **Styl jako medium, jawnie** (`clean anime illustration`). Cue'y fotograficzne (lens, światło) działają jako klimat, nie dokładna fizyka.
- **Parametry:** `1024x1536`, `quality="high"` na hero kotwicę; `input_fidelity` pomijasz (wyłączone); `n>1` by wybrać najlepszy; transparent = `background="opaque"` + usuwanie tła osobno.
- **Wzorzec kotwicy:** wygeneruj bazę, potem dodatkowe kąty rób przez `images.edit` z tą bazą, powtarzając „ta sama postać, nie przeprojektowuj".

**Miny — Nano Banana 2 Lite**
- **Referencja bije prompt.** Kotwica 1024px+, równe światło; 3-view sheet daje modelowi rozumienie 3D i poprawia trzymanie tożsamości.
- **Opis w edycji minimalny.** Chudy prompt = tylko ekspresja + „reszta bez zmian". Nadmiar cech pogarsza spójność.
- **Spójność ≠ ideał.** Model reinterpretuje twarz co generację — cel to ~90% percepcyjnie. Przy dryfie odśwież kotwicę.
- **Cap 1K, ~$0.034/obraz, ~2,7× szybszy.** Miękkie miny dobij pojedynczo na pełnym NB2.
- **Batch:** async, cel <24h (zwykle szybciej), −50% (Lite ≈ $0.0168/obraz → ~$2.2 za 132).
- **Anty-„AI look" / pompowanie twarzy** — to już siedzi w prompcie bazy i w constraints edycji.

---

## Ściąga workflow

1. Napisz `{character}` (męski, żeński) → odpal **`gpt-image-2`** (`high`, `1024x1536`) → dopracuj kotwice `anchor_m/f.png` (lub 3-view sheet).
2. Odpal **EDIT_PROMPT** × 66 klauzul × 2 kotwice = 132 przez **Nano Lite batch**.
3. Przejrzyj, dobij słabe miny na pełnym NB2, przy dryfie re-anchoring.
4. Nazwy plików `m_angry_2.png` / `f_angry_2.png` → prosto mapują w silniku VN.
