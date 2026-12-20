//TODO: refactor this (1 file -> many files)

/* =========================================================
   Devi — dashboard
   Loads the settings of one server from /api/dashboard/<id> and lets the
   user change them. Plain JavaScript, no build step.

   Strings live in the dashboard.* part of the locale catalogues
   (locales/dashboard/<lang>.json). main.js owns the language picker and the
   theme switch; this file only re-renders when the language changes.
   ========================================================= */

(function () {
    "use strict";

    const root = document.getElementById("dash");
    if (!root) {
        return;
    }

    const content = document.getElementById("dash-content");
    const nav = document.getElementById("dash-nav");
    const guildBox = document.getElementById("dash-guild");
    const toasts = document.getElementById("toasts");
    const html = document.documentElement;

    let apiBase = root.dataset.api;
    const csrfToken = root.dataset.csrf;
    let loginUrl = root.dataset.loginUrl;
    let serversUrl = root.dataset.serversUrl;
    const inviteUrl = root.dataset.inviteUrl;

    /* ---------- translations ---------- */

    let catalogs = {};
    try {
        catalogs = JSON.parse(document.getElementById("i18n-data").textContent);
    } catch (error) {
        catalogs = {};
    }

    const defaultLang = Object.keys(catalogs)[0] || "en";
    let lang = html.getAttribute("data-lang") || defaultLang;

    function lookup(code, key) {
        let node = catalogs[code] && catalogs[code].dashboard;

        for (const part of key.split(".")) {
            if (!node || typeof node !== "object" || !(part in node)) {
                return null;
            }
            node = node[part];
        }

        return typeof node === "string" ? node : null;
    }

    function has(key) {
        return lookup(lang, key) !== null || lookup(defaultLang, key) !== null;
    }

    function t(key, params) {
        let value = lookup(lang, key);

        if (value === null) {
            value = lookup(defaultLang, key);
        }
        if (value === null) {
            return key;
        }

        return value.replace(/\{(\w+)\}/g, function (match, name) {
            return params && name in params ? String(params[name]) : match;
        });
    }

    /* ---------- DOM helpers ---------- */

    const PROPERTIES = ["value", "checked", "disabled", "selected", "hidden"];

    function append(node, child) {
        if (child === null || child === undefined || child === false) {
            return;
        }
        if (Array.isArray(child)) {
            child.forEach(function (item) {
                append(node, item);
            });
            return;
        }
        node.append(child.nodeType ? child : document.createTextNode(String(child)));
    }

    // h("div", { class: "x", onclick: fn }, child, [children], "text")
    function h(tag, attrs) {
        const node = document.createElement(tag);

        if (attrs) {
            Object.keys(attrs).forEach(function (key) {
                const value = attrs[key];

                if (value === null || value === undefined || value === false) {
                    return;
                }
                if (key === "class") {
                    node.className = value;
                } else if (key === "style") {
                    // CSSOM calls are allowed by the page's CSP, inline style attributes are not.
                    Object.keys(value).forEach(function (name) {
                        node.style.setProperty(name, value[name]);
                    });
                } else if (key.indexOf("on") === 0 && typeof value === "function") {
                    node.addEventListener(key.slice(2), value);
                } else if (PROPERTIES.indexOf(key) >= 0) {
                    node[key] = value;
                } else {
                    node.setAttribute(key, value === true ? "" : String(value));
                }
            });
        }

        for (let i = 2; i < arguments.length; i++) {
            append(node, arguments[i]);
        }

        return node;
    }

    function button(label, classes, onclick, disabled) {
        return h("button", { class: "btn " + classes, type: "button", onclick: onclick, disabled: !!disabled }, label);
    }

    function debounce(fn, wait) {
        let timer = 0;

        return function () {
            const args = arguments;

            clearTimeout(timer);
            timer = setTimeout(function () {
                fn.apply(null, args);
            }, wait);
        };
    }

    function initials(name) {
        const letters = name
            .trim()
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(function (word) {
                const match = word.match(/[\p{L}\p{N}]/u);
                return match ? match[0] : "";
            })
            .join("");

        return (letters || name.trim().slice(0, 1) || "?").toUpperCase();
    }

    /* ---------- talking to the site's API ---------- */

    class ApiError extends Error {
        constructor(status, code, detail, params) {
            super(code);
            this.status = status;
            this.code = code;
            this.detail = detail || null;
            this.params = params || null; // numbers for the message, e.g. { retry_after: 12 }
        }
    }

    async function api(method, suffix, body) {
        const headers = { Accept: "application/json", "X-CSRF-Token": csrfToken };
        const options = { method: method, headers: headers, credentials: "same-origin" };

        if (body instanceof FormData) {
            options.body = body; // the browser adds the multipart boundary itself
        } else if (body !== undefined) {
            headers["Content-Type"] = "application/json";
            options.body = JSON.stringify(body);
        }

        let response;
        try {
            // Append the API endpoint suffix to the URL path, not to its query string.
            // apiBase may already contain ?lang=xx after the language switcher runs.
            // A suffix such as "/members?q=ab" carries a query of its own: assigning it to `pathname`
            // would turn the "?" into %3F and the request would never reach the endpoint.
            const split = suffix.indexOf("?");
            const path = split < 0 ? suffix : suffix.slice(0, split);
            const requestUrl = new URL(apiBase, window.location.href);
            requestUrl.pathname = requestUrl.pathname.replace(/\/$/, "") + path;
            if (split >= 0) {
                new URLSearchParams(suffix.slice(split + 1)).forEach(function (value, key) {
                    requestUrl.searchParams.set(key, value);
                });
            }
            requestUrl.searchParams.set("lang", lang);
            response = await fetch(requestUrl.pathname + requestUrl.search + requestUrl.hash, options);
        } catch (error) {
            throw new ApiError(0, "network");
        }

        let payload = null;
        try {
            payload = await response.json();
        } catch (error) {
            payload = null;
        }

        if (!response.ok) {
            throw new ApiError(response.status, (payload && payload.error) || "server", payload && payload.detail, payload && payload.params);
        }

        return payload;
    }

    // Codes the bot or the site can send that all read the same to the user.
    const ERROR_ALIASES = {
        bot_error: "server",
        bot_misconfigured: "server",
        internal: "server",
        http_error: "server",
        triggers_unavailable: "server",
        honeypot_unavailable: "server",
        sticky_roles_unavailable: "server",
        levels_unavailable: "server",
        invalid_level: "invalid_request",
        personalization_unavailable: "server",
        invalid_field: "invalid_request",
        invalid_body: "invalid_request",
        invalid_punishment: "invalid_request",
        invalid_json: "invalid_request",
        invalid_id: "invalid_request",
        invalid_user: "invalid_request",
        invalid_guild: "invalid_request",
        invalid_guild_ids: "invalid_request",
        invalid_changes: "invalid_request",
        invalid_scope: "invalid_request",
        invalid_mask: "invalid_request",
        duplicate_target: "invalid_request"
    };

    // Errors that mention a limit; the number comes from the bot's snapshot.
    const LIMIT_OF = {
        name_template_too_long: "max_name_template",
        pattern_too_long: "max_pattern",
        response_too_long: "max_response",
        too_many_responses: "max_responses",
        too_many_triggers: "max_triggers"
    };

    function errorMessage(error) {
        const code = ERROR_ALIASES[error.code] || error.code;
        const params = Object.assign({ detail: error.detail || "" }, error.params || {});

        if (LIMIT_OF[code] && state.data) {
            params.max = state.data.limits[LIMIT_OF[code]];
        }

        return has("errors." + code) ? t("errors." + code, params) : t("errors.server");
    }

    function toast(kind, text) {
        const node = h("div", { class: "toast toast--" + kind, role: kind === "error" ? "alert" : null }, text);

        toasts.append(node);
        while (toasts.children.length > 3) {
            toasts.firstChild.remove();
        }
        setTimeout(function () {
            node.remove();
        }, kind === "error" ? 7000 : 3000);
    }

    function fail(error) {
        if (error.code === "unauthenticated") {
            window.location.assign(loginUrl);
            return;
        }

        toast("error", errorMessage(error));

        // The user lost access or the bot left: show the real state instead of a stale editor.
        if (error.code === "forbidden" || error.code === "guild_not_found") {
            load();
        }
    }

    /* ---------- state ---------- */

    const ORDER = ["permissions", "birthdays", "logs", "voice", "honeypot", "sticky_roles", "levels", "personalization", "triggers", "language"];
    const ICONS = { permissions: "🗂️", birthdays: "🥳", logs: "📝", voice: "⌛", honeypot: "🍯", sticky_roles: "🎭", levels: "🏆", personalization: "🎨", triggers: "💬", language: "🌍" };
    const KIND_PREFIX = { text: "# ", forum: "# ", voice: "🔊 ", stage: "🎙️ " };

    const state = {
        phase: "loading", // loading | ready | error
        problem: null, // forbidden | not_found | unavailable | server
        data: null, // the snapshot from the bot
        section: null,
        busy: {},
        logs: null,
        birthdays: null,
        voice: null,
        honeypot: null,
        sticky_roles: null,
        levels: null,
        personalization: null,
        language: null,
        perms: null,
        triggers: null
    };

    function available() {
        return ORDER.filter(function (name) {
            return state.data.sections.indexOf(name) >= 0;
        });
    }

    function settings(name) {
        return state.data.settings[name];
    }

    function channelById(id) {
        return state.data.channels.find(function (channel) {
            return channel.id === id;
        }) || null;
    }

    function roleById(id) {
        return state.data.roles.find(function (role) {
            return role.id === id;
        }) || null;
    }

    function problemOf(error) {
        if (error.status === 403) {
            return "forbidden";
        }
        if (error.status === 404) {
            return "not_found";
        }
        if (error.code === "bot_unavailable" || error.code === "network") {
            return "unavailable";
        }
        return "server";
    }

    async function load() {
        state.phase = "loading";
        render();

        try {
            state.data = await api("GET", "");
            initForms();
            state.phase = "ready";
            state.section = pickSection();
        } catch (error) {
            if (error.code === "unauthenticated") {
                window.location.assign(loginUrl);
                return;
            }
            state.phase = "error";
            state.problem = problemOf(error);
        }

        render();
    }

    function pickSection() {
        const wanted = window.location.hash.slice(1);
        const names = available();

        return names.indexOf(wanted) >= 0 ? wanted : names[0];
    }

    function initForms() {
        const current = state.data.settings;

        state.busy = {};
        state.logs = {
            value: current.logs ? current.logs.channel_id || "" : "",
            enabled: logCategoriesEnabled(current.logs)
        };
        state.birthdays = { value: current.birthdays ? current.birthdays.channel_id || "" : "" };
        state.voice = current.voice ? voiceDraft(current.voice) : null;
        state.honeypot = current.honeypot ? honeypotDraft(current.honeypot) : null;
        state.sticky_roles = current.sticky_roles ? stickyDraft(current.sticky_roles) : null;
        state.levels = current.levels ? levelsInit(current.levels) : null;
        state.personalization = current.personalization ? { files: { avatar: null, banner: null } } : null;
        state.language = current.language ? { value: current.language.locale } : null;
        state.perms = current.permissions ? buildPerms(current.permissions, null) : null;
        state.triggers = { query: "", creating: null, editing: null, removing: {} };
    }

    function isDirty(name) {
        if (!state.data || available().indexOf(name) < 0) {
            return false;
        }

        switch (name) {
            case "logs":
                return logsDirty();
            case "birthdays":
                return state[name].value !== (settings(name).channel_id || "");
            case "voice":
                return voiceDirty();
            case "honeypot":
                return honeypotDirty();
            case "sticky_roles": {
                const draft = state.sticky_roles;
                const stored = stickyDraft(settings("sticky_roles"));
                return draft.enabled !== stored.enabled ||
                    draft.mode !== stored.mode ||
                    JSON.stringify(draft.role_ids) !== JSON.stringify(stored.role_ids) ||
                    JSON.stringify(draft.excluded_ids) !== JSON.stringify(stored.excluded_ids);
            }
            case "levels":
                return levelsDirty();
            case "language":
                return state.language.value !== settings("language").locale;
            case "permissions":
                return dirtyEntries().length > 0;
            case "triggers": {
                const tr = state.triggers;
                const filled = tr.creating && (tr.creating.pattern.trim() || tr.creating.replies.some(function (r) {
                    return r.trim();
                }));
                return !!filled || !!(tr.editing && triggerEdited(tr.editing));
            }
            default:
                return false;
        }
    }

    window.addEventListener("beforeunload", function (event) {
        if (state.phase === "ready" && ORDER.some(isDirty)) {
            event.preventDefault();
            event.returnValue = "";
        }
    });

    /* ---------- rendering: shell ---------- */

    function render(focusId) {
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

    function renderNav() {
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

    window.addEventListener("hashchange", function () {
        const name = window.location.hash.slice(1);

        if (state.phase === "ready" && name !== state.section && available().indexOf(name) >= 0) {
            state.section = name;
            render();
        }
    });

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

    /* ---------- rendering: shared pieces ---------- */

    // parts: { status, body, foot, flush }
    function frame(name, parts) {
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
    function field(opts) {
        return h(
            "div",
            { class: "field" },
            h("label", { class: "field__label", for: opts.id }, opts.label),
            opts.control,
            opts.hint ? h("p", { class: "field__hint", id: opts.id + "-hint" }, opts.hint) : null,
            opts.extra || null
        );
    }

    function channelText(channel, requireSend) {
        let text = (KIND_PREFIX[channel.kind] || "") + channel.name;

        if (requireSend && channel.kind === "text" && !channel.can_send) {
            text += " (" + t("channels.no_access") + ")";
        }
        return text;
    }

    // opts: { id, kinds, value, placeholder, requireSend, exclude, onchange }
    function channelSelect(opts) {
        const list = state.data.channels.filter(function (channel) {
            return opts.kinds.indexOf(channel.kind) >= 0 && !(opts.exclude && opts.exclude.has(channel.id));
        });
        const names = {};
        state.data.categories.forEach(function (category) {
            names[category.id] = category.name;
        });

        const groups = [];
        const byKey = {};
        list.forEach(function (channel) {
            const key = channel.category_id || "";

            if (!(key in byKey)) {
                byKey[key] = { key: key, items: [] };
                groups.push(byKey[key]);
            }
            byKey[key].items.push(channel);
        });

        const nodes = [h("option", { value: "", selected: opts.value === "" }, opts.placeholder)];

        // The saved channel may have been deleted since: keep it visible instead of silently dropping it.
        if (opts.value && !list.some(function (channel) {
            return channel.id === opts.value;
        })) {
            nodes.push(h("option", { value: opts.value, selected: true }, t("channels.missing", { id: opts.value })));
        }

        const flat = groups.length === 1 && groups[0].key === "";
        groups.forEach(function (group) {
            const items = group.items.map(function (channel) {
                return h("option", { value: channel.id, selected: channel.id === opts.value }, channelText(channel, opts.requireSend));
            });

            nodes.push(flat ? items : h("optgroup", { label: group.key ? names[group.key] || "" : t("channels.no_category") }, items));
        });

        return h(
            "div",
            { class: "select-wrap" },
            h("select", {
                class: "select",
                id: opts.id,
                onchange: function (event) {
                    opts.onchange(event.target.value);
                }
            }, nodes)
        );
    }

    function categorySelect(opts) {
        const nodes = [h("option", { value: "", selected: opts.value === "" }, opts.placeholder)];

        if (opts.value && !state.data.categories.some(function (category) {
            return category.id === opts.value;
        })) {
            nodes.push(h("option", { value: opts.value, selected: true }, t("channels.missing", { id: opts.value })));
        }
        state.data.categories.forEach(function (category) {
            nodes.push(h("option", { value: category.id, selected: category.id === opts.value }, category.name));
        });

        return h(
            "div",
            { class: "select-wrap" },
            h("select", {
                class: "select",
                id: opts.id,
                disabled: !!opts.disabled,
                onchange: function (event) {
                    opts.onchange(event.target.value);
                }
            }, nodes)
        );
    }

    /* ---------- panel: log channel and birthday channel ---------- */

    const CHANNEL_PANELS = {
        birthdays: { path: "/birthday-channel", label: "birthdays.label", off: "birthdays.off", hint: "birthdays.hint" }
    };

    function channelPanel(name) {
        const cfg = CHANNEL_PANELS[name];
        const form = state[name];
        const saved = settings(name).channel_id || "";
        const busy = !!state.busy[name];
        const id = "field-" + name;

        const warning = h("div", { class: "note note--warn", role: "note" }, t("channels.cant_send"));
        const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", function () {
            saveChannel(name);
        });
        const discard = button(t("common.discard"), "btn--line", function () {
            form.value = saved;
            render();
        });

        // Selecting only touches the buttons and the warning, so the select keeps keyboard focus.
        function sync() {
            const chosen = channelById(form.value);
            const changed = form.value !== saved;

            warning.hidden = !(chosen && chosen.kind === "text" && !chosen.can_send);
            save.disabled = !changed || busy;
            discard.disabled = !changed || busy;
            renderNav();
        }

        const select = channelSelect({
            id: id,
            kinds: ["text"],
            value: form.value,
            placeholder: t(cfg.off),
            requireSend: true,
            onchange: function (value) {
                form.value = value;
                sync();
            }
        });

        const hintParams = name === "birthdays" ? { hour: settings("birthdays").hour_utc } : {};
        const view = frame(name, {
            status: { on: !!saved, text: saved ? t("common.status_on") : t("common.status_off") },
            body: [field({ id: id, label: t(cfg.label), control: select, hint: t(cfg.hint, hintParams) }), warning],
            foot: [save, discard]
        });

        sync();
        return view;
    }

    async function saveChannel(name) {
        if (state.busy[name]) {
            return;
        }

        const form = state[name];
        state.busy[name] = true;
        render();

        try {
            const result = await api("PUT", CHANNEL_PANELS[name].path, { channel_id: form.value || null });

            settings(name).channel_id = result.channel_id;
            form.value = result.channel_id || "";
            toast("ok", form.value ? t("common.saved") : t("common.turned_off"));
        } catch (error) {
            fail(error);
        } finally {
            state.busy[name] = false;
            render();
        }
    }

    /* ---------- panel: logs (channel + categories) ---------- */

    const LOG_CATEGORY_ICONS = {
        messages: "💬", voice: "🔊", members: "👤", roles: "🎭", moderation: "🔨",
        warns: "⚠️", commands: "⚡", music: "🎵", temp_voices: "🎙️", channels: "📁",
        server: "🌐", invites: "📥", threads: "📜", events: "📺", giveaways: "🥳",
        permissions: "🛡️", settings: "⚙️"
    };

    function logCategoriesEnabled(logs) {
        return ((logs && logs.categories) || []).filter(function (category) {
            return category.enabled;
        }).map(function (category) {
            return category.id;
        });
    }

    function sameSet(a, b) {
        return a.length === b.length && a.every(function (item) {
            return b.indexOf(item) >= 0;
        });
    }

    function logsDirty() {
        const saved = settings("logs");

        return state.logs.value !== (saved.channel_id || "") || !sameSet(state.logs.enabled, logCategoriesEnabled(saved));
    }

    function logsPanel() {
        const form = state.logs;
        const saved = settings("logs");
        const savedChannel = saved.channel_id || "";
        const categories = saved.categories || [];
        const busy = !!state.busy.logs;
        const id = "field-logs";

        const warning = h("div", { class: "note note--warn", role: "note" }, t("channels.cant_send"));
        const counter = h("p", { class: "field__hint" });
        const empty = h("div", { class: "note note--warn", role: "note" }, t("logs.none_enabled"));
        const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", function () {
            saveLogs();
        });
        const discard = button(t("common.discard"), "btn--line", function () {
            form.value = savedChannel;
            form.enabled = logCategoriesEnabled(saved);
            render();
        });

        // Only the buttons, the counter and the warnings change while editing, so focus stays where it is.
        function sync() {
            const chosen = channelById(form.value);

            warning.hidden = !(chosen && chosen.kind === "text" && !chosen.can_send);
            empty.hidden = form.enabled.length > 0;
            counter.textContent = t("logs.counter", { count: form.enabled.length, total: categories.length });
            save.disabled = !logsDirty() || busy;
            discard.disabled = !logsDirty() || busy;
            renderNav();
        }

        const select = channelSelect({
            id: id,
            kinds: ["text"],
            value: form.value,
            placeholder: t("logs.off"),
            requireSend: true,
            onchange: function (value) {
                form.value = value;
                sync();
            }
        });

        const rows = categories.map(function (category) {
            const rowId = "log-cat-" + category.id;
            const input = h("input", {
                type: "checkbox",
                id: rowId,
                checked: form.enabled.indexOf(category.id) >= 0,
                disabled: busy,
                onchange: function () {
                    const without = form.enabled.filter(function (item) {
                        return item !== category.id;
                    });

                    form.enabled = input.checked ? without.concat(category.id) : without;
                    sync();
                }
            });

            return h(
                "label",
                { class: "perm", for: rowId },
                h("span", { class: "switch" }, input),
                h(
                    "span",
                    { class: "perm__text" },
                    h("span", { class: "perm__label" }, (LOG_CATEGORY_ICONS[category.id] || "📝") + " " + t("logs.categories." + category.id + ".name")),
                    h("span", { class: "perm__desc" }, t("logs.categories." + category.id + ".description"))
                )
            );
        });

        function setAll(on) {
            form.enabled = on ? categories.map(function (category) {
                return category.id;
            }) : [];
            render();
        }

        const view = frame("logs", {
            status: { on: !!savedChannel, text: savedChannel ? t("common.status_on") : t("common.status_off") },
            body: [
                field({ id: id, label: t("logs.label"), control: select, hint: t("logs.hint") }),
                warning,
                h(
                    "div",
                    { class: "perm-group" },
                    h("p", { class: "perm-group__title" }, t("logs.cats_title")),
                    h("p", { class: "field__hint" }, t("logs.cats_hint")),
                    counter,
                    h("div", { class: "log-cats-actions" },
                        button(t("logs.enable_all"), "btn--line", function () { setAll(true); }),
                        button(t("logs.disable_all"), "btn--line", function () { setAll(false); })
                    ),
                    rows,
                    empty
                )
            ],
            foot: [save, discard]
        });

        sync();
        return view;
    }

    async function saveLogs() {
        if (state.busy.logs) {
            return;
        }

        const form = state.logs;
        const saved = settings("logs");
        state.busy.logs = true;
        render();

        try {
            // Two endpoints, called only for what actually changed.
            if (form.value !== (saved.channel_id || "")) {
                state.data.settings.logs = await api("PUT", "/log-channel", { channel_id: form.value || null });
            }
            if (!sameSet(form.enabled, logCategoriesEnabled(settings("logs")))) {
                state.data.settings.logs = await api("PUT", "/log-categories", { enabled: form.enabled });
            }

            form.value = settings("logs").channel_id || "";
            form.enabled = logCategoriesEnabled(settings("logs"));
            toast("ok", t("common.saved"));
        } catch (error) {
            fail(error);
        } finally {
            state.busy.logs = false;
            render();
        }
    }

    /* ---------- panel: temporary voice channels ---------- */

    function voiceDraft(voice) {
        return {
            lobby: voice.lobby_channel_id || "",
            category: voice.category_id || "",
            template: voice.name_template || ""
        };
    }

    function voiceDirty() {
        const saved = settings("voice");
        const form = state.voice;

        if (form.lobby !== (saved.lobby_channel_id || "")) {
            return true;
        }
        // Category and name only matter while a lobby is set.
        return form.lobby !== "" && (
            form.category !== (saved.category_id || "") ||
            form.template.trim() !== (saved.name_template || "").trim()
        );
    }

    function voicePanel() {
        const saved = settings("voice");
        const form = state.voice;
        const busy = !!state.busy.voice;
        const limits = state.data.limits;

        const botNote = h("div", { class: "note note--warn", role: "note" }, t("voice.bot_perms"));
        const preview = h("p", { class: "field__preview" });
        const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", saveVoice);
        const discard = button(t("common.discard"), "btn--line", function () {
            state.voice = voiceDraft(saved);
            render();
        });

        const category = categorySelect({
            id: "field-category",
            value: form.category,
            placeholder: t("voice.category_same"),
            disabled: !form.lobby,
            onchange: function (value) {
                form.category = value;
                sync();
            }
        });

        const template = h("input", {
            class: "input mono",
            type: "text",
            id: "field-template",
            value: form.template,
            placeholder: saved.default_name_template,
            maxlength: limits.max_name_template,
            autocomplete: "off",
            spellcheck: "false",
            disabled: !form.lobby,
            "aria-describedby": "field-template-hint",
            oninput: function (event) {
                form.template = event.target.value;
                sync();
            }
        });

        function sync() {
            const changed = voiceDirty();
            const name = (form.template.trim() || saved.default_name_template)
                .replace(/\[user\]|\{user\}/gi, t("voice.sample_name"))
                .slice(0, 100);
            const parts = t("voice.preview", { name: "\u0001" }).split("\u0001");

            category.querySelector("select").disabled = !form.lobby;
            template.disabled = !form.lobby;
            botNote.hidden = !form.lobby || saved.bot_can_manage;
            preview.hidden = !form.lobby;
            preview.replaceChildren(parts[0], h("b", null, name), parts[1] || "");
            save.disabled = !changed || busy;
            discard.disabled = !changed || busy;
            renderNav();
        }

        const lobby = channelSelect({
            id: "field-lobby",
            kinds: ["voice"],
            value: form.lobby,
            placeholder: t("voice.lobby_none"),
            onchange: function (value) {
                form.lobby = value;
                render("field-lobby");
            }
        });

        const view = frame("voice", {
            status: { on: !!saved.lobby_channel_id, text: saved.lobby_channel_id ? t("common.status_on") : t("common.status_off") },
            body: [
                field({ id: "field-lobby", label: t("voice.lobby_label"), control: lobby, hint: t("voice.lobby_hint") }),
                field({ id: "field-category", label: t("voice.category_label"), control: category }),
                field({ id: "field-template", label: t("voice.template_label"), control: template, hint: t("voice.template_hint"), extra: preview }),
                botNote
            ],
            foot: [save, discard]
        });

        sync();
        return view;
    }

    async function saveVoice() {
        if (state.busy.voice) {
            return;
        }

        const form = state.voice;
        state.busy.voice = true;
        render();

        try {
            const result = await api("PUT", "/temp-voice", {
                lobby_channel_id: form.lobby || null,
                category_id: form.category || null,
                name_template: form.template.trim() || null
            });

            state.data.settings.voice = result;
            state.voice = voiceDraft(result);
            toast("ok", result.lobby_channel_id ? t("common.saved") : t("common.turned_off"));
        } catch (error) {
            fail(error);
        } finally {
            state.busy.voice = false;
            render();
        }
    }

    /* ---------- panel: honeypot channel ---------- */

    const PUNISHMENTS = ["timeout", "ban", "role"]; // the position is the number the bot stores
    const UNITS = { s: 1, m: 60, h: 3600, d: 86400 };

    // 90 s -> 90 seconds, 7200 s -> 2 hours: the largest unit that divides the time evenly.
    function splitDuration(seconds) {
        if (seconds <= 0) {
            return { amount: 0, unit: "h" };
        }

        const unit = ["d", "h", "m"].find(function (name) {
            return seconds % UNITS[name] === 0;
        }) || "s";

        return { amount: seconds / UNITS[unit], unit: unit };
    }

    function honeypotDraft(saved) {
        const split = splitDuration(saved.duration);

        return {
            channel: saved.channel_id || "",
            kind: saved.punishment,
            amount: String(split.amount),
            unit: split.unit,
            role: saved.role_id || ""
        };
    }

    // The time the form describes in seconds, or null while the amount is not a whole number.
    function honeypotSeconds(form) {
        const text = form.amount.trim();

        return /^\d{1,9}$/.test(text) ? parseInt(text, 10) * UNITS[form.unit] : null;
    }

    function honeypotDirty() {
        const saved = settings("honeypot");
        const form = state.honeypot;

        if (form.channel !== (saved.channel_id || "")) {
            return true;
        }
        // The punishment only matters while there is a honeypot channel.
        if (!form.channel) {
            return false;
        }
        return form.kind !== saved.punishment ||
            honeypotSeconds(form) !== saved.duration ||
            (form.kind === 2 && form.role !== (saved.role_id || ""));
    }

    // The key of what is wrong with the punishment (honeypot.problem.*), or null.
    function honeypotProblem(form) {
        const info = settings("honeypot");
        const seconds = honeypotSeconds(form);

        if (seconds === null) {
            return "amount";
        }
        if (form.kind === 0 && (seconds < 1 || seconds > info.max_timeout)) {
            return "timeout_range";
        }
        if (seconds > info.max_duration) {
            return "too_long";
        }
        if (form.kind === 2 && !form.role) {
            return "role_required";
        }
        return null;
    }

    // The key of the permission Devi is missing for this punishment (honeypot.needs.*), or null.
    function honeypotNeeds(form) {
        const can = settings("honeypot").bot_can;
        const seconds = honeypotSeconds(form);

        if (!form.channel || seconds === null) {
            return null;
        }
        if (form.kind === 0) {
            return can.timeout ? null : "timeout";
        }
        if (form.kind === 1) {
            return seconds > 0 ? (can.ban ? null : "ban") : (can.kick ? null : "kick");
        }
        if (!can.role) {
            return "role";
        }

        const role = roleById(form.role);
        return role && !role.assignable ? "role_above" : null;
    }

    // opts: { id, label (when there is no visible label), describedBy }
    function selectOf(options, onchange, opts) {
        return h(
            "div",
            { class: "select-wrap" },
            h("select", { class: "select", id: opts.id, "aria-label": opts.label || null, "aria-describedby": opts.describedBy || null, onchange: onchange }, options)
        );
    }

    function roleSelect(form, onchange) {
        const roles = state.data.roles.filter(function (role) {
            return !role.managed;
        });
        const canAssign = settings("honeypot").bot_can.role;
        const options = [h("option", { value: "", selected: form.role === "" }, t("honeypot.role_none"))];

        // The saved role may have been deleted since: keep it visible instead of silently dropping it.
        if (form.role && !roleById(form.role)) {
            options.push(h("option", { value: form.role, selected: true }, t("honeypot.role_missing", { id: form.role })));
        }
        roles.forEach(function (role) {
            const above = canAssign && !role.assignable;

            options.push(h("option", { value: role.id, selected: role.id === form.role }, role.name + (above ? " (" + t("honeypot.role_above") + ")" : "")));
        });

        return selectOf(options, function (event) {
            onchange(event.target.value);
        }, { id: "field-honeypot-role" });
    }

    function honeypotPanel() {
        const saved = settings("honeypot");
        const form = state.honeypot;
        const busy = !!state.busy.honeypot;
        const kind = PUNISHMENTS[form.kind];

        const channelNote = h("div", { class: "note note--warn", role: "note" }, t("channels.cant_send"));
        const needsNote = h("div", { class: "note note--warn", role: "note" });
        const problem = h("p", { class: "field__error", "aria-live": "polite" });
        const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", saveHoneypot);
        const discard = button(t("common.discard"), "btn--line", function () {
            state.honeypot = honeypotDraft(saved);
            render();
        });

        const channel = channelSelect({
            id: "field-honeypot-channel",
            kinds: ["text"],
            value: form.channel,
            placeholder: t("honeypot.off"),
            requireSend: true,
            onchange: function (value) {
                form.channel = value;
                render("field-honeypot-channel");
            }
        });

        let amount = null;

        // Selecting only touches the buttons and the notes, so the controls keep keyboard focus.
        function sync() {
            const changed = honeypotDirty();
            const chosen = channelById(form.channel);
            const issue = form.channel ? honeypotProblem(form) : null;
            const needs = honeypotNeeds(form);

            channelNote.hidden = !(chosen && chosen.kind === "text" && !chosen.can_send);
            problem.textContent = issue ? t("honeypot.problem." + issue) : "";
            problem.hidden = !issue;
            if (amount) {
                amount.setAttribute("aria-invalid", issue === "amount" || issue === "timeout_range" || issue === "too_long" ? "true" : "false");
            }
            needsNote.textContent = needs ? t("honeypot.needs." + needs) : "";
            needsNote.hidden = !needs;
            save.disabled = !changed || !!issue || busy;
            discard.disabled = !changed || busy;
            renderNav();
        }

        const body = [field({ id: "field-honeypot-channel", label: t("honeypot.label"), control: channel, hint: t("honeypot.hint") }), channelNote];

        if (form.channel) {
            amount = h("input", {
                class: "input",
                type: "text",
                inputmode: "numeric",
                id: "field-honeypot-amount",
                value: form.amount,
                maxlength: 9,
                autocomplete: "off",
                "aria-describedby": "field-honeypot-amount-hint",
                oninput: function (event) {
                    form.amount = event.target.value;
                    sync();
                }
            });
            const unit = selectOf(["s", "m", "h", "d"].map(function (name) {
                return h("option", { value: name, selected: name === form.unit }, t("honeypot.unit." + name));
            }), function (event) {
                form.unit = event.target.value;
                sync();
            }, { id: "field-honeypot-unit", label: t("honeypot.unit_label") });
            const type = selectOf(PUNISHMENTS.map(function (name, index) {
                return h("option", { value: String(index), selected: index === form.kind }, t("honeypot.kind." + name));
            }), function (event) {
                form.kind = Number(event.target.value);
                render("field-honeypot-kind");
            }, { id: "field-honeypot-kind", describedBy: "field-honeypot-kind-hint" });

            body.push(
                field({ id: "field-honeypot-kind", label: t("honeypot.punishment_label"), control: type, hint: t("honeypot.kind_hint." + kind) }),
                form.kind === 2
                    ? field({
                        id: "field-honeypot-role",
                        label: t("honeypot.role_label"),
                        control: roleSelect(form, function (value) {
                            form.role = value;
                            sync();
                        })
                    })
                    : null,
                field({
                    id: "field-honeypot-amount",
                    label: t("honeypot.duration_label." + kind),
                    control: h("div", { class: "field__row" }, amount, unit),
                    hint: t("honeypot.duration_hint." + kind),
                    extra: problem
                }),
                needsNote
            );
        }

        const view = frame("honeypot", {
            status: { on: !!saved.channel_id, text: saved.channel_id ? t("common.status_on") : t("common.status_off") },
            body: body,
            foot: [save, discard]
        });

        sync();
        return view;
    }

    async function saveHoneypot() {
        if (state.busy.honeypot) {
            return;
        }

        const form = state.honeypot;
        state.busy.honeypot = true;
        render();

        try {
            const result = await api("PUT", "/honeypot", form.channel ? {
                channel_id: form.channel,
                punishment: form.kind,
                duration: honeypotSeconds(form),
                role_id: form.kind === 2 ? form.role || null : null
            } : { channel_id: null });

            state.data.settings.honeypot = result;
            state.honeypot = honeypotDraft(result);
            toast("ok", result.channel_id ? t("common.saved") : t("common.turned_off"));
        } catch (error) {
            fail(error);
        } finally {
            state.busy.honeypot = false;
            render();
        }
    }

    /* ---------- panel: sticky roles ---------- */

    // "include": only the listed roles are kept (empty list = all roles).
    // "exclude": every role is kept except the listed ones. Each mode has its own list.
    function stickyDraft(saved) {
        return {
            enabled: !!saved.enabled,
            mode: saved.mode === "exclude" ? "exclude" : "include",
            role_ids: (saved.role_ids || []).slice(),
            excluded_ids: (saved.excluded_role_ids || []).slice(),
            addRole: ""
        };
    }

    function stickyRolesPanel() {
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

    /* ---------- panel: bot profile (avatar, banner) ---------- */

    function formatSize(bytes) {
        return bytes >= 1048576 ? (bytes / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
    }

    function personalizationPanel() {
        const saved = settings("personalization");
        const form = state.personalization;
        const busy = !!state.busy.personalization;
        const limits = saved.limits || {};
        const rate = saved.rate_limit || {};
        const maxBytes = Number(limits.max_file_bytes) || 10 * 1048576;
        const maxMb = Math.floor(maxBytes / 1048576);
        const syncers = [];

        function block(name) {
            const url = saved[name + "_url"];
            const preview = url
                ? h("img", { class: "persona__img persona__img--" + name, src: url, alt: t("personalization." + name + ".alt") })
                : h("div", { class: "persona__img persona__img--empty persona__img--" + name }, t("personalization.default_image"));

            const picked = h("span", { class: "field__hint persona__picked" });
            // The label of a native file input ("Choose file") is drawn by the browser in the language of
            // the browser, not of this page. The input stays (hidden) for the picker and the keyboard;
            // the visible button is our own, translated label.
            const input = h("input", {
                class: "persona__file",
                type: "file",
                id: "field-persona-" + name,
                accept: "image/png,image/jpeg,image/webp,image/gif",
                disabled: busy,
                onchange: function (event) {
                    const file = event.target.files[0] || null;

                    if (file && file.size > maxBytes) {
                        toast("error", t("errors.too_large", { max_mb: maxMb }));
                        event.target.value = "";
                        form.files[name] = null;
                    } else {
                        form.files[name] = file;
                    }
                    sync();
                }
            });
            const upload = button(busy ? t("common.saving") : t("personalization.upload"), "btn--solid btn--sm", function () {
                uploadProfileImage(name);
            });
            const reset = button(t("personalization.reset"), "btn--line btn--sm", function () {
                resetProfileImage(name);
            });

            syncers.push(function () {
                const file = form.files[name];

                picked.textContent = file ? file.name + " · " + formatSize(file.size) : t("personalization.no_file");
                upload.disabled = !file || busy;
                reset.disabled = !url || busy;
            });

            return h(
                "div",
                { class: "persona" },
                h("h3", { class: "persona__title" }, t("personalization." + name + ".title")),
                preview,
                field({
                    id: "field-persona-" + name,
                    label: t("personalization.file_label"),
                    control: h(
                        "div",
                        { class: "persona__control" },
                        input,
                        h("label", { class: "btn btn--line btn--sm persona__pick", for: "field-persona-" + name }, t("personalization.choose_file")),
                        picked
                    ),
                    hint: t("personalization." + name + ".hint")
                }),
                h("div", { class: "persona__actions" }, upload, reset)
            );
        }

        const left = Math.max(0, (Number(rate.guild_limit) || 0) - (Number(rate.guild_used) || 0));
        const notes = [
            h("div", { class: "note", role: "note" }, t("personalization.limits", { max_mb: maxMb })),
            h("div", { class: "note", role: "note" }, t("personalization.rate", {
                limit: Number(rate.guild_limit) || 0,
                window: Math.round((Number(rate.guild_window) || 0) / 60),
                left: left
            })),
            h("div", { class: "note", role: "note" }, t("personalization.logged"))
        ];

        const resetAll = button(t("personalization.reset_all"), "btn--line", function () {
            resetProfileImage("all");
        });
        syncers.push(function () {
            resetAll.disabled = busy || !(saved.avatar_custom || saved.banner_custom);
        });

        function sync() {
            syncers.forEach(function (fn) {
                fn();
            });
        }

        const view = frame("personalization", {
            body: [notes, h("div", { class: "persona-grid" }, block("avatar"), block("banner"))],
            foot: [resetAll]
        });

        sync();
        return view;
    }

    async function uploadProfileImage(name) {
        const file = state.personalization.files[name];

        if (!file || state.busy.personalization) {
            return;
        }

        state.busy.personalization = true;
        render();

        try {
            const body = new FormData();
            body.append("image", file, file.name);

            state.data.settings.personalization = await api("PUT", "/personalization/" + name, body);
            state.personalization.files[name] = null;
            toast("ok", t("personalization." + name + ".saved"));
        } catch (error) {
            fail(error);
        } finally {
            state.busy.personalization = false;
            render();
        }
    }

    async function resetProfileImage(target) {
        if (state.busy.personalization) {
            return;
        }

        state.busy.personalization = true;
        render();

        try {
            state.data.settings.personalization = await api("POST", "/personalization-reset", { target: target });
            toast("ok", t("personalization.reset_done"));
        } catch (error) {
            fail(error);
        } finally {
            state.busy.personalization = false;
            render();
        }
    }

    /* ---------- panel: server language ---------- */

    function languagePanel() {
        const saved = settings("language");
        const form = state.language;
        const busy = !!state.busy.language;

        const save = button(busy ? t("common.saving") : t("common.save"), "btn--solid", saveLanguage);
        const discard = button(t("common.discard"), "btn--line", function () {
            form.value = saved.locale;
            render();
        });

        function sync() {
            const changed = form.value !== saved.locale;

            save.disabled = !changed || busy;
            discard.disabled = !changed || busy;
            renderNav();
        }

        const options = saved.available.map(function (item) {
            return h("option", { value: item.code, selected: item.code === form.value }, item.label);
        });
        if (!saved.available.some(function (item) {
            return item.code === form.value;
        })) {
            options.unshift(h("option", { value: form.value, selected: true }, form.value));
        }

        const select = selectOf(options, function (event) {
            form.value = event.target.value;
            sync();
        }, { id: "field-language", describedBy: "field-language-hint" });

        const current = saved.available.find(function (item) {
            return item.code === saved.locale;
        });
        const view = frame("language", {
            status: { on: true, text: current ? current.label : saved.locale },
            body: [
                field({ id: "field-language", label: t("language.label"), control: select, hint: t("language.hint") }),
                h("div", { class: "note", role: "note" }, t("language.site_note"))
            ],
            foot: [save, discard]
        });

        sync();
        return view;
    }

    async function saveLanguage() {
        if (state.busy.language) {
            return;
        }

        const form = state.language;
        state.busy.language = true;
        render();

        try {
            const result = await api("PUT", "/language", { locale: form.value });

            state.data.settings.language = result;
            form.value = result.locale;
            toast("ok", t("common.saved"));
        } catch (error) {
            fail(error);
        } finally {
            state.busy.language = false;
            render();
        }
    }

    /* ---------- panel: permissions ---------- */

    function entryKey(scope, id) {
        return scope + ":" + id;
    }

    function buildPerms(snapshot, previous) {
        const guildId = state.data.guild.id;
        const entries = new Map();

        function put(scope, id, mask, meta) {
            const key = entryKey(scope, id);
            const before = previous && previous.entries.get(key);
            const merged = Object.assign({}, meta || {});

            // The bot only knows names of cached members; keep the one we got from the search.
            if (before && before.meta.name && !merged.name) {
                merged.name = before.meta.name;
                merged.username = before.meta.username;
                merged.avatar = merged.avatar || before.meta.avatar;
            }
            entries.set(key, { scope: scope, id: id, base: mask, mask: mask, meta: merged, added: false });
        }

        put("guild", guildId, snapshot.guild);
        Object.keys(snapshot.roles).forEach(function (id) {
            put("role", id, snapshot.roles[id]);
        });
        Object.keys(snapshot.channels).forEach(function (id) {
            put("channel", id, snapshot.channels[id]);
        });
        snapshot.users.forEach(function (user) {
            put("user", user.id, user.mask, { name: user.name, username: user.username, avatar: user.avatar });
        });

        return {
            entries: entries,
            selected: previous && entries.has(previous.selected) ? previous.selected : entryKey("guild", guildId),
            find: { query: "", results: null, seq: 0 }
        };
    }

    function flagValue(name) {
        const flag = state.data.permission_flags.find(function (item) {
            return item.name === name;
        });
        return flag ? flag.value : 0;
    }

    function isAdmin(mask) {
        const admin = flagValue("Admin");
        return (mask & admin) === admin;
    }

    function countFlags(mask) {
        return state.data.permission_flags.filter(function (flag) {
            return flag.kind !== "admin" && (mask & flag.value) === flag.value;
        }).length;
    }

    function dirtyEntries() {
        return Array.from(state.perms.entries.values()).filter(function (entry) {
            return entry.mask !== entry.base;
        });
    }

    // Entries shown in the list: saved ones, plus those added during this visit.
    function listed(scope) {
        const order = {};
        const source = scope === "role" ? state.data.roles : scope === "channel" ? state.data.channels : [];
        source.forEach(function (item, index) {
            order[item.id] = index;
        });

        return Array.from(state.perms.entries.values())
            .filter(function (entry) {
                return entry.scope === scope && (entry.base !== 0 || entry.mask !== 0 || entry.added);
            })
            .sort(function (a, b) {
                if (scope === "user") {
                    return String(a.meta.name || a.id).localeCompare(String(b.meta.name || b.id));
                }
                const left = a.id in order ? order[a.id] : Infinity;
                const right = b.id in order ? order[b.id] : Infinity;
                return left === right ? 0 : left - right;
            });
    }

    function entryName(entry) {
        if (entry.scope === "guild") {
            return t("permissions.guild_name");
        }
        if (entry.scope === "role") {
            const role = roleById(entry.id);
            return role ? role.name : null;
        }
        if (entry.scope === "channel") {
            const channel = channelById(entry.id);
            return channel ? channel.name : null;
        }
        return entry.meta.name || entry.meta.username || null;
    }

    function entryIcon(entry) {
        if (entry.scope === "guild") {
            return h("span", { class: "target__icon", "aria-hidden": "true" }, "🌐");
        }
        if (entry.scope === "role") {
            const role = roleById(entry.id);
            return h("span", { class: "role-dot", "aria-hidden": "true", style: role && role.color ? { "--dot": role.color } : null });
        }
        if (entry.scope === "channel") {
            const channel = channelById(entry.id);
            return h("span", { class: "target__icon", "aria-hidden": "true" }, channel ? (KIND_PREFIX[channel.kind] || "# ").trim() : "#");
        }
        return entry.meta.avatar
            ? h("img", { class: "avatar-xs", src: entry.meta.avatar, alt: "", width: 22, height: 22, referrerpolicy: "no-referrer" })
            : h("span", { class: "target__icon", "aria-hidden": "true" }, "👤");
    }

    function entrySummary(entry) {
        if (entry.mask === 0) {
            return t("permissions.summary_none");
        }
        if (isAdmin(entry.mask)) {
            return t("permissions.summary_full");
        }
        return t("permissions.summary_count", { count: countFlags(entry.mask) });
    }

    function addEntry(scope, id, meta) {
        const key = entryKey(scope, id);

        if (!state.perms.entries.has(key)) {
            state.perms.entries.set(key, { scope: scope, id: id, base: 0, mask: 0, meta: meta || {}, added: true });
        }
        state.perms.selected = key;
        state.perms.find = { query: "", results: null, seq: state.perms.find.seq + 1 };
        render();
    }

    function targetRow(entry) {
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

    function targetGroup(scope, adder) {
        const rows = listed(scope);

        return h(
            "div",
            { class: "targets__group" },
            h("p", { class: "targets__title" }, t("permissions.scope." + scope)),
            rows.length ? rows.map(targetRow) : h("p", { class: "targets__empty" }, t("permissions.empty_group")),
            adder
        );
    }

    function roleAdder() {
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

    function channelAdder() {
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

    function memberAdder() {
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

    function permissionsPanel() {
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

    function triggerEdited(draft) {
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

    function triggersPanel() {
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

    /* ---------- panel: levels (settings, rewards, members) ---------- */

    const LEVEL_TABS = ["settings", "rewards", "members", "card"];
    const FORMULA_EXAMPLES = ["200 + 50 * N", "150", "round(100 * 1.12 ** N)", "100 + 150 * sqrt(N)"];

    function num(value) {
        return Number(value).toLocaleString(lang);
    }

    function minutesText(total) {
        const hours = Math.floor(total / 60);
        const mins = total % 60;

        if (hours && mins) {
            return num(hours) + " " + t("levels.unit_hour") + " " + mins + " " + t("levels.unit_minute");
        }
        return hours ? num(hours) + " " + t("levels.unit_hour") : mins + " " + t("levels.unit_minute");
    }

    // A whole number from 0 to max, or NaN.
    function wholeNumber(raw, min, max) {
        const text = String(raw).trim();

        if (!/^\d{1,9}$/.test(text)) {
            return NaN;
        }

        const value = Number(text);
        return value >= min && value <= max ? value : NaN;
    }

    function levelsDraft(saved) {
        return {
            enabled: !!saved.enabled,
            text_enabled: !!saved.text_enabled,
            voice_enabled: !!saved.voice_enabled,
            message_xp: String(saved.message_xp),
            voice_xp: String(saved.voice_xp),
            formula: saved.formula,
            blacklist_roles: (saved.blacklist_roles || []).slice(),
            blacklist_channels: (saved.blacklist_channels || []).slice(),
            addRole: "",
            addChannel: ""
        };
    }

    function levelsInit(saved) {
        return {
            tab: "settings",
            form: levelsDraft(saved),
            formula: { seq: 0, status: "saved", preview: saved.formula_preview, error: null },
            sync: null,
            reward: { kind: "level", threshold: "", add: "", remove: "", editing: false, armed: {} },
            members: {
                query: "",
                results: null,
                seq: 0,
                selected: null,
                stats: null,
                levelValue: "",
                xpValue: "",
                board: { sort: "level", page: 1, data: null, loading: false, failed: false }
            }
        };
    }

    function sameSet(left, right) {
        return JSON.stringify(left.slice().sort()) === JSON.stringify(right.slice().sort());
    }

    function formulaValue() {
        return state.levels.form.formula.trim() || settings("levels").default_formula;
    }

    function levelsDirty() {
        const saved = settings("levels");
        const form = state.levels.form;
        const max = saved.limits.max_xp;

        return form.enabled !== saved.enabled ||
            form.text_enabled !== saved.text_enabled ||
            form.voice_enabled !== saved.voice_enabled ||
            wholeNumber(form.message_xp, 0, max) !== saved.message_xp ||
            wholeNumber(form.voice_xp, 0, max) !== saved.voice_xp ||
            formulaValue() !== saved.formula ||
            !sameSet(form.blacklist_roles, saved.blacklist_roles || []) ||
            !sameSet(form.blacklist_channels, saved.blacklist_channels || []);
    }

    /* formula preview: the bot checks the draft formula and says what it does */

    function previewRows(preview) {
        const steps = preview.samples.map(function (pair) {
            return pair[0] + " → " + (pair[0] + 1) + ": " + num(pair[1]);
        });
        const reach = preview.reach.map(function (pair) {
            return pair[0] + ": " + num(pair[1]);
        });

        return [
            h("p", null, h("b", null, t("levels.preview_steps_title")), " ", steps.join(" · ")),
            h("p", null, h("b", null, t("levels.preview_reach_title")), " ", reach.join(" · "))
        ];
    }

    function updateFormulaView() {
        const box = document.getElementById("levels-formula-preview");
        const message = document.getElementById("levels-formula-error");
        const input = document.getElementById("field-levels-formula");

        if (!box || !message || !state.levels) {
            return;
        }

        const check = state.levels.formula;

        message.hidden = check.status !== "error";
        message.textContent = check.error || "";
        if (input) {
            input.setAttribute("aria-invalid", check.status === "error" ? "true" : "false");
        }
        box.hidden = !check.preview || check.status === "error";
        box.classList.toggle("is-stale", check.status === "checking");
        if (check.preview) {
            box.replaceChildren.apply(box, previewRows(check.preview));
        }
    }

    const runFormulaCheck = debounce(async function (ticket, value) {
        const lv = state.levels;

        if (!lv || ticket !== lv.formula.seq) {
            return;
        }

        try {
            const answer = await api("POST", "/levels/formula", { formula: value });

            if (ticket !== lv.formula.seq) {
                return;
            }
            lv.formula.status = "ok";
            lv.formula.error = null;
            lv.formula.preview = answer;
        } catch (error) {
            if (ticket !== lv.formula.seq) {
                return;
            }
            if (error.code === "unauthenticated") {
                fail(error);
                return;
            }
            lv.formula.status = "error";
            lv.formula.error = errorMessage(error);
        }

        updateFormulaView();
        if (lv.sync) {
            lv.sync();
        }
    }, 350);

    function checkFormula() {
        const lv = state.levels;
        const saved = settings("levels");
        const value = formulaValue();
        const ticket = ++lv.formula.seq;

        if (value === saved.formula) {
            lv.formula.status = "saved";
            lv.formula.error = null;
            lv.formula.preview = saved.formula_preview;
            updateFormulaView();
            return;
        }

        lv.formula.status = "checking";
        updateFormulaView();
        runFormulaCheck(ticket, value);
    }

    /* the panel */

    function levelsPanel() {
        const saved = settings("levels");
        const lv = state.levels;
        const part = lv.tab === "card" ? levelsCardBody() : lv.tab === "rewards" ? levelsRewardsBody() : lv.tab === "members" ? levelsMembersBody() : levelsSettingsBody();

        const tabs = h(
            "div",
            { class: "subtabs", role: "tablist" },
            LEVEL_TABS.map(function (name) {
                return h(
                    "button",
                    {
                        class: "subtab",
                        type: "button",
                        role: "tab",
                        id: "levels-tab-" + name,
                        "aria-selected": name === lv.tab ? "true" : "false",
                        onclick: function () {
                            if (lv.tab !== name) {
                                lv.tab = name;
                                render("levels-tab-" + name);
                            }
                        }
                    },
                    t("levels.tab_" + name)
                );
            })
        );

        return frame("levels", {
            status: { on: !!saved.enabled, text: saved.enabled ? t("common.status_on") : t("common.status_off") },
            body: [tabs, part.body],
            foot: part.foot || null
        });
    }

    /* tab: settings */

    function levelsSettingsBody() {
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

    function levelsRewardsBody() {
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

    function levelsCardBody() {
        const card = settings("levels").card;
        const lv = state.levels;
        const busy = !!state.busy.levels;
        const picked = h("span", { class: "field__hint" });

        const upload = button(busy ? t("common.saving") : t("levels.card_upload"), "btn--solid btn--sm", function () {
            const body = new FormData();
            body.append("image", lv.cardFile, lv.cardFile.name);
            saveLevelCard("PUT", "/levels/card", body, "levels.card_saved");
        });
        const reset = button(t("levels.card_reset"), "btn--line btn--sm", function () {
            saveLevelCard("POST", "/levels/card-reset", {}, "levels.card_reset_done");
        });

        function sync() {
            const file = lv.cardFile;
            picked.textContent = file ? file.name + " · " + formatSize(file.size) : t("personalization.no_file");
            upload.disabled = !file || busy;
            reset.disabled = !card.custom || busy;
        }

        const input = h("input", {
            class: "persona__file",
            type: "file",
            id: "field-level-card",
            accept: "image/png,image/jpeg,image/webp",
            disabled: busy,
            onchange: function (event) {
                lv.cardFile = event.target.files[0] || null;
                sync();
            }
        });
        sync();

        return {
            body: h(
                "div",
                { class: "persona" },
                card.preview
                    ? h("img", { class: "persona__img persona__img--banner", src: card.preview, alt: t("levels.card_alt") })
                    : h("div", { class: "persona__img persona__img--empty persona__img--banner" }, t("levels.card_default")),
                field({
                    id: "field-level-card",
                    label: t("personalization.file_label"),
                    control: h(
                        "div",
                        { class: "persona__control" },
                        input,
                        h("label", { class: "btn btn--line btn--sm persona__pick", for: "field-level-card" }, t("personalization.choose_file")),
                        picked
                    ),
                    hint: t("levels.card_hint", { max_mb: Math.round(card.max_file_bytes / 1048576) })
                }),
                h("div", { class: "persona__actions" }, upload, reset)
            )
        };
    }

    async function saveLevelCard(method, path, body, message) {
        if (state.busy.levels) {
            return;
        }

        state.busy.levels = true;
        render();

        try {
            const answer = await api(method, path, body);
            // Only the card is replaced, so unsaved level settings stay in the form.
            settings("levels").card = answer.card;
            state.levels.cardFile = null;
            toast("ok", t(message));
        } catch (error) {
            fail(error);
        } finally {
            state.busy.levels = false;
            render();
        }
    }

    function levelsMembersBody() {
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

    const PANELS = {
        permissions: permissionsPanel,
        birthdays: function () {
            return channelPanel("birthdays");
        },
        logs: logsPanel,
        voice: voicePanel,
        honeypot: honeypotPanel,
        sticky_roles: stickyRolesPanel,
        levels: levelsPanel,
        personalization: personalizationPanel,
        triggers: triggersPanel,
        language: languagePanel
    };

    /* ---------- start ---------- */

    // main.js switches the language without reloading and only touches static text;
    // everything this file draws is rebuilt here.
    new MutationObserver(function () {
        const next = html.getAttribute("data-lang");

        if (next && next !== lang) {
            lang = next;
            apiBase = root.dataset.api;
            loginUrl = root.dataset.loginUrl;
            serversUrl = root.dataset.serversUrl;
            render();
        }
    }).observe(html, { attributes: true, attributeFilter: ["data-lang"] });

    load();
})();
