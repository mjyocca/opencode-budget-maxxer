/** Result shape shared by provider fetchers and the V2 quota service. */
export interface ProviderResult<T = unknown> {
  attempted: boolean;
  data: T | null;
  error: string | null;
}

export interface ProviderRequestOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

/** Provider had no credentials or config, so skip silently. */
export function notAttempted<T = unknown>(): ProviderResult<T> {
  return { attempted: false, data: null, error: null };
}

/** Provider fetch succeeded. */
export function succeeded<T>(data: T): ProviderResult<T> {
  return { attempted: true, data, error: null };
}

/** Provider was attempted but failed. */
export function failed<T = unknown>(error: string): ProviderResult<T> {
  return { attempted: true, data: null, error };
}

/**
 * Wrap a nullable fetch in the shared result shape.
 *
 * - null return -> notAttempted (no credentials found)
 * - throw       -> failed(errorLabel + message)
 * - data return -> succeeded(data)
 */
export async function tryFetch<T>(
  fn: () => Promise<T | null>,
  errorLabel: string,
): Promise<ProviderResult<T>> {
  try {
    const data = await fn();
    if (data === null) return notAttempted();
    return succeeded(data);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return failed(`${errorLabel}: ${message}`);
  }
}
