import { describe, expect, it, vi } from "vitest";
import { createQuotaService } from "../../src/server/quota-service.ts";
import { succeeded, failed } from "../../src/lib/provider/result-helpers.ts";
import type { GoRateLimit } from "../../src/providers/opencode-go/go.types.ts";

const goUsage: GoRateLimit = {
  rolling5h: { usagePercent: 10, resetInSec: 3600, limited: false },
  weekly: null,
  monthly: null,
};

function serviceWith(fetch: () => Promise<ReturnType<typeof succeeded<GoRateLimit>> | ReturnType<typeof failed>>) {
  const storage = {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
  };
  const fetcher = vi.fn(fetch);
  const service = createQuotaService({
    storage: storage as never,
    credentials: {
      goApiKey: vi.fn().mockResolvedValue("go-key"),
      copilot: vi.fn().mockResolvedValue(null),
    },
    fetchers: {
      "opencode-go": fetcher as never,
      copilot: vi.fn().mockResolvedValue({ attempted: false, data: null, error: null }),
    },
    legacyImport: () => null,
    pollIntervalMs: 60_000,
  });
  return { service, fetcher };
}

async function waitForFetch(fetcher: ReturnType<typeof vi.fn>, count: number) {
  for (let attempt = 0; attempt < 20 && fetcher.mock.calls.length < count; attempt++) {
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  expect(fetcher).toHaveBeenCalledTimes(count);
  // Let the service's awaited result/finally handlers settle as well.
  await new Promise(resolve => setTimeout(resolve, 0));
}

async function waitForStartup(service: ReturnType<typeof createQuotaService>) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const providers = service.getSnapshot("wait").providers;
    if (providers.every(provider => provider.status !== "loading")) break;
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe("quota service change notifications", () => {
  it("does not emit for identical poll data, but emits when provider data changes", async () => {
    let next = goUsage;
    const { service, fetcher } = serviceWith(async () => succeeded(next));
    const listener = vi.fn();
    service.subscribe(listener);
    try {
      await service.start();
      await waitForFetch(fetcher, 1);
      await waitForStartup(service);
      listener.mockClear();
      await service.refresh("opencode-go");
      expect(listener).not.toHaveBeenCalled();

      next = {
        ...goUsage,
        rolling5h: { usagePercent: 25, resetInSec: 3000, limited: false },
      };
      await service.refresh("opencode-go");
      expect(listener).toHaveBeenCalledOnce();
    } finally {
      await service.dispose();
    }
  });

  it("emits only once for repeated identical fetch errors", async () => {
    const { service, fetcher } = serviceWith(async () => failed("upstream unavailable"));
    const listener = vi.fn();
    service.subscribe(listener);
    try {
      await service.start();
      await waitForFetch(fetcher, 1);
      await waitForStartup(service);
      listener.mockClear();
      await service.refresh("opencode-go");
      expect(listener).not.toHaveBeenCalled();
    } finally {
      await service.dispose();
    }
  });

  it("emits when the per-session override changes", async () => {
    const { service } = serviceWith(async () => succeeded(goUsage));
    const listener = vi.fn();
    service.subscribe(listener);
    try {
      await service.start();
      await waitForStartup(service);
      listener.mockClear();
      const result = await service.setOverride("session-1", "opencode-go");
      expect(result.override).toBe("opencode-go");
      expect(service.getSnapshot("session-1").override).toBe("opencode-go");
      expect(listener).toHaveBeenCalledOnce();
    } finally {
      await service.dispose();
    }
  });
});
