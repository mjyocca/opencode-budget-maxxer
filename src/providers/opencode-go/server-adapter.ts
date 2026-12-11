import type { ProviderAdapter } from "../../lib/core/provider-adapter.ts";
import type { ServerProviderQuotaData } from "../../lib/core/budget-contract.ts";
import type { CredentialResolverMap } from "../../server/credentials/shared.ts";
import { queryGoRateLimit } from "./go.api.ts";

/** Server-only credential-to-fetch adapter for OpenCode Go quotas. */
export const serverAdapter: ProviderAdapter<
  CredentialResolverMap,
  ServerProviderQuotaData<"opencode-go">
> = {
  resolveCredential: credentials => credentials["opencode-go"](),
  fetch: (credential, options) => queryGoRateLimit(credential, options),
};
