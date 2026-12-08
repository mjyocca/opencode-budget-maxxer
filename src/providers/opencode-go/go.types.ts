export interface GoCredentials {
  apiKey: string;
}

export interface GoWindow {
  usagePercent: number;
  resetInSec: number;
  limited: boolean;
}

export interface GoRateLimit {
  rolling5h: GoWindow | null;
  weekly: GoWindow | null;
  monthly: GoWindow | null;
}
