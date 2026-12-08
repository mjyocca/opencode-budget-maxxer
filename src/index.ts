import { Plugin } from "@opencode/plugin";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import { isProviderID } from "./lib/core/providers.ts";
import { BudgetRpc } from "./rpc.ts";
import { createCredentialReader } from "./server/credentials.ts";
import { createQuotaService } from "./server/quota-service.ts";

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const service = createQuotaService({
      storage: ctx.storage,
      credentials: createCredentialReader(ctx, ctx.options),
    });
    let registration:
      | Awaited<ReturnType<typeof ctx.rpc.register<typeof BudgetRpc>>>
      | undefined;
    try {
      registration = await ctx.rpc.register(BudgetRpc, {
        async getSnapshot(input) {
          const { sessionID } = input as { sessionID: string };
          return service.getSnapshot(sessionID);
        },
        async setOverride(input, context) {
          const { sessionID, providerID } = input as {
            sessionID: string;
            providerID: string | null;
          };
          if (providerID !== null && !isProviderID(providerID)) {
            return context.error(
              "invalid_provider",
              `Unknown provider: ${providerID}`,
              { providerID },
            );
          }
          return service.setOverride(sessionID, providerID);
        },
        async refresh(input, context) {
          const { providerID } = input as { providerID?: string };
          if (providerID !== undefined && !isProviderID(providerID)) {
            return context.error(
              "unknown_provider",
              `Unknown provider: ${providerID}`,
              { providerID },
            );
          }
          return service.refresh(providerID);
        },
      });
      const unsubscribe = service.subscribe(revision => {
        // Events are live-only invalidations; clients re-snapshot on receipt.
        void registration?.events.emit("updated", { revision }).catch(err => {
          console.warn(
            `[budget-maxxer] update event failed: ${err instanceof Error ? err.message : String(err)}`,
          );
        });
      });
      await service.start();
      return async () => {
        unsubscribe();
        await service.dispose();
        await registration?.dispose();
      };
    } catch (err) {
      // Setup failure must not leak polling, timers, or registrations.
      await service.dispose();
      await registration?.dispose();
      throw err;
    }
  },
});
