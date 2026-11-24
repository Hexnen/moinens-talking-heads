# Adversarial UX review: Moinen's Talking Heads proposal v0

Reviewer role: demanding GM + players at a real online Invincible table (Polish, Foundry v14, invincible-plus-ultra + moinen-maps + Hot Pan + Dice So Nice installed).
Reviewed: `dev/proposal.md`, `dev/research/talking-heads-research.md`, `dev/research/sec-*.md`. Collision evidence from `modules/invincible-plus-ultra/styles/*.css` and `scripts/**`, `modules/moinen-maps/scripts/director/bar.mjs`, `systems/invincible/system.json` (Actor types: `superhero`, `npc`, `minions`, `challenge`, `vehicle`).

Severity: **blocker** = the feature misbehaves or leaks at the table in normal play; **major** = clear friction or a frequent wrong result; **minor** = polish or an edge case.

---

## A. Speaker cue from chat (proposal section 7)

### A1. Whispers, blind rolls and GM-only messages move the public focus (leak). **Blocker**
- **Section:** 7 ("`createChatMessage`: jeśli `speaker.actor` jest na scenie, aktywny MG ustawia `focus`").
- **Evidence:** the active GM receives every whisper and every blind/private roll, so its `createChatMessage` fires for them; the focus write is then broadcast to all. Theatre has the same hole (`sec-theatre.md`, issue #143 "whispers would still show on stage").
- **Scenario:** a player whispers to the GM "I secretly palm the detonator" as their hero; the GM whispers back as the villain "You notice the wire". Every player sees the hero's bust light up, then the villain's. The GM rolls a blind Insight for an NPC: the NPC's bust lights up for everyone.
- **Fix:** focus only on messages that every connected user can see: `!message.whisper.length && !message.blind`, and `message.style` in {IC, EMOTE} (see A2). Whispered lines may focus only on the clients that received them (local, non-persisted), never through `stage`. Write this as a pure, tested predicate in phase 0.

### A2. No message filter: rolls, OOC, chat cards and system cards all steal focus. **Blocker**
- **Section:** 7. Nothing filters by message type or style.
- **Evidence:** the Invincible system and plus-ultra post roll cards, damage-taken/injury/power cards, chargen shares and tactics dice cards, many of them with `speaker.actor` set (`systems/invincible/system/documents/chat-message.mjs`, `roll-attack-automation.mjs`; plus-ultra `chargen/steps/review.mjs:324`, `tactics/view-pure.mjs:198`). Theatre skips rolls, emote, OOC, `@UUID` embeds and `/` commands for this reason (`sec-theatre.md` "Speaker routing").
- **Scenario:** combat round with 3 heroes and 5 NPCs. Every attack roll, every damage card and every automated injury card yanks the focus around: about one change per second. Nothing on screen means "this character is talking" any more.
- **Fix:** default rule: focus on `style === IC` or `EMOTE` text messages without `rolls`, without system/module card flags. Rolls get an optional brief "pulse" (no focus change), off by default. Expose the predicate as a setting list (IC, emote, rolls) and a hook so plus-ultra can mark its cards as non-speech.

### A3. GM narration (no actor) leaves the last speaker lit. **Major**
- **Section:** 7 sets focus only "jeśli `speaker.actor` jest na scenie"; messages without an actor are ignored.
- **Scenario:** the villain says a line (focus on villain). The GM then narrates "The ceiling cracks above you" with no token selected. The villain stays lit for up to 20 s, so the narration reads as his line.
- **Fix:** a GM IC message whose speaker has no actor (or an actor not on stage) sets `focus = null` ("narrator": everyone at the neutral level, not dimmed). Add an explicit narrator state, e.g. a slight overall dim plus a "Narrator" caption, toggled by a keybinding.

### A4. The GM's selected token hijacks the speaker. **Major**
- **Section:** 7 and the "Kto pisze" bullet ("aktor wybranego tokena").
- **Evidence:** Foundry's `ChatMessage.getSpeaker()` takes the controlled token. In combat the GM almost always has an NPC selected. Theatre #200 / #110: selected token and staged actor both "speak".
- **Scenario:** the GM has a mook selected after moving it, then types a line for the off-screen villain (who has no token) or narrates. The message is attributed to the mook, which gets focus and the typing dots.
- **Fix:** give the GM a "speak as" selector on the stage (click a bust's name tag = speak as; `Esc` / narrator = none) that sets the speaker in `preCreateChatMessage` for the GM only. Without that, never use the controlled token for typing dots on the GM's client; use only an explicit "speak as".

### A5. Unlinked tokens and shared actors are not specified; the focus will silently never match. **Blocker**
- **Sections:** 2.1 (`order: actorUuid[]`), 7 (`speaker.actor`), 9 (Token HUD button).
- **Evidence:** `speaker.actor` is a base Actor **id**, not a UUID; for an unlinked token the actor shown via the Token HUD is a synthetic actor `Scene.x.Token.y.Actor.z`. The proposal keys the stage by `actorUuid` and never says which one.
- **Scenarios:**
  - The GM stages "Strażnik" from the Token HUD (synthetic UUID). The guard speaks; `speaker.actor` resolves to the base actor UUID: no match, no focus.
  - Five unlinked guards share one actor: the GM wants "Strażnik A" and "Strażnik B" to argue. With base UUID keys only one bust can exist; with synthetic keys the name, art flag and emotions come from token deltas the GM never configured.
  - `minions` actors (the system's group type) speak as one group: fine, but only if keyed consistently.
  - The global stage outlives the scene (2.1 "Zmiana sceny go nie czyści"): a synthetic UUID of a token on the previous scene now resolves to null. Broken bust or a console error on every client.
- **Fix:** stage entries get their own id: `{ id, actorUuid (base), tokenUuid? , name }`. Match chat by `speaker.token` first, then `speaker.actor`. Art flags are always read from the base actor (the config window on a token edits the base actor, with a note). On a dangling token, fall back to the base actor, never an error.

### A6. Focus flicker in rapid exchanges, and an under-specified socket/setting race. **Major**
- **Section:** 7 (`speak` socket now, `stage` write debounced 1 s, focus clears after 20 s).
- **Scenario:** two players trade one-liners every 1-2 s. Clients get `speak(A)`, then `speak(B)`, then the debounced `stage` write from 1 s earlier arrives with focus A: the display snaps back to A, then forward again. Separately, it is not said who clears focus after 20 s: if each client runs its own timer, a late joiner sees a focus that everyone else already cleared; if the GM writes it, it is yet another setting write.
- **Fix:** every `speak` carries `rev`; clients ignore an `onChange` whose `rev` is older than the last applied `speak`. Persist only `focus` + `focusAt` (timestamp); every client derives "expired" from `focusAt` and the timeout, so no clearing write is needed and late joiners agree. Add a minimum dwell (e.g. 600 ms) and a 150 ms transition so A-B-A exchanges read as a conversation, not a strobe.

### A7. Focus fires before the dice land. **Minor**
- **Evidence:** Dice So Nice holds the chat message until the 3D roll finishes; `createChatMessage` fires at creation. plus-ultra already syncs its splash to the dice (`scripts/moment.mjs`).
- **Fix:** if rolls ever pulse/focus (A2 option), wait for `diceSoNiceRollComplete` for that message id.

### A8. The group may talk on voice, so the core cue may rarely fire. **Major (question to the owner)**
- **Section:** 1 and 7 make the chat message the only automatic cue.
- **Scenario:** an online table on Discord/voice types few IC lines; the speaker cue then almost never triggers and focus is manual (middle-click) on every line.
- **Fix:** confirm how this table speaks before building phase 2. If it is voice, the primary v1 control is a fast manual focus (number keys 1-9 for stage slots, click a name tag) and chat is secondary. Live Actors' mic cue (research "Mic lip-sync") becomes the important later feature, not the speech bubble.

---

## B. "pisze…" typing indicator (section 7)

### B1. Typing dots leak secret activity. **Blocker**
- **Section:** 7 ("nasłuch `input` na polu czatu"), 2.4 (`typing {uuid,on}`).
- **Scenarios:**
  - The GM types a `/w` to one player or a `/gmr` while an NPC that is on stage is selected: dots appear over that NPC for everyone.
  - A player types a whisper to the GM: their hero shows dots, and the table learns someone is sending secret messages.
  - Anyone typing `/r 3d6`, OOC banter (`/ooc`) or a long out-of-character question shows the character "speaking".
- **Fix:** send `typing` only when the input does not start with `/` (except `/ic`, `/em`, `/me`), the current roll mode is public, and the speaker is explicit (A4). Default the GM's indicator to off (setting); players' to on. Throttle is fine; also send `on:false` immediately on send, blur and empty input.

### B2. Typing indicator for players without a character / with several tokens. **Minor**
- **Section:** 7 ("aktor wybranego tokena, a jeśli go nie ma, postać użytkownika").
- **Scenario:** a player controls their hero and a summoned drone (both owned) and has the drone selected; dots go to the drone. A spectator/player without `user.character` gets nothing, which is fine, but should be stated.
- **Fix:** use `user.character` first for players; a selected token only if it is on stage and owned. Spell out "no character = no dots".

---

## C. Covering the map and colliding with the GM's own UI (section 4)

### C1. Transparent bust boxes eat clicks on tokens. **Blocker**
- **Section:** 4 ("Klikalne (`auto`) są tylko popiersia").
- **Evidence:** `pointer-events:auto` on an `<img>`/canvas makes the whole rectangle clickable, transparent pixels included. A 941x1672 cutout at 70 % of the safe height is ~270x480 px per bust at 1366x768.
- **Scenario:** tactical combat, the target mook stands in the lower third of the view. The player clicks it and hits the transparent shoulder area of an NPC bust instead: nothing happens, or a drag-reorder starts and writes `stage`. Repeated every turn.
- **Fix:** the bust itself is `pointer-events:none`; only the name tag and a small handle (and the hover strip, revealed from the tag) take the pointer. Alternatively alpha hit-testing from the 128 px alpha scan already planned for the name tag. Add a hold-key (e.g. Alt) that makes the whole stage click-through.

### C2. Under tactical combat the hotbar disappears and the stage drops onto the action dock. **Blocker**
- **Section:** 4 ("Bezpieczny prostokąt: mierzony z ... `#hotbar`").
- **Evidence:** plus-ultra's action dock `#invincible-tactics-dock` takes the place of the macro bar ("both stand down while the dock shows", `styles/tactics-ui.css` header; `body.ita-tactics` in `scripts/tactics/ui/main.mjs:341`; the hotbar fold in `tactics/ui/model-pure.mjs:1155`). A safe-rect that ignores hidden elements (the Cast & Scene rule the proposal adopts) then measures no hotbar, and the row sits on the screen bottom, on top of the dock. plus-ultra's surfaces are at `z-index: calc(var(--z-index-app) - 1)` on `document.body`, deliberately "one below the interface layer"; a stage inside `#interface` stacks above them.
- **Scenario:** combat starts, the dock replaces the hotbar, an NPC bust covers "End turn" and the action icons. Players cannot act.
- **Fix:** measure the real bottom band: `#hotbar`, `#players`, `#ui-bottom > *`, `#chat-notifications`, `#invincible-tactics-dock`, `#invincible-turn-tray`, `#invincible-party`, `#mm-dir-bar`, `.mm-vram`, camera dock. plus-ultra already maintains exactly such lists (`scripts/party/main.mjs:208` `LOW_SEL`, `scripts/challenges/main.mjs:273`, `scripts/splash/stage.mjs:156` `UI_BOTTOM`): ask plus-ultra to expose one shared "reserved band" API or a CSS variable and read it. Mount the stage at the same z tier as plus-ultra (`--z-index-app - 1`) or below it, not above.

### C3. Overlap with plus-ultra party cards and turn tray. **Major**
- **Evidence:** party cards at the bottom left with each PC's portrait (`styles/party.css`, `--ipt-bottom`), the turn tray at bottom centre, `bottom: var(--itt-bottom, 100px)` (`styles/turn.css:87-90`), the GM's director bar at bottom-left, `left:330px; bottom:10px` (`moinen-maps/scripts/director/bar.mjs`).
- **Scenario:** a PC bust at the left end of the row sits on top of the same PC's party card; the centre bust covers the turn tray ("YOUR TURN" pill). Two portraits of the same hero at once.
- **Fix:** register these as obstacles (C2). Decide a rule for PCs: in combat, PCs are represented by party cards and only NPCs get busts (setting).

### C4. The stage covers the centre of the map, where Hot Pan and the action camera put the action. **Major**
- **Section:** 4 ("kotwica: dół, środek", height ~70 % of the safe height).
- **Evidence:** Hot Pan & Zoom is installed and plus-ultra quietens its notices (`scripts/hotpan-quiet.mjs`); moinen-maps has a director/cinematic camera framing shots. Both centre the subject.
- **Numbers:** 1366x768: safe height ≈ 768 − hotbar band ≈ 690 px, bust ≈ 480 px = the lower 70 % of the view, from x≈60 to x≈1050. 3440x1440 ultrawide: bust ≈ 940 px tall, still dead centre.
- **Scenario:** the GM pans everyone to the villain's token; the villain's own bust covers his token and half the battlefield.
- **Fix:** cap the height in vh (e.g. `min(70% safe, 42vh)`), anchor in the classic VN way (speakers at left/right thirds, the middle third free), and add a "compact" mode (head-and-shoulders crop, upper ~45 % of the cutout) used automatically in combat. Test matrix: 1366x768, 1920x1080, 2560x1440, 3440x1440, with sidebar open/collapsed.

### C5. Eight or more busts. **Major**
- **Section:** 4 ("fit-to-row zmniejsza zatłoczony rząd").
- **Scenario:** 4 PCs + 8 NPCs at 1366 px: fit-to-row gives ~80-110 px wide busts; faces are unreadable and the row is a wall across the screen.
- **Fix:** set a minimum readable width; above it, overflow rules: the non-speaking extras step back (second rank, 70 % scale, behind) or collapse to name chips; plus "keep only the last N speakers". Cast & Scene #9 and Ginzzzu #59/#44 are exactly this complaint.

### C6. Combat behaviour is not designed at all. **Major**
- **Section:** none. Live Actors ships `disableDuringCombat: true` by default (`sec-others.md`).
- **Fix:** a world setting "in combat: hide / compact / unchanged" (default compact), triggered by `combatStart`/`deleteCombat` and by `body.ita-tactics`.

### C7. Dice So Nice and the splash. **Minor**
- **Evidence:** DSN's canvas is z 10000+ (`dice-so-nice/css/style.css:332-338`), so dice render over busts (fine). plus-ultra lifts its dock above DSN while dice are up (`body.ita-dice-up`, `scripts/tactics/ui/vars.mjs:14`). The comic splash keeps its letters off `UI_BOTTOM` (`splash/stage.mjs:156`), which does not know `#mth-stage`, so splash words land on the busts.
- **Fix:** dim the stage to ~0.5 opacity while `body.ita-dice-up`; ask plus-ultra to add `#mth-stage .mth-head` to its splash obstacles (or expose the band from C2).

### C8. No one-click local hide. **Major**
- **Section:** 9 ("Ustawienie klienta „ukryj Talking Heads u mnie”").
- **Scenario:** a player on a laptop needs the map now. A client setting is Settings → Configure → module tab → checkbox → Save: 5 clicks, mid-turn. Ginzzzu #55: players cannot dismiss a bust they do not want.
- **Fix:** a small always-visible toggle (minimise to name chips / hide) on the stage edge plus an unbound keybinding; local, instant, remembered per client. Keep the eye-button lesson from Ginzzzu #50 (users pressed it by accident and thought it was a bug): show a clear "hidden" chip.

---

## D. Staging speed and control (section 9)

### D1. Staging an NPC that has no token takes 5+ clicks and hides the chat. **Major**
- **Section:** 9 (Token HUD, Actor directory context menu).
- **Scenario:** theatre of the mind, the villain calls on the phone. GM: Actors tab (1), search or scroll (typing), right-click (1), menu entry (1), back to the Chat tab (1) = 4 clicks + search, and the chat is hidden while doing it. With a token on the map: right-click token, HUD button = 2 clicks, fine.
- **Fix:** a GM "cast" palette (Ginzzzu has an NPC dock, Theatre a nav bar): per-scene list of prepared actors, one click to stage/unstage. Plus: drag an actor from the directory or a journal `@UUID` link onto the stage; a keybinding "stage selected tokens" (already planned) that is the main path in combat. Target: any NPC on stage in ≤ 2 clicks without leaving chat.

### D2. Name tag leaks secret identities. **Major**
- **Sections:** 4 (name tag), 2 (no name field). Ginzzzu #58 asks for "Unknown" until revealed; Cast & Scene's silhouette reveal exists for this.
- **Scenario:** Invincible is about masks and reveals. The GM stages "Omni-Man" whose token is named "Tajemniczy mężczyzna": the tag shows the actor name.
- **Fix:** per-entry `name` in `stage` (default: token name, else actor name), quick "???" toggle and a silhouette state; reveal = an animated transition. v1 must at least have the name override.

### D3. Players render from the actor UUID they may not be able to read. **Major**
- **Section:** 2.1 stores only `actorUuid`; 2.2 art lives in actor flags.
- **Scenario:** the GM stages an NPC from a compendium, or an actor players have no permission on; player clients either fail to resolve the art/name or read the real actor name (D2).
- **Fix:** snapshot render data into the stage entry (`img`, `cutout`, `name`, `emotion img`) as Cast & Scene does; clients never need actor access.

### D4. Global stage persists across scenes by default. **Major**
- **Section:** 2.1 (`clearOnSceneChange` default off), open question 1.
- **Scenario:** the GM moves from the bank heist to the team's base; five robbers stay on screen until the GM remembers to clear. Coming back to the bank later, the cast must be rebuilt by hand.
- **Fix:** per-scene cast memory: stage state saved per scene, restored on activation, cleared by default when the active scene changes (only the activating GM writes, Cast & Scene pattern). Keep "global" as an option for theatre-of-the-mind campaigns.

### D5. Player control default `own` lets players clutter dramatic scenes; requests without a GM fail silently. **Minor**
- **Section:** 8.
- **Fix:** default `request` during GM-flagged "scene" moments or a GM "lock stage" toggle; when no active GM exists, the player's request returns a visible "no GM online" notice instead of nothing.

### D6. Non-active GMs and assistant GMs. **Minor**
- **Section:** 2.1 "Zapisuje je tylko `game.users.activeGM`" vs 8 "MG robi wszystko".
- **Fix:** state that a non-active GM's actions go through `req` like a player's (auto-approved), so a co-GM's clicks work. Conversation HUD #73 shows duplicates with several GMs.

### D7. Middle-click focus and hover-strip-only controls. **Minor**
- **Section:** 9. Laptop touchpads have no middle-click; hover strips require moving the pointer over the bust, which is over the map.
- **Fix:** number-key focus per slot, click on the name tag = focus. Ginzzzu #60: right-click flip was misclicked so often users asked to disable it; keep destructive/odd actions (flip, hide) off single clicks.

### D8. Disconnected players and stale busts. **Minor**
- **Scenario:** a player's connection drops; their typing dots time out (fine), but their bust stays lit if they were last focused.
- **Fix:** on `userConnected(false)` clear that user's typing state; optional "offline" desaturation on the bust.

---

## E. Motion and accessibility (section 5)

### E1. Reduced motion only stops the parallax loop. **Major**
- **Section:** 5 ("Zatrzymuje się ... gdy włączone jest `prefers-reduced-motion`").
- **Evidence:** breathing (WAAPI), entrance rise, focus scale, emotion crossfade with pose shift still run. Few Windows users set the OS flag; plus-ultra has an in-module calm switch for its slash ("plain fade only", `scripts/slash/lang.mjs`).
- **Fix:** a client setting "reduce motion" (default = OS flag) that turns off breathing, scale on focus and pose shifts, keeping only opacity fades. Respect the same flag in the parallax.

### E2. Focus is shown only by brightness and 4 % scale. **Minor**
- **Fix:** add a non-colour cue: the speaker's name tag becomes solid/bold, the others' tags hide or shrink. Add an `aria-live="polite"` region that announces the speaker's name on focus change (cheap).

### E3. Brightness 0.6 on dark night scenes. **Minor**
- **Section:** 5 (scene tone + 0.6 dim).
- **Scenario:** night scene tone already darkens and blue-tints; dimmed listeners at 0.6 × tone become black shapes.
- **Fix:** clamp the combined brightness floor (e.g. ≥ 0.45) and test on a darkness 1.0 scene.

---

## F. Missing features that users of the researched modules ask for

| Request | Source | Status in proposal | Severity |
|---|---|---|---|
| Configurable stage area so it stops covering chat, hotbar, cameras | Ginzzzu #59, #44; Theatre #117 (camera dock), #14/#202 (vertical offset), #198 (anchoring) | Only auto safe-rect; no GM override of area or anchor | Major |
| Hide "Unknown" names until revealed | Ginzzzu #58 | Missing (see D2) | Major |
| Speaker from chat with temporary portrait | Ginzzzu #57 | Planned, but no "auto-stage on speak" option (temporary bust that leaves after the line) | Minor |
| Whispers must not appear on stage | Theatre #143 | Missing (see A1) | Blocker |
| Selected token vs speaker confusion | Theatre #200, #110 | Repeats it (see A4) | Major |
| Bust appears before the text is sent | Theatre #5 | Typing dots are the same class of problem (B1) | Major |
| Players can dismiss / hide | Ginzzzu #55; Conversation HUD #60 | Only a buried client setting (C8) | Major |
| Multiple simultaneous speakers | Conversation HUD #87 | Single `focus` field; two-person shouting match impossible | Minor |
| Animated/video portraits | Theatre #102, #1, #20 | Not mentioned | Minor |
| Pixel-art portraits without blur | Ginzzzu #48 | Not mentioned; cheap `image-rendering` per actor | Minor |
| Add from Actor / token art | Cast & Scene #10 | Covered | - |
| Stable API + commit hook | Cast & Scene #6 | Covered | - |

---

## G. Over-engineered for v1

### G1. Depth parallax through a new ai-gen renderer API. **Major (scope)**
- **Sections:** 1, 5, 6, phase 4.
- It needs a change in another module (shared WebGL2 context, cutout alpha mode, frame guard), and it has the highest risk of perf complaints (Ginzzzu #51 is about far cheaper effects). None of the table problems above depend on it.
- **Fix:** v1 ships flat busts only; phase 4 becomes v1.1 after the table has used the stage for some sessions.

### G2. Emotions with depth crossfade, scene tone, alpha-scan name placement. **Minor (scope)**
- Emotion art per actor needs an authoring pipeline that does not exist yet; scene tone interacts with E3. Keep emotions as an image swap only, defer tone.

### G3. Three overlapping layout-measuring mechanisms. **Minor**
- **Section:** 4: ResizeObserver + rAF + render hooks + MutationObserver fallback.
- **Fix:** one measure function, triggered by ResizeObserver on the obstacle list from C2 and window resize; or consume plus-ultra's measured band. Fewer paths, fewer untested branches.

## H. Under-specified for v1

- **H1 (major):** which UUID keys the stage (A5).
- **H2 (major):** who expires focus and how late joiners agree (A6).
- **H3 (major):** message filter predicate (A1, A2).
- **H4 (minor):** fallback image when `actor.img` is the default `icons/svg/mystery-man.svg`: refuse to stage with a notice or show a named silhouette.
- **H5 (minor):** what happens to message edits/deletes (a GM retcon must not refocus).
- **H6 (minor):** Polish strings and the PL plural forms for notices; naming of the "pisze…" indicator per locale.
- **H7 (minor):** a test plan at the table: the proposal's phase 5 uses Test Gracz 1/2, but none of the scenarios above (whisper, blind roll, tactics dock up, 8 NPCs, 1366x768, unlinked mooks, GM narration with a token selected) are listed as acceptance checks. Add them.
