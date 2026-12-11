/** @jsxImportSource @opentui/solid */

import type { ResolvedTheme } from "@opencode/theme/tui";
import { PROVIDER_LABELS } from "../../lib/core/providers.ts";
import type { ServerProviderState } from "../../lib/core/budget-contract.ts";
import { CopilotQuota } from "./CopilotQuota.tsx";
import { GoQuota } from "./GoQuota.tsx";

function unavailableMessage(provider: ServerProviderState): string {
  const label = PROVIDER_LABELS[provider.providerID];
  if (provider.status === "loading") return `Loading ${label} quota…`;
  if (provider.status === "unconfigured") return `${label} is not configured.`;
  return provider.error ?? `${label} quota unavailable.`;
}

export function ServerProviderQuota(props: {
  provider: ServerProviderState;
  theme: ResolvedTheme;
}) {
  switch (props.provider.providerID) {
    case "opencode-go":
      return props.provider.data
        ? <GoQuota data={props.provider.data} theme={props.theme} />
        : <text fg={props.theme.text.muted}>{unavailableMessage(props.provider)}</text>;
    case "copilot":
      return props.provider.data
        ? <CopilotQuota data={props.provider.data} theme={props.theme} />
        : <text fg={props.theme.text.muted}>{unavailableMessage(props.provider)}</text>;
    default:
      return assertNever(props.provider);
  }
}

function assertNever(value: never): never {
  throw new Error(`Unhandled server provider state: ${String(value)}`);
}
