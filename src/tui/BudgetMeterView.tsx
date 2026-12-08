/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { usePlugin } from "@opencode/plugin/tui";
import { createMemo, createRenderEffect, createSignal, onCleanup, Show } from "solid-js";
import type { Accessor } from "solid-js";
import { normalizeProviderID, PROVIDER_LABELS, type ProviderID } from "../lib/core/providers.ts";
import type { BudgetSnapshot, ProviderState } from "../rpc.ts";
import { BudgetRpc } from "../rpc.ts";
import type { GoRateLimit } from "../providers/opencode-go/go.types.ts";
import type { CopilotUsage } from "../providers/copilot/copilot.types.ts";
import {
  renderGoQuota,
  renderZenBudgets,
  renderCopilotQuota,
  type ZenBudgetSummary,
} from "./renderers.tsx";

const REFRESH_INTERVAL_MS = 15_000;
const ZEN_BUDGET_REFRESH_INTERVAL_MS = 60_000;

export function BudgetMeterView(props: { sessionID: string }) {
  const context = usePlugin();
  const [snapshot, setSnapshot] = createSignal<BudgetSnapshot | null>(null);
  const [error, setError] = createSignal<string | null>(null);
  const [refreshTick, setRefreshTick] = createSignal(0);
  const [connectionTick, setConnectionTick] = createSignal(0);
  const selectedModelProvider = createMemo(() =>
    normalizeProviderID(context.ui.model.current()?.providerID),
  );
  const location = context.location ?? context.data.location.default();
  const rpc = context.client.rpc(BudgetRpc);
  let latestRevision = -1;

  // Subscribe before fetching, then invalidate with a fresh snapshot whenever
  // the server changes. The host may deliver events for multiple locations.
  createRenderEffect(() => {
    connectionTick();
    const unsubscribe = rpc.events.on("updated", event => {
      if (event.location.directory === location.directory) {
        setRefreshTick(value => value + 1);
      }
    });
    const unsubscribeConnected = context.data.on("server.connected", () => {
      setConnectionTick(value => value + 1);
      setRefreshTick(value => value + 1);
    });
    onCleanup(() => {
      unsubscribe();
      unsubscribeConnected();
    });
  });

  createRenderEffect(() => {
    const sessionID = props.sessionID;
    refreshTick();
    latestRevision = -1;
    setSnapshot(null);
    setError(null);

    let inFlight = false;
    const controller = new AbortController();

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const result = await rpc.getSnapshot(
          { sessionID },
          { location, signal: controller.signal },
        ) as BudgetSnapshot;
        if (!controller.signal.aborted &&
          result.sessionID === sessionID &&
          result.revision >= latestRevision) {
          latestRevision = result.revision;
          setSnapshot(result);
          setError(null);
        }
      } catch (reason) {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      } finally {
        inFlight = false;
      }
    };

    void load();
    const timer = setInterval(() => void load(), REFRESH_INTERVAL_MS);
    onCleanup(() => {
      controller.abort();
      clearInterval(timer);
    });
  });

  const selectedProviderID = createMemo<ProviderID | null>(() => {
    const value = snapshot();
    if (!value) return null;
    // A durable manual pin wins. Otherwise follow the current prompt model.
    return value.override
      ? normalizeProviderID(value.override)
      : selectedModelProvider();
  });
  const selectedProvider = createMemo<ProviderState | undefined>(() => {
    const providerID = selectedProviderID();
    return providerID
      ? snapshot()?.providers.find(provider => provider.providerID === providerID)
      : undefined;
  });

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.BOLD} fg={context.theme.text.base}>
        Budget Maxxer
      </text>
      <Show when={error()} fallback={<text></text>}>
        <text fg={context.theme.text.feedback.error.base}>{`Quota request failed: ${error()}`}</text>
      </Show>
      <Show when={!error() && !snapshot()} fallback={<text></text>}>
        <text fg={context.theme.text.muted}>Loading quota data…</text>
      </Show>
      <Show when={snapshot() && !error()} fallback={<text></text>}>
        <Show
          when={selectedProviderID()}
          fallback={<text fg={context.theme.text.muted}>Select a supported model or use /budget:show.</text>}
        >
      {(providerID: Accessor<ProviderID>) => (
        providerID() === "opencode"
          ? <ZenBudgetView />
          : (
            <Show when={selectedProvider()} fallback={
              <text fg={context.theme.text.muted}>
                {`${PROVIDER_LABELS[providerID()]} quota is not available yet.`}
              </text>
            }>
              {(provider: Accessor<ProviderState>) => (
                <Show
                  when={provider().data}
                  fallback={
                    <text fg={context.theme.text.muted}>
                      {provider().status === "loading"
                        ? `Loading ${PROVIDER_LABELS[providerID()]} quota…`
                        : provider().status === "unconfigured"
                          ? `${PROVIDER_LABELS[providerID()]} is not configured.`
                          : provider().error ?? `${PROVIDER_LABELS[providerID()]} quota unavailable.`}
                    </text>
                  }
                >
                  {(data: Accessor<unknown>) => {
                    if (providerID() === "opencode-go") {
                      return renderGoQuota(data() as GoRateLimit, context.theme);
                    }
                    return renderCopilotQuota(data() as CopilotUsage, context.theme);
                  }}
                </Show>
              )}
            </Show>
          )
      )}
        </Show>
      </Show>
    </box>
  );
}

