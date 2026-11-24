// Expressions phase 2: the workshop window (GM only). One actor: its anchor (= neutral) and the 8 other expressions of the
// catalogue, the model / quality / Now-or-Batch choice with the cost before paying, single regeneration, back to the
// previous version, depth again, and "show on stage". Entry points: the actor directory's context menu and
// api.openWorkshop(actor). Without moinens-ai-gen the window still lists the set (nothing to generate with).
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt, revertExpression, expressionStatus, SET } from "./art.mjs";
import { CATALOG, GENERATED_KEYS, LEVELS, DEFAULT_LEVEL, KEY_COLORS, DEFAULT_KEY, cleanLevel, cleanKeyId } from "./catalog.mjs";
import { planJobs, overCap } from "./gen-plan.mjs";
import {
  aigen, canGenerate, sourceOf, imageSize, estimateFor, runNow, runBatch, pendingBatches, progress, writeArt,
  regenerateDepth, startPolling, depthStatus, estimateGenDepth, styleRefFor, STYLE_SETTING, submitDepthBatch
} from "./generate.mjs";
import {
  DEPTH_CODES, cleanDepthEngine, cleanDepthMode, genDepthCost, depthKeys, STYLE_DEFAULT, DEPTH_CHOICES, depthChoiceOf, depthPrefsOf,
  migrateDepthPrefs, DEPTH_PREFS_V
} from "./depth-plan.mjs";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
const t = (k, data) => (data ? game.i18n.format(`MTH.Gen.${k}`, data) : game.i18n.localize(`MTH.Gen.${k}`));
const PREFS = "genPrefs";
const usd = (v) => `$${(Number(v) || 0).toFixed(3)}`;
// depthEngine: "generative" (image model through the API, paid; default) or "browser" (Depth Anything in this browser,
// free); depthMode for the API: "batch" (Batch API, half price, arrives later; default) or "now" (sync). User decision
// 2026-11-24 after the measured test (depth-plan.mjs): GPT Image 2.5 Sunburst low through the Batch API is the default.
// depthV: saved prefs from before that decision get the new default once (migrateDepthPrefs), later choices are kept.
const DEFAULT_PREFS = Object.freeze({ provider: "openai", model: "gpt-image-2.5-flare", mode: "batch", quality: "medium", anchorQuality: "high", cap: 1, keyColor: DEFAULT_KEY,
  depthEngine: "generative", depthMode: "batch", depthV: DEPTH_PREFS_V });

function prefs() {
  let p = {};
  try { p = game.settings.get(MODULE_ID, PREFS) ?? {}; } catch { return { ...DEFAULT_PREFS }; }
  const m = migrateDepthPrefs(p);
  const out = { ...DEFAULT_PREFS, ...m.prefs };
  if (m.changed && Object.keys(p).length) savePrefs(out);   // once: the old saved "browser" was the old default
  return out;
}
const savePrefs = (p) => game.settings.set(MODULE_ID, PREFS, p).catch(() => {});

