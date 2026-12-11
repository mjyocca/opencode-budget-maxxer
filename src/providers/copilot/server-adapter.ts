import type { ProviderAdapter } from "../../lib/core/provider-adapter.ts";
import type { ServerProviderQuotaData } from "../../lib/core/budget-contract.ts";
import type { CredentialResolverMap } from "../../server/credentials/shared.ts";
import { fetchCopilotUsage } from "./copilot.fetch.ts";

/** Server-only credential-to-fetch adapter for Copilot quota. */
export const serverAdapter: ProviderAdapter<
  CredentialResolverMap,
  ServerProviderQuotaData<"copilot">
> = {
  resolveCredential: credentials => credentials.copilot(),
  fetch: (credential, options) => fetchCopilotUsage(credential, options),
};
