# Adversarial review: architecture, sync, permissions (proposal v0, 2026-11-24)

Reviewer angle: Foundry v14 architecture, data model, sync, permissions, races, multi-GM, late join, failure modes, security, hook names.
Checked against Foundry v14 Stable build 363 at `C:\Program Files\Foundry Virtual Tabletop\resources\app` (read-only) and against `moinens-ai-gen/scripts`.
Paths below are relative to that app folder unless they start with `modules/`.

Severity: **blocker** = data loss or broken core feature in normal play; **major** = wrong behaviour in common situations or a security hole; **minor** = edge case, gotcha or cleanup.

---

## B1. [blocker] Lost updates on the single `stage` setting (read-modify-write with async writes and several writers)

- **Proposal:** §2.1 ("Zapisuje je tylko `game.users.activeGM`", `rev`), §7 (focus write with 1 s debounce), §8 (GM handles `req`), §9 ("MG robi wszystko", hover strip, drag reorder "zapis do `stage`").
- **Evidence:**
  - `client/helpers/client-settings.mjs:291-301`: `#setWorld` reads `this.get(...)` and does `current.update({value: json})`. The value is replaced whole; there is no compare-and-swap. The local Setting document only changes after the server round trip.
  - `common/documents/setting.mjs:85-97`: any user with `SETTINGS_MODIFY` may write, so every GM client (not only the designated one) can write `stage`.
  - `rev` is not checked anywhere server-side; it is decoration.
- **Failure scenario:** the active GM's debounced focus flush (built from `game.settings.get`) and a player's `req show` handled 50 ms later both read the same pre-write value. The second write lands last and drops the first (actor shown, focus reverted, or vice versa). Same with a second GM clicking "emotion" in the hover strip while the active GM writes focus: the second GM is not `activeGM` but nothing stops its UI from writing. During a GM handoff (a full GM joins while an Assistant was designated, `client/documents/collections/users.mjs:70-96` picks the highest role) two clients briefly both consider themselves the writer.
- **Fix:**
  1. One reducer, one writer: every mutation (including the active GM's own UI, other GMs' UI, API calls, chat focus) becomes an op `{op, uuid, ...}` sent to the designated writer; the writer keeps an in-memory authoritative state and a serial promise queue, applies ops to that state, and writes the result (coalesced per animation frame or 250 ms). Never build a write from `game.settings.get` while a write is in flight.
  2. Make ops idempotent (`show`, `hide`, `setFocus(x)`, never `toggle` / `nextFocus` on the wire), so a double-apply during handoff is harmless.
  3. Alternatively move per-actor entry state (`shown`, emotion, flip) to actor flags (Ginzzzu pattern): Foundry merges diffs per key, so two writers only conflict on the same actor, and owners can write their own actor without a GM (see B4). Keep only `order`/`focus` in the setting.
  4. Add a reducer test in Node for "two ops arrive before the first write's echo".

## B2. [major] Socket sender identity is not specified; packets are trivially spoofable unless the server-supplied sender id is used

- **Proposal:** §2.4 (`typing`, `speak`, `req`), §8 ("Odbiorca zawsze sprawdza uprawnienia nadawcy socketu").
- **Evidence:** `dist/server/sockets.mjs` `handleCustomSocket`: module packets are relayed as `broadcast.emit(event, data, this.user.id)` (or to `recipients` sockets). The server appends the authenticated sender id as the **second handler argument**; anything inside `data` (e.g. `data.userId`) is client-controlled. `dist/packages/package.mjs` `registerCustomSocket` only registers `module.<id>` if the manifest has `socket: true`.
- **Failure scenario:** a player runs `game.socket.emit("module.moinens-talking-heads", {type:"speak", uuid:"Actor.<villain>"})` or a `req` with `userId` set to the GM's id. If receivers trust payload fields, players drive focus for GM NPCs, or a `req` passes the permission check as the GM.
- **Fix:**
  - Handler signature `(data, senderId) => …`; derive `sender = game.users.get(senderId)`; ignore payload user fields.
  - `speak` (and any state-like broadcast) is accepted only if `sender.isGM` (better: `senderId === game.users.activeGM?.id`).
  - `typing` accepted only if `uuid` resolves via `fromUuidSync` to a world Actor/TokenDocument actor that `sender` owns (or sender is GM) and the actor is on stage; reject compendium UUIDs (async pack loads on every client).
  - Send `req` with `{recipients:[activeGM.id]}` instead of broadcasting to all players, or better use the v13+ **user query** API: register `CONFIG.queries["moinens-talking-heads.req"]` and call `game.users.activeGM.query(...)` (`client/documents/user.mjs:289-322`, `client/documents/collections/users.mjs:218-241`). The server injects the querying user (`queryContext.user`), the caller gets a promise with fulfilled/rejected result and a timeout, and `QUERY_USER` defaults to PLAYER (`common/constants.mjs:1405-1410`).
  - Receiver-side rate limit per sender (drop > N packets/s).
  - Put `"socket": true` in module.json; the world must be relaunched after adding it.

