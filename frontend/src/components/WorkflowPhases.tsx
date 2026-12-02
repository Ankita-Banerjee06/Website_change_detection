import { ArrowDown, CheckCircle2 } from "lucide-react";

const PHASES = [
  {
    id: 1 as const,
    title: "Phase 1: Initial baseline",
    tone: "border-indigo-500/40 bg-indigo-950/30",
    steps: [
      "Crawl all accessible website pages",
      "Scrape website structure and data",
      "Save structural baseline (Version 1)",
      "Capture priority screenshots and queue remaining screenshots",
      "Process pending screenshots in background batches",
    ],
  },
  {
    id: 2 as const,
    title: "Phase 2: Continuous monitoring",
    tone: "border-emerald-500/40 bg-emerald-950/30",
    steps: [
      "Run scheduled scans",
      "Scrape and compare with previous successful version",
      "Detect and identify changed elements",
      "Capture screenshots only when needed",
      "Save change history",
      "Update baseline after successful completion",
    ],
  },
];

/**
 * The monitoring workflow. `activePhase` highlights where the selected website currently is:
 * 1 = baseline not finished yet (no baseline, or screenshots still queued), 2 = monitoring.
 */
export default function WorkflowPhases({
  activePhase,
  phase1Done,
}: {
  activePhase?: 1 | 2;
  phase1Done?: boolean;
}) {
  let stepNo = 0;
  return (
    <div className="grid items-stretch gap-3 lg:grid-cols-[1fr_auto_1fr]">
      {PHASES.map((phase, idx) => {
        const active = activePhase === phase.id;
        const done = phase.id === 1 && phase1Done;
        return (
          <div key={phase.id} className="contents">
            {idx === 1 && (
              <div className="flex items-center justify-center text-slate-500">
                <ArrowDown className="h-4 w-4 lg:-rotate-90" />
              </div>
            )}
            <div
              className={`rounded-xl border p-4 transition ${
                active ? phase.tone : "border-slate-800 bg-slate-950/50"
              }`}
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-white">{phase.title}</h4>
                {active && (
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-medium text-white">
                    Current
                  </span>
                )}
                {done && !active && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" /> Done
                  </span>
                )}
              </div>
              <ol className="space-y-1 text-xs text-slate-300">
                {phase.steps.map((step) => {
                  stepNo += 1;
                  return (
                    <li key={step} className="flex gap-2">
                      <span className="w-4 shrink-0 text-right text-slate-500">{stepNo}.</span>
                      <span>{step}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          </div>
        );
      })}
    </div>
  );
}
