// "Character intro" window (plan §4.3, P8 = yes): the fields (title, quote, colour, variant: "random without repeats" or
// one of the intro variants, intro-variants.mjs) and "show me" (a private preview on this screen only; the eye next to
// the variant plays the chosen variant, a random pick when "random"). Opened from the token HUD and the actor directory menu by the GM, or by the owner for
// their own character. Writes flags["moinens-talking-heads"].intro on the actor; an unlinked token writes its own
// flag (it overrides the actor's fields). Starting an intro for everyone stays the GM's (api.intro.play).
import { MODULE_ID } from "../constants.mjs";
import { cleanIntro, isEmptyIntro, introPayload, introVariantOf } from "./intro-data.mjs";
import { INTRO_VARIANTS, resolveVariant, cleanVariant } from "./intro-variants.mjs";
import { docsOf, introOf, ownIntroOf, recordOf } from "./adapter.mjs";
import { playLocal, tableNow } from "./player.mjs";
import { startShow, clampLength } from "./show-state.mjs";

const { ApplicationV2 } = foundry.applications.api;
const t = (k) => game.i18n.localize(`MTH.Show.Intro.${k}`);
const open = new Map(); // target uuid -> window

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

class IntroConfig extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["mth-intro-config"], tag: "form", position: { width: 420 },
    window: { icon: "fa-solid fa-id-card", resizable: false },
    form: { closeOnSubmit: true, submitOnChange: false, handler: IntroConfig.#save },
    actions: { preview: IntroConfig.#preview, previewVariant: IntroConfig.#preview, clear: IntroConfig.#clear }
  };
  constructor(target, options = {}) { super(options); this.target = target; }
  get title() { const { token, actor } = docsOf(this.target); return `${t("Title")}: ${token?.name ?? actor?.prototypeToken?.name ?? "?"}`; }

  async _renderHTML() {
    const cur = cleanIntro(holderOf(this.target)?.getFlag(MODULE_ID, "intro"));
    const shown = introOf(this.target);
    const div = document.createElement("div");
    div.className = "mth-intro-form standard-form";
    const row = (label, input) => { const g = document.createElement("div"); g.className = "form-group"; const l = document.createElement("label"); l.textContent = label; g.append(l, input); return g; };
    const text = (name, value, max, placeholder = "") => { const i = document.createElement("input"); i.type = "text"; i.name = name; i.maxLength = max; i.value = value; i.placeholder = placeholder; return i; };
    const quote = document.createElement("textarea"); quote.name = "quote"; quote.maxLength = 160; quote.value = cur.quote;
    const color = text("color", cur.color, 7, "#rrggbb"); color.pattern = "^#[0-9a-fA-F]{6}$";
    const pick = document.createElement("input"); pick.type = "color"; pick.value = cur.color || shown.color || "#ffd400";
    pick.addEventListener("input", () => { color.value = pick.value; });
    const colorRow = row(t("Color"), color); colorRow.append(pick);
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
    div.append(row(t("TitleField"), text("title", cur.title, 60, t("TitlePlaceholder"))), row(t("Quote"), quote), colorRow, variantRow);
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

  #values() { const fd = new foundry.applications.ux.FormDataExtended(this.element); return cleanIntro(fd.object); }

  static async #save(_event, _form, formData) {
    const intro = cleanIntro(formData.object);
    const holder = holderOf(this.target);
    if (!holder?.isOwner) return ui.notifications?.warn(game.i18n.localize("MTH.Show.Err.notOwner"));
    if (isEmptyIntro(intro)) await holder.unsetFlag(MODULE_ID, "intro");
    else await holder.setFlag(MODULE_ID, "intro", intro);
  }
  static #preview() {
    const { token, actor } = docsOf(this.target);
    const base = introOf(this.target), own = this.#values();
    const ownOnly = holderOf(this.target) === token ? own : {};
    // the form's variant wins ("" = random: a fresh pick on every click)
    try { previewIntro(token ?? actor, { title: own.title || base.title, quote: own.quote || base.quote, color: own.color || base.color, variant: own.variant || base.variant }, ownOnly, cleanVariant(own.variant || base.variant)); }
    catch (e) { console.warn(`${MODULE_ID} | intro preview`, e); }
  }
  static #clear() { for (const n of ["title", "quote", "color", "variant"]) { const i = this.element.querySelector(`[name="${n}"]`); if (i) i.value = ""; } }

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
