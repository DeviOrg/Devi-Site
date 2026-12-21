/* Levels tab: settings. */

import { render, renderNav } from "../../app/shell.js";
import { api } from "../../core/api.js";
import { button, h } from "../../core/dom.js";
import { fail, toast } from "../../core/errors.js";
import { t } from "../../core/i18n.js";
import { selectOf } from "../honeypot.js";
import { checkFormula, updateFormulaView } from "./formula.js";
import { FORMULA_EXAMPLES, formulaValue, levelsDirty, levelsDraft, wholeNumber } from "./model.js";
import { channelById, roleById, settings, state } from "../../state.js";
import { field } from "../../ui/frame.js";
import { channelText } from "../../ui/selects.js";

/* tab: settings */

export function levelsSettingsBody() {
    const saved = settings("levels");
    const lv = state.levels;
    const form = lv.form;
    const busy = !!state.busy.levels;
    const limits = saved.limits;
    const syncers = [];

    function toggle(key, label, hint) {
        const id = "field-levels-" + key;
        const input = h("input", {
            class: "sticky-toggle__input",
            type: "checkbox",
            id: id,
            checked: form[key],
            disabled: busy,
            onchange: function (event) {
                form[key] = event.target.checked;
                sync();
            }
        });

        return h(
            "div",
            { class: "field" },
            h("label", { class: "sticky-toggle", for: id }, input, h("span", null, label)),
            h("p", { class: "field__hint" }, hint)
        );
    }

    function xpField(key, label, hint) {
        const id = "field-levels-" + key;
        const error = h("p", { class: "field__error" }, t("levels.xp_invalid", { max: limits.max_xp }));
        const input = h("input", {
            class: "input",
            type: "text",
            inputmode: "numeric",
            id: id,
            value: String(form[key]),
            maxlength: 4,
            autocomplete: "off",
            disabled: busy,
            "aria-describedby": id + "-hint",
            oninput: function (event) {
                form[key] = event.target.value;
                sync();
            }
        });

        syncers.push(function () {
            const bad = Number.isNaN(wholeNumber(form[key], 0, limits.max_xp));

            input.setAttribute("aria-invalid", bad ? "true" : "false");
            error.hidden = !bad;
        });

        return field({ id: id, label: label, control: input, hint: hint, extra: error });
    }

    /* formula */

    const formulaInput = h("input", {
        class: "input input--mono",
        type: "text",
        id: "field-levels-formula",
        value: form.formula,
        maxlength: limits.max_formula,
        spellcheck: "false",
        autocomplete: "off",
        disabled: busy,
        "aria-describedby": "field-levels-formula-hint levels-formula-error",
        oninput: function (event) {
            form.formula = event.target.value;
            checkFormula();
            sync();
        }
    });

    function setFormula(value) {
        form.formula = value;
        formulaInput.value = value;
        checkFormula();
        sync();
    }

    const chips = [button(t("levels.formula_default"), "btn--line btn--sm", function () {
        setFormula(saved.default_formula);
    }, busy)].concat(
        FORMULA_EXAMPLES.map(function (example) {
            return button(example, "btn--line btn--sm btn--mono", function () {
                setFormula(example);
            }, busy);
        })
    );

    const help = h(
        "details",
        { class: "formula-help" },
        h("summary", null, t("levels.formula_help_title")),
        h("p", null, t("levels.formula_help_intro")),
        h("p", null, t("levels.formula_help_operators")),
        h("p", null, t("levels.formula_help_functions")),
        h("p", null, t("levels.formula_help_rules", { length: limits.max_formula, max: limits.max_level }))
    );

    const formulaField = field({
        id: "field-levels-formula",
        label: t("levels.formula_label"),
        control: formulaInput,
        hint: t("levels.formula_hint"),
        extra: [
            h("p", { class: "field__error", id: "levels-formula-error", role: "alert", hidden: true }),
            h("div", { class: "formula-preview", id: "levels-formula-preview", "aria-live": "polite" }),
            h("p", { class: "field__hint" }, t("levels.formula_examples")),
            h("div", { class: "chips" }, chips),
            help
        ]
    });

    /* blacklists */

    function blacklist(cfg) {
        const ids = form[cfg.key];
        const picked = form[cfg.pick];
        const atLimit = ids.length >= limits.max_blacklist;

        const select = selectOf(cfg.options(picked), function (event) {
            form[cfg.pick] = event.target.value;
            sync();
        }, { id: "field-levels-" + cfg.pick, label: t(cfg.choose) });

        select.querySelector("select").disabled = busy;

        const add = button(t("levels.blacklist_add"), "btn--line btn--sm", function () {
            if (!form[cfg.pick] || form[cfg.key].length >= limits.max_blacklist) {
                return;
            }
            form[cfg.key].push(form[cfg.pick]);
            form[cfg.pick] = "";
            render();
        }, busy);

        syncers.push(function () {
            add.disabled = !form[cfg.pick] || form[cfg.key].length >= limits.max_blacklist || busy;
        });

        const items = ids.map(function (id) {
            const info = cfg.describe(id);

            return h(
                "li",
                { class: "sticky-role" },
                h("div", { class: "sticky-role__info" }, info),
                button(t("levels.blacklist_remove"), "btn--line btn--sm", function () {
                    form[cfg.key] = form[cfg.key].filter(function (value) {
                        return value !== id;
                    });
                    render();
                }, busy)
            );
        });

        return field({
            id: "field-levels-" + cfg.pick,
            label: t(cfg.label),
            control: h("div", { class: "sticky-add" }, select, add),
            hint: t(cfg.hint),
            extra: [
                h("p", { class: "field__hint" }, t("levels.blacklist_count", { count: ids.length, max: limits.max_blacklist })),
                items.length ? h("ul", { class: "sticky-list" }, items) : h("div", { class: "note" }, t(cfg.empty))
            ]
        });
    }

    const roleField = blacklist({
        key: "blacklist_roles",
        pick: "addRole",
        label: "levels.blacklist_roles_label",
        hint: "levels.blacklist_roles_hint",
        choose: "levels.blacklist_roles_choose",
        empty: "levels.blacklist_roles_empty",
        options: function (picked) {
            const nodes = [h("option", { value: "", selected: !picked }, t("levels.blacklist_roles_choose"))];

            state.data.roles.forEach(function (role) {
                if (form.blacklist_roles.indexOf(role.id) < 0) {
                    nodes.push(h("option", { value: role.id, selected: role.id === picked }, role.name));
                }
            });
            return nodes;
        },
        describe: function (id) {
            const role = roleById(id);

            return [
                role && role.color ? h("span", { class: "role-dot", style: { "--dot": role.color }, "aria-hidden": "true" }) : null,
                h("span", { class: "sticky-role__name" }, role ? role.name : t("levels.missing_role", { id: id }))
            ];
        }
    });

    const channelField = blacklist({
        key: "blacklist_channels",
        pick: "addChannel",
        label: "levels.blacklist_channels_label",
        hint: "levels.blacklist_channels_hint",
        choose: "levels.blacklist_channels_choose",
        empty: "levels.blacklist_channels_empty",
        options: function (picked) {
            const free = function (item) {
                return form.blacklist_channels.indexOf(item.id) < 0;
            };
            const categories = state.data.categories.filter(free).map(function (category) {
                return h("option", { value: category.id, selected: category.id === picked }, "📁 " + category.name);
            });
            const channels = state.data.channels.filter(free).map(function (channel) {
                return h("option", { value: channel.id, selected: channel.id === picked }, channelText(channel, false));
            });

            return [
                h("option", { value: "", selected: !picked }, t("levels.blacklist_channels_choose")),
                categories.length ? h("optgroup", { label: t("levels.group_categories") }, categories) : null,
                channels.length ? h("optgroup", { label: t("levels.group_channels") }, channels) : null
            ];
        },
        describe: function (id) {
            const channel = channelById(id);
            const category = state.data.categories.find(function (item) {
                return item.id === id;
            });
            const text = channel ? channelText(channel, false) : category ? "📁 " + category.name : t("levels.missing_channel", { id: id });

            return [h("span", { class: "sticky-role__name" }, text)];
        }
    });

    /* buttons */

    const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", saveLevels);
    const discard = button(t("common.discard"), "btn--line", function () {
        lv.form = levelsDraft(saved);
        lv.formula = { seq: lv.formula.seq + 1, status: "saved", preview: saved.formula_preview, error: null };
        render();
    });

    function sync() {
        const changed = levelsDirty();
        const invalid = Number.isNaN(wholeNumber(form.message_xp, 0, limits.max_xp)) ||
            Number.isNaN(wholeNumber(form.voice_xp, 0, limits.max_xp)) ||
            lv.formula.status === "error" ||
            lv.formula.status === "checking";

        save.disabled = !changed || invalid || busy;
        discard.disabled = !changed || busy;
        syncers.forEach(function (fn) {
            fn();
        });
        renderNav();
    }

    lv.sync = sync;

    const body = [
        h("div", { class: "levels-toggles" },
            toggle("enabled", t("levels.system_label"), t("levels.system_hint")),
            toggle("text_enabled", t("levels.text_label"), t("levels.text_hint", { seconds: saved.message_cooldown })),
            toggle("voice_enabled", t("levels.voice_label"), t("levels.voice_hint", { count: saved.voice_min_humans }))
        ),
        h("div", { class: "xp-grid" },
            xpField("message_xp", t("levels.message_xp_label"), t("levels.message_xp_hint", { max: limits.max_xp })),
            xpField("voice_xp", t("levels.voice_xp_label"), t("levels.voice_xp_hint", { max: limits.max_xp }))
        ),
        formulaField,
        roleField,
        channelField
    ];

    // After the tree is in the document: fill in the preview and the buttons.
    setTimeout(function () {
        updateFormulaView();
        sync();
    }, 0);

    return { body: body, foot: [save, discard] };
}

async function saveLevels() {
    if (state.busy.levels) {
        return;
    }

    const lv = state.levels;
    const form = lv.form;
    const saved = settings("levels");

    state.busy.levels = true;
    render();

    try {
        const result = await api("PUT", "/levels", {
            enabled: form.enabled,
            text_enabled: form.text_enabled,
            voice_enabled: form.voice_enabled,
            message_xp: wholeNumber(form.message_xp, 0, saved.limits.max_xp),
            voice_xp: wholeNumber(form.voice_xp, 0, saved.limits.max_xp),
            formula: formulaValue(),
            blacklist_roles: form.blacklist_roles,
            blacklist_channels: form.blacklist_channels
        });

        state.data.settings.levels = result;
        lv.form = levelsDraft(result);
        lv.formula = { seq: lv.formula.seq + 1, status: "saved", preview: result.formula_preview, error: null };
        toast("ok", t("common.saved"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.levels = false;
        render();
    }
}
