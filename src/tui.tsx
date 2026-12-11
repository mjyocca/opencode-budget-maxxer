import { Plugin } from "@opencode/plugin/tui";
import { createSignal } from "solid-js";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import { registerBudgetCommands } from "./tui/commands.ts";
import { registerBudgetSidebar } from "./tui/sidebar.tsx";

export default Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    const [overrideRevision, setOverrideRevision] = createSignal(0);
    const [overviewMode, setOverviewMode] = createSignal(false);

    registerBudgetCommands(context, {
      onOverrideChanged: () => setOverrideRevision(value => value + 1),
      toggleOverview: () => setOverviewMode(value => !value),
    });

    return registerBudgetSidebar(context, {
      overrideRevision,
      overviewMode,
    });
  },
});
