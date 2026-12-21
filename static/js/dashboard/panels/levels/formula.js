/* Levels: formula preview. */

import { api } from "../../core/api.js";
import { h } from "../../core/dom.js";
import { errorMessage, fail } from "../../core/errors.js";
import { t } from "../../core/i18n.js";
import { debounce } from "../../core/utils.js";
import { formulaValue, num } from "./model.js";
import { settings, state } from "../../state.js";

/* formula preview: the bot checks the draft formula and says what it does */

function previewRows(preview) {
    const steps = preview.samples.map(function (pair) {
        return pair[0] + " → " + (pair[0] + 1) + ": " + num(pair[1]);
    });
    const reach = preview.reach.map(function (pair) {
        return pair[0] + ": " + num(pair[1]);
    });

    return [
        h("p", null, h("b", null, t("levels.preview_steps_title")), " ", steps.join(" · ")),
        h("p", null, h("b", null, t("levels.preview_reach_title")), " ", reach.join(" · "))
    ];
}

export function updateFormulaView() {
    const box = document.getElementById("levels-formula-preview");
    const message = document.getElementById("levels-formula-error");
    const input = document.getElementById("field-levels-formula");

    if (!box || !message || !state.levels) {
        return;
    }

    const check = state.levels.formula;

    message.hidden = check.status !== "error";
    message.textContent = check.error || "";
    if (input) {
        input.setAttribute("aria-invalid", check.status === "error" ? "true" : "false");
    }
    box.hidden = !check.preview || check.status === "error";
    box.classList.toggle("is-stale", check.status === "checking");
    if (check.preview) {
        box.replaceChildren.apply(box, previewRows(check.preview));
    }
}

const runFormulaCheck = debounce(async function (ticket, value) {
    const lv = state.levels;

    if (!lv || ticket !== lv.formula.seq) {
        return;
    }

    try {
        const answer = await api("POST", "/levels/formula", { formula: value });

        if (ticket !== lv.formula.seq) {
            return;
        }
        lv.formula.status = "ok";
        lv.formula.error = null;
        lv.formula.preview = answer;
    } catch (error) {
        if (ticket !== lv.formula.seq) {
            return;
        }
        if (error.code === "unauthenticated") {
            fail(error);
            return;
        }
        lv.formula.status = "error";
        lv.formula.error = errorMessage(error);
    }

    updateFormulaView();
    if (lv.sync) {
        lv.sync();
    }
}, 350);

export function checkFormula() {
    const lv = state.levels;
    const saved = settings("levels");
    const value = formulaValue();
    const ticket = ++lv.formula.seq;

    if (value === saved.formula) {
        lv.formula.status = "saved";
        lv.formula.error = null;
        lv.formula.preview = saved.formula_preview;
        updateFormulaView();
        return;
    }

    lv.formula.status = "checking";
    updateFormulaView();
    runFormulaCheck(ticket, value);
}
