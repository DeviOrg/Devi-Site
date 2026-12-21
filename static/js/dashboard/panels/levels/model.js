/* Levels: constants, number helpers, drafts. */

import { lang } from "../../core/env.js";
import { t } from "../../core/i18n.js";
import { sameSet } from "../../core/utils.js";
import { settings, state } from "../../state.js";

/* ---------- panel: levels (settings, rewards, members) ---------- */

export const LEVEL_TABS = ["settings", "rewards", "members", "card"];
export const FORMULA_EXAMPLES = ["200 + 50 * N", "150", "round(100 * 1.12 ** N)", "100 + 150 * sqrt(N)"];

export function num(value) {
    return Number(value).toLocaleString(lang);
}

export function minutesText(total) {
    const hours = Math.floor(total / 60);
    const mins = total % 60;

    if (hours && mins) {
        return num(hours) + " " + t("levels.unit_hour") + " " + mins + " " + t("levels.unit_minute");
    }
    return hours ? num(hours) + " " + t("levels.unit_hour") : mins + " " + t("levels.unit_minute");
}

// A whole number from 0 to max, or NaN.
export function wholeNumber(raw, min, max) {
    const text = String(raw).trim();

    if (!/^\d{1,9}$/.test(text)) {
        return NaN;
    }

    const value = Number(text);
    return value >= min && value <= max ? value : NaN;
}

export function levelsDraft(saved) {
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

export function levelsInit(saved) {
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

export function formulaValue() {
    return state.levels.form.formula.trim() || settings("levels").default_formula;
}

export function levelsDirty() {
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
