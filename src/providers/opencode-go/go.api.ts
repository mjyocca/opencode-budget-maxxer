import { fetchWithTimeout } from "../../lib/http/fetch.ts";
import { tryFetch } from "../../lib/provider/result-helpers.ts";
import type { ProviderResult } from "../../lib/provider/result-helpers.ts";
import type { GoRateLimit, GoWindow } from "./go.types.ts";

const GO_USAGE_URL = "https://opencode.ai/inference/go/v1/usage";

export async function queryGoRateLimit(
  apiKey: string,
  opts?: { timeoutMs?: number; signal?: AbortSignal },
): Promise<ProviderResult<GoRateLimit>> {
  return tryFetch(async () => {
    if (!apiKey.trim()) return null;

    const timeout = opts?.timeoutMs ?? 8000;

    const res = await fetchWithTimeout(
      GO_USAGE_URL,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        signal: opts?.signal,
      },
      timeout,
    );

    if (!res.ok) {
      if (res.status === 401) throw new Error("OpenCode Go API key is invalid or expired.");
      if (res.status === 403) {
        const body = await readErrorBody(res);
        if (body === "EntitlementError") {
          throw new Error("An active OpenCode Go subscription is required.");
        }
        throw new Error("OpenCode Go access is forbidden for this account or API key.");
      }
      throw new Error(`OpenCode Go request failed with HTTP ${res.status}.`);
    }

    return parseGoUsage(await res.json(), Date.now()) satisfies GoRateLimit;
  }, "OpenCode Go");
}

interface GoUsageMeterPayload {
  status: "ok" | "rate-limited";
  percent: number;
  resetsAt: string;
}

/** Parse the documented Go usage response without relying on dashboard markup. */
export function parseGoUsage(payload: unknown, now = Date.now()): GoRateLimit {
  if (!isRecord(payload) || !isRecord(payload.usage)) {
    throw new Error("OpenCode Go usage response is missing its usage object.");
  }
  for (const name of ["rolling", "weekly", "monthly"]) {
    if (!isRecord(payload.usage[name])) {
      throw new Error(`OpenCode Go usage response is missing the ${name} meter.`);
    }
  }

  return {
    rolling5h: parseMeter(payload.usage.rolling, "rolling", now),
    weekly: parseMeter(payload.usage.weekly, "weekly", now),
    monthly: parseMeter(payload.usage.monthly, "monthly", now),
  };
}

function parseMeter(value: unknown, name: string, now: number): GoWindow {
  if (!isRecord(value)) {
    throw new Error(`OpenCode Go usage response is missing the ${name} meter.`);
  }
  const meter = value as Partial<GoUsageMeterPayload>;
  if (meter.status !== "ok" && meter.status !== "rate-limited") {
    throw new Error(`OpenCode Go ${name} meter has an unsupported status.`);
  }
  if (typeof meter.percent !== "number" || !Number.isFinite(meter.percent)) {
    throw new Error(`OpenCode Go ${name} meter has an invalid percent.`);
  }
  if (typeof meter.resetsAt !== "string") {
    throw new Error(`OpenCode Go ${name} meter has an invalid reset time.`);
  }
  const resetsAt = Date.parse(meter.resetsAt);
  if (!Number.isFinite(resetsAt)) {
    throw new Error(`OpenCode Go ${name} meter has an invalid reset time.`);
  }

  return {
    usagePercent: Math.round(Math.min(100, Math.max(0, meter.percent))),
    resetInSec: Math.max(0, Math.ceil((resetsAt - now) / 1000)),
    limited: meter.status === "rate-limited",
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function readErrorBody(response: Response): Promise<string | null> {
  try {
    const body: unknown = await response.json();
    if (!isRecord(body)) return null;
    const error = body.error;
    if (!isRecord(error)) return typeof body.type === "string" ? body.type : null;
    return typeof error.type === "string" ? error.type : null;
  } catch {
    return null;
  }
}
