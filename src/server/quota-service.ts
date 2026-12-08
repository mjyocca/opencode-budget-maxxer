import { createHash } from "node:crypto";
import type { Plugin } from "@opencode/plugin";
import {
  SERVER_PROVIDER_IDS,
  isProviderID,
  isServerProviderID,
  type ProviderID,
  type ServerProviderID,
} from "../lib/core/providers.ts";
import type {
  BudgetSnapshot,
  OverrideResult,
  ProviderStatus,
  RefreshResult,
  ServerProviderQuotaData,
  ServerProviderState,
} from "../rpc.ts";
import type { ProviderResult } from "../lib/provider/result-helpers.ts";
import { queryGoRateLimit } from "../providers/opencode-go/go.api.ts";
import { fetchCopilotUsage } from "../providers/copilot/copilot.fetch.ts";
import type { CredentialReader } from "./credentials.ts";
import { readLegacyOverrides, type LegacyOverrides } from "./legacy-import.ts";

export interface ServiceLogger {
  debug(message: string): void;
  warn(message: string): void;
}

const consoleLogger: ServiceLogger = {
  debug: message => console.debug(`[budget-maxxer] ${message}`),
  warn: message => console.warn(`[budget-maxxer] ${message}`),
};

interface FetchOptions {
  timeoutMs: number;
  signal: AbortSignal;
}

export type QuotaFetchers = {
  [ID in ServerProviderID]: (
    credential: string,
    opts: FetchOptions,
  ) => Promise<ProviderResult<ServerProviderQuotaData<ID>>>;
};

export interface QuotaServiceOptions {
  storage: Plugin.Context["storage"];
  credentials: CredentialReader;
  fetchers?: Partial<QuotaFetchers>;
  logger?: ServiceLogger;
  now?: () => number;
  pollIntervalMs?: number;
  fetchTimeoutMs?: number;
  legacyImport?: () => LegacyOverrides | null;
}

export interface QuotaService {
  start(): Promise<void>;
  getSnapshot(sessionID: string): BudgetSnapshot;
  setOverride(sessionID: string, providerID: string | null): Promise<OverrideResult>;
  refresh(providerID?: string): Promise<RefreshResult>;
  subscribe(listener: (revision: number) => void): () => void;
  dispose(): Promise<void>;
}

export class OverridePersistenceError extends Error {
  constructor(readonly sessionID: string) {
    super("Could not persist provider override");
    this.name = "OverridePersistenceError";
  }
}

const OVERRIDES_KEY = "overrides:v1";
const LEGACY_IMPORT_KEY = "legacy-import:v1";
const DEFAULT_POLL_MS = 15_000;
const MAX_POLL_MS = 60_000;
const DEFAULT_FETCH_TIMEOUT_MS = 8_000;

interface ProviderRuntime<ID extends ServerProviderID = ServerProviderID> {
  status: ProviderStatus;
  data: ServerProviderQuotaData<ID> | null;
  updatedAt: number | null;
  error: string | null;
  failures: number;
  fingerprint: string | null;
  timer: ReturnType<typeof setTimeout> | null;
  controller: AbortController | null;
  inflight: Promise<void> | null;
}

type ProviderRuntimeMap = {
  [ID in ServerProviderID]: ProviderRuntime<ID>;
};