export class ExpressionWorkshop extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["mth-workshop"],
    window: { title: "MTH.Gen.Title", icon: "fa-solid fa-face-smile", resizable: true },
    position: { width: 860, height: "auto" },
    actions: {
      generate: ExpressionWorkshop.#onGenerate,
      regen: ExpressionWorkshop.#onRegen,
      revert: ExpressionWorkshop.#onRevert,
      depth: ExpressionWorkshop.#onDepth,
      depthSelected: ExpressionWorkshop.#onDepthSelected,
      stage: ExpressionWorkshop.#onStage,
      check: ExpressionWorkshop.#onCheck,
      selectMissing: ExpressionWorkshop.#onSelectMissing
    }
  };

  static #open = new Map();
  /** Open (or bring up) the workshop of an actor (the BASE actor of a token). */
  static open(actor) {
    if (!game.user.isGM) return null;
    const a = actor?.token?.baseActor ?? actor?.baseActor ?? actor;
    if (!a?.uuid) return null;
    let app = ExpressionWorkshop.#open.get(a.uuid);
    if (!app) { app = new ExpressionWorkshop({ id: `mth-workshop-${a.id}` }, a); ExpressionWorkshop.#open.set(a.uuid, app); }
    app.render({ force: true });
    return app;
  }

  constructor(options, actor) {
    super(options);
    this.actor = actor;
    this.prefs = prefs();
    this.levels = {};      // key -> 1..3 (this window; default 2)
    this.selected = null;  // Set of keys ("neutral" = the anchor), null = default selection
    this.busy = false;
    this.canvasSize = null;
    this.hooks = [];
  }

  get title() { return `${game.i18n.localize("MTH.Gen.Title")}: ${this.actor.name}`; }

  #art() { return normalizeArt(this.actor.getFlag(MODULE_ID, "art")); }

  #defaultSelection(art) {
    const set = art.sets[SET];
    const sel = new Set(GENERATED_KEYS.filter((k) => !set.items[k]));
    if (!set.anchor) { sel.add("neutral"); for (const k of GENERATED_KEYS) sel.add(k); }
    return sel;
  }

  async _prepareContext() {
    const art = this.#art();
    const set = art.sets[SET];
    this.selected ??= this.#defaultSelection(art);
    const gen = canGenerate();
    const src = sourceOf(this.actor);
    if (!this.canvasSize) {
      this.canvasSize = set.canvas ?? (src ? await imageSize(src).catch(() => null) : null);
    }
    // whether new pictures will get their map automatically (model in this browser's cache, WebGPU, settings), or, with
    // depth through the API, what a map costs and which style example it gets
    const depthEngine = cleanDepthEngine(this.prefs.depthEngine);
    const depthMode = cleanDepthMode(this.prefs.depthMode);
    const genDepth = gen && depthEngine === "generative" ? await this.#genDepthInfo() : null;
    const depth = gen && !genDepth ? await depthStatus() : null;
    const pend = pendingBatches(this.actor.uuid);
    const pendKeys = new Map();
    for (const p of pend) { pendKeys.set(p.key, p.kind === "depth" ? "depthBatch" : "batch"); for (const k of p.then) pendKeys.set(k, "afterAnchor"); }
    const prog = progress.get(this.actor.uuid) ?? new Map();
    const keys = ["neutral", ...GENERATED_KEYS, ...set.order.filter((k) => !CATALOG[k])];
    const tiles = keys.map((key) => {
      const it = set.items[key];
      const status = prog.get(key) ?? pendKeys.get(key) ?? expressionStatus(art, key);
      return {
        key, label: game.i18n.has(`MTH.Expr.${key}`) ? game.i18n.localize(`MTH.Expr.${key}`) : (it?.label || key),
        img: it?.img ?? "", status, isAnchor: key === "neutral",
        level: cleanLevel(this.levels[key] ?? it?.level ?? DEFAULT_LEVEL), catalog: !!CATALOG[key],
        selected: this.selected.has(key), canRevert: !!it?.history?.length, hasKeyed: !!it?.keyed,
        info: it ? [it.model, it.quality, it.level ? `L${it.level}` : "", it.cost ? usd(it.cost) : ""].filter(Boolean).join(" · ") : ""
      };
    });
    let est = null, estError = "";
    const jobs = this.#jobs(art);
    if (gen && this.canvasSize && (jobs.anchor || jobs.items.length)) {
      try { est = this.#withDepth(estimateFor(this.canvasSize, jobs, this.prefs), jobs, genDepth); } catch (e) { estError = e.message; }
    }
    const api = aigen();
    const models = gen ? ["openai", "gemini"].flatMap((p) => api.providers.listModels(p).map((m) => ({ value: `${p}|${m.id}`, label: `${api.providers.PROVIDERS[p].label}: ${m.label}`, batch: api.providers.supportsBatchFor(p, m.id), qualities: m.qualities ?? null })))
      : [];
    const cur = models.find((m) => m.value === `${this.prefs.provider}|${this.prefs.model}`);
    return {
      gen, src, set, tiles, est, estError, jobs, models, cur, pend, prefs: this.prefs, busy: this.busy,
      noAigen: !aigen(), canBatch: !!cur?.batch, qualities: cur?.qualities ?? null,
      canvas: this.canvasSize, onStage: !!this.#entryId(), depth, genDepth, depthEngine, depthMode, depthChoice: depthChoiceOf(this.prefs)
    };
  }

  /** Depth through the API: cost of one map (batch or now) + the style examples of the anchor and of an expression (never throws). */
  async #genDepthInfo() {
    const est = await estimateGenDepth(this.canvasSize, cleanDepthMode(this.prefs.depthMode));
    let anchor = null, expr = null;
    try { [anchor, expr] = await Promise.all([styleRefFor(this.actor, "neutral"), styleRefFor(this.actor, "smile")]); }
    catch (e) { console.warn(`${MODULE_ID} | depth style example`, e); }
    return { ...est, styleAnchor: anchor, styleExpr: expr };
  }

  /** The run's estimate plus its depth maps through the API (one per picture): {..., depth, total incl. depth}. */
  #withDepth(est, jobs, genDepth) {
    if (!genDepth) return est;
    const d = genDepthCost({ n: (jobs.anchor ? 1 : 0) + jobs.items.length, perMap: genDepth.ok ? genDepth.perMap : NaN, hasKey: genDepth.hasKey });
    return { ...est, depth: d, imagesTotal: est.total, total: est.total + (Number.isFinite(d.total) ? d.total : 0) };
  }

  #jobs(art = this.#art()) {
    const sel = this.selected ?? new Set();
    const keys = GENERATED_KEYS.filter((k) => sel.has(k));
    const hasAnchor = !!art.sets[SET].anchor;
    const levels = Object.fromEntries(keys.map((k) => [k, cleanLevel(this.levels[k] ?? art.sets[SET].items[k]?.level ?? DEFAULT_LEVEL)]));
    return planJobs({ keys, levels, anchor: sel.has("neutral") || (!hasAnchor && keys.length > 0), keyColor: cleanKeyId(this.prefs.keyColor) });
  }

  #entryId() {
    const st = game.modules.get(MODULE_ID)?.api?.getState?.();
    return Object.values(st?.entries ?? {}).find((e) => e.actorUuid === this.actor.uuid)?.id ?? null;
  }

  async _renderHTML(c) {
    const opt = (v, label, sel, dis = false) => `<option value="${esc(v)}"${sel ? " selected" : ""}${dis ? " disabled" : ""}>${esc(label)}</option>`;
    const statusText = (s) => t(`Status.${s}`);
    const tiles = c.tiles.map((x) => `
      <div class="mth-ws-tile is-${esc(x.status)}${x.selected ? " is-selected" : ""}" data-key="${esc(x.key)}">
        <label class="mth-ws-pick">${c.gen ? `<input type="checkbox" name="sel" value="${esc(x.key)}"${x.selected ? " checked" : ""}${c.busy ? " disabled" : ""}>` : ""}
          <span class="mth-ws-name">${esc(x.label)}${x.isAnchor ? ` <em>(${esc(t("Anchor"))})</em>` : ""}</span></label>
        <div class="mth-ws-thumb">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : `<i class="fa-solid fa-image"></i>`}</div>
        <div class="mth-ws-status">${esc(statusText(x.status))}</div>
        ${x.info ? `<div class="mth-ws-info">${esc(x.info)}</div>` : ""}
        <div class="mth-ws-row">
          ${x.catalog && !x.isAnchor ? `<select name="level-${esc(x.key)}" data-tooltip="${esc(t("Level.Hint"))}"${c.busy ? " disabled" : ""}>${LEVELS.map((l) => opt(l, t(`Level.${l}`), l === x.level)).join("")}</select>` : ""}
          ${c.gen ? `<button type="button" data-action="regen" data-key="${esc(x.key)}" data-tooltip="${esc(t(x.isAnchor ? "RegenAnchor" : "Regen"))}"${c.busy ? " disabled" : ""}><i class="fa-solid fa-rotate"></i></button>` : ""}
          ${x.canRevert ? `<button type="button" data-action="revert" data-key="${esc(x.key)}" data-tooltip="${esc(t("Revert"))}"${c.busy ? " disabled" : ""}><i class="fa-solid fa-clock-rotate-left"></i></button>` : ""}
          ${x.hasKeyed && c.gen ? `<button type="button" data-action="depth" data-key="${esc(x.key)}" data-tooltip="${esc(t(c.depthEngine === "generative" ? "DepthGen" : "Depth"))}"${c.busy ? " disabled" : ""}><i class="fa-solid fa-layer-group"></i></button>` : ""}
          ${x.img ? `<button type="button" data-action="stage" data-key="${esc(x.key)}" data-tooltip="${esc(t("Stage"))}"><i class="fa-solid fa-masks-theater"></i></button>` : ""}
        </div>
      </div>`).join("");
    const est = c.est;
    const estLine = !c.gen ? "" : c.estError ? `<p class="notification error">${esc(c.estError)}</p>`
      : !est ? `<p class="hint">${esc(t("Nothing"))}</p>`
      : `<p class="mth-ws-est"><strong>${esc(t("Estimate"))}:</strong> ${c.jobs.anchor ? `${esc(t("Anchor"))} ${usd(est.anchor)} + ` : ""}${c.jobs.items.length} × ${usd(est.perExpression)} = <strong>${usd(est.total)}</strong>
         · ${esc(est.modelLabel)} · ${esc(c.prefs.mode === "batch" ? t("Mode.batch") : t("Mode.now"))} · ${esc(est.size)}${est.hasKey ? "" : ` · <span class="mth-ws-warn">${esc(t("NoKey"))}</span>`}
         ${est.depth ? `<br>${esc(t("DepthCostLine", { n: est.depth.n, cost: usd(est.depth.perMap), total: usd(est.depth.total) }))}` : ""}
         ${overCap(est.total, c.prefs.cap) ? `<br><span class="mth-ws-warn">${esc(t("OverCap", { cap: usd(c.prefs.cap) }))}</span>` : ""}</p>`;
    const d = c.depth, dStep = d?.step, g = c.genDepth;
    const styleText = (st) => (st ? `${t(`DepthStyleSource.${st.source}`)}: ${st.path.split("/").pop()}` : t("DepthStyleSource.none"));
    const depthLine = g ? (!g.ok ? `<p class="notification warning mth-ws-depth">${esc(g.error)}</p>`
      : `<p class="hint mth-ws-depth">${esc(t(g.mode === "batch" ? "DepthGenReadyBatch" : "DepthGenReady", { model: g.modelLabel, quality: g.quality, cost: usd(g.perMap) }))}<br>
         ${esc(t("DepthStyleLine", { anchor: styleText(g.styleAnchor), expr: styleText(g.styleExpr) }))}${g.hasKey ? "" : ` · <span class="mth-ws-warn">${esc(t("NoKey"))}</span>`}</p>`)
      : !d ? "" : d.ok ? `<p class="hint mth-ws-depth">${esc(t("DepthReady", { model: `${dStep.label} ${dStep.dtype}` }))}</p>`
      : `<p class="notification warning mth-ws-depth">${esc(game.i18n.format(`MTH.Gen.DepthProblem.${d.code}`, { model: dStep?.label ?? "", size: dStep?.sizeMB ? `${dStep.sizeMB} MB` : "" }).replace(/^Talking Heads: /, ""))}</p>`;
    const pend = c.pend.length ? `<p class="mth-ws-pending"><i class="fa-solid fa-hourglass-half"></i> ${esc(t("Pending", { n: c.pend.length }))}
      <button type="button" data-action="check">${esc(t("CheckNow"))}</button></p>` : "";
    const settings = !c.gen ? `<p class="notification warning">${esc(t(c.noAigen ? "NoAigen" : "NoApi"))}</p>` : `
      <fieldset class="mth-ws-settings"><legend>${esc(t("Settings"))}</legend>
        <div class="form-group"><label>${esc(t("Model"))}</label><div class="form-fields"><select name="model"${c.busy ? " disabled" : ""}>${c.models.map((m) => opt(m.value, m.label + (m.batch ? "" : ` (${t("NoBatchShort")})`), m.value === `${c.prefs.provider}|${c.prefs.model}`)).join("")}</select></div></div>
        <div class="form-group"><label>${esc(t("Mode.label"))}</label><div class="form-fields"><select name="mode"${c.busy ? " disabled" : ""}>
          ${opt("batch", t("Mode.batch"), c.prefs.mode === "batch" && c.canBatch, !c.canBatch)}${opt("now", t("Mode.now"), c.prefs.mode !== "batch" || !c.canBatch)}</select></div>
          <p class="hint">${esc(t(c.canBatch ? "Mode.hint" : "Mode.noBatch"))}</p></div>
        ${c.qualities ? `<div class="form-group"><label>${esc(t("Quality.anchor"))}</label><div class="form-fields"><select name="anchorQuality"${c.busy ? " disabled" : ""}>${c.qualities.map((q) => opt(q, q, q === c.prefs.anchorQuality)).join("")}</select></div></div>
        <div class="form-group"><label>${esc(t("Quality.expr"))}</label><div class="form-fields"><select name="quality"${c.busy ? " disabled" : ""}>${c.qualities.map((q) => opt(q, q, q === c.prefs.quality)).join("")}</select></div></div>` : ""}
        <div class="form-group"><label>${esc(t("KeyColor"))}</label><div class="form-fields"><select name="keyColor"${c.busy ? " disabled" : ""}>${Object.keys(KEY_COLORS).map((k) => opt(k, t(`Key.${k}`), k === cleanKeyId(c.prefs.keyColor))).join("")}</select></div>
          <p class="hint">${esc(t("KeyColorHint"))}</p></div>
        <div class="form-group"><label>${esc(t("DepthEngine.label"))}</label><div class="form-fields"><select name="depthChoice"${c.busy ? " disabled" : ""}>
          ${DEPTH_CHOICES.map((e) => opt(e, t(`DepthEngine.${e}`), e === c.depthChoice)).join("")}</select></div>
          <p class="hint">${esc(t("DepthEngine.hint"))}</p></div>
        <div class="form-group"><label>${esc(t("Cap"))}</label><div class="form-fields"><input type="number" name="cap" min="0" step="0.05" value="${esc(c.prefs.cap)}"${c.busy ? " disabled" : ""}></div>
          <p class="hint">${esc(t("CapHint"))}</p></div>
      </fieldset>`;
    const head = `
      <div class="mth-ws-head">
        <div class="mth-ws-src">${c.src ? `<img src="${esc(c.src)}" alt="">` : ""}<span>${esc(t("Source"))}${c.canvas ? ` · ${c.canvas.w}×${c.canvas.h}` : ""}</span></div>
        <div class="mth-ws-about"><p>${esc(t("About"))}</p>${c.set.anchor ? "" : `<p class="hint">${esc(t("NoAnchorYet"))}</p>`}${!c.src ? `<p class="notification warning">${esc(t("NoPortrait"))}</p>` : ""}</div>
      </div>`;
    const div = document.createElement("div");
    div.innerHTML = `${head}${settings}${depthLine}<div class="mth-ws-grid">${tiles}</div>${pend}${estLine}
      ${c.gen ? `<footer class="form-footer">
        <button type="button" data-action="selectMissing"${c.busy ? " disabled" : ""}><i class="fa-solid fa-list-check"></i> ${esc(t("SelectMissing"))}</button>
        <button type="button" data-action="depthSelected"${c.busy ? " disabled" : ""} data-tooltip="${esc(t(c.depthEngine === "generative" ? "DepthSelectedGen" : "DepthSelectedLocal"))}"><i class="fa-solid fa-layer-group"></i> ${esc(t("DepthSelected"))}</button>
        <button type="button" data-action="generate" class="mth-ws-go"${c.busy || !c.est || !c.src ? " disabled" : ""}><i class="fa-solid fa-wand-magic-sparkles"></i> ${esc(t("Generate"))}${c.est ? ` (${usd(c.est.total)})` : ""}</button>
      </footer>` : ""}`;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(...result.childNodes); }

  _onRender(context, options) {
    super._onRender?.(context, options);
    if (!options.isFirstRender) return;
    this.element.addEventListener("change", (ev) => {
      const el = ev.target;
      if (el.name === "sel") { el.checked ? this.selected.add(el.value) : this.selected.delete(el.value); }
      else if (el.name?.startsWith("level-")) this.levels[el.name.slice(6)] = cleanLevel(el.value);
      else if (el.name === "model") { const [provider, model] = el.value.split("|"); Object.assign(this.prefs, { provider, model }); this.#fitPrefs(); savePrefs(this.prefs); }
      else if (["mode", "quality", "anchorQuality", "keyColor"].includes(el.name)) { this.prefs[el.name] = el.value; savePrefs(this.prefs); }
      else if (el.name === "depthChoice") { Object.assign(this.prefs, depthPrefsOf(el.value), { depthV: DEPTH_PREFS_V }); savePrefs(this.prefs); }
      else if (el.name === "cap") { this.prefs.cap = Math.max(0, Number(el.value) || 0); savePrefs(this.prefs); }
      else return;
      this.render();
    });
    const refresh = foundry.utils.debounce(() => { if (this.rendered) this.render(); }, 150);
    this.hooks.push(["updateActor", Hooks.on("updateActor", (a) => { if (a.uuid === this.actor.uuid) refresh(); })]);
    this.hooks.push(["aiImageGen.batchUpdate", Hooks.on("aiImageGen.batchUpdate", refresh)]);
    this.hooks.push([`${MODULE_ID}.genProgress`, Hooks.on(`${MODULE_ID}.genProgress`, (uuid) => { if (uuid === this.actor.uuid) refresh(); })]);
    this.hooks.push([`moinensTalkingHeads.stageChanged`, Hooks.on("moinensTalkingHeads.stageChanged", refresh)]);
  }

  /** A model without batch falls back to Now; a quality the model lacks falls back to its default. */
  #fitPrefs() {
    const api = aigen(); if (!api) return;
    const m = api.providers.listModels(this.prefs.provider).find((x) => x.id === this.prefs.model);
    if (!api.providers.supportsBatchFor(this.prefs.provider, this.prefs.model)) this.prefs.mode = "now";
    if (m?.qualities) for (const k of ["quality", "anchorQuality"]) if (!m.qualities.includes(this.prefs[k])) this.prefs[k] = m.defaultQuality ?? "medium";
  }

  _onClose(options) {
    for (const [name, id] of this.hooks) Hooks.off(name, id);
    this.hooks = [];
    ExpressionWorkshop.#open.delete(this.actor.uuid);
    super._onClose?.(options);
  }

  /** Confirm the estimate, then run (Now: here, with progress on the tiles; Batch: submitted, results arrive later). */
  async #run(jobs) {
    if (this.busy) return;
    this.#fitPrefs();
    const p = { ...this.prefs, mode: this.prefs.mode === "batch" && aigen().providers.supportsBatchFor(this.prefs.provider, this.prefs.model) ? "batch" : "now" };
    const canvas = this.canvasSize ?? await imageSize(sourceOf(this.actor));
    // depth through the API: one paid map per picture, confirmed together with the pictures
    const genDepth = cleanDepthEngine(p.depthEngine) === "generative" ? await this.#genDepthInfo() : null;
    const est = this.#withDepth(estimateFor(canvas, jobs, p), jobs, genDepth);
    if (!est.hasKey) return ui.notifications.warn(t("NoKey"));
    if (genDepth && !est.depth?.ok) return ui.notifications.warn(est.depth?.code === "noKey" ? t("NoKey") : t("DepthNoEstimate", { error: genDepth.error ?? est.depth?.code ?? "" }));
    if (overCap(est.total, p.cap)) return ui.notifications.warn(t("OverCap", { cap: usd(p.cap) }));
    if (genDepth) p.depthGen = { approved: genDepth.perMap, mode: genDepth.mode === "batch" ? "batch" : "now" };
    const lines = [
      jobs.anchor ? `<li>${esc(t("Anchor"))} (${esc(p.anchorQuality)}): ${usd(est.anchor)}</li>` : "",
      jobs.items.length ? `<li>${jobs.items.length} × ${esc(t("Expression"))} (${esc(p.quality)}): ${usd(est.expressions)}<br><small>${esc(jobs.items.map((i) => `${i.key} L${i.level}`).join(", "))}</small></li>` : "",
      est.depth ? `<li>${esc(t("DepthCostLine", { n: est.depth.n, cost: usd(est.depth.perMap), total: usd(est.depth.total) }))}<br><small>${esc(`${genDepth.modelLabel} ${genDepth.quality} · ${t(genDepth.mode === "batch" ? "DepthEngine.batch" : "DepthEngine.now")}`)} · ${esc(t("DepthStyleLine", { anchor: this.#styleText(genDepth.styleAnchor), expr: this.#styleText(genDepth.styleExpr) }))}</small></li>` : ""
    ].join("");
    const ok = await DialogV2.confirm({
      window: { title: t("Confirm.Title") },
      content: `<p>${esc(t("Confirm.Text", { name: this.actor.name, model: est.modelLabel, mode: t(p.mode === "batch" ? "Mode.batch" : "Mode.now") }))}</p><ul>${lines}</ul>
        <p><strong>${esc(t("Estimate"))}: ${usd(est.total)}</strong></p><p class="hint">${esc(t(p.mode === "batch" ? "Confirm.Batch" : "Confirm.Now"))}</p>`,
      rejectClose: false, modal: true
    });
    if (!ok) return;
    this.busy = true; this.render();
    try {
      if (p.mode === "batch") {
        await runBatch(this.actor, jobs, p);
        ui.notifications.info(t("Notify.Submitted", { name: this.actor.name }));
        startPolling();
      } else {
        const r = await runNow(this.actor, jobs, p);
        const msg = t("Notify.NowDone", { name: this.actor.name, done: r.done.length, cost: usd(r.cost) });   // a depth batch reports itself
        if (r.failed.length) ui.notifications.warn(`${msg} ${t("Notify.Failed", { list: r.failed.map((f) => `${f.key}: ${f.error}`).join("; ") })}`);
        else ui.notifications.info(msg);
      }
      this.selected = new Set();
    } catch (e) {
      console.error(`${MODULE_ID} | generation`, e);
      ui.notifications.error(t("Notify.Error", { error: e.message }));
    } finally {
      this.busy = false;
      if (this.rendered) this.render();
    }
  }

  static async #onGenerate() { await this.#run(this.#jobs()); }

  static async #onRegen(_ev, el) {
    const key = el.dataset.key;
    const art = this.#art();
    const level = cleanLevel(this.levels[key] ?? art.sets[SET].items[key]?.level ?? DEFAULT_LEVEL);
    const jobs = key === "neutral" ? planJobs({ anchor: true, keyColor: cleanKeyId(this.prefs.keyColor) })
      : planJobs({ keys: [key], levels: { [key]: level }, anchor: !art.sets[SET].anchor, keyColor: cleanKeyId(this.prefs.keyColor) });
    await this.#run(jobs);
  }

  static async #onRevert(_ev, el) {
    const key = el.dataset.key;
    await writeArt(this.actor, (a) => revertExpression(a, key));
    const api = game.modules.get(MODULE_ID)?.api;
    for (const e of Object.values(api?.getState().entries ?? {})) if (e.actorUuid === this.actor.uuid && e.emotion === key) await api.setExpression(e.id, key).catch(() => {});
  }

  #styleText(st) { return st ? `${t(`DepthStyleSource.${st.source}`)}: ${st.path.split("/").pop()}` : t("DepthStyleSource.none"); }

  /**
   * Depth through the API for these keys: the cost and the style examples, the GM's yes, then {approved} for the run.
   * Local engine: {approved: null} without asking (free). null = not confirmed / not possible (message shown).
   */
  async #confirmDepth(keys) {
    if (cleanDepthEngine(this.prefs.depthEngine) !== "generative") return { gen: null };
    const g = await this.#genDepthInfo();
    const batch = g.mode === "batch";
    const cost = genDepthCost({ n: keys.length, perMap: g.ok ? g.perMap : NaN, hasKey: g.hasKey, cap: this.prefs.cap });
    if (cost.code === "noKey") { ui.notifications.warn(t("NoKey")); return null; }
    if (cost.code === "noEstimate") { ui.notifications.warn(t("DepthNoEstimate", { error: g.error ?? "" })); return null; }
    if (cost.code === "overCap") { ui.notifications.warn(t("OverCap", { cap: usd(this.prefs.cap) })); return null; }
    const styles = await Promise.all(keys.map((k) => styleRefFor(this.actor, k).catch(() => null)));
    const list = keys.map((k, i) => `${k}: ${this.#styleText(styles[i])}`).join(", ");
    const ok = await DialogV2.confirm({
      window: { title: t("DepthConfirm.Title") },
      content: `<p>${esc(t("DepthConfirm.Text", { name: this.actor.name, n: keys.length, model: g.modelLabel, quality: g.quality }))} ${esc(t(batch ? "DepthEngine.batch" : "DepthEngine.now"))}.</p>
        <p><small>${esc(list)}</small></p><p><strong>${esc(t("Estimate"))}: ${keys.length} × ${usd(g.perMap)} = ${usd(cost.total)}</strong></p>
        <p class="hint">${esc(t(batch ? "DepthConfirm.Batch" : "Confirm.Now"))}</p>`,
      rejectClose: false, modal: true
    });
    return ok ? { gen: { approved: g.perMap, mode: batch ? "batch" : "now" } } : null;
  }

  /** Make the maps of `keys` one after another (paid ones after #confirmDepth); through the Batch API: one batch. */
  async #depthFor(keys) {
    if (!keys.length) return;
    const c = await this.#confirmDepth(keys);
    if (!c) return;
    this.busy = true; this.render();
    if (c.gen?.mode === "batch") {
      try {
        const r = await submitDepthBatch(this.actor, keys, { approved: c.gen.approved });
        if (r.keys.length) ui.notifications.info(t("Notify.DepthSubmitted", { name: this.actor.name, n: r.keys.length }));
        const other = r.skipped.filter((s) => !DEPTH_CODES.includes(s.error));   // known codes: a message was shown
        if (other.length) ui.notifications.warn(t("Notify.Failed", { list: other.map((s) => `${s.key}: ${s.error}`).join("; ") }));
      } catch (e) {
        console.error(`${MODULE_ID} | depth batch`, e);
        ui.notifications.error(t("Notify.DepthBatchError", { name: this.actor.name, error: e.message }));
      } finally { this.busy = false; if (this.rendered) this.render(); }
      return;
    }
    let done = 0;
    try {
      for (const key of keys) {
        try { await regenerateDepth(this.actor, key, { gen: c.gen }); done++; }
        catch (e) { if (!DEPTH_CODES.includes(e.code)) ui.notifications.error(t("Notify.Error", { error: e.message })); }   // known codes: depthFor showed them
      }
      if (done) ui.notifications.info(keys.length === 1 ? t("Notify.DepthDone") : t("Notify.DepthDoneN", { done, n: keys.length }));
    } finally { this.busy = false; if (this.rendered) this.render(); }
  }

  static async #onDepth(_ev, el) { await this.#depthFor([el.dataset.key]); }

  static async #onDepthSelected() {
    const set = this.#art().sets[SET];
    const keys = depthKeys(set.items, this.selected ?? new Set(), ["neutral", ...GENERATED_KEYS, ...set.order.filter((k) => !CATALOG[k])]);
    if (!keys.length) return ui.notifications.warn(t("DepthNoneSelected"));
    await this.#depthFor(keys);
  }

  static async #onStage(_ev, el) {
    const api = game.modules.get(MODULE_ID)?.api;
    if (!api) return;
    try {
      let id = this.#entryId();
      if (!id) id = (await api.show(this.actor)).id;
      await api.setExpression(id, el.dataset.key);
    } catch (e) { ui.notifications.error(t("Notify.Error", { error: e.message })); }
  }

  static #onCheck() { aigen()?.batch?.checkBatches?.({ force: true }); }

  static #onSelectMissing() {
    const art = this.#art();
    this.selected = new Set(GENERATED_KEYS.filter((k) => !art.sets[SET].items[k] || expressionStatus(art, k) === "oldAnchor"));
    if (!art.sets[SET].anchor) this.selected.add("neutral");
    this.render();
  }
}

function onActorContext(_app, options) {
  options.push({
    label: "MTH.Gen.Menu",
    icon: "fa-solid fa-face-smile",
    visible: () => game.user.isGM,
    onClick: (_event, li) => { const a = game.actors.get(li.closest("[data-entry-id]")?.dataset.entryId); if (a) ExpressionWorkshop.open(a); }
  });
}

export function registerWorkshop() {
  game.settings.register(MODULE_ID, PREFS, { scope: "client", config: false, type: Object, default: { ...DEFAULT_PREFS } });
  // depth through the API: the style example of a character that has no depth map yet (Szara Wampirzyca's map by default)
  game.settings.register(MODULE_ID, STYLE_SETTING, {
    name: "MTH.Gen.DepthStyleSetting.Name", hint: "MTH.Gen.DepthStyleSetting.Hint",
    scope: "world", config: true, restricted: true, type: String, default: STYLE_DEFAULT, filePicker: "image"
  });
  Hooks.on("getActorContextOptions", onActorContext);
}

export const openWorkshop = (actor) => ExpressionWorkshop.open(actor);
