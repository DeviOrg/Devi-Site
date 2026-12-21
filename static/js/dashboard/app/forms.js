/* Form drafts: creating them from the snapshot and detecting unsaved changes. */

import { honeypotDirty, honeypotDraft } from "../panels/honeypot.js";
import { levelsDirty, levelsInit } from "../panels/levels/model.js";
import { logCategoriesEnabled, logsDirty } from "../panels/logs.js";
import { buildPerms, dirtyEntries } from "../panels/permissions/model.js";
import { stickyDraft } from "../panels/sticky-roles.js";
import { triggerEdited } from "../panels/triggers.js";
import { voiceDirty, voiceDraft } from "../panels/voice.js";
import { available, settings, state } from "../state.js";

export function initForms() {
    const current = state.data.settings;

    state.busy = {};
    state.logs = {
        value: current.logs ? current.logs.channel_id || "" : "",
        enabled: logCategoriesEnabled(current.logs)
    };
    state.birthdays = { value: current.birthdays ? current.birthdays.channel_id || "" : "" };
    state.voice = current.voice ? voiceDraft(current.voice) : null;
    state.honeypot = current.honeypot ? honeypotDraft(current.honeypot) : null;
    state.sticky_roles = current.sticky_roles ? stickyDraft(current.sticky_roles) : null;
    state.levels = current.levels ? levelsInit(current.levels) : null;
    state.personalization = current.personalization ? { files: { avatar: null, banner: null } } : null;
    state.language = current.language ? { value: current.language.locale } : null;
    state.perms = current.permissions ? buildPerms(current.permissions, null) : null;
    state.triggers = { query: "", creating: null, editing: null, removing: {} };
}

export function isDirty(name) {
    if (!state.data || available().indexOf(name) < 0) {
        return false;
    }

    switch (name) {
        case "logs":
            return logsDirty();
        case "birthdays":
            return state[name].value !== (settings(name).channel_id || "");
        case "voice":
            return voiceDirty();
        case "honeypot":
            return honeypotDirty();
        case "sticky_roles": {
            const draft = state.sticky_roles;
            const stored = stickyDraft(settings("sticky_roles"));
            return draft.enabled !== stored.enabled ||
                draft.mode !== stored.mode ||
                JSON.stringify(draft.role_ids) !== JSON.stringify(stored.role_ids) ||
                JSON.stringify(draft.excluded_ids) !== JSON.stringify(stored.excluded_ids);
        }
        case "levels":
            return levelsDirty();
        case "language":
            return state.language.value !== settings("language").locale;
        case "permissions":
            return dirtyEntries().length > 0;
        case "triggers": {
            const tr = state.triggers;
            const filled = tr.creating && (tr.creating.pattern.trim() || tr.creating.replies.some(function (r) {
                return r.trim();
            }));
            return !!filled || !!(tr.editing && triggerEdited(tr.editing));
        }
        default:
            return false;
    }
}
