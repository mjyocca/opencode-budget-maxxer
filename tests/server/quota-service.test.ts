import { describe, expect, it, vi } from "vitest";
import {
  createQuotaService,
  OverridePersistenceError,
} from "../../src/server/quota-service.ts";
import type { ProviderFetchOptions } from "../../src/lib/core/provider-adapter.ts";
import { failed, notAttempted, succeeded } from "../../src/lib/core/provider-result.ts";
import type { ProviderResult } from "../../src/lib/core/provider-result.ts";
import type { JsonKeyValueStorage, JsonValue } from "../../src/lib/core/storage.ts";
import type { CopilotUsage } from "../../src/providers/copilot/copilot.types.ts";
import type { GoRateLimit } from "../../src/providers/opencode-go/go.types.ts";
import type { ServerProviderAdapterMap } from "../../src/server/provider-adapters.ts";

const goUsage: GoRateLimit = {
  rolling5h: { usagePercent: 10, resetInSec: 3600, limited: false },
  weekly: null,
  monthly: null,
};

function createStorageMock() {
  return {
    get: vi.fn(async (_key: string): Promise<JsonValue | undefined> => undefined),
    set: vi.fn(async (_key: string, _value: JsonValue): Promise<void> => {}),
  } satisfies JsonKeyValueStorage;
}

type StorageMock = ReturnType<typeof createStorageMock>;

