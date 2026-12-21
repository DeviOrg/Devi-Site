/* Panel: triggers. */

import { render } from "../app/shell.js";
import { api } from "../core/api.js";
import { button, h } from "../core/dom.js";
import { errorMessage, fail, toast } from "../core/errors.js";
import { t } from "../core/i18n.js";
import { settings, state } from "../state.js";
import { frame } from "../ui/frame.js";

/* ---------- panel: triggers ---------- */

// Which field of the trigger form an error code belongs to.
const FIELD_OF = {
    empty_pattern: "pattern",
    pattern_too_long: "pattern",
    invalid_regex: "pattern",
    trigger_exists: "pattern",
    no_responses: "replies",
    empty_response: "replies",
    response_too_long: "replies",
    too_many_responses: "replies",
    duplicate_response: "replies"
};

function newDraft(original, pattern, replies) {
    return { original: original, pattern: pattern, replies: replies, error: null, busy: false };
}

export function triggerEdited(draft) {
    const saved = settings("triggers").find(function (item) {
        return item.pattern === draft.original;
    });

    return !!saved && (
        draft.pattern !== saved.pattern ||
        draft.replies.length !== saved.responses.length ||
        draft.replies.some(function (reply, index) {
            return reply !== saved.responses[index];
        })
    );
}

function startCreate() {
    state.triggers.creating = newDraft(null, "", [""]);
    state.triggers.editing = null;
    render("tf-new-pattern");
}

function startEdit(item) {
    state.triggers.editing = newDraft(item.pattern, item.pattern, item.responses.slice());
    state.triggers.creating = null;
    render("tf-edit-pattern");
}

function cancelDraft(draft) {
    if (draft.original === null) {
        state.triggers.creating = null;
    } else {
        state.triggers.editing = null;
    }
    render();
}

async function submitTrigger(draft) {
    const isNew = draft.original === null;
    const uid = isNew ? "new" : "edit";
    const pattern = draft.pattern.trim();
    const replies = draft.replies.map(function (reply) {
        return reply.trim();
    }).filter(Boolean);

    if (draft.busy) {
        return;
    }

    draft.error = null;
    if (!pattern) {
        draft.error = { field: "pattern", message: t("errors.empty_pattern") };
    } else if (!replies.length) {
        draft.error = { field: "replies", message: t("errors.no_responses") };
    } else if (new Set(replies).size !== replies.length) {
        draft.error = { field: "replies", message: t("errors.duplicate_response") };
    }
    if (draft.error) {
        render(draft.error.field === "pattern" ? "tf-" + uid + "-pattern" : "tf-" + uid + "-reply-0");
        return;
    }

    draft.busy = true;
    render();

    try {
        const body = isNew ? { pattern: pattern, responses: replies } : { pattern: draft.original, responses: replies };

        if (!isNew && pattern !== draft.original) {
            body.new_pattern = pattern;
        }

        const result = await api(isNew ? "POST" : "PUT", "/triggers", body);

        state.data.settings.triggers = result.triggers;
        state.triggers[isNew ? "creating" : "editing"] = null;
        toast("ok", isNew ? t("triggers.created") : t("common.saved"));
        render();
    } catch (error) {
        draft.busy = false;

        const field = FIELD_OF[error.code];
        if (field) {
            draft.error = { field: field, message: errorMessage(error) };
            render(field === "pattern" ? "tf-" + uid + "-pattern" : null);
        } else {
            fail(error);
            render();
        }
    }
}

async function removeTrigger(item) {
    const tr = state.triggers;

    if (tr.removing[item.pattern]) {
        return;
    }
    tr.removing[item.pattern] = true;

    try {
        const result = await api("POST", "/triggers/delete", { pattern: item.pattern });

        state.data.settings.triggers = result.triggers;
        if (tr.editing && tr.editing.original === item.pattern) {
            tr.editing = null;
        }
        toast("ok", t("common.deleted"));
    } catch (error) {
        fail(error);
    } finally {
        delete tr.removing[item.pattern];
        render();
    }
}

