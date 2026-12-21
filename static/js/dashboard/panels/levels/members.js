/* Levels tab: members. */

import { render } from "../../app/shell.js";
import { api } from "../../core/api.js";
import { button, h } from "../../core/dom.js";
import { fail, toast } from "../../core/errors.js";
import { t } from "../../core/i18n.js";
import { debounce } from "../../core/utils.js";
import { selectOf } from "../honeypot.js";
import { minutesText, num, wholeNumber } from "./model.js";
import { settings, state } from "../../state.js";
import { field } from "../../ui/frame.js";

/* tab: members */

function levelsActive() {
    return state.phase === "ready" && state.section === "levels" && state.levels && state.levels.tab === "members";
}

async function loadBoard() {
    const board = state.levels.members.board;

    board.loading = true;
    board.failed = false;

    try {
        board.data = await api("GET", "/levels/leaderboard?sort=" + board.sort + "&page=" + board.page);
        board.page = board.data.page;
    } catch (error) {
        board.failed = true;
        fail(error);
    } finally {
        board.loading = false;
        if (levelsActive()) {
            render();
        }
    }
}

function avatarOf(entry, size) {
    return entry.avatar
        ? h("img", { class: "avatar-xs", src: entry.avatar, alt: "", width: size, height: size, referrerpolicy: "no-referrer" })
        : h("span", { class: "target__icon", "aria-hidden": "true" }, "👤");
}

async function selectMember(member) {
    const m = state.levels.members;

    m.query = "";
    m.results = null;
    m.seq += 1;
    m.selected = member;
    m.stats = null;
    m.levelValue = "";
    m.xpValue = "";
    render();

    try {
        const answer = await api("GET", "/levels/member?user_id=" + encodeURIComponent(member.id));

        if (m.selected && m.selected.id === member.id) {
            m.selected = answer.member;
            m.stats = answer.stats;
        }
    } catch (error) {
        m.selected = null;
        fail(error);
    }

    if (levelsActive()) {
        render();
    }
}

function memberResultItems() {
    const m = state.levels.members;
    const query = m.query.trim();

    if (query.length < 2) {
        return h("li", { class: "results__note" }, t("permissions.find_min"));
    }
    if (!m.results || !m.results.length) {
        return h("li", { class: "results__note" }, t("permissions.find_none"));
    }

    return m.results.map(function (member) {
        return h(
            "li",
            null,
            h("button", {
                class: "result",
                type: "button",
                onclick: function () {
                    selectMember(member);
                }
            }, avatarOf(member, 22), h("span", null, member.name), h("span", { class: "result__sub" }, "@" + member.username))
        );
    });
}

function updateMemberResults() {
    const box = document.getElementById("levels-member-results");
    const m = state.levels && state.levels.members;

    if (box && m) {
        const query = m.query.trim();

        box.hidden = !query || (query.length >= 2 && m.results === null);
        box.replaceChildren.apply(box, [].concat(memberResultItems()));
    }
}

const runMemberSearch = debounce(async function () {
    const m = state.levels && state.levels.members;

    if (!m) {
        return;
    }

    const query = m.query.trim();

    if (query.length < 2) {
        m.results = null;
        updateMemberResults();
        return;
    }

    const ticket = ++m.seq;

    try {
        const answer = await api("GET", "/members?q=" + encodeURIComponent(query));

        if (ticket !== m.seq) {
            return;
        }
        m.results = answer.members;
    } catch (error) {
        if (ticket !== m.seq) {
            return;
        }
        m.results = [];
        if (error.code === "unauthenticated") {
            fail(error);
        }
    }

    updateMemberResults();
}, 250);

