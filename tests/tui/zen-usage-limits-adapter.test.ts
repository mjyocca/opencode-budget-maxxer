import { describe, expect, it, vi } from "vitest";
import {
  zenUsageLimitsAdapter,
  type ZenUsageLimitsClient,
} from "../../src/tui/opencode-zen/usage-limits.ts";

describe("Zen usage-limits SDK adapter", () => {
  it("injects the SDK usage client and location into the common data adapter", async () => {
    const limits = vi.fn().mockResolvedValue({
      location: { directory: "/workspace" },
      data: { budgets: [] },
    });
    const client = { limits } satisfies ZenUsageLimitsClient;
    const location = { directory: "/workspace" };
    const signal = new AbortController().signal;

    await expect(zenUsageLimitsAdapter.fetch(client, { location, signal }))
      .resolves.toEqual({
        attempted: true,
        data: { budgets: [] },
        error: null,
      });

    expect(limits).toHaveBeenCalledWith({ location }, { signal });
  });
});
