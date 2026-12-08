/**
 * Shared provider metadata for the server service and the TUI.
 * No credentials, polling, or server initialization belongs here.
 */

export const PROVIDER_IDS = ["opencode-go", "opencode", "copilot"] as const;
export type ProviderID = (typeof PROVIDER_IDS)[number];

export const PROVIDER_LABELS: Readonly<Record<ProviderID, string>> = {
  "opencode-go": "OpenCode Go",
  opencode: "OpenCode Zen budgets",
  copilot: "GitHub Copilot",
};

/** Normalizes OpenCode provider IDs and legacy Copilot aliases to canonical IDs. */
export const PROVIDER_ALIASES: Readonly<Record<string, ProviderID>> = {
  "opencode-go": "opencode-go",
  opencode: "opencode",
  copilot: "copilot",
  "github-copilot": "copilot",
  "copilot-chat": "copilot",
  "github-copilot-chat": "copilot",
};

export function isProviderID(value: unknown): value is ProviderID {
  return typeof value === "string" && (PROVIDER_IDS as readonly string[]).includes(value);
}

/** Maps a host provider ID (or alias) to a canonical quota provider, or null. */
export function normalizeProviderID(id: string | null | undefined): ProviderID | null {
  if (!id) return null;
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