function boardView() {
    const m = state.levels.members;
    const board = m.board;
    const data = board.data;

    if (!data && !board.loading && !board.failed) {
        board.loading = true; // one request, however many times the panel is drawn meanwhile
        setTimeout(loadBoard, 0);
    }

    const sort = selectOf([
        h("option", { value: "level", selected: board.sort === "level" }, t("levels.sort_level")),
        h("option", { value: "voice", selected: board.sort === "voice" }, t("levels.sort_voice"))
    ], function (event) {
        board.sort = event.target.value;
        board.page = 1;
        board.data = null;
        render();
    }, { id: "field-levels-sort", label: t("levels.sort_label") });

    let listing;

    if (board.failed) {
        listing = h("div", { class: "note note--warn" }, t("errors.server"), " ", button(t("common.retry"), "btn--line btn--sm", function () {
            board.failed = false;
            board.data = null;
            render();
        }));
    } else if (!data) {
        listing = h("div", { class: "note", role: "status" }, t("levels.board_loading"));
    } else if (!data.entries.length) {
        listing = h("div", { class: "note" }, t(board.sort === "voice" ? "levels.board_empty_voice" : "levels.board_empty"));
    } else {
        listing = h("ul", { class: "board" }, data.entries.map(function (entry) {
            const name = entry.name || t("levels.unknown_member", { id: entry.id });

            return h(
                "li",
                null,
                h("button", {
                    class: "board__row",
                    type: "button",
                    "aria-pressed": m.selected && m.selected.id === entry.id ? "true" : "false",
                    onclick: function () {
                        selectMember({ id: entry.id, name: name, username: entry.username || entry.id, avatar: entry.avatar, bot: false });
                    }
                },
                h("span", { class: "board__place" }, "#" + entry.place),
                avatarOf(entry, 28),
                h("span", { class: "board__text" },
                    h("span", { class: "board__name" }, name),
                    h("span", { class: "board__sub" }, t("levels.board_item", { level: entry.level, xp: num(entry.xp), voice: minutesText(entry.voice_minutes) }))
                ))
            );
        }));
    }

    const pager = data && data.pages > 1
        ? h("div", { class: "pager" },
            button(t("levels.page_prev"), "btn--line btn--sm", function () {
                board.page = Math.max(1, board.page - 1);
                board.data = null;
                render();
            }, board.loading || data.page <= 1),
            h("span", { class: "field__hint" }, t("levels.page_of", { page: data.page, pages: data.pages })),
            button(t("levels.page_next"), "btn--line btn--sm", function () {
                board.page += 1;
                board.data = null;
                render();
            }, board.loading || data.page >= data.pages)
        )
        : null;

    return h("div", { class: "levels-board" },
        h("h3", { class: "reward-form__title" }, t("levels.board_title")),
        field({ id: "field-levels-sort", label: t("levels.sort_label"), control: sort }),
        listing,
        pager
    );
}

