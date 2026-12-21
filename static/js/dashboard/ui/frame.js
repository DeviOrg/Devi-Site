/* The panel frame and form field. */

import { h } from "../core/dom.js";
import { t } from "../core/i18n.js";

// parts: { status, body, foot, flush }
export function frame(name, parts) {
    const status = parts.status
        ? h("span", { class: "status" + (parts.status.on ? " status--on" : "") }, parts.status.text)
        : null;

    return h(
        "section",
        { class: "panel", "aria-labelledby": "title-" + name },
        h(
            "div",
            { class: "panel__head" },
            h(
                "div",
                null,
                h("h2", { class: "panel__title", id: "title-" + name, tabindex: "-1" }, t("sections." + name + ".title")),
                h("p", { class: "panel__lead" }, t("sections." + name + ".lead"))
            ),
            status
        ),
        h("div", { class: "panel__body" + (parts.flush ? " panel__body--flush" : "") }, parts.body),
        parts.foot ? h("div", { class: "panel__foot" }, parts.foot) : null
    );
}

// opts: { id, label, control, hint, extra }
export function field(opts) {
    return h(
        "div",
        { class: "field" },
        h("label", { class: "field__label", for: opts.id }, opts.label),
        opts.control,
        opts.hint ? h("p", { class: "field__hint", id: opts.id + "-hint" }, opts.hint) : null,
        opts.extra || null
    );
}
