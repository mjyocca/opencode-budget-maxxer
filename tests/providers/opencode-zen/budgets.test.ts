import { describe, expect, it } from "vitest";
import {
  normalizeZenBudgets,
  peakZenBudgetUsagePercent,
} from "../../../src/providers/opencode-zen/budgets.ts";

const budget = {
  id: "workspace",
  limit: 100,
  spent: 25,
  scope: "each",
  per: "set",
  coverage: "all",
  shared: false,
  resetsAt: 123,
} as const;

describe("OpenCode Zen budget domain", () => {
  it("normalizes API budget fields, drops duplicate IDs, and handles absent data", () => {
    expect(normalizeZenBudgets({ budgets: [budget, { ...budget, spent: 90 }] }))
      .toEqual([budget]);
    expect(normalizeZenBudgets(null)).toEqual([]);
    expect(normalizeZenBudgets({})).toEqual([]);
  });

  it("calculates a rounded peak usage percentage with safe bounds", () => {
    expect(peakZenBudgetUsagePercent([
      budget,
      { ...budget, id: "negative", spent: -5 },
      { ...budget, id: "over", spent: 125 },
      { ...budget, id: "zero-limit", limit: 0, spent: 50 },
    ])).toBe(100);
    expect(peakZenBudgetUsagePercent([{ ...budget, spent: 33.6 }])).toBe(34);
    expect(peakZenBudgetUsagePercent([])).toBeNull();
  });
});
