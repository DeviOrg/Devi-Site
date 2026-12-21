/* Panel: bot profile (avatar, banner). */

import { render } from "../app/shell.js";
import { api } from "../core/api.js";
import { button, h } from "../core/dom.js";
import { fail, toast } from "../core/errors.js";
import { t } from "../core/i18n.js";
import { settings, state } from "../state.js";
import { field, frame } from "../ui/frame.js";

/* ---------- panel: bot profile (avatar, banner) ---------- */

export function formatSize(bytes) {
    return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
}

export function personalizationPanel() {
    const saved = settings("personalization");
    const form = state.personalization;
    const busy = !!state.busy.personalization;
    const limits = saved.limits || {};
    const rate = saved.rate_limit || {};
    const maxBytes = Number(limits.max_file_bytes) || 10 * 1048576;
    const maxMb = Math.floor(maxBytes / 1048576);
    const syncers = [];

    function block(name) {
        const url = saved[name + "_url"];
        const preview = url
            ? h("img", { class: "persona__img persona__img--" + name, src: url, alt: t("personalization." + name + ".alt") })
            : h("div", { class: "persona__img persona__img--empty persona__img--" + name }, t("personalization.default_image"));

        const picked = h("span", { class: "field__hint persona__picked" });
        // The label of a native file input ("Choose file") is drawn by the browser in the language of
        // the browser, not of this page. The input stays (hidden) for the picker and the keyboard;
        // the visible button is our own, translated label.
        const input = h("input", {
            class: "persona__file",
            type: "file",
            id: "field-persona-" + name,
            accept: "image/png,image/jpeg,image/webp,image/gif",
            disabled: busy,
            onchange: function (event) {
                const file = event.target.files[0] || null;

                if (file && file.size > maxBytes) {
                    toast("error", t("errors.too_large", { max_mb: maxMb }));
                    event.target.value = "";
                    form.files[name] = null;
                } else {
                    form.files[name] = file;
                }
                sync();
            }
        });
        const upload = button(busy ? t("common.saving") : t("personalization.upload"), "btn--solid btn--sm", function () {
            uploadProfileImage(name);
        });
        const reset = button(t("personalization.reset"), "btn--line btn--sm", function () {
            resetProfileImage(name);
        });

        syncers.push(function () {
            const file = form.files[name];

            picked.textContent = file ? file.name + " · " + formatSize(file.size) : t("personalization.no_file");
            upload.disabled = !file || busy;
            reset.disabled = !url || busy;
        });

        return h(
            "div",
            { class: "persona" },
            h("h3", { class: "persona__title" }, t("personalization." + name + ".title")),
            preview,
            field({
                id: "field-persona-" + name,
                label: t("personalization.file_label"),
                control: h(
                    "div",
                    { class: "persona__control" },
                    input,
                    h("label", { class: "btn btn--line btn--sm persona__pick", for: "field-persona-" + name }, t("personalization.choose_file")),
                    picked
                ),
                hint: t("personalization." + name + ".hint")
            }),
            h("div", { class: "persona__actions" }, upload, reset)
        );
    }

    const left = Math.max(0, (Number(rate.guild_limit) || 0) - (Number(rate.guild_used) || 0));
    const notes = [
        h("div", { class: "note", role: "note" }, t("personalization.limits", { max_mb: maxMb })),
        h("div", { class: "note", role: "note" }, t("personalization.rate", {
            limit: Number(rate.guild_limit) || 0,
            window: Math.round((Number(rate.guild_window) || 0) / 60),
            left: left
        })),
        h("div", { class: "note", role: "note" }, t("personalization.logged"))
    ];

    const resetAll = button(t("personalization.reset_all"), "btn--line", function () {
        resetProfileImage("all");
    });
    syncers.push(function () {
        resetAll.disabled = busy || !(saved.avatar_custom || saved.banner_custom);
    });

    function sync() {
        syncers.forEach(function (fn) {
            fn();
        });
    }

    const view = frame("personalization", {
        body: [notes, h("div", { class: "persona-grid" }, block("avatar"), block("banner"))],
        foot: [resetAll]
    });

    sync();
    return view;
}

async function uploadProfileImage(name) {
    const file = state.personalization.files[name];

    if (!file || state.busy.personalization) {
        return;
    }

    state.busy.personalization = true;
    render();

    try {
        const body = new FormData();
        body.append("image", file, file.name);

        state.data.settings.personalization = await api("PUT", "/personalization/" + name, body);
        state.personalization.files[name] = null;
        toast("ok", t("personalization." + name + ".saved"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.personalization = false;
        render();
    }
}

async function resetProfileImage(target) {
    if (state.busy.personalization) {
        return;
    }

    state.busy.personalization = true;
    render();

    try {
        state.data.settings.personalization = await api("POST", "/personalization-reset", { target: target });
        toast("ok", t("personalization.reset_done"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.personalization = false;
        render();
    }
}
