import type { Plugin } from "@opencode/plugin/tui";
import {
  getProviderDescriptor,
  PROVIDER_IDS,
  PROVIDER_LABELS,
  type ProviderID,
} from "../lib/core/providers.ts";
import type { BudgetSnapshot, ServerProviderState } from "../lib/core/budget-contract.ts";
import { BudgetRpc } from "../rpc.ts";
import { zenUsageLimitsAdapter } from "./opencode-zen/usage-limits.ts";

/** Runs the interactive provider discovery and setup guidance flow. */
export async function runBudgetSetup(context: Plugin.Context): Promise<void> {
  const route = context.ui.router.current();
  const sessionID = route.type === "session" ? route.sessionID : null;
  const location = context.location ?? context.data.location.default();
  const snapshotPromise = sessionID
    ? context.client.rpc(BudgetRpc).getSnapshot({ sessionID }, { location })
      .then(value => value as BudgetSnapshot)
      .catch(() => null)
    : Promise.resolve(null);
  const zenStatusPromise = zenUsageLimitsAdapter.fetch(
    context.client.experimental.usage,
    { location, signal: new AbortController().signal },
  ).then(result => {
    if (result.error) return "Could not check account";
    if (!result.attempted || result.data === null) return "Account unavailable";
    const count = result.data.budgets?.length ?? 0;
    return count === 0
      ? "Connected · no budgets configured"
      : `Connected · ${count} budget${count === 1 ? "" : "s"}`;
  }).catch(() => "Could not check account");

  const [snapshot, zenStatus] = await Promise.all([
    snapshotPromise,
    zenStatusPromise,
  ]);
  const routeNow = context.ui.router.current();
  if (route.type === "session" &&
    (routeNow.type !== "session" || routeNow.sessionID !== route.sessionID)) return;

  const statusFor = (providerID: ProviderID) => {
    const descriptor = getProviderDescriptor(providerID);
    if (descriptor.quotaKind === "workspace-budgets") return zenStatus;
    if (descriptor.source !== "server-poll") return "Status unavailable";
    if (!snapshot) return sessionID
      ? "Could not check status"
      : "Open a session to check status";
    const state = snapshot.providers.find(provider => provider.providerID === providerID);
    return state ? describeProviderStatus(state) : "Status unavailable";
  };
  const selected = await context.ui.dialog.select<ProviderID>({
    title: "Budget Maxxer · Provider setup",
    options: PROVIDER_IDS.map(providerID => ({
      title: `${PROVIDER_LABELS[providerID]} · ${statusFor(providerID)}`,
      value: providerID,
      description: getProviderDescriptor(providerID).setupHint,
    })),
  });
  if (!selected) return;

  const currentRoute = context.ui.router.current();
  if (route.type === "session" &&
    (currentRoute.type !== "session" || currentRoute.sessionID !== route.sessionID)) return;
  await context.ui.dialog.alert({
    title: `${PROVIDER_LABELS[selected]} setup`,
    message: `Status: ${statusFor(selected)}\n\n${getProviderDescriptor(selected).setupInstructions}`,
  });
}

function describeProviderStatus(state: ServerProviderState): string {
  if (state.status === "loading") return "Checking";
  if (state.status === "unconfigured") return "Not configured";
  if (state.status === "error") {
    return state.data ? "Configured · refresh failed" : "Could not check";
  }
  return state.stale ? "Configured · stale" : "Configured";
}