## B3. [major] Focus through setting writes: write storm, GM-only timers, whisper/roll leaks

- **Proposal:** §7 (createChatMessage → active GM writes `focus`, `speak` socket, debounce 1 s, decay after N s).
- **Evidence:**
  - Each write = DB write + `modifyDocument` broadcast + `updateSetting` hook on every client + `onChange` (`client/documents/setting.mjs:48-52`). Decay adds a second write per message.
  - The sender does not receive its own module emit (`broadcast.emit` excludes the sender socket, `dist/server/sockets.mjs`). The active GM must apply `speak` locally, or the GM's own screen lags 1 s behind players.
  - `ChatMessage#speaker.actor` is set on rolls too (`client/documents/chat-message.mjs:90-92` `isRoll`), and the GM client receives every whisper.
  - The decay timer lives only in the active GM's tab; a GM reload or handoff loses it, so focus stays forever.
- **Failure scenario:** combat round with 8 attack/damage rolls in 10 s → focus flips on every roll and ~16 setting writes. A player whispers in character to the GM ("I secretly pocket the gem") → the GM client sets public focus on that PC, telling the table that a secret conversation is happening. The GM refreshes → the NPC stays highlighted for the rest of the session.
- **Fix:** derive focus **locally on every client** from chat: each client handles `createChatMessage` itself (it already receives the messages it may see), filters by style (IC/EMOTE by default, rolls opt-in), skips whispers/blind messages, maps the speaker to a stage entry, and applies focus with a local decay timer. Late joiners and reloads derive it from the last qualifying message in `game.messages`. Keep `stage.focus` only for an explicit, sticky GM focus (middle-click). That removes the per-message writes, the `speak` packet and the GM dependency. If the GM write is kept anyway, store `focusUntil` as a server timestamp (`game.time.serverTime`) in the state so decay survives reloads and every client computes it.

## B4. [major] No GM online, GM reload mid-session, designated GM without write permission

- **Proposal:** §2.1, §8, §11 ("own" vs "request").
- **Evidence:**
  - `client/documents/collections/users.mjs:70-72`: `activeGM` is `null` when no GM is connected or while the GM tab reloads.
  - `common/constants.mjs:1363-1368`: `SETTINGS_MODIFY` default role is ASSISTANT but it is configurable; `common/documents/setting.mjs:93-96`: an Assistant without that permission may only touch whitelisted keys. `activeGM` (`user.isGM`, includes Assistant) does not guarantee the user can write the setting.
- **Failure scenario:** players-only session or GM in a reload loop: `req show` is emitted, nobody answers, nothing appears, no error. With the `own` policy the player owns the actor but still cannot stage it. An Assistant is the only GM online in a world where the owner removed `SETTINGS_MODIFY` from Assistants → every write throws `You do not have permission`.
- **Fix:**
  - Writer = `game.users.getDesignatedUser(u => u.active && u.can("SETTINGS_MODIFY"))`, re-evaluated on `userConnected`.
  - Use the query API (B2) so a missing writer becomes a rejected promise → `ui.notifications.warn("Brak MG online")`.
  - For `own`, consider owner-written actor flags (B1 fix 3) so owners can show/hide/emote their own actor with no GM.
  - On `ready` the writer re-validates the state (prune, decay) once.

