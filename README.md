# Moinen's Talking Heads

[![Foundry VTT v14](https://img.shields.io/badge/Foundry_VTT-v14-f06a2f)](https://foundryvtt.com)
[![Latest release](https://img.shields.io/github/v/release/Hexnen/moinens-talking-heads?label=release)](https://github.com/Hexnen/moinens-talking-heads/releases/latest)

Character portraits as cut-out busts standing along the bottom of the screen, visual-novel style. The GM puts
characters on stage, everyone sees the same row, and whoever is speaking (in chat, or on your Discord voice channel)
steps forward. Characters can change expression, and a combat can open with a versus screen.

![Three busts on stage, the speaker in focus with a name tag](docs/images/stage.webp)
<sub>The stage: the speaking character is in focus and named, the others step back.</sub>

## Features

| | |
|---|---|
| **The stage** | Up to 24 busts in a row along the bottom edge, synced to everyone; they rise in, breathe and sink out |
| **Who is speaking** | In-character chat lines, a Discord voice bot or the GM's pin put one bust in focus |
| **Speak as** | Pin a bust and your chat lines are spoken as that character |
| **Expressions** | Nine expressions per character (neutral, smile, laugh, sad, angry, surprise, shy, worry, determined), switched with a crossfade |
| **Depth parallax** | Busts that have a depth map move slightly in 3D |
| **Combat** | During a fight the row shrinks to thumbnails (or stays full, or hides) |
| **Shows** | A versus screen when a combat starts, and character intros in seven styles |

## On stage

GM only:

- **Token HUD**: the masks button shows or takes down the token's character.
- **Actor directory**: right-click → **Talking Heads: show / take down**.
- **Scene controls → Talking Heads**: show or take down the selected tokens, clear the stage, switch the combat view.
  While this group is open, dragging an actor from the directory onto the map stages it instead of placing a token.
- Click a bust to pin the focus, drag it to change the order. Activating another scene clears the stage.

![The bar on a bust: pin, speak as, mirror, expressions, take down](docs/images/bust-bar.webp)
<sub>Right-click a bust for its bar. Players get **Speak as** and expressions on their own characters only.</sub>

A bust uses, in order: the character's Talking Heads art (expressions), else the actor's portrait, else the token
image. A cut-out picture with a transparent background looks best; a full-frame picture works too, with its edges faded.

**Focus** goes to the pinned bust first, then the Discord voice speaker, then the last in-character chat line (public
lines with a speaker; rolls, whispers and cards do not count). **Chat focus time (s)** sets how long it lasts.

## Character intros and the versus screen

![A character intro](docs/images/intro.webp)
<sub>A character intro in the **cut-in** style. Intros can be previewed on your screen only.</sub>

- **Versus screen**: when a combat goes from round 0 to round 1 (world setting), or from the buttons in the combat tracker.
- **Character intros**: from the Token HUD or the actor's right-click menu. Styles: cut-in, drop, smash, page, super,
  collage, press; each character keeps its own title, quote and colours.
- **Logo intro**: a title card with music, from the clapperboard tool; set your own logo image in the settings.
- Click a show to skip it on your screen; the GM's Shift+click stops it for everyone. Each player can choose
  full, static or no shows.

## Expressions and depth (with Moinen's AI Gen)

The **Expression workshop** makes a character's expression set and depth maps through
[Moinen's AI Gen](https://github.com/Hexnen/ai-image-gen). Generating pictures there is a paid call to the provider
you configured in AI Gen; depth maps can also be made for free in the browser. Without AI Gen you can still use
portraits you made yourself, switch the expressions a character already has, and see existing depth maps.

## Discord voice (optional)

A small bot in [tools/discord-voice](tools/discord-voice/README.md) (README in Polish) sits muted on your voice
channel and tells the GM's browser who is talking; that person's character steps forward for everyone. It runs on the
GM's computer next to the browser, never records, and players install nothing. Map Discord members to Foundry users
in **Configure Settings → Moinen's Talking Heads → Discord voice**.

![Settings](docs/images/settings.webp)
<sub>The module's settings: most are per device (height, name tags, reduced motion, depth), the rest are the GM's.</sub>

## Installation

In Foundry: **Add-on Modules → Install Module**, paste this manifest URL and click **Install**:

```
https://github.com/Hexnen/moinens-talking-heads/releases/latest/download/module.json
```

**Requirements**

- Foundry VTT **v14**.
- A GM online: every change to the stage goes through a GM's browser.
- Optional: [Moinen's AI Gen](https://github.com/Hexnen/ai-image-gen) for expressions and depth maps; Node.js 22.12+
  on the GM's computer for the Discord voice bot.

## Getting started

1. Enable **Moinen's Talking Heads** in your world.
2. Give your characters portraits (cut-outs with a transparent background look best).
3. Select their tokens and press **Show / take down selected tokens** in the **Talking Heads** scene controls.
4. Speak in character in the chat, or click a bust to pin it.
5. Set the portrait height and name tags for your screen in the module's settings.

## For module developers

`game.modules.get("moinens-talking-heads").api` puts characters on stage, pins the focus, switches expressions and
plays the shows (`show`, `hide`, `pin`, `setExpression`, `intro.play`, `vs.play` and their local `preview` variants).
Keybindings are available for showing selected tokens, clearing the stage and moving the focus; none is assigned by
default.

Interface languages: English and Polish.

## Credits

The logo intro's soundtrack is a private placeholder that is not licensed for redistribution; see
[its notes](assets/sounds/logo-intro/ATTRIBUTION.md). The repository has no licence file.

Made by Hexnen. Bugs and ideas: [issues](https://github.com/Hexnen/moinens-talking-heads/issues).
