import type { Plugin } from "@opencode/plugin/tui";
import type { ProviderDataAdapter } from "../../lib/core/provider-adapter.ts";
import { failed, notAttempted, succeeded } from "../../lib/core/provider-result.ts";
import type { ZenUsageLimits } from "../../providers/opencode-zen/budgets.ts";
import { fetchZenLimitsWithNullRetry } from "./budget-loader.ts";

export type ZenUsageLimitsClient = Pick<
  Plugin.Context["client"]["experimental"]["usage"],
  "limits"
>;

type UsageLimitsInput = NonNullable<
  Parameters<ZenUsageLimitsClient["limits"]>[0]
>;

export type UsageLimitsLocation = NonNullable<UsageLimitsInput["location"]>;

export interface ZenUsageLimitsRequest {
  location: UsageLimitsLocation;
  signal: AbortSignal;
}

/** Injected TUI SDK adapter for OpenCode's official workspace usage-limits API. */
export const zenUsageLimitsAdapter: ProviderDataAdapter<
  ZenUsageLimitsClient,
  ZenUsageLimits,
  ZenUsageLimitsRequest
> = {
  async fetch(client, { location, signal }) {
    try {
      const data = await fetchZenLimitsWithNullRetry(
        requestSignal => client.limits(
          { location },
          { signal: requestSignal },
        ),
        signal,
      );
      return data === null ? notAttempted() : succeeded(data);
    } catch (reason) {
      return failed(reason instanceof Error ? reason.message : String(reason));
    }
  },
};