function serviceWith(
  fetch: (
    credential: string,
    options: ProviderFetchOptions,
  ) => Promise<ProviderResult<GoRateLimit>>,
  storage: StorageMock = createStorageMock(),
  legacyImport: () => {
    imported: Record<string, "opencode-go" | "opencode" | "copilot">;
    skipped: number;
  } | null = () => null,
) {
  const fetcher = vi.fn(fetch);
  const credentialResolvers = {
    "opencode-go": vi.fn().mockResolvedValue("go-key"),
    copilot: vi.fn().mockResolvedValue(null),
  };
  const adapters = {
    "opencode-go": {
      resolveCredential: resolvers => resolvers["opencode-go"](),
      fetch: fetcher,
    },
    copilot: {
      resolveCredential: resolvers => resolvers.copilot(),
      fetch: vi.fn(async () => notAttempted<CopilotUsage>()),
    },
  } satisfies ServerProviderAdapterMap;
  const service = createQuotaService({
    storage,
    credentialResolvers,
    adapters,
    legacyImport,
    pollIntervalMs: 60_000,
  });
  return { service, fetcher, storage, credentialResolvers };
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
  it("uses injected provider adapters and their credential resolvers", async () => {
    const { service, fetcher, credentialResolvers } = serviceWith(async () => succeeded(goUsage));
    try {
      await service.start();
      await waitForFetch(fetcher, 1);
      await waitForStartup(service);

      expect(credentialResolvers["opencode-go"]).toHaveBeenCalledOnce();
      expect(credentialResolvers.copilot).toHaveBeenCalledOnce();
      expect(fetcher).toHaveBeenCalledOnce();
    } finally {
      await service.dispose();
    }
  });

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
    const { service, fetcher } = serviceWith(async () => failed<GoRateLimit>("upstream unavailable"));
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

  it("does not commit or notify when durable override storage fails", async () => {
    const { service, storage } = serviceWith(async () => succeeded(goUsage));
    try {
      await service.start();
      await waitForStartup(service);
      await service.setOverride("session-1", "copilot");
      const before = service.getSnapshot("session-1");
      const listener = vi.fn();
      service.subscribe(listener);
      storage.set.mockImplementation(async (key: string) => {
        if (key === "overrides:v1") throw new Error("storage unavailable");
      });

      await expect(service.setOverride("session-1", "opencode-go"))
        .rejects.toBeInstanceOf(OverridePersistenceError);
      expect(service.getSnapshot("session-1")).toMatchObject({
        revision: before.revision,
        override: "copilot",
      });
      expect(listener).not.toHaveBeenCalled();
    } finally {
      await service.dispose();
    }
  });

  it("does not write or advance the revision for an identical override", async () => {
    const { service, storage } = serviceWith(async () => succeeded(goUsage));
    try {
      await service.start();
      await waitForStartup(service);
      await service.setOverride("session-1", "copilot");
      const before = service.getSnapshot("session-1");
      storage.set.mockClear();
      const listener = vi.fn();
      service.subscribe(listener);

      const result = await service.setOverride("session-1", "copilot");

      expect(storage.set).not.toHaveBeenCalled();
      expect(result).toEqual({ revision: before.revision, override: "copilot" });
      expect(listener).not.toHaveBeenCalled();
    } finally {
      await service.dispose();
    }
  });

  it("serializes concurrent override writes and continues after a failed write", async () => {
    const { service, storage } = serviceWith(async () => succeeded(goUsage));
    try {
      await service.start();
      await waitForStartup(service);
      let overrideWrites = 0;
      const persisted: unknown[] = [];
      storage.set.mockImplementation(async (key: string, value: unknown) => {
        if (key !== "overrides:v1") return;
        overrideWrites += 1;
        persisted.push(value);
        if (overrideWrites === 1) throw new Error("storage unavailable");
      });

      const failedWrite = service.setOverride("session-1", "copilot");
      const successfulWrite = service.setOverride("session-1", "opencode-go");
      await expect(failedWrite).rejects.toBeInstanceOf(OverridePersistenceError);
      await expect(successfulWrite).resolves.toMatchObject({ override: "opencode-go" });

      expect(persisted).toEqual([
        { "session-1": "copilot" },
        { "session-1": "opencode-go" },
      ]);
      expect(service.getSnapshot("session-1").override).toBe("opencode-go");
    } finally {
      await service.dispose();
    }
  });

  it("rejects invalid provider IDs without writing or changing the override", async () => {
    const { service, storage } = serviceWith(async () => succeeded(goUsage));
    try {
      await service.start();
      await waitForStartup(service);
      const before = service.getSnapshot("session-1");
      storage.set.mockClear();

      await expect(service.setOverride("session-1", "not-a-provider"))
        .rejects.toThrow("Unknown provider");

      expect(storage.set).not.toHaveBeenCalled();
      expect(service.getSnapshot("session-1")).toMatchObject({
        revision: before.revision,
        override: null,
      });
    } finally {
      await service.dispose();
    }
  });

  it("restores a durably saved override after a service restart", async () => {
    const durable = new Map<string, JsonValue>();
    const storage = createStorageMock();
    storage.get.mockImplementation(async (key: string) => durable.get(key));
    storage.set.mockImplementation(async (key: string, value: JsonValue) => {
      durable.set(key, value);
    });
    const first = serviceWith(async () => succeeded(goUsage), storage);
    const second = serviceWith(async () => succeeded(goUsage), storage);
    try {
      await first.service.start();
      await waitForStartup(first.service);
      await first.service.setOverride("session-1", "copilot");
      await first.service.dispose();

      await second.service.start();
      await waitForStartup(second.service);
      expect(second.service.getSnapshot("session-1").override).toBe("copilot");
    } finally {
      await first.service.dispose();
      await second.service.dispose();
    }
  });

  it("does not mark legacy overrides imported until they are durably saved", async () => {
    const storage = createStorageMock();
    storage.set.mockImplementation(async (key: string) => {
      if (key === "overrides:v1") throw new Error("storage unavailable");
    });
    const { service } = serviceWith(
      async () => succeeded(goUsage),
      storage,
      () => ({ imported: { "legacy-session": "copilot" }, skipped: 0 }),
    );

    try {
      await expect(service.start()).rejects.toThrow("storage unavailable");
      expect(storage.set).toHaveBeenCalledWith(
        "overrides:v1",
        { "legacy-session": "copilot" },
      );
      expect(storage.set).not.toHaveBeenCalledWith(
        "legacy-import:v1",
        expect.anything(),
      );
    } finally {
      await service.dispose();
    }
  });
});
