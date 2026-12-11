/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { usePlugin } from "@opencode/plugin/tui";
import { createMemo, Show } from "solid-js";
import type { Accessor } from "solid-js";
import {
  getProviderDescriptor,
  normalizeProviderID,
  PROVIDER_LABELS,
  type ProviderID,
} from "../../lib/core/providers.ts";
import type { ServerProviderState } from "../../lib/core/budget-contract.ts";
import { getSelectedProviderID } from "../provider-summary.ts";
import { useBudgetSnapshot } from "../use-budget-snapshot.ts";
import { ProviderOverview } from "./ProviderOverview.tsx";
import { ServerProviderQuota } from "./ServerProviderQuota.tsx";
import { ZenBudgetView } from "./ZenBudgetView.tsx";

export function BudgetMeterView(props: {
  sessionID: string;
  overrideRevision?: Accessor<number>;
  overviewMode?: Accessor<boolean>;
}) {
  const context = usePlugin();
  const { snapshot, error } = useBudgetSnapshot(
    context,
    () => props.sessionID,
    props.overrideRevision,
  );
  const selectedModelProvider = createMemo(() =>
    normalizeProviderID(context.ui.model.current()?.providerID),
  );
  const selectedProviderID = createMemo<ProviderID | null>(() =>
    getSelectedProviderID(snapshot(), selectedModelProvider()),
  );
  const selectedProvider = createMemo<ServerProviderState | undefined>(() => {
    const providerID = selectedProviderID();
    return providerID
      ? snapshot()?.providers.find(provider => provider.providerID === providerID)
      : undefined;
  });

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.BOLD} fg={context.theme.text.base}>
        Budget Maxxer
      </text>
      <text attributes={TextAttributes.DIM} fg={context.theme.text.muted}>
        {props.overviewMode?.()
          ? "Overview · Ctrl+Alt+O / Ctrl+Shift+O current"
          : "Current · Ctrl+Alt+O / Ctrl+Shift+O overview"}
      </text>
      <box flexDirection="column" marginTop={1}>
        <Show when={error() && !snapshot()} fallback={<box height={0}></box>}>
          <text fg={context.theme.text.feedback.error.base}>{`Quota request failed: ${error()}`}</text>
        </Show>
        <Show when={!snapshot() && !error()} fallback={<box height={0}></box>}>
          <text fg={context.theme.text.muted}>Loading quota data…</text>
        </Show>
        <Show when={snapshot()} fallback={<box height={0}></box>}>
          <Show when={props.overviewMode?.()} fallback={
            <Show
              keyed
              when={selectedProviderID()}
              fallback={<text fg={context.theme.text.muted}>Select a supported model or use /budget:show.</text>}
            >
              {(providerID: ProviderID) => (
                getProviderDescriptor(providerID).quotaKind === "workspace-budgets"
                  ? <ZenBudgetView />
                  : (
                    <Show when={selectedProvider()} fallback={
                      <text fg={context.theme.text.muted}>
                        {`${PROVIDER_LABELS[providerID]} quota is not available yet.`}
                      </text>
                    }>
                      {(provider: Accessor<ServerProviderState>) =>
                        <ServerProviderQuota provider={provider()} theme={context.theme} />}
                    </Show>
                  )
              )}
            </Show>
          }>
            <ProviderOverview snapshot={snapshot} modelProvider={selectedModelProvider} />
          </Show>
        </Show>
      </box>
    </box>
  );
}
