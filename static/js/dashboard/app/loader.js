/* Loading the snapshot. */

import { initForms } from "./forms.js";
import { render } from "./shell.js";
import { api } from "../core/api.js";
import { loginUrl } from "../core/env.js";
import { available, state } from "../state.js";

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

export async function load() {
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
