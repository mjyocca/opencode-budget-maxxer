import { spawn } from "node:child_process";
import { platform } from "node:os";
import { fetchWithTimeout } from "@/lib/http/fetch";

export async function openGoDashboard(): Promise<{ opened: boolean; url: string; error?: string }> {
  const url = "https://opencode.ai/console/go";

  if (platform() === "darwin") {
    return spawnCommand("open", [url]).then(() => ({ opened: true, url }));
  }
  if (platform() === "linux") {
    return spawnCommand("xdg-open", [url]).then(() => ({ opened: true, url }));
  }
  if (platform() === "win32") {
    return spawnCommand("cmd", ["/c", "start", url]).then(() => ({ opened: true, url }));
  }

  return { opened: false, url, error: `Unsupported platform: ${platform()}` };
}

export async function validateGoCredentials(
  apiKey: string,
  timeoutMs = 8000,
): Promise<{ valid: boolean; windows: string[]; error?: string }> {
  try {
    const res = await fetchWithTimeout(
      "https://opencode.ai/inference/go/v1/usage",
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
      },
      timeoutMs,
    );

    if (!res.ok) {
      if (res.status === 401) return { valid: false, windows: [], error: "OpenCode API key is invalid or expired." };
      if (res.status === 403) return { valid: false, windows: [], error: "OpenCode Go access is unavailable for this account or key." };
      return { valid: false, windows: [], error: `Request failed with HTTP ${res.status}.` };
    }

    const body: unknown = await res.json();
    if (!isRecord(body) || !isRecord(body.usage)) {
      return { valid: false, windows: [], error: "Go usage response did not contain usage meters." };
    }

    const windows = ["rolling", "weekly", "monthly"]
      .filter(name => isRecord(body.usage) && isRecord(body.usage[name]));
    if (!windows.length) {
      return { valid: false, windows, error: "Go usage response did not contain usage meters." };
    }
    return { valid: true, windows };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { valid: false, windows: [], error: msg };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function spawnCommand(cmd: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn(cmd, args, { detached: true, stdio: "ignore" });
    proc.unref();
    proc.on("error", reject);
    proc.on("spawn", () => resolve());
  });
}
