// Discord voice focus, part of voice.mjs (cleanup TH-18): the settings and the config dialog.
import { MODULE_ID } from "./constants.mjs";
import { stageWriter } from "./th-sync.mjs";
import { cleanUserMap } from "./voice-core.mjs";
import { makeT, esc } from "./util.mjs";
import { isReady, DEFAULT_PORT, setting, bridge, HOOK } from "./voice.mjs";
import { restart } from "./voice-bridge.mjs";
import { recompute } from "./voice-sync.mjs";

// ------------------------------------------------------------------------------------------------ settings

function registerSettings() {
  const f = foundry.data.fields;
  const reconnect = () => { if (isReady) restart(); };
  game.settings.register(MODULE_ID, "voiceEnabled", {
    scope: "client", config: false, type: new f.BooleanField({ initial: false }), onChange: reconnect
  });
  game.settings.register(MODULE_ID, "voicePort", {
    scope: "client", config: false,
    type: new f.NumberField({ initial: DEFAULT_PORT, min: 1024, max: 65535, step: 1, integer: true }), onChange: reconnect
  });
  // A localhost shared secret between this browser and the bot; never the Discord token.
  game.settings.register(MODULE_ID, "voiceSecret", {
    scope: "client", config: false, type: new f.StringField({ initial: "", blank: true }), onChange: reconnect
  });
  game.settings.register(MODULE_ID, "discordUsers", {
    scope: "world", config: false, type: Object, default: {}, onChange: () => { if (isReady) recompute(); }
  });
  game.settings.registerMenu(MODULE_ID, "voiceConfig", {
    name: "MTH.Voice.Menu.Name", label: "MTH.Voice.Menu.Label", hint: "MTH.Voice.Menu.Hint",
    icon: "fa-brands fa-discord", type: VoiceConfig, restricted: true
  });
}

// ------------------------------------------------------------------------------------------------ config dialog

const { ApplicationV2 } = foundry.applications.api;
const t = makeT("");

