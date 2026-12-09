import type { Plugin } from "@opencode/plugin";
import { isProviderID } from "../lib/core/providers.ts";
import type { QuotaService } from "./quota-service.ts";
import { OverridePersistenceError } from "./quota-service.ts";
import { BudgetRpc } from "../rpc.ts";

type SessionLocationIssue = "unavailable" | "mismatch" | null;

export async function registerBudgetRpc(
  ctx: Plugin.Context,
  service: QuotaService,
) {
  return await ctx.rpc.register(BudgetRpc, {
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
}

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
