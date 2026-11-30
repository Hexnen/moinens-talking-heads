# Chat "speak as" (2026-11-30)

Owner: "jak aktywujemy ręcznie speakera to czat automatycznie przechodzi na speak as".

Code: `scripts/chat-speak-core.mjs` (pure state, tests in `dev/test-chat-speak.mjs`), `scripts/chat-speak.mjs` (Foundry glue),
call sites in `scripts/stage.mjs` (bust click, bar "pin" and "speak as") and `scripts/controls.mjs` (keys pinNext / pinPrev / unpin).

## Behaviour (decisions)

1. **What counts as a manual activation:** only this user's own actions on the stage UI.
   - GM: click on a bust (pin), "pin" on the bust bar, "speak as" (mic) on the bust bar, keys pinNext / pinPrev.
   - Player: a new "Speak as (chat)" (mic) button on the bar of a bust of THEIR OWN character (owner of the base actor and of
     the token's actor). The bar now opens for such a bust also when player expressions are off. Local only: a player
     still cannot pin.
   - Never: focus from other people's chat lines, Discord voice, another GM's pin, the api called by other modules
     (`api.pin` itself does not switch the chat; `api.chatSpeakAs.activate/release` is there for callers that want it).
2. **Activation:** the current `core.messageMode` is remembered (unless it is already "ic") and set to "ic"
   (core button "Public as Character", hat-wizard, shows pressed). Switching to another speaker keeps the FIRST
   remembered mode.
3. **The speaker:** TH does NOT select tokens (no change to selection, vision or token HUD). A `chatMessage` hook sets
   the typed line's speaker to the entry (its own token if staged from a token, else its actor; alias = the bust's
   name). Skipped when the caller gave its own speaker (speaker differs from core's default) or the user selected a
   token AFTER activating that is not one of the entry's own tokens (then core's controlled-token speaker wins).
   Applies to every typed chat command (plain, /ic, /em, /r ...); /ooc deletes the speaker anyway.
4. **Deactivation:** clicking the pinned bust again / "pin" off / unpin key / "speak as" off for THAT entry, the entry
   leaving the stage (hide, clear, scene change), or switching the setting off -> the remembered mode comes back, but
   only if TH set "ic" and the mode is still "ic". Releasing a different bust than the active one changes nothing.
5. **User override:** the user picking any other mode button while TH holds "ic" ends TH's claim; it is never reverted.
   The speaker stays active (for a whisper or /ic) until released. A new manual activation later switches to "ic" again.
6. **Reload:** the memory {entry, owned, prev} is a hidden client setting (`chatSpeakAsState`) because the mode itself is
   stored too; on ready it is restored if the entry is still on stage, else the remembered mode is given back.
7. **Setting:** `chatSpeakAs` (client, default ON, "Chat speaks as the picked character" / "Czat mówi jako wybrana
   postać"). Off: no mode change, no speaker override; switching it off while active restores the mode.
8. **"Speak as" button for the GM** now does both: Discord voice speak-as (as before) and chat. Tooltip renamed to
   "Speak as (chat and Discord voice)" / "Mów jako (czat i głos z Discorda)".
9. **No network:** per page; core.messageMode is a client setting. Not part of the sync library.

## Rolls in "ic" mode (checked live, lane 20, invincible system)

`core.rollMode` returned `null` on the lane (deprecated field), so the system's `rollMode: game.settings.get('core','rollMode')`
falls back to `messageMode` = "ic". `ChatMessage.applyMode("ic")` gives whisper [] and blind false: the roll stays PUBLIC,
only style becomes IC (2). Without an actor speaker "ic" falls back to "public". TH ignores rolls for focus anyway.
The system's roll dialog lists the modes without "ic" (its own buttons choose explicitly).

## Open questions (provisional behaviour in brackets)

- Q1: Should the GM pin (spotlight) switch the chat at all, or only "speak as"? A GM who pins a PC to spotlight it and
  then types narration will speak as that PC. [Both switch; the GM unpins, clicks "Public as User", or turns the
  setting off.]
- Q2: Should a narrator action exist (a "narrator" button on the stage) that releases the chat explicitly? [None; unpin
  / "speak as" off is the release.]
- Q3: A token selected after activation wins over the bust. Should the bust always win while active? [Selection wins:
  least surprising for a GM moving tokens and talking as them.]
- Q4: Two pages of the same user in one browser share the client setting memory; two pages in two browsers are
  independent. [Accepted: per page.]

## Not verified

- Live player check ran with the player's chat sidebar first failing to render on the lane (a core render error
  "reading 'style'" before any TH action; a forced `ui.chat.render` fixed it). Probably the lane's 1024 px window /
  other modules; not investigated.
- Other modules reacting to the IC style of rolls (plus-ultra splash etc.) were not checked.
- Discord voice part of the GM "speak as" button not checked with a real bot (only the speakingAs state).
