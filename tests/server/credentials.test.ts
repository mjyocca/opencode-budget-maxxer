import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCredentialResolvers } from "../../src/server/credentials.ts";

describe("server credential resolvers", () => {
  const envNames = [
    "OPENCODE_API_KEY",
    "GITHUB_TOKEN",
    "COPILOT_TOKEN",
    "COPILOT_GITHUB_TOKEN",
  ] as const;
  let originalEnv: Map<string, string | undefined>;

  beforeEach(() => {
    originalEnv = new Map(envNames.map(name => [name, process.env[name]]));
    for (const name of envNames) delete process.env[name];
  });

  afterEach(() => {
    for (const name of envNames) {
      const value = originalEnv.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    vi.restoreAllMocks();
  });

  it("uses the active OpenCode OAuth access token for Go", async () => {
    delete process.env.OPENCODE_API_KEY;
    const resolve = vi.fn().mockResolvedValue({
      access: "oauth-access-token",
      refresh: "refresh-token",
      expires: Date.now() + 60_000,
    });
    const active = vi.fn().mockResolvedValue({ id: "connection" });
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active,
          resolve,
        },
      },
    } as never);

    await expect(resolvers["opencode-go"]()).resolves.toBe("oauth-access-token");
    expect(active).toHaveBeenCalledWith("opencode");
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("falls back to OPENCODE_API_KEY when the OpenCode connection is unavailable", async () => {
    process.env.OPENCODE_API_KEY = "explicit-key";
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue(undefined),
          resolve: vi.fn(),
        },
      },
    } as never);

    await expect(resolvers["opencode-go"]()).resolves.toBe("explicit-key");
  });

  it("ignores expired OAuth credentials and falls back to the environment", async () => {
    process.env.OPENCODE_API_KEY = "fallback-key";
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue({ id: "connection" }),
          resolve: vi.fn().mockResolvedValue({
            access: "expired-token",
            expires: Date.now() - 1,
          }),
        },
      },
    } as never);

    await expect(resolvers["opencode-go"]()).resolves.toBe("fallback-key");
  });

  it("continues to use the verified GitHub integration before environment tokens", async () => {
    const active = vi.fn().mockResolvedValue({ id: "connection" });
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active,
          resolve: vi.fn().mockResolvedValue({
            access: "github-access-token",
            expires: Date.now() + 60_000,
          }),
        },
      },
    } as never);

    await expect(resolvers.copilot()).resolves.toBe("github-access-token");
    expect(active).toHaveBeenCalledWith("github-copilot");
  });

  it.each([
    ["GITHUB_TOKEN", "generic-token"],
    ["COPILOT_TOKEN", "selected-token"],
    ["COPILOT_GITHUB_TOKEN", "legacy-token"],
  ])("prioritizes configured token environment name %s", async (envName, expected) => {
    process.env.GITHUB_TOKEN = "generic-token";
    process.env.COPILOT_TOKEN = "selected-token";
    process.env.COPILOT_GITHUB_TOKEN = "legacy-token";
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue(undefined),
          resolve: vi.fn(),
        },
      },
    } as never, { copilotTokenEnv: envName });

    await expect(resolvers.copilot()).resolves.toBe(expected);
  });

  it("preserves the legacy environment fallback order when no option is set", async () => {
    process.env.GITHUB_TOKEN = "generic-token";
    process.env.COPILOT_TOKEN = "copilot-token";
    process.env.COPILOT_GITHUB_TOKEN = "legacy-token";
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue(undefined),
          resolve: vi.fn(),
        },
      },
    } as never);

    await expect(resolvers.copilot()).resolves.toBe("generic-token");
  });

  it("ignores unsupported token environment names and keeps legacy fallbacks", async () => {
    process.env.GITHUB_TOKEN = "generic-token";
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue(undefined),
          resolve: vi.fn(),
        },
      },
    } as never, { copilotTokenEnv: "PATH" });

    await expect(resolvers.copilot()).resolves.toBe("generic-token");
  });

  it("keeps the active native connection ahead of the configured PAT fallback", async () => {
    process.env.COPILOT_TOKEN = "pat-token";
    const resolvers = createCredentialResolvers({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue({ id: "connection" }),
          resolve: vi.fn().mockResolvedValue({
            access: "native-access-token",
            expires: Date.now() + 60_000,
          }),
        },
      },
    } as never, { copilotTokenEnv: "COPILOT_TOKEN" });

    await expect(resolvers.copilot()).resolves.toBe("native-access-token");
  });
});
