// Talking Heads on the shared sync library moinen-sync (scripts/shared/sync/: a byte-identical copy of
// Data/dev-shared/moinen-sync/src, written by its sync.mjs; never edit the copy). Design: Data/dev-shared/sync-primitives.md.
// It replaced this module's own tab election (tab-leader.mjs) and the three hand-written "ask the writer" paths:
//   S.page   one acting page per user (the user may be logged in on two tabs / two browsers / an agent's browser): the old
//            actingTab() / siblingStaysSilent() / onTabsChanged()
//   S.role   the stage writer: the active user with the highest role who may modify world settings (the old stageWriter(),
//            same rule as game.users.getDesignatedUser)
//   S.rpc    a request to the writer's acting page over CONFIG.queries; on the writer's own acting page it runs locally,
//            through the same queue; a page of the writer user that does not act sends it to the acting page
// Every query family (op / show / expr) has its own role name with the same policy, so each keeps its own queue on the
// writer, as before; the expression handler runs outside any queue (its per-user throttle waits, then it writes through the
// stage's queue), so one player's burst never holds up another's.
// Stage 6b (sync-primitives.md §16) moved the rest onto the library:
//   writerNow / writerPage / onWriterChange   the role "stage" as a PAGE (writer user AND its acting page): the Discord voice bridge
//                                             (no own acting flag, no 10 s re-check: cleanup TH-4)
//   writerDuty                                start-up work also on a page that BECOMES the writer page (owed depth maps, "Własny":
//                                             cleanup TH-10/11)
//   confirmPage                               the fence (S1 page.confirm) before a paid depth order, a bridge connection, a voice
//                                             broadcast of a page that may have slept
//   followOtherTabs                           S9 watch: a client setting changed in another tab runs its onChange here too
// ALL PAGES OF A TABLE MUST RUN THE SAME VERSION of this module (query payloads, the bus envelope, the page protocol).
import { sync } from "./shared/sync/index.mjs";
import { MODULE_ID } from "./constants.mjs";

export const STAGE_ROLE = "stage";
// "set" shares the "op" role, so it shares op's queue on the writer: ops and sets of one page keep their order
export const ROLES = Object.freeze({ op: STAGE_ROLE, set: STAGE_ROLE, show: "stage.show", expr: "stage.expr" });
/** How long a caller waits for the writer (ms); the library adds its own guard after it. */
export const WRITER_TIMEOUT = 8000;
const WRITER_POLICY = { designated: (u) => !!u.hasPermission?.("SETTINGS_MODIFY") };

let S = null;
/** The module's sync handles; the first call (in init) builds them and defines the writer roles. */
export function th() {
  if (S) return S;
  const s = sync(MODULE_ID);
  for (const name of new Set(Object.values(ROLES))) s.role.define(name, WRITER_POLICY);
  return (S = s);
}
export const registerSync = () => { th(); };

/** Is this the one page of its user that acts? (waits for the election's settle window) */
export const actingTab = () => th().page.acting();
/** Call fn when this user's set of pages or the acting page changed. */
export const onTabsChanged = (fn) => th().page.onChange(() => fn());
/** The stage writer's user id, or null when nobody online may modify world settings. Per USER: the writer user may
 *  have several pages, so whoever acts on it also asks actingTab() (or goes through rpc, which does). */
export const writerId = () => th().role.holderId(STAGE_ROLE);
export const isWriterUser = () => { const id = writerId(); return !!id && id === game.user?.id; };
/** The stage writer as a User, or null. */
export const stageWriter = () => { const id = writerId(); return id ? game.users?.get?.(id) ?? { id } : null; };

// Stage 6b (sync-primitives.md §16): the writer PAGE, not only the writer user. The role "stage" is "mine" on exactly one page:
// the acting page (S1) of the writer user. Every duty of the module that must run once (the Discord voice bridge, start-up
// work) asks these instead of its own isWriterUser() && actingTab() pair and its own re-check timer.
/** This page is the stage writer's acting page, now (no waiting; false during the election's settle window). */
export const writerNow = () => th().role.isMineNow(STAGE_ROLE);
/** The same after the settle window (re-checked after the wait). */
export const writerPage = () => th().role.isMine(STAGE_ROLE);
/** fn({userId, mine}) whenever the writer user or "mine" changes (a writer page crashed / froze / closed, a GM came or went,
 *  a role change, D19 stale page). The library re-evaluates on userConnected, updateUser, the page election and every 2 s. */
export const onWriterChange = (fn) => th().role.onChange(STAGE_ROLE, fn);
/** catchUp() on the page that BECOMES the writer page (its own start-up after the settle window included); must be idempotent.
 *  Queued one at a time per duty. -> off() */
