import { Link } from "react-router-dom";
import type { DashboardAlert } from "../lib/analytics/alerts";

interface AlertsPanelProps {
  alerts: DashboardAlert[];
}

function severityBadge(sev: DashboardAlert["severity"]): string {
  switch (sev) {
    case "critical":
      return "bg-red-600 text-white";
    case "warning":
      return "bg-amber-500 text-white";
    default:
      return "bg-sky-600 text-white";
  }
}

export function AlertsPanel({ alerts }: AlertsPanelProps) {
  return (
    <section
      aria-label="Portfolio and data alerts"
      className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-zinc-800">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
          Alerts &amp; Diagnostics ({alerts.length})
        </h2>
        <Link to="/settings" className="font-mono text-[11px] text-sky-600 hover:underline dark:text-sky-400">
          Data Status →
        </Link>
      </div>

      {alerts.length === 0 ? (
        <div className="mt-2.5 text-xs text-slate-500 dark:text-zinc-400">
          All datasets are fresh (&lt;24h) and no risk or concentration flags triggered.
        </div>
      ) : (
        <ul className="mt-2.5 space-y-2 text-xs">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className="flex flex-wrap items-start justify-between gap-2 rounded border border-slate-200 bg-slate-50/70 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-950/60"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${severityBadge(alert.severity)}`}
                  >
                    {alert.severity}
                  </span>
                  <span className="font-medium text-slate-900 dark:text-zinc-100">
                    {alert.title}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-zinc-400">{alert.detail}</p>
              </div>
              {alert.linkTo ? (
                <Link
                  to={alert.linkTo}
                  className="shrink-0 font-mono text-[11px] text-sky-600 hover:underline dark:text-sky-400"
                >
                  Inspect →
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
