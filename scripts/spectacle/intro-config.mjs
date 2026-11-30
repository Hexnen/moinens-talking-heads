// "Character intro" window (plan §4.3, P8 = yes): the fields (title, quote, the primary and secondary colour, variant:
// "random without repeats" or one of the intro variants, intro-variants.mjs) and "show me" (a private preview on this
// screen only; the eye next to the variant plays the chosen variant, a random pick when "random"). Opened from the token
// HUD and the actor directory menu by the GM, or by the owner for their own character. Writes
// flags["moinens-talking-heads"].intro on the actor; an unlinked token writes its own flag (it overrides the actor's
// fields). Starting an intro for everyone stays the GM's (api.intro.play).
// v6 (dev/intro-variants-v6.md): two colours (empty = the variant's default look; a legacy single `color` is the
// primary) and a sampler: the pose (else the portrait) drawn in the window, a click on it sets the chosen field, and a
// row of suggested colours taken from the picture sets it in one click (color-sample.mjs).
import { MODULE_ID } from "../constants.mjs";
import { cleanIntro, isEmptyIntro, introPayload, introVariantOf, mergeIntro } from "./intro-data.mjs";
import { INTRO_VARIANTS, resolveVariant, cleanVariant } from "./intro-variants.mjs";
import { docsOf, introOf, ownIntroOf, recordOf } from "./adapter.mjs";
import { playLocal, tableNow } from "./player.mjs";
import { startShow, clampLength } from "./show-state.mjs";
import { introPalette } from "./intro-layout.mjs";
import { suggestColors, sampleAt } from "./color-sample.mjs";
import { makeT } from "../util.mjs";

const { ApplicationV2 } = foundry.applications.api;
const t = makeT("MTH.Show.Intro."); // every call passes the key only (localize)
const open = new Map(); // target uuid -> window
const HEX = /^#[0-9a-f]{6}$/i;
// layout pass 2026-11-26: the picture keeps its own shape in a box beside the "pick into" and the swatches (a 388 x 200
// box left a portrait pose 133 px wide between two dark bands)
const SAMPLER = Object.freeze({ boxW: 210, boxH: 240, readMax: 480 });

/** The document that holds the flag: an unlinked token's own, else the base actor. */
function holderOf(target) {
  const { token, base } = docsOf(target);
  return token && !token.actorLink ? token : base;
}

/** A private preview of an intro: built and played only on this screen, nothing written. own = the unlinked token's
 *  own fields (what a masked character shows, cast-pure masked); default: its stored flag. */
export function previewIntro(target, intro = null, own = null, variant = "") {
  const { token, actor } = docsOf(target);
  if (!actor) throw new Error("notActor");
  const doc = token ?? actor;
  const record = recordOf(doc), i = intro ?? introOf(doc), o = own ?? ownIntroOf(doc);
  // the variant: the one asked for, else the character's own, else a random pick that avoids the world's last ones
  // (nothing written: the rotation memory is the writer's)
  let recent = [];
  try { recent = game.settings.get(MODULE_ID, "introRecent") ?? []; } catch { /* not registered */ }
  const v = resolveVariant({ requested: variant, own: introVariantOf(record, i, o), recent }).variant;
  const payload = introPayload(record, i, o, v);
  const { show } = startShow(null, { kind: "intro", payload, tableMs: clampLength("intro", game.settings.get(MODULE_ID, "introLength")) },
    { now: tableNow(), lead: 300, newId: () => `p${foundry.utils.randomID(10)}` });
  return playLocal(show);
}

/** The sampler's picture: the intro pose, else the portrait the intro would show, else the actor's image. */
function samplerSrc(target) {
  const { token, actor } = docsOf(target);
  const r = recordOf(token ?? actor);
  return r.pose || r.art || r.actorImg || "";
}

/** Load a picture into a canvas read-back (scaled to readMax on its long side). null when it cannot be read. */
async function readPicture(src) {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.decoding = "async";
  img.src = src;
  try { await img.decode(); } catch { return null; }
  const k = Math.min(1, SAMPLER.readMax / Math.max(img.naturalWidth, img.naturalHeight, 1));
  const w = Math.max(1, Math.round(img.naturalWidth * k)), h = Math.max(1, Math.round(img.naturalHeight * k));
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0, w, h);
  try { return { img, w, h, data: g.getImageData(0, 0, w, h).data }; } catch { return { img, w, h, data: null }; } // a tainted (foreign) picture: shown, not read
}

