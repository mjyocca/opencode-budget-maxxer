import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCredentialReader } from "../../src/server/credentials.ts";

describe("server credential reader", () => {
  let originalGoKey: string | undefined;
  let originalGitHub: string | undefined;

  beforeEach(() => {
    originalGoKey = process.env.OPENCODE_API_KEY;
    originalGitHub = process.env.GITHUB_TOKEN;
  });

  afterEach(() => {
    if (originalGoKey === undefined) delete process.env.OPENCODE_API_KEY;
    else process.env.OPENCODE_API_KEY = originalGoKey;
    if (originalGitHub === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = originalGitHub;
    vi.restoreAllMocks();
  });

  it("uses the active OpenCode OAuth access token for Go", async () => {
    delete process.env.OPENCODE_API_KEY;
    const resolve = vi.fn().mockResolvedValue({
      access: "oauth-access-token",
      refresh: "refresh-token",
      expires: Date.now() + 60_000,
    });
    const reader = createCredentialReader({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue({ id: "connection" }),
          resolve,
        },
      },
    } as never);

    await expect(reader.goApiKey()).resolves.toBe("oauth-access-token");
    expect(resolve).toHaveBeenCalledOnce();
  });

  it("falls back to OPENCODE_API_KEY when the OpenCode connection is unavailable", async () => {
    process.env.OPENCODE_API_KEY = "explicit-key";
    const reader = createCredentialReader({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue(undefined),
          resolve: vi.fn(),
        },
      },
    } as never);

    await expect(reader.goApiKey()).resolves.toBe("explicit-key");
  });

  it("ignores expired OAuth credentials and falls back to the environment", async () => {
    process.env.OPENCODE_API_KEY = "fallback-key";
    const reader = createCredentialReader({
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

    await expect(reader.goApiKey()).resolves.toBe("fallback-key");
  });

  it("continues to use the verified GitHub integration before environment tokens", async () => {
    delete process.env.GITHUB_TOKEN;
    const reader = createCredentialReader({
      integration: {
        connection: {
          active: vi.fn().mockResolvedValue({ id: "connection" }),
          resolve: vi.fn().mockResolvedValue({
            access: "github-access-token",
            expires: Date.now() + 60_000,
          }),
        },
      },
    } as never);

    await expect(reader.copilot()).resolves.toBe("github-access-token");
  });
});
