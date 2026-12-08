/** @jsxImportSource @opentui/solid */

import { Plugin } from "@opencode/plugin/tui";
import { createSignal } from "solid-js";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import {
  parseProviderArgument,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  type ProviderID,
} from "./lib/core/providers.ts";
import type { BudgetSnapshot, ProviderState } from "./rpc.ts";
import { BudgetRpc } from "./rpc.ts";
import { BudgetMeterView } from "./tui/BudgetMeterView.tsx";
import { fetchZenLimitsWithNullRetry } from "./tui/zen-budget-loader.ts";

export default Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    const rpc = context.client.rpc(BudgetRpc);
    const [overrideRevision, setOverrideRevision] = createSignal(0);
    const [overviewMode, setOverviewMode] = createSignal(false);
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: `${PLUGIN_ID}.show`,
          title: "Show budget provider",
          description: "Pin a quota provider or follow the selected model.",
          group: "Budget Maxxer",
          palette: true,
          slash: { name: "budget:show", arguments: true },
          async run(input) {
            const route = context.ui.router.current();
            if (route.type !== "session") {
              context.ui.toast.show({
                message: "/budget:show is available in a session.",
                variant: "warning",
              });
              return;
            }
            const sessionID = route.sessionID;
            const argument = input?.trim();
            let selected = argument ? parseProviderArgument(argument) : null;
            if (!argument) {
              selected = await context.ui.dialog.select<"auto" | (typeof PROVIDER_IDS)[number]>({
                title: "Budget provider",
                current: "auto",
                options: [
                  { title: "Auto — follow selected model", value: "auto" },
                  ...PROVIDER_IDS.map(providerID => ({
                    title: PROVIDER_LABELS[providerID],
                    value: providerID,
                  })),
                ],
              }) ?? null;
            }
            if (!selected) {
              if (argument) {
                context.ui.toast.show({
                  message: `Unknown provider "${argument}". Use auto, ${PROVIDER_IDS.join(", ")}.`,
                  variant: "error",
                });
              }
              return;
            }
            const currentRoute = context.ui.router.current();
            if (currentRoute.type !== "session" || currentRoute.sessionID !== sessionID) return;
            try {
              await rpc.setOverride(
                { sessionID, providerID: selected === "auto" ? null : selected },
                { location: context.location ?? context.data.location.default() },
              );
              // Events are best-effort invalidations. Also refresh this TUI
              // directly so the command updates its sidebar even if an event is
              // missed during subscription/reconnection.
              setOverrideRevision(value => value + 1);
              context.ui.toast.show({
                message: selected === "auto"
                  ? "Budget Maxxer is following the selected model."
                  : `Budget Maxxer is showing ${PROVIDER_LABELS[selected]}.`,
                variant: "success",
                sessionID,
              });
            } catch (reason) {
              context.ui.toast.show({
                message: reason instanceof Error ? reason.message : String(reason),
                variant: "error",
                sessionID,
              });
            }
          },
        },
        {
          id: `${PLUGIN_ID}.toggle-overview`,
          title: "Toggle budget overview",
          description: "Switch between the current provider and all providers.",
          group: "Budget Maxxer",
          bind: "ctrl+alt+o",
          palette: true,
          run() {
            setOverviewMode(value => !value);
          },
        },
        {
          id: `${PLUGIN_ID}.setup`,
          title: "Set up budget providers",
          description: "Discover supported budget providers and setup steps.",
          group: "Budget Maxxer",
          palette: true,
          slash: { name: "budget:setup" },
          async run() {
            const route = context.ui.router.current();
            const sessionID = route.type === "session" ? route.sessionID : null;
            const location = context.location ?? context.data.location.default();
            const snapshotPromise = sessionID
              ? rpc.getSnapshot({ sessionID }, { location })
                .then(value => value as BudgetSnapshot)
                .catch(() => null)
              : Promise.resolve(null);
            const zenStatusPromise = fetchZenLimitsWithNullRetry(
              signal => context.client.experimental.usage.limits(
                { location },
                { signal },
              ),
              new AbortController().signal,
            ).then(info => {
              if (info === null) return "Account unavailable";
              const count = info.budgets?.length ?? 0;
              return count === 0
                ? "Connected · no budgets configured"
                : `Connected · ${count} budget${count === 1 ? "" : "s"}`;
            }).catch(() => "Could not check account");

            const [snapshot, zenStatus] = await Promise.all([
              snapshotPromise,
              zenStatusPromise,
            ]);
            const routeNow = context.ui.router.current();
            if (route.type === "session" &&
              (routeNow.type !== "session" || routeNow.sessionID !== route.sessionID)) return;

            const statusFor = (providerID: ProviderID) => {
              if (providerID === "opencode") return zenStatus;
              if (!snapshot) return sessionID
                ? "Could not check status"
                : "Open a session to check status";
              const state = snapshot.providers.find(provider => provider.providerID === providerID);
              return state ? describeProviderStatus(state) : "Status unavailable";
            };
            const selected = await context.ui.dialog.select<ProviderID>({
              title: "Budget Maxxer · Provider setup",
              options: PROVIDER_IDS.map(providerID => ({
                title: `${PROVIDER_LABELS[providerID]} · ${statusFor(providerID)}`,
                value: providerID,
                description: setupHint(providerID),
              })),
            });
            if (!selected) return;

            const currentRoute = context.ui.router.current();
            if (route.type === "session" &&
              (currentRoute.type !== "session" || currentRoute.sessionID !== route.sessionID)) return;
            await context.ui.dialog.alert({
              title: `${PROVIDER_LABELS[selected]} setup`,
              message: `Status: ${statusFor(selected)}\n\n${setupInstructions(selected)}`,
            });
          },
        },
      ],
    }));
    return context.ui.slot({
      append: "sidebar.content",
      render: input => (
        <BudgetMeterView
          sessionID={input.sessionID}
          overrideRevision={overrideRevision}
          overviewMode={overviewMode}
        />
      ),
    });
  },
});

function describeProviderStatus(state: ProviderState): string {
  if (state.status === "loading") return "Checking";
  if (state.status === "unconfigured") return "Not configured";
  if (state.status === "error") {
    return state.data ? "Configured · refresh failed" : "Could not check";
  }
  return state.stale ? "Configured · stale" : "Configured";
}

function setupHint(providerID: ProviderID): string {
  switch (providerID) {
    case "opencode-go":
      return "Connect OpenCode or configure a server API key.";
    case "opencode":
      return "Connect OpenCode; workspace budgets are required.";
    case "copilot":
      return "Connect GitHub Copilot (preferred), or configure a PAT in the server environment.";
  }
}

function setupInstructions(providerID: ProviderID): string {
  switch (providerID) {
    case "opencode-go":
      return "Use /connect to connect your OpenCode account, or set OPENCODE_API_KEY in the OpenCode server environment. Budget Maxxer does not collect or store credentials.";
    case "opencode":
      return "Use /connect to connect your OpenCode account. Zen budgets appear when budgets are configured for that workspace.";
    case "copilot":
      return "Use /connect to connect GitHub Copilot (preferred). For a PAT fallback on the shared service, set the token in the service environment with `opencode service set env COPILOT_TOKEN \"$COPILOT_TOKEN\"`, then run `opencode service restart`. The copilotTokenEnv plugin option selects which supported variable name to prefer. This stores the token in local service configuration; treat it as sensitive. Budget Maxxer does not collect or store credentials.";
  }
}
