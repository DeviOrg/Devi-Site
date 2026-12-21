/* Channel and category drop-downs. */

import { h } from "../core/dom.js";
import { t } from "../core/i18n.js";
import { KIND_PREFIX, state } from "../state.js";

export function channelText(channel, requireSend) {
    let text = (KIND_PREFIX[channel.kind] || "") + channel.name;

    if (requireSend && channel.kind === "text" && !channel.can_send) {
        text += " (" + t("channels.no_access") + ")";
    }
    return text;
}

// opts: { id, kinds, value, placeholder, requireSend, exclude, onchange }
export function channelSelect(opts) {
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

export function categorySelect(opts) {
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
