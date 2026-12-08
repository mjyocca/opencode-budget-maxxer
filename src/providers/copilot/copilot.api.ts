import { failed, notAttempted } from "../../lib/provider/result-helpers.ts";
import type { ProviderResult } from "../../lib/provider/result-helpers.ts";
import { resolveCopilotToken } from "./copilot.auth.ts";
import { fetchCopilotUsage } from "./copilot.fetch.ts";
import type { CopilotUsage } from "./copilot.types.ts";

/**
 * Legacy entrypoint: resolves the token from env/config/auth-file sources,
 * then delegates to the pure fetch core. The V2 server service resolves
 * credentials itself and calls fetchCopilotUsage directly.
 */
export async function queryCopilotUsage(
  opts?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<ProviderResult<CopilotUsage>> {
  let token: string | null;
  try {
    token = await resolveCopilotToken();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return failed(`GitHub Copilot: ${msg}`);
  }
  if (!token) return notAttempted();
  return fetchCopilotUsage(token, opts);
}