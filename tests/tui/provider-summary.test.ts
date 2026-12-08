import { describe, expect, it } from "vitest";
import type { BudgetSnapshot } from "../../src/rpc.ts";
import {
  getSelectedProviderID,
  getVisibleProviderIDs,
  summarizeProvider,
  summarizeZenBudgets,
} from "../../src/tui/provider-summary.ts";

function snapshot(goStatus: "ok" | "unconfigured" = "ok"): BudgetSnapshot {
  return {
    revision: 1,
    sessionID: "session-1",
    override: null,
    providers: [
      {
        providerID: "opencode-go",
        status: goStatus,
        updatedAt: 1,
        stale: goStatus === "ok",
        error: null,
        data: goStatus === "ok"
          ? {
            rolling5h: { usagePercent: 120, resetInSec: 30, limited: false },
            weekly: null,
            monthly: null,
          }
          : null,
      },
      {
        providerID: "copilot",
        status: "unconfigured",
        updatedAt: null,
        stale: false,
        error: null,
        data: null,
      },
    ],
  };
}

const zenUnavailable = {
  loaded: true,
  accountAvailable: false,
  error: null,
  budgets: [],
};

describe("provider summary view models", () => {
  it("uses a durable override, follows the model, and rejects unsupported models", () => {
    expect(getSelectedProviderID(snapshot(), "opencode-go")).toBe("opencode-go");
    expect(getSelectedProviderID({
      ...snapshot(),
      override: "copilot",
    }, "opencode-go")).toBe("copilot");
    expect(getSelectedProviderID(snapshot(), "unsupported-provider")).toBeNull();
    expect(getSelectedProviderID(snapshot(), null)).toBeNull();
    expect(getSelectedProviderID(null, "opencode-go")).toBeNull();
  });

  it("preserves quota clamping, stale indication, and status text", () => {
    expect(summarizeProvider("opencode-go", snapshot(), zenUnavailable))
      .toBe("5h 100% · stale");
    expect(summarizeProvider("copilot", snapshot(), zenUnavailable)).toBe("Not configured");
    expect(summarizeProvider("copilot", null, zenUnavailable)).toBe("Quota data unavailable");
  });

  it("summarizes Zen budget states and peak consumption", () => {
    expect(summarizeZenBudgets(zenUnavailable))
      .toBe("Account unavailable · connect with /connect");
    expect(summarizeZenBudgets({
      ...zenUnavailable,
      accountAvailable: true,
      budgets: [{ id: "b1", limit: 10, spent: 4, scope: "each", per: "set", coverage: "all", shared: false, resetsAt: 1 }],
    })).toBe("1 budget · peak 40% used");
    expect(summarizeZenBudgets({ ...zenUnavailable, error: "offline" }))
      .toBe("Could not load budgets");
  });

  it("hides unconfigured server providers and unavailable Zen accounts", () => {
    expect(getVisibleProviderIDs(snapshot("unconfigured"), zenUnavailable))
      .toEqual([]);
    expect(getVisibleProviderIDs(snapshot(), {
      ...zenUnavailable,
      loaded: false,
    })).toEqual(["opencode-go", "opencode"]);
  });
});
