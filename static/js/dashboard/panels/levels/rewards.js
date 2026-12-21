/* Levels tab: rewards. */

import { render } from "../../app/shell.js";
import { api } from "../../core/api.js";
import { button, h } from "../../core/dom.js";
import { fail, toast } from "../../core/errors.js";
import { t } from "../../core/i18n.js";
import { selectOf } from "../honeypot.js";
import { minutesText, num, wholeNumber } from "./model.js";
import { roleById, settings, state } from "../../state.js";
import { field } from "../../ui/frame.js";

/* tab: rewards */

function rewardGoal(kind, threshold) {
    return t("levels.goal_" + kind, { value: kind === "voice" ? minutesText(threshold) : num(threshold) });
}

function rewardRoleSpan(id) {
    const role = roleById(id);

    return h(
        "span",
        { class: "reward-role" },
        role && role.color ? h("span", { class: "role-dot", style: { "--dot": role.color }, "aria-hidden": "true" }) : null,
        h("span", null, role ? role.name : t("levels.missing_role", { id: id }))
    );
}

export function levelsRewardsBody() {
    const saved = settings("levels");
    const rw = state.levels.reward;
    const limits = saved.limits;
    const busy = !!state.busy.levels_rewards;
    const rewards = saved.rewards || [];

    const warning = h("div", { class: "note note--warn", role: "note" }, t("levels.rewards_bot_perms"));
    warning.hidden = !!saved.bot_can_manage_roles;

    /* form */

    const kindSelect = selectOf([
        h("option", { value: "level", selected: rw.kind === "level" }, t("levels.type_level")),
        h("option", { value: "voice", selected: rw.kind === "voice" }, t("levels.type_voice"))
    ], function (event) {
        rw.kind = event.target.value;
        render("field-reward-kind"); // the value label and its limits depend on the type
    }, { id: "field-reward-kind", label: t("levels.type_label") });
    kindSelect.querySelector("select").disabled = busy || rw.editing;

    const valueHint = h("p", { class: "field__hint", id: "field-reward-value-hint" });
    const valueError = h("p", { class: "field__error" }, "");
    const valueInput = h("input", {
        class: "input",
        type: "text",
        inputmode: "numeric",
        id: "field-reward-value",
        value: rw.threshold,
        maxlength: 7,
        autocomplete: "off",
        disabled: busy || rw.editing,
        "aria-describedby": "field-reward-value-hint",
        oninput: function (event) {
            rw.threshold = event.target.value;
            sync();
        }
    });

    function roleOptions(current, none) {
        const nodes = [h("option", { value: "", selected: !current }, none)];

        if (current && !roleById(current)) {
            nodes.push(h("option", { value: current, selected: true }, t("levels.missing_role", { id: current })));
        }
        state.data.roles.forEach(function (role) {
            const usable = role.assignable && !role.managed;

            nodes.push(h("option", {
                value: role.id,
                selected: role.id === current,
                disabled: !usable && role.id !== current
            }, role.name + (usable ? "" : " (" + t("levels.role_above") + ")")));
        });
        return nodes;
    }

    const addSelect = selectOf(roleOptions(rw.add, t("levels.no_role")), function (event) {
        rw.add = event.target.value;
        sync();
    }, { id: "field-reward-add", label: t("levels.role_add_label") });
    const removeSelect = selectOf(roleOptions(rw.remove, t("levels.no_role")), function (event) {
        rw.remove = event.target.value;
        sync();
    }, { id: "field-reward-remove", label: t("levels.role_remove_label") });
    addSelect.querySelector("select").disabled = busy;
    removeSelect.querySelector("select").disabled = busy;

    const submit = button(busy ? t("common.saving") : t("levels.reward_save"), "btn--solid", saveReward);
    const cancel = button(t("common.cancel"), "btn--line", function () {
        state.levels.reward = { kind: "level", threshold: "", add: "", remove: "", editing: false, armed: {} };
        render();
    });
    cancel.hidden = !rw.editing;

    function limitOf() {
        return rw.kind === "level" ? limits.max_level : limits.max_voice_minutes;
    }

    function sync() {
        const value = wholeNumber(rw.threshold, 1, limitOf());
        const bad = rw.threshold.trim() !== "" && Number.isNaN(value);
        const same = !!rw.add && rw.add === rw.remove;

        valueInput.setAttribute("aria-invalid", bad ? "true" : "false");
        valueError.textContent = bad ? t("levels.reward_value_invalid", { max: num(limitOf()) }) : "";
        valueError.hidden = !bad;
        valueHint.textContent = rw.kind === "level"
            ? t("levels.reward_value_hint_level", { max: num(limits.max_level) })
            : t("levels.reward_value_hint_voice", { max: num(limits.max_voice_minutes) }) + (Number.isNaN(value) ? "" : " " + minutesText(value));
        submit.disabled = busy || Number.isNaN(value) || (!rw.add && !rw.remove) || same;
        roleNote.hidden = !same;
    }

    const roleNote = h("p", { class: "field__error" }, t("errors.reward_same_role"));
    roleNote.hidden = true;

    const form = h(
        "div",
        { class: "reward-form" },
        h("h3", { class: "reward-form__title" }, rw.editing ? t("levels.reward_edit") : t("levels.reward_new")),
        field({ id: "field-reward-kind", label: t("levels.type_label"), control: kindSelect }),
        field({
            id: "field-reward-value",
            label: rw.kind === "level" ? t("levels.value_level") : t("levels.value_voice"),
            control: valueInput,
            hint: "",
            extra: [valueError]
        }),
        field({ id: "field-reward-add", label: t("levels.role_add_label"), control: addSelect }),
        field({ id: "field-reward-remove", label: t("levels.role_remove_label"), control: removeSelect, extra: [roleNote] }),
        h("div", { class: "reward-form__wide" },
            valueHint,
            h("p", { class: "field__hint" }, t("levels.reward_roles_hint")),
            h("div", { class: "persona__actions" }, submit, cancel)
        )
    );

    /* list */

    const items = rewards.map(function (reward) {
        const key = reward.kind + ":" + reward.threshold;
        const armed = !!rw.armed[key];
        const parts = [];

        if (reward.add_role_id) {
            parts.push(h("span", { class: "reward-part" }, h("span", { class: "reward-part__label" }, t("levels.reward_gives")), rewardRoleSpan(reward.add_role_id)));
        }
        if (reward.remove_role_id) {
            parts.push(h("span", { class: "reward-part" }, h("span", { class: "reward-part__label" }, t("levels.reward_takes")), rewardRoleSpan(reward.remove_role_id)));
        }

        return h(
            "li",
            { class: "sticky-role reward" },
            h("div", { class: "reward__info" }, h("strong", null, rewardGoal(reward.kind, reward.threshold)), h("div", { class: "reward__parts" }, parts)),
            h("div", { class: "reward__actions" },
                button(t("common.edit"), "btn--line btn--sm", function () {
                    state.levels.reward = {
                        kind: reward.kind,
                        threshold: String(reward.threshold),
                        add: reward.add_role_id || "",
                        remove: reward.remove_role_id || "",
                        editing: true,
                        armed: {}
                    };
                    render("field-reward-add");
                }, busy),
                button(armed ? t("levels.confirm_delete") : t("common.delete"), "btn--danger btn--sm" + (armed ? " is-armed" : ""), function () {
                    if (!armed) {
                        rw.armed = {};
                        rw.armed[key] = true;
                        render();
                        setTimeout(function () {
                            if (rw.armed[key]) {
                                delete rw.armed[key];
                                if (state.section === "levels" && state.levels.tab === "rewards") {
                                    render();
                                }
                            }
                        }, 4000);
                        return;
                    }
                    deleteReward(reward);
                }, busy)
            )
        );
    });

    const list = items.length
        ? h("ul", { class: "sticky-list" }, items)
        : h("div", { class: "state state--inline" }, h("h3", null, t("levels.rewards_empty_title")), h("p", null, t("levels.rewards_empty_text")));

    sync();

    return {
        body: [
            warning,
            form,
            h("p", { class: "field__hint" }, t("levels.rewards_count", { count: rewards.length, max: limits.max_rewards })),
            list
        ]
    };
}

async function saveReward() {
    const rw = state.levels.reward;
    const saved = settings("levels");

    if (state.busy.levels_rewards) {
        return;
    }

    state.busy.levels_rewards = true;
    render();

    try {
        const result = await api("PUT", "/levels/rewards", {
            kind: rw.kind,
            threshold: wholeNumber(rw.threshold, 1, rw.kind === "level" ? saved.limits.max_level : saved.limits.max_voice_minutes),
            add_role_id: rw.add || null,
            remove_role_id: rw.remove || null
        });

        state.data.settings.levels.rewards = result.rewards;
        state.levels.reward = { kind: rw.kind, threshold: "", add: "", remove: "", editing: false, armed: {} };
        toast("ok", t("levels.reward_saved"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.levels_rewards = false;
        render();
    }
}

async function deleteReward(reward) {
    if (state.busy.levels_rewards) {
        return;
    }

    state.busy.levels_rewards = true;
    render();

    try {
        const result = await api("POST", "/levels/rewards/delete", { kind: reward.kind, threshold: reward.threshold });

        state.data.settings.levels.rewards = result.rewards;
        state.levels.reward.armed = {};
        toast("ok", t("common.deleted"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.levels_rewards = false;
        render();
    }
}
