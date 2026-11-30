// One acting page per user (bughunt r4). Since the sync pilot TH's own tab-leader.mjs is gone: the same scenarios now run
// against the election core of the vendored moinen-sync copy (scripts/shared/sync/election.mjs, PageElection; field `tab` is
// `id`, hello = start(), a reconnect = reconnected(), messages {ms: "page", t}). The library's own tests (multi-page
// simulator) live in Data/dev-shared/moinen-sync/test. Run from the module folder: node dev/test-tab-leader.mjs
import assert from "node:assert/strict";
import { PageElection, leaderOf } from "../scripts/shared/sync/election.mjs";

let passed = 0;
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const SETTLE = 40, PING = 60;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A fake module socket: a message goes to every OTHER connected page, stamped with the sender's user id. */
function bus() {
  const pages = new Set();
  return {
    pages,
    page(user, tab, born) {
      const p = { up: true };
      p.e = new PageElection({ id: tab, born, user, settleMs: SETTLE, pingMs: PING, watchMs: 0,
        emit: (m) => { if (!p.up) return; for (const q of pages) if (q !== p && q.up) setTimeout(() => q.up && q.e.receive(structuredClone(m), user), 1); } });
      pages.add(p);
      return p;
    }
  };
}
const actingCount = async (ps) => (await Promise.all(ps.map((p) => p.e.acting()))).filter(Boolean).length;

test("leaderOf: the oldest page, ties by id", () => {
  assert.equal(leaderOf([{ id: "b", born: 5 }, { id: "a", born: 9 }]).id, "b");
  assert.equal(leaderOf([{ id: "z", born: 5 }, { id: "c", born: 5 }]).id, "c");
  assert.equal(leaderOf([]), null);
});

test("one page alone acts (after the settle window)", async () => {
  const b = bus(), a = b.page("U", "a", 1);
  a.e.start();
  const t0 = Date.now();
  assert.equal(await a.e.acting(), true);
  assert.ok(Date.now() - t0 >= SETTLE - 5, "waited for the siblings' answers");
});

test("two pages started together: exactly one acts, the older one", async () => {
  const b = bus(), a = b.page("U", "a", 100), c = b.page("U", "c", 200);
  a.e.start(); c.e.start();
  assert.equal(await a.e.acting(), true);
  assert.equal(await c.e.acting(), false);
  for (let i = 0; i < 3; i++) assert.equal(await actingCount([a, c]), 1);
});

test("a page opened later never takes over", async () => {
  const b = bus(), a = b.page("U", "a", 100);
  a.e.start(); await a.e.acting();
  const late = b.page("U", "late", 50 + 1000);
  late.e.start();
  assert.equal(await late.e.acting(), false);
  assert.equal(await a.e.acting(), true);
});

test("the acting page closes without a bye: the sibling takes over after one unanswered ping", async () => {
  const b = bus(), a = b.page("U", "a", 100), c = b.page("U", "c", 200);
  a.e.start(); c.e.start();
  assert.equal(await actingCount([a, c]), 1);
  a.up = false; // crashed / disconnected
  const t0 = Date.now();
  assert.equal(await c.e.acting(), true);
  assert.ok(Date.now() - t0 >= PING - 5);
  assert.equal(await c.e.acting(), true, "and stays the acting page (no second wait)");
});

test("bye: the sibling acts at once", async () => {
  const b = bus(), a = b.page("U", "a", 100), c = b.page("U", "c", 200);
  a.e.start(); c.e.start();
  await actingCount([a, c]);
  a.e.bye(); a.up = false;
  await wait(5);
  const t0 = Date.now();
  assert.equal(await c.e.acting(), true);
  assert.ok(Date.now() - t0 < PING, "no ping wait");
});

test("other users' pages and spoofed user fields do not count", async () => {
  const b = bus(), a = b.page("U", "z", 300), other = b.page("V", "a", 1);
  a.e.start(); other.e.start();
  // a message claiming to be user U but stamped by the server as V
  a.e.receive({ ms: "page", t: "hello", user: "U", id: "spoof", born: 0 }, "V");
  a.e.receive({ ms: "page", t: "hello", user: "V", id: "spoof2", born: 0 }, "U");
  assert.equal(await a.e.acting(), true);
  assert.equal(await other.e.acting(), true, "the other user's own page acts for that user");
  assert.equal(a.e.peers.size, 0);
});

// D19 (moinen-sync 0.2.0): a page whose socket reconnected may have missed broadcasts (F18), so it turns "stale" and ranks
// after every fresh sibling; it acts again only when no fresh page of its user is alive. A reload cures it.
test("a page reconnecting turns stale and hands the role to a fresh sibling; an acting() asked before hello waits for it", async () => {
  const b = bus(), a = b.page("U", "a", 100), c = b.page("U", "c", 200);
  const early = c.e.acting();
  a.e.start(); await wait(5); c.e.start();
  assert.equal(await early, false);
  assert.equal(await a.e.acting(), true, "the older page acts before the reconnect");
  a.e.reconnected();
  assert.equal(a.e.stale, true);
  await wait(SETTLE + 10);
  assert.equal(await actingCount([a, c]), 1);
  assert.equal(await c.e.acting(), true, "the fresh (younger) sibling acts now");
  assert.equal(await a.e.acting(), false, "the stale page stays out while a fresh sibling lives");
  assert.equal(leaderOf([{ id: "a", born: 1, stale: true }, { id: "c", born: 2 }]).id, "c", "fresh before stale, whatever the age");
});

test("a stale page alone acts (no fresh sibling), and a stale page that reconnects again stays stale", async () => {
  const b = bus(), a = b.page("U", "a", 100), c = b.page("U", "c", 200);
  a.e.start(); c.e.start();
  assert.equal(await actingCount([a, c]), 1);
  a.e.reconnected();
  await wait(SETTLE + 10);
  assert.equal(await c.e.acting(), true);
  c.e.bye(); c.up = false;   // the fresh page closes
  await wait(5);
  assert.equal(await a.e.acting(), true, "the stale page acts when it is the only page of its user");
  a.e.reconnected();
  await wait(SETTLE + 10);
  assert.equal(a.e.stale, true);
  assert.equal(await a.e.acting(), true);
});

test("three pages: one acts; the oldest leaves, the next oldest acts", async () => {
  const b = bus(), p1 = b.page("U", "p1", 1), p2 = b.page("U", "p2", 2), p3 = b.page("U", "p3", 3);
  for (const p of [p1, p2, p3]) p.e.start();
  assert.equal(await actingCount([p1, p2, p3]), 1);
  p1.up = false;
  assert.deepEqual(await Promise.all([p2.e.acting(), p3.e.acting()]), [true, false]);
});

for (const [name, fn] of tests) {
  try { await fn(); passed++; console.log(`ok   ${name}`); }
  catch (e) { console.error(`FAIL ${name}\n`, e); process.exitCode = 1; }
}
console.log(`\n${passed}/${tests.length} passed`);
