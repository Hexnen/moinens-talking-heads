// One-time migration of old characters to WebP (D264; owner 2026-12-02: "everything should be WebP unless we really need
// PNG"). The plan (which paths, how to rewrite, how to check) is pure in webp.mjs; this file does the Foundry side.
//
//  - Who: one page only, the stage writer's acting page (writerDuty, as the owed depth maps), and only a GM who may upload.
//    It starts START_DELAY_MS after that page takes the role, so it never slows the start-up of a session.
//  - What: every actor whose art flag points at PNG pictures this module made (sets/, strips/, poses/; never a raw, never a
//    depth map, never a file from elsewhere). Each picture gets a WebP twin next to it (same stem, kind as new pictures:
//    cutouts and strip bands q0.95, keyed pictures lossless). The flag is rewritten ONLY after the twin was uploaded, read
//    back byte for byte as encoded, decoded to the same size, alpha equal on every pixel and colour within the limits
//    (verifyPixels, D265). Busts on stage showing a rewritten expression get the new file (refreshStage).
//  - Safety: an actor that is being generated (progress), has a batch in flight or an approved depth map not ordered yet is
//    skipped (a depth result is matched by the keyed picture's path) and tried again at the next start-up. Nothing is ever
//    deleted or tombstoned: the old PNGs stay, and the report lists the ones no flag uses any more, with their total size,
//    for the owner to approve (D264).
//  - Idempotent and versioned: world setting `webpMigration` {v, tries, at, converted, failed, skipped, removable, ...}.
//    v = MIGRATION_VERSION once a run finished with nothing left to retry; a run that had to skip (busy, network) counts a
//    try and stops after MIGRATION_MAX_TRIES. A picture already pointing at WebP is not a target any more, so a repeated
//    run only does what is left. Console: game.modules.get("moinens-talking-heads").api.dev.webpReport() / .webpMigrate().
import { MODULE_ID, STAGE_SETTING } from "../constants.mjs";
import { normalizeArt, SET } from "./art.mjs";
import { writeArt, refreshStage } from "./art-write.mjs";
import { aigen, aigenLib, uploadFile, progress, route } from "./generate.mjs";
import { pendingBatches } from "./gen-run.mjs";
import { writerDuty, confirmPage } from "../th-sync.mjs";
import {
  encodeWebp, pngTargets, swapPaths, webpPathOf, verifyPixels, mentions, isPng, MIGRATION_VERSION, MIGRATION_MAX_TRIES, KIND_ENCODING
} from "./webp.mjs";

export const MIGRATION_SETTING = "webpMigration";
const SHOW_SETTING = "spectacle";   // spectacle/player.mjs SHOW_SETTING (not imported: that file is heavy)
const START_DELAY_MS = 20_000;

const L = (key, data, fallback) => {
  const k = `MTH.Webp.${key}`;
  if (game.i18n?.has?.(k)) return game.i18n.format(k, data);
  return fallback.replace(/\{(\w+)\}/g, (_, n) => String(data?.[n] ?? ""));
};
const mb = (bytes) => `${(bytes / 1048576).toFixed(1)} MB`;
const getSetting = (k, d = null) => { try { return game.settings.get(MODULE_ID, k) ?? d; } catch { return d; } };

/** init: the world setting; ready: the duty on the writer page (GM only). */
export function registerWebpMigration() {
  game.settings.register(MODULE_ID, MIGRATION_SETTING, { scope: "world", config: false, type: Object, default: {} });
  Hooks.once("ready", () => {
    if (!game.user?.isGM) return;
    writerDuty(() => { scheduleWebpMigration(); });
  });
}

let timer = null;
let running = null;
function scheduleWebpMigration() {
  const st = getSetting(MIGRATION_SETTING, {});
  if ((st.v ?? 0) >= MIGRATION_VERSION || (st.tries ?? 0) >= MIGRATION_MAX_TRIES) return;
  clearTimeout(timer);
  // D268: the role may have moved to another page (a second GM tab) during the delay; that page scheduled its own run, so
  // this one runs only if it still is the writer's acting page NOW (the fence, as the owed depth maps: gen-depth.mjs)
  timer = setTimeout(async () => {
    try { if (await confirmPage()) await runWebpMigration(); } catch (e) { console.error(`${MODULE_ID} | WebP migration`, e); }
  }, START_DELAY_MS);
}

/** Why this actor's files must wait, or "". */
function busyReason(actor) {
  if (progress.get(actor.uuid)?.size) return "generating";
  try { if (pendingBatches(actor.uuid).length) return "batch"; } catch { /* no ai-gen batch API */ }
  const art = normalizeArt(actor.getFlag(MODULE_ID, "art"));
  if (Object.values(art.sets[SET].items).some((it) => it.depthPending)) return "depthPending";
  return "";
}

