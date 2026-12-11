/** @jsxImportSource @opentui/solid */

import type { Plugin } from "@opencode/plugin/tui";
import type { Accessor } from "solid-js";
import { BudgetMeterView } from "./components/BudgetMeterView.tsx";

export interface BudgetSidebarState {
  overrideRevision: Accessor<number>;
  overviewMode: Accessor<boolean>;
}

export function registerBudgetSidebar(
  context: Plugin.Context,
  state: BudgetSidebarState,
) {
  return context.ui.slot({
    append: "sidebar.content",
    render: input => (
      <BudgetMeterView
        sessionID={input.sessionID}
        overrideRevision={state.overrideRevision}
        overviewMode={state.overviewMode}
      />
    ),
  });
}
