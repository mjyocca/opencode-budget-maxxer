interface LocatedEvent {
  location: { directory: string };
}

interface OptionalLocatedEvent {
  location?: { directory: string };
}

export function subscribeSnapshotUpdates(
  subscribeUpdated: (callback: (event: LocatedEvent) => void) => () => void,
  subscribeConnected: (callback: () => void) => () => void,
  directory: string,
  onInvalidate: () => void,
  onReconnect: () => void,
): () => void {
  let disposed = false;
  const unsubscribeUpdated = subscribeUpdated(event => {
    if (!disposed && event.location.directory === directory) onInvalidate();
  });
  const unsubscribeConnected = subscribeConnected(() => {
    if (disposed) return;
    onReconnect();
    onInvalidate();
  });
  return () => {
    if (disposed) return;
    disposed = true;
    unsubscribeUpdated();
    unsubscribeConnected();
  };
}

export function subscribeZenBudgetEvents(
  subscribeConnected: (callback: () => void) => () => void,
  subscribeUsage: (callback: (event: OptionalLocatedEvent) => void) => () => void,
  directory: string,
  onRefresh: () => void,
  onReconnect: () => void,
  debounceMs = 5_000,
): () => void {
  let disposed = false;
  let debounce: ReturnType<typeof setTimeout> | null = null;
  const scheduleRefresh = () => {
    if (disposed || debounce) return;
    debounce = setTimeout(() => {
      debounce = null;
      onRefresh();
    }, debounceMs);
  };
  const unsubscribeConnected = subscribeConnected(() => {
    if (!disposed) onReconnect();
  });
  const unsubscribeUsage = subscribeUsage(event => {
    if (!event.location || event.location.directory === directory) scheduleRefresh();
  });

  return () => {
    if (disposed) return;
    disposed = true;
    if (debounce) clearTimeout(debounce);
    unsubscribeConnected();
    unsubscribeUsage();
  };
}
