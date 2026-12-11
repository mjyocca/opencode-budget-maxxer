import type { ResolvedTheme } from "@opencode/theme/tui";

export type QuotaTheme = ResolvedTheme;

const BAR_WIDTH = 12;

export function formatDuration(seconds: number): string {
  if (seconds <= 0) return "now";
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor(seconds / 3_600);
  const mins = Math.floor((seconds % 3_600) / 60);
  if (days > 0) return `${days}d ${Math.floor((seconds % 86_400) / 3_600)}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function safePercent(value: number | null | undefined): number {
  if (typeof value !== "number" || isNaN(value) || !isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export function buildBar(percentUsed: number): string {
  const safe = safePercent(percentUsed);
  const filled = Math.round((safe / 100) * BAR_WIDTH);
  const empty = BAR_WIDTH - filled;
  return "\u2588".repeat(filled) + "\u2591".repeat(empty);
}

export function barColor(percentUsed: number, theme: QuotaTheme) {
  if (percentUsed < 50) return theme.text.feedback.success.base;
  if (percentUsed < 80) return theme.text.feedback.warning.base;
  return theme.text.feedback.error.base;
}
