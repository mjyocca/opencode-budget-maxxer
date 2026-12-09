import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchWithTimeout } from "../../src/lib/http/fetch.ts";
import { TimeoutError } from "../../src/lib/core/timeout.ts";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("fetchWithTimeout", () => {
  it("aborts the underlying fetch when its timeout expires", async () => {
    let requestSignal: AbortSignal | undefined;
    const fetchMock = vi.fn((_url: string, options?: RequestInit) => {
      requestSignal = options?.signal as AbortSignal;
      return new Promise<Response>((_resolve, reject) => {
        requestSignal?.addEventListener(
          "abort",
          () => reject(requestSignal?.reason ?? new Error("request aborted")),
          { once: true },
        );
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchWithTimeout("https://example.test", {}, 1))
      .rejects.toBeInstanceOf(TimeoutError);

    expect(fetchMock).toHaveBeenCalledOnce();
    expect(requestSignal?.aborted).toBe(true);
  });
});
