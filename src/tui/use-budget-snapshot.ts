import type { Plugin } from "@opencode/plugin/tui";
import {
  createRenderEffect,
  createSignal,
  onCleanup,
  type Accessor,
} from "solid-js";
import type { BudgetSnapshot } from "../lib/core/budget-contract.ts";
import { BudgetRpc } from "../rpc.ts";
import { subscribeSnapshotUpdates } from "./event-subscriptions.ts";
import { createSnapshotLoader } from "./snapshot-loader.ts";

/** Owns the location-scoped RPC subscription and session snapshot lifecycle. */
export function useBudgetSnapshot(
  context: Plugin.Context,
  sessionID: Accessor<string>,
  overrideRevision?: Accessor<number>,
) {
  const [snapshot, setSnapshot] = createSignal<BudgetSnapshot | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [refreshTick, setRefreshTick] = createSignal(0);
  const [connectionTick, setConnectionTick] = createSignal(0);
  const location = context.location ?? context.data.location.default();
  const rpc = context.client.rpc(BudgetRpc);

  createRenderEffect(() => {
    connectionTick();
    const unsubscribe = subscribeSnapshotUpdates(
      callback => rpc.events.on("updated", callback),
      callback => context.data.on("server.connected", callback),
      location.directory,
      () => setRefreshTick(value => value + 1),
      () => setConnectionTick(value => value + 1),
    );
    onCleanup(unsubscribe);
  });

  createRenderEffect(() => {
    const currentSessionID = sessionID();
    setSnapshot(null);
    setError(null);

    let initial = true;
    const loader = createSnapshotLoader({
      fetchSnapshot: async signal => {
        return await rpc.getSnapshot(
          { sessionID: currentSessionID },
          { location, signal },
        ) as BudgetSnapshot;
      },
      isCurrent: result => result.sessionID === currentSessionID,
      onSnapshot: result => {
        setSnapshot(result);
        setError(null);
      },
      onError: setError,
      refreshIntervalMs: 15_000,
    });

    createRenderEffect(() => {
      refreshTick();
      overrideRevision?.();
      if (initial) {
        initial = false;
        return;
      }
      loader.refresh();
    });

    onCleanup(() => loader.stop());
  });

  return { snapshot, error };
}
