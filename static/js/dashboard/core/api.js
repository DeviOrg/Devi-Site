/* Talking to the site's API. */

import { apiBase, csrfToken, lang } from "./env.js";

class ApiError extends Error {
    constructor(status, code, detail, params) {
        super(code);
        this.status = status;
        this.code = code;
        this.detail = detail || null;
        this.params = params || null; // numbers for the message, e.g. { retry_after: 12 }
    }
}

export async function api(method, suffix, body) {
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
