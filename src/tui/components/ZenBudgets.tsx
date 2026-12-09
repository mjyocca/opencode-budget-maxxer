/** @jsxImportSource @opentui/solid */

import { TextAttributes } from "@opentui/core";
import { For, Show } from "solid-js";
import type { ZenBudgetSummary } from "../../providers/opencode-zen/budgets.ts";
import {
  barColor,
  buildBar,
  formatDuration,
  safePercent,
  type QuotaTheme,
} from "./quota-visuals.ts";

function budgetLabel(budget: ZenBudgetSummary): string {
  if (budget.per === "model") return "Per-model";
  if (budget.scope === "combined") return "Combined";
  return "Individual";
}

export function ZenBudgets(props: {
  budgets: ZenBudgetSummary[];
  theme: QuotaTheme;
}) {
  const visible = props.budgets.slice(0, 3);
  const totals = new Map<string, number>();
  for (const budget of visible) {
    const base = budgetLabel(budget);
    totals.set(base, (totals.get(base) ?? 0) + 1);
  }
  const ordinals = new Map<string, number>();

  return (
    <box flexDirection="column">
      <text attributes={TextAttributes.DIM} fg={props.theme.text.muted}>OpenCode Budgets</text>
      <For each={visible}>
        {budget => {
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
              <text attributes={TextAttributes.BOLD} fg={props.theme.text.base}>
                {"\n"}{label}{budget.shared ? " · shared" : ""} {budget.coverage === "models" ? "(models)" : "(all usage)"}
              </text>
              <text fg={props.theme.text.base}>
                ${budget.spent.toFixed(2)} / ${budget.limit.toFixed(2)}
              </text>
              <text fg={barColor(safePercent(percent()), props.theme)}>
                {buildBar(percent())}
              </text>
              <text fg={props.theme.text.base}>{percent()}%</text>
              <text fg={props.theme.text.muted}>{formatDuration(resetInSec)}</text>
            </>
          );
        }}
      </For>
      <Show when={props.budgets.length > 3} fallback={<box height={0}></box>}>
        <text fg={props.theme.text.muted}>{`+${props.budgets.length - 3} more budgets`}</text>
      </Show>
    </box>
  );
}
