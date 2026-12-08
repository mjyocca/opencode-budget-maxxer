import type { GoCredentials } from "./go.types.ts";

/** Explicit key fallback for V2 when no connected OpenCode integration is available. */
export async function resolveGoCredentials(): Promise<GoCredentials | null> {
  const apiKey = process.env.OPENCODE_API_KEY?.trim();
  return apiKey ? { apiKey } : null;
}

export function getSetupInstructions(): string {
  return [
    "Connect your OpenCode account with /connect, or set OPENCODE_API_KEY in the server environment.",
    "The key must be authorized for OpenCode Go usage.",
  ].join("\n");
}
