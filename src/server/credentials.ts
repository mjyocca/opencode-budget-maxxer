import type { ServerProviderID } from "../lib/core/providers.ts";
import { credentialProvider as copilotCredentialProvider } from "../providers/copilot/credentials.ts";
import { credentialProvider as goCredentialProvider } from "../providers/opencode-go/credentials.ts";
import {
  type CredentialContext,
  type CredentialOptions,
  type CredentialProvider,
  type CredentialResolver,
} from "./credentials/shared.ts";

/** One server-side credential resolver for every provider polled by the service. */
export type CredentialResolverMap = {
  [ID in ServerProviderID]: CredentialResolver;
};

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
  return {
    "opencode-go": () => CREDENTIAL_PROVIDERS["opencode-go"].resolve(ctx, options),
    copilot: () => CREDENTIAL_PROVIDERS.copilot.resolve(ctx, options),
  } satisfies CredentialResolverMap;
}
