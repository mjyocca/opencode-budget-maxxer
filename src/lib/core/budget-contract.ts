import type { ProviderID, ServerProviderDescriptor } from "./providers.ts";
import type { CopilotUsage } from "../../providers/copilot/copilot.types.ts";
import type { GoRateLimit } from "../../providers/opencode-go/go.types.ts";

export type ProviderStatus = "ok" | "loading" | "unconfigured" | "error";

type QuotaForKind<Kind extends ServerProviderDescriptor["quotaKind"]> =
  Kind extends "rolling-windows" ? GoRateLimit
    : Kind extends "interaction-quota" ? CopilotUsage
      : never;

/** Server-polled states retain each provider's distinct quota data type. */
export type ServerProviderState = {
  [Descriptor in ServerProviderDescriptor as Descriptor["id"]]: {
    providerID: Descriptor["id"];
    status: ProviderStatus;
    /** Epoch ms of the last successful fetch; null when never fetched. */
    updatedAt: number | null;
    /** True when the last poll failed or data is older than two poll intervals. */
    stale: boolean;
    /** Sanitized last error message; never contains credentials. */
    error: string | null;
    data: QuotaForKind<Descriptor["quotaKind"]> | null;
  };
}[ServerProviderDescriptor["id"]];

export type ServerProviderQuotaData<ID extends ServerProviderDescriptor["id"]> =
  QuotaForKind<Extract<ServerProviderDescriptor, { id: ID }>["quotaKind"]>;

/** Retained as a public type alias; TUI-owned providers are not RPC states. */
export type ProviderState = ServerProviderState;
export type QuotaData = NonNullable<ServerProviderState["data"]>;

export interface BudgetSnapshot {
  revision: number;
  sessionID: string;
  /** Durable per-session pin; null means follow the selected model. */
  override: ProviderID | null;
  providers: ServerProviderState[];
}

export interface OverrideResult {
  revision: number;
  override: ProviderID | null;
}

export interface RefreshResult {
  revision: number;
}

export interface UpdatedEvent {
  revision: number;
}
