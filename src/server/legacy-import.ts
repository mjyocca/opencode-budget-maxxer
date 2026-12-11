import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { getOpencodeRuntimeDirs } from "../lib/core/runtime-paths.ts";
import { normalizeProviderID, type ProviderID } from "../lib/core/providers.ts";

export interface LegacyOverrides {
  imported: Record<string, ProviderID>;
  /** Count of override entries dropped because their provider ID is unknown. */
  skipped: number;
}

/**
 * Read-only port of the legacy cache path discovery. The legacy file transport
 * itself is retired separately; this importer never writes or deletes it.
 */
function legacyCacheCandidates(): string[] {
  const { cacheDir } = getOpencodeRuntimeDirs();
  const home = process.env.HOME ?? process.env.USERPROFILE ?? "";
  const candidates = [join(dirname(cacheDir), "opencode-budget-maxxer")];
  if (process.platform === "darwin") {
    candidates.push(join(home, ".cache", "opencode-budget-maxxer"));
  }
  return candidates;
}

/**
 * Reads durable per-session overrides from the legacy cache, if present.
 * Quota entries are never imported as fresh data. Invalid override IDs are
 * dropped (the legacy reader accepted them). Returns null when no readable
 * legacy cache exists.
 */
export function readLegacyOverrides(): LegacyOverrides | null {
  for (const directory of legacyCacheCandidates()) {
    const path = join(directory, "cache.json");
    if (!existsSync(path)) continue;
    try {
      const data = JSON.parse(readFileSync(path, "utf8")) as {
        sessions?: Record<string, { overrideProvider?: unknown }>;
      };
      const imported: Record<string, ProviderID> = {};
      let skipped = 0;
      for (const [sessionID, state] of Object.entries(data.sessions ?? {})) {
        if (!state || typeof state !== "object") continue;
        if (state.overrideProvider === undefined) continue;
        const provider = normalizeProviderID(
          typeof state.overrideProvider === "string" ? state.overrideProvider : null,
        );
        if (provider) imported[sessionID] = provider;
        else skipped += 1;
      }
      return { imported, skipped };
    } catch {
      return null;
    }
  }
  return null;
}