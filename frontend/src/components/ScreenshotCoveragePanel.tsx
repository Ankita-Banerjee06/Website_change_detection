import { useCallback, useEffect, useState } from "react";
import { Camera, ChevronDown, ChevronRight, Loader2, Save, Star } from "lucide-react";
import { createMonitorTarget, fetchMonitorScreenshotStatus, processMonitorScreenshots } from "../api";
import { parsePatterns, targetToConfig } from "../monitorConfig";
import type { MonitorScreenshotStatusResponse, MonitorTarget } from "../types";

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  captured: { label: "Screenshot", cls: "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30" },
  pending: { label: "Queued", cls: "bg-amber-500/10 text-amber-300 ring-amber-500/30" },
  element_only: { label: "Element crops only", cls: "bg-sky-500/10 text-sky-300 ring-sky-500/30" },
  structural_only: { label: "Structure only", cls: "bg-slate-800 text-slate-300 ring-slate-700" },
  failed: { label: "Screenshot failed", cls: "bg-rose-500/10 text-rose-300 ring-rose-500/30" },
};

interface Props {
  target: MonitorTarget;
  /** Changes whenever a check finishes, so coverage is reloaded. */
  refreshKey: string | number;
  onTargetSaved: () => Promise<void> | void;
}

/** Which pages have screenshots vs. only a structural baseline, and the important-pages setting. */
export default function ScreenshotCoveragePanel({ target, refreshKey, onTargetSaved }: Props) {
  const [status, setStatus] = useState<MonitorScreenshotStatusResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [showPages, setShowPages] = useState(false);
  const [patternsInput, setPatternsInput] = useState("");
  const [saving, setSaving] = useState(false);

  const savedPatterns = target.strategy?.important_url_patterns ?? [];

  useEffect(() => {
    setPatternsInput(savedPatterns.join(", "));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.target_id, savedPatterns.join("|")]);

  const load = useCallback(async () => {
    try {
      setStatus(await fetchMonitorScreenshotStatus(target.target_id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load screenshot coverage.");
    }
  }, [target.target_id]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  const handleProcess = async () => {
    setProcessing(true);
    setMessage(null);
    try {
      const res = await processMonitorScreenshots(target.target_id);
      setMessage(
        res.skipped
          ? res.skipped
          : `Captured ${res.captured ?? 0} · deferred ${res.deferred ?? 0} (page changed since baseline) · failed ${res.failed ?? 0}`
      );
      await load();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Screenshot batch failed.");
    } finally {
      setProcessing(false);
    }
  };

  const handleSavePatterns = async () => {
    setSaving(true);
    setMessage(null);
    try {
      await createMonitorTarget(
        targetToConfig(target, {
          strategy: { ...(target.strategy ?? {}), important_url_patterns: parsePatterns(patternsInput) },
        })
      );
      setMessage("Important pages saved. They get a full-page screenshot when first scanned or re-baselined.");
      await onTargetSaved();
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Could not save important pages.");
    } finally {
      setSaving(false);
    }
  };

  if (!target.crawl_site) return null;

  const coverage = status?.coverage;
  const total = coverage?.pages_total ?? 0;
  const withShot = coverage?.pages_with_full_screenshot ?? 0;
  const pending = coverage?.jobs?.pending ?? 0;
  const pct = total ? Math.round((withShot / total) * 100) : 0;
  const patternsDirty = parsePatterns(patternsInput).join("|") !== savedPatterns.join("|");

  return (
    <div className="mt-4 space-y-3 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 font-medium text-slate-200">
            <Camera className="h-4 w-4 text-indigo-300" />
            Screenshot coverage
          </div>
          <p className="text-slate-400">
            {total === 0
              ? "No baseline yet - run a check first."
              : `${withShot} of ${total} pages have a full-page screenshot · ${
                  total - withShot
                } have a structural baseline only${pending ? ` (${pending} queued)` : ""}`}
          </p>
        </div>
        <button
          type="button"
          disabled={processing || pending === 0}
          onClick={() => void handleProcess()}
          title="The scheduler also processes queued screenshots in the background"
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 px-3 py-1.5 font-medium text-slate-200 hover:border-indigo-500 disabled:opacity-50"
        >
          {processing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
          Capture queued screenshots now
        </button>
      </div>

      {total > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full bg-emerald-500/70" style={{ width: `${pct}%` }} />
        </div>
      )}

      <div className="space-y-1.5">
        <label className="flex items-center gap-1.5 font-medium text-slate-300">
          <Star className="h-3.5 w-3.5 text-amber-300" />
          Important pages (always get a full-page screenshot on first scan)
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            value={patternsInput}
            onChange={(e) => setPatternsInput(e.target.value)}
            placeholder="/pricing*, /mobiles*, /product/*"
            className="min-w-[16rem] flex-1 rounded-lg border border-slate-700 bg-slate-950/90 px-3 py-1.5 text-white placeholder-slate-500 outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            disabled={saving || !patternsDirty}
            onClick={() => void handleSavePatterns()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
            Save
          </button>
        </div>
        <p className="text-[11px] text-slate-500">
          Comma-separated URL path patterns; <code>*</code> matches anything. The homepage is always included.
        </p>
      </div>

      {(message || error) && <p className={error ? "text-rose-300" : "text-slate-300"}>{error ?? message}</p>}

      {status && status.pages.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowPages((v) => !v)}
            className="inline-flex items-center gap-1 text-slate-400 hover:text-white"
          >
            {showPages ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            Pages ({status.pages.length})
          </button>
          {showPages && (
            <div className="mt-2 max-h-72 space-y-1 overflow-auto pr-1">
              {status.pages.map((p) => {
                const style = STATUS_STYLE[p.screenshot_status] ?? STATUS_STYLE.structural_only;
                let path = p.url;
                try {
                  const u = new URL(p.url);
                  path = `${u.pathname}${u.search}` || "/";
                } catch {
                  /* keep full url */
                }
                return (
                  <div
                    key={p.page_key}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-900/60 px-2.5 py-1.5"
                  >
                    <span className="truncate text-slate-300" title={p.url}>
                      {path}
                      {p.status === "removed" && <span className="ml-2 text-rose-300">(removed)</span>}
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      {p.screenshot_priority && p.screenshot_priority !== "normal" && (
                        <span className="rounded bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-300">
                          {p.screenshot_priority}
                        </span>
                      )}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] ring-1 ${style.cls}`}>
                        {style.label}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
