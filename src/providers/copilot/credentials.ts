import {
  integrationAccessToken,
  type CredentialProvider,
} from "../../server/credentials/shared.ts";

export const COPILOT_INTEGRATION_ID = "github-copilot";

const COPILOT_TOKEN_ENV_NAMES = [
  "GITHUB_TOKEN",
  "COPILOT_TOKEN",
  "COPILOT_GITHUB_TOKEN",
] as const;
type CopilotTokenEnvName = (typeof COPILOT_TOKEN_ENV_NAMES)[number];

/** Native Copilot connection, configured environment name, then legacy fallbacks. */
export const credentialProvider = {
  async resolve(ctx, options) {
    const access = await integrationAccessToken(ctx, COPILOT_INTEGRATION_ID);
    if (access) return access;

    const preferredName = copilotTokenEnvName(options.copilotTokenEnv);
    if (preferredName) {
      const preferred = process.env[preferredName]?.trim();
      if (preferred) return preferred;
    }

    for (const name of COPILOT_TOKEN_ENV_NAMES) {
      if (name === preferredName) continue;
      const value = process.env[name]?.trim();
      if (value) return value;
    }
    return null;
  },
} satisfies CredentialProvider;

function copilotTokenEnvName(value: unknown): CopilotTokenEnvName | null {
  return typeof value === "string" &&
    (COPILOT_TOKEN_ENV_NAMES as readonly string[]).includes(value)
    ? value as CopilotTokenEnvName
    : null;
}
