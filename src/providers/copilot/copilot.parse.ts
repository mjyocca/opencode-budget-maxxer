import type { CopilotQuotaSnapshot, CopilotUsage } from "./copilot.types.ts";

/** Validate and normalize the upstream Copilot usage payload. */
export function parseCopilotUsage(payload: unknown): CopilotUsage {
  if (!isRecord(payload)) {
    throw new Error("GitHub Copilot usage response is not an object.");
  }

  const rawSnapshots = payload.quota_snapshots;
  let snapshots: Record<string, unknown> = {};
  if (rawSnapshots !== undefined && rawSnapshots !== null) {
    if (!isRecord(rawSnapshots)) {
      throw new Error("GitHub Copilot usage response has invalid quota snapshots.");
    }
    snapshots = rawSnapshots;
  }

  const premiumInteractions = parseSnapshot(snapshots.premium_interactions);
  const chat = parseSnapshot(snapshots.chat);
  const completions = parseSnapshot(snapshots.completions);

  const rawOrganizations = payload.organization_list;
  if (rawOrganizations !== undefined && rawOrganizations !== null &&
    !Array.isArray(rawOrganizations)) {
    throw new Error("GitHub Copilot usage response has an invalid organization list.");
  }
  const organizations = Array.isArray(rawOrganizations)
    ? rawOrganizations.flatMap(item =>
      isRecord(item) && typeof item.login === "string" && item.login
        ? [item.login]
        : [],
    )
    : [];

  return {
    plan: asString(payload.copilot_plan) ?? "unknown",
    tokenBasedBilling: payload.token_based_billing === true,
    quotaResetDate:
      asString(payload.quota_reset_date_utc) ?? asString(payload.quota_reset_date) ?? null,
    premiumInteractions,
    chat,
    completions,
    organizations,
    unlimited: premiumInteractions?.unlimited ?? true,
  };
}

function parseSnapshot(raw: unknown): CopilotQuotaSnapshot | null {
  if (!isRecord(raw)) return null;

  const entitlement = asNumber(raw.entitlement);
  const remaining = asNumber(raw.remaining);
  const quotaRemaining = asNumber(raw.quota_remaining);
  const percentRemaining = asNumber(raw.percent_remaining);
  const unlimited = raw.unlimited === true;
  const hasQuota = asBoolean(raw.has_quota);
  const overagePermitted = asBoolean(raw.overage_permitted);

  if (entitlement === null && !unlimited) return null;

  return {
    entitlement: entitlement ?? 0,
    remaining: remaining ?? quotaRemaining ?? 0,
    percent_remaining: percentRemaining ?? (unlimited ? 100 : 0),
    unlimited,
    ...(quotaRemaining === null ? {} : { quota_remaining: quotaRemaining }),
    ...(hasQuota === undefined ? {} : { has_quota: hasQuota }),
    ...(overagePermitted === undefined ? {} : { overage_permitted: overagePermitted }),
  };
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asString(value: unknown): string | null {
  if (typeof value === "string" && value.trim()) return value.trim();
  return null;
}

function asBoolean(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
