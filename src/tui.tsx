/** @jsxImportSource @opentui/solid */

import { Plugin } from "@opencode/plugin/tui";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import { parseProviderArgument, PROVIDER_IDS, PROVIDER_LABELS } from "./lib/core/providers.ts";
import { BudgetRpc } from "./rpc.ts";
import { BudgetMeterView } from "./tui/BudgetMeterView.tsx";

export default Plugin.define({
  id: PLUGIN_ID,
  setup(context) {
    const rpc = context.client.rpc(BudgetRpc);
    context.keymap.layer(() => ({
      mode: "global",
      commands: [{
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
      }],
    }));
    return context.ui.slot({
      append: "sidebar.content",
      render: input => <BudgetMeterView sessionID={input.sessionID} />,
    });
  },
});
