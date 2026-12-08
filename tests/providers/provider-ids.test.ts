import { describe, expect, it } from "vitest";
import {
  parseProviderArgument,
  PROVIDER_ALIASES,
  PROVIDER_CATALOG,
  PROVIDER_IDS,
  indexProviderCatalog,
  SERVER_PROVIDER_IDS,
} from "../../src/lib/core/providers.ts";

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
    expect(parseProviderArgument("toString")).toBeNull();
  });

  it("derives shared and server-polled provider identities from one catalog", () => {
    expect(PROVIDER_IDS).toEqual(PROVIDER_CATALOG.map(provider => provider.id));
    expect(SERVER_PROVIDER_IDS).toEqual(
      PROVIDER_CATALOG
        .filter(provider => provider.source === "server-poll")
        .map(provider => provider.id),
    );

    for (const provider of PROVIDER_CATALOG) {
      expect(PROVIDER_ALIASES[provider.id]).toBe(provider.id);
      for (const alias of provider.aliases) {
        expect(PROVIDER_ALIASES[alias]).toBe(provider.id);
      }
      expect(provider.displayName).not.toBe("");
      expect(provider.setupHint).not.toBe("");
      expect(provider.setupInstructions).not.toBe("");
    }
  });

  it("indexes a new descriptor without separate provider identity lists", () => {
    const additionalProvider = {
      id: "example-budget",
      displayName: "Example Budget",
      aliases: ["example-budget-legacy"],
      source: "tui-usage-limits",
      quotaKind: "workspace-budgets",
      setupHint: "Connect the example account.",
      setupInstructions: "Connect the example account to view its budget.",
    } as const;
    const extended = indexProviderCatalog([
      ...PROVIDER_CATALOG,
      additionalProvider,
    ] as const);

    expect(extended.ids).toEqual([...PROVIDER_IDS, "example-budget"]);
    expect(extended.serverIDs).toEqual(SERVER_PROVIDER_IDS);
    expect(extended.aliases["example-budget-legacy"]).toBe("example-budget");
    expect(extended.labels["example-budget"]).toBe("Example Budget");
  });
});
