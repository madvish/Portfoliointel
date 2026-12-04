import { formatInr, formatIstTimestamp, formatNumber, formatSignedPct, isStale } from "../lib/format";
import type { ForecastTier, TickerForecast } from "../types/data";

interface ForecastPanelProps {
  forecast: TickerForecast | null;
  ltp: number | null;
}

function tierBadgeStyle(tier: ForecastTier): string {
  switch (tier) {
    case "T1":
      return "border-[#111111] bg-neopop-500 text-white dark:border-white/80";
    case "T2":
      return "border-[#111111]/40 bg-chalk-100 text-[#111111] dark:border-[#393947] dark:bg-neoblack-850 dark:text-[#e6e6e0]";
    case "T3":
      return "border-[#111111] bg-amber-300 text-[#111111]";
    default:
      return "border-[#111111] bg-red-600 text-white";
  }
}

export function ForecastPanel({ forecast, ltp }: ForecastPanelProps) {
  if (!forecast) {
    return (
      <section className="neo-panel p-5 text-xs">
        <div className="neo-eyebrow font-mono">
          3-Year Forecast (FY27E–FY29E)
        </div>
        <div className="mt-2 text-[#45454f] dark:text-[#9c9cac]">
          n/a (ticker not found in forecasts.json)
        </div>
      </section>
    );
  }

  const stale = isStale(forecast.as_of, forecast.freshness);
  const upside = forecast.implied_upside_pct;
  const upsideTone =
    upside === null
      ? "text-[#45454f] dark:text-[#9c9cac]"
      : upside >= 0
        ? "text-emerald-600 dark:text-emerald-400"
        : "text-red-600 dark:text-red-400";

  return (
    <section className="neo-panel overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#111111]/15 px-5 py-3 dark:border-[#2a2a36]">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-display text-sm font-bold uppercase tracking-wider text-[#111111] dark:text-white">
            3-Year Forecast (FY27E–FY29E)
          </h2>
          <span
            className={`border-2 px-2 py-0.5 font-mono text-[11px] font-bold ${tierBadgeStyle(forecast.tier)}`}
          >
            {forecast.tier} · {forecast.confidence_label}
          </span>
          {stale ? (
            <span className="border-2 border-[#111111] bg-red-600 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-white dark:border-white/80">
              STALE
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs num-tabular">
          <span>
            LTP:{" "}
            <strong className="text-[#111111] dark:text-white">
              {formatInr(ltp, "exact")}
            </strong>
          </span>
          <span>
            Implied Upside:{" "}
            <strong className={upsideTone}>
              {upside !== null ? formatSignedPct(upside) : "n/a"}
            </strong>
          </span>
          <span className="text-[11px] text-[#555562] dark:text-[#9c9cac]">
            {forecast.source} · {formatIstTimestamp(forecast.as_of)}
          </span>
        </div>
      </div>

      {forecast.estimates.length === 0 ? (
        <div className="px-5 py-4 text-xs font-semibold text-red-600 dark:text-red-400">
          n/a ({forecast.reason ?? "No forecast estimates available"})
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b-2 border-[#111111]/15 font-mono text-[11px] font-bold uppercase tracking-wider text-[#45454f] dark:border-[#2a2a36] dark:text-[#9c9cac]">
                <th className="px-5 py-2.5">Period</th>
                <th className="px-3 py-2.5 text-right">Revenue (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right">EBITDA (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right">PAT (₹ Cr)</th>
                <th className="px-3 py-2.5 text-right">EPS (₹)</th>
                <th className="px-3 py-2.5 text-right">Target Price (₹)</th>
                <th className="px-4 py-2.5">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#111111]/10 dark:divide-[#262632]">
              {forecast.estimates.map((row) => (
                <tr key={row.fiscal_year} className="transition-colors hover:bg-chalk-100 dark:hover:bg-neoblack-850">
                  <td className="px-5 py-2.5 font-mono font-bold text-[#111111] dark:text-white">
                    {row.fiscal_year}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono num-tabular">
                    {formatNumber(row.revenue)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#45454f] dark:text-[#b4b4c4] num-tabular">
                    {formatNumber(row.ebitda)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono text-[#45454f] dark:text-[#b4b4c4] num-tabular">
                    {formatNumber(row.pat)}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold num-tabular">
                    {formatInr(row.eps, "exact")}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-bold text-neopop-600 dark:text-neopop-300 num-tabular">
                    {formatInr(row.target_price, "exact")}
                  </td>
                  <td className="px-4 py-2.5 text-[#555562] dark:text-[#9c9cac]">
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