/** Redacts credential-shaped substrings before an error reaches RPC or logs. */
function sanitizeError(message: string): string {
  return message
    .replace(/Fe26\.2\*\*[^\s"']*/g, "[redacted]")
    .replace(/Bearer\s+[A-Za-z0-9._\-]+/gi, "Bearer [redacted]")
    .replace(/\b(?:github_pat_|ghp_|gho_)[A-Za-z0-9_]+/g, "[redacted]")
    .slice(0, 300);
}

function fingerprint(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/**
 * Server-owned quota state. One instance per plugin location; per-location
 * polling is intentional (credentials and sessions are location-scoped).
 * Snapshots live in memory; only durable overrides touch ctx.storage.
 */
export function createQuotaService(options: QuotaServiceOptions): QuotaService {
  const {
    storage,
    credentials,
    logger = consoleLogger,
    now = Date.now,
    pollIntervalMs = DEFAULT_POLL_MS,
    fetchTimeoutMs = DEFAULT_FETCH_TIMEOUT_MS,
    legacyImport = readLegacyOverrides,
  } = options;

  const fetchers: QuotaFetchers = {
    "opencode-go": (apiKey, opts) => queryGoRateLimit(apiKey, opts),
    copilot: (token, opts) => fetchCopilotUsage(token, opts),
    ...options.fetchers,
  };

  const states = Object.fromEntries(
    SERVER_PROVIDER_IDS.map(id => [id, {
      status: "loading",
      data: null,
      updatedAt: null,
      error: null,
      failures: 0,
      fingerprint: null,
      timer: null,
      controller: null,
      inflight: null,
    } satisfies ProviderRuntime]),
  ) as ProviderRuntimeMap;

  let overrides: Record<string, ProviderID> = {};
  let revision = 0;
  let disposed = false;
  let startPromise: Promise<void> | null = null;
  let writeQueue: Promise<void> = Promise.resolve();
  const listeners = new Set<(revision: number) => void>();

  function stateFor<ID extends ServerProviderID>(id: ID): ProviderRuntime<ID> {
    return states[id] as ProviderRuntime<ID>;
  }

  function changed() {
    revision += 1;
    for (const listener of listeners) {
      try {
        listener(revision);
      } catch (err) {
        logger.warn(`subscriber failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  /**
   * Visible state for change detection. `updatedAt` is deliberately excluded:
   * refreshing it on an identical poll must not broadcast an invalidation and
   * force every client to re-render.
   */
  function visibleState<ID extends ServerProviderID>(state: ProviderRuntime<ID>) {
    return JSON.stringify([state.status, state.error, state.data]);
  }

  function enqueueOverrideWrite<T>(operation: () => Promise<T>): Promise<T> {
    const result = writeQueue.then(operation);
    // Keep later writes runnable after a failure, while returning the original
    // rejection to the caller that requested this update.
    writeQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  async function resolveCredentialValue(id: ServerProviderID): Promise<string | null> {
    switch (id) {
      case "opencode-go":
        return credentials.goApiKey();
      case "copilot":
        return credentials.copilot();
      default:
        return assertNever(id);
    }
  }

  function schedule<ID extends ServerProviderID>(id: ID) {
    const state = stateFor(id);
    if (disposed) return;
    const delay = Math.min(MAX_POLL_MS, pollIntervalMs * 2 ** Math.min(state.failures, 2));
    state.timer = setTimeout(() => {
      state.timer = null;
      void cycle(id);
    }, delay);
  }

  async function cycle<ID extends ServerProviderID>(id: ID): Promise<void> {
    const state = stateFor(id);
    if (disposed) return;
    if (state.inflight) return state.inflight;
    const run = (async () => {
      try {
        const credential = await resolveCredentialValue(id);
        if (disposed) return;
        const nextFingerprint = credential ? fingerprint(credential) : null;
        if (nextFingerprint !== state.fingerprint) {
          // Account/credential change: never reuse the previous account's data.
          state.fingerprint = nextFingerprint;
          state.data = null;
          state.updatedAt = null;
          state.error = null;
          state.failures = 0;
          state.status = credential ? "loading" : "unconfigured";
          changed();
        }
        if (!credential) {
          if (state.status !== "unconfigured") {
            state.status = "unconfigured";
            state.error = null;
            changed();
          }
          return;
        }
        const controller = new AbortController();
        state.controller = controller;
        const opts: FetchOptions = { timeoutMs: fetchTimeoutMs, signal: controller.signal };
        const result = await fetchers[id](credential, opts);
        state.controller = null;
        if (disposed) return;
        const before = visibleState(state);
        if (result.attempted && result.data) {
          state.data = result.data;
          state.updatedAt = now();
          state.status = "ok";
          state.error = null;
          state.failures = 0;
        } else if (result.error) {
          state.status = "error";
          state.error = sanitizeError(result.error);
          state.failures += 1;
        } else {
          state.status = "unconfigured";
          state.error = null;
        }
        if (visibleState(state) !== before) changed();
      } catch (err) {
        state.controller = null;
        if (disposed) return;
        const before = visibleState(state);
        state.status = "error";
        state.error = sanitizeError(err instanceof Error ? err.message : String(err));
        state.failures += 1;
        if (visibleState(state) !== before) changed();
      } finally {
        state.inflight = null;
        schedule(id);
      }
    })();
    state.inflight = run;
    return run;
  }

  function providerState(id: ServerProviderID): ServerProviderState {
    switch (id) {
      case "opencode-go":
        return stateSnapshot(id, stateFor(id));
      case "copilot":
        return stateSnapshot(id, stateFor(id));
      default:
        return assertNever(id);
    }
  }

  function stateSnapshot<ID extends ServerProviderID>(
    id: ID,
    state: ProviderRuntime<ID>,
  ) {
    const ageStale = state.updatedAt !== null && now() - state.updatedAt > pollIntervalMs * 2;
    return {
      providerID: id,
      status: state.status,
      updatedAt: state.updatedAt,
      stale: (state.status === "error" && state.data !== null) || ageStale,
      error: state.error,
      data: state.data,
    };
  }

  function assertNever(value: never): never {
    throw new Error(`Unhandled provider state: ${String(value)}`);
  }

  async function initialize(): Promise<void> {
    const stored = await storage.get(OVERRIDES_KEY);
    const nextOverrides: Record<string, ProviderID> = {};
    if (stored && typeof stored === "object" && !Array.isArray(stored)) {
      for (const [sessionID, value] of Object.entries(stored)) {
        if (isProviderID(value)) nextOverrides[sessionID] = value;
      }
    }

    const marker = await storage.get(LEGACY_IMPORT_KEY);
    if (!marker && !disposed) {
      const legacy = legacyImport();
      let importedCount = 0;
      if (legacy) {
        for (const [sessionID, provider] of Object.entries(legacy.imported)) {
          if (!nextOverrides[sessionID]) {
            nextOverrides[sessionID] = provider;
            importedCount += 1;
          }
        }
      }
      // Persist imported preferences before the marker. If this write fails,
      // the next startup can retry the migration rather than skipping it.
      if (importedCount > 0) await storage.set(OVERRIDES_KEY, nextOverrides);
      await storage.set(LEGACY_IMPORT_KEY, {
        at: now(),
        imported: importedCount,
        skipped: legacy?.skipped ?? 0,
      });
      logger.debug(`legacy override import: ${importedCount} imported, ${legacy?.skipped ?? 0} skipped`);
    }

    if (disposed) return;
    overrides = nextOverrides;
    changed();
    for (const id of SERVER_PROVIDER_IDS) void cycle(id);
  }

  function start(): Promise<void> {
    if (startPromise) return startPromise;
    if (disposed) return Promise.resolve();
    startPromise = initialize();
    return startPromise;
  }

  return {
    start,

    getSnapshot(sessionID) {
      return {
        revision,
        sessionID,
        override: overrides[sessionID] ?? null,
        providers: SERVER_PROVIDER_IDS.map(providerState),
      };
    },

    async setOverride(sessionID, providerID) {
      if (providerID !== null && !isProviderID(providerID)) {
        throw new Error(`Unknown provider: ${providerID}`);
      }
      await start();
      return enqueueOverrideWrite(async () => {
        if (disposed) throw new Error("Quota service is disposed");
        const currentOverride = overrides[sessionID] ?? null;
        if (currentOverride === providerID) {
          return { revision, override: currentOverride };
        }

        const nextOverrides = { ...overrides };
        if (providerID === null) delete nextOverrides[sessionID];
        else nextOverrides[sessionID] = providerID;

        try {
          await storage.set(OVERRIDES_KEY, nextOverrides);
        } catch {
          throw new OverridePersistenceError(sessionID);
        }

        // Commit in-memory state and publish only after durable storage succeeds.
        overrides = nextOverrides;
        changed();
        return { revision, override: overrides[sessionID] ?? null };
      });
    },

    async refresh(providerID) {
      if (providerID !== undefined && !isProviderID(providerID)) {
        throw new Error(`Unknown provider: ${providerID}`);
      }
      const targets = providerID
        ? isServerProviderID(providerID) ? [providerID] : []
        : [...SERVER_PROVIDER_IDS];
      // Deduplicate: await an in-flight poll instead of starting a second one.
      await Promise.all(targets.map(id => states[id].inflight ?? cycle(id)));
      return { revision };
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    async dispose() {
      if (disposed) return;
      disposed = true;
      for (const id of SERVER_PROVIDER_IDS) {
        const state = states[id];
        if (state.timer) clearTimeout(state.timer);
        state.timer = null;
        state.controller?.abort();
      }
      await Promise.allSettled(
        SERVER_PROVIDER_IDS.map(id => states[id].inflight).filter(Boolean),
      );
      if (startPromise) await Promise.allSettled([startPromise]);
      await writeQueue;
      listeners.clear();
    },
  };
}
