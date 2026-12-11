/** @jsxImportSource @opentui/solid */
import { describe, expect, it, vi } from "vitest";
import type { Plugin as Tui } from "@opencode/plugin/tui";
import { testRender } from "@opentui/solid";
import { PluginContextProvider } from "@opencode/plugin/tui";
import { createComponent } from "solid-js";
import { createSignal } from "solid-js";
import server from "../src/index.ts";
import tui from "../src/tui.tsx";
import { ProviderOverview } from "../src/tui/components/ProviderOverview.tsx";
import { BudgetRpc } from "../src/rpc.ts";
import { PLUGIN_ID } from "../src/lib/core/constants.ts";
import { SERVER_PROVIDER_IDS } from "../src/lib/core/providers.ts";

describe("V2 entrypoints", () => {
  it("defines a stable server plugin", () => {
    expect(server.id).toBe(PLUGIN_ID);
    expect(server.setup).toBeTypeOf("function");
  });

  it("registers the official sidebar slot and returns its cleanup", async () => {
    const cleanup = vi.fn();
    const slot = vi.fn(() => cleanup);
    const setOverride = vi.fn().mockResolvedValue({ revision: 2, override: "opencode-go" });
    const layer = vi.fn();
    const showToast = vi.fn();
    const context = {
      client: { rpc: vi.fn(() => ({ setOverride })) },
      keymap: { layer },
      ui: {
        slot,
        router: { current: () => ({ type: "session", sessionID: "session-1" }) },
        toast: { show: showToast },
      },
      data: { location: { default: () => ({ directory: "/test" }) } },
      location: { directory: "/test" },
    } as unknown as Tui.Context;

    expect(tui.id).toBe(PLUGIN_ID);
    expect(tui.setup(context)).toBe(cleanup);
    expect(slot).toHaveBeenCalledOnce();
    expect(slot).toHaveBeenCalledWith({
      append: "sidebar.content",
      render: expect.any(Function),
    });
    const definition = layer.mock.calls[0]![0]();
    await definition.commands[0]!.run("opencode-go");
    expect(setOverride).toHaveBeenCalledWith(
      { sessionID: "session-1", providerID: "opencode-go" },
      { location: { directory: "/test" } },
    );
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({
      message: "Budget Maxxer is showing OpenCode Go.",
    }));
  });

  it("uses the current session for a global show command and ignores dialog cancellation", async () => {
    let activeSessionID = "session-with-hidden-sidebar";
    const setOverride = vi.fn().mockResolvedValue({ revision: 2, override: "copilot" });
    const select = vi.fn().mockResolvedValue("copilot");
    const layer = vi.fn();
    const context = {
      client: { rpc: vi.fn(() => ({ setOverride })) },
      keymap: { layer },
      ui: {
        slot: vi.fn(() => () => {}),
        router: { current: () => ({ type: "session", sessionID: activeSessionID }) },
        dialog: { select },
        toast: { show: vi.fn() },
      },
      data: { location: { default: () => ({ directory: "/test" }) } },
      location: { directory: "/test" },
    } as unknown as Tui.Context;

    tui.setup(context);
    const show = layer.mock.calls[0]![0]().commands.find(
      (command: { id: string }) => command.id === `${PLUGIN_ID}.show`,
    );
    await show.run("copilot");
    expect(setOverride).toHaveBeenCalledWith(
      { sessionID: "session-with-hidden-sidebar", providerID: "copilot" },
      { location: { directory: "/test" } },
    );

    activeSessionID = "session-2";
    select.mockResolvedValueOnce(undefined);
    await show.run();
    expect(setOverride).toHaveBeenCalledOnce();
  });

  it("opens /budget:setup with every supported provider and its setup guidance", async () => {
    const layer = vi.fn();
    const setOverride = vi.fn();
    const getSnapshot = vi.fn().mockResolvedValue({
      revision: 1,
      sessionID: "session-1",
      override: null,
      providers: [
        {
          providerID: "opencode-go",
          status: "unconfigured",
          updatedAt: null,
          stale: false,
          error: null,
          data: null,
        },
        {
          providerID: "copilot",
          status: "ok",
          updatedAt: 1,
          stale: false,
          error: null,
          data: {},
        },
      ],
    });
    const select = vi.fn().mockResolvedValue("copilot");
    const alert = vi.fn().mockResolvedValue(undefined);
    const usageLimits = vi.fn().mockResolvedValue({
      data: {
        workspace: { id: "workspace", usageURL: "https://example.test/usage" },
        budgets: [],
      },
    });
    const context = {
      client: {
        rpc: () => ({ getSnapshot, setOverride }),
        experimental: {
          usage: {
            limits: usageLimits,
          },
        },
      },
      keymap: { layer },
      ui: {
        slot: vi.fn(() => () => {}),
        router: { current: () => ({ type: "session", sessionID: "session-1" }) },
        dialog: { select, alert },
        toast: { show: vi.fn() },
      },
      data: { location: { default: () => ({ directory: "/test" }) } },
      location: { directory: "/test" },
    } as unknown as Tui.Context;

    tui.setup(context);
    const config = layer.mock.calls[0]![0]();
    const setup = config.commands.find((command: { id: string }) =>
      command.id === `${PLUGIN_ID}.setup`,
    );
    await setup.run();

    expect(getSnapshot).toHaveBeenCalledWith(
      { sessionID: "session-1" },
      { location: { directory: "/test" } },
    );
    expect(usageLimits).toHaveBeenCalledWith(
      { location: { directory: "/test" } },
      { signal: expect.any(AbortSignal) },
    );
    expect(select).toHaveBeenCalledWith(expect.objectContaining({
      title: "Budget Maxxer · Provider setup",
      options: [
        expect.objectContaining({
          value: "opencode-go",
          title: "OpenCode Go · Not configured",
        }),
        expect.objectContaining({
          value: "opencode",
          title: "OpenCode Zen budgets · Connected · no budgets configured",
        }),
        expect.objectContaining({
          value: "copilot",
          title: "GitHub Copilot · Configured",
        }),
      ],
    }));
    expect(alert).toHaveBeenCalledWith(expect.objectContaining({
      title: "GitHub Copilot setup",
      message: expect.stringContaining("opencode service set env COPILOT_TOKEN"),
    }));
    expect(alert.mock.calls[0]![0].message).toContain("opencode service restart");
    expect(alert.mock.calls[0]![0].message).toContain("/connect");
    expect(setOverride).not.toHaveBeenCalled();
  });

  it("exports the shared contract with defined methods and events", () => {
    expect(BudgetRpc.id).toBe(PLUGIN_ID);
    expect(Object.keys(BudgetRpc.methods)).toEqual([
      "getSnapshot",
      "setOverride",
      "refresh",
    ]);
    expect(Object.keys(BudgetRpc.events)).toEqual(["updated"]);
    expect(BudgetRpc.methods.refresh.errors).toHaveProperty("unsupported_provider");
  });

  it("uses discriminated server states with provider-specific quota schemas", () => {
    const output = BudgetRpc.methods.getSnapshot.output as {
      properties: {
        providers: {
          items: {
            oneOf: Array<{
              properties: {
                providerID: { const: string };
                data: {
                  anyOf: Array<{
                    properties?: Record<string, unknown>;
                    additionalProperties?: boolean;
                  }>;
                };
              };
            }>;
          };
        };
      };
    };
    const states = output.properties.providers.items.oneOf;

    expect(states.map(state => state.properties.providerID.const)).toEqual(SERVER_PROVIDER_IDS);
    const go = states.find(state => state.properties.providerID.const === "opencode-go");
    const copilot = states.find(state => state.properties.providerID.const === "copilot");
    expect(go?.properties.data.anyOf[0]!.properties).toHaveProperty("rolling5h");
    expect(copilot?.properties.data.anyOf[0]!.properties).toHaveProperty("premiumInteractions");
    expect(states.every(state => state.properties.data.anyOf[0]!.additionalProperties === false))
      .toBe(true);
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
      client: {
        rpc: () => mockRpc,
        experimental: {
          usage: {
            limits: vi.fn().mockResolvedValue({ data: null }),
          },
        },
      },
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
      const lines = view.captureCharFrame().split("\n").map(line => line.trim());
      const title = lines.findIndex(line => line === "Budget Maxxer");
      const modeHint = lines.findIndex(line => line.startsWith("Current ·"));
      const content = lines.findIndex(line => line.includes("Loading quota data"));
      expect(title).toBeGreaterThanOrEqual(0);
      expect(modeHint).toBe(title + 1);
      expect(content).toBe(modeHint + 2);
    } finally {
      await view.dispose();
    }
  });

  it("toggles the provider overview with either shortcut", async () => {
    let claim: Parameters<Tui.Context["ui"]["slot"]>[0] | undefined;
    const layer = vi.fn();
    const zenLimits = vi.fn().mockResolvedValue({
      data: {
        workspace: { id: "workspace", usageURL: "https://example.test/usage" },
        budgets: [{
          id: "budget-1",
          limit: 20,
          spent: 4,
          scope: "each",
          per: "set",
          coverage: "all",
          models: [],
          vendors: [],
          picked: false,
          shared: false,
          resetsAt: Date.now() + 60_000,
        }],
      },
    });
    const mockRpc = {
      getSnapshot: vi.fn().mockImplementation(({ sessionID }: { sessionID: string }) => Promise.resolve({
        revision: 1,
        sessionID,
        override: null,
        providers: [
          {
            providerID: "opencode-go",
            status: "ok",
            updatedAt: 1,
            stale: false,
            error: null,
            data: {
              rolling5h: { usagePercent: 42, resetInSec: 1800, limited: false },
              weekly: { usagePercent: 25, resetInSec: 3600, limited: false },
              monthly: null,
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
      })),
      events: { on: vi.fn().mockReturnValue(() => {}) },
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
        router: { current: () => ({ type: "session", sessionID: "overview-session" }) },
      },
      location: { directory: "/test" },
      data: {
        on: vi.fn().mockReturnValue(() => {}),
        location: { default: () => ({ directory: "/test" }) },
      },
      keymap: { layer },
      client: {
        rpc: () => mockRpc,
        experimental: {
          usage: { limits: zenLimits },
        },
      },
    } as unknown as Tui.Context;

    tui.setup(context);
    const layerConfig = layer.mock.calls[0]![0]();
    const toggle = layerConfig.commands.find((command: { id: string }) =>
      command.id === `${PLUGIN_ID}.toggle-overview`,
    );
    const alternateToggle = layerConfig.commands.find((command: { id: string }) =>
      command.id === `${PLUGIN_ID}.toggle-overview-alternate`,
    );
    expect(toggle).toMatchObject({ bind: "ctrl+alt+o" });
    expect(alternateToggle).toMatchObject({ bind: "ctrl+shift+o" });
    expect(alternateToggle?.run).toBe(toggle?.run);
    alternateToggle?.run();

    if (!claim || claim.append !== "sidebar.content") {
      throw new Error("Sidebar contribution was not registered");
    }
    const render = claim.render;
    const view = await testRender(
      () => createComponent(PluginContextProvider, {
        value: context,
        get children() { return render({ sessionID: "overview-session" }); },
      }),
      { width: 80, height: 14 },
    );
    try {
      expect(mockRpc.getSnapshot).toHaveBeenCalledOnce();
      await view.flush();
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("Overview");
    } finally {
      await view.dispose();
    }
  });

  it("renders a compact all-provider overview and marks the selected-model backend", async () => {
    const snapshot = {
      revision: 1,
      sessionID: "overview-session",
      override: null,
      providers: [
        {
          providerID: "opencode-go",
          status: "ok",
          updatedAt: 1,
          stale: false,
          error: null,
          data: {
            rolling5h: { usagePercent: 42, resetInSec: 1800, limited: false },
            weekly: { usagePercent: 25, resetInSec: 3600, limited: false },
            monthly: null,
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
      location: { directory: "/test" },
      data: {
        on: vi.fn().mockReturnValue(() => {}),
        location: { default: () => ({ directory: "/test" }) },
      },
      client: {
        experimental: {
          usage: {
            limits: vi.fn().mockResolvedValue({
              data: {
                workspace: { id: "workspace", usageURL: "https://example.test/usage" },
                budgets: [{
                  id: "budget-1",
                  limit: 20,
                  spent: 4,
                  scope: "each",
                  per: "set",
                  coverage: "all",
                  models: [],
                  vendors: [],
                  picked: false,
                  shared: false,
                  resetsAt: Date.now() + 60_000,
                }],
              },
            }),
          },
        },
      },
    } as unknown as Tui.Context;
    const [snapshotAccessor] = createSignal(snapshot as never);

    const view = await testRender(
      () => createComponent(PluginContextProvider, {
        value: context,
        get children() {
          return createComponent(ProviderOverview, {
            snapshot: snapshotAccessor,
            modelProvider: () => "opencode-go",
          });
        },
      }),
      { width: 80, height: 12 },
    );
    try {
      await view.flush();
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("OpenCode Go");
      expect(frame).toContain("MODEL");
      expect(frame).toContain("42%");
      expect(frame).toContain("OpenCode Zen budgets");
      expect(frame).toContain("GitHub Copilot");
      expect(frame).toContain("Premium 35% used");
    } finally {
      await view.dispose();
    }
  });

  it("hides providers whose quota credentials are unconfigured", async () => {
    const snapshot = {
      revision: 1,
      sessionID: "overview-session",
      override: null,
      providers: [
        {
          providerID: "opencode-go",
          status: "ok",
          updatedAt: 1,
          stale: false,
          error: null,
          data: {
            rolling5h: { usagePercent: 42, resetInSec: 1800, limited: false },
            weekly: null,
            monthly: null,
          },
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
      location: { directory: "/test" },
      data: {
        on: vi.fn().mockReturnValue(() => {}),
        location: { default: () => ({ directory: "/test" }) },
      },
      client: {
        experimental: {
          usage: {
            limits: vi.fn().mockResolvedValue({ data: null }),
          },
        },
      },
    } as unknown as Tui.Context;
    const [snapshotAccessor] = createSignal(snapshot as never);

    const view = await testRender(
      () => createComponent(PluginContextProvider, {
        value: context,
        get children() {
          return createComponent(ProviderOverview, {
            snapshot: snapshotAccessor,
            modelProvider: () => "opencode-go",
          });
        },
      }),
      { width: 80, height: 10 },
    );
    try {
      await view.flush();
      await view.renderOnce();
      const frame = view.captureCharFrame();
      expect(frame).toContain("OpenCode Go");
      expect(frame).not.toContain("GitHub Copilot");
    } finally {
      await view.dispose();
    }
  });

});
