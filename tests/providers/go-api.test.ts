import { afterEach, describe, expect, it, vi } from "vitest";
import { parseGoUsage, queryGoRateLimit } from "@/providers/opencode-go/go.api";

const NOW = Date.parse("2026-12-08T12:00:00.000Z");
const SAMPLE_USAGE = {
  usage: {
    rolling: { status: "ok", percent: 30, resetsAt: "2026-12-08T13:00:00.000Z" },
    weekly: { status: "rate-limited", percent: 100, resetsAt: "2026-12-09T12:00:00.000Z" },
    monthly: { status: "ok", percent: 55, resetsAt: "2027-01-01T00:00:00.000Z" },
  },
};

describe("OpenCode Go official usage API", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("maps official usage meters to sidebar windows", () => {
    expect(parseGoUsage(SAMPLE_USAGE, NOW)).toEqual({
      rolling5h: { usagePercent: 30, resetInSec: 3600, limited: false },
      weekly: { usagePercent: 100, resetInSec: 86_400, limited: true },
      monthly: { usagePercent: 55, resetInSec: 2_030_400, limited: false },
    });
  });

  it("clamps percentages and treats past reset timestamps as now", () => {
    const parsed = parseGoUsage({
      usage: {
        rolling: { status: "ok", percent: 120, resetsAt: "2026-12-08T11:00:00.000Z" },
        weekly: { status: "ok", percent: -1, resetsAt: "2026-12-08T13:00:00.000Z" },
        monthly: { status: "ok", percent: 1, resetsAt: "2026-12-08T13:00:00.000Z" },
      },
    }, NOW);
    expect(parsed.rolling5h).toEqual({ usagePercent: 100, resetInSec: 0, limited: false });
    expect(parsed.weekly).toEqual({ usagePercent: 0, resetInSec: 3600, limited: false });
  });

  it("rejects a malformed or incomplete API response", () => {
    expect(() => parseGoUsage({})).toThrow("missing its usage object");
    expect(() => parseGoUsage({ usage: { rolling: {} } })).toThrow("missing the weekly meter");
  });

  it("calls the documented endpoint with a bearer API key", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(SAMPLE_USAGE), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", mockFetch);

    const result = await queryGoRateLimit("fixture-api-key");
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(mockFetch.mock.calls[0]?.[0]).toBe("https://opencode.ai/inference/go/v1/usage");
    expect(mockFetch.mock.calls[0]?.[1]?.headers).toMatchObject({
      Authorization: "Bearer fixture-api-key",
      Accept: "application/json",
    });
    expect(result.data?.weekly?.limited).toBe(true);
    expect(result.error).toBeNull();
  });

  it("distinguishes an invalid key from a missing Go subscription", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response("{}", { status: 401 }),
    ));
    const unauthorized = await queryGoRateLimit("bad-key");
    expect(unauthorized.error).toContain("invalid or expired");

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response(JSON.stringify({
        type: "error",
        error: { type: "EntitlementError", message: "subscription required" },
      }), { status: 403, headers: { "content-type": "application/json" } }),
    ));
    const forbidden = await queryGoRateLimit("valid-non-go-key");
    expect(forbidden.error).toContain("Go subscription is required");
  });

  it("does not attempt a request without a key", async () => {
    const mockFetch = vi.fn();
    vi.stubGlobal("fetch", mockFetch);
    const result = await queryGoRateLimit("");
    expect(result.attempted).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("passes the cancellation signal and supports custom timeouts", async () => {
    const mockFetch = vi.fn().mockImplementation((_url, init: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init.signal?.addEventListener("abort", () => reject(new Error("aborted")));
        setTimeout(() => _resolve(new Response(JSON.stringify(SAMPLE_USAGE))), 100);
      }),
    );
    vi.stubGlobal("fetch", mockFetch);
    const controller = new AbortController();
    const result = await queryGoRateLimit("fixture-key", {
      timeoutMs: 10,
      signal: controller.signal,
    });
    expect(result.error).toContain("timed out");
  });
});
