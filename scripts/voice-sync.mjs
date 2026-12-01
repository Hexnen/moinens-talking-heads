// Discord voice focus, part of voice.mjs (cleanup TH-18): the writer's map + broadcast over the module bus (S4), applying it on every
// client, "speak as", the acting-page check and the hooks.
import { readStage } from "./writer.mjs";
import { sendMessage, writerId, confirmPage, th } from "./th-sync.mjs";
import { cleanUserMap, voiceEntries, sameIds, cleanVoiceIds } from "./voice-core.mjs";
import {
  setting, speakAsByUser, isReady, out, amWriter, bridge, activity, THROTTLE_MS, KEEPALIVE_MS, recv, STALE_MS, api, HOOK, ENTRY_ID
} from "./voice.mjs";
import { syncConnection } from "./voice-bridge.mjs";

let mySpeakAs = null;
// The writer user may have several pages open (two tabs, two browsers): only its ACTING page runs the bot bridge, broadcasts
// and collects the GMs' "speak as" choices; two pages broadcasting different lists made the heads flicker for everyone
// (bughunt r5). Since stage 6b that page is the moinen-sync role "stage" itself (th-sync.mjs writerNow / onWriterChange,
// cleanup TH-4): no own acting flag and no 10 s re-check timer; the library tells this page when it becomes or stops being
// the writer page (a sibling crashed, froze, closed; a GM came or went; a role change).

// ------------------------------------------------------------------------------------------------ writer: map + broadcast

function mapContext() {
  return {
    map: cleanUserMap(setting("discordUsers")),
    user: (uid) => {
      const u = game.users.get(uid);
      return u ? { isGM: u.isGM, characterUuid: u.character?.uuid ?? null } : null;
    },
    speakAs: (uid) => (uid === game.user.id ? mySpeakAs : speakAsByUser.get(uid) ?? null),
    state: readStage()
  };
}

/** Writer only: speaking Discord users -> entry ids; broadcast when the list changes (throttled). */
function recompute() {
  if (!isReady) return;
  clearTimeout(out.hold); out.hold = null;
  if (!amWriter()) { stopBroadcast(); return; }
  const now = Date.now();
  const ids = bridge.status === "on" ? voiceEntries(activity.active(now), mapContext()) : [];
  const next = activity.nextChangeAt();
  if (next !== null) out.hold = setTimeout(recompute, Math.max(10, next - now + 5));
  if (sameIds(ids, out.ids)) return;
  out.ids = ids;
  if (out.timer) return; // the pending send carries the newest list
  out.timer = setTimeout(() => { out.timer = null; send(); }, Math.max(0, out.lastSent + THROTTLE_MS - now));
}

// Stage 6b (sync-primitives.md §16): a page that was frozen (a tablet in a pocket, a throttled tab) wakes up still believing it is
// the writer page until its siblings' "gone" reaches it, and its keepalive timer (or the bot messages queued while it slept) fired
// a stale list at once: every client showed the old speaker again, from the writer USER, so receivers took it. While this user has
// other pages, a broadcast first confirms the writer page with a round trip to them (S1 page.confirm, D20) when the last
// confirmation is older than FRESH_MS (so at most one round trip per 2 s while someone talks); not confirmed = not sent.
const FRESH_MS = 2000, CONFIRM_RETRY_MS = 500;
let confirmedAt = -Infinity, confirming = false;
const peerCount = () => { try { return th().page.peers().length; } catch { return 0; } };
const hasSiblings = () => peerCount() > 0;
// A thawed page runs its backlog one task at a time: its own overdue ping timers can drop every sibling BEFORE their messages
// (the "gone" verdict among them) are handled; with no sibling left, the fence above has nobody to ask and says yes (seen live in
// the harness, suites/th.mjs V3: one stale list in 3 of 4 runs). So when the writer page LOSES ITS LAST SIBLING it does not
// broadcast for LONELY_WAIT_MS (one hello period of the election, WATCH_MS 5 s, plus a ping, PING_MS 2 s): a sibling that is
// alive says hello in that time, and a sibling that declared this page gone answers with "gone" (the role leaves, the deferred
// list is dropped silently). A sibling closed for real (bye) only delays this page's next list once. A page that takes over
// from a crashed sibling was not the writer while it had it, so it is not delayed.
const LONELY_WAIT_MS = 7000;
// "Was the writer page WHILE it still had siblings" (not "is the writer now": the library may announce the role before the page
// set, so a page taking over from a crashed sibling must not count as a writer that lost its siblings: harness V2).
let lostSiblingsAt = -Infinity, peersSeen = 0, writerWithPeers = false;
function pagesChanged() {
  const n = peerCount();
  if (peersSeen > 0 && n === 0 && writerWithPeers) lostSiblingsAt = Date.now();
  peersSeen = n;
  writerWithPeers = n > 0 && amWriter();
}