function manageView() {
    const m = state.levels.members;
    const saved = settings("levels");
    const busy = !!state.busy.levels_member;

    const search = h(
        "div",
        { class: "search" },
        h("input", {
            class: "input",
            type: "search",
            id: "levels-member-search",
            value: m.query,
            placeholder: t("permissions.find_placeholder"),
            autocomplete: "off",
            "aria-label": t("permissions.find_member"),
            "aria-controls": "levels-member-results",
            oninput: function (event) {
                m.query = event.target.value;
                m.results = null;
                updateMemberResults();
                runMemberSearch();
            },
            onkeydown: function (event) {
                if (event.key === "Escape") {
                    m.query = "";
                    m.results = null;
                    updateMemberResults();
                    event.target.value = "";
                }
            }
        }),
        h("ul", { class: "results", id: "levels-member-results", hidden: true })
    );

    let card;

    if (!m.selected) {
        card = h("div", { class: "note" }, t("levels.member_pick"));
    } else if (!m.stats) {
        card = h("div", { class: "note", role: "status" }, t("levels.board_loading"));
    } else {
        const stats = m.stats;
        const percent = stats.maxed ? 100 : Math.floor((stats.xp_in_level * 100) / Math.max(1, stats.xp_needed));
        const tile = function (label, value) {
            return h("div", { class: "lv-stat" }, h("div", { class: "lv-stat__label" }, label), h("div", { class: "lv-stat__value" }, value));
        };

        const levelInput = h("input", {
            class: "input",
            type: "text",
            inputmode: "numeric",
            id: "field-member-level",
            value: m.levelValue,
            maxlength: 4,
            autocomplete: "off",
            disabled: busy,
            oninput: function (event) {
                m.levelValue = event.target.value;
                syncMember();
            }
        });
        const xpInput = h("input", {
            class: "input",
            type: "text",
            inputmode: "numeric",
            id: "field-member-xp",
            value: m.xpValue,
            maxlength: 9,
            autocomplete: "off",
            disabled: busy || stats.maxed,
            oninput: function (event) {
                m.xpValue = event.target.value;
                syncMember();
            }
        });
        const levelButton = button(t("levels.set_level_button"), "btn--solid btn--sm", function () {
            setMember("level", wholeNumber(m.levelValue, 0, saved.limits.max_level));
        });
        const xpButton = button(t("levels.set_xp_button"), "btn--solid btn--sm", function () {
            setMember("xp", wholeNumber(m.xpValue, 0, Math.max(0, stats.xp_needed - 1)));
        });

        function syncMember() {
            levelButton.disabled = busy || Number.isNaN(wholeNumber(m.levelValue, 0, saved.limits.max_level));
            xpButton.disabled = busy || stats.maxed || Number.isNaN(wholeNumber(m.xpValue, 0, Math.max(0, stats.xp_needed - 1)));
        }

        const forms = m.selected.bot
            ? h("div", { class: "note" }, t("levels.bot_note"))
            : [
                field({
                    id: "field-member-level",
                    label: t("levels.set_level_label"),
                    control: h("div", { class: "sticky-add" }, levelInput, levelButton),
                    hint: t("levels.set_level_hint", { max: saved.limits.max_level })
                }),
                field({
                    id: "field-member-xp",
                    label: t("levels.set_xp_label"),
                    control: h("div", { class: "sticky-add" }, xpInput, xpButton),
                    hint: stats.maxed ? t("levels.set_xp_hint_max") : t("levels.set_xp_hint", { max: num(Math.max(0, stats.xp_needed - 1)) })
                }),
                h("p", { class: "field__hint" }, t("levels.manual_note"))
            ];

        card = h(
            "div",
            { class: "member-card" },
            h("div", { class: "member-card__head" }, avatarOf(m.selected, 40), h("div", null, h("strong", null, m.selected.name), h("div", { class: "field__hint" }, "@" + m.selected.username))),
            h("div", { class: "lv-stats" },
                tile(t("levels.stat_level"), stats.level),
                tile(t("levels.stat_rank"), stats.rank ? "#" + stats.rank : "—"),
                tile(t("levels.stat_total"), num(stats.total_xp)),
                tile(t("levels.stat_voice"), minutesText(stats.voice_minutes))
            ),
            h("div", { class: "lv-progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(percent), "aria-label": t("levels.stat_xp") },
                h("div", { class: "lv-progress__bar", style: { width: percent + "%" } })),
            h("p", { class: "field__hint" }, stats.maxed ? t("levels.stat_maxed") : t("levels.stat_xp") + ": " + num(stats.xp_in_level) + " / " + num(stats.xp_needed)),
            forms
        );

        setTimeout(syncMember, 0);
    }

    return h("div", { class: "levels-manage" },
        h("h3", { class: "reward-form__title" }, t("levels.manage_title")),
        h("p", { class: "field__hint" }, t("levels.manage_hint")),
        search,
        card
    );
}

export function levelsMembersBody() {
    return { body: h("div", { class: "levels-members" }, boardView(), manageView()) };
}

async function setMember(action, value) {
    const m = state.levels.members;

    if (state.busy.levels_member || !m.selected || Number.isNaN(value)) {
        return;
    }

    state.busy.levels_member = true;
    render();

    try {
        const answer = await api("POST", "/levels/member", { user_id: m.selected.id, action: action, value: value });

        m.selected = answer.member;
        m.stats = answer.stats;
        m.levelValue = "";
        m.xpValue = "";
        m.board.data = null; // the ranking changed
        toast("ok", t("levels.member_updated"));
    } catch (error) {
        fail(error);
    } finally {
        state.busy.levels_member = false;
        render();
    }
}
