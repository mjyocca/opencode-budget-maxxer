import { describe, expect, it, vi } from "vitest";
import { fetchZenLimitsWithNullRetry } from "../../src/tui/opencode-zen/budget-loader.ts";

describe("Zen budget loading", () => {
  it("retries a transient null response and returns the later budget data", async () => {
    const info = { budgets: [{ id: "budget-1" }] };
    const fetchLimits = vi.fn()
      .mockResolvedValueOnce({ data: null })
      .mockResolvedValueOnce({ data: info });
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(fetchZenLimitsWithNullRetry(
      fetchLimits,
      new AbortController().signal,
      { wait },
    )).resolves.toBe(info);

    expect(fetchLimits).toHaveBeenCalledTimes(2);
    expect(wait).toHaveBeenCalledOnce();
    expect(wait).toHaveBeenCalledWith(300, expect.any(AbortSignal));
  });

  it("stops after the configured bounded null retries", async () => {
    const fetchLimits = vi.fn().mockResolvedValue({ data: null });
    const wait = vi.fn().mockResolvedValue(undefined);

    await expect(fetchZenLimitsWithNullRetry(
      fetchLimits,
      new AbortController().signal,
      { retryDelaysMs: [5, 10], wait },
    )).resolves.toBeNull();

    expect(fetchLimits).toHaveBeenCalledTimes(3);
    expect(wait).toHaveBeenCalledTimes(2);
  });

  it("does not retry after the request is aborted", async () => {
    const controller = new AbortController();
    const fetchLimits = vi.fn().mockResolvedValue({ data: null });
    const wait = vi.fn().mockImplementation(async () => {
      controller.abort();
    });

    await expect(fetchZenLimitsWithNullRetry(
      fetchLimits,
      controller.signal,
      { wait },
    )).rejects.toThrow();
    expect(fetchLimits).toHaveBeenCalledOnce();
  });
});