function send() {
  if (!amWriter()) { stopBroadcast(); return; } // the role moved while a send / keepalive was pending (wave-2 M2)
  pagesChanged(); // the page set may have changed in this same backlog, before its onChange event ran
  const lonely = lostSiblingsAt + LONELY_WAIT_MS - Date.now();
  if (lonely > 0) { if (!out.timer) out.timer = setTimeout(() => { out.timer = null; send(); }, lonely + 10); return; }
  if (hasSiblings() && Date.now() - confirmedAt > FRESH_MS) {
    if (confirming) return; // the confirmation under way sends the newest list
    confirming = true;
    confirmPage().catch(() => false).then((ok) => {
      confirming = false;
      if (ok) { confirmedAt = Date.now(); send(); }
      // still the writer page (a sibling dropped in this round, a slow answer): the list is not lost, ask again shortly
      else if (amWriter()) { if (!out.timer) out.timer = setTimeout(() => { out.timer = null; send(); }, CONFIRM_RETRY_MS); }
      else writerChanged(); // a sibling took over while this page slept: stop quietly (stopBroadcast), disconnect
    });
    return;
  }
  out.lastSent = Date.now();
  const ids = [...out.ids];
  sendMessage("voice", { ids });
  applyVoice(ids, game.user.id);
  clearTimeout(out.keepalive); out.keepalive = null;
  if (ids.length) out.keepalive = setTimeout(send, KEEPALIVE_MS);
}

/**
 * This client is not (or no longer) the stage writer: nothing of its own may go out any more (wave-2 M2: a GM who lost
 * the role kept re-sending its last list every 5 s, forever). Pending send and keepalive are dropped; a list it was
 * still broadcasting is closed with ONE empty list (receivers accept that from the sender whose list they show), and
 * its own copy is cleared, so the new writer's list (or none) takes over.
 * Stage 6b: when the role stayed with THIS user (another page of it took over: a crash, a freeze, a reload), nothing is sent:
 * receivers take lists by user, so this page's closing list would wipe what the new writer page shows; the new page closes a
 * list it inherits itself (announceTakeover).
 */
function stopBroadcast() {
  clearTimeout(out.timer); out.timer = null;
  clearTimeout(out.keepalive); out.keepalive = null;
  if (!out.ids.length) return;
  out.ids = [];
  if (writerId() === game.user.id) return;
  sendMessage("voice", { ids: [] });
  if (recv.from === game.user.id) applyVoice([], null);
}

/** This page just became the writer page while the clients show a list sent by ANOTHER page of this user (it crashed, froze or
 *  reloaded): that list is stale now; close it at once (the bot's next speaking events bring the real one) instead of letting
 *  receivers hold it until STALE_MS (stage 6b). */
function announceTakeover() {
  if (!amWriter() || recv.from !== game.user.id || !recv.ids.length || out.ids.length) return;
  confirmedAt = Date.now(); // just elected; the library's settle / takeover already asked the siblings
  sendMessage("voice", { ids: [] });
  applyVoice([], game.user.id);
}

// ------------------------------------------------------------------------------------------------ every client: apply

function applyVoice(ids, from) {
  recv.from = from;
  clearTimeout(recv.stale); recv.stale = null;
  if (ids.length) recv.stale = setTimeout(() => applyVoice([], null), STALE_MS);
  if (sameIds(ids, recv.ids)) return;
  recv.ids = ids;
  api()?.setVoice(ids[0] ?? null);
  Hooks.callAll(`${HOOK}.voice`, [...ids]);
  markSpeaking();
}

/** `is-speaking` on every speaking head (styling belongs to the stage CSS). */
function markSpeaking() {
  const on = new Set(recv.ids);
  for (const el of document.querySelectorAll("#mth-stage [data-entry]")) el.classList.toggle("is-speaking", on.has(el.dataset.entry));
}