function triggerForm(draft) {
    const limits = state.data.limits;
    const isNew = draft.original === null;
    const uid = isNew ? "new" : "edit";
    const patternError = draft.error && draft.error.field === "pattern" ? draft.error.message : null;
    const repliesError = draft.error && draft.error.field === "replies" ? draft.error.message : null;

    const pattern = h("input", {
        class: "input mono",
        type: "text",
        id: "tf-" + uid + "-pattern",
        value: draft.pattern,
        placeholder: t("triggers.pattern_placeholder"),
        maxlength: limits.max_pattern,
        autocomplete: "off",
        spellcheck: "false",
        "aria-invalid": patternError ? "true" : null,
        "aria-describedby": "tf-" + uid + "-pattern-hint",
        oninput: function (event) {
            draft.pattern = event.target.value;
        }
    });

    const replies = draft.replies.map(function (text, index) {
        return h(
            "div",
            { class: "reply" },
            h("textarea", {
                class: "textarea",
                id: "tf-" + uid + "-reply-" + index,
                rows: 2,
                maxlength: limits.max_response,
                value: text,
                placeholder: t("triggers.reply_placeholder"),
                "aria-label": t("triggers.reply_n", { n: index + 1 }),
                "aria-invalid": repliesError ? "true" : null,
                oninput: function (event) {
                    draft.replies[index] = event.target.value;
                }
            }),
            draft.replies.length > 1
                ? h("button", {
                    class: "icon-btn",
                    type: "button",
                    title: t("triggers.remove_reply"),
                    "aria-label": t("triggers.remove_reply") + " " + (index + 1),
                    onclick: function () {
                        draft.replies.splice(index, 1);
                        render();
                    }
                }, "×")
                : null
        );
    });

    return h(
        "form",
        {
            class: "trigger-form",
            novalidate: true,
            onsubmit: function (event) {
                event.preventDefault();
                submitTrigger(draft);
            }
        },
        h(
            "div",
            { class: "field" },
            h("label", { class: "field__label", for: "tf-" + uid + "-pattern" }, t("triggers.pattern")),
            pattern,
            h("p", { class: "field__hint", id: "tf-" + uid + "-pattern-hint" }, t("triggers.pattern_hint")),
            patternError ? h("p", { class: "field__error", role: "alert" }, patternError) : null
        ),
        h(
            "div",
            { class: "field" },
            h("span", { class: "field__label" }, t("triggers.replies")),
            h("p", { class: "field__hint" }, t("triggers.replies_hint")),
            h("div", { class: "replies" }, replies),
            repliesError ? h("p", { class: "field__error", role: "alert" }, repliesError) : null,
            draft.replies.length < limits.max_responses
                ? h("div", null, button(t("triggers.add_reply"), "btn--line btn--sm", function () {
                    draft.replies.push("");
                    render("tf-" + uid + "-reply-" + (draft.replies.length - 1));
                }))
                : null
        ),
        h(
            "div",
            { class: "trigger-form__actions" },
            h("button", { class: "btn btn--solid", type: "submit", disabled: draft.busy }, draft.busy ? t("common.saving") : isNew ? t("triggers.create") : t("common.save")),
            button(t("common.cancel"), "btn--line", function () {
                cancelDraft(draft);
            }, draft.busy)
        )
    );
}

function triggerCard(item) {
    const editing = state.triggers.editing;

    if (editing && editing.original === item.pattern) {
        return h("li", { class: "trigger trigger--editing" }, triggerForm(editing));
    }

    // Deleting asks for a second click on the same button; it disarms itself after a few seconds.
    const remove = button(t("common.delete"), "btn--danger btn--sm", null);
    remove.addEventListener("click", function () {
        if (remove.classList.contains("is-armed")) {
            removeTrigger(item);
            return;
        }
        remove.classList.add("is-armed");
        remove.textContent = t("triggers.confirm_delete");
        setTimeout(function () {
            remove.classList.remove("is-armed");
            remove.textContent = t("common.delete");
        }, 4000);
    });

    return h(
        "li",
        { class: "trigger" },
        h(
            "div",
            { class: "trigger__row" },
            h(
                "div",
                { class: "trigger__top" },
                h("code", { class: "pattern mono" }, item.pattern),
                h("div", { class: "trigger__actions" }, button(t("common.edit"), "btn--line btn--sm", function () {
                    startEdit(item);
                }), remove)
            ),
            h("p", { class: "trigger__preview" }, item.responses[0]),
            h("span", { class: "trigger__meta" }, t("triggers.reply_count", { count: item.responses.length }))
        )
    );
}

export function triggersPanel() {
    const tr = state.triggers;
    const limits = state.data.limits;
    const all = settings("triggers");
    const list = h("ul", { class: "trigger-list", id: "trigger-list" });

    // Filtering only rebuilds the list, so the search box keeps focus and caret.
    function fillList() {
        const query = tr.query.trim().toLowerCase();
        const shown = query
            ? all.filter(function (item) {
                return item.pattern.toLowerCase().indexOf(query) >= 0 || item.responses.some(function (reply) {
                    return reply.toLowerCase().indexOf(query) >= 0;
                });
            })
            : all;
        const items = [];

        if (tr.creating) {
            items.push(h("li", { class: "trigger trigger--new" }, triggerForm(tr.creating)));
        }
        shown.forEach(function (item) {
            items.push(triggerCard(item));
        });

        list.replaceChildren.apply(list, items);
        empty.hidden = !!(items.length || tr.creating);
        empty.replaceChildren(
            h("p", { class: "empty__title" }, all.length ? t("triggers.no_match") : t("triggers.empty_title")),
            all.length ? null : h("p", null, t("triggers.empty_text"))
        );
    }

    const empty = h("div", { class: "empty" });
    const search = h("input", {
        class: "input toolbar__search",
        type: "search",
        id: "trigger-search",
        value: tr.query,
        placeholder: t("triggers.search"),
        "aria-label": t("triggers.search"),
        oninput: function (event) {
            tr.query = event.target.value;
            fillList();
        }
    });

    const toolbar = h(
        "div",
        { class: "toolbar" },
        search,
        h("span", { class: "toolbar__count" }, t("triggers.count", { count: all.length, max: limits.max_triggers })),
        button(t("triggers.new"), "btn--solid btn--sm", startCreate, !!tr.creating || all.length >= limits.max_triggers)
    );

    const view = frame("triggers", { body: [toolbar, list, empty] });
    fillList();
    return view;
}
