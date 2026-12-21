/* Panel: log channel and categories. */

import { render, renderNav } from "../app/shell.js";
import { api } from "../core/api.js";
import { button, h } from "../core/dom.js";
import { fail, toast } from "../core/errors.js";
import { t } from "../core/i18n.js";
import { sameSet } from "../core/utils.js";
import { channelById, settings, state } from "../state.js";
import { field, frame } from "../ui/frame.js";
import { channelSelect } from "../ui/selects.js";

/* ---------- panel: logs (channel + categories) ---------- */

const LOG_CATEGORY_ICONS = {
    messages: "💬", voice: "🔊", members: "👤", roles: "🎭", moderation: "🔨",
    warns: "⚠️", commands: "⚡", music: "🎵", temp_voices: "🎙️", channels: "📁",
    server: "🌐", invites: "📥", threads: "📜", events: "📺", giveaways: "🥳",
    permissions: "🛡️", settings: "⚙️"
};

export function logCategoriesEnabled(logs) {
    return ((logs && logs.categories) || []).filter(function (category) {
        return category.enabled;
    }).map(function (category) {
        return category.id;
    });
}

export function logsDirty() {
    const saved = settings("logs");

    return state.logs.value !== (saved.channel_id || "") || !sameSet(state.logs.enabled, logCategoriesEnabled(saved));
}

export function logsPanel() {
    const form = state.logs;
    const saved = settings("logs");
    const savedChannel = saved.channel_id || "";
    const categories = saved.categories || [];
    const busy = !!state.busy.logs;
    const id = "field-logs";

    const warning = h("div", { class: "note note--warn", role: "note" }, t("channels.cant_send"));
    const counter = h("p", { class: "field__hint" });
    const empty = h("div", { class: "note note--warn", role: "note" }, t("logs.none_enabled"));
    const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", function () {
        saveLogs();
    });
    const discard = button(t("common.discard"), "btn--line", function () {
        form.value = savedChannel;
        form.enabled = logCategoriesEnabled(saved);
        render();
    });

    // Only the buttons, the counter and the warnings change while editing, so focus stays where it is.
    function sync() {
        const chosen = channelById(form.value);

        warning.hidden = !(chosen && chosen.kind === "text" && !chosen.can_send);
        empty.hidden = form.enabled.length > 0;
        counter.textContent = t("logs.counter", { count: form.enabled.length, total: categories.length });
        save.disabled = !logsDirty() || busy;
        discard.disabled = !logsDirty() || busy;
        renderNav();
    }

    const select = channelSelect({
        id: id,
        kinds: ["text"],
        value: form.value,
        placeholder: t("logs.off"),
        requireSend: true,
        onchange: function (value) {
            form.value = value;
            sync();
        }
    });

    const rows = categories.map(function (category) {
        const rowId = "log-cat-" + category.id;
        const input = h("input", {
            type: "checkbox",
            id: rowId,
            checked: form.enabled.indexOf(category.id) >= 0,
            disabled: busy,
            onchange: function () {
                const without = form.enabled.filter(function (item) {
                    return item !== category.id;
                });

                form.enabled = input.checked ? without.concat(category.id) : without;
                sync();
            }
        });

        return h(
            "label",
            { class: "perm", for: rowId },
            h("span", { class: "switch" }, input),
            h(
                "span",
                { class: "perm__text" },
                h("span", { class: "perm__label" }, (LOG_CATEGORY_ICONS[category.id] || "📝") + " " + t("logs.categories." + category.id + ".name")),
                h("span", { class: "perm__desc" }, t("logs.categories." + category.id + ".description"))
            )
        );
    });

    function setAll(on) {
        form.enabled = on ? categories.map(function (category) {
            return category.id;
        }) : [];
        render();
    }

    const view = frame("logs", {
        status: { on: !!savedChannel, text: savedChannel ? t("common.status_on") : t("common.status_off") },
        body: [
            field({ id: id, label: t("logs.label"), control: select, hint: t("logs.hint") }),
            warning,
            h(
                "div",
                { class: "perm-group" },
                h("p", { class: "perm-group__title" }, t("logs.cats_title")),
                h("p", { class: "field__hint" }, t("logs.cats_hint")),
                counter,
                h("div", { class: "log-cats-actions" },
                    button(t("logs.enable_all"), "btn--line", function () { setAll(true); }),
                    button(t("logs.disable_all"), "btn--line", function () { setAll(false); })
                ),
                rows,
                empty
            )
        ],
        foot: [save, discard]
    });

    sync();
    return view;
}

async function saveLogs() {
    if (state.busy.logs) {
        return;
    }

    const form = state.logs;
    const saved = settings("logs");
    state.busy.logs = true;
    render();

    try {
        // Two endpoints, called only for what actually changed.
        if (form.value !== (saved.channel_id || "")) {
            state.data.settings.logs = await api("PUT", "/log-channel", { channel_id: form.value || null });
        }
        if (!sameSet(form.enabled, logCategoriesEnabled(settings("logs")))) {
            state.data.settings.logs = await api("PUT", "/log-categories", { enabled: form.enabled });
        }

        form.value = settings("logs").channel_id || "";
        form.enabled = logCategoriesEnabled(settings("logs"));
        toast("ok", t("common.saved"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.logs = false;
        render();
    }
}
