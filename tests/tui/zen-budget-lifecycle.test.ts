import { afterEach, describe, expect, it, vi } from "vitest";
import type { ZenBudgetSummary } from "../../src/tui/renderers.tsx";
import {
  createZenBudgetLifecycle,
  normalizeZenBudgets,
} from "../../src/tui/zen-budget-lifecycle.ts";

const budget: ZenBudgetSummary = {
  id: "workspace",
  limit: 100,
  spent: 25,
  scope: "each",
  per: "set",
  coverage: "all",
  shared: false,
  resetsAt: 123,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(res => {
    resolve = res;
  });
  return { promise, resolve };
}

async function flushPromises() {
  for (let index = 0; index < 5; index++) await Promise.resolve();
}

describe("Zen budget lifecycle", () => {
  afterEach(() => vi.useRealTimers());

  it("normalizes duplicate workspace budgets and represents a missing account", () => {
    expect(normalizeZenBudgets({ budgets: [budget, budget] })).toEqual([budget]);
    expect(normalizeZenBudgets(null)).toEqual([]);
  });

  it("queues refreshes, suppresses unchanged budgets, and stops its timer", async () => {
    vi.useFakeTimers();
    const first = deferred<{ budgets: ZenBudgetSummary[] } | null>();
    const second = deferred<{ budgets: ZenBudgetSummary[] } | null>();
    const fetchLimits = vi.fn()
      .mockReturnValueOnce(first.promise)
      .mockReturnValueOnce(second.promise);
    const onData = vi.fn();
    const lifecycle = createZenBudgetLifecycle({
      fetchLimits,
      onData,
      onError: vi.fn(),
      refreshIntervalMs: 1_000,
    });

    await flushPromises();
    lifecycle.refresh();
    first.resolve({ budgets: [budget] });
    await flushPromises();
    expect(fetchLimits).toHaveBeenCalledTimes(2);
    second.resolve({ budgets: [budget] });
    await flushPromises();

    expect(onData).toHaveBeenNthCalledWith(1, true, [budget], true);
    expect(onData).toHaveBeenNthCalledWith(2, true, [budget], false);
    lifecycle.stop();
    lifecycle.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts pending work on stop and suppresses late results", async () => {
    vi.useFakeTimers();
    const pending = deferred<{ budgets: ZenBudgetSummary[] } | null>();
    const onData = vi.fn();
    let signal: AbortSignal | undefined;
    const lifecycle = createZenBudgetLifecycle({
      fetchLimits: active => {
        signal = active;
        return pending.promise;
      },
      onData,
      onError: vi.fn(),
    });

    await flushPromises();
    lifecycle.stop();
    expect(signal?.aborted).toBe(true);
    pending.resolve({ budgets: [budget] });
    await flushPromises();
    expect(onData).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
