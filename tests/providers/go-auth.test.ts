import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getSetupInstructions, resolveGoCredentials } from "@/providers/opencode-go/go.auth";

describe("resolveGoCredentials", () => {
  let originalKey: string | undefined;

  beforeEach(() => {
    originalKey = process.env.OPENCODE_API_KEY;
    delete process.env.OPENCODE_API_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.OPENCODE_API_KEY;
    else process.env.OPENCODE_API_KEY = originalKey;
  });

  it("returns an explicit API key when configured", async () => {
    process.env.OPENCODE_API_KEY = "fixture-key";
    await expect(resolveGoCredentials()).resolves.toEqual({ apiKey: "fixture-key" });
  });

  it("trims the API key and returns null for empty input", async () => {
    process.env.OPENCODE_API_KEY = "  fixture-key  ";
    await expect(resolveGoCredentials()).resolves.toEqual({ apiKey: "fixture-key" });
    process.env.OPENCODE_API_KEY = "   ";
    await expect(resolveGoCredentials()).resolves.toBeNull();
  });

  it("provides key-based setup guidance without browser-cookie instructions", () => {
    const instructions = getSetupInstructions();
    expect(instructions).toContain("/connect");
    expect(instructions).toContain("OPENCODE_API_KEY");
    expect(instructions).not.toContain("auth cookie");
  });
});
