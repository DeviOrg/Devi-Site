/* Adding a member by search. */

import { render } from "../../app/shell.js";
import { api } from "../../core/api.js";
import { h } from "../../core/dom.js";
import { fail } from "../../core/errors.js";
import { t } from "../../core/i18n.js";
import { debounce } from "../../core/utils.js";
import { addEntry } from "./model.js";
import { state } from "../../state.js";

/* member search */

function searchHint() {
    const query = state.perms.find.query.trim();

    if (!query) {
        return false;
    }
    // One typed character: explain why nothing happens yet. Otherwise wait for the answer.
    return query.length < 2 || state.perms.find.results !== null;
}

function resultItems() {
    const find = state.perms.find;
    const query = find.query.trim();

    if (query.length < 2) {
        return h("li", { class: "results__note" }, t("permissions.find_min"));
    }
    if (!find.results || !find.results.length) {
        return h("li", { class: "results__note" }, t("permissions.find_none"));
    }

    return find.results.map(function (member) {
        return h(
            "li",
            null,
            h(
                "button",
                {
                    class: "result",
                    type: "button",
                    onclick: function () {
                        addEntry("user", member.id, { name: member.name, username: member.username, avatar: member.avatar });
                    }
                },
                member.avatar ? h("img", { class: "avatar-xs", src: member.avatar, alt: "", width: 22, height: 22, referrerpolicy: "no-referrer" }) : null,
                h("span", null, member.name),
                h("span", { class: "result__sub" }, "@" + member.username)
            )
        );
    });
}

function updateResults() {
    const box = document.getElementById("member-results");

    if (box && state.perms) {
        box.hidden = !searchHint();
        box.replaceChildren.apply(box, [].concat(resultItems()));
    }
}

const runSearch = debounce(async function () {
    const find = state.perms && state.perms.find;

    if (!find) {
        return;
    }

    const query = find.query.trim();
    if (query.length < 2) {
        find.results = null;
        updateResults();
        return;
    }

    const ticket = ++find.seq;
    try {
        const answer = await api("GET", "/members?q=" + encodeURIComponent(query));

        if (ticket !== find.seq) {
            return;
        }
        find.results = answer.members;
    } catch (error) {
        if (ticket !== find.seq) {
            return;
        }
        find.results = [];
        if (error.code === "unauthenticated") {
            fail(error);
        }
    }

    updateResults();
}, 250);

export function memberAdder() {
    const find = state.perms.find;

    return h(
        "div",
        { class: "search targets__add" },
        h("input", {
            class: "input",
            type: "search",
            id: "member-search",
            value: find.query,
            placeholder: t("permissions.find_placeholder"),
            autocomplete: "off",
            "aria-label": t("permissions.find_member"),
            "aria-controls": "member-results",
            oninput: function (event) {
                find.query = event.target.value;
                find.results = null;
                updateResults();
                runSearch();
            },
            onkeydown: function (event) {
                if (event.key === "Escape") {
                    find.query = "";
                    find.results = null;
                    render("member-search");
                }
            }
        }),
        h("ul", { class: "results", id: "member-results", hidden: !searchHint() }, resultItems())
    );
}
