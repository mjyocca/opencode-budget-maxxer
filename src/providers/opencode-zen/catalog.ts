import type { ProviderCatalogEntry } from "../../lib/core/provider-catalog.ts";

export const opencodeZenCatalogEntry = {
  id: "opencode",
  displayName: "OpenCode Zen budgets",
  aliases: [],
  source: "tui-usage-limits",
  quotaKind: "workspace-budgets",
  setupHint: "Connect OpenCode; workspace budgets are required.",
  setupInstructions:
    "Use /connect to connect your OpenCode account. Zen budgets appear when budgets are configured for that workspace.",
} as const satisfies ProviderCatalogEntry;
