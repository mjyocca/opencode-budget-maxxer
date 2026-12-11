/** @jsxImportSource @opentui/solid */
import { TextAttributes } from "@opentui/core";
import { PluginContextProvider, type Plugin as Tui } from "@opencode/plugin/tui";
import { testRender } from "@opentui/solid";
import type { BudgetSnapshot } from "../src/lib/core/budget-contract.ts";
import { BudgetMeterView } from "../src/tui/components/BudgetMeterView.tsx";

type PreviewMode = "go" | "overview";

const snapshot = {
  revision: 1,
  sessionID: "readme-preview",
  override: null,
  providers: [
    {
      providerID: "opencode-go",
      status: "ok",
      updatedAt: 1,
      stale: false,
      error: null,
      data: {
        rolling5h: { usagePercent: 42, resetInSec: 1_800, limited: false },
        weekly: { usagePercent: 25, resetInSec: 3_600, limited: false },
        monthly: { usagePercent: 9, resetInSec: 7_200, limited: false },
      },
    },
    {
      providerID: "copilot",
      status: "ok",
      updatedAt: 1,
      stale: false,
      error: null,
      data: {
        plan: "individual",
        tokenBasedBilling: false,
        quotaResetDate: null,
        premiumInteractions: {
          entitlement: 100,
          remaining: 65,
          percent_remaining: 65,
          unlimited: false,
        },
        chat: null,
        completions: null,
        organizations: [],
        unlimited: false,
      },
    },
  ],
} satisfies BudgetSnapshot;

const argument = process.argv[2];
if (argument !== "go" && argument !== "overview") {
  console.error("Usage: render-sidebar-preview.tsx <go|overview>");
  process.exitCode = 2;
} else {
  const mode: PreviewMode = argument;
  const rpc = {
    getSnapshot: async () => snapshot,
    events: { on: () => () => {} },
  };
  const usageLimits = async () => ({
    data: {
      budgets: [{
        id: "readme-preview-zen",
        limit: 50,
        spent: 15,
        scope: "each" as const,
        per: "set" as const,
        coverage: "all" as const,
        shared: false,
        resetsAt: Date.UTC(2027, 0, 1),
      }],
    },
  });
  const context = {
    theme: {
      text: {
        base: "#d8dee9",
        muted: "#7f8795",
        feedback: {
          success: { base: "#a3be8c" },
          warning: { base: "#ebcb8b" },
          error: { base: "#bf616a" },
        },
      },
    },
    ui: {
      model: {
        current: () => ({ providerID: "opencode-go", modelID: "demo" }),
      },
    },
    location: { directory: "/demo" },
    data: {
      on: () => () => {},
      location: { default: () => ({ directory: "/demo" }) },
    },
    client: {
      rpc: () => rpc,
      experimental: { usage: { limits: usageLimits } },
    },
  } as unknown as Tui.Context;

  const view = await testRender(
    () => (
      <PluginContextProvider value={context}>
        <BudgetMeterView
          sessionID={snapshot.sessionID}
          overviewMode={() => mode === "overview"}
        />
      </PluginContextProvider>
    ),
    { width: 48, height: 24 },
  );

  try {
    await view.flush();
    await view.renderOnce();
    const expectedContent = mode === "go"
      ? ["OpenCode Go", "Monthly"]
      : ["OpenCode Go", "OpenCode Zen", "GitHub Copilot", "peak 30% used"];
    await view.waitForFrame(frame =>
      expectedContent.every(content => frame.includes(content)),
    );

    const frame = view.captureSpans();
    let output = "\u001b[2J\u001b[H";
    frame.lines.forEach((line, index) => {
      const spans = line.spans.map(span => ({ ...span }));
      while (spans.length > 0 && spans.at(-1)!.text.trim() === "") spans.pop();
      if (spans.length > 0) {
        spans.at(-1)!.text = spans.at(-1)!.text.replace(/\s+$/, "");
      }

      for (const span of spans) {
        const foreground = span.fg.toInts();
        const background = span.bg.toInts();
        const styles = [0];
        if (span.attributes & TextAttributes.BOLD) styles.push(1);
        if (span.attributes & TextAttributes.DIM) styles.push(2);
        if (span.attributes & TextAttributes.ITALIC) styles.push(3);
        if (span.attributes & TextAttributes.UNDERLINE) styles.push(4);
        if (span.attributes & TextAttributes.INVERSE) styles.push(7);
        if (span.attributes & TextAttributes.STRIKETHROUGH) styles.push(9);
        if (foreground[3] > 0) {
          styles.push(`38;2;${foreground[0]};${foreground[1]};${foreground[2]}`);
        }
        if (background[3] > 0) {
          styles.push(`48;2;${background[0]};${background[1]};${background[2]}`);
        }
        output += `\u001b[${styles.join(";")}m${span.text}`;
      }

      output += "\u001b[0m";
      // Avoid scrolling the first row off the screen on the final line.
      if (index < frame.lines.length - 1) output += "\r\n";
    });
    process.stdout.write(`${output}\u001b[?25l`);
  } finally {
    await view.dispose();
  }
}
