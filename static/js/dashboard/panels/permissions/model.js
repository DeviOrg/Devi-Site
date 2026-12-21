/* Permission entries: keys, flags, drafts. */

import { render } from "../../app/shell.js";
import { h } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { KIND_PREFIX, channelById, roleById, state } from "../../state.js";

/* ---------- panel: permissions ---------- */

export function entryKey(scope, id) {
    return scope + ":" + id;
}

export function buildPerms(snapshot, previous) {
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

export function flagValue(name) {
    const flag = state.data.permission_flags.find(function (item) {
        return item.name === name;
    });
    return flag ? flag.value : 0;
}

export function isAdmin(mask) {
    const admin = flagValue("Admin");
    return (mask & admin) === admin;
}

function countFlags(mask) {
    return state.data.permission_flags.filter(function (flag) {
        return flag.kind !== "admin" && (mask & flag.value) === flag.value;
    }).length;
}

export function dirtyEntries() {
    return Array.from(state.perms.entries.values()).filter(function (entry) {
        return entry.mask !== entry.base;
    });
}

// Entries shown in the list: saved ones, plus those added during this visit.
export function listed(scope) {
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

export function entryName(entry) {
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

export function entryIcon(entry) {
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

export function entrySummary(entry) {
    if (entry.mask === 0) {
        return t("permissions.summary_none");
    }
    if (isAdmin(entry.mask)) {
        return t("permissions.summary_full");
    }
    return t("permissions.summary_count", { count: countFlags(entry.mask) });
}

export function addEntry(scope, id, meta) {
    const key = entryKey(scope, id);

    if (!state.perms.entries.has(key)) {
        state.perms.entries.set(key, { scope: scope, id: id, base: 0, mask: 0, meta: meta || {}, added: true });
    }
    state.perms.selected = key;
    state.perms.find = { query: "", results: null, seq: state.perms.find.seq + 1 };
    render();
}
