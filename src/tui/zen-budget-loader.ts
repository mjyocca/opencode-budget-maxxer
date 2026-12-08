const DEFAULT_RETRY_DELAYS_MS = [300, 1_000, 2_500] as const;

export interface NullRetryOptions {
  retryDelaysMs?: readonly number[];
  wait?: (milliseconds: number, signal: AbortSignal) => Promise<void>;
}

function abortableWait(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) {
    return Promise.reject(signal.reason ?? new Error("Request aborted"));
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, milliseconds);
    const onAbort = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", onAbort);
      reject(signal.reason ?? new Error("Request aborted"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * Retry a few times when the usage-limits endpoint temporarily returns null
 * while the selected provider/account context is settling.
 */
export async function fetchZenLimitsWithNullRetry<T>(
  fetchLimits: (signal: AbortSignal) => Promise<{ data: T | null }>,
  signal: AbortSignal,
  options: NullRetryOptions = {},
): Promise<T | null> {
  const retryDelays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  const wait = options.wait ?? abortableWait;

  for (let attempt = 0; ; attempt++) {
    if (signal.aborted) {
      throw signal.reason ?? new Error("Request aborted");
    }

    const response = await fetchLimits(signal);
    if (response.data !== null) return response.data;

    const delay = retryDelays[attempt];
    if (delay === undefined) return null;
    await wait(delay, signal);
  }
}
