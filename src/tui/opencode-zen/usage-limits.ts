import type { Plugin } from "@opencode/plugin/tui";
import type { ZenUsageLimits } from "../../providers/opencode-zen/budgets.ts";
import { fetchZenLimitsWithNullRetry } from "./budget-loader.ts";

/** TUI adapter for OpenCode's official workspace usage-limits API. */
export function fetchZenUsageLimits(
  context: Plugin.Context,
  signal: AbortSignal,
): Promise<ZenUsageLimits | null> {
  const location = context.location ?? context.data.location.default();
  return fetchZenLimitsWithNullRetry(
    requestSignal => context.client.experimental.usage.limits(
      { location },
      { signal: requestSignal },
    ),
    signal,
  );
}