class IntroConfig extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["mth-intro-config"], tag: "form", position: { width: 440 },
    window: { icon: "fa-solid fa-id-card", resizable: false },
    form: { closeOnSubmit: true, submitOnChange: false, handler: IntroConfig.#save },
    actions: { preview: IntroConfig.#preview, previewVariant: IntroConfig.#preview, clear: IntroConfig.#clear }
  };
  constructor(target, options = {}) { super(options); this.target = target; this.pickInto = "color"; }
  get title() { const { token, actor } = docsOf(this.target); return `${t("Title")}: ${token?.name ?? actor?.prototypeToken?.name ?? "?"}`; }

  async _renderHTML() {
    const cur = cleanIntro(holderOf(this.target)?.getFlag(MODULE_ID, "intro"));
    const shown = introOf(this.target);
    const div = document.createElement("div");
    div.className = "mth-intro-form standard-form";
    const row = (label, input) => { const g = document.createElement("div"); g.className = "form-group"; const l = document.createElement("label"); l.textContent = label; g.append(l, input); return g; };
    const text = (name, value, max, placeholder = "") => { const i = document.createElement("input"); i.type = "text"; i.name = name; i.maxLength = max; i.value = value; i.placeholder = placeholder; return i; };
    const quote = document.createElement("textarea"); quote.name = "quote"; quote.maxLength = 160; quote.value = cur.quote;
    // the two colours: hex + picker each; empty = the default look (the picker then shows the default's colour)
    const pal = introPalette(shown.color, shown.color2), def = introPalette("", "");
    const colorRow = (name, label, value, fallback) => {
      const field = text(name, value, 7, "#rrggbb"); field.pattern = "^#[0-9a-fA-F]{6}$"; field.classList.add("mth-ic-hex");
      field.placeholder = t("ColorDefault");
      const pick = document.createElement("input"); pick.type = "color"; pick.value = value || fallback; pick.dataset.pickFor = name;
      pick.setAttribute("aria-label", label);
      pick.addEventListener("input", () => { field.value = pick.value; this.#mark(); });
      field.addEventListener("input", () => { if (HEX.test(field.value)) pick.value = field.value.toLowerCase(); this.#mark(); });
      const g = row(label, field); g.append(pick); g.dataset.role = name; g.classList.add("mth-ic-color");
      g.addEventListener("focusin", () => this.#into(name));
      return g;
    };
    const c1 = colorRow("color", t("Color"), cur.color, shown.color || def.accent);
    const c2 = colorRow("color2", t("Color2"), cur.color2, shown.color2 || pal.sec);
    // the variant: "random without repeats" or one of the variants; the eye plays the chosen one here
    const sel = document.createElement("select"); sel.name = "variant";
    for (const v of ["", ...INTRO_VARIANTS]) {
      const o = document.createElement("option"); o.value = v; o.textContent = t(v ? `Variant.${v}` : "Variant.random");
      if (v === cur.variant) o.selected = true;
      sel.append(o);
    }
    const eye = document.createElement("button"); eye.type = "button"; eye.dataset.action = "previewVariant"; eye.className = "mth-in-vprev";
    eye.dataset.tooltip = t("PreviewVariant"); eye.setAttribute("aria-label", t("PreviewVariant"));
    eye.innerHTML = `<i class="fa-solid fa-eye" inert></i>`;
    const variantRow = row(t("VariantField"), sel); variantRow.append(eye);
    div.append(row(t("TitleField"), text("title", cur.title, 60, t("TitlePlaceholder"))), row(t("Quote"), quote), c1, c2, this.#samplerBlock(), variantRow);
    const hint = document.createElement("p"); hint.className = "hint"; hint.textContent = t("Hint"); div.append(hint);
    const foot = document.createElement("footer"); foot.className = "form-footer";
    foot.innerHTML = `<button type="button" data-action="preview"><i class="fa-solid fa-eye" inert></i><span></span></button>
      <button type="button" data-action="clear"><i class="fa-solid fa-eraser" inert></i><span></span></button>
      <button type="submit"><i class="fa-solid fa-floppy-disk" inert></i><span></span></button>`;
    const spans = foot.querySelectorAll("span"); spans[0].textContent = t("Preview"); spans[1].textContent = t("Clear"); spans[2].textContent = t("Save");
    div.append(foot);
    return div;
  }
  _replaceHTML(result, content) { content.replaceChildren(result); }
  _onRender(context, options) { super._onRender?.(context, options); this.#mark(); this.#loadSampler(); }

  /* ---------------- the sampler ---------------- */
  /** The block: "pick into" (primary / secondary), the picture (a click sets the chosen field) and the suggested swatches. */
  #samplerBlock() {
    const box = document.createElement("fieldset"); box.className = "mth-ic-sampler";
    const legend = document.createElement("legend"); legend.textContent = t("Sampler"); box.append(legend);
    const into = document.createElement("div"); into.className = "mth-ic-into"; into.setAttribute("role", "radiogroup"); into.setAttribute("aria-label", t("PickInto"));
    const lab = document.createElement("span"); lab.textContent = t("PickInto"); into.append(lab);
    for (const [name, key] of [["color", "Color"], ["color2", "Color2"]]) {
      const b = document.createElement("button"); b.type = "button"; b.dataset.into = name; b.setAttribute("role", "radio");
      const chip = document.createElement("i"); chip.className = "mth-ic-chip"; chip.setAttribute("inert", "");
      const s = document.createElement("span"); s.textContent = t(key);
      b.append(chip, s);
      b.addEventListener("click", () => this.#into(name));
      into.append(b);
    }
    const stage = document.createElement("div"); stage.className = "mth-ic-stage";
    const canvas = document.createElement("canvas"); canvas.className = "mth-ic-pic"; canvas.width = SAMPLER.boxW; canvas.height = SAMPLER.boxH;
    canvas.dataset.tooltip = t("SamplerClick"); canvas.setAttribute("aria-label", t("SamplerClick"));
    const loupe = document.createElement("div"); loupe.className = "mth-ic-loupe"; loupe.hidden = true;
    const empty = document.createElement("p"); empty.className = "mth-ic-empty hint"; empty.textContent = t("SamplerNone"); empty.hidden = true;
    stage.append(canvas, loupe, empty);
    const sug = document.createElement("div"); sug.className = "mth-ic-swatches";
    const sl = document.createElement("span"); sl.textContent = t("Suggested"); sug.append(sl);
    const side = document.createElement("div"); side.className = "mth-ic-side"; side.append(into, sug);
    box.append(stage, side);
    return box;
  }

  /** Choose the field the sampler sets. */
  #into(name) { this.pickInto = name === "color2" ? "color2" : "color"; this.#mark(); }

  /** Mirror the state: the active "pick into" button, each button's chip in its field's colour (empty = the default's). */
  #mark() {
    const el = this.element; if (!el) return;
    const v = (n) => el.querySelector(`[name="${n}"]`)?.value ?? "";
    const c = v("color"), c2 = v("color2");
    const pal = introPalette(HEX.test(c) ? c : "", HEX.test(c2) ? c2 : "");
    for (const b of el.querySelectorAll(".mth-ic-into button")) {
      const on = b.dataset.into === this.pickInto;
      b.classList.toggle("active", on); b.setAttribute("aria-checked", String(on));
      b.querySelector(".mth-ic-chip").style.background = b.dataset.into === "color" ? pal.accent : pal.sec;
    }
    for (const g of el.querySelectorAll(".mth-ic-color")) g.classList.toggle("is-target", g.dataset.role === this.pickInto);
  }

  /** Set the chosen field (and its picker) to a colour, then move "pick into" on from the primary to the secondary. */
  #apply(hex) {
    if (!HEX.test(hex)) return;
    const el = this.element, name = this.pickInto;
    const field = el.querySelector(`[name="${name}"]`), pick = el.querySelector(`[data-pick-for="${name}"]`);
    if (field) field.value = hex.toLowerCase();
    if (pick) pick.value = hex.toLowerCase();
    if (name === "color") this.pickInto = "color2";
    this.#mark();
  }

  async #loadSampler() {
    const el = this.element, canvas = el?.querySelector(".mth-ic-pic");
    if (!canvas) return;
    const src = samplerSrc(this.target), empty = el.querySelector(".mth-ic-empty");
    const pic = src ? await readPicture(src) : null;
    if (!this.element?.contains(canvas)) return;               // re-rendered meanwhile
    if (!pic) { canvas.hidden = true; empty.hidden = false; return; }
    // the picture fitted (contain) into the box, drawn on the visible canvas at the screen's pixel ratio
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const k = Math.min(SAMPLER.boxW / pic.w, SAMPLER.boxH / pic.h);
    const dw = Math.round(pic.w * k), dh = Math.round(pic.h * k);
    canvas.style.width = `${dw}px`; canvas.style.height = `${dh}px`;
    canvas.width = Math.round(dw * dpr); canvas.height = Math.round(dh * dpr);
    canvas.getContext("2d").drawImage(pic.img, 0, 0, canvas.width, canvas.height);
    const sug = el.querySelector(".mth-ic-swatches");
    if (!pic.data) { sug.hidden = true; canvas.classList.add("is-foreign"); return; }
    const at = (ev) => { const r = canvas.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * pic.w, y: (ev.clientY - r.top) / r.height * pic.h, px: ev.clientX - r.left, py: ev.clientY - r.top }; };
    const loupe = el.querySelector(".mth-ic-loupe");
    canvas.addEventListener("pointermove", (ev) => {
      const p = at(ev), hex = sampleAt(pic.data, pic.w, pic.h, p.x, p.y);
      loupe.hidden = !hex;
      if (hex) { loupe.style.background = hex; loupe.style.left = `${canvas.offsetLeft + p.px + 12}px`; loupe.style.top = `${canvas.offsetTop + p.py - 30}px`; loupe.textContent = hex; loupe.style.color = introPalette("", hex).secInk; }
    });
    canvas.addEventListener("pointerleave", () => { loupe.hidden = true; });
    canvas.addEventListener("click", (ev) => { const p = at(ev); this.#apply(sampleAt(pic.data, pic.w, pic.h, p.x, p.y)); });
    for (const hex of suggestColors(pic.data, pic.w, pic.h)) {
      const b = document.createElement("button"); b.type = "button"; b.className = "mth-ic-swatch"; b.style.background = hex;
      b.dataset.hex = hex; b.dataset.tooltip = hex; b.setAttribute("aria-label", `${t("Suggested")} ${hex}`);
      b.addEventListener("click", () => this.#apply(hex));
      sug.append(b);
    }
  }

  #values() { const fd = new foundry.applications.ux.FormDataExtended(this.element); return cleanIntro(fd.object); }

  static async #save(_event, _form, formData) {
    const intro = cleanIntro(formData.object);
    const holder = holderOf(this.target);
    if (!holder?.isOwner) return ui.notifications?.warn(game.i18n.localize("MTH.Show.Err.notOwner"));
    if (isEmptyIntro(intro)) await holder.unsetFlag(MODULE_ID, "intro");
    else await holder.setFlag(MODULE_ID, "intro", intro);
  }
  static #preview() {
    const { token, actor, base } = docsOf(this.target);
    const own = this.#values();
    // the form stands for the level it edits, as it is (a cleared field = cleared, not the saved value; bughunt r4): an
    // unlinked token's form goes over the base actor's flag (mergeIntro, as the show does); an actor's (or a linked
    // token's) form is the whole intro. The form's variant wins ("" = random: a fresh pick on every click)
    const tokenLevel = holderOf(this.target) === token && !!token;
    const intro = tokenLevel ? mergeIntro(base?.getFlag?.(MODULE_ID, "intro"), own) : own;
    try {
      previewIntro(token ?? actor, intro, tokenLevel ? own : {}, cleanVariant(own.variant));
    } catch (e) { console.warn(`${MODULE_ID} | intro preview`, e); }
  }
  static #clear() {
    for (const n of ["title", "quote", "color", "color2", "variant"]) { const i = this.element.querySelector(`[name="${n}"]`); if (i) i.value = ""; }
    const def = introPalette("", "");
    for (const [n, hex] of [["color", def.accent], ["color2", def.sec]]) { const p = this.element.querySelector(`[data-pick-for="${n}"]`); if (p) p.value = hex; }
    this.pickInto = "color"; this.#mark();
  }

  async close(options) { open.delete(this.key); return super.close(options); }
}

/** Open (or bring up) the intro window of a token / actor. */
export function openIntroConfig(target) {
  const { token, actor } = docsOf(target);
  if (!actor) return null;
  const key = (token ?? actor).uuid;
  let app = open.get(key);
  if (!app) { app = new IntroConfig(token ?? actor); app.key = key; open.set(key, app); }
  app.render({ force: true });
  return app;
}
