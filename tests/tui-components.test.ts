import { describe, expect, it } from "vitest";
import { testRender } from "@opentui/solid";
import { createComponent } from "solid-js";
import type { ResolvedTheme } from "@opencode/theme/tui";
import { GoQuota } from "../src/tui/components/GoQuota.tsx";
import { ZenBudgets } from "../src/tui/components/ZenBudgets.tsx";

const theme = {
  text: {
    base: "#ffffff",
    muted: "#888888",
    feedback: {
      success: { base: "#00ff00" },
      warning: { base: "#ffff00" },
      error: { base: "#ff0000" },
    },
  },
} as unknown as ResolvedTheme;

describe("quota components", () => {
  it("shows rate-limited Go state from the official meter", async () => {
    const view = await testRender(
      () => createComponent(GoQuota, {
        data: {
          rolling5h: { usagePercent: 100, resetInSec: 1800, limited: true },
          weekly: null,
          monthly: null,
        },
        theme,
      }),
      { width: 70, height: 7 },
    );
    try {
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("OpenCode Go");
      expect(frame).toContain("Daily · limited");
      expect(frame).toContain("████████████");
    } finally {
      await view.dispose();
    }
  });

  it("shows official budget spend, limit, percentage, and reset", async () => {
    const view = await testRender(
      () => createComponent(ZenBudgets, {
        budgets: [{
          id: "brk_one",
          limit: 20,
          spent: 4,
          scope: "each",
          per: "set",
          coverage: "all",
          shared: false,
          resetsAt: Date.now() + 60 * 60 * 1000,
        }],
        theme,
      }),
      { width: 70, height: 8 },
    );
    try {
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("OpenCode Budgets");
      expect(frame).toContain("Individual (all usage)");
      expect(frame).toContain("$4.00 / $20.00");
      expect(frame).toContain("20%");
      expect(frame).toContain("1h");
    } finally {
      await view.dispose();
    }
  });

  it("labels budgets with equal spend by their distinct rules", async () => {
    const view = await testRender(
      () => createComponent(ZenBudgets, { budgets: [
        {
          id: "brk_set",
          limit: 50,
          spent: 10,
          scope: "each",
          per: "set",
          coverage: "models",
          shared: false,
          resetsAt: Date.now() + 20 * 86_400_000,
        },
        {
          id: "brk_model",
          limit: 50,
          spent: 10,
          scope: "each",
          per: "model",
          coverage: "models",
          shared: false,
          resetsAt: Date.now() + 20 * 86_400_000,
        },
        {
          id: "brk_combined",
          limit: 50,
          spent: 10,
          scope: "combined",
          per: "set",
          coverage: "all",
          shared: true,
          resetsAt: Date.now() + 20 * 86_400_000,
        },
      ], theme }),
      { width: 70, height: 18 },
    );
    try {
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("Individual (models)");
      expect(frame).toContain("Per-model (models)");
      expect(frame).toContain("Combined · shared (all usage)");
    } finally {
      await view.dispose();
    }
  });

  it("numbers budgets that share the same rule label", async () => {
    const view = await testRender(
      () => createComponent(ZenBudgets, { budgets: [
        {
          id: "brk_a",
          limit: 20,
          spent: 1,
          scope: "each",
          per: "set",
          coverage: "all",
          shared: false,
          resetsAt: Date.now() + 86_400_000,
        },
        {
          id: "brk_b",
          limit: 40,
          spent: 2,
          scope: "each",
          per: "set",
          coverage: "all",
          shared: false,
          resetsAt: Date.now() + 86_400_000,
        },
      ], theme }),
      { width: 70, height: 12 },
    );
    try {
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("Individual 1 (all usage)");
      expect(frame).toContain("Individual 2 (all usage)");
    } finally {
      await view.dispose();
    }
  });
});
