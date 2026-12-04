import { Link } from "react-router-dom";
import type { DashboardAlert } from "../lib/analytics/alerts";

interface AlertsPanelProps {
  alerts: DashboardAlert[];
}

function severityBadge(sev: DashboardAlert["severity"]): string {
  switch (sev) {
    case "critical":
      return "border border-[#111111] bg-red-600 text-white dark:border-white/70";
    case "warning":
      return "border border-[#111111] bg-amber-400 text-[#111111]";
    default:
      return "border border-[#111111] bg-neopop-500 text-white dark:border-white/70";
  }
}

export function AlertsPanel({ alerts }: AlertsPanelProps) {
  return (
    <section
      aria-label="Portfolio and data alerts"
      className="neo-panel p-5"
    >
      <div className="flex items-center justify-between border-b-2 border-[#111111]/15 pb-2.5 dark:border-[#2a2a36]">
        <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#111111] dark:text-white">
          Alerts &amp; Diagnostics ({alerts.length})
        </h2>
        <Link to="/settings" className="font-mono text-[11px] font-bold text-neopop-600 hover:underline dark:text-neopop-300">
          Data Status →
        </Link>
      </div>

      {alerts.length === 0 ? (
        <div className="mt-3 text-xs text-[#45454f] dark:text-[#9c9cac]">
          All datasets are fresh (&lt;24h) and no risk or concentration flags triggered.
        </div>
      ) : (
        <ul className="mt-3 space-y-2 text-xs">
          {alerts.map((alert) => (
            <li
              key={alert.id}
              className="neo-panel-soft flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5"
            >
              <div className="min-w-0 space-y-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase ${severityBadge(alert.severity)}`}
                  >
                    {alert.severity}
                  </span>
                  <span className="font-bold text-[#111111] dark:text-white">
                    {alert.title}
                  </span>
                </div>
                <p className="text-[#45454f] dark:text-[#b4b4c4]">{alert.detail}</p>
              </div>
              {alert.linkTo ? (
                <Link
                  to={alert.linkTo}
                  className="shrink-0 font-mono text-[11px] font-bold text-neopop-600 hover:underline dark:text-neopop-300"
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
