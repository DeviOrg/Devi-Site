/* =========================================================
   Devi — dashboard
   Loads the settings of one server from /api/dashboard/<id> and lets the
   user change them. Plain JavaScript, no build step.

   Strings live in the dashboard.* part of the locale catalogues
   (locales/dashboard/<lang>.json). main.js owns the language picker and the
   theme switch; this file only re-renders when the language changes.
   ========================================================= */

import { isDirty } from "./app/forms.js";
import { load } from "./app/loader.js";
import { render } from "./app/shell.js";
import { html, lang, setLanguage } from "./core/env.js";
import { ORDER, available, state } from "./state.js";

window.addEventListener("beforeunload", function (event) {
    if (state.phase === "ready" && ORDER.some(isDirty)) {
        event.preventDefault();
        event.returnValue = "";
    }
});

/* ---------- start ---------- */

window.addEventListener("hashchange", function () {
    const name = window.location.hash.slice(1);

    if (state.phase === "ready" && name !== state.section && available().indexOf(name) >= 0) {
        state.section = name;
        render();
    }
});

// main.js switches the language without reloading and only touches static text;
// everything this file draws is rebuilt here.
new MutationObserver(function () {
    const next = html.getAttribute("data-lang");

    if (next && next !== lang) {
        setLanguage(next);
        render();
    }
}).observe(html, { attributes: true, attributeFilter: ["data-lang"] });

load();
