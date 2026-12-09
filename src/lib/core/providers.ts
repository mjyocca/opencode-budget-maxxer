/**
 * Composed, dependency-free provider metadata for the server service and TUI.
 * Provider-owned entries contain no credentials, polling, or initialization.
 */
import type { ProviderCatalogEntry } from "./provider-catalog.ts";
import { copilotCatalogEntry } from "../../providers/copilot/catalog.ts";
import { opencodeGoCatalogEntry } from "../../providers/opencode-go/catalog.ts";
import { opencodeZenCatalogEntry } from "../../providers/opencode-zen/catalog.ts";

export const PROVIDER_CATALOG = [
  opencodeGoCatalogEntry,
  opencodeZenCatalogEntry,
  copilotCatalogEntry,
] as const satisfies readonly ProviderCatalogEntry[];

export type ProviderDescriptor = (typeof PROVIDER_CATALOG)[number];
export type ProviderID = ProviderDescriptor["id"];
export type ServerProviderDescriptor = Extract<
  ProviderDescriptor,
  { source: "server-poll" }
>;
export type ServerProviderID = ServerProviderDescriptor["id"];

export function indexProviderCatalog<
  const Catalog extends readonly ProviderCatalogEntry[],
>(catalog: Catalog) {
  type CatalogProvider = Catalog[number];
  type CatalogProviderID = CatalogProvider["id"];
  type CatalogServerProvider = Extract<CatalogProvider, { source: "server-poll" }>;

  const serverCatalog = catalog.filter(
    (provider): provider is CatalogServerProvider => provider.source === "server-poll",
  );
  return {
    ids: catalog.map(provider => provider.id) as CatalogProviderID[],
    serverCatalog,
    serverIDs: serverCatalog.map(provider => provider.id) as CatalogServerProvider["id"][],
    labels: Object.fromEntries(
      catalog.map(({ id, displayName }) => [id, displayName]),
    ) as Record<CatalogProviderID, string>,
    aliases: Object.fromEntries(
      catalog.flatMap(({ id, aliases }) => [
        [id, id],
        ...aliases.map(alias => [alias, id]),
      ]),
    ) as Record<string, CatalogProviderID>,
  };
}

const catalogIndex = indexProviderCatalog(PROVIDER_CATALOG);

export const SERVER_PROVIDER_CATALOG = catalogIndex.serverCatalog;

export const PROVIDER_IDS: readonly ProviderID[] = catalogIndex.ids;
export const SERVER_PROVIDER_IDS: readonly ServerProviderID[] = catalogIndex.serverIDs;

const providersByID = Object.fromEntries(
  PROVIDER_CATALOG.map(provider => [provider.id, provider]),
) as Readonly<Record<ProviderID, ProviderDescriptor>>;

export const PROVIDER_LABELS: Readonly<Record<ProviderID, string>> = catalogIndex.labels;

/** Maps canonical IDs and host/legacy aliases to canonical provider descriptors. */
export const PROVIDER_ALIASES: Readonly<Record<string, ProviderID>> = catalogIndex.aliases;

export function getProviderDescriptor(id: ProviderID): ProviderDescriptor {
  return providersByID[id];
}

export function isProviderID(value: unknown): value is ProviderID {
  return typeof value === "string" && Object.hasOwn(providersByID, value);
}

export function isServerProviderID(value: unknown): value is ServerProviderID {
  return typeof value === "string" && SERVER_PROVIDER_IDS.some(id => id === value);
}

/** Maps a host provider ID (or alias) to a canonical quota provider, or null. */
export function normalizeProviderID(id: string | null | undefined): ProviderID | null {
  if (!id || !Object.hasOwn(PROVIDER_ALIASES, id)) return null;
  return PROVIDER_ALIASES[id] ?? null;
}

/**
 * Parses a `/budget:show` argument. Accepts canonical IDs, the legacy
 * underscore substitution for hyphenated IDs, and `auto`/`__auto__`.
 * Returns "auto" for follow-model, a canonical ID for a pin, or null if unknown.
 */
export function parseProviderArgument(arg: string): ProviderID | "auto" | null {
  const value = arg.trim();
  if (!value) return null;
  if (value === "auto" || value === "__auto__") return "auto";
  return normalizeProviderID(value.replaceAll("_", "-"));
}
