import {
  BarElement,
  CategoryScale,
  Chart as ChartJS,
  Legend,
  LinearScale,
  Tooltip,
} from "chart.js";
import { useEffect, useMemo, useState } from "react";
import { Bar } from "react-chartjs-2";
import { Link } from "react-router-dom";
import {
  buildConsolidationAnalysis,
  exportConsolidationCsv,
  suggestDecisionsByConviction,
} from "../lib/analytics/consolidation";
import { analyzePortfolio } from "../lib/analytics/portfolio";
import { fetchDataFile } from "../lib/dataClient";
import { canRenderCanvas, formatSignedPct } from "../lib/format";
import {
  loadConsolidationDecisions,
  loadTargetCount,
  saveConsolidationDecisions,
  saveTargetCount,
} from "../lib/storage/consolidation";
import type {
  FactorMapPayload,
  ForecastsPayload,
  MacroPayload,
  NewsPayload,
  PricesPayload,
} from "../types/data";
import type {
  ConsolidationAction,
  ConvictionWeights,
  Holding,
} from "../types/portfolio";

ChartJS.register(CategoryScale, LinearScale, BarElement, Tooltip, Legend);

interface ConsolidationPageProps {
  holdings: Holding[];
  convictionWeights: ConvictionWeights;
  factorOverrides: Record<string, Record<string, number>>;
}