/** Reads OpenCode's official workspace budget API from the TUI client. */
function ZenBudgetView() {
  const context = usePlugin();
  const location = context.location ?? context.data.location.default();
  const [budgets, setBudgets] = createSignal<ZenBudgetSummary[]>([]);
  const [loaded, setLoaded] = createSignal(false);
  const [accountAvailable, setAccountAvailable] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [refreshTick, setRefreshTick] = createSignal(0);
  const [connectionTick, setConnectionTick] = createSignal(0);

  createRenderEffect(() => {
    connectionTick();
    const unsubscribeConnected = context.data.on("server.connected", () => {
      setConnectionTick(value => value + 1);
      setRefreshTick(value => value + 1);
    });
    const unsubscribeUsage = context.data.on("session.usage.updated", event => {
      if (!event.location || event.location.directory === location.directory) {
        setRefreshTick(value => value + 1);
      }
    });
    onCleanup(() => {
      unsubscribeConnected();
      unsubscribeUsage();
    });
  });

  createRenderEffect(() => {
    connectionTick();
    refreshTick();
    let inFlight = false;
    const controller = new AbortController();

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const response = await context.client.experimental.usage.limits(
          { location },
          { signal: controller.signal },
        );
        if (controller.signal.aborted) return;
        const info = response.data;
        setAccountAvailable(info !== null);
        setBudgets(
          (info?.budgets ?? []).map(budget => ({
            limit: budget.limit,
            spent: budget.spent,
            coverage: budget.coverage,
            picked: budget.picked,
            resetsAt: budget.resetsAt,
          })),
        );
        setError(null);
        setLoaded(true);
      } catch (reason) {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : String(reason));
          setLoaded(true);
        }
      } finally {
        inFlight = false;
      }
    };

    void load();
    const timer = setInterval(() => void load(), ZEN_BUDGET_REFRESH_INTERVAL_MS);
    onCleanup(() => {
      controller.abort();
      clearInterval(timer);
    });
  });

  return (
    <box flexDirection="column">
      <Show when={error()} fallback={<text></text>}>
        <text fg={context.theme.text.feedback.error.base}>
          {`Could not load OpenCode budgets: ${error()}`}
        </text>
      </Show>
      <Show when={!loaded() && !error()} fallback={<text></text>}>
        <text fg={context.theme.text.muted}>Loading OpenCode budgets…</text>
      </Show>
      <Show when={loaded() && !error()} fallback={<text></text>}>
        <Show
          when={accountAvailable() && budgets().length > 0}
          fallback={
            <text fg={context.theme.text.muted}>
              {accountAvailable()
                ? "No OpenCode budgets configured."
                : "OpenCode account budgets unavailable. Connect with /connect."}
            </text>
          }
        >
          {(value: Accessor<boolean>) => value() && renderZenBudgets(budgets(), context.theme)}
        </Show>
      </Show>
    </box>
  );
}
