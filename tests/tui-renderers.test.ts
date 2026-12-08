import { describe, expect, it } from "vitest";
import { testRender } from "@opentui/solid";
import type { ResolvedTheme } from "@opencode/theme/tui";
import { renderGoQuota, renderZenBudgets } from "../src/tui/renderers.tsx";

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

describe("quota renderers", () => {
  it("shows rate-limited Go state from the official meter", async () => {
    const view = await testRender(
      () => renderGoQuota({
        rolling5h: { usagePercent: 100, resetInSec: 1800, limited: true },
        weekly: null,
        monthly: null,
      }, theme),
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
      () => renderZenBudgets([{
        limit: 20,
        spent: 4,
        coverage: "all",
        picked: true,
        resetsAt: Date.now() + 60 * 60 * 1000,
      }], theme),
      { width: 70, height: 8 },
    );
    try {
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("OpenCode Budgets");
      expect(frame).toContain("Picked");
      expect(frame).toContain("$4.00 / $20.00");
      expect(frame).toContain("20%");
      expect(frame).toContain("1h");
    } finally {
      await view.dispose();
    }
  });
});
