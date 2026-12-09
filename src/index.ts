import { Plugin } from "@opencode/plugin";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import { isProviderID } from "./lib/core/providers.ts";
import { BudgetRpc } from "./rpc.ts";
import { createCredentialReader } from "./server/credentials.ts";
import {
  createQuotaService,
  OverridePersistenceError,
} from "./server/quota-service.ts";
import { SERVER_PROVIDER_ADAPTERS } from "./server/provider-adapters.ts";

type SessionLocationIssue = "unavailable" | "mismatch" | null;

export default Plugin.define({
  id: PLUGIN_ID,
  async setup(ctx) {
    const service = createQuotaService({
      storage: ctx.storage,
      credentials: createCredentialReader(ctx, ctx.options),
      adapters: SERVER_PROVIDER_ADAPTERS,
    });
    let registration:
      | Awaited<ReturnType<typeof ctx.rpc.register<typeof BudgetRpc>>>
      | undefined;
    try {
      registration = await ctx.rpc.register(BudgetRpc, {
        async getSnapshot(input, context) {
          const { sessionID } = input as { sessionID: string };
          await service.start();
          const issue = await sessionLocationIssue(ctx, sessionID, context.signal);
          if (issue === "unavailable") {
            return context.error(
              "session_unavailable",
              "Could not verify the session's location",
              { sessionID },
            );
          }
          if (issue === "mismatch") {
            return context.error(
              "session_location_mismatch",
              "Session does not belong to this plugin location",
              { sessionID },
            );
          }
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
          await service.start();
          const issue = await sessionLocationIssue(ctx, sessionID, context.signal);
          if (issue === "unavailable") {
            return context.error(
              "session_unavailable",
              "Could not verify the session's location",
              { sessionID },
            );
          }
          if (issue === "mismatch") {
            return context.error(
              "session_location_mismatch",
              "Session does not belong to this plugin location",
              { sessionID },
            );
          }
          try {
            return await service.setOverride(sessionID, providerID);
          } catch (error) {
            if (error instanceof OverridePersistenceError) {
              return context.error(
                "persistence_failed",
                "Could not save provider selection",
                { sessionID },
              );
            }
            throw error;
          }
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

async function sessionLocationIssue(
  ctx: Plugin.Context,
  sessionID: string,
  signal?: AbortSignal,
): Promise<SessionLocationIssue> {
  try {
    const session = signal
      ? await ctx.session.get({ sessionID }, { signal })
      : await ctx.session.get({ sessionID });
    return session.location.directory === ctx.location.directory
      ? null
      : "mismatch";
  } catch (error) {
    if (signal?.aborted) throw error;
    return "unavailable";
  }
}