/** Straight RGBA of a picture blob (decoded the same way for the PNG and its twin, so they compare). */
async function pixelsOf(blob) {
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: "none", colorSpaceConversion: "none" });
  try {
    const w = bmp.width, h = bmp.height;
    const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    return { data: g.getImageData(0, 0, w, h).data, w, h };
  } finally { bmp.close?.(); }
}
const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

/** One PNG -> its verified WebP twin. -> {to, from, kind, bytesOld, bytesNew, check} | {error, permanent, orphan?}
 *  (orphan = a twin that was uploaded but failed the check: unused, left on disk like the PNG; the report names it) */
async function convertOne(t) {
  const res = await fetch(route(t.path), { cache: "no-store" });
  if (!res.ok) return { error: `HTTP ${res.status}`, permanent: res.status === 404 };
  const blob = await res.blob();
  if (!isPng(new Uint8Array(await blob.slice(0, 8).arrayBuffer()))) return { error: "not a PNG", permanent: true };
  const src = await pixelsOf(blob);
  const webp = await encodeWebp(src.data, src.w, src.h, t.kind);
  if (!webp) return { error: "this browser made no WebP", permanent: false };
  const to = webpPathOf(t.path);
  const cut = to.lastIndexOf("/");
  const up = await uploadFile(to.slice(0, cut), new File([webp], to.slice(cut + 1), { type: "image/webp" }));
  // read back: the server must serve exactly what was encoded (local-media-optimizer left it alone: optimized: true)
  const back = await fetch(route(up), { cache: "no-store" });
  if (!back.ok) return { error: `read back: HTTP ${back.status}`, permanent: false, orphan: up };
  const got = new Uint8Array(await back.arrayBuffer());
  if (!sameBytes(got, new Uint8Array(await webp.arrayBuffer()))) return { error: "the file read back differs from the one uploaded", permanent: false, orphan: up };
  const out = await pixelsOf(new Blob([got], { type: "image/webp" }));
  if (out.w !== src.w || out.h !== src.h) return { error: `size ${out.w}x${out.h} != ${src.w}x${src.h}`, permanent: true, orphan: up };
  const v = verifyPixels(src.data, out.data, { lossless: KIND_ENCODING[t.kind] === "lossless" });
  if (!v.ok) return { error: `check failed: ${v.why} (alpha ${v.alphaDiff} px, mean ${v.mean}, p99 ${v.p99}, max ${v.max})`, permanent: true, orphan: up };
  return { to: up, from: t.path, kind: t.kind, bytesOld: blob.size, bytesNew: webp.size, check: { mean: v.mean, p99: v.p99, max: v.max } };
}

/**
 * Run the migration now. opts.force: run even when the setting says it is done / gave up. opts.dryRun: only list what
 * would be converted (no upload, no flag or setting write). -> the report (also stored in the setting unless dryRun)
 */
export async function runWebpMigration({ force = false, dryRun = false } = {}) {
  if (running) return running;
  running = (async () => {
    if (!game.user?.isGM) return null;
    const prev = getSetting(MIGRATION_SETTING, {}) ?? {};
    if (!force && !dryRun && ((prev.v ?? 0) >= MIGRATION_VERSION || (prev.tries ?? 0) >= MIGRATION_MAX_TRIES)) return prev;
    if (dryRun) return planOnly();
    // ai-gen's upload helpers (the same as for every generated picture); without them: nothing, no try counted
    if (!aigen() || (typeof game.user.can === "function" && !game.user.can("FILES_UPLOAD"))) {
      console.info(`${MODULE_ID} | WebP migration waits: needs Moinen's AI Gen active and a GM who may upload files`);
      return null;
    }
    await aigenLib();
    const t0 = Date.now();
    const converted = new Map((prev.converted ?? []).map((c) => [c.from, c]));
    const cache = new Map();
    const failed = [], skipped = [];
    let actorsDone = 0;
    for (const actor of game.actors ?? []) {
      const raw = actor.getFlag(MODULE_ID, "art");
      if (raw === undefined) continue;
      const targets = pngTargets(normalizeArt(structuredClone(raw)));
      if (!targets.length) continue;
      let busy = busyReason(actor);
      if (busy) { skipped.push({ actor: actor.name, uuid: actor.uuid, reason: busy, files: targets.length }); continue; }
      const map = {};
      for (const t of targets) {
        let r = cache.get(t.path);
        if (!r) {
          try { r = await convertOne(t); } catch (e) { r = { error: String(e?.message ?? e), permanent: false }; }
          cache.set(t.path, r);
        }
        if (r.to) { map[t.path] = r.to; converted.set(r.from, r); }
        else failed.push({ path: t.path, actor: actor.name, error: r.error, permanent: !!r.permanent, ...(r.orphan ? { orphan: r.orphan } : {}) });
      }
      if (!Object.keys(map).length) continue;
      busy = busyReason(actor);   // something started while the files were converted
      if (busy) { skipped.push({ actor: actor.name, uuid: actor.uuid, reason: busy, files: targets.length }); continue; }
      let keys = [];
      await writeArt(actor, (a) => { const s = swapPaths(a, map); keys = s.keys; return s.changed ? s.art : null; });
      actorsDone++;
      for (const k of keys) await refreshStage(actor, k);
    }
    // the old PNGs no actor's art flag mentions any more (the owner may remove them; nothing here deletes)
    const flags = (game.actors?.contents ?? [...(game.actors ?? [])]).map((a) => a.getFlag(MODULE_ID, "art")).filter((f) => f !== undefined);
    const stage = getSetting(STAGE_SETTING, {}), show = getSetting(SHOW_SETTING, {});
    const removable = [...converted.values()].filter((c) => !flags.some((f) => mentions(f, c.from)))
      .map((c) => ({ path: c.from, bytes: c.bytesOld, webp: c.to, ...(mentions(stage, c.from) || mentions(show, c.from) ? { inUse: true } : {}) }));
    const retry = skipped.length || failed.some((f) => !f.permanent);
    const report = {
      v: retry ? (prev.v ?? 0) : MIGRATION_VERSION, tries: retry ? (prev.tries ?? 0) + 1 : 0, at: Date.now(), ms: Date.now() - t0,
      actors: actorsDone, converted: [...converted.values()], failed, skipped, removable,
      removableBytes: removable.reduce((s, r) => s + (r.bytes || 0), 0),
      webpBytes: [...converted.values()].reduce((s, c) => s + (c.bytesNew || 0), 0)
    };
    await game.settings.set(MODULE_ID, MIGRATION_SETTING, report);
    announce(report, converted.size - (prev.converted?.length ?? 0));
    return report;
  })();
  try { return await running; } finally { running = null; }
}

