import { describe, expect, it } from "vitest";
import { parseProviderArgument } from "../../src/lib/core/providers.ts";

describe("budget provider arguments", () => {
  it("accepts canonical and legacy provider aliases", () => {
    expect(parseProviderArgument("opencode-go")).toBe("opencode-go");
    expect(parseProviderArgument("opencode_go")).toBe("opencode-go");
    expect(parseProviderArgument("github-copilot")).toBe("copilot");
    expect(parseProviderArgument("github_copilot")).toBe("copilot");
  });

  it("accepts auto mode and rejects unknown providers", () => {
    expect(parseProviderArgument("auto")).toBe("auto");
    expect(parseProviderArgument("__auto__")).toBe("auto");
    expect(parseProviderArgument("unknown-provider")).toBeNull();
  });
});
