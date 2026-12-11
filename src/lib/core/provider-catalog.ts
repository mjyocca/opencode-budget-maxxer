/** Shared metadata contract for providers that can supply budget information. */
interface ProviderCatalogMetadata {
  id: string;
  displayName: string;
  aliases: readonly string[];
  setupHint: string;
  setupInstructions: string;
}

/** Source-specific capabilities prevent unsupported provider combinations. */
export type ProviderCatalogEntry =
  | (ProviderCatalogMetadata & {
    source: "server-poll";
    quotaKind: "rolling-windows" | "interaction-quota";
  })
  | (ProviderCatalogMetadata & {
    source: "tui-usage-limits";
    quotaKind: "workspace-budgets";
  });
