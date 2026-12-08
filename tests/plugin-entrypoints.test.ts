/** @jsxImportSource @opentui/solid */
import { describe, expect, it, vi } from "vitest";
import type { Plugin as Tui } from "@opencode/plugin/tui";
import { testRender } from "@opentui/solid";
import { PluginContextProvider } from "@opencode/plugin/tui";
import { createComponent } from "solid-js";
import server from "../src/index.ts";
import tui from "../src/tui.tsx";
import { BudgetRpc } from "../src/rpc.ts";
import { PLUGIN_ID } from "../src/lib/core/constants.ts";

describe("V2 entrypoints", () => {
  it("defines a stable server plugin", () => {
    expect(server.id).toBe(PLUGIN_ID);
    expect(server.setup).toBeTypeOf("function");
  });

  it("registers the official sidebar slot and returns its cleanup", () => {
    const cleanup = vi.fn();
    const slot = vi.fn(() => cleanup);
    const context = {
      client: { rpc: vi.fn(() => ({ setOverride: vi.fn() })) },
      keymap: { layer: vi.fn() },
      ui: { slot },
    } as unknown as Tui.Context;

    expect(tui.id).toBe(PLUGIN_ID);
    expect(tui.setup(context)).toBe(cleanup);
    expect(slot).toHaveBeenCalledOnce();
    expect(slot).toHaveBeenCalledWith({
      append: "sidebar.content",
      render: expect.any(Function),
    });
  });

  it("exports the shared contract with defined methods and events", () => {
    expect(BudgetRpc.id).toBe(PLUGIN_ID);
    expect(Object.keys(BudgetRpc.methods)).toEqual([
      "getSnapshot",
      "setOverride",
      "refresh",
    ]);
    expect(Object.keys(BudgetRpc.events)).toEqual(["updated"]);
  });

  it("renders the quota view with the host UI runtime", async () => {
    let claim: Parameters<Tui.Context["ui"]["slot"]>[0] | undefined;
    const mockRpc = {
      getSnapshot: vi.fn().mockImplementation(({ sessionID }: { sessionID: string }) => Promise.resolve({
        revision: 1,
        sessionID,
        override: null,
        providers: [{
          providerID: "opencode-go",
          status: "ok",
          updatedAt: 1,
          stale: false,
          error: null,
          data: { rolling5h: { usagePercent: 45, resetInSec: 3600 }, weekly: null, monthly: null },
        }],
      })),
      events: {
        on: vi.fn().mockReturnValue(() => {}),
      },
    };
    const context = {
      theme: {
        text: {
          base: "#ffffff",
          muted: "#888888",
          feedback: {
            success: { base: "#00ff00" as never },
            warning: { base: "#ffff00" as never },
            error: { base: "#ff0000" as never },
          },
        },
      },
      ui: {
        slot: (input: NonNullable<typeof claim>) => {
          claim = input;
          return () => {};
        },
        model: { current: () => ({ providerID: "opencode-go", modelID: "test" }) },
        router: { current: () => ({ type: "home" }) },
      },
      location: { directory: "/test" },
      data: {
        on: vi.fn().mockReturnValue(() => {}),
        location: { default: () => ({ directory: "/test" }) },
      },
      keymap: { layer: vi.fn() },
      client: { rpc: () => mockRpc },
    } as unknown as Tui.Context;

    tui.setup(context);
    if (!claim || claim.append !== "sidebar.content") {
      throw new Error("Sidebar contribution was not registered");
    }

    const render = claim.render;
    const view = await testRender(
      () => createComponent(PluginContextProvider, {
        value: context,
        get children() { return render({ sessionID: "preview-session" }); },
      }),
      { width: 70, height: 5 },
    );
    try {
      await view.flush();
      await view.renderOnce();
      await new Promise(resolve => setTimeout(resolve, 10));
      const fetched = await mockRpc.getSnapshot.mock.results[0]?.value;
      expect(fetched.sessionID).toBe("preview-session");
      await view.flush();
      await view.renderOnce();
      expect(mockRpc.getSnapshot).toHaveBeenCalled();
      expect(view.captureCharFrame()).toContain("Budget Maxxer");
    } finally {
      await view.dispose();
    }
  });
});
