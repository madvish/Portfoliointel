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
  return "text-[#787164] dark:text-[#8f897d]";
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
          backgroundColor: "rgba(138, 130, 117, 0.55)",
        },
        {
          label: "After %",
          data: allSectors.map((sec) => afterMap.get(sec) ?? 0),
          backgroundColor: "rgba(200, 164, 100, 0.88)",
        },
      ],
    };
  }, [analysis.before.sectorWeights, analysis.after.sectorWeights]);

  if (holdings.length === 0) {
    return (
      <section className="lux-panel border-champagne-600/35 p-5 text-xs dark:border-champagne-500/30">
        <h1 className="font-mono text-sm font-semibold uppercase tracking-[0.14em] text-champagne-700 dark:text-champagne-300">
          Consolidation Lab
        </h1>
        <p className="mt-2 leading-relaxed text-[#5c5549] dark:text-[#b8b2a6]">
          Import your holdings on the{" "}
          <Link to="/portfolio" className="font-semibold text-champagne-700 underline dark:text-champagne-300">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e8e2d6] pb-3.5 dark:border-[#20242e]">
        <div>
          <h1 className="font-serif text-2xl tracking-tight text-[#1a1815] dark:text-[#f2ede3]">
            Consolidation Lab
          </h1>
          <p className="text-xs text-[#645d52] dark:text-[#9c968a]">
            Rank holdings bottom-up by conviction, apply Keep / Trim (50%) / Exit (0%), and test concentrating toward 15–20 names.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="lux-panel-soft flex items-center gap-2 px-3 py-1 font-mono text-xs">
            <span>Target:</span>
            <input
              type="range"
              aria-label="Target holdings count"
              min={15}
              max={20}
              value={targetCount}
              onChange={(e) => setTargetCount(Number(e.target.value))}
              className="w-24 accent-champagne-500"
            />
            <strong className="w-5 text-right text-champagne-700 dark:text-champagne-300 num-tabular">{targetCount}</strong>
          </label>

          <button
            type="button"
            onClick={handleAutoSuggest}
            className="lux-btn-primary font-mono"
          >
            Auto-Keep Top {targetCount}
          </button>

          <button
            type="button"
            onClick={() => setBlindTest((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 font-mono text-xs transition ${
              blindTest
                ? "border-champagne-600/45 bg-champagne-500/15 text-champagne-700 dark:border-champagne-500/45 dark:text-champagne-300"
                : "border-[#dbd4c6] bg-white text-[#3b362e] hover:border-champagne-500/40 dark:border-[#292e3b] dark:bg-[#14171f] dark:text-[#d5d0c5]"
            }`}
          >
            {blindTest ? "Blind Test: ON" : "Blind Test"}
          </button>

          <button
            type="button"
            onClick={handleResetAllKeep}
            className="lux-btn-secondary font-mono"
          >
            Reset Keep
          </button>

          <button
            type="button"
            onClick={() =>
              downloadCsv("consolidation_plan.csv", exportConsolidationCsv(analysis.rows))
            }
            className="lux-btn-secondary font-mono"
          >
            Export CSV
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-[#787164] dark:text-[#8f897d]">Loading market &amp; forecast context...</div>
      ) : (
        <>
          <section
            aria-label="Before vs After Metrics"
            className="grid grid-cols-2 gap-3 sm:grid-cols-5"
          >
            <div className="lux-panel p-3.5">
              <div className="lux-eyebrow font-mono">
                Holdings Count
              </div>
              <div className="mt-1.5 font-mono text-base font-semibold num-tabular">
                {analysis.before.holdingsCount} →{" "}
                <span className="text-champagne-700 dark:text-champagne-300">{analysis.after.holdingsCount}</span>
              </div>
            </div>

            <div className="lux-panel p-3.5">
              <div className="lux-eyebrow font-mono">
                Top-5 Concentration
              </div>
              <div className="mt-1.5 font-mono text-base font-semibold num-tabular">
                {analysis.before.top5ConcentrationPct?.toFixed(1) ?? "n/a"}% →{" "}
                <span className="text-champagne-700 dark:text-champagne-300">
                  {analysis.after.top5ConcentrationPct?.toFixed(1) ?? "n/a"}%
                </span>
              </div>
            </div>

            <div className="lux-panel p-3.5">
              <div className="lux-eyebrow font-mono">
                HHI Index
              </div>
              <div className="mt-1.5 font-mono text-base font-semibold num-tabular">
                {analysis.before.hhi !== null ? Math.round(analysis.before.hhi) : "n/a"} →{" "}
                <span className="text-champagne-700 dark:text-champagne-300">
                  {analysis.after.hhi !== null ? Math.round(analysis.after.hhi) : "n/a"}
                </span>
              </div>
            </div>

            <div className="lux-panel p-3.5">
              <div className="lux-eyebrow font-mono">
                Portfolio Beta (1Y)
              </div>
              <div className="mt-1.5 font-mono text-base font-semibold num-tabular">
                {analysis.before.portfolioBeta ?? "n/a"} →{" "}
                <span className="text-champagne-700 dark:text-champagne-300">{analysis.after.portfolioBeta ?? "n/a"}</span>
              </div>
            </div>

            <div className="lux-panel p-3.5">
              <div className="lux-eyebrow font-mono">
                Wtd 3Y Implied Return
              </div>
              <div className="mt-1.5 font-mono text-base font-semibold num-tabular">
                {formatSignedPct(analysis.before.weighted3yImpliedReturnPct)} →{" "}
                <span className={returnDelta !== null ? deltaTone(returnDelta) : "text-champagne-700 dark:text-champagne-300"}>
                  {formatSignedPct(analysis.after.weighted3yImpliedReturnPct)}
                </span>
              </div>
            </div>
          </section>

          {analysis.redundantPairs.length > 0 ? (
            <section className="lux-panel border-champagne-600/35 p-4 text-xs dark:border-champagne-500/30">
              <div className="font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-champagne-700 dark:text-champagne-300">
                Redundant Correlated Pairs (&gt; 0.80 1Y Return Correlation)
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {analysis.redundantPairs.map((pair) => (
                  <span
                    key={`${pair.a}-${pair.b}`}
                    className={`rounded-md border px-2.5 py-1 font-mono num-tabular ${
                      pair.bothActive
                        ? "border-champagne-600/45 bg-champagne-500/12 text-champagne-700 dark:border-champagne-500/40 dark:text-champagne-300"
                        : "border-[#dad3c4] text-[#8c877c] line-through dark:border-[#2a2f3c] dark:text-[#666b77]"
                    }`}
                  >
                    {blindTest ? "Masked Pair" : `${pair.a} ↔ ${pair.b}`}: {pair.correlation.toFixed(2)}
                    {pair.bothActive ? " (both active)" : " (resolved)"}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <section className="lux-panel overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[#e8e2d6] font-mono text-[11px] uppercase tracking-wider text-[#787164] dark:border-[#20242e] dark:text-[#8c877c]">
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-3 py-2.5">{blindTest ? "Blind ID" : "Ticker"}</th>
                  <th className="px-3 py-2.5">Sector</th>
                  <th className="px-3 py-2.5 text-right">Conviction</th>
                  <th className="px-3 py-2.5 text-right">3Y Upside</th>
                  <th className="px-3 py-2.5 text-right">Beta</th>
                  <th className="px-3 py-2.5 text-right">Before Wt</th>
                  <th className="px-3 py-2.5">Decision</th>
                  <th className="px-3 py-2.5 text-right">After Wt</th>
                  <th className="px-4 py-2.5">Redundancy (&gt;0.8)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ece6da] dark:divide-[#1c202a]">
                {analysis.rows.map((row, idx) => (
                  <tr
                    key={row.ticker}
                    className={
                      row.action === "exit"
                        ? "bg-red-500/5 opacity-60"
                        : "transition-colors hover:bg-alabaster-100/70 dark:hover:bg-obsidian-850/70"
                    }
                  >
                    <td className="px-4 py-2.5 font-mono text-[#8c877c] num-tabular">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-mono font-semibold">
                      {blindTest ? (
                        <span className="text-[#3b362e] dark:text-[#d5d0c5]">
                          HOLDING-{String(idx + 1).padStart(2, "0")}
                        </span>
                      ) : (
                        <Link
                          to={`/stock/${row.ticker}`}
                          className="text-champagne-700 hover:underline dark:text-champagne-300"
                        >
                          {row.ticker}
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-[#5c5549] dark:text-[#9c968a]">{row.sector}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-champagne-700 dark:text-champagne-300 num-tabular">
                      {row.conviction.totalScore}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono num-tabular ${
                        row.impliedUpsidePct === null
                          ? "text-[#8c877c]"
                          : deltaTone(row.impliedUpsidePct)
                      }`}
                    >
                      {formatSignedPct(row.impliedUpsidePct)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono num-tabular">
                      {row.beta1y !== null ? row.beta1y.toFixed(2) : "n/a"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono num-tabular">
                      {row.currentWeightPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5">
                      <div
                        className="inline-flex rounded-lg border border-[#dfd8ca] bg-alabaster-100 p-0.5 font-mono text-[10px] dark:border-[#262b36] dark:bg-obsidian-950"
                        role="group"
                        aria-label={`Decision for ${row.ticker}`}
                      >
                        {(["keep", "trim", "exit"] as const).map((act) => (
                          <button
                            key={act}
                            type="button"
                            onClick={() => handleActionChange(row.ticker, act)}
                            className={`rounded-md px-2 py-0.5 uppercase transition-colors ${
                              row.action === act
                                ? act === "exit"
                                  ? "bg-red-600 font-semibold text-white"
                                  : act === "trim"
                                    ? "bg-[#8a7554] font-semibold text-white"
                                    : "bg-champagne-600 font-semibold text-white dark:bg-champagne-500 dark:text-obsidian-950"
                                : "text-[#645d52] hover:text-[#1a1815] dark:text-[#8c877c] dark:hover:text-[#ece8df]"
                            }`}
                          >
                            {act}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold num-tabular">
                      {row.postWeightPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {row.redundantPeers.length === 0 ? (
                        <span className="text-[#8c877c]">—</span>
                      ) : (
                        <span className="text-champagne-700 dark:text-champagne-300">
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
            <div className="lux-panel p-5">
              <div className="lux-eyebrow font-mono">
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
                  <div className="flex h-full items-center justify-center font-mono text-xs text-[#8c877c]">
                    Sector comparison chart
                  </div>
                )}
              </div>
            </div>

            <div className="lux-panel p-5">
              <div className="lux-eyebrow font-mono">
                Before vs After Factor Exposure
              </div>
              {analysis.before.factorExposures.length === 0 ? (
                <div className="mt-3 text-xs text-[#787164] dark:text-[#8f897d]">
                  Factor map unavailable.
                </div>
              ) : (
                <table className="mt-3 w-full border-collapse text-left font-mono text-xs num-tabular">
                  <thead>
                    <tr className="border-b border-[#e8e2d6] text-[11px] uppercase tracking-wider text-[#787164] dark:border-[#20242e] dark:text-[#8c877c]">
                      <th className="py-1.5 pr-2">Factor</th>
                      <th className="py-1.5 pr-2 text-right">Before</th>
                      <th className="py-1.5 pr-2 text-right">After</th>
                      <th className="py-1.5 text-right">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ece6da] dark:divide-[#1c202a]">
                    {analysis.before.factorExposures.map((bf) => {
                      const af = analysis.after.factorExposures.find((x) => x.key === bf.key);
                      const afterVal = af?.netExposure ?? 0;
                      const delta = Number((afterVal - bf.netExposure).toFixed(2));
                      return (
                        <tr key={bf.key}>
                          <td className="py-2 pr-2 font-sans text-[#3b362e] dark:text-[#d5d0c5]">
                            {bf.label}
                          </td>
                          <td className="py-2 pr-2 text-right">{bf.netExposure.toFixed(2)}</td>
                          <td className="py-2 pr-2 text-right font-semibold text-champagne-700 dark:text-champagne-300">
                            {afterVal.toFixed(2)}
                          </td>
                          <td className="py-2 text-right text-[#787164] dark:text-[#8c877c]">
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
