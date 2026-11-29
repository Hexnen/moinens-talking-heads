// Expressions phase 2: the workshop window (GM only). One actor: its anchor (= neutral) and the 8 other expressions of the
// catalogue, the model / quality / Now-or-Batch choice with the cost before paying, single regeneration, back to the
// previous version, depth again, and "show on stage". Entry points: the actor directory's context menu and
// api.openWorkshop(actor). Without moinens-ai-gen the window still lists the set (nothing to generate with).
import { MODULE_ID } from "../constants.mjs";
import { normalizeArt, revertExpression, expressionStatus, revertStrip, pickPose, clearPose, setPoseRef, setEyes, SET } from "./art.mjs";
import { EYES_RATIO, fromShares, toShares, fitInside, dragFrame, moveFrame, scaleFrame, suggestFrame } from "./eyes.mjs";
import { recordOf } from "../spectacle/adapter.mjs";
import { pictureOf } from "../spectacle/cast-pure.mjs";
import { faceBand, EYE_GUIDE } from "../spectacle/vs-layout.mjs";
import { profile } from "../spectacle/look-vs.mjs";
import { STRIP_KEY, STRIP_DEFAULTS, STRIP_GEN, stripStatus, cleanCrop, cropRange } from "./strip.mjs";
import { POSE_KEY, POSE_DEFAULTS, poseStatus, poseRefPaths, fileLabel } from "./pose.mjs";
import { CATALOG, GENERATED_KEYS, LEVELS, DEFAULT_LEVEL, KEY_COLORS, DEFAULT_KEY, cleanLevel, cleanKeyId } from "./catalog.mjs";
import { planJobs, overCap, defaultSelection, missingSelection, pendingInJobs, pendingKeys, inFlightRows, runCostOf } from "./gen-plan.mjs";
import {
  aigen, canGenerate, sourceOf, imageSize, estimateFor, runNow, runBatch, pendingBatches, progress, writeArt, reprocessUnprocessed,
  regenerateDepth, startPolling, depthStatus, estimateGenDepth, styleRefFor, STYLE_SETTING, submitDepthBatch,
  estimateStrip, runStripNow, submitStrip, recropActorStrip, stripRefFor, estimatePose, runPoseNow, submitPose, poseRefFor
} from "./generate.mjs";
import {
  DEPTH_CODES, cleanDepthEngine, cleanDepthMode, genDepthCost, depthKeys, STYLE_DEFAULT, DEPTH_CHOICES, depthChoiceOf, depthPrefsOf,
  migrateDepthPrefs, DEPTH_PREFS_V
} from "./depth-plan.mjs";
import { kit, statusPillFor, kitSource, orderOf, runBlock, runModeOf } from "./kit.mjs";
import { CUSTOM_ID, prefsFromRecipe, recipeFromPrefs, filterSelection, levelsOf, recipeKeys, SETTING_FIELDS, customBase } from "./recipe.mjs";
import { registerReadiness } from "./readiness.mjs";
import { stageWriter } from "../writer.mjs";
import { actingTab } from "../tab-leader.mjs";

const { ApplicationV2, DialogV2 } = foundry.applications.api;
const esc = (v) => foundry.utils.escapeHTML(String(v ?? ""));
const t = (k, data) => (data ? game.i18n.format(`MTH.Gen.${k}`, data) : game.i18n.localize(`MTH.Gen.${k}`));
const PREFS = "genPrefs";
/** The eye frame tool's picture box at 1x (px; given to .mth-ws-eyes-view as --mth-eyes-view). Fit pass 2026-11-27: 320 where
 *  the screen has room, smaller on a short one (1080p: 238, 720p: 200), so the open tool fits the window without scrolling. */
const eyesView = () => Math.round(Math.min(320, Math.max(200, (window.innerHeight || 1080) * 0.22)));
/** The window's largest height: the screen less 8 px above and below (the same margin as the CSS max-height). */
const maxHeight = () => Math.max(420, Math.min(1400, window.innerHeight - 16));
const usd = (v) => `$${(Number(v) || 0).toFixed(3)}`;
/** A section's long explanation behind a "?" next to its title (hover or keyboard focus shows it; layout pass 2026-11-26). */
const helpIcon = (text) => `<span class="mth-ws-help" tabindex="0" role="img" aria-label="${esc(text)}" data-tooltip="${esc(text)}" data-tooltip-class="mth-ws-help-tip"><i class="fa-solid fa-circle-question" aria-hidden="true"></i></span>`;
/** A run's total for the GM: the known sum, "+ ?" when a part has no price (UX N3: never shown lower without a sign). */
const usdTotal = (est) => `${usd(est.total)}${est.unknown?.length ? " + ?" : ""}`;
/** The GM-facing name of an expression key (never the internal key: UX N9), the strip and the pose included. */
const keyName = (key) => key === STRIP_KEY ? t("Strip.Pick") : key === POSE_KEY ? t("Pose.Pick")
  : game.i18n.has(`MTH.Expr.${key}`) ? game.i18n.localize(`MTH.Expr.${key}`) : String(key ?? "");
const keyNames = (keys) => keys.map(keyName).join(", ");
/** A status text for its subject: the strip ("pasek", masculine in Polish) has its own forms where they differ. */
const statusOf = (s, masc = false) => (masc && game.i18n.has(`MTH.Gen.StatusM.${s}`) ? t(`StatusM.${s}`) : t(`Status.${s}`));
/** One part of a run's cost (gen-plan runCost) as a short label: "8 × mina $0.011", "pasek VS $0.011". */
const partText = (p) => {
  const price = (v) => (Number.isFinite(v) ? usd(v) : "?");
  if (p.part === "anchor") return `${t("Anchor")} ${price(p.cost)}`;
  if (p.part === "expressions") return `${p.n} × ${t("Expression")} ${price(p.per)}`;
  if (p.part === "depth") return `${p.n} × ${t("DepthShort")} ${price(p.per)}`;
  return `${t(p.part === "strip" ? "Strip.Short" : "Pose.Short")} ${price(p.cost)}`;
};
/** The whole sum: "wzorzec $0.024 + 8 × mina $0.011 + 9 × mapa głębi $0.010 + … = $0.258". */
const sumText = (est) => `${est.parts.map(partText).join(" + ")} = ${usdTotal(est)}`;
// depthEngine: "generative" (image model through the API, paid; default) or "browser" (Depth Anything in this browser,
// free); depthMode for the API: "batch" (Batch API, half price, arrives later; default) or "now" (sync). User decision
// 2026-11-24 after the measured test (depth-plan.mjs): GPT Image 2.5 Sunburst low through the Batch API is the default.
// depthV: saved prefs from before that decision get the new default once (migrateDepthPrefs), later choices are kept.
const DEFAULT_PREFS = Object.freeze({ provider: "openai", model: "gpt-image-2.5-flare", mode: "batch", quality: "medium", anchorQuality: "high", cap: 1, keyColor: DEFAULT_KEY,
  depthEngine: "generative", depthMode: "batch", depthV: DEPTH_PREFS_V,
  // the VS eye strip has its own model / quality (default 2.5 Sunburst medium); the mode (batch / now) is shared
  stripProvider: STRIP_DEFAULTS.provider, stripModel: STRIP_DEFAULTS.model, stripQuality: STRIP_DEFAULTS.quality,
  // so has the character intro pose (default 2.5 Sunburst medium, user 2026-11-25); same shared mode
  poseProvider: POSE_DEFAULTS.provider, poseModel: POSE_DEFAULTS.model, poseQuality: POSE_DEFAULTS.quality });

function prefs() {
  let p = {};
  try { p = game.settings.get(MODULE_ID, PREFS) ?? {}; } catch { return { ...DEFAULT_PREFS }; }
  const m = migrateDepthPrefs(p);
  const out = { ...DEFAULT_PREFS, ...m.prefs };
  if (m.changed && Object.keys(p).length) savePrefs(out);   // once: the old saved "browser" was the old default
  return out;
}
const savePrefs = (p) => { const r = game.settings.set(MODULE_ID, PREFS, p).catch(() => {}); syncCustomSoon(); return r; };
/** The workshop's own saved settings (= the "Własny" recipe), for the readiness board. */
export const workshopPrefs = () => prefs();

// ai-gen UX phase 4 (I-4): RECIPES. The workshop takes a recipe (client setting genRecipe; default "custom" = Własny = the
// workshop's own settings above, so nothing changes until the GM picks another). ai-gen keeps the recipes (world
// setting); the workshop keeps its "Własny" in step there. Feature-detected: without api.recipes the old settings show.
const RECIPE_PREF = "genRecipe";
/** ai-gen's recipes api (GM, ai-gen with apiVersion >= 3), or null. */
function recipesApi() {
  const r = aigen()?.recipes;
  return game.user?.isGM && r && typeof r.list === "function" && typeof r.saveCustom === "function" ? r : null;
}
const recipeId = () => { try { return game.settings.get(MODULE_ID, RECIPE_PREF) || CUSTOM_ID; } catch { return CUSTOM_ID; } };
/** The recipe the workshop uses now (null without ai-gen recipes; Własny when the chosen one is gone). */
function currentRecipe() {
  const api = recipesApi();
  if (!api) return null;
  return api.get(recipeId()) ?? api.get(CUSTOM_ID) ?? null;
}
/** Keep ai-gen's "Własny" equal to the saved workshop settings (debounced: one write after a burst of changes). */
let customTimer = null;
function syncCustomSoon() {
  if (!recipesApi()) return;
  clearTimeout(customTimer);
  customTimer = setTimeout(() => {
    const api = recipesApi();
    if (api) api.saveCustom(recipeFromPrefs(prefs())).catch((e) => console.warn(`${MODULE_ID} | recipe Własny`, e));
  }, 800);
}
/** First start with an ai-gen that has recipes: "Własny" is created from the saved workshop settings (once). Exported for tests.
 *  One executor (cleanup TH-10): the stage writer user (as every other duty of the module), on its one acting page
 *  (tab-leader.mjs) - two pages of that GM would each write ai-gen's recipes, from two different browsers' prefs. */
export async function migrateCustom(api) {
  const r = api?.recipes;
  if (!game.user?.isGM || !r?.saveCustom) return;
  if (game.users && stageWriter()?.id !== game.user.id) return;
  if (!(await actingTab())) return;
  const cur = r.get(CUSTOM_ID);
  if (cur && Object.keys(cur.options?.[MODULE_ID] ?? {}).length) return;
  try { await r.saveCustom(recipeFromPrefs(prefs())); } catch (e) { console.warn(`${MODULE_ID} | recipe Własny`, e); }
}

/** ai-gen's Pracownia opener (GM only, feature-detected: older ai-gen has none), or null. */
function pracowniaOpener() {
  const api = game.modules.get("moinens-ai-gen");
  const open = api?.active ? api.api?.openPracownia : null;
  return game.user?.isGM && typeof open === "function" ? open : null;
}

