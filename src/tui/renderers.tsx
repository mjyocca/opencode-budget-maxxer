/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { For, Show } from "solid-js";
import type { ResolvedTheme } from "@opencode/theme/tui";
import type { GoRateLimit } from "../providers/opencode-go/go.types.ts";
import type { CopilotUsage } from "../providers/copilot/copilot.types.ts";

type Theme = ResolvedTheme;

const BAR_WIDTH = 12;

function formatDuration(seconds: number): string {
  if (seconds <= 0) return "now";
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds / 3_600);
  const mins = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days}d ${Math.floor((seconds % 86_400) / 3_600)}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

function safePercent(v: number | null | undefined): number {
  if (typeof v !== "number" || isNaN(v) || !isFinite(v)) return 0;
  return Math.min(100, Math.max(0, v));
}

function buildBar(percentUsed: number): string {
  const safe = safePercent(percentUsed);
  const filled = Math.round((safe / 100) * BAR_WIDTH);
  const empty = BAR_WIDTH - filled;
  return "\u2588".repeat(filled) + "\u2591".repeat(empty);
}

function barColor(percentUsed: number, theme: Theme) {
  if (percentUsed < 50) return theme.text.feedback.success.base;
  if (percentUsed < 80) return theme.text.feedback.warning.base;
  return theme.text.feedback.error.base;
}

export function renderGoQuota(data: GoRateLimit, theme: Theme) {
  const window = (
    label: string,
    value: { usagePercent: number; resetInSec: number; limited: boolean } | null,
  ) => (
    <Show when={value} keyed fallback={<box height={0}></box>}>
      {(w: { usagePercent: number; resetInSec: number; limited: boolean }) => (
        <>
          <text attributes={TextAttributes.BOLD} fg={theme.text.base}>
            {"\n"}
            {label}{w.limited ? " · limited" : ""}
          </text>
          <text fg={barColor(safePercent(w.usagePercent), theme)}>
            {buildBar(safePercent(w.usagePercent))}
          </text>
          <text fg={theme.text.base}>{safePercent(w.usagePercent)}%</text>
          <text fg={theme.text.base}>{formatDuration(w.resetInSec)}</text>
        </>
      )}
    </Show>
  );

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.DIM} fg={theme.text.muted}>OpenCode Go</text>
      {window("Daily", data.rolling5h)}
      {window("Weekly", data.weekly)}
      {window("Monthly", data.monthly)}
    </box>
  );
}

export interface ZenBudgetSummary {
  id: string;
  limit: number;
  spent: number;
  /** `each` limits every member separately; `combined` pools everyone's spend. */
  scope: "each" | "combined";
  /** `set` counts spend across the budget's models; `model` limits each model. */
  per: "set" | "model";
  coverage: "all" | "models";
  /** True when everyone in the workspace pools spend against this budget. */
  shared: boolean;
  resetsAt: number;
}

function budgetLabel(budget: ZenBudgetSummary): string {
  if (budget.per === "model") return "Per-model";
  if (budget.scope === "combined") return "Combined";
  return "Individual";
}

export function renderZenBudgets(budgets: ZenBudgetSummary[], theme: Theme) {
  const visible = budgets.slice(0, 3);
  const totals = new Map<string, number>();
  for (const budget of visible) {
    const base = budgetLabel(budget);
    totals.set(base, (totals.get(base) ?? 0) + 1);
  }
  const ordinals = new Map<string, number>();

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.DIM} fg={theme.text.muted}>OpenCode Budgets</text>
      <For each={visible}>
        {(budget) => {
          const percent = () => budget.limit > 0
            ? Math.round((budget.spent / budget.limit) * 100)
            : 0;
          const resetInSec = Math.max(0, Math.ceil((budget.resetsAt - Date.now()) / 1000));
          const base = budgetLabel(budget);
          const label = totals.get(base)! > 1
            ? `${base} ${(ordinals.get(base) ?? 0) + 1}`
            : base;
          ordinals.set(base, (ordinals.get(base) ?? 0) + 1);
          return (
            <>
              <text attributes={TextAttributes.BOLD} fg={theme.text.base}>
                {"\n"}{label}{budget.shared ? " · shared" : ""} {budget.coverage === "models" ? "(models)" : "(all usage)"}
              </text>
              <text fg={theme.text.base}>
                ${budget.spent.toFixed(2)} / ${budget.limit.toFixed(2)}
              </text>
              <text fg={barColor(safePercent(percent()), theme)}>
                {buildBar(percent())}
              </text>
              <text fg={theme.text.base}>{percent()}%</text>
              <text fg={theme.text.muted}>{formatDuration(resetInSec)}</text>
            </>
          );
        }}
      </For>
      <Show when={budgets.length > 3} fallback={<box height={0}></box>}>
        <text fg={theme.text.muted}>{`+${budgets.length - 3} more budgets`}</text>
      </Show>
    </box>
  );
}

export function renderCopilotQuota(data: CopilotUsage, theme: Theme) {
  const percentUsed = () => {
    if (data.unlimited || !data.premiumInteractions) return 0;
    return 100 - safePercent(data.premiumInteractions.percent_remaining);
  };

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.DIM} fg={theme.text.muted}>GitHub Copilot</text>
      <Show when={!data.unlimited && data.premiumInteractions} keyed fallback={<box height={0}></box>}>
        {(premium: NonNullable<CopilotUsage["premiumInteractions"]>) => (
          <>
            <text attributes={TextAttributes.BOLD} fg={theme.text.base}>
              {"\n"}
              Monthly
            </text>
            <text fg={barColor(safePercent(percentUsed()), theme)}>
              {buildBar(percentUsed())}
            </text>
            <text fg={theme.text.base}>{percentUsed()}%</text>
            <text fg={theme.text.base}>
              {premium.remaining}/{premium.entitlement}
            </text>
          </>
        )}
      </Show>
      <Show when={data.unlimited} fallback={<box height={0}></box>}>
        <text fg={theme.text.feedback.success.base}>{"\n"} Unlimited</text>
      </Show>
    </box>
  );
}
