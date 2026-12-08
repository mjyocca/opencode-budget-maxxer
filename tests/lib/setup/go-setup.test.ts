import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { validateGoCredentials, openGoDashboard } from "@/lib/setup/go-setup";

const VALID_USAGE = {
  usage: {
    rolling: { status: "ok", percent: 45, resetsAt: "2026-12-08T15:00:00.000Z" },
    weekly: { status: "ok", percent: 20, resetsAt: "2026-12-11T00:00:00.000Z" },
    monthly: { status: "ok", percent: 10, resetsAt: "2027-01-01T00:00:00.000Z" },
  },
};

describe("validateGoCredentials", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns valid with windows when the official endpoint returns meters", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve(VALID_USAGE),
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await validateGoCredentials("fixture-key");
    expect(result.valid).toBe(true);
    expect(result.windows).toContain("rolling");
    expect(result.windows).toContain("weekly");
    expect(result.windows).toContain("monthly");
  });

  it("returns invalid on 401 API-key failure", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await validateGoCredentials("expired-key");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("invalid or expired");
  });

  it("returns a Go access message on 403", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await validateGoCredentials("non-go-key");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("Go access");
  });

  it("returns invalid on 500", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await validateGoCredentials("fixture-key");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("HTTP 500");
  });

  it("returns invalid when the response has no usage meters", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ usage: {} }),
    });
    vi.stubGlobal("fetch", mockFetch);

    const result = await validateGoCredentials("fixture-key");
    expect(result.valid).toBe(false);
    expect(result.error).toContain("usage meters");
  });
});

describe("openGoDashboard", () => {
  it("returns url regardless of platform", async () => {
    const result = await openGoDashboard();
    expect(result.url).toBe("https://opencode.ai/console/go");
  });
});
