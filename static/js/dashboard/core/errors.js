/* Error messages and toasts. */

import { load } from "../app/loader.js";
import { h } from "./dom.js";
import { loginUrl, toasts } from "./env.js";
import { has, t } from "./i18n.js";
import { state } from "../state.js";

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

export function errorMessage(error) {
    const code = ERROR_ALIASES[error.code] || error.code;
    const params = Object.assign({ detail: error.detail || "" }, error.params || {});

    if (LIMIT_OF[code] && state.data) {
        params.max = state.data.limits[LIMIT_OF[code]];
    }

    return has("errors." + code) ? t("errors." + code, params) : t("errors.server");
}

export function toast(kind, text) {
    const node = h("div", { class: "toast toast--" + kind, role: kind === "error" ? "alert" : null }, text);

    toasts.append(node);
    while (toasts.children.length > 3) {
        toasts.firstChild.remove();
    }
    setTimeout(function () {
        node.remove();
    }, kind === "error" ? 7000 : 3000);
}

export function fail(error) {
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