function onSocket(payload, senderId) {
  if (!payload || typeof payload !== "object") return;
  const sender = game.users.get(senderId);
  if (payload.t === "voice") {
    if (!sender?.isGM) return; // sender comes from the server, never from the payload
    const ids = cleanVoiceIds(payload);
    // only the stage writer's list counts; a GM that lost the role may still close the list it was showing (M2)
    if (senderId !== writerId() && !(ids.length === 0 && senderId === recv.from)) return;
    applyVoice(ids, senderId);
  } else if (payload.t === "speakAs") {
    if (senderId === game.user.id) { adoptSpeakAs(payload.id); return; } // another page of this user (bughunt r5)
    if (!sender?.isGM || !amWriter()) return;
    speakAsByUser.set(senderId, typeof payload.id === "string" && ENTRY_ID.test(payload.id) ? payload.id : null);
    recompute();
  } else if (payload.t === "speakAsAsk") {
    // a (new) writer collects the choices it may have missed while it was still loading (bughunt r4)
    if (!sender?.isGM || !game.user.isGM || amWriter() || senderId !== writerId() || !mySpeakAs) return;
    sendMessage("speakAs", { id: mySpeakAs });
  }
}

/**
 * Writer: ask every GM for its "speak as" choice when this client becomes the writer (at ready, or when the role moves
 * here). A choice another GM re-sent on the userConnected edge reaches a reloading writer before its socket listener
 * exists (it is added at ready) and was lost for good; the ask comes from the writer once it listens (bughunt r4).
 */
let wasWriter = false;
function askSpeakAsIfNewWriter() {
  const now = amWriter();
  if (now && !wasWriter) sendMessage("speakAsAsk", {});
  wasWriter = now;
}

// ------------------------------------------------------------------------------------------------ speak as

/** GM: who the GM's own Discord voice speaks as (entry id), or null for the narrator (no focus). One choice per user:
 *  it also goes to this user's other pages (the acting one may be another page: bughunt r5). */
function speakAs(id = null) {
  if (!game.user.isGM) throw new Error("notPermitted");
  const next = typeof id === "string" && readStage().entries[id] ? id : null;
  if (next === mySpeakAs) return next;
  mySpeakAs = next;
  if (amWriter()) recompute();
  sendMessage("speakAs", { id: next }); // the writer, and this user's other pages
  Hooks.callAll(`${HOOK}.speakAs`, next);
  return next;
}

/** A choice made on another page of this user. */
function adoptSpeakAs(id) {
  if (!game.user.isGM) return;
  const next = typeof id === "string" && ENTRY_ID.test(id) && readStage().entries[id] ? id : null;
  if (next === mySpeakAs) return;
  mySpeakAs = next;
  if (amWriter()) recompute();
  Hooks.callAll(`${HOOK}.speakAs`, next);
}

// ------------------------------------------------------------------------------------------------ writer page

/** The writer page may have moved (here or away): connect / disconnect, collect the choices, broadcast or stop. Idempotent:
 *  called on every role change event of the library, at ready and on userConnected. */
let wasWriterPage = false;
function writerChanged() {
  if (!isReady) return;
  pagesChanged(); // before the role state is read: see writerWithPeers
  const now = amWriter(), became = now && !wasWriterPage;
  wasWriterPage = now;
  if (!now) lostSiblingsAt = -Infinity; // the wait belongs to this writer term; a later takeover starts clean
  askSpeakAsIfNewWriter();
  syncConnection();
  recompute();
  if (became) announceTakeover();
}

// ------------------------------------------------------------------------------------------------ hooks

function onStageChanged(state) {
  if (mySpeakAs && !state.entries[mySpeakAs]) speakAs(null);
  for (const [uid, id] of speakAsByUser) if (id && !state.entries[id]) speakAsByUser.set(uid, null);
  recompute();
  requestAnimationFrame(markSpeaking); // after the stage re-rendered its heads
}

function onUserConnected(user, connected) {
  if (!connected && user.id === recv.from) applyVoice([], null);
  writerChanged(); // the writer role may have come to this page or gone from it
  if (amWriter()) {
    if (!connected) speakAsByUser.delete(user.id);
    else if (out.ids.length) { clearTimeout(out.keepalive); send(); } // late joiner gets the current list now
    recompute();
  } else if (game.user.isGM && mySpeakAs) {
    sendMessage("speakAs", { id: mySpeakAs }); // the writer may have changed
  }
}

// shared with the other parts of the voice.mjs split (cleanup TH-18)
export { speakAs, mySpeakAs, onSocket, askSpeakAsIfNewWriter, onStageChanged, onUserConnected, writerChanged, recompute, pagesChanged };
