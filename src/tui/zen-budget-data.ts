import type { Plugin as Tui } from "@opencode/plugin/tui";
import { createRenderEffect, createSignal, onCleanup } from "solid-js";
import type { ZenBudgetSummary } from "../providers/opencode-zen/budgets.ts";
import { subscribeZenBudgetEvents } from "./event-subscriptions.ts";
import { createZenBudgetLifecycle } from "./zen-budget-lifecycle.ts";
import { fetchZenLimitsWithNullRetry } from "./zen-budget-loader.ts";

const ZEN_BUDGET_REFRESH_INTERVAL_MS = 60_000;

/** Owns the TUI usage-limits subscription and polling lifecycle. */
export function useZenBudgetData(context: Tui.Context) {
  const location = context.location ?? context.data.location.default();
  const [budgets, setBudgets] = createSignal<ZenBudgetSummary[]>([]);
  const [loaded, setLoaded] = createSignal(false);
  const [accountAvailable, setAccountAvailable] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [refreshTick, setRefreshTick] = createSignal(0);
  const [connectionTick, setConnectionTick] = createSignal(0);

  createRenderEffect(() => {
    connectionTick();
    const unsubscribe = subscribeZenBudgetEvents(
      callback => context.data.on("server.connected", callback),
      callback => context.data.on("session.usage.updated", callback),
      location.directory,
      () => setRefreshTick(value => value + 1),
      () => {
        setConnectionTick(value => value + 1);
        setRefreshTick(value => value + 1);
      },
    );
    onCleanup(unsubscribe);
  });

  createRenderEffect(() => {
    connectionTick();
    refreshTick();
    const lifecycle = createZenBudgetLifecycle({
      fetchLimits: signal => fetchZenLimitsWithNullRetry(
        requestSignal => context.client.experimental.usage.limits(
          { location },
          { signal: requestSignal },
        ),
        signal,
      ),
      refreshIntervalMs: ZEN_BUDGET_REFRESH_INTERVAL_MS,
      onData: (available, next, changed) => {
        setAccountAvailable(available);
        if (changed) setBudgets(next);
        setError(null);
        setLoaded(true);
      },
      onError: message => {
        setError(message);
        setLoaded(true);
      },
    });
    onCleanup(() => lifecycle.stop());
  });

  return { budgets, loaded, accountAvailable, error };
}
