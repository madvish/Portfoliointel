import { formatInr, formatIstTimestamp, formatNumber, formatSignedPct, isStale } from "../lib/format";
import type { ForecastTier, TickerForecast } from "../types/data";

interface ForecastPanelProps {
  forecast: TickerForecast | null;
  ltp: number | null;
}

function tierBadgeStyle(tier: ForecastTier): string {
  switch (tier) {
    case "T1":
      return "border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400";
    case "T2":
      return "border-indigo-500/40 bg-indigo-500/15 text-indigo-600 dark:text-indigo-400";
    case "T3":
      return "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400";
    default:
      return "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400";
  }
}

export function ForecastPanel({ forecast, ltp }: ForecastPanelProps) {
  if (!forecast) {
    return (
      <section className="rounded border border-slate-200 bg-white p-4 text-xs dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="font-mono uppercase tracking-wider text-slate-500 dark:text-zinc-400">
          3-Year Forecast (FY27E–FY29E)
        </div>
        <div className="mt-2 text-slate-500 dark:text-zinc-400">
          n/a (ticker not found in forecasts.json)
        </div>
      </section>
    );
  }

  const stale = isStale(forecast.as_of, forecast.freshness);
  const upside = forecast.implied_upside_pct;
  const upsideTone =
    upside === null
      ? "text-slate-500 dark:text-zinc-400"
      : upside >= 0
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-red-600 dark:text-red-400";

  return (
    <section className="rounded border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5 dark:border-zinc-800">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
            3-Year Forecast (FY27E–FY29E)
          </h2>
          <span
            className={`rounded border px-2 py-0.5 font-mono text-[11px] font-medium ${tierBadgeStyle(forecast.tier)}`}
          >
            {forecast.tier} · {forecast.confidence_label}
          </span>
          {stale ? (
            <span className="rounded bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
              STALE
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs num-tabular">
          <span>
            LTP:{" "}
            <strong className="text-slate-900 dark:text-zinc-100">
              {formatInr(ltp, "exact")}
            </strong>
          </span>
          <span>
            Implied Upside:{" "}
            <strong className={upsideTone}>
              {upside !== null ? formatSignedPct(upside) : "n/a"}
            </strong>
          </span>
          <span className="text-[11px] text-slate-500 dark:text-zinc-400">
            {forecast.source} · {formatIstTimestamp(forecast.as_of)}
          </span>
        </div>
      </div>

      {forecast.estimates.length === 0 ? (
        <div className="px-4 py-4 text-xs text-red-600 dark:text-red-400">
          n/a ({forecast.reason ?? "No forecast estimates available"})
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                <th className="px-4 py-2">Period</th>
                <th className="px-3 py-2 text-right">Revenue (₹ Cr)</th>
                <th className="px-3 py-2 text-right">EBITDA (₹ Cr)</th>
                <th className="px-3 py-2 text-right">PAT (₹ Cr)</th>
                <th className="px-3 py-2 text-right">EPS (₹)</th>
                <th className="px-3 py-2 text-right">Target Price (₹)</th>
                <th className="px-3 py-2">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-zinc-800/80">
              {forecast.estimates.map((row) => (
                <tr key={row.fiscal_year} className="hover:bg-slate-50 dark:hover:bg-zinc-900/90">
                  <td className="px-4 py-2 font-mono font-semibold text-slate-900 dark:text-zinc-100">
                    {row.fiscal_year}
                  </td>
                  <td className="px-3 py-2 text-right font-mono num-tabular">
                    {formatNumber(row.revenue)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-600 dark:text-zinc-400 num-tabular">
                    {formatNumber(row.ebitda)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono text-slate-600 dark:text-zinc-400 num-tabular">
                    {formatNumber(row.pat)}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-medium num-tabular">
                    {formatInr(row.eps, "exact")}
                  </td>
                  <td className="px-3 py-2 text-right font-mono font-semibold text-sky-600 dark:text-sky-400 num-tabular">
                    {formatInr(row.target_price, "exact")}
                  </td>
                  <td className="px-3 py-2 text-slate-500 dark:text-zinc-400">
                    {row.note ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
