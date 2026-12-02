import { useMemo, useState } from "react";
import { ExternalLink, Minus, Pencil, Plus } from "lucide-react";
import { resolveMonitorFileUrl } from "../api";
import type { MonitorCheckRecord, MonitorPageVersionRecord, PageCheckResult, SemanticChange } from "../types";

/**
 * Plain-English summary of a scan for non-technical readers:
 * what was added, removed or changed (products, buttons, prices, text), with before/after
 * screenshots of the page and numbered boxes marking each change. Technical detail (API data,
 * selectors, layout shifts, style properties) stays in the "Technical details" view.
 */

type Kind = "added" | "removed" | "changed";

interface ClientChange {
  kind: Kind;
  title: string; // e.g. "Product added"
  text: string; // e.g. "iPhone 16 pro maxx abc 256GB · £1,000.00"
  before?: string;
  after?: string;
  box: number[] | null; // page coordinates [x, y, w, h]
}

const MAX_ITEMS_PER_PAGE = 8;
const PRICE_RE = /[£$€₹]\s?\d[\d,]*(?:\.\d{1,2})?/;
const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu;
const CTA_RE = /\b(view product|view details|add to basket|add to cart|buy now|shop now|learn more|read more)\b/gi;

function clean(text: string | null | undefined, max = 80): string {
  const t = (text ?? "").replace(EMOJI_RE, "").replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** "📱 APPLE iPhone 16 … £1,000.00 View product" -> { name: "iPhone 16 …", price: "£1,000.00" } */
function productParts(label: string): { name: string; price: string | null } {
  const price = label.match(PRICE_RE)?.[0] ?? null;
  let name = label.replace(EMOJI_RE, " ").replace(new RegExp(PRICE_RE, "g"), " ").replace(CTA_RE, " ");
  name = name.replace(/^\s*(?:[A-Z][A-Z&.-]+\s+)+/, ""); // leading brand label in capitals
  name = name.split(" · ")[0];
  return { name: clean(name, 70), price };
}

function roleOf(summary: string): string {
  const m = summary.match(/^(?:Added|Removed) ([a-z_]+)/);
  return m ? m[1] : "";
}

const ROLE_NAMES: Record<string, string> = {
  link: "Link",
  button: "Button",
  image: "Image",
  product_card: "Product",
  item: "Text",
  heading: "Heading",
  price: "Price",
};

/** Translate one technical change into one plain-English line (or null to hide it). */
function describe(change: SemanticChange): ClientChange | null {
  const box = change.coordinates ?? null;
  const oldV = clean(change.old_value);
  const newV = clean(change.new_value);
  switch (change.change_type) {
    case "item_added":
    case "item_deleted": {
      const kind: Kind = change.change_type === "item_added" ? "added" : "removed";
      const verb = kind === "added" ? "added" : "removed";
      const label = (kind === "added" ? change.new_value : change.old_value) ?? "";
      if (change.summary.includes("> block:")) {
        const { name, price } = productParts(label);
        return price
          ? { kind, title: `Product ${verb}`, text: `${name} · ${price}`, box }
          : { kind, title: `Section ${verb}`, text: clean(label), box };
      }
      const role = ROLE_NAMES[roleOf(change.summary)] ?? "Item";
      return { kind, title: `${role} ${verb}`, text: clean(label) || clean(change.element_key), box };
    }
    case "element_added":
    case "element_removed": {
      const kind: Kind = change.change_type === "element_added" ? "added" : "removed";
      return { kind, title: `Element ${kind}`, text: clean(kind === "added" ? change.new_value : change.old_value), box };
    }
    case "price_changed":
      return { kind: "changed", title: "Price changed", text: clean(change.parent_context, 50), before: oldV, after: newV, box };
    case "button_or_link_text_changed":
      return { kind: "changed", title: "Button text changed", text: "", before: oldV, after: newV, box };
    case "text_content_changed":
      if (oldV && newV) return { kind: "changed", title: "Text changed", text: "", before: oldV, after: newV, box };
      if (newV) return { kind: "added", title: "Text added", text: newV, box };
      if (oldV) return { kind: "removed", title: "Text removed", text: oldV, box };
      return null;
    case "item_modified":
      return { kind: "changed", title: "Content changed", text: "", before: oldV, after: newV, box };
    case "image_changed":
    case "background_image_changed":
    case "svg_changed":
      return { kind: "changed", title: "Image changed", text: "", box };
    case "section_added_or_removed":
      return change.new_value
        ? { kind: "added", title: "Section added", text: clean(change.new_value), box }
        : { kind: "removed", title: "Section removed", text: clean(change.old_value), box };
    case "page_added":
      return { kind: "added", title: "New page", text: "This page was added to the website.", box: null };
    case "page_removed":
      return { kind: "removed", title: "Page removed", text: "This page is no longer on the website.", box: null };
    case "style_changed":
      return { kind: "changed", title: "Appearance changed", text: clean(change.summary.split("'")[1] ?? ""), box };
    default:
      // api_data_changed, stylesheet_changed, layout shifts, ordering notes: technical only.
      return null;
  }
}

function clientChanges(changes: SemanticChange[]): ClientChange[] {
  const out: ClientChange[] = [];
  const contentBoxes = new Set<string>();
  for (const c of changes) {
    const d = describe(c);
    if (!d) continue;
    if (d.title !== "Appearance changed" && d.box) contentBoxes.add(d.box.join(","));
    out.push(d);
  }
  // A style change on an element whose text already changed is the same change: show it once.
  return out.filter((d) => !(d.title === "Appearance changed" && d.box && contentBoxes.has(d.box.join(","))));
}

const KIND_STYLE: Record<Kind, { chip: string; box: string; icon: typeof Plus; word: string }> = {
  added: { chip: "bg-emerald-500/15 text-emerald-300", box: "border-emerald-400 bg-emerald-400/10", icon: Plus, word: "Added" },
  removed: { chip: "bg-rose-500/15 text-rose-300", box: "border-rose-400 bg-rose-400/10", icon: Minus, word: "Removed" },
  changed: { chip: "bg-amber-500/15 text-amber-300", box: "border-amber-400 bg-amber-400/10", icon: Pencil, word: "Changed" },
};

function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return `${u.pathname}${u.search}` || "/";
  } catch {
    return url;
  }
}

