/* Panel: sticky roles. */

import { isDirty } from "../app/forms.js";
import { render, renderNav } from "../app/shell.js";
import { api } from "../core/api.js";
import { button, h } from "../core/dom.js";
import { fail, toast } from "../core/errors.js";
import { t } from "../core/i18n.js";
import { selectOf } from "./honeypot.js";
import { roleById, settings, state } from "../state.js";
import { field, frame } from "../ui/frame.js";

/* ---------- panel: sticky roles ---------- */

// "include": only the listed roles are kept (empty list = all roles).
// "exclude": every role is kept except the listed ones. Each mode has its own list.
export function stickyDraft(saved) {
    return {
        enabled: !!saved.enabled,
        mode: saved.mode === "exclude" ? "exclude" : "include",
        role_ids: (saved.role_ids || []).slice(),
        excluded_ids: (saved.excluded_role_ids || []).slice(),
        addRole: ""
    };
}

export function stickyRolesPanel() {
    const saved = settings("sticky_roles");
    const form = state.sticky_roles;
    const busy = !!state.busy.sticky_roles;
    const maximum = Number(saved.max_roles) || 250;
    const exclude = form.mode === "exclude";
    const listKey = exclude ? "excluded_ids" : "role_ids";
    const ids = form[listKey];

    const warning = h("div", { class: "note note--warn", role: "note" }, t("sticky_roles.bot_perms"));
    warning.hidden = !!saved.bot_can_manage;

    const enabled = h("input", {
        class: "sticky-toggle__input",
        type: "checkbox",
        id: "field-sticky-enabled",
        checked: form.enabled,
        onchange: function (event) {
            form.enabled = event.target.checked;
            sync();
        }
    });

    const modeSelect = selectOf([
        h("option", { value: "include", selected: !exclude }, t("sticky_roles.mode_include")),
        h("option", { value: "exclude", selected: exclude }, t("sticky_roles.mode_exclude"))
    ], function (event) {
        form.mode = event.target.value === "exclude" ? "exclude" : "include";
        form.addRole = "";
        render();
    }, { id: "field-sticky-mode", describedBy: "field-sticky-mode-hint" });

    // A role that is only skipped does not have to be assignable by the bot, a kept role does.
    const candidates = state.data.roles.filter(function (role) {
        return !role.managed && (exclude || role.assignable) && ids.indexOf(role.id) < 0;
    });
    const options = [h("option", { value: "", selected: !form.addRole }, t("sticky_roles.choose_role"))];
    candidates.forEach(function (role) {
        options.push(h("option", { value: role.id, selected: role.id === form.addRole }, role.name));
    });
    const roleSelect = selectOf(options, function (event) {
        form.addRole = event.target.value;
        sync();
    }, { id: "field-sticky-role", label: t("sticky_roles.choose_role") });

    const add = button(t("sticky_roles.add_role"), "btn--line btn--sm", function () {
        if (!form.addRole || ids.length >= maximum) {
            return;
        }
        ids.push(form.addRole);
        form.addRole = "";
        render();
    }, busy);

    const roleItems = ids.map(function (id) {
        const role = roleById(id);
        const details = [];
        if (role && role.color) {
            details.push(h("span", { class: "role-dot", style: { "--dot": role.color }, "aria-hidden": "true" }));
        }
        details.push(h("span", { class: "sticky-role__name" }, role ? role.name : t("sticky_roles.missing_role", { id: id })));
        if (!exclude && role && (!role.assignable || role.managed)) {
            details.push(h("span", { class: "sticky-role__warning" }, t("sticky_roles.unassignable")));
        }

        return h(
            "li",
            { class: "sticky-role" },
            h("div", { class: "sticky-role__info" }, details),
            button(t("sticky_roles.remove_role"), "btn--line btn--sm", function () {
                form[listKey] = form[listKey].filter(function (roleId) {
                    return roleId !== id;
                });
                render();
            }, busy)
        );
    });

    const list = roleItems.length
        ? h("ul", { class: "sticky-list" }, roleItems)
        : h("div", { class: "note" }, t(exclude ? "sticky_roles.all_roles_exclude" : "sticky_roles.all_roles"));
    const count = h("p", { class: "field__hint" }, t("sticky_roles.limit", { count: ids.length, max: maximum }));
    const missing = ids.some(function (id) {
        return !roleById(id);
    });
    const missingNote = h("div", { class: "note note--warn", role: "note" }, t("sticky_roles.missing_hint"));
    missingNote.hidden = !missing;

    const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", saveStickyRoles);
    const discard = button(t("common.discard"), "btn--line", function () {
        state.sticky_roles = stickyDraft(saved);
        render();
    });

    function sync() {
        const changed = isDirty("sticky_roles");
        const atLimit = ids.length >= maximum;
        add.disabled = !form.addRole || atLimit || busy;
        save.disabled = !changed || busy || missing;
        discard.disabled = !changed || busy;
        renderNav();
    }

    const view = frame("sticky_roles", {
        status: { on: !!saved.enabled, text: saved.enabled ? t("common.status_on") : t("common.status_off") },
        body: [
            h("label", { class: "sticky-toggle", for: "field-sticky-enabled" }, enabled, h("span", null, t("sticky_roles.enabled_label"))),
            h("p", { class: "field__hint" }, t("sticky_roles.enabled_hint")),
            warning,
            field({
                id: "field-sticky-mode",
                label: t("sticky_roles.mode_label"),
                control: modeSelect,
                hint: t("sticky_roles.mode_hint")
            }),
            field({
                id: "field-sticky-role",
                label: t(exclude ? "sticky_roles.roles_label_exclude" : "sticky_roles.roles_label"),
                control: h("div", { class: "sticky-add" }, roleSelect, add),
                hint: t(exclude ? "sticky_roles.roles_hint_exclude" : "sticky_roles.roles_hint"),
                extra: count
            }),
            missingNote,
            list
        ],
        foot: [save, discard]
    });

    sync();
    return view;
}

async function saveStickyRoles() {
    if (state.busy.sticky_roles) {
        return;
    }

    const form = state.sticky_roles;
    // A list of the mode that is not active is not on the screen, so roles deleted meanwhile are dropped silently.
    const known = function (id) {
        return !!roleById(id);
    };
    state.busy.sticky_roles = true;
    render();

    try {
        const result = await api("PUT", "/sticky-roles", {
            enabled: form.enabled,
            mode: form.mode,
            role_ids: form.mode === "include" ? form.role_ids : form.role_ids.filter(known),
            excluded_role_ids: form.mode === "exclude" ? form.excluded_ids : form.excluded_ids.filter(known)
        });

        state.data.settings.sticky_roles = result;
        state.sticky_roles = stickyDraft(result);
        toast("ok", t("common.saved"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.sticky_roles = false;
        render();
    }
}
