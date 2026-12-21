/* Panel: levels (tabs). */

import { render } from "../../app/shell.js";
import { h } from "../../core/dom.js";
import { t } from "../../core/i18n.js";
import { levelsCardBody } from "./card.js";
import { levelsMembersBody } from "./members.js";
import { LEVEL_TABS } from "./model.js";
import { levelsRewardsBody } from "./rewards.js";
import { levelsSettingsBody } from "./settings.js";
import { settings, state } from "../../state.js";
import { frame } from "../../ui/frame.js";

/* the panel */

export function levelsPanel() {
    const saved = settings("levels");
    const lv = state.levels;
    const part = lv.tab === "card" ? levelsCardBody() : lv.tab === "rewards" ? levelsRewardsBody() : lv.tab === "members" ? levelsMembersBody() : levelsSettingsBody();

    const tabs = h(
        "div",
        { class: "subtabs", role: "tablist" },
        LEVEL_TABS.map(function (name) {
            return h(
                "button",
                {
                    class: "subtab",
                    type: "button",
                    role: "tab",
                    id: "levels-tab-" + name,
                    "aria-selected": name === lv.tab ? "true" : "false",
                    onclick: function () {
                        if (lv.tab !== name) {
                            lv.tab = name;
                            render("levels-tab-" + name);
                        }
                    }
                },
                t("levels.tab_" + name)
            );
        })
    );

    return frame("levels", {
        status: { on: !!saved.enabled, text: saved.enabled ? t("common.status_on") : t("common.status_off") },
        body: [tabs, part.body],
        foot: part.foot || null
    });
}
