import { Rpc } from "@opencode/plugin/rpc";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import {
  PROVIDER_IDS,
  SERVER_PROVIDER_CATALOG,
  type ProviderID,
  type ServerProviderDescriptor,
} from "./lib/core/providers.ts";
import type { GoRateLimit } from "./providers/opencode-go/go.types.ts";
import type { CopilotUsage } from "./providers/copilot/copilot.types.ts";

/** Provider-specific quota payload. Shapes are produced by the server parsers. */
export type QuotaData = NonNullable<ServerProviderState["data"]>;

export type ProviderStatus = "ok" | "loading" | "unconfigured" | "error";

type QuotaForKind<Kind extends ServerProviderDescriptor["quotaKind"]> =
  Kind extends "rolling-windows" ? GoRateLimit
    : Kind extends "interaction-quota" ? CopilotUsage
      : never;

/** Server-polled states are discriminated by provider and retain their quota meaning. */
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

const nullable = (schema: Record<string, unknown>) => ({
  anyOf: [schema, { type: "null" }],
});

const goWindowSchema = {
  type: "object",
  properties: {
    usagePercent: { type: "number" },
    resetInSec: { type: "number" },
    limited: { type: "boolean" },
  },
  required: ["usagePercent", "resetInSec", "limited"],
  additionalProperties: false,
} as const;

const copilotQuotaSnapshotSchema = {
  type: "object",
  properties: {
    entitlement: { type: "number" },
    remaining: { type: "number" },
    quota_remaining: { type: "number" },
    percent_remaining: { type: "number" },
    unlimited: { type: "boolean" },
    has_quota: { type: "boolean" },
    overage_permitted: { type: "boolean" },
  },
  required: ["entitlement", "remaining", "percent_remaining", "unlimited"],
  additionalProperties: false,
} as const;

const quotaPayloadSchemas = {
  "rolling-windows": {
    type: "object",
    properties: {
      rolling5h: nullable(goWindowSchema),
      weekly: nullable(goWindowSchema),
      monthly: nullable(goWindowSchema),
    },
    required: ["rolling5h", "weekly", "monthly"],
    additionalProperties: false,
  },
  "interaction-quota": {
    type: "object",
    properties: {
      plan: { type: "string" },
      tokenBasedBilling: { type: "boolean" },
      quotaResetDate: nullable({ type: "string" }),
      premiumInteractions: nullable(copilotQuotaSnapshotSchema),
      chat: nullable(copilotQuotaSnapshotSchema),
      completions: nullable(copilotQuotaSnapshotSchema),
      organizations: { type: "array", items: { type: "string" } },
      unlimited: { type: "boolean" },
    },
    required: [
      "plan",
      "tokenBasedBilling",
      "quotaResetDate",
      "premiumInteractions",
      "chat",
      "completions",
      "organizations",
      "unlimited",
    ],
    additionalProperties: false,
  },
} as const satisfies Record<
  ServerProviderDescriptor["quotaKind"],
  Record<string, unknown>
>;

const providerStateSchemas = SERVER_PROVIDER_CATALOG.map(provider => ({
  type: "object",
  properties: {
    providerID: { const: provider.id },
    status: { type: "string", enum: ["ok", "loading", "unconfigured", "error"] },
    updatedAt: nullable({ type: "number" }),
    stale: { type: "boolean" },
    error: nullable({ type: "string" }),
    data: nullable(quotaPayloadSchemas[provider.quotaKind]),
  },
  required: ["providerID", "status", "updatedAt", "stale", "error", "data"],
  additionalProperties: false,
}));

const providerIDSchema = { type: "string", enum: [...PROVIDER_IDS] } as const;

const snapshotSchema = {
  type: "object",
  properties: {
    revision: { type: "number" },
    sessionID: { type: "string" },
    override: nullable(providerIDSchema),
    providers: {
      type: "array",
      items: { oneOf: providerStateSchemas },
    },
  },
  required: ["revision", "sessionID", "override", "providers"],
  additionalProperties: false,
} as const;

const revisionSchema = {
  type: "object",
  properties: { revision: { type: "number" } },
  required: ["revision"],
  additionalProperties: false,
} as const;

/**
 * Shared validated contract between the server quota service and TUI clients.
 * JSON Schema keeps the published graph dependency-free; the host validates
 * every method input/output and event payload at the boundary.
 */
export const BudgetRpc = Rpc.define({
  id: PLUGIN_ID,
  methods: {
    getSnapshot: {
      input: {
        type: "object",
        properties: { sessionID: { type: "string", minLength: 1 } },
        required: ["sessionID"],
        additionalProperties: false,
      },
      output: snapshotSchema,
      errors: {
        session_unavailable: {
          type: "object",
          properties: { sessionID: { type: "string" } },
          required: ["sessionID"],
          additionalProperties: false,
        },
        session_location_mismatch: {
          type: "object",
          properties: { sessionID: { type: "string" } },
          required: ["sessionID"],
          additionalProperties: false,
        },
      },
    },
    setOverride: {
      input: {
        type: "object",
        properties: {
          sessionID: { type: "string", minLength: 1 },
          providerID: nullable({ type: "string" }),
        },
        required: ["sessionID", "providerID"],
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          revision: { type: "number" },
          override: nullable(providerIDSchema),
        },
        required: ["revision", "override"],
        additionalProperties: false,
      },
      errors: {
        invalid_provider: {
          type: "object",
          properties: { providerID: { type: "string" } },
          required: ["providerID"],
          additionalProperties: false,
        },
        persistence_failed: {
          type: "object",
          properties: { sessionID: { type: "string" } },
          required: ["sessionID"],
          additionalProperties: false,
        },
        session_unavailable: {
          type: "object",
          properties: { sessionID: { type: "string" } },
          required: ["sessionID"],
          additionalProperties: false,
        },
        session_location_mismatch: {
          type: "object",
          properties: { sessionID: { type: "string" } },
          required: ["sessionID"],
          additionalProperties: false,
        },
      },
    },
    refresh: {
      input: {
        type: "object",
        properties: { providerID: { type: "string" } },
        additionalProperties: false,
      },
      output: revisionSchema,
      errors: {
        unknown_provider: {
          type: "object",
          properties: { providerID: { type: "string" } },
          required: ["providerID"],
          additionalProperties: false,
        },
      },
    },
  },
  events: {
    /** Live-only invalidation: clients re-snapshot when revision advances. */
    updated: { schema: revisionSchema },
  },
});
