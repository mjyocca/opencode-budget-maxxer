/**
 * timeout.ts - Promise timeout wrapper
 *
 * Wrap any promise with a timeout. Throws a typed TimeoutError with
 * timeoutMs property. Timer is properly cleaned up.
 */

export class TimeoutError extends Error {
  override name = "TimeoutError";
  timeoutMs: number;

  constructor(message: string, timeoutMs: number) {
    super(message);
    this.timeoutMs = timeoutMs;
    this.message = message;
    Error.captureStackTrace?.(this, TimeoutError);
  }
}

/**
 * Wrap a promise with a timeout.
 *
 * @param promise   - the promise to wrap
 * @param ms        - timeout in milliseconds
 * @param message   - optional error message
 * @returns the promise result if it resolves before timeout
 * @throws TimeoutError if the promise does not resolve before the timeout
 */
export function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  message?: string,
  onTimeout?: () => void,
): Promise<T> {
  if (ms <= 0) {
    const error = new TimeoutError(message ?? "Timeout of 0ms", 0);
    try {
      onTimeout?.();
    } catch {
      // Cleanup failures must not replace the timeout result.
    }
    void promise.catch(() => {});
    throw error;
  }

  let settled = false;
  let timer: ReturnType<typeof setTimeout>;
  const cleanup = () => {
    if (settled) return;
    clearTimeout(timer);
    settled = true;
  };
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new TimeoutError(message ?? "Timed out after " + ms + "ms", ms);
      settled = true;
      reject(error);
      try {
        onTimeout?.();
      } catch {
        // Cleanup failures must not replace the timeout result.
      }
    }, ms);
  });

  // `then` handles both outcomes without creating an ignored rejected promise.
  void promise.then(cleanup, cleanup);
  return Promise.race([promise, timeoutPromise]) as Promise<T>;
}