export function writerDuty(catchUp) {
  const d = th().role.duty(STAGE_ROLE, { catchUp: async () => { try { await catchUp(); } catch (e) { console.warn(`${MODULE_ID} | writer catch-up`, e); } } });
  return () => d.stop();
}
/**
 * FENCE before work that must not run on two pages (a paid order, a bridge connection): this page still is the writer page,
 * checked NOW with a round trip to the user's other pages (S1 page.confirm, D20). A page that was frozen learns here that a
 * sibling took over. confirm() answers false in the round in which it drops a silent sibling while this page still acts, so it
 * is asked again (at most 3 rounds) while the role stays here (as IPU D42, maps D46, ai-gen D53). `role` null = only the page:
 * this page is still its user's acting page (work queued on any GM's acting page). -> Promise<boolean>
 */
export async function confirmPage(role = STAGE_ROLE) {
  const S = th();
  const still = () => (role ? S.role.isMineNow(role) : S.page.actingNow());
  for (let round = 0; round < 3; round++) {
    if (!still()) return false;
    let ok;
    try { ok = await (S.page.confirm ? S.page.confirm() : S.page.acting()); } catch { return false; }
    if (ok) return still();
  }
  return false;
}
/** S9: the library's settings (get / cached / watch, incl. a client setting changed in ANOTHER tab of this browser). */
export const settingsLib = () => th().settings;

/** Register a writer-side query handler (every client, in init). fn(data, {sender, requestId, local}). queue: false =
 *  not in the role's queue (the expression handler waits in its per-user throttle and writes through the stage queue).
 *  idempotent (moinen-sync 0.2.0, D17): running it twice does no harm (absolute values, nothing added). Only then may a
 *  request whose acting page died or reloaded mid-run run again on the sibling that takes over (else "interrupted"), and
 *  only then is a timeout retried at a new writer. Marked: "set" and "expr" (absolute patches). NOT "op" (its show adds
 *  an entry with a new id, its hide answers noEntry the second time) and NOT "show" (plays a spectacle, stamps playedAt). */
export function handleWriter(name, fn, { auth, queue = true, idempotent = false } = {}) {
  th().rpc.handle(name, fn, { role: ROLES[name], auth, queue, idempotent });
}
/** Ask the writer (the writer's acting page runs it locally). Rejects with the handler's error or a library code:
 *  noWriter, notWriter, notPermitted, timeout, ... */
export function askWriter(name, data, opts = {}) {
  return th().rpc.ask(name, data, { timeout: WRITER_TIMEOUT, ...opts });
}

// The module socket has ONE listener: the library's S4 bus (cleanup TH-5). Envelope {ms:"bus", t, page, boot, n, body}; this
// page's own messages are dropped by page id (a sibling page of the same user still receives them, as a raw broadcast did) and
// a message Foundry replays before "ready" is handled once. Nothing else of the module listens on game.socket.
/** Listen for `type` on the module socket: fn(body, {sender, page}). from: "any" | "gm" (sender user is a GM, checked against
 *  the server's sender id) | "sameUser". Returns off(). */
export const onMessage = (type, fn, opts) => th().bus.on(type, fn, opts);
/** Send `type` with `body` to every other page (all users; this user's other pages too). */
export const sendMessage = (type, body) => th().bus.emit(type, body);

/**
 * S9 (stage 6b): a CLIENT setting of this module changed in ANOTHER tab of this browser runs its registered onChange here too.
 * Foundry runs a client setting's onChange only in the tab that wrote it (F10 [K] client-settings.mjs:312-329; bughunt R5-71):
 * the stage height / hide / reduced motion / spectacle mode stayed stale in the other tab, and the voice bridge on the writer
 * page did not reconnect when the GM enabled it or changed its port / secret in another tab. The library's watch hears the
 * `storage` event (source "storage", only in the OTHER tabs, never in the writing one: no double call). Call once, at ready
 * (every client setting is registered by then). -> off()
 */
export function followOtherTabs(ns = MODULE_ID) {
  const conf = globalThis.game?.settings?.settings;
  if (!conf) return () => {};
  const keys = [...conf.values()].filter((c) => c?.namespace === ns && c.scope === "client" && typeof c.onChange === "function").map((c) => `${ns}.${c.key}`);
  if (!keys.length) return () => {};
  return settingsLib().watch(keys, (key, value, { source }) => {
    if (source !== "storage") return;
    try { conf.get(key)?.onChange?.(value, {}, null); } catch (e) { console.warn(`${MODULE_ID} | ${key} changed in another tab`, e); }
  });
}
