import {
  integrationAccessToken,
  type CredentialProvider,
} from "../../server/credentials/shared.ts";

/** Verified from the live OpenCode auth integration list. */
export const OPENCODE_INTEGRATION_ID = "opencode";

/** Go quota uses the OpenCode OAuth access token before the explicit API key. */
export const credentialProvider = {
  async resolve(ctx, _options) {
    return await integrationAccessToken(ctx, OPENCODE_INTEGRATION_ID)
      ?? process.env.OPENCODE_API_KEY?.trim()
      ?? null;
  },
} satisfies CredentialProvider;