/** dryRun: the PNGs that would be converted, by actor, with their sizes (no writes). */
async function planOnly() {
  const files = new Map(), actors = [];
  for (const actor of game.actors ?? []) {
    const raw = actor.getFlag(MODULE_ID, "art");
    if (raw === undefined) continue;
    const targets = pngTargets(normalizeArt(structuredClone(raw)));
    if (!targets.length) continue;
    actors.push({ actor: actor.name, files: targets.length, busy: busyReason(actor) });
    for (const t of targets) {
      if (files.has(t.path)) continue;
      let bytes = 0;
      try { const r = await fetch(route(t.path), { method: "HEAD", cache: "no-store" }); bytes = Number(r.headers.get("content-length")) || 0; } catch { /* unknown */ }
      files.set(t.path, { ...t, bytes });
    }
  }
  const list = [...files.values()];
  return { dryRun: true, actors, files: list, bytes: list.reduce((s, f) => s + f.bytes, 0) };
}

function announce(report, fresh) {
  const n = report.converted.length;
  if (fresh > 0 || report.failed.length) {
    console.info(`${MODULE_ID} | WebP migration: ${n} picture(s) converted, ${report.actors} character(s) rewritten in ${report.ms} ms; ` +
      `${report.removable.length} old PNG file(s), ${mb(report.removableBytes)}, are no longer used and may be removed (nothing was deleted)`);
    if (report.removable.length) console.table(report.removable.map((r) => ({ path: r.path, MB: +(r.bytes / 1048576).toFixed(2), webp: r.webp, inUse: !!r.inUse })));
    if (report.failed.length) console.warn(`${MODULE_ID} | WebP migration: kept as PNG`, report.failed);
  }
  if (report.skipped.length) console.info(`${MODULE_ID} | WebP migration: waiting for`, report.skipped);
  if (fresh > 0) {
    ui.notifications?.info(L("Done", { n: fresh, size: mb(report.removableBytes), count: report.removable.length },
      "Talking Heads: {n} picture(s) converted to WebP. {count} old PNG file(s) ({size}) are no longer used and can be removed; nothing was deleted. List: game.modules.get(\"moinens-talking-heads\").api.dev.webpReport()"), { permanent: true });
  }
  if (report.skipped.length && report.tries >= MIGRATION_MAX_TRIES) {
    ui.notifications?.warn(L("GaveUp", { n: report.skipped.length },
      "Talking Heads: the WebP conversion of {n} character(s) was skipped several times (generation in progress); run api.dev.webpMigrate() to try again."));
  }
}

/** The stored report (console helper); also prints the removable list. */
export function webpReport() {
  const r = getSetting(MIGRATION_SETTING, {}) ?? {};
  if (r.removable?.length) console.table(r.removable.map((x) => ({ path: x.path, MB: +(x.bytes / 1048576).toFixed(2), webp: x.webp, inUse: !!x.inUse })));
  console.info(`${MODULE_ID} | WebP migration v${r.v ?? 0}: ${r.converted?.length ?? 0} converted, ${r.removable?.length ?? 0} old PNG(s) removable (${mb(r.removableBytes ?? 0)}), ${r.failed?.length ?? 0} kept as PNG, ${r.skipped?.length ?? 0} waiting`);
  return r;
}
