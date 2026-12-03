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
      return "border border-champagne-600/40 bg-champagne-500/20 text-champagne-700 dark:border-champagne-500/40 dark:text-champagne-300";
    default:
      return "border border-[#dad3c4] bg-alabaster-100 text-[#524c41] dark:border-[#2a2f3c] dark:bg-obsidian-850 dark:text-[#c7c1b6]";
  }
}

export function AlertsPanel({ alerts }: AlertsPanelProps) {
  return (
    <section
      aria-label="Portfolio and data alerts"
      className="lux-panel p-5"
    >
      <div className="flex items-center justify-between border-b border-[#e8e2d6] pb-2.5 dark:border-[#20242e]">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
          Alerts &amp; Diagnostics ({alerts.length})
        </h2>
        <Link to="/settings" className="font-mono text-[11px] text-champagne-700 hover:underline dark:text-champagne-300">
          Data Status →
        </Link>
      </div>

      {alerts.length === 0 ? (
        <div className="mt-3 text-xs text-[#787164] dark:text-[#8f897d]">
          All datasets are fresh (&lt;24h) and no risk or concentration flags triggered.
        </div>
      ) : (
        <ul className="mt-3 space-y-2 text-xs">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className="lux-panel-soft flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase ${severityBadge(alert.severity)}`}
                  >
                    {alert.severity}
                  </span>
                  <span className="font-medium text-[#1a1815] dark:text-[#f2ede3]">
                    {alert.title}
                  </span>
                </div>
                <p className="text-[#5c5549] dark:text-[#9c968a]">{alert.detail}</p>
              </div>
              {alert.linkTo ? (
                <Link
                  to={alert.linkTo}
                  className="shrink-0 font-mono text-[11px] text-champagne-700 hover:underline dark:text-champagne-300"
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
