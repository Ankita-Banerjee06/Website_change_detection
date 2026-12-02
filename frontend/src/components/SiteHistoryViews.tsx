import { useEffect, useMemo, useState } from "react";
import type { MonitorPageVersionRecord } from "../types";
import { ChangeItem, STATUS_TONE, Shot, pathOf } from "./SiteCheckView";

interface PageGroup {
  url: string;
  title: string | null;
  versions: MonitorPageVersionRecord[]; // oldest first
}

function groupByPage(history: MonitorPageVersionRecord[]): PageGroup[] {
  const map = new Map<string, PageGroup>();
  for (const v of history) {
    const group = map.get(v.page_key) ?? { url: v.url, title: v.page_title, versions: [] };
    group.versions.push(v);
    if (v.page_title) group.title = v.page_title;
    map.set(v.page_key, group);
  }
  const groups = Array.from(map.values());
  for (const g of groups) g.versions.sort((a, b) => a.version_number - b.version_number);
  // Pages with the most recent activity first.
  groups.sort((a, b) =>
    (b.versions[b.versions.length - 1]?.captured_at ?? "").localeCompare(
      a.versions[a.versions.length - 1]?.captured_at ?? ""
    )
  );
  return groups;
}

function pageImage(v: MonitorPageVersionRecord): string | null {
  return v.full_page_screenshot || v.reference_screenshot || null;
}

function VersionLabel({ v }: { v: MonitorPageVersionRecord }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className="font-medium text-white">v{v.version_number}</span>
      <span className={`rounded-full px-2 py-0.5 text-[11px] ring-1 ${STATUS_TONE[v.status]}`}>{v.status}</span>
      <span className="text-[11px] text-slate-500">{new Date(v.captured_at).toLocaleString()}</span>
    </span>
  );
}

function EmptyHistory() {
  return (
    <p className="py-8 text-center text-sm text-slate-400">
      No saved versions yet. Click <strong>Run Check</strong> to scan the site.
    </p>
  );
}

