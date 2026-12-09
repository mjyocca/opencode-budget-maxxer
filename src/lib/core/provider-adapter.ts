import type { ProviderResult } from "./provider-result.ts";

/** Request context shared by provider fetchers and their orchestration layer. */
export interface ProviderFetchOptions {
  timeoutMs: number;
  signal: AbortSignal;
}

/**
 * Provider port: dependencies are supplied by the owning composition root;
 * provider implementations never discover credentials or initialize a host.
 */
export interface ProviderAdapter<Dependencies, Data> {
  resolveCredential(dependencies: Dependencies): Promise<string | null>;
  fetch(
    credential: string,
    options: ProviderFetchOptions,
  ): Promise<ProviderResult<Data>>;
}

/** Preserve each provider ID's distinct payload type in a composed registry. */
export type ProviderAdapterMap<
  IDs extends string,
  Dependencies,
  DataByID extends Record<IDs, unknown>,
> = {
  [ID in IDs]: ProviderAdapter<Dependencies, DataByID[ID]>;
};
