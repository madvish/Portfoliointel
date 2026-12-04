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
import { canRenderCanvas, describeHhi, formatSignedPct } from "../lib/format";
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
  if (val > 0) return "text-emerald-600 dark:text-[#20C997]";
  if (val < 0) return "text-red-600 dark:text-[#F06575]";
  return "text-slate-500 dark:text-[#A0AEC0]";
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
          backgroundColor: "rgba(160, 174, 192, 0.45)",
        },
        {
          label: "After %",
          data: allSectors.map((sec) => afterMap.get(sec) ?? 0),
          backgroundColor: "rgba(133, 133, 245, 0.88)",
        },
      ],
    };
  }, [analysis.before.sectorWeights, analysis.after.sectorWeights]);

  if (holdings.length === 0) {
    return (
      <section className="saas-card border-[#8585F5]/30 p-5 text-xs">
        <h1 className="text-sm font-semibold text-[#8585F5]">
          Consolidation Lab
        </h1>
        <p className="mt-2 font-normal leading-relaxed text-slate-600 dark:text-[#A0AEC0]">
          Import your holdings on the{" "}
          <Link to="/portfolio" className="font-medium text-[#8585F5] underline hover:text-[#9292FF]">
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
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3.5 dark:border-[#263149]">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
            Consolidation Lab
          </h1>
          <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
            Rank holdings bottom-up by conviction, apply Keep / Trim (50%) / Exit (0%), and test concentrating toward 15–20 names.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="saas-card-subtle flex items-center gap-2 px-3 py-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">Target:</span>
            <input
              type="range"
              aria-label="Target holdings count"
              min={15}
              max={20}
              value={targetCount}
              onChange={(e) => setTargetCount(Number(e.target.value))}
              className="w-24 accent-[#8585F5]"
            />
            <strong className="w-5 text-right font-semibold text-[#8585F5] num-tabular">{targetCount}</strong>
          </label>

          <button
            type="button"
            onClick={handleAutoSuggest}
            className="saas-btn-primary"
          >
            Auto-Keep Top {targetCount}
          </button>

          <button
            type="button"
            onClick={() => setBlindTest((v) => !v)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              blindTest
                ? "border-[#8585F5]/30 bg-[#1B1A45] text-[#8585F5]"
                : "border-slate-300 bg-white text-slate-700 hover:border-slate-400 hover:bg-slate-50 dark:border-[#263149] dark:bg-[#182238] dark:text-[#E8EDF5] dark:hover:border-[#8585F5]/50"
            }`}
          >
            {blindTest ? "Blind Test: ON" : "Blind Test"}
          </button>

          <button
            type="button"
            onClick={handleResetAllKeep}
            className="saas-btn-secondary"
          >
            Reset Keep
          </button>

          <button
            type="button"
            onClick={() =>
              downloadCsv("consolidation_plan.csv", exportConsolidationCsv(analysis.rows))
            }
            className="saas-btn-secondary"
          >
            Export CSV
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">Loading market &amp; forecast context...</div>
      ) : (
        <>
          <section
            aria-label="Before vs After Metrics"
            className="grid grid-cols-2 gap-3 sm:grid-cols-5"
          >
            <div className="saas-card p-4">
              <div className="saas-eyebrow">
                Holdings Count
              </div>
              <div className="mt-1.5 text-base font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                {analysis.before.holdingsCount} →{" "}
                <span className="text-[#8585F5]">{analysis.after.holdingsCount}</span>
              </div>
            </div>

            <div className="saas-card p-4">
              <div className="saas-eyebrow">
                Top-5 Concentration
              </div>
              <div className="mt-1.5 text-base font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                {analysis.before.top5ConcentrationPct?.toFixed(1) ?? "n/a"}% →{" "}
                <span className="text-[#8585F5]">
                  {analysis.after.top5ConcentrationPct?.toFixed(1) ?? "n/a"}%
                </span>
              </div>
            </div>

            <div className="saas-card p-4">
              <div className="saas-eyebrow">
                HHI Index
              </div>
              <div className="mt-1.5 text-base font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                {analysis.before.hhi !== null ? Math.round(analysis.before.hhi) : "n/a"} →{" "}
                <span className="text-[#8585F5]">
                  {analysis.after.hhi !== null ? Math.round(analysis.after.hhi) : "n/a"}
                </span>
              </div>
              {(() => {
                const beforeHhi = describeHhi(analysis.before.hhi);
                const afterHhi = describeHhi(analysis.after.hhi);
                return (
                  <>
                    <div className="mt-1 text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0] num-tabular">
                      {beforeHhi.effectiveStocks !== null && afterHhi.effectiveStocks !== null
                        ? `~${beforeHhi.effectiveStocks} → ~${afterHhi.effectiveStocks} eff. stocks`
                        : "Effective stocks: n/a"}
                    </div>
                    <div className="mt-0.5 text-[10px] font-normal leading-tight text-slate-400 dark:text-[#A0AEC0]/75">
                      {afterHhi.rangesText}
                    </div>
                  </>
                );
              })()}
            </div>

            <div className="saas-card p-4">
              <div className="saas-eyebrow">
                Portfolio Beta (1Y)
              </div>
              <div className="mt-1.5 text-base font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                {analysis.before.portfolioBeta ?? "n/a"} →{" "}
                <span className="text-[#8585F5]">{analysis.after.portfolioBeta ?? "n/a"}</span>
              </div>
            </div>

            <div className="saas-card p-4">
              <div className="saas-eyebrow">
                Wtd 3Y Implied Return
              </div>
              <div className="mt-1.5 text-base font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                {formatSignedPct(analysis.before.weighted3yImpliedReturnPct)} →{" "}
                <span className={returnDelta !== null ? deltaTone(returnDelta) : "text-[#8585F5]"}>
                  {formatSignedPct(analysis.after.weighted3yImpliedReturnPct)}
                </span>
              </div>
            </div>
          </section>

          {analysis.redundantPairs.length > 0 ? (
            <section className="saas-card border-[#8585F5]/30 p-4 text-xs">
              <div className="saas-eyebrow text-[#8585F5]">
                Redundant Correlated Pairs (&gt; 0.80 1Y Return Correlation)
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {analysis.redundantPairs.map((pair) => (
                  <span
                    key={`${pair.a}-${pair.b}`}
                    className={`rounded-lg border px-2.5 py-1 font-medium num-tabular ${
                      pair.bothActive
                        ? "border-[#8585F5]/30 bg-[#1B1A45] text-[#8585F5]"
                        : "border-slate-200 text-slate-400 line-through dark:border-[#263149] dark:text-[#A0AEC0]/60"
                    }`}
                  >
                    {blindTest ? "Masked Pair" : `${pair.a} ↔ ${pair.b}`}: {pair.correlation.toFixed(2)}
                    {pair.bothActive ? " (both active)" : " (resolved)"}
                  </span>
                ))}
              </div>
            </section>
          ) : null}

          <section className="saas-card overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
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
              <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                {analysis.rows.map((row, idx) => (
                  <tr
                    key={row.ticker}
                    className={
                      row.action === "exit"
                        ? "bg-red-500/5 opacity-60"
                        : "transition-colors hover:bg-slate-50 dark:hover:bg-[#182238]/60"
                    }
                  >
                    <td className="px-4 py-2.5 text-slate-400 dark:text-[#A0AEC0] num-tabular">{idx + 1}</td>
                    <td className="px-3 py-2.5 font-semibold">
                      {blindTest ? (
                        <span className="text-slate-900 dark:text-[#E8EDF5]">
                          HOLDING-{String(idx + 1).padStart(2, "0")}
                        </span>
                      ) : (
                        <Link
                          to={`/stock/${row.ticker}`}
                          className="text-[#8585F5] hover:text-[#9292FF] hover:underline"
                        >
                          {row.ticker}
                        </Link>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-normal text-slate-600 dark:text-[#A0AEC0]">{row.sector}</td>
                    <td className="px-3 py-2.5 text-right font-semibold text-[#8585F5] num-tabular">
                      {row.conviction.totalScore}
                    </td>
                    <td
                      className={`px-3 py-2.5 text-right font-semibold num-tabular ${
                        row.impliedUpsidePct === null
                          ? "text-slate-400 dark:text-[#A0AEC0]"
                          : deltaTone(row.impliedUpsidePct)
                      }`}
                    >
                      {formatSignedPct(row.impliedUpsidePct)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-[#E8EDF5] num-tabular">
                      {row.beta1y !== null ? row.beta1y.toFixed(2) : "n/a"}
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-700 dark:text-[#E8EDF5] num-tabular">
                      {row.currentWeightPct.toFixed(2)}%
                    </td>
                    <td className="px-3 py-2.5">
                      <div
                        className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[10px] dark:border-[#263149] dark:bg-[#182238]"
                        role="group"
                        aria-label={`Decision for ${row.ticker}`}
                      >
                        {(["keep", "trim", "exit"] as const).map((act) => (
                          <button
                            key={act}
                            type="button"
                            onClick={() => handleActionChange(row.ticker, act)}
                            className={`rounded-md px-2 py-0.5 font-medium uppercase transition-colors ${
                              row.action === act
                                ? act === "exit"
                                  ? "bg-red-600 text-white"
                                  : act === "trim"
                                    ? "bg-amber-500 text-slate-950"
                                    : "bg-[#1B1A45] text-[#8585F5] ring-1 ring-[#8585F5]/30"
                                : "text-slate-500 hover:text-slate-900 dark:text-[#A0AEC0] dark:hover:text-[#E8EDF5]"
                            }`}
                          >
                            {act}
                          </button>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                      {row.postWeightPct.toFixed(2)}%
                    </td>
                    <td className="px-4 py-2.5 text-[11px]">
                      {row.redundantPeers.length === 0 ? (
                        <span className="text-slate-400 dark:text-[#A0AEC0]">—</span>
                      ) : (
                        <span className="font-medium text-[#8585F5]">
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
            <div className="saas-card p-5">
              <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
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
                  <div className="flex h-full items-center justify-center text-xs text-slate-400 dark:text-[#A0AEC0]">
                    Sector comparison chart
                  </div>
                )}
              </div>
            </div>

            <div className="saas-card p-5">
              <div className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                Before vs After Factor Exposure
              </div>
              {analysis.before.factorExposures.length === 0 ? (
                <div className="mt-3 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                  Factor map unavailable.
                </div>
              ) : (
                <table className="mt-3 w-full border-collapse text-left text-xs num-tabular">
                  <thead>
                    <tr className="border-b border-slate-200 text-[11px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:text-[#A0AEC0]">
                      <th className="py-1.5 pr-2">Factor</th>
                      <th className="py-1.5 pr-2 text-right">Before</th>
                      <th className="py-1.5 pr-2 text-right">After</th>
                      <th className="py-1.5 text-right">Delta</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                    {analysis.before.factorExposures.map((bf) => {
                      const af = analysis.after.factorExposures.find((x) => x.key === bf.key);
                      const afterVal = af?.netExposure ?? 0;
                      const delta = Number((afterVal - bf.netExposure).toFixed(2));
                      return (
                        <tr key={bf.key}>
                          <td className="py-2 pr-2 font-medium text-slate-900 dark:text-[#E8EDF5]">
                            {bf.label}
                          </td>
                          <td className="py-2 pr-2 text-right font-semibold text-slate-600 dark:text-[#A0AEC0]">{bf.netExposure.toFixed(2)}</td>
                          <td className="py-2 pr-2 text-right font-semibold text-[#8585F5]">
                            {afterVal.toFixed(2)}
                          </td>
                          <td className="py-2 text-right font-semibold text-slate-500 dark:text-[#A0AEC0]">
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