## B5. [major] Actor identity: `speaker.actor` is an id, unlinked tokens have synthetic actors, art flags land in the delta

- **Proposal:** §2.1 (keys `actorUuid`), §2.2 (art in actor flags), §7 ("jeśli `speaker.actor` jest na scenie"), §9 (Token HUD toggle).
- **Evidence:** `client/documents/chat-message.mjs:323-337` `getSpeakerActor`: the speaker carries ids (`scene`, `token`, `actor`); a token speaker resolves to `token.actor`, which for an unlinked token is a synthetic actor whose UUID is token-scoped and differs from `game.actors.get(speaker.actor).uuid`. Flag writes on a synthetic actor go into the token's ActorDelta, not the base actor.
- **Failure scenario:** GM stages "Goblin" from the Token HUD of an unlinked token (token-scoped UUID). The goblin talks; `speaker.actor` maps to the base actor UUID → no match → no focus. GM configures emotions from that token's actor → stored per token; the next goblin token has no art. Two goblins from one base actor cannot both be on stage if keyed by base UUID. Token deleted or scene deleted → stage entry points nowhere.
- **Fix:** define the stage key explicitly: `{ actorUuid (base, for art), tokenUuid? (identity for unlinked) }`; match chat speakers with `ChatMessage.getSpeakerActor(speaker)` and compare on both keys. Always read/write art on the **base actor** (`actor.isToken ? game.actors.get(actor.id)` / `actor.baseActor`). Writer prunes entries on `deleteActor` / `deleteToken`; renderer tolerates `fromUuidSync` → null. Accept only world UUIDs.

## B6. [major] Depth maps and cutouts will not resolve on player clients

- **Proposal:** §2.3 ("Mapa głębi nie jest kopiowana: `api.depthMaps.lookup(src)`"), §3.2 ("moduł znajduje plik po konwencji nazwy").
- **Evidence:**
  - `modules/moinens-ai-gen/scripts/depth/depth-index.mjs:12-17`: players only see maps recorded in the world `depthIndex`; directory browsing is for users with file-browse rights; a map found on disk is backfilled to the index only when a **GM's** lookup finds it (`:310`, `canWrite()`).
  - `common/constants.mjs:1303-1308`: `FILES_BROWSE` default role TRUSTED; players cannot list folders, so the `_cutout.webp` naming convention can only be probed by HTTP (404 noise for every actor without a cutout).
  - §2.2 already has a `depth?` field in the art flag, contradicting §2.3.
- **Failure scenario:** maps made by older runs or copied by hand: the GM sees parallax (lookup browses and backfills), players see flat busts until the GM happens to look the image up. A player client probing `X_cutout.webp` for 10 staged NPCs logs 10 404s on every reload.
- **Fix:** resolve both on the GM side when the art is configured or the actor is first staged (GM `lookup` → backfill; GM `FilePicker.browse` for `_cutout.webp`) and persist the resolved paths into `art.cutout` / `art.depth`. Player clients never guess paths. Also: map 941×1671 vs image 941×1672 (§2.3) is not "1:1"; sample by normalised UV, never by pixel index.

## B7. [major] Untrusted strings and URLs from actor flags (XSS in the GM's client, IP leak, decode DoS)

- **Proposal:** §2.2 (art flag incl. `emotions[].label`, `img`), §8 (`own`), §9 (hover strip, ApplicationV2 config).
- **Evidence:** actor flags are writable by any OWNER of the actor (normal document permissions); the stage renders them on every client, including GMs.
- **Failure scenario:** a player sets an emotion label `<img src=x onerror=...>` on their own character; the GM hovers the bust and the hover strip builds it with `innerHTML` → script runs with GM rights (can edit any document). Or `img: "https://tracker.example/x.png"` → every client's IP is sent to a third party; or a 16k×16k PNG → every client decodes ~1 GB.
- **Fix:** build all labels with `textContent` / Handlebars escaping; validate flag data with a DataModel/`SchemaField` (`FilePathField` with image categories, string lengths); reject non-Data-relative URLs unless the writer is a GM; cap decoded size (`naturalWidth*naturalHeight`) and fall back to the framed card.

