import type { Plugin } from "@opencode/plugin";
import { createCredentialResolvers } from "./credentials.ts";
import { SERVER_PROVIDER_ADAPTERS } from "./provider-adapters.ts";
import { registerBudgetRpc } from "./rpc-handlers.ts";
import { createQuotaService } from "./quota-service.ts";

export async function setupBudgetServer(ctx: Plugin.Context) {
  const service = createQuotaService({
    storage: ctx.storage,
    credentialResolvers: createCredentialResolvers(ctx, ctx.options),
    adapters: SERVER_PROVIDER_ADAPTERS,
  });
  let registration:
    | Awaited<ReturnType<typeof registerBudgetRpc>>
    | undefined;
  let unsubscribe: (() => void) | undefined;

  try {
    registration = await registerBudgetRpc(ctx, service);
    unsubscribe = service.subscribe(revision => {
      // Events are live-only invalidations; clients re-snapshot on receipt.
      void registration?.events.emit("updated", { revision }).catch(err => {
        console.warn(
          `[budget-maxxer] update event failed: ${err instanceof Error ? err.message : String(err)}`,
        );
      });
    });
    await service.start();
    return async () => {
      unsubscribe?.();
      await service.dispose();
      await registration?.dispose();
    };
  } catch (err) {
    unsubscribe?.();
    // Setup failure must not leak polling, timers, or registrations.
    await service.dispose();
    await registration?.dispose();
    throw err;
  }
}
