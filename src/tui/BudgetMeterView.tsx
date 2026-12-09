/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { usePlugin } from "@opencode/plugin/tui";
import { createMemo, createRenderEffect, createSignal, For, onCleanup, Show } from "solid-js";
import type { Accessor } from "solid-js";
import {
  getProviderDescriptor,
  normalizeProviderID,
  PROVIDER_LABELS,
  type ProviderID,
} from "../lib/core/providers.ts";
import type { BudgetSnapshot, ServerProviderState } from "../lib/core/budget-contract.ts";
import { BudgetRpc } from "../rpc.ts";
import {
  renderGoQuota,
  renderZenBudgets,
  renderCopilotQuota,
} from "./renderers.tsx";
import { subscribeSnapshotUpdates } from "./event-subscriptions.ts";
import {
  getSelectedProviderID,
  getVisibleProviderIDs,
  summarizeProvider,
} from "./provider-summary.ts";
import { createSnapshotLoader } from "./snapshot-loader.ts";
import { useZenBudgetData } from "./zen-budget-data.ts";

const REFRESH_INTERVAL_MS = 15_000;

export function BudgetMeterView(props: {
  sessionID: string;
  overrideRevision?: Accessor<number>;
  overviewMode?: Accessor<boolean>;
}) {
  const context = usePlugin();
  const [snapshot, setSnapshot] = createSignal<BudgetSnapshot | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [refreshTick, setRefreshTick] = createSignal(0);
  const [connectionTick, setConnectionTick] = createSignal(0);
  const selectedModelProvider = createMemo(() =>
    normalizeProviderID(context.ui.model.current()?.providerID),
  );
  const location = context.location ?? context.data.location.default();
  const rpc = context.client.rpc(BudgetRpc);

  // Subscribe before fetching, then invalidate with a fresh snapshot whenever
  // the server changes. The host may deliver events for multiple locations.
  createRenderEffect(() => {
    connectionTick();
    const unsubscribe = subscribeSnapshotUpdates(
      callback => rpc.events.on("updated", callback),
      callback => context.data.on("server.connected", callback),
      location.directory,
      () => setRefreshTick(value => value + 1),
      () => setConnectionTick(value => value + 1),
    );
    onCleanup(unsubscribe);
  });

  // A session change is the only time the view blanks; background refreshes
  // replace the snapshot in place so the sidebar does not flash per poll.
  createRenderEffect(() => {
    const sessionID = props.sessionID;
    setSnapshot(null);
    setError(null);

    let initial = true;
    const loader = createSnapshotLoader({
      fetchSnapshot: async signal => {
        return await rpc.getSnapshot(
          { sessionID },
          { location, signal },
        ) as BudgetSnapshot;
      },
      isCurrent: result => result.sessionID === sessionID,
      onSnapshot: result => {
        setSnapshot(result);
        setError(null);
      },
      onError: setError,
      refreshIntervalMs: REFRESH_INTERVAL_MS,
    });

    // Later invalidations reload without clearing: stale data stays visible.
    createRenderEffect(() => {
      refreshTick();
      props.overrideRevision?.();
      if (initial) {
        initial = false;
        return;
      }
      loader.refresh();
    });

    onCleanup(() => loader.stop());
  });

  const selectedProviderID = createMemo<ProviderID | null>(() => {
    // A durable manual pin wins. Otherwise follow the current prompt model.
    return getSelectedProviderID(snapshot(), selectedModelProvider());
  });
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
        {props.overviewMode?.() ? "Overview · Ctrl+Alt+O current" : "Current · Ctrl+Alt+O overview"}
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
                        renderServerProviderState(provider(), context.theme)}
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

/** Reads OpenCode's official workspace budget API while this view is mounted. */
function ZenBudgetView() {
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
          {(value: Accessor<boolean>) => value() && renderZenBudgets(budgets(), context.theme)}
        </Show>
      </Show>
    </box>
  );
}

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

function providerUnavailableMessage(provider: ServerProviderState): string {
  const label = PROVIDER_LABELS[provider.providerID];
  if (provider.status === "loading") return `Loading ${label} quota…`;
  if (provider.status === "unconfigured") return `${label} is not configured.`;
  return provider.error ?? `${label} quota unavailable.`;
}

function renderServerProviderState(
  provider: ServerProviderState,
  theme: Parameters<typeof renderGoQuota>[1],
) {
  switch (provider.providerID) {
    case "opencode-go":
      return provider.data
        ? renderGoQuota(provider.data, theme)
        : <text fg={theme.text.muted}>{providerUnavailableMessage(provider)}</text>;
    case "copilot":
      return provider.data
        ? renderCopilotQuota(provider.data, theme)
        : <text fg={theme.text.muted}>{providerUnavailableMessage(provider)}</text>;
    default:
      return assertNever(provider);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled server provider state: ${String(value)}`);
}