function imageOf(v: MonitorPageVersionRecord | undefined): string | null {
  return v ? v.reference_screenshot || v.full_page_screenshot || null : null;
}

/** Full-page screenshot with numbered boxes over the changed areas. */
function MarkedShot({
  path,
  marks,
  active,
  onPick,
}: {
  path: string;
  marks: { n: number; kind: Kind; box: number[] }[];
  active: number | null;
  onPick: (n: number) => void;
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  return (
    <div className="max-h-[560px] overflow-y-auto rounded-lg border border-slate-700 bg-white">
      <div className="relative">
        <img
          src={resolveMonitorFileUrl(path)}
          alt="Page screenshot"
          onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
          className="block w-full"
        />
        {size &&
          marks.map(({ n, kind, box }) => (
            <button
              key={n}
              type="button"
              onClick={() => onPick(n)}
              title={`Change ${n}`}
              className={`absolute rounded border-2 transition ${KIND_STYLE[kind].box} ${
                active === n ? "ring-4 ring-indigo-400/60" : active !== null ? "opacity-40" : ""
              }`}
              style={{
                left: `${(box[0] / size.w) * 100}%`,
                top: `${(box[1] / size.h) * 100}%`,
                width: `${(Math.max(box[2], 8) / size.w) * 100}%`,
                height: `${(Math.max(box[3], 8) / size.h) * 100}%`,
              }}
            >
              <span className="absolute -left-2 -top-2 flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[10px] font-bold text-white">
                {n}
              </span>
            </button>
          ))}
      </div>
    </div>
  );
}

function PageSummary({ result, history }: { result: PageCheckResult; history: MonitorPageVersionRecord[] }) {
  const items = useMemo(() => clientChanges(result.changes), [result.changes]);
  const [active, setActive] = useState<number | null>(null);

  const versions = history
    .filter((v) => v.url === result.page_url)
    .sort((a, b) => a.version_number - b.version_number);
  const afterVersion = versions.find((v) => v.version_number === result.version_number);
  const beforeVersion = [...versions]
    .reverse()
    .find((v) => result.version_number != null && v.version_number < result.version_number && imageOf(v));
  const afterImage = result.full_page_screenshot || imageOf(afterVersion);
  const beforeImage = result.status === "added" ? null : imageOf(beforeVersion);

  const shown = items.slice(0, MAX_ITEMS_PER_PAGE);
  const numbered = shown.map((item, i) => ({ ...item, n: i + 1 }));
  const beforeMarks = numbered
    .filter((i) => i.box && i.kind !== "added")
    .map((i) => ({ n: i.n, kind: i.kind, box: i.box as number[] }));
  const afterMarks = numbered
    .filter((i) => i.box && i.kind !== "removed")
    .map((i) => ({ n: i.n, kind: i.kind, box: i.box as number[] }));

  const heading =
    result.status === "added" ? "New page" : result.status === "removed" ? "Page removed" : "Changed";
  const tone =
    result.status === "added"
      ? KIND_STYLE.added.chip
      : result.status === "removed"
        ? KIND_STYLE.removed.chip
        : KIND_STYLE.changed.chip;

  return (
    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${tone}`}>{heading}</span>
        <a
          href={result.page_url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 font-mono text-sm text-slate-100 hover:text-indigo-300"
        >
          {pathOf(result.page_url)} <ExternalLink className="h-3 w-3" />
        </a>
        {result.page_title && <span className="text-xs text-slate-500">{result.page_title}</span>}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        {/* Screenshots */}
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          {result.status !== "added" && (
            <div className="min-w-0 space-y-1">
              <div className="text-xs font-medium text-slate-400">
                Before{beforeVersion ? ` (${new Date(beforeVersion.captured_at).toLocaleString()})` : ""}
              </div>
              {beforeImage ? (
                <MarkedShot path={beforeImage} marks={beforeMarks} active={active} onPick={setActive} />
              ) : (
                <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">
                  No earlier screenshot of this page.
                </div>
              )}
            </div>
          )}
          {result.status !== "removed" && (
            <div className={`min-w-0 space-y-1 ${result.status === "added" ? "sm:col-span-2" : ""}`}>
              <div className="text-xs font-medium text-slate-400">
                After{afterVersion ? ` (${new Date(afterVersion.captured_at).toLocaleString()})` : ""}
              </div>
              {afterImage ? (
                <MarkedShot path={afterImage} marks={afterMarks} active={active} onPick={setActive} />
              ) : (
                <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-slate-700 p-4 text-center text-xs text-slate-500">
                  No screenshot of the new version.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Plain-English change list */}
        <div className="min-w-0 space-y-2">
          <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">What changed</div>
          {numbered.length === 0 ? (
            <p className="text-xs text-slate-400">
              {result.status === "added"
                ? "This page is new on the website."
                : result.status === "removed"
                  ? "This page is no longer on the website."
                  : "Only behind-the-scenes data changed; nothing visible on the page."}
            </p>
          ) : (
            <ol className="space-y-2">
              {numbered.map((item) => {
                const style = KIND_STYLE[item.kind];
                const Icon = style.icon;
                return (
                  <li key={item.n}>
                    <button
                      type="button"
                      onClick={() => setActive(active === item.n ? null : item.n)}
                      className={`w-full rounded-lg border p-2.5 text-left text-sm transition ${
                        active === item.n ? "border-indigo-500 bg-slate-900" : "border-slate-800 bg-slate-900/50 hover:border-slate-600"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[10px] font-bold text-white">
                          {item.n}
                        </span>
                        <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium ${style.chip}`}>
                          <Icon className="h-3 w-3" />
                          {item.title}
                        </span>
                      </div>
                      {item.text && <div className="mt-1.5 break-words text-slate-100">{item.text}</div>}
                      {(item.before || item.after) && (
                        <div className="mt-1.5 space-y-0.5 break-words text-xs">
                          {item.before && <div className="text-rose-300 line-through decoration-rose-400/60">{item.before}</div>}
                          {item.after && <div className="text-emerald-300">{item.after}</div>}
                        </div>
                      )}
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          {items.length > MAX_ITEMS_PER_PAGE && (
            <p className="text-xs text-slate-500">
              +{items.length - MAX_ITEMS_PER_PAGE} smaller changes (see Technical details).
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function ClientChangeSummary({
  check,
  history,
}: {
  check: MonitorCheckRecord;
  history: MonitorPageVersionRecord[];
}) {
  const results = check.page_results ?? [];
  const touched = results.filter((r) => r.status === "changed" || r.status === "added" || r.status === "removed");
  // Pages where only behind-the-scenes data (API responses, stylesheets) changed are counted, not shown.
  const changed = touched.filter((r) => r.status !== "changed" || clientChanges(r.changes).length > 0);
  const dataOnly = touched.length - changed.length;
  const unchanged = results.filter((r) => r.status === "unchanged").length;
  const failed = results.filter((r) => r.status === "failed").length;

  if (check.status === "baseline_saved") {
    return (
      <p className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm text-slate-300">
        First scan complete: {check.pages_crawled ?? 0} pages recorded. Future scans will show here what was
        added, removed or changed on the website.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-300">
        {changed.length === 0
          ? "No visible changes on the website."
          : `${changed.length} page${changed.length === 1 ? "" : "s"} with visible changes`}
        {unchanged > 0 ? ` · ${unchanged} unchanged` : ""}
        {dataOnly > 0
          ? ` · ${dataOnly} with behind-the-scenes data changes only (nothing visible)`
          : ""}
        {failed > 0 ? ` · ${failed} could not be checked` : ""}
      </p>
      {changed.map((r) => (
        <PageSummary key={r.page_url} result={r} history={history} />
      ))}
    </div>
  );
}
