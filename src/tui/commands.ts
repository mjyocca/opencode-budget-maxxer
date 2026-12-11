import type { Plugin } from "@opencode/plugin/tui";
import { PLUGIN_ID } from "../lib/core/constants.ts";
import {
  parseProviderArgument,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  type ProviderID,
} from "../lib/core/providers.ts";
import { BudgetRpc } from "../rpc.ts";
import { runBudgetSetup } from "./setup-command.ts";

export interface BudgetCommandActions {
  onOverrideChanged(): void;
  toggleOverview(): void;
}

export function registerBudgetCommands(
  context: Plugin.Context,
  actions: BudgetCommandActions,
): void {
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
            const location = context.location ?? context.data.location.default();
            await context.client.rpc(BudgetRpc).setOverride(
              { sessionID, providerID: selected === "auto" ? null : selected },
              { location },
            );
            // Events are best-effort invalidations; refresh directly as well.
            actions.onOverrideChanged();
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
        run: actions.toggleOverview,
      },
      {
        id: `${PLUGIN_ID}.toggle-overview-alternate`,
        title: "Toggle budget overview (alternate shortcut)",
        description: "Switch between the current provider and all providers.",
        group: "Budget Maxxer",
        bind: "ctrl+shift+o",
        run: actions.toggleOverview,
      },
      {
        id: `${PLUGIN_ID}.setup`,
        title: "Set up budget providers",
        description: "Discover supported budget providers and setup steps.",
        group: "Budget Maxxer",
        palette: true,
        slash: { name: "budget:setup" },
        run: () => runBudgetSetup(context),
      },
    ],
  }));
}
