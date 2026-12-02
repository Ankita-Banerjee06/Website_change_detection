import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  PauseCircle,
  Play,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  ApiError,
  createMonitorTarget,
  deleteMonitorTarget,
  fetchMonitorChecks,
  fetchMonitorTargets,
  fetchMonitorPageHistory,
  runMonitorCheck,
} from "../api";
import type {
  MonitorCheckRecord,
  MonitorCheckStatus,
  MonitorIntervalPreset,
  MonitorTarget,
} from "../types";
import SiteCheckView from "./SiteCheckView";
import ScreenshotCoveragePanel from "./ScreenshotCoveragePanel";
import WorkflowPhases from "./WorkflowPhases";
import { MIN_INTERVAL_SECONDS, parsePatterns, targetToConfig } from "../monitorConfig";
import { SiteCompareView, SiteVersionsView } from "./SiteHistoryViews";
import type { MonitorPageVersionRecord } from "../types";

const INTERVAL_OPTIONS: { value: MonitorIntervalPreset; label: string }[] = [
  { value: "15m", label: "15 minutes" },
  { value: "1h", label: "1 hour" },
  { value: "1d", label: "1 day" },
  { value: "custom", label: "Custom" },
];

function formatDate(iso: string | null | undefined): string {
  if (!iso) return "Never";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString();
}

function formatInterval(target: MonitorTarget): string {
  if (target.interval_preset === "15m") return "Every 15m";
  if (target.interval_preset === "1h") return "Every 1h";
  if (target.interval_preset === "1d") return "Every 1d";
  if (target.interval_seconds < 60) return `Every ${target.interval_seconds}s`;
  if (target.interval_seconds % 60 === 0) {
    return `Every ${target.interval_seconds / 60}m`;
  }
  return `Every ${target.interval_seconds}s`;
}

function CheckStatusBadge({ status }: { status?: MonitorCheckStatus | null }) {
  if (!status) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-800 px-2.5 py-0.5 text-xs font-medium text-slate-300 ring-1 ring-slate-700">
        <Clock className="h-3 w-3" />
        Pending check
      </span>
    );
  }
  if (status === "changed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-300 ring-1 ring-amber-500/30">
        <Activity className="h-3 w-3" />
        Changed
      </span>
    );
  }
  if (status === "baseline_saved" || status === "unchanged") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/30">
        <CheckCircle2 className="h-3 w-3" />
        {status === "baseline_saved" ? "Baseline saved" : "Unchanged"}
      </span>
    );
  }
  if (status === "blocked") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 px-2.5 py-0.5 text-xs font-medium text-orange-300 ring-1 ring-orange-500/30">
        <ShieldAlert className="h-3 w-3" />
        Blocked
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-xs font-medium text-rose-300 ring-1 ring-rose-500/30">
      <XCircle className="h-3 w-3" />
      Failed
    </span>
  );
}

