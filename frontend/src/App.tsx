import { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { fetchHealth } from "./api";
import WebsiteMonitoring from "./components/WebsiteMonitoring";

export default function App() {
  const [backendUp, setBackendUp] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    const check = () =>
      fetchHealth()
        .then((h) => !cancelled && setBackendUp(h.database_connected))
        .catch(() => !cancelled && setBackendUp(false));
    void check();
    const id = window.setInterval(check, 30000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="border-b border-slate-800/80 bg-slate-900/60 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                Website Change Monitoring
              </h1>
              <p className="text-xs text-slate-400">
                Structural baselines first · scheduled comparison · screenshots only when needed
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ring-1 ${
              backendUp
                ? "bg-emerald-500/10 text-emerald-300 ring-emerald-500/30"
                : backendUp === null
                  ? "bg-slate-800 text-slate-300 ring-slate-700"
                  : "bg-rose-500/10 text-rose-300 ring-rose-500/30"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                backendUp ? "bg-emerald-400" : backendUp === null ? "bg-slate-500" : "bg-rose-400"
              }`}
            />
            {backendUp ? "Backend connected" : backendUp === null ? "Connecting…" : "Backend unavailable"}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <WebsiteMonitoring />
      </main>
    </div>
  );
}
