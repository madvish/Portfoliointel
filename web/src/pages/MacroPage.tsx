import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Sparkline } from "../components/Sparkline";
import { computePortfolioFactorExposure } from "../lib/analytics/factors";
import { analyzePortfolio } from "../lib/analytics/portfolio";
import { computeCorrelationMatrix } from "../lib/analytics/risk";
import { fetchDataFile } from "../lib/dataClient";
import { formatIstTimestamp, formatNumber, formatSignedPct, isStale } from "../lib/format";
import type { FactorMapPayload, MacroPayload, PricesPayload } from "../types/data";
import type { Holding } from "../types/portfolio";

interface MacroPageProps {
  holdings: Holding[];
  factorOverrides: Record<string, Record<string, number>>;
}

function changeColor(val: number | null): string {
  if (val === null) return "text-slate-500 dark:text-zinc-400";
  return val >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400";
}

export function MacroPage({ holdings, factorOverrides }: MacroPageProps) {
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [factorMap, setFactorMap] = useState<FactorMapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<MacroPayload>("macro.json"),
      fetchDataFile<PricesPayload>("prices.json"),
      fetchDataFile<FactorMapPayload>("factor_map.json"),
    ]).then(([mRes, pRes, fmRes]) => {
      if (!active) return;
      setMacro(mRes.data);
      setError(mRes.error);
      setPrices(pRes.data);
      setFactorMap(fmRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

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
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-200 pb-3 dark:border-zinc-800">
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
              Macro Benchmarks &amp; Factor Sensitivity
            </h1>
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              Global &amp; Indian macro benchmarks, portfolio net factor sensitivity, and 1Y return correlations (&gt; 0.80 flagged).
            </p>
          </div>
          {macro ? (
            <div className="flex items-center gap-2 font-mono text-xs text-slate-500 dark:text-zinc-400">
              {isStale(macro.as_of, macro.freshness) ? (
                <span className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white">
                  STALE
                </span>
              ) : null}
              <span className="num-tabular">as_of: {formatIstTimestamp(macro.as_of)}</span>
            </div>
          ) : null}
        </div>

        {loading ? (
          <div className="text-xs text-slate-500 dark:text-zinc-400">Loading macro benchmarks...</div>
        ) : error ? (
          <div className="rounded border border-red-500/40 bg-red-500/5 p-3 text-xs text-red-600 dark:text-red-400">
            {error}
          </div>
        ) : seriesList.length === 0 ? (
          <div className="rounded border border-slate-200 bg-white p-4 text-xs text-slate-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
            n/a (no macro series found in macro.json)
          </div>
        ) : (
          <div className="overflow-x-auto rounded border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="px-4 py-2.5">Benchmark</th>
                  <th className="px-3 py-2.5">Symbol</th>
                  <th className="px-3 py-2.5 text-right">Last</th>
                  <th className="px-3 py-2.5 text-right">1D %</th>
                  <th className="px-3 py-2.5 text-right">1M %</th>
                  <th className="px-3 py-2.5 text-right">1Y %</th>
                  <th className="px-3 py-2.5">30D Trend</th>
                  <th className="px-3 py-2.5">Source / IST as_of</th>
                  <th className="px-3 py-2.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800/80">
                {seriesList.map((item) => {
                  const stale = isStale(item.as_of, item.freshness);
                  return (
                    <tr key={item.symbol} className="hover:bg-slate-50 dark:hover:bg-zinc-900/90">
                      <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-zinc-100">
                        {item.label}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-slate-500 dark:text-zinc-400">
                        {item.symbol}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold num-tabular">
                        {formatNumber(item.last, item.reason)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono num-tabular ${changeColor(item.change_1d_pct)}`}>
                        {formatSignedPct(item.change_1d_pct)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono num-tabular ${changeColor(item.change_1m_pct)}`}>
                        {formatSignedPct(item.change_1m_pct)}
                      </td>
                      <td className={`px-3 py-2.5 text-right font-mono num-tabular ${changeColor(item.change_1y_pct)}`}>
                        {formatSignedPct(item.change_1y_pct)}
                      </td>
                      <td className="px-3 py-2.5">
                        <Sparkline
                          values={item.sparkline}
                          changePct={item.change_1d_pct}
                          width={84}
                          height={24}
                          label={`${item.label} sparkline`}
                        />
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-500 dark:text-zinc-400 num-tabular">
                        {item.source} · {formatIstTimestamp(item.as_of)}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px]">
                        {stale ? (
                          <span
                            title={item.reason ?? "Stale or missing"}
                            className="rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white"
                          >
                            stale
                          </span>
                        ) : (
                          <span className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 dark:border-zinc-700 dark:text-zinc-300">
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

      <section className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
          Portfolio Net Factor Exposure vs Today&apos;s Macro Moves
        </h2>
        {holdings.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
            Import holdings on{" "}
            <Link to="/portfolio" className="text-sky-600 underline dark:text-sky-400">
              Portfolio
            </Link>{" "}
            to compute weighted portfolio factor exposures.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="py-2 pr-3">Factor</th>
                  <th className="py-2 pr-3 text-right">Net Exposure</th>
                  <th className="py-2 pr-3">Macro Proxy</th>
                  <th className="py-2 pr-3 text-right">Today 1D %</th>
                  <th className="py-2 text-right">Est. Sensitivity</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                {factorExposures.map((f) => (
                  <tr key={f.key}>
                    <td className="py-2 pr-3 font-medium">{f.label}</td>
                    <td className="py-2 pr-3 text-right font-mono font-semibold num-tabular">
                      {f.netExposure >= 0 ? `+${f.netExposure.toFixed(2)}` : f.netExposure.toFixed(2)}
                    </td>
                    <td className="py-2 pr-3 font-mono text-slate-500 dark:text-zinc-400">
                      {f.macroSymbol ?? "n/a"}
                    </td>
                    <td className={`py-2 pr-3 text-right font-mono num-tabular ${changeColor(f.macroMove1dPct)}`}>
                      {formatSignedPct(f.macroMove1dPct)}
                    </td>
                    <td className={`py-2 text-right font-mono num-tabular ${changeColor(f.estimatedPortfolioImpactPct)}`}>
                      {formatSignedPct(f.estimatedPortfolioImpactPct)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-zinc-200">
            1Y Daily Return Correlation Matrix ({corrResult.tickers.length} Tickers)
          </h2>
          <span className="font-mono text-[11px] text-amber-600 dark:text-amber-400">
            Flagged pairs (&gt; 0.80): {corrResult.highPairs.length}
          </span>
        </div>

        {corrResult.highPairs.length > 0 ? (
          <div className="flex flex-wrap gap-2 text-xs">
            {corrResult.highPairs.map((pair) => (
              <span
                key={`${pair.a}-${pair.b}`}
                className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 font-mono text-amber-700 dark:text-amber-400 num-tabular"
              >
                {pair.a} ↔ {pair.b}: {pair.correlation.toFixed(2)}
              </span>
            ))}
          </div>
        ) : null}

        {corrResult.tickers.length >= 2 ? (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-center font-mono text-[11px] num-tabular">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="px-2 py-1.5 text-left">Ticker</th>
                  {corrResult.tickers.map((t) => (
                    <th key={t} className="px-2 py-1.5">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                {corrResult.tickers.map((rowT) => (
                  <tr key={rowT}>
                    <td className="px-2 py-1.5 text-left font-semibold">{rowT}</td>
                    {corrResult.tickers.map((colT) => {
                      const val = corrResult.matrix[rowT]?.[colT] ?? null;
                      const isFlag = rowT !== colT && val !== null && val > 0.8;
                      return (
                        <td
                          key={colT}
                          className={`px-2 py-1.5 ${
                            rowT === colT
                              ? "text-slate-400 dark:text-zinc-600"
                              : isFlag
                                ? "bg-amber-500/15 font-semibold text-amber-600 dark:text-amber-400"
                                : "text-slate-700 dark:text-zinc-300"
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
          <div className="text-xs text-slate-500 dark:text-zinc-400">
            Need at least 2 tickers with 1Y daily history to build a correlation matrix.
          </div>
        )}
      </section>
    </div>
  );
}
