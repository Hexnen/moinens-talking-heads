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
