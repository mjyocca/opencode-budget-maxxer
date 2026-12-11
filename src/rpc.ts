import { Rpc } from "@opencode/plugin/rpc";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import {
  PROVIDER_IDS,
  SERVER_PROVIDER_CATALOG,
  type ServerProviderDescriptor,
} from "./lib/core/providers.ts";
import type {
  ProviderStatus,
  ServerProviderState,
} from "./lib/core/budget-contract.ts";
import type { ProviderID } from "./lib/core/providers.ts";

export type {
  BudgetSnapshot,
  OverrideResult,
  ProviderState,
  ProviderStatus,
  QuotaData,
  RefreshResult,
  ServerProviderQuotaData,
  ServerProviderState,
  UpdatedEvent,
} from "./lib/core/budget-contract.ts";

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
        unsupported_provider: {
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
