/* Page elements, data-* attributes and the current language. */

const root = document.getElementById("dash");
export const content = document.getElementById("dash-content");
export const nav = document.getElementById("dash-nav");
export const guildBox = document.getElementById("dash-guild");
export const toasts = document.getElementById("toasts");
export const html = document.documentElement;

export let apiBase = root.dataset.api;
export const csrfToken = root.dataset.csrf;
export let loginUrl = root.dataset.loginUrl;
export let serversUrl = root.dataset.serversUrl;
export const inviteUrl = root.dataset.inviteUrl;

export let catalogs = {};
try {
    catalogs = JSON.parse(document.getElementById("i18n-data").textContent);
} catch (error) {
    catalogs = {};
}

export const defaultLang = Object.keys(catalogs)[0] || "en";
export let lang = html.getAttribute("data-lang") || defaultLang;

// main.js switches the language without reloading; the URLs on the page carry it, so read them again.
export function setLanguage(next) {
    lang = next;
    apiBase = root.dataset.api;
    loginUrl = root.dataset.loginUrl;
    serversUrl = root.dataset.serversUrl;
}
