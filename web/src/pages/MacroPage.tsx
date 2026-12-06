import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkline } from "../components/Sparkline";
import { computePortfolioFactorExposure } from "../lib/analytics/factors";
import { analyzePortfolio } from "../lib/analytics/portfolio";
import { computeCorrelationMatrix } from "../lib/analytics/risk";
import { fetchDataFile, useAutoRefreshTick } from "../lib/dataClient";
import {
  formatIstTimestamp,
  formatNumber,
  formatSignedPct,
  isStale,
  macroSparklineValues,
} from "../lib/format";
import type { FactorMapPayload, MacroPayload, PricesPayload, ReportsPayload } from "../types/data";
import type { Holding } from "../types/portfolio";

interface MacroPageProps {
  holdings: Holding[];
  factorOverrides: Record<string, Record<string, number>>;
}

function changeColor(val: number | null): string {
  if (val === null) return "text-slate-500 dark:text-[#A0AEC0]";
  return val >= 0 ? "text-emerald-600 dark:text-[#20C997]" : "text-red-600 dark:text-[#F06575]";
}

export function MacroPage({ holdings, factorOverrides }: MacroPageProps) {
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [factorMap, setFactorMap] = useState<FactorMapPayload | null>(null);
  const [reports, setReports] = useState<ReportsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const refreshTick = useAutoRefreshTick();

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<MacroPayload>("macro.json"),
      fetchDataFile<PricesPayload>("prices.json"),
      fetchDataFile<FactorMapPayload>("factor_map.json"),
      fetchDataFile<ReportsPayload>("reports.json"),
    ]).then(([mRes, pRes, fmRes, rRes]) => {
      if (!active) return;
      setMacro(mRes.data);
      setError(mRes.error);
      setPrices(pRes.data);
      setFactorMap(fmRes.data);
      setReports(rRes?.data ?? null);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [refreshTick]);

  const seriesList = macro?.series ? Object.values(macro.series) : [];
  const priceMap = prices?.items ?? {};

  const { rows } = useMemo(
    () => analyzePortfolio(holdings, priceMap, prices?.as_of),
    [holdings, priceMap, prices?.as_of],
  );

  const factorExposures = useMemo(
    () => computePortfolioFactorExposure(rows, factorMap, macro, factorOverrides),
    [rows, factorMap, macro, factorOverrides],
  );

  const corrResult = useMemo(() => {
    const tickers =
      holdings.length >= 2
        ? holdings.map((h) => h.ticker.toUpperCase()).slice(0, 12)
        : Object.keys(priceMap).sort().slice(0, 10);
    return computeCorrelationMatrix(tickers, priceMap, 0.8);
  }, [holdings, priceMap]);

  return (
    <div className="space-y-6">
      <section className="space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3.5 dark:border-[#263149]">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
              Macro Benchmarks &amp; Factor Sensitivity
            </h1>
            <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
              Global &amp; Indian macro benchmarks, portfolio net factor sensitivity, and 1Y return correlations (&gt; 0.80 flagged).
            </p>
          </div>
          {macro ? (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-[#A0AEC0]">
              {isStale(macro.as_of, macro.freshness) ? (
                <span className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                  STALE
                </span>
              ) : null}
              <span className="num-tabular">as_of: {formatIstTimestamp(macro.as_of)}</span>
            </div>
          ) : null}
        </div>

        {loading ? (
          <div className="text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">Loading macro benchmarks...</div>
        ) : error ? (
          <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs font-medium text-red-600 dark:text-[#F06575]">
            {error}
          </div>
        ) : seriesList.length === 0 ? (
          <div className="saas-card p-4 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            n/a (no macro series found in macro.json)
          </div>
        ) : (
          <div className="saas-card overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                  <th className="px-5 py-3">Benchmark</th>
                  <th className="px-3 py-3">Symbol</th>
                  <th className="px-3 py-3 text-right">Last</th>
                  <th className="px-3 py-3 text-right">1D %</th>
                  <th className="px-3 py-3 text-right">1M %</th>
                  <th className="px-3 py-3 text-right">1Y %</th>
                  <th className="px-3 py-3">1Y Trend</th>
                  <th className="px-3 py-3">Source / IST as_of</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                {seriesList.map((item) => {
                  const stale = isStale(item.as_of, item.freshness);
                  return (
                    <tr key={item.symbol} className="transition-colors hover:bg-slate-50 dark:hover:bg-[#182238]/60">
                      <td className="px-5 py-2.5 font-medium text-slate-900 dark:text-[#E8EDF5]">
                        {item.label}
                      </td>
                      <td className="px-3 py-2.5 text-slate-500 dark:text-[#A0AEC0]">
                        {item.symbol}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                        {formatNumber(item.last, item.reason)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${changeColor(item.change_1d_pct)}`}>
                        {formatSignedPct(item.change_1d_pct)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${changeColor(item.change_1m_pct)}`}>
                        {formatSignedPct(item.change_1m_pct)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-semibold num-tabular ${changeColor(item.change_1y_pct)}`}>
                        {formatSignedPct(item.change_1y_pct)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Sparkline
                          values={macroSparklineValues(item)}
                          width={84}
                          height={24}
                          label={`${item.label} 1Y trend`}
                        />
                      </td>
                      <td className="px-3 py-2.5 text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0] num-tabular">
                        {item.source} · {formatIstTimestamp(item.as_of)}
                      </td>
                      <td className="px-4 py-2.5 text-[11px]">
                        {stale ? (
                          <span
                            title={item.reason ?? "Stale or missing"}
                            className="rounded-md bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white"
                          >
                            stale
                          </span>
                        ) : (
                          <span className="rounded-md border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                            ok
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="saas-card p-5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
          Portfolio Net Factor Exposure vs Today&apos;s Macro Moves
        </h2>
        {holdings.length === 0 ? (
          <p className="mt-2.5 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Import holdings on{" "}
            <Link to="/portfolio" className="font-medium text-[#8585F5] underline hover:text-[#9292FF]">
              Portfolio
            </Link>{" "}
            to compute weighted portfolio factor exposures.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:text-[#A0AEC0]">
                  <th className="py-2 pr-3">Factor</th>
                  <th className="py-2 pr-3 text-right">Net Exposure</th>
                  <th className="py-2 pr-3">Macro Proxy</th>
                  <th className="py-2 pr-3 text-right">Today 1D %</th>
                  <th className="py-2 text-right">Est. Sensitivity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                {factorExposures.map((f) => (
                  <tr key={f.key}>
                    <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-[#E8EDF5]">{f.label}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                      {f.netExposure >= 0 ? `+${f.netExposure.toFixed(2)}` : f.netExposure.toFixed(2)}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-500 dark:text-[#A0AEC0]">
                      {f.macroSymbol ?? "n/a"}
                    </td>
                    <td className={`py-2.5 pr-3 text-right font-semibold num-tabular ${changeColor(f.macroMove1dPct)}`}>
                      {formatSignedPct(f.macroMove1dPct)}
                    </td>
                    <td className={`py-2.5 text-right font-semibold num-tabular ${changeColor(f.estimatedPortfolioImpactPct)}`}>
                      {formatSignedPct(f.estimatedPortfolioImpactPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="saas-card space-y-3.5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
            1Y Daily Return Correlation Matrix ({corrResult.tickers.length} Tickers)
          </h2>
          <span className="text-[11px] font-medium text-[#8585F5]">
            Flagged pairs (&gt; 0.80): {corrResult.highPairs.length}
          </span>
        </div>

        {corrResult.highPairs.length > 0 ? (
          <div className="flex flex-wrap gap-2 text-xs">
            {corrResult.highPairs.map((pair) => (
              <span
                key={`${pair.a}-${pair.b}`}
                className="rounded-lg bg-[#1B1A45] px-2.5 py-1 font-semibold text-[#8585F5] ring-1 ring-[#8585F5]/30 num-tabular"
              >
                {pair.a} ↔ {pair.b}: {pair.correlation.toFixed(2)}
              </span>
            ))}
          </div>
        ) : null}

        {corrResult.tickers.length >= 2 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center text-[11px] num-tabular">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-[#263149] dark:text-[#A0AEC0]">
                  <th className="px-2 py-2 text-left font-medium">Ticker</th>
                  {corrResult.tickers.map((t) => (
                    <th key={t} className="px-2 py-2 font-medium">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                {corrResult.tickers.map((rowT) => (
                  <tr key={rowT}>
                    <td className="px-2 py-2 text-left font-semibold text-slate-900 dark:text-[#E8EDF5]">{rowT}</td>
                    {corrResult.tickers.map((colT) => {
                      const val = corrResult.matrix[rowT]?.[colT] ?? null;
                      const isFlag = rowT !== colT && val !== null && val > 0.8;
                      return (
                        <td
                          key={colT}
                          className={`px-2 py-2 ${
                            rowT === colT
                              ? "text-slate-400 dark:text-[#A0AEC0]/50"
                              : isFlag
                                ? "rounded bg-[#1B1A45] font-semibold text-[#8585F5]"
                                : "font-normal text-slate-600 dark:text-[#A0AEC0]"
                          }`}
                        >
                          {val !== null ? val.toFixed(2) : "n/a"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Need at least 2 tickers with 1Y daily history to build a correlation matrix.
          </div>
        )}
      </section>

      <section className="saas-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
              Macro &amp; Strategy Report Intelligence ({(reports?.macro_reports ?? []).length})
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-[#A0AEC0]">
              Sell-side macro, RBI policy, India strategy, and sector reports scanned from Telegram PDFs.
            </p>
          </div>
          <Link to="/reports" className="text-xs font-medium text-[#8585F5] hover:text-[#9292FF] hover:underline">
            Open Research PDFs →
          </Link>
        </div>

        {(reports?.macro_reports ?? []).length === 0 ? (
          <div className="mt-3 text-xs text-slate-500 dark:text-[#A0AEC0]">
            {reports?.reason || "No macro or sector PDF intelligence ingested yet."}
          </div>
        ) : (
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            {(reports?.macro_reports ?? []).slice(0, 6).map((item) => (
              <article
                key={item.id}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-white/[0.06] dark:bg-white/[0.02]"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-[#E8EDF5]">
                      {item.title || item.filename}
                    </h3>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-[#A0AEC0]">
                      {item.broker || "Institutional Research"} ·{" "}
                      {item.report_date || formatIstTimestamp(item.published_at)}
                    </div>
                  </div>
                  <span className="rounded bg-violet-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-violet-700 dark:text-violet-300">
                    {item.scope}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-700 dark:text-[#CBD5E1]">
                  {item.summary}
                </p>
                {item.key_takeaways.length > 0 ? (
                  <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-slate-600 dark:text-[#A0AEC0]">
                    {item.key_takeaways.slice(0, 3).map((pt, idx) => (
                      <li key={idx}>{pt}</li>
                    ))}
                  </ul>
                ) : null}
                {item.market_implication ? (
                  <div className="mt-2 rounded bg-white/70 px-2.5 py-1.5 text-[11px] text-slate-700 dark:bg-black/20 dark:text-[#CBD5E1]">
                    <span className="font-semibold">Implication:</span> {item.market_implication}
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
