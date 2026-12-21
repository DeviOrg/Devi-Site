/* Panel: temporary voice channels. */

import { render, renderNav } from "../app/shell.js";
import { api } from "../core/api.js";
import { button, h } from "../core/dom.js";
import { fail, toast } from "../core/errors.js";
import { t } from "../core/i18n.js";
import { settings, state } from "../state.js";
import { field, frame } from "../ui/frame.js";
import { categorySelect, channelSelect } from "../ui/selects.js";

/* ---------- panel: temporary voice channels ---------- */

export function voiceDraft(voice) {
    return {
        lobby: voice.lobby_channel_id || "",
        category: voice.category_id || "",
        template: voice.name_template || ""
    };
}

export function voiceDirty() {
    const saved = settings("voice");
    const form = state.voice;

    if (form.lobby !== (saved.lobby_channel_id || "")) {
        return true;
    }
    // Category and name only matter while a lobby is set.
    return form.lobby !== "" && (
        form.category !== (saved.category_id || "") ||
        form.template.trim() !== (saved.name_template || "").trim()
    );
}

export function voicePanel() {
    const saved = settings("voice");
    const form = state.voice;
    const busy = !!state.busy.voice;
    const limits = state.data.limits;

    const botNote = h("div", { class: "note note--warn", role: "note" }, t("voice.bot_perms"));
    const preview = h("p", { class: "field__preview" });
    const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", saveVoice);
    const discard = button(t("common.discard"), "btn--line", function () {
        state.voice = voiceDraft(saved);
        render();
    });

    const category = categorySelect({
        id: "field-category",
        value: form.category,
        placeholder: t("voice.category_same"),
        disabled: !form.lobby,
        onchange: function (value) {
            form.category = value;
            sync();
        }
    });

    const template = h("input", {
        class: "input mono",
        type: "text",
        id: "field-template",
        value: form.template,
        placeholder: saved.default_name_template,
        maxlength: limits.max_name_template,
        autocomplete: "off",
        spellcheck: "false",
        disabled: !form.lobby,
        "aria-describedby": "field-template-hint",
        oninput: function (event) {
            form.template = event.target.value;
            sync();
        }
    });

    function sync() {
        const changed = voiceDirty();
        const name = (form.template.trim() || saved.default_name_template)
            .replace(/\[user\]|\{user\}/gi, t("voice.sample_name"))
            .slice(0, 100);
        const parts = t("voice.preview", { name: "\u0001" }).split("\u0001");

        category.querySelector("select").disabled = !form.lobby;
        template.disabled = !form.lobby;
        botNote.hidden = !form.lobby || saved.bot_can_manage;
        preview.hidden = !form.lobby;
        preview.replaceChildren(parts[0], h("b", null, name), parts[1] || "");
        save.disabled = !changed || busy;
        discard.disabled = !changed || busy;
        renderNav();
    }

    const lobby = channelSelect({
        id: "field-lobby",
        kinds: ["voice"],
        value: form.lobby,
        placeholder: t("voice.lobby_none"),
        onchange: function (value) {
            form.lobby = value;
            render("field-lobby");
        }
    });

    const view = frame("voice", {
        status: { on: !!saved.lobby_channel_id, text: saved.lobby_channel_id ? t("common.status_on") : t("common.status_off") },
        body: [
            field({ id: "field-lobby", label: t("voice.lobby_label"), control: lobby, hint: t("voice.lobby_hint") }),
            field({ id: "field-category", label: t("voice.category_label"), control: category }),
            field({ id: "field-template", label: t("voice.template_label"), control: template, hint: t("voice.template_hint"), extra: preview }),
            botNote
        ],
        foot: [save, discard]
    });

    sync();
    return view;
}

async function saveVoice() {
    if (state.busy.voice) {
        return;
    }

    const form = state.voice;
    state.busy.voice = true;
    render();

    try {
        const result = await api("PUT", "/temp-voice", {
            lobby_channel_id: form.lobby || null,
            category_id: form.category || null,
            name_template: form.template.trim() || null
        });

        state.data.settings.voice = result;
        state.voice = voiceDraft(result);
        toast("ok", result.lobby_channel_id ? t("common.saved") : t("common.turned_off"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.voice = false;
        render();
    }
}
