import { fetchWithTimeout } from "../../lib/http/fetch.ts";
import { tryFetch, type ProviderResult } from "../../lib/core/provider-result.ts";
import type { CopilotUsage } from "./copilot.types.ts";
import { parseCopilotUsage } from "./copilot.parse.ts";

const BASE = "https://api.github.com";

/**
 * Fetches Copilot quota with an explicit token. Credential resolution belongs
 * to the caller, keeping this module free of auth-file/config dependencies.
 */
export async function fetchCopilotUsage(
  token: string,
  opts?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<ProviderResult<CopilotUsage>> {
  return tryFetch(async () => {
    if (!token) return null;

    const timeout = opts?.timeoutMs ?? 8000;

    const res = await fetchWithTimeout(
      `${BASE}/copilot_internal/user`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/json",
          "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) BudgetMaxxer/1.0",
        },
        signal: opts?.signal,
      },
      timeout,
    );

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error("GitHub Copilot authentication failed. Refresh your token.");
      }
      throw new Error(`GitHub Copilot request failed with HTTP ${res.status}.`);
    }

    return parseCopilotUsage(await res.json());
  }, "GitHub Copilot");
}