export class ExpressionWorkshop extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["mth-workshop"],
    window: { title: "MTH.Gen.Title", icon: "fa-solid fa-face-smile", resizable: true },
    position: { width: 1100, height: 760 },
    actions: {
      generate: ExpressionWorkshop.#onGenerate,
      regen: ExpressionWorkshop.#onRegen,
      revert: ExpressionWorkshop.#onRevert,
      depth: ExpressionWorkshop.#onDepth,
      depthSelected: ExpressionWorkshop.#onDepthSelected,
      stage: ExpressionWorkshop.#onStage,
      check: ExpressionWorkshop.#onCheck,
      pracownia: () => pracowniaOpener()?.({ view: "running" }),
      selectMissing: ExpressionWorkshop.#onSelectMissing,
      openLimits: ExpressionWorkshop.#onOpenLimits,
      stripRegen: ExpressionWorkshop.#onStripRegen,
      stripRevert: ExpressionWorkshop.#onStripRevert,
      stripCrop: ExpressionWorkshop.#onStripCrop,
      poseRegen: ExpressionWorkshop.#onPoseRegen,
      posePick: ExpressionWorkshop.#onPosePick,
      poseClear: ExpressionWorkshop.#onPoseClear,
      poseRefPick: ExpressionWorkshop.#onPoseRefPick,
      poseRefView: ExpressionWorkshop.#onPoseRefView,
      poseRefClear: ExpressionWorkshop.#onPoseRefClear,
      eyesSave: ExpressionWorkshop.#onEyesSave,
      eyesClear: ExpressionWorkshop.#onEyesClear,
      eyesSuggest: ExpressionWorkshop.#onEyesSuggest,
      eyesZoom: ExpressionWorkshop.#onEyesZoom,
      reprocess: ExpressionWorkshop.#onReprocess,
      recipeMore: ExpressionWorkshop.#onRecipeMore,
      recipes: ExpressionWorkshop.#onRecipes
    }
  };

  static #open = new Map();

  /** ai-gen bugfix H-03: the limit that stops the run as last drawn (for the meter's "Otwórz limity"). */
  #lastLimit = null;

  /**
   * The per-run cap can also be edited in Moinens AI Gen's settings hub (it writes this same client setting). Open
   * workshops take the stored cap at once, so their next whole-prefs save cannot put back a stale value.
   */
  static recipesChanged() { for (const app of ExpressionWorkshop.#open.values()) app.recipesChanged(); }

  static syncCap(stored) {
    const cap = Number(stored?.cap);
    if (!Number.isFinite(cap)) return;
    for (const app of ExpressionWorkshop.#open.values()) {
      if (!app.prefs || Number(app.prefs.cap) === cap) continue;
      app.prefs.cap = Math.max(0, cap);
      const input = app.element?.querySelector?.("input[name=cap]");
      if (input && input.ownerDocument.activeElement !== input) input.value = String(app.prefs.cap);
    }
  }
  // busy / inFlight belong to the ACTOR, not to one window (wave-2 M1): a run keeps going when its window is closed, and
  // a window opened again for the same actor must not start a second, paid run of the same pictures
  static #runs = new Map();   // actorUuid -> {busy, inFlight}
  #runState() {
    let s = ExpressionWorkshop.#runs.get(this.actor.uuid);
    if (!s) ExpressionWorkshop.#runs.set(this.actor.uuid, s = { busy: false, inFlight: false });
    return s;
  }
  get busy() { return this.#runState().busy; }
  set busy(v) {
    const s = this.#runState(), was = s.busy;
    s.busy = !!v;
    // the window open now for this actor (another instance than the one running) follows
    const other = ExpressionWorkshop.#open.get(this.actor.uuid);
    if (was !== s.busy && other && other !== this && other.rendered) other.render();
  }
  get inFlight() { return this.#runState().inFlight; }
  set inFlight(v) { this.#runState().inFlight = !!v; }
  /** Open (or bring up) the workshop of an actor (the BASE actor of a token). */
  static open(actor, { focus = null } = {}) {
    if (!game.user.isGM) return null;
    const a = actor?.token?.baseActor ?? actor?.baseActor ?? actor;
    if (!a?.uuid) return null;
    let app = ExpressionWorkshop.#open.get(a.uuid);
    if (!app) {
      // UX N1: a fixed size bounded by the screen (the body scrolls, the estimate and the actions stay visible), never
      // "auto" (the window grew to 3000 px of content and clipped it)
      // layout pass 2026-11-26: wide enough for the 9 tiles in one row and the strip + pose side by side, as tall as the
      // screen allows (no 1000 px ceiling: a 1440p screen shows the whole window without scrolling)
      const position = { width: Math.min(1100, window.innerWidth - 32), height: maxHeight() };
      app = new ExpressionWorkshop({ id: `mth-workshop-${a.id}`, position }, a);
      ExpressionWorkshop.#open.set(a.uuid, app);
    }
    app.focus = focus;
    app.render({ force: true });
    return app;
  }

  constructor(options, actor) {
    super(options);
    this.actor = actor;
    this.recipe = currentRecipe();   // ai-gen UX phase 4: the recipe this window follows (null = no recipes: the old way)
    this.prefs = this.#effectivePrefs();
    this.moreOpen = false; // "Zmień…": the full settings under the recipe line
    this.focus = null;     // a slot to scroll to after the next render (the readiness board's cell)
    this.levels = {};      // key -> 1..3 (this window; default 2)
    this.selected = null;  // Set of keys ("neutral" = the anchor), null = default selection
    // busy / inFlight (accessors above, per actor): set synchronously by #run / #depthFor before their first await
    // (wave-1 M1: no double pay)
    this.canvasSize = null; // the set's canvas (its pictures' size), else the portrait's
    this.srcSize = null;    // {src, size}: the portrait's natural size (a new anchor is made at it: wave-2 L5)
    this.stripCrop = null; // the band centre on the slider (null = the strip's own)
    this.eyesDraft = null; // the manual eye frame being set: {src, f (px on the picture), W, H, dirty} (eyes.mjs)
    this.eyesZoom = 1;     // the frame tool's picture zoom (1, 2, 4): small faces on whole figures
    this.eyesOpen = null;  // the eye frame fold as the GM left it (null = by the state: open without a strip)
    this.hooks = [];
  }

  get title() { return `${game.i18n.localize("MTH.Gen.Title")}: ${this.actor.name}`; }

  #art() { return normalizeArt(this.actor.getFlag(MODULE_ID, "art")); }

  /** The prefs a run uses: the recipe's (a non-"Własny" recipe on top of the saved settings), else the saved settings. */
  #effectivePrefs() {
    const base = prefs();
    return this.recipe && this.recipe.id !== CUSTOM_ID ? prefsFromRecipe(this.recipe, base) : base;
  }

  /** A recipe with its own expression levels (not Własny): level of `key` there (0 = not in the recipe), else null. */
  #recipeLevel(key) {
    if (!this.recipe || this.recipe.id === CUSTOM_ID) return null;
    const l = levelsOf(this.recipe)[key];
    return l > 0 ? l : null;
  }
  #levelOf(key, it) { return cleanLevel(this.levels[key] ?? this.#recipeLevel(key) ?? it?.level ?? DEFAULT_LEVEL); }

  /**
   * One of the old settings changed under a recipe that is not "Własny" (ai-gen UX phase 4 fix R-07): changing it makes
   * the workshop follow "Własny", which is the GM's own saved settings. Never silently: the GM picks what "Własny" gets,
   * their own settings plus this change (the default: nothing of theirs is lost), or this recipe's values plus this
   * change (they replace the GM's own). Cancel keeps the recipe and puts the control back.
   * -> true when the workshop now follows "Własny" (this.prefs = the chosen base; the caller applies the change and saves).
   */
  async #toCustom() {
    if (!this.recipe || this.recipe.id === CUSTOM_ID) return true;
    const api = recipesApi();
    const name = api?.name?.(this.recipe) ?? this.recipe.id;
    const custom = api?.get(CUSTOM_ID);
    const how = await DialogV2.wait({
      window: { title: game.i18n.localize("MTH.Ready.ToCustom.Title") },
      content: `<p>${esc(game.i18n.format("MTH.Ready.ToCustom.Text", { recipe: name, custom: custom ? api.name(custom) : CUSTOM_ID }))}</p>`,
      buttons: [
        { action: "mine", label: game.i18n.localize("MTH.Ready.ToCustom.Mine"), icon: "fa-solid fa-user-pen", default: true },
        { action: "recipe", label: game.i18n.format("MTH.Ready.ToCustom.Recipe", { recipe: name }), icon: "fa-solid fa-book" },
        { action: "cancel", label: game.i18n.localize("Cancel"), icon: "fa-solid fa-xmark" }
      ],
      rejectClose: false, modal: true
    }).catch(() => null);
    if (how !== "mine" && how !== "recipe") return false;
    this.prefs = customBase(how, { shown: this.prefs, own: prefs() });
    this.recipe = custom ?? { id: CUSTOM_ID };
    game.settings.set(MODULE_ID, RECIPE_PREF, CUSTOM_ID).catch(() => {});
    return true;
  }

  /**
   * What is already coming for this actor: pending batch rows plus pictures in flight in this browser (a Now run, also
   * one started from a window closed since) and paid Now pictures kept unprocessed (wave-2 M1, L6).
   */
  #pending(art = this.#art()) { return [...pendingBatches(this.actor.uuid), ...inFlightRows(progress.get(this.actor.uuid), art)]; }

  /** What the set lacks, minus what is already coming (gen-plan defaultSelection; wave-1 H2, wave-2 M1). */
  #defaultSelection(art) { return defaultSelection(art, this.#pending(art)); }

  /** The portrait's natural size (cached per portrait path; `fresh` reads it again). null without a portrait. */
  async #srcSize(fresh = false) {
    const src = sourceOf(this.actor);
    if (!src) return null;
    if (fresh || this.srcSize?.src !== src) this.srcSize = { src, size: await imageSize(src).catch(() => null) };
    return this.srcSize.size;
  }

  /**
   * The size a run's pictures are made at (wave-2 L5): a new anchor at the portrait's CURRENT size (runNow / runBatch),
   * and the expressions after it at the new anchor's size; without a new anchor, the set's canvas.
   */
  async #runCanvas(jobs, fresh = false) {
    const set = this.#art().sets[SET];
    if (jobs.anchor) return this.#srcSize(fresh);
    return set.canvas ?? this.canvasSize ?? this.#srcSize(fresh);
  }

  async _prepareContext() {
    const art = this.#art();
    const set = art.sets[SET];
    this.selected ??= filterSelection(this.#defaultSelection(art), this.recipe);
    const gen = canGenerate();
    const src = sourceOf(this.actor);
    this.canvasSize = set.canvas ?? await this.#srcSize();   // never cached across actor updates (wave-2 L5)
    const jobs = this.#jobs(art);
    const runCanvas = await this.#runCanvas(jobs);
    // whether new pictures will get their map automatically (model in this browser's cache, WebGPU, settings), or, with
    // depth through the API, what a map costs and which style example it gets
    const depthEngine = cleanDepthEngine(this.prefs.depthEngine);
    const depthMode = cleanDepthMode(this.prefs.depthMode);
    const genDepth = gen && depthEngine === "generative" ? await this.#genDepthInfo(runCanvas) : null;
    const depth = gen && !genDepth ? await depthStatus() : null;
    const pend = pendingBatches(this.actor.uuid);
    const pendKeys = new Map();
    for (const p of pend) { pendKeys.set(p.key, p.kind === "depth" ? "depthBatch" : "batch"); for (const k of p.then) pendKeys.set(k, "afterAnchor"); }
    const prog = progress.get(this.actor.uuid) ?? new Map();
    const keys = ["neutral", ...GENERATED_KEYS, ...set.order.filter((k) => !CATALOG[k])];
    const tiles = keys.map((key) => {
      const it = set.items[key];
      const unprocessed = !!set.unprocessed?.[key];
      const status = prog.get(key) ?? pendKeys.get(key) ?? (unprocessed ? "unprocessed" : expressionStatus(art, key));
      return {
        key, label: game.i18n.has(`MTH.Expr.${key}`) ? game.i18n.localize(`MTH.Expr.${key}`) : (it?.label || key),
        img: it?.img ?? "", status, isAnchor: key === "neutral", unprocessed,
        level: this.#levelOf(key, it), catalog: !!CATALOG[key],
        selected: this.selected.has(key), canRevert: !!it?.history?.length, hasKeyed: !!it?.keyed,
        // the price first: a narrow tile clips the line's end (the whole line is in its tooltip)
        info: it ? [it.cost ? usd(it.cost) : "", it.level ? `L${it.level}` : "", it.quality, it.model].filter(Boolean).join(" · ") : ""
      };
    });
    let est = null, estError = "";
    const stripEst = gen ? estimateStrip(this.#stripOpts()) : null;
    const poseEst = gen ? estimatePose(this.#poseOpts(), this.#poseRefs()) : null;
    const pics = !!(jobs.anchor || jobs.items.length);
    if (gen && (pics ? !!runCanvas : jobs.strip || jobs.pose)) {
      try { est = this.#estimate(jobs, genDepth, stripEst, poseEst, this.prefs, runCanvas); } catch (e) { estError = e.message; }
    }
    const strip = this.#stripContext(art, prog, pendKeys, stripEst);
    strip.eyes = this.#eyesContext(art);
    const pose = this.#poseContext(art, prog, pendKeys, poseEst);
    const api = aigen();
    const models = gen ? ["openai", "gemini"].flatMap((p) => api.providers.listModels(p).map((m) => ({ value: `${p}|${m.id}`, label: `${api.providers.PROVIDERS[p].label}: ${m.label}`, batch: api.providers.supportsBatchFor(p, m.id), qualities: m.qualities ?? null })))
      : [];
    const cur = models.find((m) => m.value === `${this.prefs.provider}|${this.prefs.model}`);
    const stripCur = models.find((m) => m.value === `${this.prefs.stripProvider}|${this.prefs.stripModel}`);
    const poseCur = models.find((m) => m.value === `${this.prefs.poseProvider}|${this.prefs.poseModel}`);
    // ai-gen bugfix H-03: ai-gen's limits for the WHOLE run (every part, depth included): the button is off with the reason
    const limit = est ? runBlock(kit(), orderOf(est, { batch: this.prefs.mode === "batch" && !!cur?.batch, depthBatch: genDepth?.mode === "batch" })) : null;
    let limitText = "";
    try { limitText = limit ? String(api?.limits?.limitMessage?.(limit) ?? "") : ""; } catch { limitText = ""; }
    this.#lastLimit = limit;
    return {
      strip, stripQualities: stripCur?.qualities ?? null, pose, poseQualities: poseCur?.qualities ?? null, stripCur, poseCur,
      gen, src, set, tiles, est, estError, jobs, models, cur, pend, prefs: this.prefs, busy: this.busy,
      noAigen: !aigen(), canBatch: !!cur?.batch, qualities: cur?.qualities ?? null,
      canvas: (pics && runCanvas) || this.canvasSize, onStage: !!this.#entryId(), depth, genDepth, depthEngine, depthMode, depthChoice: depthChoiceOf(this.prefs),
      thenFailed: set.anchor?.thenFailed ?? null, limit, limitText
    };
  }

  /** Depth through the API: cost of one map (batch or now) + the style examples of the anchor and of an expression (never throws). */
  async #genDepthInfo(canvas = null) {
    const est = await estimateGenDepth(canvas ?? this.#art().sets[SET].canvas ?? this.canvasSize, cleanDepthMode(this.prefs.depthMode));
    let anchor = null, expr = null;
    try { [anchor, expr] = await Promise.all([styleRefFor(this.actor, "neutral"), styleRefFor(this.actor, "smile")]); }
    catch (e) { console.warn(`${MODULE_ID} | depth style example`, e); }
    return { ...est, styleAnchor: anchor, styleExpr: expr };
  }

  /** The run's estimate plus its depth maps through the API (one per picture): {..., depth}; #estimate sums it. */
  #withDepth(est, jobs, genDepth) {
    if (!genDepth) return est;
    const d = genDepthCost({ n: (jobs.anchor ? 1 : 0) + jobs.items.length, perMap: genDepth.ok ? genDepth.perMap : NaN, hasKey: genDepth.hasKey });
    // without a key the maps still have a price to show (the run is refused by the key check, never priced lower)
    if (d.code === "noKey" && Number.isFinite(d.perMap) && d.perMap >= 0) d.total = Math.round(d.perMap * d.n * 1e6) / 1e6;
    return { ...est, depth: d, imagesTotal: est.total, hasKey: est.hasKey && genDepth.hasKey };
  }

  /** The strip's generation options (its own model / quality, the shared mode; Now when the model has no batch). */
  #stripOpts() {
    const p = this.prefs;
    return { provider: p.stripProvider || STRIP_DEFAULTS.provider, model: p.stripModel || STRIP_DEFAULTS.model, quality: p.stripQuality || STRIP_DEFAULTS.quality, mode: p.mode };
  }

  /** The intro pose's generation options (its own model / quality, the shared mode and key colour). */
  #poseOpts() {
    const p = this.prefs;
    return { provider: p.poseProvider || POSE_DEFAULTS.provider, model: p.poseModel || POSE_DEFAULTS.model, quality: p.poseQuality || POSE_DEFAULTS.quality, mode: p.mode, keyColor: cleanKeyId(p.keyColor) };
  }

  /** How many references a pose sends (the anchor / portrait, + the reference sheet when the art has one). */
  #poseRefs() { return poseRefPaths(poseRefFor(this.actor, this.prefs.keyColor)).length || 1; }

  /** The whole run's estimate: pictures (+ depth maps) + the strip + the pose. Throws when a part cannot be estimated. */
  #estimate(jobs, genDepth, stripEst, poseEst, prefs = this.prefs, canvas = this.canvasSize) {
    const pics = jobs.anchor || jobs.items.length;
    let out = pics ? this.#withDepth(estimateFor(canvas, jobs, prefs), jobs, genDepth)
      : { anchor: 0, expressions: 0, perExpression: 0, total: 0, hasKey: true, modelLabel: "", size: "", source: "" };
    for (const [part, on, e] of [["strip", jobs.strip, stripEst], ["pose", jobs.pose, poseEst]]) {
      if (!on) continue;
      if (!e?.ok) throw new Error(e?.error || `${part} estimate`);
      out = { ...out, [part]: e, hasKey: out.hasKey && e.hasKey, modelLabel: out.modelLabel || e.modelLabel, size: out.size || e.size };
    }
    // everything the run pays for, part by part: pictures + depth maps + strip + pose (UX N3), one total for all views
    const cost = runCostOf(jobs, out);
    return { ...out, parts: cost.parts, unknown: cost.unknown, total: cost.total };
  }

  /** What the intro pose panel shows. */
  #poseContext(art, prog, pendKeys, est) {
    const g = art.introPoseGen ?? null;
    const status = prog.get(POSE_KEY) ?? pendKeys.get(POSE_KEY) ?? poseStatus(art);
    const ref = poseRefFor(this.actor, this.prefs.keyColor);
    // the honest price of the pose reference: one more reference picture (the estimate with it minus without it)
    let refPrice = NaN;
    if (est?.ok && ref) {
      const n = poseRefPaths(ref).length, other = estimatePose(this.#poseOpts(), ref.pose ? n - 1 : n + 1);
      if (other.ok) refPrice = Math.abs(est.cost - other.cost);
    }
    return {
      img: art.introPose ?? "", raw: g?.raw ?? "", status, selected: this.selected.has(POSE_KEY), history: g?.history ?? [],
      error: g?.error ?? null, ref, est, poseRef: art.introPoseRef ?? "", refPrice,
      info: g?.raw && art.introPose ? [g.model, g.quality, g.cost ? usd(g.cost) : "", g.poseRef ? t("PoseRef.Used", { file: fileLabel(g.poseRef) }) : ""].filter(Boolean).join(" · ") : ""
    };
  }

  /** What the strip panel shows. */
  #stripContext(art, prog, pendKeys, est) {
    const g = art.vsStripGen ?? null;
    const status = prog.get(STRIP_KEY) ?? pendKeys.get(STRIP_KEY) ?? stripStatus(art);
    const ref = stripRefFor(this.actor);
    const range = cropRange(STRIP_GEN.w, STRIP_GEN.h);
    const crop = Math.min(range.max, Math.max(range.min, cleanCrop(this.stripCrop ?? g?.crop)));
    return {
      img: art.vsStrip ?? "", raw: g?.raw ?? "", status, selected: this.selected.has(STRIP_KEY), canRevert: !!g?.history?.length,
      error: g?.error ?? null, ref, est, crop, range, cropChanged: !!g?.raw && Math.abs(crop - cleanCrop(g.crop)) > 0.002,
      info: g?.raw ? [g.model, g.quality, g.cost ? usd(g.cost) : ""].filter(Boolean).join(" · ") : ""
    };
  }

  /** The VS picture of this actor (the picture its card shows, cast-pure pictureOf) and its manual eye frame. */
  #eyesContext(art) {
    let src = "";
    try { src = pictureOf(recordOf(this.actor)); } catch (e) { console.warn(`${MODULE_ID} | eye frame picture`, e); }
    if (/\.svg([?#]|$)/i.test(src)) src = "";
    const saved = art.vsEyes ?? null;
    const own = saved && saved.src === src ? saved : null;
    return { src, saved: own, stale: !!saved && !own, hasStrip: !!art.vsStrip };
  }

  #jobs(art = this.#art()) {
    const sel = this.selected ?? new Set();
    const keys = GENERATED_KEYS.filter((k) => sel.has(k));
    const hasAnchor = !!art.sets[SET].anchor;
    const levels = Object.fromEntries(keys.map((k) => [k, this.#levelOf(k, art.sets[SET].items[k])]));
    const jobs = planJobs({ keys, levels, anchor: sel.has("neutral") || (!hasAnchor && keys.length > 0), keyColor: cleanKeyId(this.prefs.keyColor) });
    return { ...jobs, strip: sel.has(STRIP_KEY), pose: sel.has(POSE_KEY) };
  }

  #entryId() {
    const st = game.modules.get(MODULE_ID)?.api?.getState?.();
    return Object.values(st?.entries ?? {}).find((e) => e.actorUuid === this.actor.uuid)?.id ?? null;
  }

  /**
   * UX phase 3 (ai-gen I-6): the money meter ("Portfel") over the actions: spent this month, committed in running jobs and
   * this run against ai-gen's main limit (the numbers its limit check uses). "" without the kit or its live wallet.
   */
  #walletHTML(ui, c) {
    if (!ui || !c.gen || typeof ui.wallet !== "function") return "";
    // ai-gen R-14: one row (title + sum, bar, what is left) so the action bar leaves the grid its room at 1366x768
    try { return `<div class="mth-ws-wallet">${ui.moneyMeterHTML(ui.wallet(c.est ? orderOf(c.est, { batch: c.prefs.mode === "batch" && c.canBatch, depthBatch: c.genDepth?.mode === "batch" }) : 0), { compact: true, line: true, limitAction: c.limit ? "openLimits" : "", limitLabel: t("OpenLimits") })}</div>`; }
    catch (e) { console.warn(`${MODULE_ID} | money meter`, e); return ""; }
  }

  /** A short line of what the recipe makes and how: "Partia · GPT Image 2.5 Flare · wzorzec high · miny medium · 3 miny · …". */
  #recipeSummary(c) {
    const p = c.prefs, r = this.recipe;
    const model = c.cur?.label ?? `${p.provider}: ${p.model}`;
    const bits = [game.i18n.localize(`MTH.Ready.Mode.${p.mode === "batch" && c.canBatch ? "batch" : "now"}`), model, `${t("Anchor")} ${p.anchorQuality}`, `${t("Expression")} ${p.quality}`];
    if (r && r.id !== CUSTOM_ID) {
      const n = recipeKeys(r).length;
      bits.push(game.i18n.format("MTH.Ready.Summary.expr", { n, of: GENERATED_KEYS.length }));
      // ai-gen bugfix H-13: a part whose model has no Batch API runs Teraz even in a partia recipe
      const nowTag = (cur) => (p.mode === "batch" && c.canBatch && cur && !cur.batch ? ` (${game.i18n.localize("MTH.Ready.Mode.now")})` : "");
      const extra = [r.assets?.strip?.on ? t("Strip.Short") + nowTag(c.stripCur) : "", r.assets?.pose?.on ? t("Pose.Short") + nowTag(c.poseCur) : ""].filter(Boolean);
      if (extra.length) bits.push(extra.join(" + "));
    }
    bits.push(t(`Key.${cleanKeyId(p.keyColor)}`).replace(/\s*\(.*\)\s*$/, ""), game.i18n.localize(`MTH.Ready.Depth.${c.depthChoice}`));
    return bits.join(" · ");
  }

  /** ai-gen UX phase 4: "Przepis: [Własny ▾] summary [Zmień…] [Przepisy…]" (old controls behind Zmień…). "" without recipes. */
  #recipeLineHTML(c) {
    const api = recipesApi();
    if (!api) return "";
    const cur = this.recipe?.id ?? CUSTOM_ID;
    const list = api.list();
    const opts = list.map((r) => `<option value="${esc(r.id)}"${r.id === cur ? " selected" : ""}>${esc(api.name(r))}</option>`).join("");
    const dis = c.busy ? " disabled" : "";
    return `<div class="mth-ws-recipe">
        <label for="mth-ws-recipe-${esc(this.actor.id)}">${esc(game.i18n.localize("MTH.Ready.Recipe"))}</label>
        <select id="mth-ws-recipe-${esc(this.actor.id)}" name="recipe"${dis}>${opts}</select>
        <span class="mth-ws-recipe-sum">${esc(this.#recipeSummary(c))}</span>
        <button type="button" data-action="recipeMore" aria-expanded="${this.moreOpen ? "true" : "false"}"${dis}><i class="fa-solid fa-sliders"></i> ${esc(game.i18n.localize(this.moreOpen ? "MTH.Ready.Less" : "MTH.Ready.More"))}</button>
        ${typeof api.open === "function" ? `<button type="button" data-action="recipes" data-tooltip="${esc(game.i18n.localize("MTH.Ready.RecipesTip"))}"><i class="fa-solid fa-book"></i> ${esc(game.i18n.localize("MTH.Ready.Recipes"))}</button>` : ""}
      </div>`;
  }

  /** Another recipe picked: its prefs, its default selection and levels. */
  #setRecipe(id) {
    const api = recipesApi();
    this.recipe = api?.get(id) ?? api?.get(CUSTOM_ID) ?? null;
    game.settings.set(MODULE_ID, RECIPE_PREF, this.recipe?.id ?? CUSTOM_ID).catch(() => {});
    this.prefs = this.#effectivePrefs();
    this.#fitPrefs();
    this.levels = {};
    this.selected = null;
    this.render();
  }

  /** Recipes changed in ai-gen (editor, another GM): follow the current one again. */
  recipesChanged() {
    const id = this.recipe?.id ?? recipeId();
    this.recipe = recipesApi()?.get(id) ?? currentRecipe();
    if (this.recipe && this.recipe.id !== CUSTOM_ID) { this.prefs = { ...this.#effectivePrefs(), cap: this.prefs.cap }; this.#fitPrefs(); }
    if (this.rendered) this.render();
  }

  static #onRecipeMore() { this.moreOpen = !this.moreOpen; this.#refit = true; this.render(); }
  #refit = false;   // the next render fits the window's height again (settings opened / closed)
  static #onRecipes() { recipesApi()?.open?.({ id: this.recipe?.id }); }

  async _renderHTML(c) {
    const opt = (v, label, sel, dis = false) => `<option value="${esc(v)}"${sel ? " selected" : ""}${dis ? " disabled" : ""}>${esc(label)}</option>`;
    const statusText = (s) => statusOf(s);
    // UX phase 3: ai-gen's gen kit (status pill, cost chip, money meter) when a new enough ai-gen is active; else own markup
    const ui = kit();
    const tiles = c.tiles.map((x) => `
      <div class="mth-ws-tile is-${esc(x.status)}${x.selected ? " is-selected" : ""}" data-key="${esc(x.key)}">
        <label class="mth-ws-pick">${c.gen ? `<input type="checkbox" name="sel" value="${esc(x.key)}"${x.selected ? " checked" : ""}${c.busy ? " disabled" : ""}>` : ""}
          <span class="mth-ws-name">${esc(x.label)}${x.isAnchor ? ` <em>(${esc(t("Anchor"))})</em>` : ""}</span></label>
        <div class="mth-ws-media"><div class="mth-ws-thumb">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : `<i class="fa-solid fa-image"></i>`}</div>
          <div class="mth-ws-status">${statusPillFor(ui, x.status, statusText(x.status)) ?? esc(statusText(x.status))}</div></div>
        ${x.info ? `<div class="mth-ws-info mth-ws-clip" data-tooltip="${esc(x.info)}">${esc(x.info)}</div>` : ""}
        <div class="mth-ws-row">
          ${x.catalog && !x.isAnchor ? `<select name="level-${esc(x.key)}" data-tooltip="${esc(t("Level.Hint"))}"${c.busy ? " disabled" : ""}>${LEVELS.map((l) => opt(l, t(`Level.${l}`), l === x.level)).join("")}</select>` : ""}
          ${c.gen ? `<button type="button" data-action="regen" data-key="${esc(x.key)}" data-tooltip="${esc(t(x.isAnchor ? "RegenAnchor" : "Regen"))}"${c.busy ? " disabled" : ""}><i class="fa-solid fa-rotate"></i></button>` : ""}
          ${x.canRevert ? `<button type="button" data-action="revert" data-key="${esc(x.key)}" data-tooltip="${esc(t("Revert"))}"${c.busy ? " disabled" : ""}><i class="fa-solid fa-clock-rotate-left"></i></button>` : ""}
          ${x.unprocessed && c.gen ? `<button type="button" data-action="reprocess" data-key="${esc(x.key)}" data-tooltip="${esc(t("Reprocess"))}"${c.busy ? " disabled" : ""}><i class="fa-solid fa-gears"></i></button>` : ""}
          ${x.hasKeyed && c.gen ? `<button type="button" data-action="depth" data-key="${esc(x.key)}" data-tooltip="${esc(t(c.depthEngine === "generative" ? "DepthGen" : "Depth"))}"${c.busy ? " disabled" : ""}><i class="fa-solid fa-layer-group"></i></button>` : ""}
          ${x.img ? `<button type="button" data-action="stage" data-key="${esc(x.key)}" data-tooltip="${esc(t("Stage"))}"><i class="fa-solid fa-masks-theater"></i></button>` : ""}
        </div>
      </div>`).join("");
    const est = c.est;
    // ai-gen bugfix H-13: the timing of what THIS run sends (a 2.6 pose alone runs Teraz: 2.6 has no Batch API)
    const runMode = est ? runModeOf(est, c.prefs.mode === "batch" && c.canBatch) : "now";
    const estLine = !c.gen ? "" : c.estError ? `<p class="notification error">${esc(c.estError)}</p>`
      : !est ? `<p class="hint">${esc(t("Nothing"))}</p>`
      : `<p class="mth-ws-est"><strong>${esc(t("Estimate"))}:</strong> ${esc(est.parts.map(partText).join(" + "))} = ${ui
        // the kit's chip: the one price ("do ~$x"), the timing (Teraz / Partia) and where the number comes from
        ? `${ui.costChipHTML({ cost: est.total, mode: runMode === "batch" ? "batch" : "fast", source: kitSource(est.source) }, { showSource: true, decimals: 3 })}${est.unknown?.length ? " + ?" : ""}
         · ${esc(est.modelLabel)} · ${esc(est.size)}`
        : `<strong>${esc(usdTotal(est))}</strong>
         · ${esc(est.modelLabel)} · ${esc(runMode === "batch" ? t("Mode.batch") : t("Mode.now"))} · ${esc(est.size)}`}${est.hasKey ? "" : ` · <span class="mth-ws-warn">${esc(t("NoKey"))}</span>`}
         ${est.unknown.length ? `<br><span class="mth-ws-warn">${esc(t("UnknownPart", { parts: est.unknown.map((p) => partText({ part: p, n: est.parts.find((x) => x.part === p)?.n ?? 1, per: NaN, cost: NaN })).join(", ") }))}</span>` : ""}
         ${overCap(est.total, c.prefs.cap) ? `<br><span class="mth-ws-warn">${esc(t("OverCap", { cap: usd(c.prefs.cap) }))}</span>` : ""}
         ${c.limit ? `<br><span class="mth-ws-warn" role="status">${esc(t("LimitStop"))}${c.limitText ? ` ${esc(c.limitText)}` : ""}</span>` : ""}</p>`;
    const d = c.depth, dStep = d?.step, g = c.genDepth;
    const styleText = (st) => (st ? `${t(`DepthStyleSource.${st.source}`)}: ${st.path.split("/").pop()}` : t("DepthStyleSource.none"));
    const depthLine = g ? (!g.ok ? `<p class="notification warning mth-ws-depth">${esc(g.error)}</p>`
      : `<p class="hint mth-ws-depth">${esc(t(g.mode === "batch" ? "DepthGenReadyBatch" : "DepthGenReady", { model: g.modelLabel, quality: g.quality, cost: usd(g.perMap) }))}<br>
         ${esc(t("DepthStyleLine", { anchor: styleText(g.styleAnchor), expr: styleText(g.styleExpr) }))}${g.hasKey ? "" : ` · <span class="mth-ws-warn">${esc(t("NoKey"))}</span>`}</p>`)
      : !d ? "" : d.ok ? `<p class="hint mth-ws-depth">${esc(t("DepthReady", { model: `${dStep.label} ${dStep.dtype}` }))}</p>`
      : `<p class="notification warning mth-ws-depth">${esc(game.i18n.format(`MTH.Gen.DepthProblem.${d.code}`, { model: dStep?.label ?? "", size: dStep?.sizeMB ? `${dStep.sizeMB} MB` : "" }).replace(/^Talking Heads: /, ""))}</p>`;
    const thenFailed = c.thenFailed ? `<p class="notification warning mth-ws-then-failed">${esc(t("ThenFailedNote", { keys: keyNames(c.thenFailed.keys), error: c.thenFailed.error }))}</p>` : "";
    // ai-gen phase 3 (I-14): "Obrazy w partii: n" leads to ai-gen's Pracownia (W toku) when that ai-gen has it
    const prac = pracowniaOpener();
    const pend = c.pend.length ? `<p class="mth-ws-pending"><i class="fa-solid fa-hourglass-half" aria-hidden="true"></i> ${prac
      ? `<button type="button" class="mth-ws-linkbtn" data-action="pracownia" data-tooltip="${esc(t("PendingLinkTip"))}">${esc(t("PendingLink", { n: c.pend.length }))}</button> ${esc(t("PendingHint"))}`
      : esc(t("Pending", { n: c.pend.length }))}
      <button type="button" data-action="check">${esc(t("CheckNow"))}</button></p>` : "";
    // layout pass 2026-11-26: the recipe line, the depth line and the notes sit beside the portrait; the old settings
    // (behind "Zmień…" or always without recipes) open under that head, two columns wide
    // fit pass 2026-11-27: each field's explanation is behind a "?" by its label, and the fields flow in rows by their
    // width (two rows in the default window), so opening the settings no longer pushes the rest a screen down
    const settings = !c.gen ? "" : `
      <fieldset class="mth-ws-settings"${recipesApi() && !this.moreOpen ? " hidden" : ""}><legend>${esc(t("Settings"))}</legend>
        <div class="form-group"><label>${esc(t("Model"))}</label><div class="form-fields"><select name="model"${c.busy ? " disabled" : ""}>${c.models.map((m) => opt(m.value, m.label + (m.batch ? "" : ` (${t("NoBatchShort")})`), m.value === `${c.prefs.provider}|${c.prefs.model}`)).join("")}</select></div></div>
        <div class="form-group"><label>${esc(t("Mode.label"))} ${helpIcon(t(c.canBatch ? "Mode.hint" : "Mode.noBatch"))}</label><div class="form-fields"><select name="mode"${c.busy ? " disabled" : ""}>
          ${opt("batch", t("Mode.batch"), c.prefs.mode === "batch" && c.canBatch, !c.canBatch)}${opt("now", t("Mode.now"), c.prefs.mode !== "batch" || !c.canBatch)}</select></div></div>
        ${c.qualities ? `<div class="form-group"><label>${esc(t("Quality.anchor"))}</label><div class="form-fields"><select name="anchorQuality"${c.busy ? " disabled" : ""}>${c.qualities.map((q) => opt(q, q, q === c.prefs.anchorQuality)).join("")}</select></div></div>
        <div class="form-group"><label>${esc(t("Quality.expr"))}</label><div class="form-fields"><select name="quality"${c.busy ? " disabled" : ""}>${c.qualities.map((q) => opt(q, q, q === c.prefs.quality)).join("")}</select></div></div>` : ""}
        <div class="form-group"><label>${esc(t("KeyColor"))} ${helpIcon(t("KeyColorHint"))}</label><div class="form-fields"><select name="keyColor"${c.busy ? " disabled" : ""}>${Object.keys(KEY_COLORS).map((k) => opt(k, t(`Key.${k}`), k === cleanKeyId(c.prefs.keyColor))).join("")}</select></div></div>
        <div class="form-group"><label>${esc(t("DepthEngine.label"))} ${helpIcon(t("DepthEngine.hint"))}</label><div class="form-fields"><select name="depthChoice"${c.busy ? " disabled" : ""}>
          ${DEPTH_CHOICES.map((e) => opt(e, t(`DepthEngine.${e}`), e === c.depthChoice)).join("")}</select></div></div>
        <div class="form-group"><label>${esc(t("Strip.Model"))} ${helpIcon(t("Strip.ModelHint"))}</label><div class="form-fields"><select name="stripModel"${c.busy ? " disabled" : ""}>${c.models.map((m) => opt(m.value, m.label + (m.batch ? "" : ` (${t("NoBatchShort")})`), m.value === `${c.prefs.stripProvider}|${c.prefs.stripModel}`)).join("")}</select>
          ${c.stripQualities ? `<select name="stripQuality"${c.busy ? " disabled" : ""}>${c.stripQualities.map((q) => opt(q, q, q === c.prefs.stripQuality)).join("")}</select>` : ""}</div></div>
        <div class="form-group"><label>${esc(t("Pose.Model"))} ${helpIcon(t("Pose.ModelHint"))}</label><div class="form-fields"><select name="poseModel"${c.busy ? " disabled" : ""}>${c.models.map((m) => opt(m.value, m.label + (m.batch ? "" : ` (${t("NoBatchShort")})`), m.value === `${c.prefs.poseProvider}|${c.prefs.poseModel}`)).join("")}</select>
          ${c.poseQualities ? `<select name="poseQuality"${c.busy ? " disabled" : ""}>${c.poseQualities.map((q) => opt(q, q, q === c.prefs.poseQuality)).join("")}</select>` : ""}</div></div>
        <div class="form-group"><label>${esc(t("Cap"))} ${helpIcon(t("CapHint"))}</label><div class="form-fields"><input type="number" name="cap" min="0" step="0.05" value="${esc(c.prefs.cap)}"${c.busy ? " disabled" : ""}></div></div>
      </fieldset>`;
    const head = `
      <div class="mth-ws-head">
        <div class="mth-ws-src">${c.src ? `<img src="${esc(c.src)}" alt="">` : ""}<span>${esc(t("Source"))}${c.canvas ? ` · ${c.canvas.w}×${c.canvas.h}` : ""}</span></div>
        <div class="mth-ws-about">${c.gen ? this.#recipeLineHTML(c) : `<p class="notification warning">${esc(t(c.noAigen ? "NoAigen" : "NoApi"))}</p>`}${depthLine}
          ${c.set.anchor ? "" : `<p class="hint">${esc(t("NoAnchorYet"))}</p>`}${!c.src ? `<p class="notification warning">${esc(t("NoPortrait"))}</p>` : ""}</div>
      </div>`;
    // the canvas' own shape for the thumbnails (a 2 : 3 set gets 2 : 3 tiles, no empty band); kept between 1 : 2 and 1 : 1
    const ar = c.canvas?.w && c.canvas?.h ? Math.min(1, Math.max(0.5, c.canvas.w / c.canvas.h)) : 2 / 3;
    const exprs = `
      <fieldset class="mth-ws-exprs"><legend>${esc(t("GridTitle"))} ${helpIcon(t("About"))}</legend>
        <div class="mth-ws-grid" style="--mth-ar:${ar.toFixed(4)}">${tiles}</div>
      </fieldset>`;
    const div = document.createElement("div");
    // UX N1: the body scrolls inside a window bounded by the screen; the estimate and the actions stay in a bar under it
    // layout pass 2026-11-26: the strip and the pose share one row when the window is wide enough; the eye frame (used
    // only without a strip) is its own fold under the strip
    div.innerHTML = `<div class="mth-ws-body">${head}${settings}${thenFailed}${exprs}
      <div class="mth-ws-pair"><div class="mth-ws-col">${this.#stripHTML(c)}${this.#eyesHTML(c.strip.eyes)}</div>${this.#poseHTML(c)}</div></div>
      <div class="mth-ws-bar">${pend}${estLine}${this.#walletHTML(ui, c)}
      ${c.gen ? `<footer class="form-footer">
        <button type="button" data-action="selectMissing"${c.busy ? " disabled" : ""}><i class="fa-solid fa-list-check"></i> ${esc(t("SelectMissing"))}</button>
        <button type="button" data-action="depthSelected"${c.busy ? " disabled" : ""} data-tooltip="${esc(t(c.depthEngine === "generative" ? "DepthSelectedGen" : "DepthSelectedLocal"))}"><i class="fa-solid fa-layer-group"></i> ${esc(t("DepthSelected"))}</button>
        <button type="button" data-action="generate" class="mth-ws-go"${c.busy || !c.est || !c.src || c.limit ? " disabled" : ""}${c.limit ? ` data-tooltip="${esc(t("LimitStop"))}"` : ""}><i class="fa-solid fa-wand-magic-sparkles"></i> ${esc(t("Generate"))}${c.est ? ` (${esc(usdTotal(c.est))})` : ""}</button>
      </footer>` : ""}</div>`;
    return div;
  }

  /** The VS eye strip panel: pick, status, the current strip, regenerate / back, and the band on the raw picture. */
  #stripHTML(c) {
    const s = c.strip, dis = c.busy ? " disabled" : "";
    const err = s.error ? `<p class="notification ${s.error.code === "moderation" ? "warning" : "error"} mth-ws-strip-err">${esc(t(s.error.code === "moderation" ? "Strip.RefusedNote" : "Strip.FailedNote", { error: s.error.text }))}</p>` : "";
    const ref = s.ref ? t(`Strip.Ref.${s.ref.source}`) : t("Strip.Ref.none");
    // layout pass 2026-11-26: the raw picture with its band on the left, the strip it gives and the slider beside it
    const crop = s.raw ? `
      <div class="mth-ws-row mth-ws-crop-row"><label>${esc(t("Strip.Crop"))}</label>
        <input type="range" name="stripCrop" min="${s.range.min.toFixed(4)}" max="${s.range.max.toFixed(4)}" step="0.005" value="${s.crop.toFixed(4)}"${dis}>
        <button type="button" data-action="stripCrop" class="mth-ws-wide"${dis || (s.cropChanged ? "" : " disabled")} data-tooltip="${esc(t("Strip.CropHint"))}"><i class="fa-solid fa-crop-simple"></i> ${esc(t("Strip.Apply"))}</button></div>`
      : s.status === "manual" ? `<p class="hint">${esc(t("Strip.ManualHint"))}</p>` : "";
    return `
      <fieldset class="mth-ws-strip is-${esc(s.status)}${s.selected ? " is-selected" : ""}"><legend>${esc(t("Strip.Title"))} ${helpIcon(t("Strip.About"))}</legend>
        <div class="mth-ws-strip-head">
          <label class="mth-ws-pick">${c.gen ? `<input type="checkbox" name="sel" value="${STRIP_KEY}"${s.selected ? " checked" : ""}${dis}>` : ""}
            <span class="mth-ws-name">${esc(t("Strip.Pick"))}</span></label>
          <span class="mth-ws-status">${statusPillFor(kit(), s.status, statusOf(s.status, true)) ?? esc(statusOf(s.status, true))}</span>
          ${s.info ? `<span class="mth-ws-info">${esc(s.info)}</span>` : ""}
          <span class="mth-ws-info">${esc(t("Strip.RefLine", { ref }))}${s.est?.ok ? ` · ${esc(`${s.est.modelLabel} ${s.est.quality}`)} ≈ ${usd(s.est.cost)}` : ""}</span>
          <span class="mth-ws-row">
            ${c.gen ? `<button type="button" data-action="stripRegen" data-tooltip="${esc(t("Strip.Regen"))}"${dis || (s.ref ? "" : " disabled")}><i class="fa-solid fa-rotate"></i></button>` : ""}
            ${s.canRevert ? `<button type="button" data-action="stripRevert" data-tooltip="${esc(t("Revert"))}"${dis}><i class="fa-solid fa-clock-rotate-left"></i></button>` : ""}
          </span>
        </div>
        ${err}
        <div class="mth-ws-strip-body">
          ${s.raw ? `<div class="mth-ws-crop" style="--c:${s.crop.toFixed(4)};--band:${s.range.band.toFixed(4)}"><img src="${esc(s.raw)}" alt=""><div class="mth-ws-band"></div></div>` : ""}
          <div class="mth-ws-strip-side">
            <div class="mth-ws-strip-now${s.img ? "" : " is-empty"}">${s.img ? `<img src="${esc(s.img)}" alt="">` : `<span class="hint">${esc(t("Strip.None"))}</span>`}</div>
            ${crop}
          </div>
        </div>
      </fieldset>`;
  }

  /** The manual eye frame (user 2026-11-25 "ręczna ramka oczu"): the VS picture with a 4 : 1 frame the GM drags over
   *  the eyes, guide marks where a strip has its eyes, a preview of the band, save / suggest / remove. */
  #eyesHTML(e) {
    if (!e) return "";
    // layout pass 2026-11-26: a fold of its own, open while the character has no strip (the frame is used only then) or
    // as the GM left it; closed, its summary still says the frame's state
    const open = this.eyesOpen ?? (!e.hasStrip || e.stale);
    const state = [e.stale ? t("Eyes.State.stale") : e.saved ? t("Eyes.State.saved") : t("Eyes.State.none"), e.hasStrip ? t("Eyes.State.strip") : ""].filter(Boolean).join(" ");
    const head = `<summary><span class="mth-ws-eyes-title">${esc(t("Eyes.Title"))}</span> ${helpIcon(t("Eyes.About"))} <span class="hint mth-ws-eyes-sum">${esc(e.src ? state : t("Eyes.NoPicture"))}</span></summary>`;
    const fold = (inner) => `<details class="mth-ws-eyes-box" data-open0="${open ? 1 : 0}"${open ? " open" : ""}>${head}${inner}</details>`;
    if (!e.src) return fold(`<p class="hint">${esc(t("Eyes.NoPicture"))}</p>`);
    const G = EYE_GUIDE, pc = (v) => `${(v * 100).toFixed(2)}%`;
    const mark = (cx, cls) => `<i class="mth-ws-eyes-mark ${cls}" style="left:${pc(cx - G.w / 2)};width:${pc(G.w)};top:${pc(G.y - G.h / 2)};height:${pc(G.h)}"></i>`;
    return fold(`
        <div class="mth-ws-eyes">
          <div class="mth-ws-eyes-view" style="--mth-eyes-view:${eyesView()}px"><div class="mth-ws-eyes-pic" data-src="${esc(e.src)}"><img src="${esc(e.src)}" alt="" draggable="false">
            <div class="mth-ws-eyes-frame" hidden><i class="mth-ws-eyes-line" style="top:${pc(G.y)}"></i>${mark(G.left, "is-l")}${mark(G.right, "is-r")}<b class="is-tl"></b><b class="is-tr"></b><b class="is-bl"></b><b class="is-br"></b></div></div></div>
          <div class="mth-ws-eyes-side">
            <span class="hint">${esc(t("Eyes.Preview"))}</span>
            <canvas class="mth-ws-eyes-prev" width="480" height="${Math.round(480 / EYES_RATIO)}"></canvas>
            <p class="mth-ws-eyes-state hint" data-strip="${e.hasStrip ? 1 : 0}" data-stale="${e.stale ? 1 : 0}" data-saved="${e.saved ? 1 : 0}"></p>
            <div class="mth-ws-eyes-btns">
              ${[1, 2, 4].map((z) => `<button type="button" data-action="eyesZoom" data-z="${z}" class="mth-ws-eyes-z${z === this.eyesZoom ? " is-on" : ""}" data-tooltip="${esc(t("Eyes.Zoom"))}">${z}×</button>`).join("")}
            </div>
            <div class="mth-ws-eyes-btns">
              <button type="button" data-action="eyesSave" disabled><i class="fa-solid fa-floppy-disk"></i> ${esc(t("Eyes.Save"))}</button>
              <button type="button" data-action="eyesSuggest" data-tooltip="${esc(t("Eyes.SuggestHint"))}"><i class="fa-solid fa-wand-magic-sparkles"></i> ${esc(t("Eyes.Suggest"))}</button>
              ${e.saved || e.stale ? `<button type="button" data-action="eyesClear" data-tooltip="${esc(t("Eyes.Clear"))}"><i class="fa-solid fa-trash"></i></button>` : ""}
            </div>
          </div>
        </div>`);
  }

  /** The frame's first state on this picture: the saved frame, else the outline guess (faceBand) as a suggestion. */
  #eyesInit() {
    const box = this.element?.querySelector(".mth-ws-eyes-pic");
    if (!box) return;
    const img = box.querySelector("img");
    const go = () => {
      const W = img.naturalWidth, H = img.naturalHeight;
      if (!W || !H) return;
      const src = box.dataset.src;
      if (this.eyesDraft?.src !== src || this.eyesDraft.W !== W || this.eyesDraft.H !== H) {
        const saved = this.#art().vsEyes;
        const own = saved?.src === src;
        this.eyesDraft = { src, W, H, f: own ? fitInside(fromShares(saved, W, H), W, H) : this.#eyesGuess(img, W, H), dirty: !own };
      }
      this.#eyesSize(img, W, H);
      this.#eyesDraw();
    };
    if (img.complete && img.naturalWidth) go(); else img.addEventListener("load", go, { once: true });
  }

  /** The picture at the zoom (fit in the eyesView() square at 1x), the view scrolled so the frame is in its middle. */
  #eyesSize(img, W, H) {
    const v = eyesView(), k = Math.min(v / W, v / H) * (this.eyesZoom || 1);
    Object.assign(img.style, { width: `${Math.round(W * k)}px`, height: `${Math.round(H * k)}px` });
    const view = img.closest(".mth-ws-eyes-view"), f = this.eyesDraft?.f;
    if (view && f) { view.scrollLeft = (f.x + f.w / 2) * k - view.clientWidth / 2; view.scrollTop = (f.y + f.h / 2) * k - view.clientHeight / 2; }
  }

  #eyesGuess(img, W, H) {
    try { return suggestFrame(faceBand(profile({ bitmap: img, w: W, h: H })), W, H); }
    catch { return suggestFrame(null, W, H); }
  }

  /** Frame, preview band and state line from the draft (no render). */
  #eyesDraw() {
    const d = this.eyesDraft, root = this.element;
    const box = root?.querySelector(".mth-ws-eyes-pic");
    if (!d || !box || box.dataset.src !== d.src) return;
    const fr = box.querySelector(".mth-ws-eyes-frame"), pc = (v) => `${(v * 100).toFixed(3)}%`;
    Object.assign(fr.style, { left: pc(d.f.x / d.W), top: pc(d.f.y / d.H), width: pc(d.f.w / d.W), height: pc(d.f.h / d.H) });
    fr.hidden = false;
    const cv = root.querySelector(".mth-ws-eyes-prev");
    if (cv) {
      const x = cv.getContext("2d");
      x.fillStyle = "#0b1a3a"; x.fillRect(0, 0, cv.width, cv.height);
      try { x.drawImage(box.querySelector("img"), d.f.x, d.f.y, d.f.w, d.f.h, 0, 0, cv.width, cv.height); } catch { /* not loaded */ }
    }
    const st = root.querySelector(".mth-ws-eyes-state");
    if (st) {
      const parts = [];
      if (st.dataset.stale === "1") parts.push(t("Eyes.State.stale"));
      else if (st.dataset.saved !== "1") parts.push(t("Eyes.State.none"));
      parts.push(t(d.dirty ? "Eyes.State.unsaved" : "Eyes.State.saved"));
      if (st.dataset.strip === "1") parts.push(t("Eyes.State.strip"));
      st.textContent = parts.join(" ");
    }
    const save = root.querySelector("[data-action=eyesSave]");
    if (save) save.disabled = !d.dirty;
  }

  /** Drag on the picture: inside the frame moves it, elsewhere draws a new one (4 : 1, from the press point). */
  #eyesPointer(ev) {
    const box = ev.target?.closest?.(".mth-ws-eyes-pic");
    const d = this.eyesDraft;
    if (!box || !d || ev.button !== 0 || box.dataset.src !== d.src) return;
    ev.preventDefault();
    const r = box.querySelector("img").getBoundingClientRect();
    if (!r.width || !r.height) return;
    const pt = (e) => ({ x: ((e.clientX - r.left) / r.width) * d.W, y: ((e.clientY - r.top) / r.height) * d.H });
    const p0 = pt(ev), f0 = { ...d.f };
    // a corner (within 9 screen px) resizes from the opposite one; inside moves; elsewhere draws a new frame
    const kx = r.width / d.W, ky = r.height / d.H, grab = 9;
    const corners = [[f0.x, f0.y], [f0.x + f0.w, f0.y], [f0.x, f0.y + f0.h], [f0.x + f0.w, f0.y + f0.h]];
    const ci = corners.findIndex(([cx, cy]) => Math.abs((cx - p0.x) * kx) <= grab && Math.abs((cy - p0.y) * ky) <= grab);
    const anchor = ci >= 0 ? { x: corners[3 - ci][0], y: corners[3 - ci][1] } : null;
    const inside = !anchor && p0.x >= f0.x && p0.x <= f0.x + f0.w && p0.y >= f0.y && p0.y <= f0.y + f0.h;
    const sx = ev.clientX, sy = ev.clientY;
    box.setPointerCapture?.(ev.pointerId);
    box.classList.add(inside ? "is-moving" : "is-drawing");
    const cur = (e) => {                                      // the cursor tells what a press would do
      const q = pt(e), f = d.f;
      const near = [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]].some(([cx, cy]) => Math.abs((cx - q.x) * kx) <= grab && Math.abs((cy - q.y) * ky) <= grab);
      return near ? "nwse-resize" : q.x >= f.x && q.x <= f.x + f.w && q.y >= f.y && q.y <= f.y + f.h ? "move" : "crosshair";
    };
    box.style.cursor = cur(ev);
    const move = (e) => {
      if (Math.hypot(e.clientX - sx, e.clientY - sy) < 3) return;   // a click is not a drag
      const p = pt(e);
      d.f = anchor ? dragFrame(anchor, p, d.W, d.H) : inside ? moveFrame(f0, p.x - p0.x, p.y - p0.y, d.W, d.H) : dragFrame(p0, p, d.W, d.H);
      d.dirty = true;
      this.#eyesDraw();
    };
    const up = () => {
      box.removeEventListener("pointermove", move); box.removeEventListener("pointerup", up); box.removeEventListener("pointercancel", up);
      box.classList.remove("is-moving", "is-drawing"); box.style.cursor = "";
    };
    box.addEventListener("pointermove", move); box.addEventListener("pointerup", up); box.addEventListener("pointercancel", up);
  }

  /** The cursor over the picture: resize at a corner, move inside, draw elsewhere. */
  #eyesHover(ev) {
    if (ev.buttons) return;
    const box = ev.target?.closest?.(".mth-ws-eyes-pic"), d = this.eyesDraft;
    if (!box || !d) return;
    const r = box.querySelector("img").getBoundingClientRect();
    if (!r.width) return;
    const kx = r.width / d.W, ky = r.height / d.H, q = { x: (ev.clientX - r.left) / kx, y: (ev.clientY - r.top) / ky }, f = d.f;
    const near = [[f.x, f.y], [f.x + f.w, f.y], [f.x, f.y + f.h], [f.x + f.w, f.y + f.h]].some(([cx, cy]) => Math.abs((cx - q.x) * kx) <= 9 && Math.abs((cy - q.y) * ky) <= 9);
    box.style.cursor = near ? "nwse-resize" : q.x >= f.x && q.x <= f.x + f.w && q.y >= f.y && q.y <= f.y + f.h ? "move" : "crosshair";
  }

  /** The wheel over the picture resizes the frame round its middle. */
  #eyesWheel(ev) {
    const box = ev.target?.closest?.(".mth-ws-eyes-pic");
    const d = this.eyesDraft;
    if (!box || !d || box.dataset.src !== d.src) return;
    ev.preventDefault();
    d.f = scaleFrame(d.f, ev.deltaY < 0 ? 1.06 : 1 / 1.06, d.W, d.H);
    d.dirty = true;
    this.#eyesDraw();
  }

  static async #onEyesSave() {
    const d = this.eyesDraft;
    if (!d) return;
    const next = await writeArt(this.actor, (a) => setEyes(a, { src: d.src, ...toShares(d.f, d.W, d.H) }));
    if (next) { d.dirty = false; ui.notifications.info(t("Eyes.Saved", { name: this.actor.name })); }
    if (this.rendered) this.#eyesDraw();
  }

  static async #onEyesClear() {
    await writeArt(this.actor, (a) => setEyes(a, null));
    this.eyesDraft = null;
  }

  static #onEyesZoom(_ev, el) {
    this.eyesZoom = [1, 2, 4].includes(Number(el.dataset.z)) ? Number(el.dataset.z) : 1;
    for (const b of this.element.querySelectorAll("[data-action=eyesZoom]")) b.classList.toggle("is-on", Number(b.dataset.z) === this.eyesZoom);
    const img = this.element.querySelector(".mth-ws-eyes-pic img"), d = this.eyesDraft;
    if (img && d) this.#eyesSize(img, d.W, d.H);
  }

  static #onEyesSuggest() {
    const box = this.element?.querySelector(".mth-ws-eyes-pic"), d = this.eyesDraft;
    if (!box || !d) return;
    d.f = this.#eyesGuess(box.querySelector("img"), d.W, d.H);
    d.dirty = true;
    this.#eyesDraw();
  }

  /** The character intro pose panel: pick, status, the current pose, regenerate / back / stop using, and the history. */
  #poseHTML(c) {
    const s = c.pose, dis = c.busy ? " disabled" : "";
    const err = s.error ? `<p class="notification ${s.error.code === "moderation" ? "warning" : "error"} mth-ws-strip-err">${esc(t(s.error.code === "moderation" ? "Pose.RefusedNote" : "Pose.FailedNote", { error: s.error.text }))}</p>` : "";
    const ref = s.ref ? `${t(`Strip.Ref.${s.ref.source}`)}${s.ref.sheet ? ` + ${t("Pose.Sheet")}` : ""}${s.ref.pose ? ` + ${t("PoseRef.Short")}` : ""}, ${t(`Key.${s.ref.keyColor}`)}` : t("Strip.Ref.none");
    const hist = s.history.length ? `
      <div class="mth-ws-pose-hist"><span class="hint">${esc(t("Pose.History"))}</span>
        ${s.history.map((h, i) => `<button type="button" class="mth-ws-pose-old" data-action="posePick" data-index="${i}" data-tooltip="${esc(t("Pose.PickOld", { info: [[h.model, h.quality].filter(Boolean).join(" ") || t("Status.manual"), h.poseRef ? t("PoseRef.Used", { file: fileLabel(h.poseRef) }) : ""].filter(Boolean).join(" · ") }))}"${dis}><img src="${esc(h.img)}" alt="" loading="lazy">${h.poseRef ? `<i class="fa-solid fa-person-walking mth-ws-pose-mark" aria-hidden="true"></i>` : ""}</button>`).join("")}
      </div>` : "";
    return `
      <fieldset class="mth-ws-strip mth-ws-pose is-${esc(s.status)}${s.selected ? " is-selected" : ""}"><legend>${esc(t("Pose.Title"))} ${helpIcon(t("Pose.About"))}</legend>
        <div class="mth-ws-strip-head">
          <label class="mth-ws-pick">${c.gen ? `<input type="checkbox" name="sel" value="${POSE_KEY}"${s.selected ? " checked" : ""}${dis}>` : ""}
            <span class="mth-ws-name">${esc(t("Pose.Pick"))}</span></label>
          <span class="mth-ws-status">${statusPillFor(kit(), s.status, statusOf(s.status)) ?? esc(statusOf(s.status))}</span>
          ${s.info ? `<span class="mth-ws-info">${esc(s.info)}</span>` : ""}
          <span class="mth-ws-info">${esc(t("Strip.RefLine", { ref }))}${s.est?.ok ? ` · ${esc(`${s.est.modelLabel} ${s.est.quality}`)} ≈ ${usd(s.est.cost)}` : ""}</span>
          <span class="mth-ws-row">
            ${c.gen ? `<button type="button" data-action="poseRegen" data-tooltip="${esc(t("Pose.Regen"))}"${dis || (s.ref ? "" : " disabled")}><i class="fa-solid fa-rotate"></i></button>` : ""}
            ${s.history.length && s.img ? `<button type="button" data-action="posePick" data-index="0" data-tooltip="${esc(t("Revert"))}"${dis}><i class="fa-solid fa-clock-rotate-left"></i></button>` : ""}
            ${s.img ? `<button type="button" data-action="poseClear" data-tooltip="${esc(t("Pose.Clear"))}"${dis}><i class="fa-solid fa-ban"></i></button>` : ""}
          </span>
        </div>
        <div class="mth-ws-pose-body">
          <div class="mth-ws-pose-now${s.img ? "" : " is-empty"}">${s.img ? `<img src="${esc(s.img)}" alt="">` : `<span class="hint">${esc(t("Pose.None"))}</span>`}</div>
          <div class="mth-ws-pose-side">
            ${this.#poseRefHTML(c)}
            ${err}
            ${hist}
          </div>
        </div>
      </fieldset>`;
  }

  /** The GM's pose reference inside the pose panel: the picture itself (model input, always shown), choose / remove. */
  #poseRefHTML(c) {
    const s = c.pose, dis = c.busy ? " disabled" : "";
    const price = Number.isFinite(s.refPrice) && s.refPrice > 0 ? ` ${t("PoseRef.Price", { cost: usd(s.refPrice) })}` : "";
    const pic = s.poseRef
      ? `<button type="button" class="mth-ws-poseref-pic" data-action="poseRefView" data-tooltip="${esc(t("PoseRef.View"))}" aria-label="${esc(t("PoseRef.View"))}"><img src="${esc(s.poseRef)}" alt=""></button>`
      : `<span class="mth-ws-poseref-pic is-empty" aria-hidden="true"><i class="fa-solid fa-person-walking"></i></span>`;
    // fit pass 2026-11-27: what the reference does (what is copied, what stays the character's) sits behind the "?" by the
    // title, like the other sections' explanations; the file, the "none" state and the price stay visible
    const text = s.poseRef
      ? `<span class="mth-ws-poseref-name">${esc(fileLabel(s.poseRef))}</span>${price ? `<span class="hint">${esc(price.trim())}</span>` : ""}`
      : `<span class="hint">${esc(t("PoseRef.OffShort") + price)}</span>`;
    return `
        <div class="mth-ws-poseref${s.poseRef ? " is-set" : ""}">
          ${pic}
          <div class="mth-ws-poseref-text"><strong>${esc(t("PoseRef.Title"))} ${helpIcon(t(s.poseRef ? "PoseRef.On" : "PoseRef.Off"))}</strong>${text}</div>
          <span class="mth-ws-row">
            <button type="button" class="mth-ws-wide" data-action="poseRefPick"${dis}><i class="fa-solid fa-folder-open"></i> ${esc(t(s.poseRef ? "PoseRef.Change" : "PoseRef.Choose"))}</button>
            ${s.poseRef ? `<button type="button" data-action="poseRefClear" data-tooltip="${esc(t("PoseRef.Clear"))}" aria-label="${esc(t("PoseRef.Clear"))}"${dis}><i class="fa-solid fa-xmark"></i></button>` : ""}
          </span>
        </div>`;
  }

  /** The pose line of the run's confirmation: price, references, and the pose reference picture itself when one is sent. */
  #poseConfirmLine(e, ref, refText, after) {
    const refs = refText(ref?.source, ref?.sheet) + (ref?.pose ? ` + ${t("PoseRef.Short")}` : "");
    const pic = ref?.pose ? `<div class="mth-ws-poseref-confirm"><img src="${esc(ref.pose)}" alt=""><small>${esc(t("PoseRef.Confirm", { file: fileLabel(ref.pose) }))}</small></div>` : "";
    return `<li>${esc(t("Pose.Short"))} (${esc(`${e.modelLabel} ${e.quality}`)}, ${esc(t(e.mode === "batch" ? "Mode.batch" : "Mode.now"))}): ${usd(e.cost)}<br><small>${esc(t("Strip.RefLine", { ref: refs }) + after)}</small>${pic}</li>`;
  }

  _replaceHTML(result, content) {
    // a render keeps the body's scroll position (the body is replaced; UX N1)
    const top = content.querySelector(".mth-ws-body")?.scrollTop ?? 0;
    content.replaceChildren(...result.childNodes);
    const body = content.querySelector(".mth-ws-body");
    if (body && top) body.scrollTop = top;
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    this.#eyesInit();
    this.#scrollToFocus();
    if (this.#refit) { this.#refit = false; this.#fitHeight(true); }
    if (!options.isFirstRender) return;
    this.#autoH = this.position.height;
    this.#fitHeight();
    this.element.addEventListener("pointerdown", (ev) => this.#eyesPointer(ev));
    this.element.addEventListener("pointermove", (ev) => this.#eyesHover(ev));
    this.element.addEventListener("wheel", (ev) => this.#eyesWheel(ev), { passive: false });
    // the "?" explanations also open from the keyboard (Foundry's tooltips follow the pointer only)
    this.element.addEventListener("focusin", (ev) => { if (ev.target?.classList?.contains("mth-ws-help")) game.tooltip?.activate?.(ev.target); });
    this.element.addEventListener("focusout", (ev) => { if (ev.target?.classList?.contains("mth-ws-help")) game.tooltip?.deactivate?.(); });
    // the eye frame fold: remember it across renders; opened, the picture is fitted again (it had no size while closed)
    this.element.addEventListener("toggle", (ev) => {
      if (!ev.target?.classList?.contains("mth-ws-eyes-box")) return;
      // a fold rendered open fires "toggle" too: only a change from the rendered state is the GM's choice
      if (ev.target.open === (ev.target.dataset.open0 === "1")) return;
      ev.target.dataset.open0 = ev.target.open ? "1" : "0";
      this.eyesOpen = ev.target.open;
      const img = ev.target.querySelector(".mth-ws-eyes-pic img"), d = this.eyesDraft;
      if (ev.target.open && img && d) { this.#eyesSize(img, d.W, d.H); this.#eyesDraw(); }
      this.#fitHeight(true);
    }, true);
    this.element.addEventListener("change", async (ev) => {
      const el = ev.target;
      // an old setting under a recipe: Własny, after asking what it gets (R-07); cancelled: the control goes back
      if (el.closest?.(".mth-ws-settings") && SETTING_FIELDS.includes(el.name) && this.recipe && this.recipe.id !== CUSTOM_ID) {
        if (!(await this.#toCustom())) { this.render(); return; }
      }
      if (el.name === "sel") { el.checked ? this.selected.add(el.value) : this.selected.delete(el.value); }
      else if (el.name?.startsWith("level-")) this.levels[el.name.slice(6)] = cleanLevel(el.value);
      else if (el.name === "recipe") { this.#setRecipe(el.value); return; }
      else if (el.name === "model") { const [provider, model] = el.value.split("|"); Object.assign(this.prefs, { provider, model }); this.#fitPrefs(); savePrefs(this.prefs); }
      else if (["mode", "quality", "anchorQuality", "keyColor"].includes(el.name)) { this.prefs[el.name] = el.value; savePrefs(this.prefs); }
      else if (el.name === "depthChoice") { Object.assign(this.prefs, depthPrefsOf(el.value), { depthV: DEPTH_PREFS_V }); savePrefs(this.prefs); }
      else if (el.name === "cap") { this.prefs.cap = Math.max(0, Number(el.value) || 0); savePrefs({ ...prefs(), cap: this.prefs.cap }); }   // the cap is no recipe field
      else if (el.name === "stripModel") { const [stripProvider, stripModel] = el.value.split("|"); Object.assign(this.prefs, { stripProvider, stripModel }); this.#fitPrefs(); savePrefs(this.prefs); }
      else if (el.name === "stripQuality") { this.prefs.stripQuality = el.value; savePrefs(this.prefs); }
      else if (el.name === "poseModel") { const [poseProvider, poseModel] = el.value.split("|"); Object.assign(this.prefs, { poseProvider, poseModel }); this.#fitPrefs(); savePrefs(this.prefs); }
      else if (el.name === "poseQuality") { this.prefs.poseQuality = el.value; savePrefs(this.prefs); }
      else if (el.name === "stripCrop") { this.stripCrop = cleanCrop(el.value); this.#syncCrop(el); return; }
      else return;
      this.render();
    });
    // the band follows the slider while it moves (no render)
    this.element.addEventListener("input", (ev) => { if (ev.target.name === "stripCrop") { this.stripCrop = cleanCrop(ev.target.value); this.#syncCrop(ev.target); } });
    const refresh = foundry.utils.debounce(() => { if (this.rendered) this.render(); }, 150);
    this.hooks.push(["updateActor", Hooks.on("updateActor", (a) => { if (a.uuid === this.actor.uuid) { this.srcSize = null; refresh(); } })]);
    this.hooks.push(["aiImageGen.batchUpdate", Hooks.on("aiImageGen.batchUpdate", refresh)]);
    this.hooks.push([`${MODULE_ID}.genProgress`, Hooks.on(`${MODULE_ID}.genProgress`, (uuid) => { if (uuid === this.actor.uuid) refresh(); })]);
    this.hooks.push([`moinensTalkingHeads.stageChanged`, Hooks.on("moinensTalkingHeads.stageChanged", refresh)]);
  }

  /**
   * Layout pass 2026-11-26: on a tall screen the window opened at the screen's height with an empty band under short
   * content. It now takes its content's height when it opens, and grows again (up to the screen) when the settings or
   * the eye frame fold open. A height the GM set by resizing is never changed (#autoH = the last height set here).
   */
  async #fitHeight(grow = false) {
    // the eye frame picture gets its size when it has loaded: wait for the pictures (at most 2 s), then measure
    const imgs = [...(this.element?.querySelectorAll(".mth-ws-body img") ?? [])].filter((i) => !i.complete);
    await Promise.race([Promise.allSettled(imgs.map((i) => i.decode())), new Promise((r) => setTimeout(r, 2000))]);
    requestAnimationFrame(() => {
      const el = this.element, body = el?.querySelector(".mth-ws-body");
      if (!body || !this.rendered) return;
      // scrollHeight never drops under the box, so the content's own bottom (the last section) is measured
      const last = body.lastElementChild;
      if (!last) return;
      const used = last.getBoundingClientRect().bottom - body.getBoundingClientRect().top + body.scrollTop + 4;
      const spare = Math.floor(body.clientHeight - used);
      const h = this.position.height;
      if (this.#autoH !== null && Math.abs(h - this.#autoH) > 2) return;          // resized by the GM: theirs
      const max = maxHeight();
      const want = Math.max(420, Math.min(max, Math.round(el.offsetHeight - spare)));
      if (want === h || (want > h && !grow) || Math.abs(spare) <= 8) return;
      const top = Math.max(8, Math.min(this.position.top ?? 8, window.innerHeight - 8 - want));
      this.setPosition({ height: want, top });
      this.#autoH = this.position.height;
    });
  }
  #autoH = null;

  /** The readiness board opened this window at a slot: scroll it into view (once) and mark it for a moment. */
  #scrollToFocus() {
    const f = this.focus;
    if (!f) return;
    this.focus = null;
    const sel = { anchor: '.mth-ws-tile[data-key="neutral"]', expressions: ".mth-ws-grid", strip: ".mth-ws-strip:not(.mth-ws-pose)", eyes: ".mth-ws-eyes-box", pose: ".mth-ws-pose" }[f];
    const el = sel ? this.element?.querySelector(sel) : null;
    if (f === "eyes" && el && !el.open) { el.open = true; this.eyesOpen = true; }
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.classList.add("mth-ws-focus");
    setTimeout(() => el.classList.remove("mth-ws-focus"), 1600);
  }

  /** A model without batch falls back to Now; a quality the model lacks falls back to its default. */
  #fitPrefs() {
    const api = aigen(); if (!api) return;
    const m = api.providers.listModels(this.prefs.provider).find((x) => x.id === this.prefs.model);
    if (!api.providers.supportsBatchFor(this.prefs.provider, this.prefs.model)) this.prefs.mode = "now";
    if (m?.qualities) for (const k of ["quality", "anchorQuality"]) if (!m.qualities.includes(this.prefs[k])) this.prefs[k] = m.defaultQuality ?? "medium";
    const sm = api.providers.listModels(this.prefs.stripProvider).find((x) => x.id === this.prefs.stripModel);
    if (!sm) Object.assign(this.prefs, { stripProvider: STRIP_DEFAULTS.provider, stripModel: STRIP_DEFAULTS.model });
    else if (sm.qualities && !sm.qualities.includes(this.prefs.stripQuality)) this.prefs.stripQuality = sm.defaultQuality ?? "medium";
    const pm = api.providers.listModels(this.prefs.poseProvider).find((x) => x.id === this.prefs.poseModel);
    if (!pm) Object.assign(this.prefs, { poseProvider: POSE_DEFAULTS.provider, poseModel: POSE_DEFAULTS.model });
    else if (pm.qualities && !pm.qualities.includes(this.prefs.poseQuality)) this.prefs.poseQuality = pm.defaultQuality ?? "medium";
  }

  /** Move the band of the crop preview and enable "Apply" when the centre differs from the saved one. */
  #syncCrop(input) {
    const box = this.element.querySelector(".mth-ws-crop");
    box?.style.setProperty("--c", String(this.stripCrop));
    const saved = cleanCrop(this.#art().vsStripGen?.crop);
    const btn = this.element.querySelector("[data-action=stripCrop]");
    if (btn && !this.busy) btn.disabled = Math.abs(this.stripCrop - saved) <= 0.002;
    input?.setAttribute("aria-valuetext", `${Math.round(this.stripCrop * 100)}%`);
  }

  _onClose(options) {
    for (const [name, id] of this.hooks) Hooks.off(name, id);
    this.hooks = [];
    ExpressionWorkshop.#open.delete(this.actor.uuid);
    super._onClose?.(options);
  }

  /** Confirm the estimate, then run (Now: here, with progress on the tiles; Batch: submitted, results arrive later). */
  async #run(jobs) {
    // one run at a time, from the first click on: a second click while the estimate / confirmation is open is ignored
    if (this.busy || this.inFlight) return;
    this.inFlight = true;
    try { await this.#runConfirmed(jobs); } finally { this.inFlight = false; }
  }

  async #runConfirmed(jobs) {
    this.#fitPrefs();
    const p = { ...this.prefs, mode: this.prefs.mode === "batch" && aigen().providers.supportsBatchFor(this.prefs.provider, this.prefs.model) ? "batch" : "now" };
    const pics = !!(jobs.anchor || jobs.items.length);
    // the size the pictures will really be made at (a new anchor: the portrait's current size, read again now: wave-2 L5)
    const canvas = pics ? await this.#runCanvas(jobs, true) : null;
    if (pics && !canvas) return ui.notifications.warn(t("NoPortrait"));
    // depth through the API: one paid map per picture, confirmed together with the pictures
    const genDepth = pics && cleanDepthEngine(p.depthEngine) === "generative" ? await this.#genDepthInfo(canvas) : null;
    const so = this.#stripOpts();
    const stripEst = jobs.strip ? estimateStrip(so) : null;
    const po = this.#poseOpts();
    const poseEst = jobs.pose ? estimatePose(po, this.#poseRefs()) : null;
    let est;
    try { est = this.#estimate(jobs, genDepth, stripEst, poseEst, p, canvas); } catch (e) { return ui.notifications.warn(t("Notify.Error", { error: e.message })); }
    if (!est.hasKey) return ui.notifications.warn(t("NoKey"));
    if (genDepth && !est.depth?.ok) return ui.notifications.warn(est.depth?.code === "noKey" ? t("NoKey") : t("DepthNoEstimate", { error: genDepth.error ?? est.depth?.code ?? "" }));
    if (overCap(est.total, p.cap)) return ui.notifications.warn(t("OverCap", { cap: usd(p.cap) }));
    // ai-gen bugfix H-03: the whole run against ai-gen's limits BEFORE anything is sent (a partia paid, then the depth
    // partia or the strip refused, is half a run the GM never wanted); same refusal as ai-gen's plan, with "Limity"
    const block = runBlock(kit(), orderOf(est, { batch: pics && p.mode === "batch", depthBatch: genDepth?.mode === "batch" }));
    if (block) {
      let msg = "";
      try { msg = String(aigen()?.limits?.limitMessage?.(block) ?? ""); } catch { msg = ""; }
      const c = await DialogV2.wait({
        window: { title: t("Confirm.Title") },
        content: `<p>${esc(t("LimitStop"))}</p>${msg ? `<p>${esc(msg)}</p>` : ""}`,
        buttons: [{ action: "limits", label: t("OpenLimits"), icon: "fa-solid fa-sliders" }, { action: "close", label: t("Confirm.No"), default: true }],
        rejectClose: false, modal: true
      });
      if (c === "limits") this.#openLimits(block.which);
      return;
    }
    if (genDepth) p.depthGen = { approved: genDepth.perMap, mode: genDepth.mode === "batch" ? "batch" : "now" };
    // adversary TH #4: a new anchor is the strip's and pose's reference in BOTH modes. Now: they run after it here;
    // Batch: they ride on the anchor's batch item and go out when it arrives (like the expressions), each in its own mode
    const chain = !!(jobs.anchor && pics && p.mode === "batch");
    const refText = (r, sheet) => (jobs.anchor ? t("Strip.Ref.newAnchor") : t(`Strip.Ref.${r ?? "none"}`)) + (sheet ? ` + ${t("Pose.Sheet")}` : "");
    const after = chain ? ` · ${t("Strip.AfterAnchor")}` : "";
    const lines = [
      jobs.anchor ? `<li>${esc(t("Anchor"))} (${esc(p.anchorQuality)}): ${usd(est.anchor)}</li>` : "",
      jobs.items.length ? `<li>${jobs.items.length} × ${esc(t("Expression"))} (${esc(p.quality)}): ${usd(est.expressions)}<br><small>${esc(jobs.items.map((i) => t("Confirm.Item", { name: keyName(i.key), level: t(`Level.${i.level}`) })).join(", "))} · ${canvas.w}×${canvas.h}</small></li>` : "",
      est.depth ? `<li>${esc(t("DepthCostLine", { n: est.depth.n, cost: usd(est.depth.perMap), total: usd(est.depth.total) }))}<br><small>${esc(`${genDepth.modelLabel} ${genDepth.quality} · ${t(genDepth.mode === "batch" ? "DepthEngine.batch" : "DepthEngine.now")}`)} · ${esc(t("DepthStyleLine", { anchor: this.#styleText(genDepth.styleAnchor), expr: this.#styleText(genDepth.styleExpr) }))}</small></li>` : "",
      est.strip ? `<li>${esc(t("Strip.Short"))} (${esc(`${est.strip.modelLabel} ${est.strip.quality}`)}, ${esc(t(est.strip.mode === "batch" ? "Mode.batch" : "Mode.now"))}): ${usd(est.strip.cost)}<br><small>${esc(t("Strip.RefLine", { ref: refText(stripRefFor(this.actor)?.source) }) + after)}</small></li>` : "",
      est.pose ? this.#poseConfirmLine(est.pose, poseRefFor(this.actor, po.keyColor), refText, after) : "",
    ].join("");
    // a strip / pose alone may go Now although the mode is Batch (its model has no Batch API, e.g. 2.6 Sunburst)
    const extras = [est.strip, est.pose].filter(Boolean);
    const headMode = runModeOf(est, p.mode === "batch");
    // items a pending batch / a run in flight is already bringing (a deliberate regeneration stays possible, but never unnoticed)
    const dup = pendingInJobs(jobs, this.#pending());
    const dupLine = dup.length ? `<p class="notification warning">${esc(t("Confirm.Pending", { keys: keyNames(dup) }))}</p>` : "";
    const ok = await DialogV2.confirm({
      // layout pass 2026-11-26: wider than the default 400 px, so a whole run's lines wrap less and the dialog stays short
      window: { title: t("Confirm.Title") }, position: { width: 540 }, classes: ["mth-ws-confirm"],
      content: `${dupLine}<p>${esc(t("Confirm.Text", { name: this.actor.name, model: est.modelLabel, mode: t(headMode === "batch" ? "Mode.batch" : "Mode.now") }))}</p><ul>${lines}</ul>
        <p><strong>${esc(t("Confirm.Total", { total: usdTotal(est) }))}</strong><br><small>${esc(sumText(est))}</small></p><p class="hint">${esc(t(headMode === "batch" ? "Confirm.Batch" : "Confirm.Now"))}</p>`,
      yes: { label: t("Confirm.Yes", { total: usdTotal(est) }), icon: "fa-solid fa-wand-magic-sparkles" },
      no: { label: t("Confirm.No"), icon: "fa-solid fa-xmark", default: true },
      rejectClose: false, modal: true
    });
    if (!ok) return;
    this.busy = true; this.render();
    try {
      if (pics && p.mode === "batch") {
        if (chain) p.thenParts = { strip: jobs.strip ? { opts: so, mode: est.strip.mode } : null, pose: jobs.pose ? { opts: po, mode: est.pose.mode } : null };
        await runBatch(this.actor, jobs, p);
        ui.notifications.info(t("Notify.Submitted", { name: this.actor.name }));
        startPolling();
      } else if (pics) {
        const r = await runNow(this.actor, jobs, p);
        const msg = t("Notify.NowDone", { name: this.actor.name, done: r.done.length, cost: usd(r.cost) });   // a depth batch reports itself
        if (r.failed.length) ui.notifications.warn(`${msg} ${t("Notify.Failed", { list: r.failed.map((f) => `${keyName(f.key)}: ${f.error}${f.kept ? ` ${t("Notify.KeptPart")}` : ""}`).join("; ") })}`);
        else ui.notifications.info(msg);
      }
      if (jobs.strip && !chain) await this.#runStrip(so, est.strip.mode);
      if (jobs.pose && !chain) await this.#runPose(po, est.pose.mode);
      this.selected = new Set();
    } catch (e) {
      console.error(`${MODULE_ID} | generation`, e);
      ui.notifications.error(t("Notify.Error", { error: e.message }));
    } finally {
      this.busy = false;
      if (this.rendered) this.render();
    }
  }

  /** The strip of a run (after the pictures were sent / made); a provider refusal is reported by stripFailed. */
  async #runStrip(opts, mode) {
    try {
      if (mode === "batch") {
        await submitStrip(this.actor, opts);
        ui.notifications.info(t("Strip.Submitted", { name: this.actor.name }));
      } else {
        const r = await runStripNow(this.actor, opts);
        if (r.ok) ui.notifications.info(t("Strip.Done", { name: this.actor.name, cost: usd(r.cost) }));
      }
      this.stripCrop = null;
    } catch (e) {
      console.error(`${MODULE_ID} | strip`, e);
      ui.notifications.error(t("Strip.Failed", { name: this.actor.name, error: e.message }));
    }
  }

  /** The pose of a run (after the pictures and the strip); a provider refusal is reported by poseFailed. */
  async #runPose(opts, mode) {
    try {
      if (mode === "batch") {
        await submitPose(this.actor, opts);
        ui.notifications.info(t("Pose.Submitted", { name: this.actor.name }));
      } else {
        const r = await runPoseNow(this.actor, opts);
        if (r.ok) ui.notifications.info(t("Pose.Done", { name: this.actor.name, cost: usd(r.cost) }));
      }
    } catch (e) {
      console.error(`${MODULE_ID} | pose`, e);
      ui.notifications.error(t("Pose.Failed", { name: this.actor.name, error: e.message }));
    }
  }

  static async #onPoseRegen() { await this.#run({ anchor: false, anchorPrompt: "", items: [], pose: true }); }

  /** A paid Now picture whose processing failed: process it again from its kept raw picture (free; wave-2 L6). */
  static async #onReprocess(_ev, el) {
    const key = el.dataset.key;
    if (this.busy || this.inFlight) return;
    this.inFlight = true;
    this.busy = true; this.render();
    try {
      await reprocessUnprocessed(this.actor, key);
      ui.notifications.info(t("Notify.Reprocessed", { name: this.actor.name, key: keyName(key) }));
    } catch (e) {
      console.error(`${MODULE_ID} | process again ${key}`, e);
      ui.notifications.error(t("Notify.Error", { error: e.message }));
    } finally { this.busy = false; this.inFlight = false; if (this.rendered) this.render(); }
  }

  static async #onPosePick(_ev, el) {
    if (this.busy) return;
    await writeArt(this.actor, (a) => pickPose(a, Number(el.dataset.index)));
  }

  static async #onPoseClear() {
    if (this.busy) return;
    await writeArt(this.actor, (a) => clearPose(a));
  }

  /** Choose the pose reference: Foundry's file picker (world files, uploads); free, used by the next pose. */
  static async #onPoseRefPick() {
    if (this.busy || !game.user.isGM) return;
    const FP = foundry.applications.apps.FilePicker.implementation;
    const cur = normalizeArt(this.actor.getFlag(MODULE_ID, "art")).introPoseRef ?? "";
    const fp = new FP({
      type: "image", current: cur,
      callback: async (path) => {
        if (!path) return;
        const next = await writeArt(this.actor, (a) => setPoseRef(a, path));
        if (next === null) ui.notifications.warn(t("PoseRef.Bad"));
      }
    });
    await fp.render({ force: true });
  }

  /** The pose reference at full size (Foundry's image viewer, this client only). */
  static #onPoseRefView() {
    const src = normalizeArt(this.actor.getFlag(MODULE_ID, "art")).introPoseRef;
    if (!src) return;
    const IP = foundry.applications.apps.ImagePopout;
    new IP({ src, window: { title: t("PoseRef.Title") } }).render({ force: true });
  }

  static async #onPoseRefClear() {
    if (this.busy || !game.user.isGM) return;
    await writeArt(this.actor, (a) => setPoseRef(a, null));
  }

  static async #onStripRegen() { await this.#run({ anchor: false, anchorPrompt: "", items: [], strip: true }); }

  static async #onStripRevert() {
    await writeArt(this.actor, (a) => revertStrip(a));
    this.stripCrop = null;
  }

  static async #onStripCrop() {
    if (this.busy || this.stripCrop === null) return;
    this.busy = true; this.render();
    try {
      await recropActorStrip(this.actor, this.stripCrop);
      this.stripCrop = null;
    } catch (e) {
      console.error(`${MODULE_ID} | strip crop`, e);
      ui.notifications.error(t("Notify.Error", { error: e.message }));
    } finally { this.busy = false; if (this.rendered) this.render(); }
  }

  static #onOpenLimits() { this.#openLimits(this.#lastLimit?.which); }

  /** ai-gen's hub on Budżet with that limit focused (after a DialogV2 closes: next frame, so the focus stays there). */
  #openLimits(which) {
    const open = aigen()?.limits?.openLimitSettings;
    if (typeof open !== "function") return;
    setTimeout(() => open(which), 0);
  }

  static async #onGenerate() { await this.#run(this.#jobs()); }

  static async #onRegen(_ev, el) {
    const key = el.dataset.key;
    const art = this.#art();
    const level = this.#levelOf(key, art.sets[SET].items[key]);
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
    const list = keys.map((k, i) => `${keyName(k)}: ${this.#styleText(styles[i])}`).join(", ");
    const ok = await DialogV2.confirm({
      window: { title: t("DepthConfirm.Title") },
      content: `<p>${esc(t("DepthConfirm.Text", { name: this.actor.name, n: keys.length, model: g.modelLabel, quality: g.quality }))} ${esc(t(batch ? "DepthEngine.batch" : "DepthEngine.now"))}.</p>
        <p><small>${esc(list)}</small></p><p><strong>${esc(t("Estimate"))}: ${keys.length} × ${usd(g.perMap)} = ${usd(cost.total)}</strong></p>
        <p class="hint">${esc(t(batch ? "DepthConfirm.Batch" : "Confirm.Now"))}</p>`,
      yes: { label: t("DepthConfirm.Yes", { total: usd(cost.total) }), icon: "fa-solid fa-layer-group" },
      no: { label: t("Confirm.No"), icon: "fa-solid fa-xmark", default: true },
      rejectClose: false, modal: true
    });
    return ok ? { gen: { approved: g.perMap, mode: batch ? "batch" : "now" } } : null;
  }

  /** Make the maps of `keys` one after another (paid ones after #confirmDepth); through the Batch API: one batch. */
  async #depthFor(keys) {
    if (this.busy || this.inFlight) return;
    // a key whose map is already in a depth batch is not ordered again (wave-1 H2)
    const inBatch = pendingKeys(pendingBatches(this.actor.uuid)).depth;
    const skip = keys.filter((k) => inBatch.has(k));
    if (skip.length) ui.notifications.warn(t("DepthPending", { keys: keyNames(skip) }));
    keys = keys.filter((k) => !inBatch.has(k));
    if (!keys.length) return;
    this.inFlight = true;
    try { await this.#depthConfirmed(keys); } finally { this.inFlight = false; }
  }

  async #depthConfirmed(keys) {
    const c = await this.#confirmDepth(keys);
    if (!c) return;
    this.busy = true; this.render();
    if (c.gen?.mode === "batch") {
      try {
        const r = await submitDepthBatch(this.actor, keys, { approved: c.gen.approved });
        if (r.keys.length) ui.notifications.info(t("Notify.DepthSubmitted", { name: this.actor.name, n: r.keys.length }));
        const other = r.skipped.filter((s) => !DEPTH_CODES.includes(s.error));   // known codes: a message was shown
        if (other.length) ui.notifications.warn(t("Notify.Failed", { list: other.map((s) => `${keyName(s.key)}: ${s.error}`).join("; ") }));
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
    this.selected = missingSelection(this.#art(), this.#pending());   // minus pending / in-flight keys (wave-1 H2, wave-2 M1)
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
  game.settings.register(MODULE_ID, RECIPE_PREF, { scope: "client", config: false, type: String, default: CUSTOM_ID });
  // ai-gen UX phase 4: our columns on its "Gotowość" board + "Własny" from the saved settings (feature-detected)
  const withAigen = async (api) => {
    if (!api?.readiness && !api?.recipes) return;
    await registerReadiness(api, { prefs, openWorkshop: (actor, o) => ExpressionWorkshop.open(actor, o) });
    await migrateCustom(api);
  };
  Hooks.on("aiImageGen.ready", (api) => { withAigen(api).catch((e) => console.warn(`${MODULE_ID} | readiness`, e)); });
  Hooks.once("ready", () => { withAigen(aigen()).catch((e) => console.warn(`${MODULE_ID} | readiness`, e)); });
  Hooks.on("moinensAiGen.recipesUpdate", () => ExpressionWorkshop.recipesChanged());
  game.settings.register(MODULE_ID, PREFS, {
    scope: "client", config: false, type: Object, default: { ...DEFAULT_PREFS },
    onChange: (v) => ExpressionWorkshop.syncCap(v)   // the cap set in the ai-gen hub reaches open workshops
  });
  // depth through the API: the style example of a character that has no depth map yet (Szara Wampirzyca's map by default)
  game.settings.register(MODULE_ID, STYLE_SETTING, {
    name: "MTH.Gen.DepthStyleSetting.Name", hint: "MTH.Gen.DepthStyleSetting.Hint",
    scope: "world", config: true, restricted: true, type: String, default: STYLE_DEFAULT, filePicker: "image"
  });
  Hooks.on("getActorContextOptions", onActorContext);
}

export const openWorkshop = (actor, opts) => ExpressionWorkshop.open(actor, opts);
