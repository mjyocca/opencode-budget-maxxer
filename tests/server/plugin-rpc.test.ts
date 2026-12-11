import { afterEach, describe, expect, it, vi } from "vitest";
import type { Plugin } from "@opencode/plugin";
import server from "../../src/index.ts";
import { BudgetRpc } from "../../src/rpc.ts";

vi.mock("../../src/server/legacy-import.ts", () => ({
  readLegacyOverrides: () => null,
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

type RpcHandlers = {
  getSnapshot: (input: unknown, context: unknown) => Promise<unknown>;
  setOverride: (input: unknown, context: unknown) => Promise<unknown>;
  refresh: (input: unknown, context: unknown) => Promise<unknown>;
};

function pluginHarness(options?: {
  sessionLocation?: string;
  sessionLookupFails?: boolean;
  failOverrideWrite?: () => boolean;
}) {
  const stored = new Map<string, unknown>();
  const storage = {
    get: vi.fn(async (key: string) => stored.get(key)),
    set: vi.fn(async (key: string, value: unknown) => {
      if (key === "overrides:v1" && options?.failOverrideWrite?.()) {
        throw new Error("storage unavailable");
      }
      stored.set(key, value);
    }),
  };
  const rpcRegistration = {
    events: { emit: vi.fn().mockResolvedValue(undefined) },
    dispose: vi.fn().mockResolvedValue(undefined),
  };
  let handlers: RpcHandlers | undefined;
  const context = {
    location: { directory: "/workspace" },
    options: {},
    storage,
    integration: {
      connection: {
        active: vi.fn().mockResolvedValue(null),
        resolve: vi.fn(),
      },
    },
    session: {
      get: vi.fn(async ({ sessionID }: { sessionID: string }) => {
        if (options?.sessionLookupFails) throw new Error("session unavailable");
        return {
          id: sessionID,
          location: { directory: options?.sessionLocation ?? "/workspace" },
        };
      }),
    },
    rpc: {
      register: vi.fn(async (_contract: typeof BudgetRpc, registered: RpcHandlers) => {
        handlers = registered;
        return rpcRegistration;
      }),
    },
  } as unknown as Plugin.Context;

  return {
    context,
    handlers: () => {
      if (!handlers) throw new Error("RPC handlers were not registered");
      return handlers;
    },
    rpcRegistration,
    storage,
    start: () => server.setup(context),
  };
}

function rpcContext() {
  return {
    signal: new AbortController().signal,
    error: vi.fn((type: string, message: string, data: unknown) => ({
      type,
      message,
      data,
    })),
  };
}

describe("server RPC session and persistence boundaries", () => {
  it("rejects refresh requests for providers owned by the TUI", async () => {
    vi.stubEnv("OPENCODE_API_KEY", "");
    vi.stubEnv("GITHUB_TOKEN", "");
    vi.stubEnv("COPILOT_TOKEN", "");
    vi.stubEnv("COPILOT_GITHUB_TOKEN", "");
    const harness = pluginHarness();
    const cleanup = await harness.start();
    try {
      const context = rpcContext();
      const result = await harness.handlers().refresh(
        { providerID: "opencode" },
        context,
      );

      expect(result).toMatchObject({ type: "unsupported_provider" });
      expect(context.error).toHaveBeenCalledWith(
        "unsupported_provider",
        "Provider refresh is managed by the TUI",
        { providerID: "opencode" },
      );
    } finally {
      await cleanup?.();
    }
  });

  it("rejects snapshot and override access when the session is in another location", async () => {
    vi.stubEnv("OPENCODE_API_KEY", "");
    vi.stubEnv("GITHUB_TOKEN", "");
    vi.stubEnv("COPILOT_TOKEN", "");
    vi.stubEnv("COPILOT_GITHUB_TOKEN", "");
    const harness = pluginHarness({ sessionLocation: "/another-workspace" });
    const cleanup = await harness.start();
    try {
      const context = rpcContext();
      const snapshot = await harness.handlers().getSnapshot(
        { sessionID: "session-1" },
        context,
      );
      const setOverride = await harness.handlers().setOverride(
        { sessionID: "session-1", providerID: "opencode-go" },
        context,
      );

      expect(snapshot).toMatchObject({ type: "session_location_mismatch" });
      expect(setOverride).toMatchObject({ type: "session_location_mismatch" });
      expect(harness.storage.set).not.toHaveBeenCalledWith(
        "overrides:v1",
        expect.anything(),
      );
    } finally {
      await cleanup?.();
    }
  });

  it("fails closed when the session location cannot be verified", async () => {
    vi.stubEnv("OPENCODE_API_KEY", "");
    vi.stubEnv("GITHUB_TOKEN", "");
    vi.stubEnv("COPILOT_TOKEN", "");
    vi.stubEnv("COPILOT_GITHUB_TOKEN", "");
    const harness = pluginHarness({ sessionLookupFails: true });
    const cleanup = await harness.start();
    try {
      const context = rpcContext();
      const result = await harness.handlers().getSnapshot(
        { sessionID: "session-1" },
        context,
      );

      expect(result).toMatchObject({
        type: "session_unavailable",
        data: { sessionID: "session-1" },
      });
      expect(harness.storage.set).not.toHaveBeenCalledWith(
        "overrides:v1",
        expect.anything(),
      );
    } finally {
      await cleanup?.();
    }
  });

  it("returns a declared persistence error and leaves the override uncommitted", async () => {
    vi.stubEnv("OPENCODE_API_KEY", "");
    vi.stubEnv("GITHUB_TOKEN", "");
    vi.stubEnv("COPILOT_TOKEN", "");
    vi.stubEnv("COPILOT_GITHUB_TOKEN", "");
    const harness = pluginHarness({ failOverrideWrite: () => true });
    const cleanup = await harness.start();
    try {
      const context = rpcContext();
      const result = await harness.handlers().setOverride(
        { sessionID: "session-1", providerID: "copilot" },
        context,
      );

      expect(result).toMatchObject({
        type: "persistence_failed",
        data: { sessionID: "session-1" },
      });
      expect(context.error).toHaveBeenCalledWith(
        "persistence_failed",
        "Could not save provider selection",
        { sessionID: "session-1" },
      );
      expect(await harness.handlers().getSnapshot(
        { sessionID: "session-1" },
        rpcContext(),
      )).toMatchObject({ override: null });
    } finally {
      await cleanup?.();
    }
  });
});