## B8. [major] Safe rectangle: wrong elements, missing the floating chat, double-subtracting the camera dock

- **Proposal:** §4 ("mierzony z `#scene-controls`, `#sidebar`, `#hotbar`, `#players` i panelu kamer"; hooks `collapseSidebar`, `renderHotbar`, `renderSceneControls`).
- **Evidence:**
  - `client/applications/sidebar/tabs/chat.mjs:457-470, 1482-1508`: in v14 the chat input and the notification log float in `#ui-right-column-1` (bottom right) whenever the sidebar is collapsed or the chat tab is inactive; `renderChatInput` fires on each such move. `#chat-notifications` is not in the proposal's list (the research flagged it).
  - `client/applications/apps/av/cameras.mjs:215-230`: the camera dock is a sibling **outside** `#interface` (`iface.before/after`), and a horizontal dock makes `body` a flex column, so `#interface` itself already shrinks. Measuring the dock and subtracting it again from a stage inside `#interface` shrinks the row twice.
  - `client/applications/sidebar/sidebar.mjs:284-294`: `collapseSidebar` fires before the width transition ends (core itself hard-codes widths for this reason, `chat.mjs:1542-1543`); a rect read in the hook is mid-animation.
  - `public/css/foundry2.css` (`#interface { display:flex }`): a plain child of `#interface` becomes a flex item and pushes `#ui-middle`; `#ui-left/#ui-middle/#ui-right` are `transform: scale(var(--ui-scale))`, so mounting inside them scales the stage.
  - `client/applications/ui/players.mjs:217-222`: `#players` grows when expanded and with each connected user; using its top as the row's bottom edge resizes every bust when someone joins.
- **Failure scenario:** sidebar collapsed → the floating chat input and incoming message cards sit on top of (or under) the rightmost bust, and that bust's `pointer-events:auto` can steal clicks meant for the chat card. Camera dock at bottom → busts at ~half height. Hovering the player list → whole row jumps.
- **Fix:** mount `#mth-stage` as `position:absolute; inset:0` directly in `#interface` (not in a scaled column). Treat obstacles as per-edge exclusions, not one min-rectangle: left column and `#players` only cut the row's left edge; `#chat-notifications` / chat input cut the right edge; never measure the camera dock. Re-measure on `transitionend` of `#sidebar` and via the hotbar `--offset` MutationObserver (`chat.mjs:1530-1547` sets it). ResizeObserver does not fire on position-only changes, so it cannot be the only trigger.

## B9. [major, phase 4] One shared WebGL2 context for several busts is not a plain `attach(hostEl)`

- **Proposal:** §6 ("jeden kontekst na wszystkie popiersia i arkusze").
- **Evidence:** a WebGL context draws into one canvas; showing it in N host elements needs either one overlay canvas positioned over all hosts (Theatre principle, research Part 1 "Rendering") or a per-frame copy into N 2D canvases (`drawImage` from the GL canvas, costly at 60 fps × N busts). Contexts can be lost (`webglcontextlost`) under GPU pressure next to Foundry's own PIXI context.
- **Failure scenario:** 5 busts + an open sheet portrait at 60 fps with copies → GPU/CPU spikes on the GTX-class machines; context loss leaves blank busts with no fallback.
- **Fix:** specify in §6 which model `attach` uses (overlay canvas fed with host rects is the cheaper one), a context-loss path that falls back to the flat `<img>`, and a cap on simultaneously animated busts.

## B10. [minor] `renderChatInput` semantics

