import type { ZenBudgetSummary } from "./renderers.tsx";

export interface ZenLimitsInfo {
  budgets?: readonly ZenBudgetSummary[];
}

export interface ZenBudgetLifecycleOptions {
  fetchLimits: (signal: AbortSignal) => Promise<ZenLimitsInfo | null>;
  onData: (accountAvailable: boolean, budgets: ZenBudgetSummary[], changed: boolean) => void;
  onError: (error: string) => void;
  refreshIntervalMs?: number;
}

export function normalizeZenBudgets(info: ZenLimitsInfo | null): ZenBudgetSummary[] {
  if (info === null) return [];
  const seen = new Set<string>();
  const result: ZenBudgetSummary[] = [];
  for (const budget of info.budgets ?? []) {
    if (seen.has(budget.id)) continue;
    seen.add(budget.id);
    result.push({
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
  return result;
}

/**
 * Owns Zen limits polling, serial refreshes, retry cancellation, and unchanged
 * payload suppression. The caller owns the source subscriptions.
 */
export function createZenBudgetLifecycle(options: ZenBudgetLifecycleOptions) {
  const refreshIntervalMs = options.refreshIntervalMs ?? 60_000;
  let disposed = false;
  let inFlight = false;
  let queued = false;
  let controller: AbortController | null = null;
  let lastBudgetsJson = "";

  const refresh = () => {
    if (disposed) return;
    if (inFlight) {
      queued = true;
      return;
    }

    inFlight = true;
    const active = new AbortController();
    controller = active;
    void options.fetchLimits(active.signal)
      .then(info => {
        if (disposed || active.signal.aborted) return;
        const budgets = normalizeZenBudgets(info);
        const budgetsJson = JSON.stringify(budgets);
        const changed = budgetsJson !== lastBudgetsJson;
        if (changed) lastBudgetsJson = budgetsJson;
        options.onData(info !== null, budgets, changed);
      })
      .catch(reason => {
        if (!disposed && !active.signal.aborted) {
          options.onError(reason instanceof Error ? reason.message : String(reason));
        }
      })
      .finally(() => {
        inFlight = false;
        if (controller === active) controller = null;
        if (!disposed && queued) {
          queued = false;
          refresh();
        }
      });
  };

  const timer = setInterval(refresh, refreshIntervalMs);
  refresh();

  return {
    refresh,
    stop() {
      if (disposed) return;
      disposed = true;
      queued = false;
      controller?.abort();
      clearInterval(timer);
    },
  };
}
