/* Panel: server language. */

import { render, renderNav } from "../app/shell.js";
import { api } from "../core/api.js";
import { button, h } from "../core/dom.js";
import { fail, toast } from "../core/errors.js";
import { t } from "../core/i18n.js";
import { selectOf } from "./honeypot.js";
import { settings, state } from "../state.js";
import { field, frame } from "../ui/frame.js";

/* ---------- panel: server language ---------- */

export function languagePanel() {
    const saved = settings("language");
    const form = state.language;
    const busy = !!state.busy.language;

    const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", saveLanguage);
    const discard = button(t("common.discard"), "btn--line", function () {
        form.value = saved.locale;
        render();
    });

    function sync() {
        const changed = form.value !== saved.locale;

        save.disabled = !changed || busy;
        discard.disabled = !changed || busy;
        renderNav();
    }

    const options = saved.available.map(function (item) {
        return h("option", { value: item.code, selected: item.code === form.value }, item.label);
    });
    if (!saved.available.some(function (item) {
        return item.code === form.value;
    })) {
        options.unshift(h("option", { value: form.value, selected: true }, form.value));
    }

    const select = selectOf(options, function (event) {
        form.value = event.target.value;
        sync();
    }, { id: "field-language", describedBy: "field-language-hint" });

    const current = saved.available.find(function (item) {
        return item.code === saved.locale;
    });
    const view = frame("language", {
        status: { on: true, text: current ? current.label : saved.locale },
        body: [
            field({ id: "field-language", label: t("language.label"), control: select, hint: t("language.hint") }),
            h("div", { class: "note", role: "note" }, t("language.site_note"))
        ],
        foot: [save, discard]
    });

    sync();
    return view;
}

async function saveLanguage() {
    if (state.busy.language) {
        return;
    }

    const form = state.language;
    state.busy.language = true;
    render();

    try {
        const result = await api("PUT", "/language", { locale: form.value });

        state.data.settings.language = result;
        form.value = result.locale;
        toast("ok", t("common.saved"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.language = false;
        render();
    }
}
