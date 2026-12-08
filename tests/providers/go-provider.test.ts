import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { OpencodeGoProvider } from "@/providers/opencode-go/go";
import type { ProviderContext } from "@/lib/provider/types";

describe("OpencodeGoProvider", () => {
  let provider: OpencodeGoProvider;
  let originalEnv: Record<string, string | undefined>;

  beforeEach(() => {
    originalEnv = { ...process.env };
    delete process.env.OPENCODE_API_KEY;
    provider = new OpencodeGoProvider();
  });

  afterEach(() => {
    for (const key of Object.keys(process.env)) {
      delete process.env[key];
    }
    Object.assign(process.env, originalEnv);
    vi.restoreAllMocks();
  });

  it("id is 'opencode-go'", () => {
    expect(provider.id).toBe("opencode-go");
  });

  it("displayName is 'OpenCode Go'", () => {
    expect(provider.displayName).toBe("OpenCode Go");
  });

  it("setup command gives a manual dashboard URL without launching a browser", () => {
    const toast = vi.fn();
    const command = provider.setupCommand({ ui: { toast } });
    command?.run();

    expect(toast).toHaveBeenCalledWith(expect.objectContaining({
      message: "Open OpenCode Go dashboard manually: https://opencode.ai/console/go",
    }));
  });

  it("loadAuth returns empty object when no credentials", async () => {
    const ctx: ProviderContext = { plugin: {} as any };
    const auth = await provider.loadAuth(ctx);
    expect(auth).toEqual({});
  });

  it("loadAuth returns the OpenCode API key and official Go base URL", async () => {
    process.env.OPENCODE_API_KEY = "fixture-key";
    const ctx: ProviderContext = { plugin: {} as any };
    const auth = await provider.loadAuth(ctx);
    expect(auth.apiKey).toBe("fixture-key");
    expect(auth.baseURL).toBe("https://opencode.ai/inference/go/v1");
  });

  it("fetchProviderApi('/rate-limit') delegates to queryGoRateLimit", async () => {
    const result = await provider.fetchProviderApi("/rate-limit");
    expect(result.attempted).toBe(false);
  });

  it("fetchProviderApi unknown path returns not attempted", async () => {
    const result = await provider.fetchProviderApi("/unknown");
    expect(result.attempted).toBe(false);
    expect(result.error).toBe("Unknown path: /unknown");
  });

  it("isConfigured returns false when no credentials", async () => {
    const configured = await provider.isConfigured();
    expect(configured).toBe(false);
  });

  it("isConfigured returns true when the API key is found", async () => {
    process.env.OPENCODE_API_KEY = "fixture-key";
    const configured = await provider.isConfigured();
    expect(configured).toBe(true);
  });
});
