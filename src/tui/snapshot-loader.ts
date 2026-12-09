import type { BudgetSnapshot } from "../lib/core/budget-contract.ts";

export interface SnapshotLoaderOptions {
  fetchSnapshot: (signal: AbortSignal) => Promise<BudgetSnapshot>;
  onSnapshot: (snapshot: BudgetSnapshot) => void;
  onError: (error: string) => void;
  isCurrent?: (snapshot: BudgetSnapshot) => boolean;
  refreshIntervalMs?: number;
}

/**
 * Serializes snapshot refreshes and rejects responses that are stale by
 * revision. The owning view controls event subscriptions and calls stop when
 * its session/location owner is disposed.
 */
export function createSnapshotLoader(options: SnapshotLoaderOptions) {
  const refreshIntervalMs = options.refreshIntervalMs ?? 15_000;
  let latestRevision = -1;
  let disposed = false;
  let inFlight = false;
  let queued = false;
  let controller: AbortController | null = null;

  const refresh = () => {
    if (disposed) return;
    if (inFlight) {
      queued = true;
      return;
    }

    inFlight = true;
    const active = new AbortController();
    controller = active;
    void Promise.resolve()
      .then(() => options.fetchSnapshot(active.signal))
      .then(result => {
        if (
          disposed ||
          active.signal.aborted ||
          (options.isCurrent && !options.isCurrent(result)) ||
          result.revision <= latestRevision
        ) return;
        latestRevision = result.revision;
        options.onSnapshot(result);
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
