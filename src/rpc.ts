import { Rpc } from "@opencode/plugin/rpc";
import { PLUGIN_ID } from "./lib/core/constants.ts";
import type { GoRateLimit } from "./providers/opencode-go/go.types.ts";
import type { CopilotUsage } from "./providers/copilot/copilot.types.ts";

/** Provider-specific quota payload. Shapes are produced by the server parsers. */
export type QuotaData = GoRateLimit | CopilotUsage;

export type ProviderStatus = "ok" | "loading" | "unconfigured" | "error";

export interface ProviderState {
  providerID: string;
  status: ProviderStatus;
  /** Epoch ms of the last successful fetch; null when never fetched. */
  updatedAt: number | null;
  /** True when the last poll failed or data is older than two poll intervals. */
  stale: boolean;
  /** Sanitized last error message; never contains credentials. */
  error: string | null;
  data: QuotaData | null;
}

export interface BudgetSnapshot {
  revision: number;
  sessionID: string;
  /** Durable per-session pin; null means follow the selected model. */
  override: string | null;
  providers: ProviderState[];
}

export interface OverrideResult {
  revision: number;
  override: string | null;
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

const providerStateSchema = {
  type: "object",
  properties: {
    providerID: { type: "string" },
    status: { type: "string", enum: ["ok", "loading", "unconfigured", "error"] },
    updatedAt: nullable({ type: "number" }),
    stale: { type: "boolean" },
    error: nullable({ type: "string" }),
    // Parser-produced quota payloads; validated as objects at the boundary.
    data: nullable({ type: "object" }),
  },
  required: ["providerID", "status", "updatedAt", "stale", "error", "data"],
  additionalProperties: false,
} as const;

const snapshotSchema = {
  type: "object",
  properties: {
    revision: { type: "number" },
    sessionID: { type: "string" },
    override: nullable({ type: "string" }),
    providers: { type: "array", items: providerStateSchema },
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
          override: nullable({ type: "string" }),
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
