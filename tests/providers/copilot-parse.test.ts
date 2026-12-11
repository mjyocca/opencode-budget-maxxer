import { describe, expect, it } from "vitest";
import { parseCopilotUsage } from "../../src/providers/copilot/copilot.parse.ts";

describe("parseCopilotUsage", () => {
  it("normalizes the provider payload while preserving quota semantics", () => {
    const result = parseCopilotUsage({
      copilot_plan: " business ",
      token_based_billing: true,
      quota_reset_date_utc: " 2026-07-01T00:00:00.000Z ",
      quota_snapshots: {
        premium_interactions: {
          entitlement: 2400,
          remaining: 1292,
          quota_remaining: 1292.9,
          percent_remaining: 53.8,
          unlimited: false,
          has_quota: true,
          overage_permitted: true,
        },
        chat: { unlimited: true, has_quota: false, entitlement: 0 },
      },
      organization_list: [{ login: "my-org" }, { login: "" }, { login: 123 }],
    });

    expect(result).toEqual({
      plan: "business",
      tokenBasedBilling: true,
      quotaResetDate: "2026-07-01T00:00:00.000Z",
      premiumInteractions: {
        entitlement: 2400,
        remaining: 1292,
        quota_remaining: 1292.9,
        percent_remaining: 53.8,
        unlimited: false,
        has_quota: true,
        overage_permitted: true,
      },
      chat: {
        entitlement: 0,
        remaining: 0,
        percent_remaining: 100,
        unlimited: true,
        has_quota: false,
      },
      completions: null,
      organizations: ["my-org"],
      unlimited: false,
    });
  });

  it("rejects malformed top-level data and container fields", () => {
    expect(() => parseCopilotUsage(null)).toThrow("not an object");
    expect(() => parseCopilotUsage({ quota_snapshots: [] })).toThrow("invalid quota snapshots");
    expect(() => parseCopilotUsage({ organization_list: {} })).toThrow("invalid organization list");
  });

  it("omits invalid optional booleans rather than returning invalid typed data", () => {
    const result = parseCopilotUsage({
      quota_snapshots: {
        premium_interactions: {
          entitlement: 20,
          remaining: 10,
          percent_remaining: 50,
          unlimited: false,
          has_quota: "yes",
          overage_permitted: 1,
        },
      },
    });

    expect(result.premiumInteractions).not.toHaveProperty("has_quota");
    expect(result.premiumInteractions).not.toHaveProperty("overage_permitted");
  });
});
