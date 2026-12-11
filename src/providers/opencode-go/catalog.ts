import type { ProviderCatalogEntry } from "../../lib/core/provider-catalog.ts";

export const opencodeGoCatalogEntry = {
  id: "opencode-go",
  displayName: "OpenCode Go",
  aliases: [],
  source: "server-poll",
  quotaKind: "rolling-windows",
  setupHint: "Connect OpenCode or configure a server API key.",
  setupInstructions:
    "Use /connect to connect your OpenCode account, or set OPENCODE_API_KEY in the OpenCode server environment. Budget Maxxer does not collect or store credentials.",
} as const satisfies ProviderCatalogEntry;
