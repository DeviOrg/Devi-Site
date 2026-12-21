/* Panel: a single channel (birthdays). */

import { render, renderNav } from "../app/shell.js";
import { api } from "../core/api.js";
import { button, h } from "../core/dom.js";
import { fail, toast } from "../core/errors.js";
import { t } from "../core/i18n.js";
import { channelById, settings, state } from "../state.js";
import { field, frame } from "../ui/frame.js";
import { channelSelect } from "../ui/selects.js";

/* ---------- panel: log channel and birthday channel ---------- */

const CHANNEL_PANELS = {
    birthdays: { path: "/birthday-channel", label: "birthdays.label", off: "birthdays.off", hint: "birthdays.hint" }
};

export function channelPanel(name) {
    const cfg = CHANNEL_PANELS[name];
    const form = state[name];
    const saved = settings(name).channel_id || "";
    const busy = !!state.busy[name];
    const id = "field-" + name;

    const warning = h("div", { class: "note note--warn", role: "note" }, t("channels.cant_send"));
    const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", function () {
        saveChannel(name);
    });
    const discard = button(t("common.discard"), "btn--line", function () {
        form.value = saved;
        render();
    });

    // Selecting only touches the buttons and the warning, so the select keeps keyboard focus.
    function sync() {
        const chosen = channelById(form.value);
        const changed = form.value !== saved;

        warning.hidden = !(chosen && chosen.kind === "text" && !chosen.can_send);
        save.disabled = !changed || busy;
        discard.disabled = !changed || busy;
        renderNav();
    }

    const select = channelSelect({
        id: id,
        kinds: ["text"],
        value: form.value,
        placeholder: t(cfg.off),
        requireSend: true,
        onchange: function (value) {
            form.value = value;
            sync();
        }
    });

    const hintParams = name === "birthdays" ? { hour: settings("birthdays").hour_utc } : {};
    const view = frame(name, {
        status: { on: !!saved, text: saved ? t("common.status_on") : t("common.status_off") },
        body: [field({ id: id, label: t(cfg.label), control: select, hint: t(cfg.hint, hintParams) }), warning],
        foot: [save, discard]
    });

    sync();
    return view;
}

async function saveChannel(name) {
    if (state.busy[name]) {
        return;
    }

    const form = state[name];
    state.busy[name] = true;
    render();

    try {
        const result = await api("PUT", CHANNEL_PANELS[name].path, { channel_id: form.value || null });

        settings(name).channel_id = result.channel_id;
        form.value = result.channel_id || "";
        toast("ok", form.value ? t("common.saved") : t("common.turned_off"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy[name] = false;
        render();
    }
}
