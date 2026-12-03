import { formatInr, formatIstTimestamp, formatNumber, formatSignedPct, isStale } from "../lib/format";
import type { ForecastTier, TickerForecast } from "../types/data";

interface ForecastPanelProps {
  forecast: TickerForecast | null;
  ltp: number | null;
}

function tierBadgeStyle(tier: ForecastTier): string {
  switch (tier) {
    case "T1":
      return "border-champagne-600/40 bg-champagne-500/15 text-champagne-700 dark:border-champagne-500/40 dark:text-champagne-300";
    case "T2":
      return "border-[#9e9483]/40 bg-[#9e9483]/15 text-[#5c5549] dark:text-[#d5d0c5]";
    case "T3":
      return "border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-400";
    default:
      return "border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400";
  }
}

export function ForecastPanel({ forecast, ltp }: ForecastPanelProps) {
  if (!forecast) {
    return (
      <section className="lux-panel p-5 text-xs">
        <div className="lux-eyebrow font-mono">
          3-Year Forecast (FY27E–FY29E)
        </div>
        <div className="mt-2 text-[#787164] dark:text-[#8f897d]">
          n/a (ticker not found in forecasts.json)
        </div>
      </section>
    );
  }

  const stale = isStale(forecast.as_of, forecast.freshness);
  const upside = forecast.implied_upside_pct;
  const upsideTone =
    upside === null
      ? "text-[#787164] dark:text-[#8f897d]"
      : upside >= 0
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-red-600 dark:text-red-400";

  return (
    <section className="lux-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e8e2d6] px-5 py-3 dark:border-[#20242e]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#2c2821] dark:text-[#ebe5da]">
            3-Year Forecast (FY27E–FY29E)
          </h2>
          <span
            className={`rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium ${tierBadgeStyle(forecast.tier)}`}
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
            <strong className="text-[#1a1815] dark:text-[#f2ede3]">
              {formatInr(ltp, "exact")}
            </strong>
          </span>
          <span>
            Implied Upside:{" "}
            <strong className={upsideTone}>
              {upside !== null ? formatSignedPct(upside) : "n/a"}
            </strong>
          </span>
          <span className="text-[11px] text-[#787164] dark:text-[#8c877c]">
            {forecast.source} · {formatIstTimestamp(forecast.as_of)}
          </span>
        </div>
      </div>

      {forecast.estimates.length === 0 ? (
        <div className="px-5 py-4 text-xs text-red-600 dark:text-red-400">
          n/a ({forecast.reason ?? "No forecast estimates available"})
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#e8e2d6] font-mono text-[11px] uppercase tracking-wider text-[#787164] dark:border-[#20242e] dark:text-[#8c877c]">
                <th className="px-5 py-2.5">Period</th>
                <th className="px-3 py-2.5 text-right">Revenue (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right">EBITDA (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right">PAT (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right">EPS (₹)</th>
                <th className="px-3 py-2.5 text-right">Target Price (₹)</th>
                <th className="px-4 py-2.5">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ece6da] dark:divide-[#1c202a]">
              {forecast.estimates.map((row) => (
                <tr key={row.fiscal_year} className="transition-colors hover:bg-alabaster-100/70 dark:hover:bg-obsidian-850/70">
                  <td className="px-5 py-2.5 font-mono font-semibold text-[#1a1815] dark:text-[#f2ede3]">
                    {row.fiscal_year}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono num-tabular">
                    {formatNumber(row.revenue)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#5c5549] dark:text-[#9c968a] num-tabular">
                    {formatNumber(row.ebitda)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#5c5549] dark:text-[#9c968a] num-tabular">
                    {formatNumber(row.pat)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-medium num-tabular">
                    {formatInr(row.eps, "exact")}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-champagne-700 dark:text-champagne-300 num-tabular">
                    {formatInr(row.target_price, "exact")}
                  </td>
                  <td className="px-4 py-2.5 text-[#787164] dark:text-[#8f897d]">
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
