import { afterEach, describe, expect, it, vi } from "vitest";
import {
  subscribeSnapshotUpdates,
  subscribeZenBudgetEvents,
} from "../../src/tui/event-subscriptions.ts";

describe("TUI event subscriptions", () => {
  afterEach(() => vi.useRealTimers());

  it("filters RPC updates by location, invalidates on reconnect, and unsubscribes", () => {
    let updated: ((event: { location: { directory: string } }) => void) | undefined;
    let connected: (() => void) | undefined;
    const cleanup = vi.fn();
    const invalidate = vi.fn();
    const reconnect = vi.fn();
    const unsubscribe = subscribeSnapshotUpdates(
      callback => {
        updated = callback;
        return cleanup;
      },
      callback => {
        connected = callback;
        return cleanup;
      },
      "/project-a",
      invalidate,
      reconnect,
    );

    updated?.({ location: { directory: "/project-b" } });
    updated?.({ location: { directory: "/project-a" } });
    expect(invalidate).toHaveBeenCalledOnce();
    connected?.();
    expect(reconnect).toHaveBeenCalledOnce();
    expect(invalidate).toHaveBeenCalledTimes(2);
    unsubscribe();
    unsubscribe();
    expect(cleanup).toHaveBeenCalledTimes(2);
  });

  it("debounces matching usage events, allows locationless events, and cancels on cleanup", () => {
    vi.useFakeTimers();
    let usage!: (event: { location?: { directory: string } }) => void;
    let connected!: () => void;
    const unsubscribe = vi.fn();
    const refresh = vi.fn();
    const reconnect = vi.fn();
    const stop = subscribeZenBudgetEvents(
      callback => {
        connected = callback;
        return unsubscribe;
      },
      callback => {
        usage = callback;
        return unsubscribe;
      },
      "/project-a",
      refresh,
      reconnect,
      50,
    );

    usage({ location: { directory: "/project-b" } });
    usage({ location: { directory: "/project-a" } });
    usage({});
    vi.advanceTimersByTime(49);
    expect(refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledOnce();
    connected();
    expect(reconnect).toHaveBeenCalledOnce();

    usage({});
    stop();
    stop();
    vi.advanceTimersByTime(50);
    expect(refresh).toHaveBeenCalledOnce();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});