export class VoiceConfig extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "mth-voice-config",
    tag: "form",
    // standard-form (layout pass 2026-11-26): labels beside their fields and the footer buttons in one row, as in core forms
    classes: ["mth-voice-config", "standard-form"],
    window: { title: "MTH.Voice.Config.Title", icon: "fa-brands fa-discord", resizable: true },
    position: { width: 520, height: "auto" },
    form: { handler: VoiceConfig.#onSubmit, closeOnSubmit: true },
    actions: { reconnect: VoiceConfig.#onReconnect }
  };

  #draft = {};
  #hook = null;

  // one window: the scene-control tool and the settings menu both do `new VoiceConfig()`; a second instance with the same
  // id would push the open one out of the DOM while it stays rendered, its hook live for the session (bughunt r3)
  constructor(options) {
    const open = foundry.applications.instances?.get(VoiceConfig.DEFAULT_OPTIONS.id);
    if (open instanceof VoiceConfig && open.rendered) return open;
    super(options);
  }

  async _prepareContext() {
    const saved = cleanUserMap(setting("discordUsers"));
    const members = bridge.members.map((m) => ({ ...m, present: true }));
    for (const id of Object.keys(saved)) if (!members.some((m) => m.id === id)) members.push({ id, name: id, present: false });
    const writer = stageWriter();
    return {
      status: bridge.status, error: bridge.error, discord: bridge.discord,
      enabled: this.#draft.enabled ?? !!setting("voiceEnabled"),
      port: this.#draft.port ?? (Number(setting("voicePort")) || DEFAULT_PORT),
      secret: this.#draft.secret ?? String(setting("voiceSecret") ?? ""),
      members: members.map((m) => ({ ...m, user: this.#draft[`map-${m.id}`] ?? saved[m.id] ?? "" })),
      users: game.users.contents.map((u) => ({ id: u.id, name: u.name, gm: u.isGM })),
      notWriter: writer && writer.id !== game.user.id ? writer.name : null
    };
  }

  async _renderHTML(c) {
    const statusText = t(`MTH.Voice.Status.${c.status}`) + (c.error ? ` (${t(`MTH.Voice.Error.${c.error}`)})` : "")
      + (c.status === "on" && c.discord ? ` · ${t(`MTH.Voice.Discord.${c.discord}`)}` : "");
    const userOpts = (sel) => [`<option value="">${esc(t("MTH.Voice.Members.None"))}</option>`]
      .concat(c.users.map((u) => `<option value="${esc(u.id)}"${u.id === sel ? " selected" : ""}>${esc(u.name)}${u.gm ? ` (${esc(t("MTH.Voice.Members.GM"))})` : ""}</option>`))
      .join("");
    const rows = c.members.map((m) => `
      <div class="form-group">
        <label>${m.avatar ? `<img src="${esc(m.avatar)}" alt="" width="24" height="24" style="border-radius:50%;vertical-align:middle;margin-right:6px;border:none">` : ""}${esc(m.name)}${m.present ? "" : ` <em>${esc(t("MTH.Voice.Members.Absent"))}</em>`}</label>
        <div class="form-fields"><select name="map-${esc(m.id)}">${userOpts(m.user)}</select></div>
      </div>`).join("");
    const html = `
      <p class="mth-voice-status"><strong>${esc(t("MTH.Voice.Config.Status"))}:</strong> ${esc(statusText)}</p>
      ${c.notWriter ? `<p class="notification warning">${esc(t("MTH.Voice.Config.NotWriter", { name: c.notWriter }))}</p>` : ""}
      <fieldset>
        <legend>${esc(t("MTH.Voice.Config.Connection"))}</legend>
        <div class="form-group">
          <label>${esc(t("MTH.Voice.Enabled.Name"))}</label>
          <div class="form-fields"><input type="checkbox" name="enabled"${c.enabled ? " checked" : ""}></div>
          <p class="hint">${esc(t("MTH.Voice.Enabled.Hint"))}</p>
        </div>
        <div class="form-group">
          <label>${esc(t("MTH.Voice.Port.Name"))}</label>
          <div class="form-fields"><input type="number" name="port" min="1024" max="65535" step="1" value="${esc(c.port)}"></div>
        </div>
        <div class="form-group">
          <label>${esc(t("MTH.Voice.Secret.Name"))}</label>
          <div class="form-fields"><input type="password" name="secret" autocomplete="off" value="${esc(c.secret)}"></div>
          <p class="hint">${esc(t("MTH.Voice.Secret.Hint"))}</p>
        </div>
      </fieldset>
      <fieldset>
        <legend>${esc(t("MTH.Voice.Members.Title"))}</legend>
        <p class="hint">${esc(t("MTH.Voice.Members.Hint"))}</p>
        ${rows || `<p class="hint">${esc(t("MTH.Voice.Members.Empty"))}</p>`}
      </fieldset>
      <footer class="form-footer">
        <button type="button" data-action="reconnect"><i class="fa-solid fa-rotate"></i> ${esc(t("MTH.Voice.Config.Reconnect"))}</button>
        <button type="submit"><i class="fa-solid fa-floppy-disk"></i> ${esc(t("MTH.Voice.Config.Save"))}</button>
      </footer>`;
    const div = document.createElement("div");
    div.innerHTML = html;
    return div;
  }

  _replaceHTML(result, content) { content.replaceChildren(...result.childNodes); }

  _onRender(context, options) {
    super._onRender?.(context, options);
    if (!options.isFirstRender) return; // the <form> element survives re-renders: listen once
    // Keep unsaved edits when a live status / member update re-renders the dialog.
    this.element.addEventListener("change", (ev) => {
      const el = ev.target;
      if (!el?.name) return;
      this.#draft[el.name] = el.type === "checkbox" ? el.checked : el.value;
    });
    this.#hook = Hooks.on(`${HOOK}.voiceStatus`, () => { if (this.rendered) this.render(); });
  }

  _onClose(options) {
    super._onClose?.(options);
    if (this.#hook !== null) Hooks.off(`${HOOK}.voiceStatus`, this.#hook);
    this.#hook = null; this.#draft = {};
  }

  static async #onSubmit(event, form) {
    const map = cleanUserMap(setting("discordUsers"));
    for (const sel of form.querySelectorAll('select[name^="map-"]')) {
      const id = sel.name.slice(4);
      if (sel.value) map[id] = sel.value; else delete map[id];
    }
    await game.settings.set(MODULE_ID, "discordUsers", cleanUserMap(map));
    const port = Math.round(Number(form.elements.port.value)) || DEFAULT_PORT;
    await game.settings.set(MODULE_ID, "voicePort", Math.min(65535, Math.max(1024, port)));
    await game.settings.set(MODULE_ID, "voiceSecret", String(form.elements.secret.value ?? "").trim());
    await game.settings.set(MODULE_ID, "voiceEnabled", !!form.elements.enabled.checked);
  }

  static #onReconnect() { bridge.told.clear(); restart(); }
}

// shared with the other parts of the voice.mjs split (cleanup TH-18)
export { registerSettings, t };
