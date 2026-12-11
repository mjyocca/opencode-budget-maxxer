import type { Plugin } from "@opencode/plugin";
import { isProviderID, isServerProviderID } from "../lib/core/providers.ts";
import type { QuotaService } from "./quota-service.ts";
import { OverridePersistenceError } from "./quota-service.ts";
import { BudgetRpc } from "../rpc.ts";

type SessionLocationError =
  | {
    code: "session_unavailable";
    message: "Could not verify the session's location";
  }
  | {
    code: "session_location_mismatch";
    message: "Session does not belong to this plugin location";
  };

export async function registerBudgetRpc(
  ctx: Plugin.Context,
  service: QuotaService,
) {
  return await ctx.rpc.register(BudgetRpc, {
    async getSnapshot(input, context) {
      const { sessionID } = input as { sessionID: string };
      await service.start();
      const issue = await sessionLocationError(ctx, sessionID, context.signal);
      if (issue) return context.error(issue.code, issue.message, { sessionID });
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
      const issue = await sessionLocationError(ctx, sessionID, context.signal);
      if (issue) return context.error(issue.code, issue.message, { sessionID });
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
      if (providerID !== undefined && !isServerProviderID(providerID)) {
        return context.error(
          "unsupported_provider",
          "Provider refresh is managed by the TUI",
          { providerID },
        );
      }
      return service.refresh(providerID);
    },
  });
}

async function sessionLocationError(
  ctx: Plugin.Context,
  sessionID: string,
  signal?: AbortSignal,
): Promise<SessionLocationError | null> {
  try {
    const session = signal
      ? await ctx.session.get({ sessionID }, { signal })
      : await ctx.session.get({ sessionID });
    return session.location.directory === ctx.location.directory
      ? null
      : {
        code: "session_location_mismatch",
        message: "Session does not belong to this plugin location",
      };
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      code: "session_unavailable",
      message: "Could not verify the session's location",
    };
  }
}
