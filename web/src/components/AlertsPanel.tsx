import { Link } from "react-router-dom";
import type { DashboardAlert } from "../lib/analytics/alerts";

interface AlertsPanelProps {
  alerts: DashboardAlert[];
}

function severityBadge(sev: DashboardAlert["severity"]): string {
  switch (sev) {
    case "critical":
      return "bg-red-500/15 text-red-600 ring-1 ring-red-500/30 dark:text-[#F06575]";
    case "warning":
      return "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30 dark:text-amber-300";
    default:
      return "bg-[#1B1A45] text-[#8585F5] ring-1 ring-[#8585F5]/30";
  }
}

export function AlertsPanel({ alerts }: AlertsPanelProps) {
  return (
    <section
      aria-label="Portfolio and data alerts"
      className="saas-card p-5"
    >
      <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-[#263149]">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
          Alerts &amp; Diagnostics ({alerts.length})
        </h2>
        <Link to="/settings" className="text-xs font-medium text-[#8585F5] transition-colors hover:text-[#9292FF]">
          Data Status →
        </Link>
      </div>

      {alerts.length === 0 ? (
        <div className="mt-3 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
          All datasets are fresh (&lt;24h) and no risk or concentration flags triggered.
        </div>
      ) : (
        <ul className="mt-3 space-y-2.5 text-xs">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className="saas-card-subtle flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium uppercase ${severityBadge(alert.severity)}`}
                  >
                    {alert.severity}
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-[#E8EDF5]">
                    {alert.title}
                  </span>
                </div>
                <p className="font-normal text-slate-600 dark:text-[#A0AEC0]">{alert.detail}</p>
              </div>
              {alert.linkTo ? (
                <Link
                  to={alert.linkTo}
                  className="shrink-0 text-[11px] font-medium text-[#8585F5] hover:text-[#9292FF]"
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
