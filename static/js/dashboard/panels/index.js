/* Section name -> panel. */

import { channelPanel } from "./channels.js";
import { honeypotPanel } from "./honeypot.js";
import { languagePanel } from "./language.js";
import { levelsPanel } from "./levels/index.js";
import { logsPanel } from "./logs.js";
import { permissionsPanel } from "./permissions/index.js";
import { personalizationPanel } from "./personalization.js";
import { stickyRolesPanel } from "./sticky-roles.js";
import { triggersPanel } from "./triggers.js";
import { voicePanel } from "./voice.js";

export const PANELS = {
    permissions: permissionsPanel,
    birthdays: function () {
        return channelPanel("birthdays");
    },
    logs: logsPanel,
    voice: voicePanel,
    honeypot: honeypotPanel,
    sticky_roles: stickyRolesPanel,
    levels: levelsPanel,
    personalization: personalizationPanel,
    triggers: triggersPanel,
    language: languagePanel
};
