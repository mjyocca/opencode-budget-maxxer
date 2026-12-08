/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { usePlugin } from "@opencode/plugin/tui";
import { createMemo, createRenderEffect, createSignal, For, onCleanup, Show } from "solid-js";
import type { Accessor } from "solid-js";
import {
  getProviderDescriptor,
  normalizeProviderID,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  type ProviderID,
} from "../lib/core/providers.ts";
import type { BudgetSnapshot, ServerProviderState } from "../rpc.ts";
import { BudgetRpc } from "../rpc.ts";
import {
  renderGoQuota,
  renderZenBudgets,
  renderCopilotQuota,
  type ZenBudgetSummary,
} from "./renderers.tsx";
import { fetchZenLimitsWithNullRetry } from "./zen-budget-loader.ts";

const REFRESH_INTERVAL_MS = 15_000;
const ZEN_BUDGET_REFRESH_INTERVAL_MS = 60_000;
const ZEN_REFRESH_DEBOUNCE_MS = 5_000;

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
  let latestRevision = -1;

  // Subscribe before fetching, then invalidate with a fresh snapshot whenever
  // the server changes. The host may deliver events for multiple locations.
  createRenderEffect(() => {
    connectionTick();
    const unsubscribe = rpc.events.on("updated", event => {
      if (event.location.directory === location.directory) {
        setRefreshTick(value => value + 1);
      }
    });
    const unsubscribeConnected = context.data.on("server.connected", () => {
      setConnectionTick(value => value + 1);
      setRefreshTick(value => value + 1);
    });
    onCleanup(() => {
      unsubscribe();
      unsubscribeConnected();
    });
  });

  // A session change is the only time the view blanks; background refreshes
  // replace the snapshot in place so the sidebar does not flash per poll.
  createRenderEffect(() => {
    const sessionID = props.sessionID;
    latestRevision = -1;
    setSnapshot(null);
    setError(null);

    let disposed = false;
    let controller: AbortController | null = null;
    let inFlight = false;
    let queued = false;
    let initial = true;

    const load = async () => {
      if (disposed || inFlight) {
        queued = true;
        return;
      }
      inFlight = true;
      const active = new AbortController();
      controller = active;
      try {
        const result = await rpc.getSnapshot(
          { sessionID },
          { location, signal: active.signal },
        ) as BudgetSnapshot;
        if (!disposed && !active.signal.aborted &&
          result.sessionID === sessionID &&
          result.revision > latestRevision) {
          latestRevision = result.revision;
          setSnapshot(result);
          setError(null);
        }
      } catch (reason) {
        if (!disposed && !active.signal.aborted) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      } finally {
        inFlight = false;
        if (!disposed && queued) {
          queued = false;
          void load();
        }
      }
    };

    void load();

    // Later invalidations reload without clearing: stale data stays visible.
    createRenderEffect(() => {
      refreshTick();
      props.overrideRevision?.();
      if (initial) {
        initial = false;
        return;
      }
      void load();
    });

    const timer = setInterval(() => void load(), REFRESH_INTERVAL_MS);
    onCleanup(() => {
      disposed = true;
      controller?.abort();
      clearInterval(timer);
    });
  });

  const selectedProviderID = createMemo<ProviderID | null>(() => {
    const value = snapshot();
    if (!value) return null;
    // A durable manual pin wins. Otherwise follow the current prompt model.
    return value.override
      ? normalizeProviderID(value.override)
      : selectedModelProvider();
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
function useZenBudgetData() {
  const context = usePlugin();
  const location = context.location ?? context.data.location.default();
  const [budgets, setBudgets] = createSignal<ZenBudgetSummary[]>([]);
  const [loaded, setLoaded] = createSignal(false);
  const [accountAvailable, setAccountAvailable] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [refreshTick, setRefreshTick] = createSignal(0);
  const [connectionTick, setConnectionTick] = createSignal(0);
  let lastBudgetsJson = "";

  createRenderEffect(() => {
    connectionTick();
    let debounce: ReturnType<typeof setTimeout> | null = null;
    // Usage events stream in rapidly; coalesce them into one trailing refresh.
    const scheduleRefresh = () => {
      if (debounce) return;
      debounce = setTimeout(() => {
        debounce = null;
        setRefreshTick(value => value + 1);
      }, ZEN_REFRESH_DEBOUNCE_MS);
    };
    const unsubscribeConnected = context.data.on("server.connected", () => {
      setConnectionTick(value => value + 1);
      setRefreshTick(value => value + 1);
    });
    const unsubscribeUsage = context.data.on("session.usage.updated", event => {
      if (!event.location || event.location.directory === location.directory) {
        scheduleRefresh();
      }
    });
    onCleanup(() => {
      if (debounce) clearTimeout(debounce);
      unsubscribeConnected();
      unsubscribeUsage();
    });
  });

  createRenderEffect(() => {
    connectionTick();
    refreshTick();
    let disposed = false;
    let controller: AbortController | null = null;
    let inFlight = false;
    let queued = false;

    const load = async () => {
      if (disposed) return;
      if (inFlight) {
        queued = true;
        return;
      }
      inFlight = true;
      const active = new AbortController();
      controller = active;
      try {
        const info = await fetchZenLimitsWithNullRetry(
          signal => context.client.experimental.usage.limits(
            { location },
            { signal },
          ),
          active.signal,
        );
        if (disposed || active.signal.aborted) return;
        if (info === null) {
          setAccountAvailable(false);
          lastBudgetsJson = "[]";
          setBudgets(current => current.length === 0 ? current : []);
          setError(null);
          setLoaded(true);
          return;
        }

        setAccountAvailable(true);
        const seen = new Set<string>();
        const next: ZenBudgetSummary[] = [];
        for (const budget of info?.budgets ?? []) {
          if (seen.has(budget.id)) continue;
          seen.add(budget.id);
          next.push({
            id: budget.id,
            limit: budget.limit,
            spent: budget.spent,
            scope: budget.scope,
            per: budget.per,
            coverage: budget.coverage,
            shared: budget.shared,
            resetsAt: budget.resetsAt,
          });
        }
        const nextJson = JSON.stringify(next);
        if (nextJson !== lastBudgetsJson) {
          lastBudgetsJson = nextJson;
          setBudgets(next);
        }
        setError(null);
        setLoaded(true);
      } catch (reason) {
        if (!disposed && !active.signal.aborted) {
          setError(reason instanceof Error ? reason.message : String(reason));
          setLoaded(true);
        }
      } finally {
        inFlight = false;
        if (!disposed && queued) {
          queued = false;
          void load();
        }
      }
    };

    void load();
    const timer = setInterval(() => void load(), ZEN_BUDGET_REFRESH_INTERVAL_MS);
    onCleanup(() => {
      disposed = true;
      controller?.abort();
      clearInterval(timer);
    });
  });

  return { budgets, loaded, accountAvailable, error };
}

function ZenBudgetView() {
  const context = usePlugin();
  const { budgets, loaded, accountAvailable, error } = useZenBudgetData();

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
  const zen = useZenBudgetData();
  const visibleProviderIDs = createMemo(() =>
    PROVIDER_IDS.filter(providerID => {
      if (getProviderDescriptor(providerID).quotaKind === "workspace-budgets") {
        return !zen.loaded() || Boolean(zen.error()) || zen.accountAvailable();
      }

      if (getProviderDescriptor(providerID).source !== "server-poll") return true;
      const provider = props.snapshot()?.providers.find(item => item.providerID === providerID);
      return !provider || provider.status !== "unconfigured";
    }),
  );

  const zenSummary = () => {
    if (zen.error()) return "Could not load budgets";
    if (!zen.loaded()) return "Loading budgets…";
    if (!zen.accountAvailable()) return "Account unavailable · connect with /connect";
    const budgets = zen.budgets();
    if (budgets.length === 0) return "No budgets configured";
    const peak = Math.max(...budgets.map(budget =>
      budget.limit > 0
        ? Math.min(100, Math.max(0, Math.round((budget.spent / budget.limit) * 100)))
        : 0,
    ));
    return `${budgets.length} budget${budgets.length === 1 ? "" : "s"} · peak ${peak}% used`;
  };

  const providerSummary = (providerID: ProviderID) => {
    if (getProviderDescriptor(providerID).quotaKind === "workspace-budgets") {
      return zenSummary();
    }

    const provider = props.snapshot()?.providers.find(item => item.providerID === providerID);
    if (!provider) return "Quota data unavailable";
    if (!provider.data) {
      if (provider.status === "loading") return "Loading quota…";
      if (provider.status === "unconfigured") return "Not configured";
      return provider.error ?? "Quota unavailable";
    }

    const summary = summarizeServerProvider(provider);
    return provider.stale ? `${summary} · stale` : summary;
  };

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

function summarizeServerProvider(provider: ServerProviderState): string {
  switch (provider.providerID) {
    case "opencode-go": {
      const windows: string[] = [];
      if (provider.data?.rolling5h) {
        windows.push(
          `5h ${Math.round(Math.min(100, Math.max(0, provider.data.rolling5h.usagePercent)))}%`,
        );
      }
      if (provider.data?.weekly) {
        windows.push(
          `week ${Math.round(Math.min(100, Math.max(0, provider.data.weekly.usagePercent)))}%`,
        );
      }
      if (provider.data?.monthly) {
        windows.push(
          `month ${Math.round(Math.min(100, Math.max(0, provider.data.monthly.usagePercent)))}%`,
        );
      }
      return windows.length > 0 ? windows.join(" · ") : "No quota windows";
    }
    case "copilot":
      if (provider.data?.unlimited) return "Unlimited";
      if (provider.data?.premiumInteractions) {
        const remaining = Math.min(
          100,
          Math.max(0, provider.data.premiumInteractions.percent_remaining),
        );
        return `Premium ${Math.round(100 - remaining)}% used · ${provider.data.premiumInteractions.remaining} left`;
      }
      return "Premium quota unavailable";
    default:
      return assertNever(provider);
  }
}

function assertNever(value: never): never {
  throw new Error("Unhandled server provider state");
}
