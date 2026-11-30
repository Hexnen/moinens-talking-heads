// Discord voice focus, part of voice.mjs (cleanup TH-18): the writer's map + broadcast over the module bus (S4), applying it on every
// client, "speak as", the acting-page check and the hooks.
import { readStage } from "./writer.mjs";
import { sendMessage, writerId, actingTab, isWriterUser } from "./th-sync.mjs";
import { cleanUserMap, voiceEntries, sameIds, cleanVoiceIds } from "./voice-core.mjs";
import {
  setting, speakAsByUser, isReady, out, amWriter, bridge, activity, THROTTLE_MS, KEEPALIVE_MS, recv, STALE_MS, api, HOOK, ENTRY_ID, RECHECK_MS
} from "./voice.mjs";
import { syncConnection } from "./voice-bridge.mjs";

let mySpeakAs = null;
// The writer user may have several pages open (two tabs, two browsers): only its ACTING page (th-sync.mjs) runs the
// bot bridge, broadcasts and collects the GMs' "speak as" choices; two pages broadcasting different lists made the heads
// flicker for everyone (bughunt r5). False until the election has answered (checkActing).
let actingHere = false;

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

function send() {
  if (!amWriter()) { stopBroadcast(); return; } // the role moved while a send / keepalive was pending (wave-2 M2)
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
 */
function stopBroadcast() {
  clearTimeout(out.timer); out.timer = null;
  clearTimeout(out.keepalive); out.keepalive = null;
  if (!out.ids.length) return;
  out.ids = [];
  sendMessage("voice", { ids: [] });
  if (recv.from === game.user.id) applyVoice([], null);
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

// ------------------------------------------------------------------------------------------------ acting page

let checking = null, checkAgain = false, recheck = null;
/** Ask the tab election whether this page acts for its user; on a change, connect / disconnect and broadcast or stop. */
function checkActing() {
  if (checking) { checkAgain = true; return checking; }
  clearTimeout(recheck); recheck = null;
  checking = actingTab().catch(() => false).then((yes) => {
    checking = null;
    if (yes !== actingHere) {
      actingHere = yes;
      askSpeakAsIfNewWriter();
      syncConnection();
      recompute();
    }
    // a sibling page that closed without a word is only found by asking again (the election pings it then)
    if (!yes && game.user.isGM && isWriterUser()) recheck = setTimeout(checkActing, RECHECK_MS);
    if (checkAgain) { checkAgain = false; checkActing(); }
  });
  return checking;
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
  if (!actingHere) checkActing(); // the writer role may have come to this user
  askSpeakAsIfNewWriter();
  syncConnection();
  if (amWriter()) {
    if (!connected) speakAsByUser.delete(user.id);
    else if (out.ids.length) { clearTimeout(out.keepalive); send(); } // late joiner gets the current list now
    recompute();
  } else if (game.user.isGM && mySpeakAs) {
    sendMessage("speakAs", { id: mySpeakAs }); // the writer may have changed
  }
}

// shared with the other parts of the voice.mjs split (cleanup TH-18)
export { actingHere, speakAs, mySpeakAs, onSocket, askSpeakAsIfNewWriter, onStageChanged, onUserConnected, checkActing, recompute };
