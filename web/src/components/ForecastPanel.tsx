import { formatInr, formatIstTimestamp, formatNumber, formatSignedPct, isStale } from "../lib/format";
import type { ForecastTier, TickerForecast } from "../types/data";

interface ForecastPanelProps {
  forecast: TickerForecast | null;
  ltp: number | null;
}

function tierBadgeStyle(tier: ForecastTier): string {
  switch (tier) {
    case "T1":
      return "bg-[#7778F5]/20 text-[#5D5EE5] ring-1 ring-[#7778F5]/30 dark:text-[#A5A6FA]";
    case "T2":
      return "border border-slate-200 bg-slate-100 text-slate-700 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-slate-200";
    case "T3":
      return "bg-amber-500/15 text-amber-700 ring-1 ring-amber-500/30 dark:text-amber-300";
    default:
      return "bg-red-500/15 text-red-600 ring-1 ring-red-500/30 dark:text-red-400";
  }
}

export function ForecastPanel({ forecast, ltp }: ForecastPanelProps) {
  if (!forecast) {
    return (
      <section className="saas-card p-5 text-xs">
        <div className="saas-eyebrow">
          3-Year Forecast (FY27E–FY29E)
        </div>
        <div className="mt-2 text-slate-500 dark:text-[#94A3B8]">
          n/a (ticker not found in forecasts.json)
        </div>
      </section>
    );
  }

  const stale = isStale(forecast.as_of, forecast.freshness);
  const upside = forecast.implied_upside_pct;
  const upsideTone =
    upside === null
      ? "text-slate-500 dark:text-[#94A3B8]"
      : upside >= 0
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-red-600 dark:text-red-400";

  return (
    <section className="saas-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-[#202B40]">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
            3-Year Forecast (FY27E–FY29E)
          </h2>
          <span
            className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-medium ${tierBadgeStyle(forecast.tier)}`}
          >
            {forecast.tier} · {forecast.confidence_label}
          </span>
          {stale ? (
            <span className="rounded-md bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-white">
              STALE
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs num-tabular">
          <span className="text-slate-600 dark:text-[#94A3B8]">
            LTP:{" "}
            <strong className="text-slate-900 dark:text-white">
              {formatInr(ltp, "exact")}
            </strong>
          </span>
          <span className="text-slate-600 dark:text-[#94A3B8]">
            Implied Upside:{" "}
            <strong className={upsideTone}>
              {upside !== null ? formatSignedPct(upside) : "n/a"}
            </strong>
          </span>
          <span className="text-[11px] text-slate-400 dark:text-[#64748B]">
            {forecast.source} · {formatIstTimestamp(forecast.as_of)}
          </span>
        </div>
      </div>

      {forecast.estimates.length === 0 ? (
        <div className="px-5 py-4 text-xs font-medium text-red-600 dark:text-red-400">
          n/a ({forecast.reason ?? "No forecast estimates available"})
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 font-medium uppercase tracking-wider text-slate-500 dark:border-[#202B40] dark:bg-[#0B1122] dark:text-[#94A3B8]">
                <th className="px-5 py-2.5 text-[11px]">Period</th>
                <th className="px-3 py-2.5 text-right text-[11px]">Revenue (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right text-[11px]">EBITDA (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right text-[11px]">PAT (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right text-[11px]">EPS (₹)</th>
                <th className="px-3 py-2.5 text-right text-[11px]">Target Price (₹)</th>
                <th className="px-4 py-2.5 text-[11px]">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#202B40]">
              {forecast.estimates.map((row) => (
                <tr key={row.fiscal_year} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#141E36]">
                  <td className="px-5 py-2.5 font-mono font-semibold text-slate-900 dark:text-white">
                    {row.fiscal_year}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-700 dark:text-slate-200 num-tabular">
                    {formatNumber(row.revenue)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-500 dark:text-[#94A3B8] num-tabular">
                    {formatNumber(row.ebitda)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-slate-500 dark:text-[#94A3B8] num-tabular">
                    {formatNumber(row.pat)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-medium text-slate-900 dark:text-white num-tabular">
                    {formatInr(row.eps, "exact")}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-[#7778F5] num-tabular">
                    {formatInr(row.target_price, "exact")}
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 dark:text-[#94A3B8]">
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
