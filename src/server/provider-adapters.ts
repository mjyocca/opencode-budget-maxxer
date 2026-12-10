import type { ServerProviderID } from "../lib/core/providers.ts";
import type { ProviderAdapterMap } from "../lib/core/provider-adapter.ts";
import { fetchCopilotUsage } from "../providers/copilot/copilot.fetch.ts";
import { queryGoRateLimit } from "../providers/opencode-go/go.api.ts";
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
  "opencode-go": {
    resolveCredential: credentials => credentials["opencode-go"](),
    fetch: (credential, options) => queryGoRateLimit(credential, options),
  },
  copilot: {
    resolveCredential: credentials => credentials.copilot(),
    fetch: (credential, options) => fetchCopilotUsage(credential, options),
  },
} satisfies ServerProviderAdapterMap;
