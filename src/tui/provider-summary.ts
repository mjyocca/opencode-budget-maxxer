import {
  getProviderDescriptor,
  normalizeProviderID,
  PROVIDER_IDS,
  type ProviderID,
} from "../lib/core/providers.ts";
import type { BudgetSnapshot, ServerProviderState } from "../rpc.ts";
import type { ZenBudgetSummary } from "./renderers.tsx";

export interface ZenBudgetViewModel {
  loaded: boolean;
  accountAvailable: boolean;
  error: string | null;
  budgets: readonly ZenBudgetSummary[];
}

export function getSelectedProviderID(
  snapshot: BudgetSnapshot | null,
  modelProviderID: string | null,
): ProviderID | null {
  if (!snapshot) return null;
  return snapshot.override
    ? normalizeProviderID(snapshot.override)
    : normalizeProviderID(modelProviderID);
}

export function summarizeZenBudgets(zen: ZenBudgetViewModel): string {
  if (zen.error) return "Could not load budgets";
  if (!zen.loaded) return "Loading budgets…";
  if (!zen.accountAvailable) return "Account unavailable · connect with /connect";
  if (zen.budgets.length === 0) return "No budgets configured";
  const peak = Math.max(...zen.budgets.map(budget =>
    budget.limit > 0
      ? Math.min(100, Math.max(0, Math.round((budget.spent / budget.limit) * 100)))
      : 0,
  ));
  return `${zen.budgets.length} budget${zen.budgets.length === 1 ? "" : "s"} · peak ${peak}% used`;
}

export function summarizeServerProvider(provider: ServerProviderState): string {
  let summary: string;
  switch (provider.providerID) {
    case "opencode-go": {
      const windows: string[] = [];
      if (provider.data?.rolling5h) {
        windows.push(
          `5h ${Math.round(Math.min(100, Math.max(0, provider.data.rolling5h.usagePercent)))}%`,
        );
      }
      if (provider.data?.weekly) {
        windows.push(
          `week ${Math.round(Math.min(100, Math.max(0, provider.data.weekly.usagePercent)))}%`,
        );
      }
      if (provider.data?.monthly) {
        windows.push(
          `month ${Math.round(Math.min(100, Math.max(0, provider.data.monthly.usagePercent)))}%`,
        );
      }
      summary = windows.length > 0 ? windows.join(" · ") : "No quota windows";
      break;
    }
    case "copilot":
      if (provider.data?.unlimited) {
        summary = "Unlimited";
      } else if (provider.data?.premiumInteractions) {
        const remaining = Math.min(
          100,
          Math.max(0, provider.data.premiumInteractions.percent_remaining),
        );
        summary =
          `Premium ${Math.round(100 - remaining)}% used · ${provider.data.premiumInteractions.remaining} left`;
      } else {
        summary = "Premium quota unavailable";
      }
      break;
    default:
      return assertNever(provider);
  }
  return provider.stale ? `${summary} · stale` : summary;
}

export function summarizeProvider(
  providerID: ProviderID,
  snapshot: BudgetSnapshot | null,
  zen: ZenBudgetViewModel,
): string {
  if (getProviderDescriptor(providerID).quotaKind === "workspace-budgets") {
    return summarizeZenBudgets(zen);
  }

  const provider = snapshot?.providers.find(item => item.providerID === providerID);
  if (!provider) return "Quota data unavailable";
  if (!provider.data) {
    if (provider.status === "loading") return "Loading quota…";
    if (provider.status === "unconfigured") return "Not configured";
    return provider.error ?? "Quota unavailable";
  }
  return summarizeServerProvider(provider);
}

export function getVisibleProviderIDs(
  snapshot: BudgetSnapshot | null,
  zen: ZenBudgetViewModel,
): ProviderID[] {
  return PROVIDER_IDS.filter(providerID => {
    if (getProviderDescriptor(providerID).quotaKind === "workspace-budgets") {
      return !zen.loaded || Boolean(zen.error) || zen.accountAvailable;
    }
    if (getProviderDescriptor(providerID).source !== "server-poll") return true;
    const provider = snapshot?.providers.find(item => item.providerID === providerID);
    return !provider || provider.status !== "unconfigured";
  });
}

function assertNever(value: never): never {
  throw new Error(`Unhandled server provider state: ${String(value)}`);
}
