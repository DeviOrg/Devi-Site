/* The shared state and read access to the snapshot. */

export const ORDER = ["permissions", "birthdays", "logs", "voice", "honeypot", "sticky_roles", "levels", "personalization", "triggers", "language"];
export const ICONS = { permissions: "🗂️", birthdays: "🥳", logs: "📝", voice: "⌛", honeypot: "🍯", sticky_roles: "🎭", levels: "🏆", personalization: "🎨", triggers: "💬", language: "🌍" };
export const KIND_PREFIX = { text: "# ", forum: "# ", voice: "🔊 ", stage: "🎙️ " };

export const state = {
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

export function available() {
    return ORDER.filter(function (name) {
        return state.data.sections.indexOf(name) >= 0;
    });
}

export function settings(name) {
    return state.data.settings[name];
}

export function channelById(id) {
    return state.data.channels.find(function (channel) {
        return channel.id === id;
    }) || null;
}

export function roleById(id) {
    return state.data.roles.find(function (role) {
        return role.id === id;
    }) || null;
}
