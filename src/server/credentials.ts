import type { Plugin } from "@opencode/plugin";
/** Verified from the live OpenCode auth integration list. */
export const OPENCODE_INTEGRATION_ID = "opencode";
export const COPILOT_INTEGRATION_ID = "github-copilot";

export interface CredentialReader {
  /** OpenCode OAuth access token accepted by the documented Go usage endpoint. */
  goApiKey(): Promise<string | null>;
  /** Native Copilot connection first, then explicit environment overrides. */
  copilot(): Promise<string | null>;
}

/**
 * Server-owned credential access. OpenCode and Copilot use their native V2
 * integration connections first; nothing here is exposed through RPC.
 */
export function createCredentialReader(
  ctx: Pick<Plugin.Context, "integration">,
): CredentialReader {
  return {
    async goApiKey() {
      return await integrationAccessToken(ctx, OPENCODE_INTEGRATION_ID)
        ?? process.env.OPENCODE_API_KEY?.trim()
        ?? null;
    },
    async copilot() {
      const access = await integrationAccessToken(ctx, COPILOT_INTEGRATION_ID);
      if (access) return access;
      for (const name of ["GITHUB_TOKEN", "COPILOT_TOKEN", "COPILOT_GITHUB_TOKEN"]) {
        const value = process.env[name]?.trim();
        if (value) return value;
      }
      return null;
    },
  };
}

async function integrationAccessToken(
  ctx: Pick<Plugin.Context, "integration">,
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
    // Native connection unavailable; explicit environment fallback may apply.
    return null;
  }
}
