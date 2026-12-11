/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { usePlugin } from "@opencode/plugin/tui";
import { createMemo, For, Show } from "solid-js";
import type { Accessor } from "solid-js";
import {
  PROVIDER_LABELS,
  type ProviderID,
} from "../../lib/core/providers.ts";
import type { BudgetSnapshot } from "../../lib/core/budget-contract.ts";
import { summarizeProvider, getVisibleProviderIDs } from "../provider-summary.ts";
import { useZenBudgetData } from "../opencode-zen/budget-data.ts";

export function ProviderOverview(props: {
  snapshot: Accessor<BudgetSnapshot | null>;
  modelProvider: Accessor<ProviderID | null>;
}) {
  const context = usePlugin();
  const zen = useZenBudgetData(context);
  const zenModel = createMemo(() => ({
    loaded: zen.loaded(),
    accountAvailable: zen.accountAvailable(),
    error: zen.error(),
    budgets: zen.budgets(),
  }));
  const visibleProviderIDs = createMemo(() =>
    getVisibleProviderIDs(props.snapshot(), zenModel()),
  );
  const providerSummary = (providerID: ProviderID) =>
    summarizeProvider(providerID, props.snapshot(), zenModel());

  return (
    <box flexDirection="column" gap={1}>
      <Show
        when={visibleProviderIDs().length > 0}
        fallback={<text fg={context.theme.text.muted}>No configured providers · use /budget:setup</text>}
      >
        <For each={visibleProviderIDs()}>
          {providerID => {
            const isModelProvider = () => props.modelProvider() === providerID;
            const isPinnedProvider = () => props.snapshot()?.override === providerID;
            return (
              <box flexDirection="column">
                <text
                  attributes={TextAttributes.BOLD}
                  fg={isModelProvider() ? context.theme.text.feedback.success.base : context.theme.text.base}
                >
                  {PROVIDER_LABELS[providerID]}
                  {isModelProvider() ? " · MODEL" : ""}
                  {isPinnedProvider() ? " · PINNED" : ""}
                </text>
                <text fg={context.theme.text.muted}>{providerSummary(providerID)}</text>
              </box>
            );
          }}
        </For>
      </Show>
    </box>
  );
}