function downloadCsv(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function deltaTone(val: number): string {
  if (val > 0) return "text-emerald-600 dark:text-emerald-400";
  if (val < 0) return "text-red-600 dark:text-red-400";
  return "text-slate-500 dark:text-zinc-400";
}

export function ConsolidationPage({
  holdings,
  convictionWeights,
  factorOverrides,
}: ConsolidationPageProps) {
  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [forecasts, setForecasts] = useState<ForecastsPayload | null>(null);
  const [news, setNews] = useState<NewsPayload | null>(null);
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [factorMap, setFactorMap] = useState<FactorMapPayload | null>(null);
  const [loading, setLoading] = useState(true);

  const [targetCount, setTargetCount] = useState<number>(() => loadTargetCount());
  const [decisions, setDecisions] = useState<Record<string, ConsolidationAction>>(() =>
    loadConsolidationDecisions(),
  );
  const [blindTest, setBlindTest] = useState(false);

  useEffect(() => {
    saveTargetCount(targetCount);
  }, [targetCount]);

  useEffect(() => {
    saveConsolidationDecisions(decisions);
  }, [decisions]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<PricesPayload>("prices.json"),
      fetchDataFile<ForecastsPayload>("forecasts.json"),
      fetchDataFile<NewsPayload>("news.json"),
      fetchDataFile<MacroPayload>("macro.json"),
      fetchDataFile<FactorMapPayload>("factor_map.json"),
    ]).then(([pRes, fRes, nRes, mRes, fmRes]) => {
      if (!active) return;
      setPrices(pRes.data);
      setForecasts(fRes.data);
      setNews(nRes.data);
      setMacro(mRes.data);
      setFactorMap(fmRes.data);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const priceMap = prices?.items ?? {};
  const { rows: enrichedRows } = useMemo(
    () => analyzePortfolio(holdings, priceMap, prices?.as_of),
    [holdings, priceMap, prices?.as_of],
  );

  const analysis = useMemo(
    () =>
      buildConsolidationAnalysis({
        enrichedRows,
        prices: priceMap,
        forecasts: forecasts?.tickers ?? {},
        articles: news?.articles ?? [],
        macro,
        factorMap,
        factorOverrides,
        convictionWeights,
        decisions,
      }),
    [
      enrichedRows,
      priceMap,
      forecasts,
      news,
      macro,
      factorMap,
      factorOverrides,
      convictionWeights,
      decisions,
    ],
  );

  const handleActionChange = (ticker: string, action: ConsolidationAction) => {
    setDecisions((prev) => ({ ...prev, [ticker]: action }));
  };

  const handleAutoSuggest = () => {
    setDecisions(suggestDecisionsByConviction(analysis.rows, targetCount));
  };

  const handleResetAllKeep = () => {
    setDecisions({});
  };

  const sectorChartData = useMemo(() => {
    const allSectors = Array.from(
      new Set([
        ...analysis.before.sectorWeights.map((s) => s.sector),
        ...analysis.after.sectorWeights.map((s) => s.sector),
      ]),
    );
    const beforeMap = new Map(analysis.before.sectorWeights.map((s) => [s.sector, s.weightPct]));
    const afterMap = new Map(analysis.after.sectorWeights.map((s) => [s.sector, s.weightPct]));
    return {
      labels: allSectors,
      datasets: [
        {
          label: "Before %",
          data: allSectors.map((sec) => beforeMap.get(sec) ?? 0),
          backgroundColor: "rgba(148, 163, 184, 0.7)",
        },
        {
          label: "After %",
          data: allSectors.map((sec) => afterMap.get(sec) ?? 0),
          backgroundColor: "rgba(14, 165, 233, 0.85)",
        },
      ],
    };
  }, [analysis.before.sectorWeights, analysis.after.sectorWeights]);

  if (holdings.length === 0) {
    return (
      <section className="rounded border border-sky-500/30 bg-sky-500/5 p-5 text-xs">
        <h1 className="font-mono text-sm font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
          Consolidation Lab
        </h1>
        <p className="mt-2 text-slate-600 dark:text-zinc-300">
          Import your holdings on the{" "}
          <Link to="/portfolio" className="font-semibold text-sky-600 underline dark:text-sky-400">
            Portfolio
          </Link>{" "}
          page first to rank positions by conviction, simulate Keep / Trim / Exit toward 15–20 core names, and compare before-vs-after portfolio risk.
        </p>
      </section>
    );
  }

  const returnDelta =
    analysis.before.weighted3yImpliedReturnPct !== null &&
    analysis.after.weighted3yImpliedReturnPct !== null
      ? analysis.after.weighted3yImpliedReturnPct - analysis.before.weighted3yImpliedReturnPct
      : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-zinc-800">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-slate-900 dark:text-zinc-100">
            Consolidation Lab
          </h1>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Rank holdings bottom-up by conviction, apply Keep / Trim (50%) / Exit (0%), and test concentrating toward 15–20 names.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 rounded border border-slate-300 bg-white px-2.5 py-1 font-mono text-xs dark:border-zinc-700 dark:bg-zinc-900">
            <span>Target:</span>
            <input
              type="range"
              aria-label="Target holdings count"
              min={15}
              max={20}
              value={targetCount}
              onChange={(e) => setTargetCount(Number(e.target.value))}
              className="w-24 accent-sky-500"
            />
            <strong className="w-5 text-right text-sky-500 num-tabular">{targetCount}</strong>
          </label>

          <button
            type="button"
            onClick={handleAutoSuggest}
            className="rounded bg-sky-600 px-3 py-1.5 font-mono text-xs font-medium text-white hover:bg-sky-500"
          >
            Auto-Keep Top {targetCount}
          </button>

          <button
            type="button"
            onClick={() => setBlindTest((v) => !v)}
            className={`rounded border px-2.5 py-1.5 font-mono text-xs ${
              blindTest
                ? "border-sky-500 bg-sky-500/15 text-sky-600 dark:text-sky-400"
                : "border-slate-300 text-slate-700 dark:border-zinc-700 dark:text-zinc-300"
            }`}
          >
            {blindTest ? "Blind Test: ON" : "Blind Test"}
          </button>

          <button
            type="button"
            onClick={handleResetAllKeep}
            className="rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Reset Keep
          </button>

          <button
            type="button"
            onClick={() =>
              downloadCsv("consolidation_plan.csv", exportConsolidationCsv(analysis.rows))
            }
            className="rounded border border-slate-300 px-2.5 py-1.5 font-mono text-xs text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            Export CSV
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-slate-500 dark:text-zinc-400">Loading market &amp; forecast context...</div>
      ) : (
        <>
          <section
            aria-label="Before vs After Metrics"
            className="grid grid-cols-2 gap-2.5 sm:grid-cols-5"
          >
            <div className="rounded border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                Holdings Count
              </div>
              <div className="mt-1 font-mono text-base font-semibold num-tabular">
                {analysis.before.holdingsCount} →{" "}
                <span className="text-sky-500">{analysis.after.holdingsCount}</span>
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                Top-5 Concentration
              </div>
              <div className="mt-1 font-mono text-base font-semibold num-tabular">
                {analysis.before.top5ConcentrationPct?.toFixed(1) ?? "n/a"}% →{" "}
                <span className="text-sky-500">
                  {analysis.after.top5ConcentrationPct?.toFixed(1) ?? "n/a"}%
                </span>
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                HHI Index
              </div>
              <div className="mt-1 font-mono text-base font-semibold num-tabular">
                {analysis.before.hhi !== null ? Math.round(analysis.before.hhi) : "n/a"} →{" "}
                <span className="text-sky-500">
                  {analysis.after.hhi !== null ? Math.round(analysis.after.hhi) : "n/a"}
                </span>
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                Portfolio Beta (1Y)
              </div>
              <div className="mt-1 font-mono text-base font-semibold num-tabular">
                {analysis.before.portfolioBeta ?? "n/a"} →{" "}
                <span className="text-sky-500">{analysis.after.portfolioBeta ?? "n/a"}</span>
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900/70">
              <div className="font-mono text-[10px] uppercase text-slate-500 dark:text-zinc-400">
                Wtd 3Y Implied Return
              </div>
              <div className="mt-1 font-mono text-base font-semibold num-tabular">
                {formatSignedPct(analysis.before.weighted3yImpliedReturnPct)} →{" "}
                <span className={returnDelta !== null ? deltaTone(returnDelta) : "text-sky-500"}>
                  {formatSignedPct(analysis.after.weighted3yImpliedReturnPct)}
                </span>
              </div>
            </div>
          </section>

          {analysis.redundantPairs.length > 0 ? (
            <section className="rounded border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                Redundant Correlated Pairs (&gt; 0.80 1Y Return Correlation)
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {analysis.redundantPairs.map((pair) => (
                  <span
                    key={`${pair.a}-${pair.b}`}
                    className={`rounded border px-2 py-1 font-mono num-tabular ${
                      pair.bothActive
                        ? "border-amber-500/60 bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : "border-slate-300 text-slate-500 line-through dark:border-zinc-700 dark:text-zinc-500"
                    }`}
                  >
                    {blindTest ? "Masked Pair" : `${pair.a} ↔ ${pair.b}`}: {pair.correlation.toFixed(2)}
                    {pair.bothActive ? " (both active)" : " (resolved)"}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <section className="overflow-x-auto rounded border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900/60">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 font-mono text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">{blindTest ? "Blind ID" : "Ticker"}</th>
                  <th className="px-3 py-2">Sector</th>
                  <th className="px-3 py-2 text-right">Conviction</th>
                  <th className="px-3 py-2 text-right">3Y Upside</th>
                  <th className="px-3 py-2 text-right">Beta</th>
                  <th className="px-3 py-2 text-right">Before Wt</th>
                  <th className="px-3 py-2">Decision</th>
                  <th className="px-3 py-2 text-right">After Wt</th>
                  <th className="px-3 py-2">Redundancy (&gt;0.8)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-zinc-800/80">
                {analysis.rows.map((row, idx) => (
                  <tr
                    key={row.ticker}
                    className={
                      row.action === "exit"
                        ? "bg-red-500/5 opacity-60"
                        : "hover:bg-slate-50 dark:hover:bg-zinc-900/90"
                    }
                  >
                    <td className="px-3 py-2 font-mono text-slate-400 num-tabular">{idx + 1}</td>
                    <td className="px-3 py-2 font-mono font-semibold">
                      {blindTest ? (
                        <span className="text-slate-700 dark:text-zinc-200">
                          HOLDING-{String(idx + 1).padStart(2, "0")}
                        </span>
                      ) : (
                        <Link
                          to={`/stock/${row.ticker}`}
                          className="text-sky-600 hover:underline dark:text-sky-400"
                        >
                          {row.ticker}
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-zinc-400">{row.sector}</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-sky-600 dark:text-sky-400 num-tabular">
                      {row.conviction.totalScore}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono num-tabular ${
                        row.impliedUpsidePct === null
                          ? "text-slate-400"
                          : deltaTone(row.impliedUpsidePct)
                      }`}
                    >
                      {formatSignedPct(row.impliedUpsidePct)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono num-tabular">
                      {row.beta1y !== null ? row.beta1y.toFixed(2) : "n/a"}
                    </td>
                    <td className="px-3 py-2 text-right font-mono num-tabular">
                      {row.currentWeightPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2">
                      <div
                        className="inline-flex rounded border border-slate-300 bg-slate-100 p-0.5 font-mono text-[10px] dark:border-zinc-700 dark:bg-zinc-950"
                        role="group"
                        aria-label={`Decision for ${row.ticker}`}
                      >
                        {(["keep", "trim", "exit"] as const).map((act) => (
                          <button
                            key={act}
                            type="button"
                            onClick={() => handleActionChange(row.ticker, act)}
                            className={`rounded px-2 py-0.5 uppercase transition-colors ${
                              row.action === act
                                ? act === "exit"
                                  ? "bg-red-600 text-white"
                                  : act === "trim"
                                    ? "bg-amber-500 text-white"
                                    : "bg-sky-600 text-white"
                                : "text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                            }`}
                          >
                            {act}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold num-tabular">
                      {row.postWeightPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px]">
                      {row.redundantPeers.length === 0 ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span className="text-amber-600 dark:text-amber-400">
                          {blindTest
                            ? `${row.redundantPeers.length} peer(s)`
                            : row.redundantPeers
                                .map((p) => `${p.peer} (${p.correlation.toFixed(2)})`)
                                .join(", ")}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="grid gap-4 lg:grid-cols-2">
            <div className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Before vs After Sector Weights (%)
              </div>
              <div className="mt-3 h-56">
                {canRenderCanvas() ? (
                  <Bar
                    data={sectorChartData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { position: "bottom" } },
                    }}
                  />
                ) : (
                  <div className="flex h-full items-center justify-center font-mono text-xs text-slate-400">
                    Sector comparison chart
                  </div>
                )}
              </div>
            </div>

            <div className="rounded border border-slate-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900/60">
              <div className="font-mono text-xs uppercase tracking-wider text-slate-500 dark:text-zinc-400">
                Before vs After Factor Exposure
              </div>
              {analysis.before.factorExposures.length === 0 ? (
                <div className="mt-3 text-xs text-slate-500 dark:text-zinc-400">
                  Factor map unavailable.
                </div>
              ) : (
                <table className="mt-3 w-full border-collapse text-left font-mono text-xs num-tabular">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] uppercase text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                      <th className="py-1.5 pr-2">Factor</th>
                      <th className="py-1.5 pr-2 text-right">Before</th>
                      <th className="py-1.5 pr-2 text-right">After</th>
                      <th className="py-1.5 text-right">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-zinc-800">
                    {analysis.before.factorExposures.map((bf) => {
                      const af = analysis.after.factorExposures.find((x) => x.key === bf.key);
                      const afterVal = af?.netExposure ?? 0;
                      const delta = Number((afterVal - bf.netExposure).toFixed(2));
                      return (
                        <tr key={bf.key}>
                          <td className="py-1.5 pr-2 font-sans text-slate-700 dark:text-zinc-300">
                            {bf.label}
                          </td>
                          <td className="py-1.5 pr-2 text-right">{bf.netExposure.toFixed(2)}</td>
                          <td className="py-1.5 pr-2 text-right font-semibold text-sky-500">
                            {afterVal.toFixed(2)}
                          </td>
                          <td className="py-1.5 text-right text-slate-500 dark:text-zinc-400">
                            {delta >= 0 ? `+${delta.toFixed(2)}` : delta.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
