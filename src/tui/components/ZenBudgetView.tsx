/** @jsxImportSource @opentui/solid */

import { usePlugin } from "@opencode/plugin/tui";
import { Show, type Accessor } from "solid-js";
import { ZenBudgets } from "./ZenBudgets.tsx";
import { useZenBudgetData } from "../opencode-zen/budget-data.ts";

/** Reads OpenCode's official workspace budget API while this view is mounted. */
export function ZenBudgetView() {
  const context = usePlugin();
  const { budgets, loaded, accountAvailable, error } = useZenBudgetData(context);

  return (
    <box flexDirection="column">
      <Show when={error()} fallback={<box height={0}></box>}>
        <text fg={context.theme.text.feedback.error.base}>
          {`Could not load OpenCode budgets: ${error()}`}
        </text>
      </Show>
      <Show when={!loaded() && !error()} fallback={<box height={0}></box>}>
        <text fg={context.theme.text.muted}>Loading OpenCode budgets…</text>
      </Show>
      <Show when={loaded() && !error()} fallback={<box height={0}></box>}>
        <Show
          when={accountAvailable() && budgets().length > 0}
          fallback={
            <text fg={context.theme.text.muted}>
              {accountAvailable()
                ? "No OpenCode budgets configured."
                : "OpenCode account budgets unavailable. Connect with /connect."}
            </text>
          }
        >
          {(value: Accessor<boolean>) =>
            value() && <ZenBudgets budgets={budgets()} theme={context.theme} />}
        </Show>
      </Show>
    </box>
  );
}
