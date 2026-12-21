/* Panel: permissions (editor and saving). */

import { render } from "../../app/shell.js";
import { api } from "../../core/api.js";
import { button, h } from "../../core/dom.js";
import { fail, toast } from "../../core/errors.js";
import { t } from "../../core/i18n.js";
import { memberAdder } from "./member-search.js";
import { buildPerms, dirtyEntries, entryIcon, entryKey, entryName, flagValue, isAdmin } from "./model.js";
import { channelAdder, roleAdder, targetGroup, targetRow } from "./targets.js";
import { state } from "../../state.js";
import { frame } from "../../ui/frame.js";

/* editor */

function toggleFlag(entry, flag, on) {
    // "All permissions" is the combination of every allowed action, exactly like the bot's own panel.
    const bits = flag.kind === "admin" ? flagValue("Admin") : flag.value;

    entry.mask = on ? entry.mask | bits : entry.mask & ~bits;
    render("perm-" + flag.name);
}

function permRow(entry, flag) {
    const id = "perm-" + flag.name;
    const checked = flag.kind === "admin" ? isAdmin(entry.mask) : (entry.mask & flag.value) === flag.value;
    const input = h("input", {
        type: "checkbox",
        id: id,
        checked: checked,
        onchange: function () {
            toggleFlag(entry, flag, input.checked);
        }
    });

    return h(
        "label",
        { class: "perm", for: id },
        h("span", { class: "switch" }, input),
        h(
            "span",
            { class: "perm__text" },
            h(
                "span",
                { class: "perm__label" },
                t("permissions.flag." + flag.name + ".label"),
                h("span", { class: "perm__code" }, "bot." + flag.name)
            ),
            h("span", { class: "perm__desc" }, t("permissions.flag." + flag.name + ".desc"))
        )
    );
}

function editor(entry) {
    const name = entryName(entry);
    const groups = [
        ["admin", "permissions.group_full"],
        ["allow", "permissions.group_allow"],
        ["restrict", "permissions.group_restrict"]
    ].map(function (pair) {
        const flags = state.data.permission_flags.filter(function (flag) {
            return flag.kind === pair[0];
        });

        return flags.length
            ? h("div", { class: "perm-group" }, h("p", { class: "perm-group__title" }, t(pair[1])), flags.map(function (flag) {
                return permRow(entry, flag);
            }))
            : null;
    });

    return h(
        "div",
        { class: "editor" },
        h(
            "div",
            { class: "editor__head" },
            h("div", { class: "editor__title" }, entryIcon(entry), h("span", null, name !== null ? name : h("code", null, entry.id))),
            h("p", { class: "editor__hint" }, t("permissions.scope_hint." + entry.scope))
        ),
        groups,
        entry.mask !== 0
            ? h("div", null, button(t("permissions.clear"), "btn--line btn--sm", function () {
                entry.mask = 0;
                render();
            }))
            : null
    );
}

function saveBar() {
    const count = dirtyEntries().length;

    if (!count) {
        return null;
    }

    const busy = !!state.busy.permissions;
    return h(
        "div",
        { class: "savebar", role: "group" },
        h("span", { class: "savebar__text" }, t("common.unsaved", { count: count })),
        h(
            "div",
            { class: "savebar__actions" },
            button(t("common.discard"), "btn--line btn--sm", discardPerms, busy),
            button(busy ? t("common.saving") : t("common.save"), "btn--solid btn--sm", savePerms, busy)
        )
    );
}

function discardPerms() {
    const perms = state.perms;

    perms.entries.forEach(function (entry, key) {
        entry.mask = entry.base;
        if (entry.added && entry.base === 0) {
            perms.entries.delete(key);
        }
    });
    if (!perms.entries.has(perms.selected)) {
        perms.selected = entryKey("guild", state.data.guild.id);
    }
    render();
}

async function savePerms() {
    const perms = state.perms;
    const changes = dirtyEntries().map(function (entry) {
        return entry.scope === "guild"
            ? { scope: "guild", mask: entry.mask }
            : { scope: entry.scope, id: entry.id, mask: entry.mask };
    });

    if (!changes.length || state.busy.permissions) {
        return;
    }

    state.busy.permissions = true;
    render();

    try {
        let latest = null;

        // The bot takes at most 25 changes per request; every batch is applied all-or-nothing.
        for (let start = 0; start < changes.length; start += 25) {
            const batch = changes.slice(start, start + 25);

            latest = await api("PATCH", "/permissions", { changes: batch });
            batch.forEach(function (change) {
                const entry = perms.entries.get(entryKey(change.scope, change.id || state.data.guild.id));

                if (entry) {
                    entry.base = change.mask;
                }
            });
        }

        state.data.settings.permissions = latest;
        state.perms = buildPerms(latest, perms);
        toast("ok", t("common.saved"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.permissions = false;
        render();
    }
}

export function permissionsPanel() {
    const perms = state.perms;
    const selected = perms.entries.get(perms.selected);

    const targets = h(
        "div",
        { class: "targets" },
        h("div", { class: "targets__group" }, targetRow(perms.entries.get(entryKey("guild", state.data.guild.id)))),
        targetGroup("role", roleAdder()),
        targetGroup("channel", channelAdder()),
        targetGroup("user", memberAdder())
    );

    return h(
        "div",
        null,
        frame("permissions", {
            flush: true,
            body: h("div", { class: "perms" }, targets, selected ? editor(selected) : h("p", { class: "editor__empty" }, t("permissions.pick_hint")))
        }),
        saveBar()
    );
}