/** Versions tab for whole-site monitors: every page with its full version history. */
export function SiteVersionsView({ history }: { history: MonitorPageVersionRecord[] }) {
  const groups = useMemo(() => groupByPage(history), [history]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected =
    history.find((v) => v.version_id === selectedId) ??
    groups[0]?.versions[groups[0].versions.length - 1] ??
    null;

  if (history.length === 0) return <EmptyHistory />;

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-3 lg:col-span-5">
        {groups.map((g) => (
          <div key={g.url} className="rounded-xl border border-slate-800 bg-slate-950/40 p-3">
            <div className="truncate font-mono text-xs text-slate-200" title={g.url}>
              {pathOf(g.url)}
            </div>
            {g.title && <div className="truncate text-[11px] text-slate-500">{g.title}</div>}
            <div className="mt-2 space-y-1">
              {[...g.versions].reverse().map((v) => (
                <button
                  key={v.version_id}
                  type="button"
                  onClick={() => setSelectedId(v.version_id)}
                  className={`flex w-full flex-wrap items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition ${
                    selected?.version_id === v.version_id
                      ? "bg-indigo-600/20 ring-1 ring-indigo-500/50"
                      : "hover:bg-slate-800/60"
                  }`}
                >
                  <VersionLabel v={v} />
                  <span className="text-[11px] text-slate-400">
                    {v.changes.length > 0 ? `${v.changes.length} change${v.changes.length === 1 ? "" : "s"}` : "—"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-3 lg:col-span-7">
        {selected && (
          <>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs">
              <VersionLabel v={selected} />
              <a
                href={selected.url}
                target="_blank"
                rel="noreferrer"
                className="mt-1 block truncate text-[11px] text-indigo-300 hover:text-indigo-200"
              >
                {selected.url}
              </a>
              {selected.changed_aspects.length > 0 && (
                <div className="mt-1 text-[11px] text-slate-400">
                  Changed: {selected.changed_aspects.join(", ")}
                </div>
              )}
            </div>
            {selected.changes.length > 0 && (
              <ul className="space-y-2">
                {selected.changes.map((chg, idx) => (
                  <ChangeItem key={`${chg.change_type}-${idx}`} change={chg} />
                ))}
              </ul>
            )}
            {pageImage(selected) ? (
              <div className="space-y-1">
                <div className="text-[11px] font-medium text-slate-400">
                  {selected.status === "baseline" ? "Full page (first scan)" : "Full page at this version"}
                </div>
                <Shot path={pageImage(selected) as string} label={`v${selected.version_number} full page`} />
              </div>
            ) : (
              <p className="text-xs text-slate-500">No screenshot for this version.</p>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/** A side of the comparison that is not a screenshot: the page did not exist (yet / any more). */
const NOT_BEFORE = "__not_before__";

interface CompareOption {
  id: string;
  label: string;
  version: MonitorPageVersionRecord | null; // null = the page state before its first version
  placeholder?: string; // shown instead of a screenshot
}

/** Versions that can be shown in a before/after comparison, oldest first. */
function compareOptions(group: PageGroup): CompareOption[] {
  const first = group.versions[0];
  const options: CompareOption[] = [];
  if (first) {
    options.push(
      first.status === "added"
        ? {
            id: NOT_BEFORE,
            label: `Not on the site (before v${first.version_number})`,
            version: null,
            placeholder: `This page did not exist before v${first.version_number}: it was added to the site in that scan.`,
          }
        : {
            id: NOT_BEFORE,
            label: "No earlier scan",
            version: null,
            placeholder: `v${first.version_number} is the first scan of this page; there is nothing earlier to compare with.`,
          }
    );
  }
  for (const v of group.versions) {
    const when = new Date(v.captured_at).toLocaleString();
    if (v.status === "removed") {
      options.push({
        id: v.version_id,
        label: `v${v.version_number} · removed · ${when}`,
        version: v,
        placeholder: `The page was no longer on the site in v${v.version_number}.`,
      });
    } else if (pageImage(v)) {
      options.push({ id: v.version_id, label: `v${v.version_number} · ${v.status} · ${when}`, version: v });
    }
  }
  return options;
}

/** Before/After tab for whole-site monitors: pick a page and two of its versions. */
export function SiteCompareView({ history }: { history: MonitorPageVersionRecord[] }) {
  const groups = useMemo(() => groupByPage(history), [history]);
  const [pageUrl, setPageUrl] = useState<string>("");
  const group = groups.find((g) => g.url === pageUrl) ?? groups[0] ?? null;
  const options = useMemo(() => (group ? compareOptions(group) : []), [group]);
  const [beforeId, setBeforeId] = useState("");
  const [afterId, setAfterId] = useState("");

  // Default: the latest version against the one before it - never the same version twice.
  // With a single version, "before" is the page state before it (not on the site / no scan).
  useEffect(() => {
    const n = options.length;
    setAfterId(n > 1 ? options[n - 1].id : "");
    setBeforeId(n > 1 ? options[n - 2].id : "");
  }, [options]);

  if (history.length === 0 || !group) return <EmptyHistory />;

  const before = options.find((o) => o.id === beforeId) ?? null;
  const after = options.find((o) => o.id === afterId) ?? null;
  const select = (value: string, onChange: (v: string) => void, choices: CompareOption[]) => (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
    >
      {choices.map((o) => (
        <option key={o.id} value={o.id}>
          {o.label}
        </option>
      ))}
    </select>
  );
  const shownVersions = options.filter((o) => o.version);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="space-y-1">
          <div className="text-slate-400">Page</div>
          <select
            value={group.url}
            onChange={(e) => setPageUrl(e.target.value)}
            className="max-w-[320px] rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-white"
          >
            {groups.map((g) => (
              <option key={g.url} value={g.url}>
                {pathOf(g.url)} ({g.versions.length} version{g.versions.length === 1 ? "" : "s"})
              </option>
            ))}
          </select>
        </label>
        {shownVersions.length > 0 && (
          <>
            <label className="space-y-1">
              <div className="text-rose-300">Before</div>
              {select(beforeId, setBeforeId, options)}
            </label>
            <label className="space-y-1">
              <div className="text-emerald-300">After</div>
              {select(afterId, setAfterId, shownVersions)}
            </label>
          </>
        )}
      </div>

      {shownVersions.length === 0 ? (
        <p className="text-xs text-slate-400">
          This page has no screenshot yet (structural baseline only; it is captured in a background batch).
        </p>
      ) : (
        <>
          {before && after && before.id === after.id && (
            <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300">
              Before and After are the same version. Pick two different versions to compare.
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-2">
            {[
              { label: "Before", tone: "text-rose-300", o: before },
              { label: "After", tone: "text-emerald-300", o: after },
            ].map(({ label, tone, o }) => (
              <div key={label} className="space-y-1">
                <div className={`text-[11px] font-medium ${tone}`}>
                  {label}
                  {o?.version ? ` · v${o.version.version_number}` : ""}
                </div>
                {o && !o.placeholder && o.version && pageImage(o.version) ? (
                  <Shot path={pageImage(o.version) as string} label={`${label}: v${o.version.version_number}`} />
                ) : (
                  <div className="flex min-h-40 items-center justify-center rounded-lg border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
                    {o?.placeholder ?? "No screenshot."}
                  </div>
                )}
              </div>
            ))}
          </div>

          {after?.version && after.version.changes.length > 0 && after.id !== before?.id && (
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Changes in v{after.version.version_number} ({after.version.changes.length})
              </h4>
              <ul className="space-y-2">
                {after.version.changes.map((chg, idx) => (
                  <ChangeItem key={`${chg.change_type}-${idx}`} change={chg} />
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </div>
  );
}
