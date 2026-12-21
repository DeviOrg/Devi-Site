/* The list of roles, channels and members. */

import { render } from "../../app/shell.js";
import { h } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { addEntry, entryIcon, entryKey, entryName, entrySummary, listed } from "./model.js";
import { state } from "../../state.js";
import { channelSelect } from "../../ui/selects.js";

export function targetRow(entry) {
    const key = entryKey(entry.scope, entry.id);
    const name = entryName(entry);

    return h(
        "button",
        {
            class: "target",
            type: "button",
            "aria-pressed": key === state.perms.selected ? "true" : "false",
            onclick: function () {
                state.perms.selected = key;
                render();
            }
        },
        entryIcon(entry),
        h(
            "span",
            { class: "target__text" },
            h("span", { class: "target__name" }, name !== null ? name : h("code", null, entry.id)),
            h("span", { class: "target__sum" }, entrySummary(entry))
        ),
        entry.mask !== entry.base ? h("span", { class: "target__dot", "aria-hidden": "true" }) : null
    );
}

export function targetGroup(scope, adder) {
    const rows = listed(scope);

    return h(
        "div",
        { class: "targets__group" },
        h("p", { class: "targets__title" }, t("permissions.scope." + scope)),
        rows.length ? rows.map(targetRow) : h("p", { class: "targets__empty" }, t("permissions.empty_group")),
        adder
    );
}

export function roleAdder() {
    const taken = new Set(listed("role").map(function (entry) {
        return entry.id;
    }));
    const free = state.data.roles.filter(function (role) {
        return !taken.has(role.id);
    });

    if (!free.length) {
        return null;
    }

    return h(
        "div",
        { class: "select-wrap targets__add" },
        h(
            "select",
            {
                class: "select",
                "aria-label": t("permissions.add_role"),
                onchange: function (event) {
                    if (event.target.value) {
                        addEntry("role", event.target.value);
                    }
                }
            },
            h("option", { value: "", selected: true }, t("permissions.add_role")),
            free.map(function (role) {
                return h("option", { value: role.id }, role.name);
            })
        )
    );
}

export function channelAdder() {
    const taken = new Set(listed("channel").map(function (entry) {
        return entry.id;
    }));

    return h(
        "div",
        { class: "targets__add" },
        channelSelect({
            id: "add-channel",
            kinds: ["text", "voice", "stage", "forum"],
            value: "",
            placeholder: t("permissions.add_channel"),
            exclude: taken,
            onchange: function (value) {
                if (value) {
                    addEntry("channel", value);
                }
            }
        })
    );
}
