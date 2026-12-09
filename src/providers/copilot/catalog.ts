import type { ProviderCatalogEntry } from "../../lib/core/provider-catalog.ts";

export const copilotCatalogEntry = {
  id: "copilot",
  displayName: "GitHub Copilot",
  aliases: ["github-copilot", "copilot-chat", "github-copilot-chat"],
  source: "server-poll",
  quotaKind: "interaction-quota",
  setupHint: "Connect GitHub Copilot (preferred), or configure a PAT in the server environment.",
  setupInstructions:
    "Use /connect to connect GitHub Copilot (preferred). For a PAT fallback on the shared service, set the token in the service environment with `opencode service set env COPILOT_TOKEN \"$COPILOT_TOKEN\"`, then run `opencode service restart`. The copilotTokenEnv plugin option selects which supported variable name to prefer. This stores the token in local service configuration; treat it as sensitive. Budget Maxxer does not collect or store credentials.",
} as const satisfies ProviderCatalogEntry;
