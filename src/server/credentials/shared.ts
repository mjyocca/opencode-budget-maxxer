import type { Plugin } from "@opencode/plugin";
import type { ServerProviderID } from "../../lib/core/providers.ts";

export type CredentialContext = Pick<Plugin.Context, "integration">;
export type CredentialOptions = Readonly<Record<string, unknown>>;
export type CredentialResolver = () => Promise<string | null>;
export type CredentialResolverMap = {
  [ID in ServerProviderID]: CredentialResolver;
};

/** Provider-owned credential policy, bound to the server context at composition. */
export interface CredentialProvider {
  resolve(
    ctx: CredentialContext,
    options: CredentialOptions,
  ): Promise<string | null>;
}

/** Resolve a usable bearer access token from an active native integration. */
export async function integrationAccessToken(
  ctx: CredentialContext,
  integrationID: string,
): Promise<string | null> {
  try {
    const connection = await ctx.integration.connection.active(integrationID);
    if (!connection) return null;
    const credential = await ctx.integration.connection.resolve(connection);
    if (!credential || !("access" in credential) ||
      typeof credential.access !== "string" || !credential.access) return null;
    const expires = "expires" in credential ? credential.expires : undefined;
    if (typeof expires === "number" && expires > 0 && expires <= Date.now()) return null;
    return credential.access;
  } catch {
    // Native connection unavailable; provider-specific environment fallback may apply.
    return null;
  }
}
