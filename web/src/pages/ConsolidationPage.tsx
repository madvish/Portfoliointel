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
          backgroundColor: "rgba(100, 116, 139, 0.55)",
        },
        {
          label: "After %",
          data: allSectors.map((sec) => afterMap.get(sec) ?? 0),
          backgroundColor: "rgba(41, 98, 255, 0.88)",
        },
      ],
    };
  }, [analysis.before.sectorWeights, analysis.after.sectorWeights]);

  if (holdings.length === 0) {
    return (
      <section className="neo-panel border-neopop-500 p-5 text-xs dark:border-neopop-400">
        <h1 className="font-mono text-sm font-bold uppercase tracking-[0.14em] text-neopop-600 dark:text-neopop-300">
          Consolidation Lab
        </h1>
        <p className="mt-2 leading-relaxed text-[#4b4b55] dark:text-[#a2a2ae]">
          Import your holdings on the{" "}
          <Link to="/portfolio" className="font-bold text-neopop-600 underline dark:text-neopop-300">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-[#111111] pb-3.5 dark:border-[#32323f]">
        <div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-tight text-[#111111] dark:text-[#f4f4ef]">
            Consolidation Lab
          </h1>
          <p className="text-xs text-[#4b4b55] dark:text-[#a2a2ae]">
            Rank holdings bottom-up by conviction, apply Keep / Trim (50%) / Exit (0%), and test concentrating toward 15–20 names.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="neo-panel-soft flex items-center gap-2 px-3 py-1 font-mono text-xs">
            <span className="font-bold uppercase">Target:</span>
            <input
              type="range"
              aria-label="Target holdings count"
              min={15}
              max={20}
              value={targetCount}
              onChange={(e) => setTargetCount(Number(e.target.value))}
              className="w-24 accent-neopop-500"
            />
            <strong className="w-5 text-right text-neopop-600 dark:text-neopop-300 num-tabular">{targetCount}</strong>
          </label>

          <button
            type="button"
            onClick={handleAutoSuggest}
            className="neo-btn-primary font-mono"
          >
            Auto-Keep Top {targetCount}
          </button>

          <button
            type="button"
            onClick={() => setBlindTest((v) => !v)}
            className={`border-2 px-3 py-1.5 font-mono text-xs font-bold uppercase tracking-wider transition ${
              blindTest
                ? "border-[#111111] bg-neopop-500 text-white shadow-neo-light-sm dark:border-[#32323f] dark:shadow-neo-sm"
                : "border-[#111111] bg-chalk-50 text-[#111111] hover:border-neopop-500 hover:text-neopop-600 dark:border-[#32323f] dark:bg-neoblack-900 dark:text-[#f4f4ef] dark:hover:border-neopop-400 dark:hover:text-neopop-300"
            }`}
          >
            {blindTest ? "Blind Test: ON" : "Blind Test"}
          </button>

          <button
            type="button"
            onClick={handleResetAllKeep}
            className="neo-btn-secondary font-mono"
          >
            Reset Keep
          </button>

          <button
            type="button"
            onClick={() =>
              downloadCsv("consolidation_plan.csv", exportConsolidationCsv(analysis.rows))
            }
            className="neo-btn-secondary font-mono"
          >
            Export CSV
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-xs text-[#5b5b66] dark:text-[#9898a6]">Loading market &amp; forecast context...</div>
      ) : (
        <>
          <section
            aria-label="Before vs After Metrics"
            className="grid grid-cols-2 gap-3 sm:grid-cols-5"
          >
            <div className="neo-panel p-3.5">
              <div className="neo-eyebrow font-mono">
                Holdings Count
              </div>
              <div className="mt-1.5 font-mono text-base font-bold num-tabular">
                {analysis.before.holdingsCount} →{" "}
                <span className="text-neopop-600 dark:text-neopop-300">{analysis.after.holdingsCount}</span>
              </div>
            </div>

            <div className="neo-panel p-3.5">
              <div className="neo-eyebrow font-mono">
                Top-5 Concentration
              </div>
              <div className="mt-1.5 font-mono text-base font-bold num-tabular">
                {analysis.before.top5ConcentrationPct?.toFixed(1) ?? "n/a"}% →{" "}
                <span className="text-neopop-600 dark:text-neopop-300">
                  {analysis.after.top5ConcentrationPct?.toFixed(1) ?? "n/a"}%
                </span>
              </div>
            </div>

            <div className="neo-panel p-3.5">
              <div className="neo-eyebrow font-mono">
                HHI Index
              </div>
              <div className="mt-1.5 font-mono text-base font-bold num-tabular">
                {analysis.before.hhi !== null ? Math.round(analysis.before.hhi) : "n/a"} →{" "}
                <span className="text-neopop-600 dark:text-neopop-300">
                  {analysis.after.hhi !== null ? Math.round(analysis.after.hhi) : "n/a"}
                </span>
              </div>
            </div>

            <div className="neo-panel p-3.5">
              <div className="neo-eyebrow font-mono">
                Portfolio Beta (1Y)
              </div>
              <div className="mt-1.5 font-mono text-base font-bold num-tabular">
                {analysis.before.portfolioBeta ?? "n/a"} →{" "}
                <span className="text-neopop-600 dark:text-neopop-300">{analysis.after.portfolioBeta ?? "n/a"}</span>
              </div>
            </div>

            <div className="neo-panel p-3.5">
              <div className="neo-eyebrow font-mono">
                Wtd 3Y Implied Return
              </div>
              <div className="mt-1.5 font-mono text-base font-bold num-tabular">
                {formatSignedPct(analysis.before.weighted3yImpliedReturnPct)} →{" "}
                <span className={returnDelta !== null ? deltaTone(returnDelta) : "text-neopop-600 dark:text-neopop-300"}>
                  {formatSignedPct(analysis.after.weighted3yImpliedReturnPct)}
                </span>
              </div>
            </div>
          </section>

          {analysis.redundantPairs.length > 0 ? (
            <section className="neo-panel border-neopop-500 p-4 text-xs dark:border-neopop-400">
              <div className="font-mono text-[11px] font-bold uppercase tracking-[0.14em] text-neopop-600 dark:text-neopop-300">
                Redundant Correlated Pairs (&gt; 0.80 1Y Return Correlation)
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {analysis.redundantPairs.map((pair) => (
                  <span
                    key={`${pair.a}-${pair.b}`}
                    className={`border-2 px-2.5 py-1 font-mono font-bold num-tabular ${
                      pair.bothActive
                        ? "border-neopop-500 bg-neopop-500/15 text-neopop-700 dark:border-neopop-400 dark:text-neopop-300"
                        : "border-[#111111] text-[#5b5b66] line-through dark:border-[#32323f] dark:text-[#666674]"
                    }`}
                  >
                    {blindTest ? "Masked Pair" : `${pair.a} ↔ ${pair.b}`}: {pair.correlation.toFixed(2)}
                    {pair.bothActive ? " (both active)" : " (resolved)"}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <section className="neo-panel overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b-2 border-[#111111] bg-chalk-100 font-mono text-[11px] font-bold uppercase tracking-wider text-[#4b4b55] dark:border-[#32323f] dark:bg-neoblack-950 dark:text-[#a2a2ae]">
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
              <tbody className="divide-y divide-[#d4d2c7] dark:divide-[#262630]">
                {analysis.rows.map((row, idx) => (
                  <tr
                    key={row.ticker}
                    className={
                      row.action === "exit"
                        ? "bg-red-500/10 opacity-65"
                        : "transition-colors hover:bg-chalk-100 dark:hover:bg-neoblack-850"
                    }
                  >
                    <td className="px-4 py-2.5 font-mono text-[#5b5b66] dark:text-[#9898a6] num-tabular">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-mono font-bold">
                      {blindTest ? (
                        <span className="text-[#111111] dark:text-[#f4f4ef]">
                          HOLDING-{String(idx + 1).padStart(2, "0")}
                        </span>
                      ) : (
                        <Link
                          to={`/stock/${row.ticker}`}
                          className="text-neopop-600 underline-offset-4 hover:underline dark:text-neopop-300"
                        >
                          {row.ticker}
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-[#4b4b55] dark:text-[#a2a2ae]">{row.sector}</td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold text-neopop-600 dark:text-neopop-300 num-tabular">
                      {row.conviction.totalScore}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-mono font-semibold num-tabular ${
                        row.impliedUpsidePct === null
                          ? "text-[#5b5b66] dark:text-[#9898a6]"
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
                        className="inline-flex border-2 border-[#111111] bg-chalk-100 p-0.5 font-mono text-[10px] dark:border-[#32323f] dark:bg-neoblack-950"
                        role="group"
                        aria-label={`Decision for ${row.ticker}`}
                      >
                        {(["keep", "trim", "exit"] as const).map((act) => (
                          <button
                            key={act}
                            type="button"
                            onClick={() => handleActionChange(row.ticker, act)}
                            className={`px-2 py-0.5 font-bold uppercase transition-colors ${
                              row.action === act
                                ? act === "exit"
                                  ? "bg-red-600 text-white"
                                  : act === "trim"
                                    ? "bg-amber-400 text-[#111111]"
                                    : "bg-neopop-500 text-white"
                                : "text-[#4b4b55] hover:text-[#111111] dark:text-[#a2a2ae] dark:hover:text-[#f4f4ef]"
                            }`}
                          >
                            {act}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-bold num-tabular">
                      {row.postWeightPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[11px]">
                      {row.redundantPeers.length === 0 ? (
                        <span className="text-[#5b5b66] dark:text-[#9898a6]">—</span>
                      ) : (
                        <span className="font-bold text-neopop-600 dark:text-neopop-300">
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
            <div className="neo-panel p-5">
              <div className="neo-eyebrow font-mono">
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
                  <div className="flex h-full items-center justify-center font-mono text-xs text-[#5b5b66] dark:text-[#9898a6]">
                    Sector comparison chart
                  </div>
                )}
              </div>
            </div>

            <div className="neo-panel p-5">
              <div className="neo-eyebrow font-mono">
                Before vs After Factor Exposure
              </div>
              {analysis.before.factorExposures.length === 0 ? (
                <div className="mt-3 text-xs text-[#5b5b66] dark:text-[#9898a6]">
                  Factor map unavailable.
                </div>
              ) : (
                <table className="mt-3 w-full border-collapse text-left font-mono text-xs num-tabular">
                  <thead>
                    <tr className="border-b-2 border-[#111111] text-[11px] font-bold uppercase tracking-wider text-[#4b4b55] dark:border-[#32323f] dark:text-[#a2a2ae]">
                      <th className="py-1.5 pr-2">Factor</th>
                      <th className="py-1.5 pr-2 text-right">Before</th>
                      <th className="py-1.5 pr-2 text-right">After</th>
                      <th className="py-1.5 text-right">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#d4d2c7] dark:divide-[#262630]">
                    {analysis.before.factorExposures.map((bf) => {
                      const af = analysis.after.factorExposures.find((x) => x.key === bf.key);
                      const afterVal = af?.netExposure ?? 0;
                      const delta = Number((afterVal - bf.netExposure).toFixed(2));
                      return (
                        <tr key={bf.key}>
                          <td className="py-2 pr-2 font-sans font-medium text-[#111111] dark:text-[#f4f4ef]">
                            {bf.label}
                          </td>
                          <td className="py-2 pr-2 text-right">{bf.netExposure.toFixed(2)}</td>
                          <td className="py-2 pr-2 text-right font-bold text-neopop-600 dark:text-neopop-300">
                            {afterVal.toFixed(2)}
                          </td>
                          <td className="py-2 text-right text-[#5b5b66] dark:text-[#9898a6]">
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
