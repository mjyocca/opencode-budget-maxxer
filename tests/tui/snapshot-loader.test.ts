import { afterEach, describe, expect, it, vi } from "vitest";
import type { BudgetSnapshot } from "../../src/rpc.ts";
import { createSnapshotLoader } from "../../src/tui/snapshot-loader.ts";

function snapshot(revision: number, sessionID = "session-1"): BudgetSnapshot {
  return { revision, sessionID, override: null, providers: [] };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function flushPromises() {
  for (let index = 0; index < 5; index++) await Promise.resolve();
}

describe("snapshot loader lifecycle", () => {
  afterEach(() => vi.useRealTimers());

  it("serializes invalidations and ignores snapshots with stale revisions", async () => {
    vi.useFakeTimers();
    const requests = [deferred<BudgetSnapshot>(), deferred<BudgetSnapshot>()];
    const fetchSnapshot = vi.fn()
      .mockImplementationOnce(() => requests[0]!.promise)
      .mockImplementationOnce(() => requests[1]!.promise);
    const onSnapshot = vi.fn();
    const loader = createSnapshotLoader({
      fetchSnapshot,
      onSnapshot,
      onError: vi.fn(),
      refreshIntervalMs: 1_000,
    });

    await flushPromises();
    expect(fetchSnapshot).toHaveBeenCalledOnce();
    loader.refresh();
    loader.refresh();
    requests[0]!.resolve(snapshot(4));
    await flushPromises();
    expect(fetchSnapshot).toHaveBeenCalledTimes(2);

    requests[1]!.resolve(snapshot(3));
    await flushPromises();
    expect(onSnapshot).toHaveBeenCalledExactlyOnceWith(snapshot(4));
    loader.stop();
    loader.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores another session and late results after cancellation", async () => {
    vi.useFakeTimers();
    const first = deferred<BudgetSnapshot>();
    const pending = deferred<BudgetSnapshot>();
    let calls = 0;
    let signal: AbortSignal | undefined;
    const onSnapshot = vi.fn();
    const loader = createSnapshotLoader({
      fetchSnapshot: active => {
        signal = active;
        calls++;
        return calls === 1 ? first.promise : pending.promise;
      },
      isCurrent: result => result.sessionID === "session-1",
      onSnapshot,
      onError: vi.fn(),
    });

    await flushPromises();
    first.resolve(snapshot(1, "other-session"));
    await flushPromises();
    expect(onSnapshot).not.toHaveBeenCalled();

    loader.refresh();
    await flushPromises();
    loader.stop();
    loader.stop();
    expect(signal?.aborted).toBe(true);
    pending.resolve(snapshot(2));
    await flushPromises();
    expect(onSnapshot).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("reports active request failures without throwing from refresh", async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const loader = createSnapshotLoader({
      fetchSnapshot: async () => {
        throw new Error("offline");
      },
      onSnapshot: vi.fn(),
      onError,
    });

    await flushPromises();
    expect(onError).toHaveBeenCalledWith("offline");
    loader.stop();
  });
});
