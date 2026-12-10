import {
  SERVER_PROVIDER_IDS,
  type ServerProviderID,
} from "../lib/core/providers.ts";
import { credentialProvider as copilotCredentialProvider } from "../providers/copilot/credentials.ts";
import { credentialProvider as goCredentialProvider } from "../providers/opencode-go/credentials.ts";
import {
  type CredentialContext,
  type CredentialOptions,
  type CredentialProvider,
  type CredentialResolverMap,
} from "./credentials/shared.ts";

export type { CredentialResolverMap } from "./credentials/shared.ts";

type CredentialProviderMap = {
  [ID in ServerProviderID]: CredentialProvider;
};

const CREDENTIAL_PROVIDERS = {
  "opencode-go": goCredentialProvider,
  copilot: copilotCredentialProvider,
} satisfies CredentialProviderMap;

/**
 * Compose provider-specific credential policies for the server adapters.
 * Credentials stay server-owned and are never exposed through RPC.
 */
export function createCredentialResolvers(
  ctx: CredentialContext,
  options: CredentialOptions = {},
): CredentialResolverMap {
  const entries = SERVER_PROVIDER_IDS.map(id => [
    id,
    () => CREDENTIAL_PROVIDERS[id].resolve(ctx, options),
  ] as const);

  // The provider registry is complete by type; Object.fromEntries loses its
  // mapped keys, but each server ID is retained as a bound resolver.
  return Object.fromEntries(entries) as CredentialResolverMap;
}
