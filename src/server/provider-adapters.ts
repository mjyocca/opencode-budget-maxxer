import type { ServerProviderID } from "../lib/core/providers.ts";
import type { ProviderAdapterMap } from "../lib/core/provider-adapter.ts";
import { serverAdapter as copilotServerAdapter } from "../providers/copilot/server-adapter.ts";
import { serverAdapter as goServerAdapter } from "../providers/opencode-go/server-adapter.ts";
import type { CredentialResolverMap } from "./credentials.ts";
import type { ServerProviderQuotaData } from "../lib/core/budget-contract.ts";

type ServerProviderDataByID = {
  [ID in ServerProviderID]: ServerProviderQuotaData<ID>;
};

/** Server specialization of the reusable provider-adapter port. */
export type ServerProviderAdapterMap = ProviderAdapterMap<
  ServerProviderID,
  CredentialResolverMap,
  ServerProviderDataByID
>;

/**
 * Server-only provider composition. Keep credentials and network access out of
 * the shared catalog; the quota service owns common polling and state behavior.
 */
export const SERVER_PROVIDER_ADAPTERS = {
  "opencode-go": goServerAdapter,
  copilot: copilotServerAdapter,
} satisfies ServerProviderAdapterMap;
