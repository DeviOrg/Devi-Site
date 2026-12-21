/* Looking up dashboard.* strings in the locale catalogues. */

import { catalogs, defaultLang, lang } from "./env.js";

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

export function has(key) {
    return lookup(lang, key) !== null || lookup(defaultLang, key) !== null;
}

export function t(key, params) {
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
