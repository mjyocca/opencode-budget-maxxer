import { afterEach, describe, expect, it, vi } from "vitest";
import {
  failed,
  notAttempted,
  succeeded,
  type ProviderResult,
} from "../../src/lib/core/provider-result.ts";
import type {
  ZenBudgetSummary,
  ZenUsageLimits,
} from "../../src/providers/opencode-zen/budgets.ts";
import { createZenBudgetLifecycle } from "../../src/tui/opencode-zen/budget-lifecycle.ts";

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

  it("queues refreshes, suppresses unchanged budgets, and stops its timer", async () => {
    vi.useFakeTimers();
    const first = deferred<ProviderResult<ZenUsageLimits>>();
    const second = deferred<ProviderResult<ZenUsageLimits>>();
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
    first.resolve(succeeded({ budgets: [budget] }));
    await flushPromises();
    expect(fetchLimits).toHaveBeenCalledTimes(2);
    second.resolve(succeeded({ budgets: [budget] }));
    await flushPromises();

    expect(onData).toHaveBeenNthCalledWith(1, true, [budget], true);
    expect(onData).toHaveBeenNthCalledWith(2, true, [budget], false);
    lifecycle.stop();
    lifecycle.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("aborts pending work on stop and suppresses late results", async () => {
    vi.useFakeTimers();
    const pending = deferred<ProviderResult<ZenUsageLimits>>();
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
    pending.resolve(succeeded({ budgets: [budget] }));
    await flushPromises();
    expect(onData).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("distinguishes an unavailable account from a fetch failure", async () => {
    vi.useFakeTimers();
    const onData = vi.fn();
    const onError = vi.fn();
    const lifecycle = createZenBudgetLifecycle({
      fetchLimits: vi.fn().mockResolvedValue(notAttempted<ZenUsageLimits>()),
      onData,
      onError,
      refreshIntervalMs: 1_000,
    });

    await flushPromises();
    expect(onData).toHaveBeenCalledWith(false, [], true);
    expect(onError).not.toHaveBeenCalled();
    lifecycle.stop();

    const failedLifecycle = createZenBudgetLifecycle({
      fetchLimits: vi.fn().mockResolvedValue(failed<ZenUsageLimits>("SDK failure")),
      onData,
      onError,
      refreshIntervalMs: 1_000,
    });
    await flushPromises();
    expect(onError).toHaveBeenCalledWith("SDK failure");
    failedLifecycle.stop();
  });
});