- **Proposal:** §7 ("hook `renderChatInput`, guard na wielokrotne odpalenie").
- **Evidence:** `client/applications/sidebar/tabs/chat.mjs:1500-1505`: fired on every sidebar collapse/expand, tab change and popout open/close, always with the **same** `#chat-message` element created once (`:465`); it is an `HTMLProseMirrorElement` (`:184-187`), not a textarea. The `#roll-privacy` key is deprecated in v14.
- **Failure scenario / gaps:** a guard keyed on the app instance (popout vs sidebar) attaches twice; typing a whisper, `/gmr` or an OOC note still broadcasts "X is typing…" over the character (leaks that a secret message is being written); dots linger 3 s after Enter.
- **Fix:** guard with a `WeakSet` of elements; listen to `input` on the element (bubbles from the contenteditable); send `typing:false` on Enter/submit and on `createChatMessage` by that user; skip when the text starts with `/w`, `/whisper`, `/gm`, `/ooc`, `/b`, or when the message mode is not public.

## B11. [minor] `onChange` handling details

- **Proposal:** §2.1 ("`onChange` przerysowuje wszystkich").
- **Evidence:** `client/documents/setting.mjs:39-52`: `onChange` fires on create and update (also on the writing client), only when `value` changed; not on delete/reset. It can fire before your `ready` mount.
- **Failure scenario:** a full re-render per change kills the 250 ms enter/exit and crossfade transitions (Conversation HUD #74 in the research); an update arriving during `setup` hits a missing `#mth-stage`.
- **Fix:** `onChange` feeds a reconciler (diff by key, reuse elements); buffer until mounted; validate `v`/shape and migrate, ignore malformed values instead of throwing.

## B12. [minor] Hook and API names to pin for v14

- **Proposal:** §9 (Token HUD button, actor directory context menu).
- **Evidence:**
  - Actor directory: `client/applications/sidebar/document-directory.mjs:224` → hook **`getActorContextOptions`** (v14 AppV2; the old `getActorDirectoryEntryContext` is not used). Menu callbacks receive an `HTMLElement`, not jQuery.
  - Token HUD: `client/applications/hud/token-hud.mjs:17-21` is AppV2 (`id: "token-hud"`) → `renderTokenHUD(app, html: HTMLElement, context)`; columns are `.col.left` / `.col.right` (`templates/hud/token-hud.hbs:1`).
  - `collapseSidebar(sidebar, collapsed)` exists (`client/hooks.mjs:459`); `renderHotbar` / `renderSceneControls` come from the generic AppV2 render hooks.
  - Keybindings must be registered in `init` (`client/helpers/interaction/client-keybindings.mjs:156`); mark GM-only actions `restricted: true`.

## B13. [minor] Scene tone source and the global stage

- **Proposal:** §5 ("`scene.environment.darknessLevel`"), §2.1 (stage is global).
- **Evidence:** `client/canvas/groups/environment.mjs:105, 162, 185`: the live, animated value is `canvas.environment.darknessLevel`, announced by the `darknessChange` event; the document field is the target only.
- **Failure scenario:** darkness transition animates on the map while busts snap; a GM previewing another scene tints the busts differently from players; with the canvas disabled `canvas.environment` is undefined.
- **Fix:** read `canvas.environment?.darknessLevel`, listen to `darknessChange` (re-bind on `canvasReady`), and default to no tint without a canvas.

## B14. [minor] `clearOnSceneChange`, orphan entries, spoilers

- **Proposal:** §2.1.
- **Failure scenarios:** every client sees `updateScene {active:true}`; without a single executor two GMs both clear. Entries for deleted actors/tokens stay in `order`. The world setting and actor art flags are readable by every player, so the GM cannot pre-stage a hidden NPC or keep a "mystery" image secret (art paths visible in the console).
- **Fix:** run the clear only on the designated writer; prune on `deleteActor`/`deleteToken`; if hidden pre-staging is wanted, add `entries[uuid].hidden` and don't put spoiler paths in flags players can read (or accept and document it).

## B15. [minor] First write is a `create`

- **Evidence:** `client/helpers/client-settings.mjs:296-300`: with no Setting document yet, `set` calls `Setting.create`. Two writers during a handoff on a fresh world can both try to create `moinens-talking-heads.stage` (server-side uniqueness handling not verified here).
- **Fix:** the designated writer writes the default once at `ready` if the document is missing; all later writes are updates.

---

Unverified in this review: server-side behaviour of concurrent `Setting.create` for the same key; whether ai-gen's `portrait.mjs` can render into a host element it did not create (only the depth index was read).
