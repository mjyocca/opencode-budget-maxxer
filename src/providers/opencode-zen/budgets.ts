/** Minimal normalized workspace-budget data used by the TUI and its renderer. */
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

/** The budget fields consumed from OpenCode's TUI usage-limits response. */
export interface ZenUsageLimits {
  budgets?: readonly ZenBudgetSummary[];
}

/** Deduplicate API results and retain only the budget fields the UI consumes. */
export function normalizeZenBudgets(
  info: ZenUsageLimits | null,
): ZenBudgetSummary[] {
  if (info === null) return [];
  const seen = new Set<string>();
  const result: ZenBudgetSummary[] = [];
  for (const budget of info.budgets ?? []) {
    if (seen.has(budget.id)) continue;
    seen.add(budget.id);
    result.push({
      id: budget.id,
      limit: budget.limit,
      spent: budget.spent,
      scope: budget.scope,
      per: budget.per,
      coverage: budget.coverage,
      shared: budget.shared,
      resetsAt: budget.resetsAt,
    });
  }
  return result;
}

/** Return the largest clamped, rounded spend percentage, or null when empty. */
export function peakZenBudgetUsagePercent(
  budgets: readonly ZenBudgetSummary[],
): number | null {
  if (budgets.length === 0) return null;
  return Math.max(...budgets.map(budget =>
    budget.limit > 0
      ? Math.min(100, Math.max(0, Math.round((budget.spent / budget.limit) * 100)))
      : 0,
  ));
}
