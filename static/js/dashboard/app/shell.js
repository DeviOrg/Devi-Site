/* The page frame: header, menu, loading and error views. */

import { isDirty } from "./forms.js";
import { load } from "./loader.js";
import { button, h } from "../core/dom.js";
import { content, guildBox, inviteUrl, nav, serversUrl } from "../core/env.js";
import { t } from "../core/i18n.js";
import { initials } from "../core/utils.js";
import { PANELS } from "../panels/index.js";
import { ICONS, available, state } from "../state.js";

export function render(focusId) {
    renderGuild();

    if (state.phase === "loading") {
        nav.hidden = true;
        content.replaceChildren(skeleton());
        return;
    }
    if (state.phase === "error") {
        nav.hidden = true;
        content.replaceChildren(problemView());
        return;
    }

    renderNav();
    content.replaceChildren(PANELS[state.section]());

    if (focusId) {
        const target = document.getElementById(focusId);
        if (target) {
            target.focus();
        }
    }
}

function guildIcon(guild) {
    if (guild.icon) {
        return h("img", {
            class: "guild-icon guild-icon--sm",
            src: guild.icon,
            alt: "",
            width: 40,
            height: 40,
            referrerpolicy: "no-referrer"
        });
    }
    return h("span", { class: "guild-icon guild-icon--sm guild-icon--fallback", "aria-hidden": "true" }, initials(guild.name));
}

function renderGuild() {
    if (state.data) {
        guildBox.replaceChildren(guildIcon(state.data.guild), h("h1", { class: "dash__name" }, state.data.guild.name));
        document.title = state.data.guild.name + " · Devi";
    }
}

export function renderNav() {
    nav.hidden = false;
    nav.replaceChildren.apply(
        nav,
        available().map(function (name) {
            return h(
                "a",
                {
                    class: "dash-tab",
                    href: "#" + name,
                    "aria-current": name === state.section ? "page" : null,
                    onclick: function (event) {
                        event.preventDefault();
                        go(name);
                    }
                },
                h("span", { class: "dash-tab__icon", "aria-hidden": "true" }, ICONS[name]),
                h("span", null, t("sections." + name + ".name")),
                isDirty(name) ? h("span", { class: "dash-tab__dot", "aria-hidden": "true" }) : null
            );
        })
    );

    // On phones the tabs scroll sideways: bring the active one into view (without moving the page).
    const active = nav.querySelector('[aria-current="page"]');
    if (active && nav.scrollWidth > nav.clientWidth) {
        const left = active.offsetLeft;
        const right = left + active.offsetWidth;

        if (left < nav.scrollLeft || right > nav.scrollLeft + nav.clientWidth) {
            nav.scrollLeft = left - (nav.clientWidth - active.offsetWidth) / 2;
        }
    }
}

function go(name) {
    if (name === state.section) {
        return;
    }

    state.section = name;
    try {
        window.history.replaceState(null, "", "#" + name);
    } catch (error) {
        /* the hash is only a convenience */
    }

    render();

    const title = document.getElementById("title-" + name);
    if (title) {
        title.focus({ preventScroll: true });
    }
}


function skeleton() {
    return h(
        "div",
        { class: "skeleton", role: "status" },
        h("span", { class: "visually-hidden" }, t("guild.loading")),
        h("div", { class: "skeleton__block skeleton__block--title" }),
        h("div", { class: "skeleton__block" }),
        h("div", { class: "skeleton__block skeleton__block--short" })
    );
}

function problemView() {
    const texts = {
        forbidden: ["guild.forbidden_title", "guild.forbidden_text"],
        not_found: ["guild.not_found_title", "guild.not_found_text"]
    };
    const pair = texts[state.problem] || ["guild.unavailable_title", "guild.unavailable_text"];
    const actions = [];

    if (state.problem === "not_found") {
        actions.push(h("a", { class: "btn btn--solid", href: inviteUrl, rel: "noopener" }, t("guild.invite")));
    } else if (state.problem !== "forbidden") {
        actions.push(button(t("common.retry"), "btn--solid", load));
    }
    actions.push(h("a", { class: "btn btn--line", href: serversUrl }, t("guild.back")));

    return h("div", { class: "state" }, h("h2", null, t(pair[0])), h("p", null, t(pair[1])), h("div", { class: "state__actions" }, actions));
}