function ClassificationBadge({ label }: { label: string }) {
  const isPrice = label === "price_changed";
  const isRemoval = label === "item_deleted";
  const tone = isPrice
    ? "bg-amber-500/15 text-amber-200 ring-amber-500/40"
    : isRemoval
      ? "bg-rose-500/15 text-rose-200 ring-rose-500/40"
      : "bg-indigo-500/15 text-indigo-200 ring-indigo-500/40";
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-xs font-medium ring-1 ${tone}`}>
      {label.replace(/_/g, " ")}
    </span>
  );
}

export default function WebsiteMonitoring() {
  const [targets, setTargets] = useState<MonitorTarget[]>([]);
  const [latestCheckByTarget, setLatestCheckByTarget] = useState<
    Record<string, MonitorCheckRecord | null>
  >({});
  const [loadingTargets, setLoadingTargets] = useState(true);
  const [connectionError, setConnectionError] = useState<{
    isUnmounted: boolean;
    message: string;
  } | null>(null);

  // Create target form state
  const [urlInput, setUrlInput] = useState("");
  const [nameInput, setNameInput] = useState("");
  const [intervalPreset, setIntervalPreset] = useState<MonitorIntervalPreset>("1h");
  const [customSeconds, setCustomSeconds] = useState(300);
  const [maxPages, setMaxPages] = useState(25);
  const [importantPatterns, setImportantPatterns] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [formFeedback, setFormFeedback] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);

  // Per-target action states
  const [runningCheckId, setRunningCheckId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Selected target inspection state
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);
  const [checks, setChecks] = useState<MonitorCheckRecord[]>([]);
  const [pageHistory, setPageHistory] = useState<MonitorPageVersionRecord[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<"changes" | "versions" | "compare" | "checks">(
    "changes"
  );


  const selectedTarget = useMemo(
    () => targets.find((t) => t.target_id === selectedTargetId) ?? null,
    [targets, selectedTargetId]
  );

  const loadTargets = useCallback(async () => {
    setLoadingTargets(true);
    setConnectionError(null);
    try {
      const res = await fetchMonitorTargets();
      setTargets(res.targets);

      // Fetch most recent check per target so status is visible in the overview list.
      const latestEntries = await Promise.all(
        res.targets.map(async (target) => {
          try {
            const checkRes = await fetchMonitorChecks(target.target_id, 1);
            return [target.target_id, checkRes.checks[0] ?? null] as const;
          } catch {
            return [target.target_id, null] as const;
          }
        })
      );
      setLatestCheckByTarget(Object.fromEntries(latestEntries));

      setSelectedTargetId((prev) => {
        if (prev && res.targets.some((t) => t.target_id === prev)) return prev;
        return res.targets[0]?.target_id ?? null;
      });
    } catch (err) {
      const isUnmounted = err instanceof ApiError && err.status === 404;
      setConnectionError({
        isUnmounted,
        message: isUnmounted
          ? "Monitoring API endpoints returned 404. The change_monitor router is not mounted on the active backend yet."
          : err instanceof Error
            ? err.message
            : "Unable to reach the monitoring API.",
      });
      setTargets([]);
    } finally {
      setLoadingTargets(false);
    }
  }, []);

  const loadTargetDetails = useCallback(async (targetId: string) => {
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const [checksRes, historyRes] = await Promise.all([
        fetchMonitorChecks(targetId, 50),
        fetchMonitorPageHistory(targetId, 500).catch(() => ({ versions: [] as MonitorPageVersionRecord[] })),
      ]);
      setChecks(checksRes.checks);
      setPageHistory(historyRes.versions);
      if (checksRes.checks[0]) {
        setLatestCheckByTarget((prev) => ({
          ...prev,
          [targetId]: checksRes.checks[0],
        }));
      }
    } catch (err) {
      setDetailError(
        err instanceof Error ? err.message : "Failed to load monitoring history."
      );
      setChecks([]);
      setPageHistory([]);
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadTargets();
  }, [loadTargets]);

  useEffect(() => {
    if (selectedTargetId) {
      void loadTargetDetails(selectedTargetId);
    } else {
      setChecks([]);
      setPageHistory([]);
    }
  }, [selectedTargetId, loadTargetDetails]);

  const handleCreateTarget = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedUrl = urlInput.trim();
    if (!trimmedUrl) {
      setFormFeedback({ type: "error", message: "Please enter a website URL." });
      return;
    }

    setIsCreating(true);
    setFormFeedback(null);
    try {
      const created = await createMonitorTarget({
        url: trimmedUrl,
        name: nameInput.trim() || undefined,
        interval_preset: intervalPreset,
        custom_interval_seconds:
          intervalPreset === "custom"
            ? Math.max(MIN_INTERVAL_SECONDS, Number(customSeconds) || MIN_INTERVAL_SECONDS)
            : undefined,
        crawl_site: true,
        max_pages: maxPages,
        strategy: { important_url_patterns: parsePatterns(importantPatterns) },
      });
      setUrlInput("");
      setNameInput("");
      setImportantPatterns("");
      setFormFeedback({
        type: "success",
        message: `Added monitor target '${created.name}' (${formatInterval(created)}).`,
      });
      await loadTargets();
      setSelectedTargetId(created.target_id);
    } catch (err) {
      setFormFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to create monitoring target.",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleRunCheck = async (targetId: string) => {
    setRunningCheckId(targetId);
    setFormFeedback(null);
    try {
      const result = await runMonitorCheck(targetId);
      setLatestCheckByTarget((prev) => ({ ...prev, [targetId]: result }));
      await loadTargets();
      setSelectedTargetId(targetId);
      await loadTargetDetails(targetId);
      setFormFeedback({
        type: result.status === "failed" || result.status === "blocked" ? "error" : "success",
        message: `Check completed with status '${result.status}'${
          result.new_version_number ? ` (saved v${result.new_version_number})` : ""
        }.`,
      });
    } catch (err) {
      setFormFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to run monitoring check.",
      });
    } finally {
      setRunningCheckId(null);
    }
  };

  const handleToggleEnabled = async (target: MonitorTarget) => {
    setTogglingId(target.target_id);
    setFormFeedback(null);
    try {
      // Re-save the full config (incl. strategy) so toggling never resets other settings.
      await createMonitorTarget(targetToConfig(target, { enabled: !target.enabled }));
      await loadTargets();
    } catch (err) {
      setFormFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to update target status.",
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handleDeleteTarget = async (targetId: string) => {
    setDeletingId(targetId);
    setFormFeedback(null);
    try {
      await deleteMonitorTarget(targetId);
      setConfirmDeleteId(null);
      if (selectedTargetId === targetId) {
        setSelectedTargetId(null);
      }
      await loadTargets();
    } catch (err) {
      setFormFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Failed to delete monitoring target.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const latestCheck = checks[0] ?? null;
  // A change must stay visible after later scans that found nothing new.
  const lastChangeCheck = checks.find((c) => c.status === "changed") ?? null;
  const baselineReady = checks.some((c) => c.status === "baseline_saved" || c.baseline_promoted);

  return (
    <div className="space-y-6">
      {/* API Connection Status Notice (when router not mounted or unreachable) */}
      {connectionError && (
        <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-amber-500/40 bg-amber-950/30 p-5 text-amber-100">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold text-amber-200">
                {connectionError.isUnmounted
                  ? "Monitoring API Router Not Mounted"
                  : "Monitoring API Connection Error"}
              </p>
              <p className="text-xs text-amber-200/80">{connectionError.message}</p>
              <p className="text-xs text-amber-300/80">
                Mount <code className="rounded bg-slate-900/80 px-1.5 py-0.5">app.change_monitor.api.router</code>{" "}
                in FastAPI or point{" "}
                <code className="rounded bg-slate-900/80 px-1.5 py-0.5">VITE_MONITOR_API_BASE</code>{" "}
                to a running monitor service, then refresh.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void loadTargets()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-100 hover:bg-amber-500/25"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry Connection
          </button>
        </div>
      )}

      {/* Create Monitored Website Form */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">Add a website to monitor</h2>
            <p className="text-xs text-slate-400">
              The first scan saves a structural baseline of every page; later scans compare against
              it on a schedule and take screenshots only when something changed.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTargets()}
            disabled={loadingTargets}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-1.5 text-xs font-medium text-slate-300 hover:border-slate-500 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingTargets ? "animate-spin" : ""}`} />
            Refresh
          </button>
        </div>

        <form onSubmit={handleCreateTarget} className="mt-4 grid gap-3 md:grid-cols-12">
          <div className="md:col-span-5">
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Website URL
            </label>
            <input
              type="url"
              required
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://example.com/pricing"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className="md:col-span-3">
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Website Name
            </label>
            <input
              type="text"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Competitor Pricing"
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/30"
            />
          </div>

          <div className={intervalPreset === "custom" ? "md:col-span-2" : "md:col-span-2"}>
            <label className="mb-1 block text-xs font-medium text-slate-300">
              Interval
            </label>
            <select
              value={intervalPreset}
              onChange={(e) => setIntervalPreset(e.target.value as MonitorIntervalPreset)}
              className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
            >
              {INTERVAL_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {intervalPreset === "custom" && (
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-300">
                Custom (sec)
              </label>
              <input
                type="number"
                min={MIN_INTERVAL_SECONDS}
                value={customSeconds}
                title={`At least ${MIN_INTERVAL_SECONDS} seconds - a whole-site scan takes about a minute`}
                onChange={(e) => setCustomSeconds(Number(e.target.value) || MIN_INTERVAL_SECONDS)}
                onBlur={() => setCustomSeconds((s) => Math.max(MIN_INTERVAL_SECONDS, s))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2.5 text-sm text-white outline-none focus:border-indigo-500"
              />
            </div>
          )}

          <div className={`flex items-end ${intervalPreset === "custom" ? "md:col-span-12" : "md:col-span-2"}`}>
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-60"
            >
              {isCreating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Add Monitor
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4 md:col-span-12">
            <label className="flex items-center gap-2 text-xs text-slate-400">
              Max pages
              <input
                type="number"
                min={1}
                max={20000}
                value={maxPages}
                onChange={(e) => setMaxPages(Math.max(1, Math.min(20000, Number(e.target.value) || 1)))}
                className="w-20 rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1 text-xs text-white disabled:opacity-50"
              />
            </label>
            <label className="flex min-w-[18rem] flex-1 items-center gap-2 text-xs text-slate-400">
              Important pages
              <input
                type="text"
                value={importantPatterns}
                onChange={(e) => setImportantPatterns(e.target.value)}
                placeholder="/pricing*, /mobiles*  (homepage is always included)"
                title="These pages get a full-page screenshot on the first scan; others are screenshotted later in background batches"
                className="flex-1 rounded-lg border border-slate-700 bg-slate-950/90 px-2 py-1 text-xs text-white placeholder-slate-500 disabled:opacity-50"
              />
            </label>
          </div>
        </form>

        {formFeedback && (
          <div
            className={`mt-4 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs ${
              formFeedback.type === "success"
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                : "border-rose-500/30 bg-rose-500/10 text-rose-200"
            }`}
          >
            {formFeedback.type === "success" ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
            )}
            <span>{formFeedback.message}</span>
          </div>
        )}
      </section>

      {/* Monitored Websites Table / List */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <div>
            <h3 className="text-base font-semibold text-white">
              Monitored Websites ({targets.length})
            </h3>
            <p className="text-xs text-slate-400">
              Select a target to inspect detected changes, versions, and visual comparisons
            </p>
          </div>
        </div>

        {loadingTargets ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
            Loading monitored websites...
          </div>
        ) : targets.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-400">
            {connectionError
              ? "No monitoring targets loaded because the monitoring API is currently unreachable."
              : "No websites are currently monitored. Add a URL above to capture a baseline version."}
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            {targets.map((target) => {
              const latest = latestCheckByTarget[target.target_id] ?? null;
              const isSelected = target.target_id === selectedTargetId;
              const isChecking = runningCheckId === target.target_id;
              const isToggling = togglingId === target.target_id;
              const isDeleting = deletingId === target.target_id;

              return (
                <div
                  key={target.target_id}
                  onClick={() => setSelectedTargetId(target.target_id)}
                  className={`cursor-pointer rounded-xl border p-4 transition ${
                    isSelected
                      ? "border-indigo-500/60 bg-slate-950/90 shadow-lg"
                      : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-white">{target.name}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
                            target.enabled
                              ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30"
                              : "bg-slate-800 text-slate-400 ring-slate-700"
                          }`}
                        >
                          {target.enabled ? "Enabled" : "Disabled"}
                        </span>
                        <CheckStatusBadge status={latest?.status} />
                        <span className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-300">
                          {target.latest_version > 0 ? `v${target.latest_version}` : "No baseline"}
                        </span>
                        <span className="rounded bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-400">
                          {formatInterval(target)}
                        </span>
                        <span className="rounded bg-slate-800/80 px-2 py-0.5 text-[11px] text-slate-400">
                          {`Up to ${target.max_pages} pages`}
                        </span>
                      </div>
                      <p className="truncate text-xs text-slate-400">{target.url}</p>
                      <p className="text-[11px] text-slate-500">
                        Last check: {formatDate(target.last_checked_at)}
                        {target.next_run_at ? ` · Next due: ${formatDate(target.next_run_at)}` : ""}
                      </p>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-2"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        disabled={isChecking}
                        onClick={() => void handleRunCheck(target.target_id)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-60"
                      >
                        {isChecking ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Play className="h-3.5 w-3.5" />
                        )}
                        Run Check
                      </button>

                      <button
                        type="button"
                        disabled={isToggling}
                        onClick={() => void handleToggleEnabled(target)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-slate-500 hover:text-white disabled:opacity-60"
                      >
                        {target.enabled ? (
                          <>
                            <PauseCircle className="h-3.5 w-3.5 text-amber-400" />
                            Disable
                          </>
                        ) : (
                          <>
                            <PlayCircle className="h-3.5 w-3.5 text-emerald-400" />
                            Enable
                          </>
                        )}
                      </button>

                      {confirmDeleteId === target.target_id ? (
                        <span className="inline-flex items-center gap-1 rounded-lg border border-rose-500/40 bg-rose-950/40 px-2 py-1 text-xs">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => void handleDeleteTarget(target.target_id)}
                            className="rounded bg-rose-600 px-2 py-0.5 font-medium text-white hover:bg-rose-500 disabled:opacity-60"
                          >
                            {isDeleting ? "Deleting..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-1.5 text-slate-300 hover:text-white"
                          >
                            Cancel
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(target.target_id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-medium text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Selected Target Details: Changes, Versions, Screenshot Comparison, Check Log */}
      {selectedTarget && (
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
            <div>
              <h3 className="text-base font-semibold text-white">
                {selectedTarget.name} — Inspection &amp; History
              </h3>
              <p className="text-xs text-slate-400">{selectedTarget.url}</p>
            </div>

            <div className="inline-flex flex-wrap rounded-xl border border-slate-800 bg-slate-950 p-1">
              {(
                [
                  { id: "changes", label: "Detected Changes" },
                  { id: "versions", label: `Versions (${pageHistory.length})` },
                  { id: "compare", label: "Before / After" },
                  { id: "checks", label: `Checks (${checks.length})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDetailTab(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                    detailTab === tab.id
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <ScreenshotCoveragePanel
            target={selectedTarget}
            refreshKey={checks[0]?.check_id ?? 0}
            onTargetSaved={loadTargets}
          />

          <div className="mt-4">
            <WorkflowPhases activePhase={baselineReady ? 2 : 1} phase1Done={baselineReady} />
          </div>

          {detailError && (
            <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {detailError}
            </div>
          )}

          {loadingDetail ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              Loading target history...
            </div>
          ) : (
            <div className="mt-5">
              {/* Detected Changes View */}
              {detailTab === "changes" && (
                <div className="space-y-4">
                  {!latestCheck ? (
                    <p className="py-8 text-center text-sm text-slate-400">
                      No checks recorded yet. Click <strong>Run Check</strong> to capture the
                      initial baseline.
                    </p>
                  ) : (
                    <>
                      {lastChangeCheck && lastChangeCheck.check_id !== latestCheck.check_id && (
                        <p className="rounded-lg border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs text-slate-300">
                          Latest scan ({formatDate(latestCheck.checked_at)}) found no changes. Showing the last
                          detected change, from {formatDate(lastChangeCheck.checked_at)}.
                        </p>
                      )}
                      <SiteCheckView check={lastChangeCheck ?? latestCheck} />
                    </>
                  )}
                </div>
              )}

              {/* Version History View */}
              {detailTab === "versions" && (
                <SiteVersionsView history={pageHistory} />
              )}
              {/* Before / After Screenshot Comparison */}
              {detailTab === "compare" && (
                <SiteCompareView history={pageHistory} />
              )}
              {/* Check History Table */}
              {detailTab === "checks" && (
                <div className="space-y-2">
                  {checks.length === 0 ? (
                    <p className="py-8 text-center text-sm text-slate-400">
                      No monitoring checks executed yet.
                    </p>
                  ) : (
                    checks.map((chk) => (
                      <div
                        key={chk.check_id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <CheckStatusBadge status={chk.status} />
                            {chk.baseline_promoted ? (
                              <span className="text-emerald-300">Baseline updated</span>
                            ) : (
                              <span className="text-amber-300">Previous baseline kept</span>
                            )}
                            {chk.new_version_number && (
                              <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 text-indigo-300">
                                Saved v{chk.new_version_number}
                              </span>
                            )}
                            {chk.change_classifications.map((cls) => (
                              <ClassificationBadge key={cls} label={cls} />
                            ))}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {formatDate(chk.checked_at)} · {chk.duration_seconds}s
                            {` · ${chk.pages_crawled ?? 0} pages`}
                            {chk.screenshots_taken ? ` · ${chk.screenshots_taken} screenshots` : ""}
                            {chk.screenshots_deferred ? ` · ${chk.screenshots_deferred} queued` : ""}
                            {chk.noise_filtered_count > 0
                              ? ` · Noise filtered: ${chk.noise_filtered_count}`
                              : ""}
                          </div>
                          {chk.error_details && (
                            <div className="text-[11px] text-rose-300">{chk.error_details}</div>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
