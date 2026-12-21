/* Levels tab: rank card. */

import { render } from "../../app/shell.js";
import { api } from "../../core/api.js";
import { button, h } from "../../core/dom.js";
import { fail, toast } from "../../core/errors.js";
import { t } from "../../core/i18n.js";
import { formatSize } from "../personalization.js";
import { settings, state } from "../../state.js";
import { field } from "../../ui/frame.js";

export function levelsCardBody() {
    const card = settings("levels").card;
    const lv = state.levels;
    const busy = !!state.busy.levels;
    const picked = h("span", { class: "field__hint" });

    const upload = button(busy ? t("common.saving") : t("levels.card_upload"), "btn--solid btn--sm", function () {
        const body = new FormData();
        body.append("image", lv.cardFile, lv.cardFile.name);
        saveLevelCard("PUT", "/levels/card", body, "levels.card_saved");
    });
    const reset = button(t("levels.card_reset"), "btn--line btn--sm", function () {
        saveLevelCard("POST", "/levels/card-reset", {}, "levels.card_reset_done");
    });

    function sync() {
        const file = lv.cardFile;
        picked.textContent = file ? file.name + " · " + formatSize(file.size) : t("personalization.no_file");
        upload.disabled = !file || busy;
        reset.disabled = !card.custom || busy;
    }

    const input = h("input", {
        class: "persona__file",
        type: "file",
        id: "field-level-card",
        accept: "image/png,image/jpeg,image/webp",
        disabled: busy,
        onchange: function (event) {
            lv.cardFile = event.target.files[0] || null;
            sync();
        }
    });
    sync();

    return {
        body: h(
            "div",
            { class: "persona" },
            card.preview
                ? h("img", { class: "persona__img persona__img--banner", src: card.preview, alt: t("levels.card_alt") })
                : h("div", { class: "persona__img persona__img--empty persona__img--banner" }, t("levels.card_default")),
            field({
                id: "field-level-card",
                label: t("personalization.file_label"),
                control: h(
                    "div",
                    { class: "persona__control" },
                    input,
                    h("label", { class: "btn btn--line btn--sm persona__pick", for: "field-level-card" }, t("personalization.choose_file")),
                    picked
                ),
                hint: t("levels.card_hint", { max_mb: Math.round(card.max_file_bytes / 1048576) })
            }),
            h("div", { class: "persona__actions" }, upload, reset)
        )
    };
}

async function saveLevelCard(method, path, body, message) {
    if (state.busy.levels) {
        return;
    }

    state.busy.levels = true;
    render();

    try {
        const answer = await api(method, path, body);
        // Only the card is replaced, so unsaved level settings stay in the form.
        settings("levels").card = answer.card;
        state.levels.cardFile = null;
        toast("ok", t(message));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.levels = false;
        render();
    }
}
