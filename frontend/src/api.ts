import type {
  HealthResponse,
  MonitorCheckRecord,
  MonitorChecksResponse,
  MonitorDeleteResponse,
  MonitorPageHistoryResponse,
  MonitorScreenshotStatusResponse,
  MonitorTarget,
  MonitorTargetConfigPayload,
  MonitorTargetListResponse,
  ScreenshotBatchResult,
} from "./types";

const API_BASE = import.meta.env.VITE_API_BASE ?? "";
const MONITOR_API_BASE = import.meta.env.VITE_MONITOR_API_BASE ?? API_BASE;

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

async function requestJsonWithBase<T>(
  base: string,
  path: string,
  init?: RequestInit
): Promise<T> {
  const response = await fetch(`${base}${path}`, init);
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === "string") {
        message = data.detail;
      } else if (Array.isArray(data.detail) && data.detail[0]?.msg) {
        message = String(data.detail[0].msg).replace(/^Value error, /, "");
      }
    } catch {
      // keep default status message
    }
    throw new ApiError(message, response.status);
  }
  return (await response.json()) as T;
}

function requestMonitorJson<T>(path: string, init?: RequestInit): Promise<T> {
  return requestJsonWithBase<T>(MONITOR_API_BASE, path, init);
}

const targetPath = (targetId: string) => `/api/monitor/targets/${encodeURIComponent(targetId)}`;

export function fetchHealth(): Promise<HealthResponse> {
  return requestJsonWithBase<HealthResponse>(API_BASE, "/api/health");
}

export function createMonitorTarget(payload: MonitorTargetConfigPayload): Promise<MonitorTarget> {
  return requestMonitorJson<MonitorTarget>("/api/monitor/targets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchMonitorTargets(enabledOnly = false): Promise<MonitorTargetListResponse> {
  const qs = enabledOnly ? "?enabled_only=true" : "";
  return requestMonitorJson<MonitorTargetListResponse>(`/api/monitor/targets${qs}`);
}

export function deleteMonitorTarget(targetId: string): Promise<MonitorDeleteResponse> {
  return requestMonitorJson<MonitorDeleteResponse>(targetPath(targetId), { method: "DELETE" });
}

/** Run a whole-site scan now (first run = baseline, later runs = monitoring). */
export function runMonitorCheck(targetId: string): Promise<MonitorCheckRecord> {
  return requestMonitorJson<MonitorCheckRecord>(`${targetPath(targetId)}/check`, { method: "POST" });
}

export function fetchMonitorChecks(targetId: string, limit = 50): Promise<MonitorChecksResponse> {
  return requestMonitorJson<MonitorChecksResponse>(`${targetPath(targetId)}/checks?limit=${limit}`);
}

/** Per-page version history (baselines and changes of successfully completed scans). */
export function fetchMonitorPageHistory(targetId: string, limit = 200): Promise<MonitorPageHistoryResponse> {
  return requestMonitorJson<MonitorPageHistoryResponse>(`${targetPath(targetId)}/history?limit=${limit}`);
}

/** Which pages have full-page screenshots and which only have a structural baseline. */
export function fetchMonitorScreenshotStatus(targetId: string): Promise<MonitorScreenshotStatusResponse> {
  return requestMonitorJson<MonitorScreenshotStatusResponse>(`${targetPath(targetId)}/screenshots/status`);
}

/** Capture queued baseline screenshots now (the scheduler also does this in the background). */
export function processMonitorScreenshots(targetId: string): Promise<ScreenshotBatchResult> {
  return requestMonitorJson<ScreenshotBatchResult>(`${targetPath(targetId)}/screenshots/process`, {
    method: "POST",
  });
}

/** URL of a stored screenshot (path relative to the monitor storage directory). */
export function resolveMonitorFileUrl(path: string): string {
  const rel = path.replace(/^\/+/, "").split("/").map(encodeURIComponent).join("/");
  return `${MONITOR_API_BASE}/api/monitor/files/${rel}`;
}
