import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AskStockPanel } from "../components/AskStockPanel";
import { ConvictionCard } from "../components/ConvictionCard";
import { ForecastPanel } from "../components/ForecastPanel";
import { PriceChart } from "../components/PriceChart";
import { StockReportCard, ratingBadgeClass } from "../components/ResearchReportCards";
import { scoreStockConviction } from "../lib/analytics/conviction";
import { resolveTickerFactors } from "../lib/analytics/factors";
import {
  computeBetaVsNifty,
  computeCorrelationMatrix,
  computeMomentum6m,
} from "../lib/analytics/risk";
import { fetchDataFile } from "../lib/dataClient";
import {
  formatInr,
  formatIstTimestamp,
  formatSignedPct,
  resolveMarketCapBucket,
  resolveSector,
} from "../lib/format";
import { lookupNseMeta } from "../lib/metadata/nseCatalog";
import {
  loadStockNote,
  saveStockNote,
  type StockResearchNote,
} from "../lib/storage/research";
import type {
  FactorMapPayload,
  ForecastsPayload,
  MacroPayload,
  NewsPayload,
  PricesPayload,
  ReportsPayload,
} from "../types/data";
import type { ConvictionWeights, Holding, ThemeMode } from "../types/portfolio";

interface StockDetailPageProps {
  holdings: Holding[];
  convictionWeights: ConvictionWeights;
  factorOverrides: Record<string, Record<string, number>>;
  theme: ThemeMode;
}

const EMPTY_NOTE: StockResearchNote = {
  variantView: "",
  materiality: "",
  catalyst: "",
  valuationSanity: "",
  updatedAt: "",
};

export function StockDetailPage({
  holdings,
  convictionWeights,
  factorOverrides,
  theme,
}: StockDetailPageProps) {
  const { ticker: rawTicker = "BEL" } = useParams<{ ticker: string }>();
  const ticker = rawTicker.trim().toUpperCase();
  const navigate = useNavigate();

  const [prices, setPrices] = useState<PricesPayload | null>(null);
  const [macro, setMacro] = useState<MacroPayload | null>(null);
  const [forecasts, setForecasts] = useState<ForecastsPayload | null>(null);
  const [news, setNews] = useState<NewsPayload | null>(null);
  const [reports, setReports] = useState<ReportsPayload | null>(null);
  const [factorMap, setFactorMap] = useState<FactorMapPayload | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [note, setNote] = useState<StockResearchNote>(() => loadStockNote(ticker) ?? EMPTY_NOTE);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setNote(loadStockNote(ticker) ?? EMPTY_NOTE);
    setSavedNotice(false);
  }, [ticker]);

  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchDataFile<PricesPayload>("prices.json"),
      fetchDataFile<MacroPayload>("macro.json"),
      fetchDataFile<ForecastsPayload>("forecasts.json"),
      fetchDataFile<NewsPayload>("news.json"),
      fetchDataFile<FactorMapPayload>("factor_map.json"),
      fetchDataFile<ReportsPayload>("reports.json"),
    ]).then(([pRes, mRes, fRes, nRes, fmRes, rRes]) => {
      if (!active) return;
      setPrices(pRes.data);
      setMacro(mRes.data);
      setForecasts(fRes.data);
      setNews(nRes.data);
      setFactorMap(fmRes.data);
      setReports(rRes?.data ?? null);
      setLoadError(pRes.error);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const priceMap = prices?.items ?? {};
  const allTickers = Object.keys(priceMap).sort();
  const priceItem = priceMap[ticker] ?? null;
  const forecast = forecasts?.tickers?.[ticker] ?? null;
  const stockNews = useMemo(
    () => (news?.articles ?? []).filter((a) => a.tickers.includes(ticker)).slice(0, 10),
    [news, ticker],
  );
  const stockReports = useMemo(
    () => (reports?.stock_reports ?? []).filter((r) => r.tickers.includes(ticker)).slice(0, 12),
    [reports, ticker],
  );
  const reportStats = useMemo(() => {
    const tps = stockReports
      .map((r) => r.target_price)
      .filter((tp): tp is number => typeof tp === "number" && tp > 0);
    const avgTp = tps.length > 0 ? tps.reduce((a, b) => a + b, 0) / tps.length : null;
    const minTp = tps.length > 0 ? Math.min(...tps) : null;
    const maxTp = tps.length > 0 ? Math.max(...tps) : null;
    const ltpVal = priceItem?.ltp ?? null;
    const avgUpside = avgTp !== null && ltpVal !== null && ltpVal > 0 ? ((avgTp - ltpVal) / ltpVal) * 100 : null;
    let buy = 0;
    let hold = 0;
    let sell = 0;
    for (const r of stockReports) {
      const low = (r.rating || "").toLowerCase();
      if (low.includes("buy") || low.includes("outperform") || low.includes("overweight") || low.includes("accumulate") || low.includes("add")) {
        buy += 1;
      } else if (low.includes("sell") || low.includes("reduce") || low.includes("underperform") || low.includes("underweight")) {
        sell += 1;
      } else if (r.rating && low !== "not rated") {
        hold += 1;
      }
    }
    const yahooTp = forecast?.estimates?.[forecast.estimates.length - 1]?.target_price ?? null;
    return { avgTp, minTp, maxTp, tpCount: tps.length, avgUpside, buy, hold, sell, yahooTp };
  }, [stockReports, priceItem?.ltp, forecast]);
  const meta = lookupNseMeta(ticker);
  const holding = holdings.find((h) => h.ticker.trim().toUpperCase() === ticker);
  const sector = resolveSector(priceItem, holding?.sector || meta?.sector);
  const displayName = meta?.name ?? priceItem?.name ?? null;
  const resolvedMcap = resolveMarketCapBucket(
    priceItem,
    holding?.marketCapBucket ?? meta?.marketCapBucket,
  );
  const mcapCr = priceItem?.market_cap_cr ?? null;

  const niftyHistory = macro?.series?.["^NSEI"]?.history_1y;
  const betaInfo = useMemo(
    () => computeBetaVsNifty(priceItem?.history_1y, niftyHistory),
    [priceItem?.history_1y, niftyHistory],
  );
  const mom6m = useMemo(() => computeMomentum6m(priceItem?.history_1y), [priceItem?.history_1y]);

  const conviction = useMemo(
    () =>
      scoreStockConviction({
        ticker,
        priceItem,
        forecast,
        articles: stockNews,
        marketCapBucket: resolvedMcap,
        weights: convictionWeights,
      }),
    [ticker, priceItem, forecast, stockNews, resolvedMcap, convictionWeights],
  );

  const tickerFactors = useMemo(
    () => resolveTickerFactors(ticker, sector, factorMap, factorOverrides),
    [ticker, sector, factorMap, factorOverrides],
  );

  const peerCorr = useMemo(() => {
    const compareUniverse =
      holdings.length > 1
        ? holdings.map((h) => h.ticker.toUpperCase())
        : allTickers.slice(0, 12);
    if (!compareUniverse.includes(ticker)) compareUniverse.push(ticker);
    const { matrix } = computeCorrelationMatrix(compareUniverse, priceMap);
    const row = matrix[ticker] ?? {};
    return Object.entries(row)
      .filter(([peer, val]) => peer !== ticker && val !== null)
      .map(([peer, val]) => ({ peer, corr: val as number }))
      .sort((a, b) => Math.abs(b.corr) - Math.abs(a.corr))
      .slice(0, 6);
  }, [holdings, allTickers, ticker, priceMap]);

  const handleSaveNote = () => {
    const stamped = { ...note, updatedAt: new Date().toISOString() };
    saveStockNote(ticker, stamped);
    setNote(stamped);
    setSavedNotice(true);
  };

  const dayPct = priceItem?.day_change_pct ?? null;
  const dayTone =
    dayPct === null
      ? "text-slate-500 dark:text-[#A0AEC0]"
      : dayPct >= 0
        ? "text-emerald-600 dark:text-[#20C997]"
        : "text-red-600 dark:text-[#F06575]";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4 dark:border-[#263149]">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-[#E8EDF5]">
              {ticker}
            </h1>
            <span className="rounded-lg bg-[#1B1A45] px-2.5 py-0.5 text-xs font-medium text-[#8585F5] ring-1 ring-[#8585F5]/30 num-tabular">
              Conviction {conviction.totalScore}/100
            </span>
            {displayName || mcapCr !== null || sector !== "Unclassified" ? (
              <span className="text-sm font-normal text-slate-500 dark:text-[#A0AEC0]">
                {displayName ? `${displayName} · ` : ""}
                {sector} ({resolvedMcap}
                {mcapCr !== null
                  ? ` · ₹${Math.round(mcapCr).toLocaleString("en-IN")} Cr`
                  : ""}
                )
              </span>
            ) : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-xs num-tabular">
            <span className="text-slate-600 dark:text-[#A0AEC0]">
              LTP:{" "}
              <strong className="font-semibold text-slate-900 dark:text-[#E8EDF5]">
                {formatInr(priceItem?.ltp, "exact", priceItem?.reason ?? "no snapshot")}
              </strong>
            </span>
            <span className={`font-semibold ${dayTone}`}>1D: {formatSignedPct(dayPct)}</span>
            <span className="text-slate-500 dark:text-[#A0AEC0]">
              52W: {formatInr(priceItem?.low_52w, "exact")} – {formatInr(priceItem?.high_52w, "exact")}
            </span>
            <span title={betaInfo.reason ?? `${betaInfo.points} aligned days`} className="text-slate-500 dark:text-[#A0AEC0]">
              Beta (1Y): <strong className="font-semibold text-slate-800 dark:text-[#E8EDF5]">{betaInfo.beta ?? "n/a"}</strong>
            </span>
            <span className="text-slate-500 dark:text-[#A0AEC0]">
              6M Mom: <strong className="font-semibold text-slate-800 dark:text-[#E8EDF5]">{formatSignedPct(mom6m)}</strong>
            </span>
          </div>
        </div>

        {allTickers.length > 0 ? (
          <select
            aria-label="Switch stock"
            value={allTickers.includes(ticker) ? ticker : ""}
            onChange={(e) => {
              if (e.target.value) navigate(`/stock/${e.target.value}`);
            }}
            className="saas-input text-xs font-medium"
          >
            {!allTickers.includes(ticker) ? <option value="">{ticker}</option> : null}
            {allTickers.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {loading ? (
        <div className="text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">Loading stock intelligence...</div>
      ) : loadError ? (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3.5 text-xs font-medium text-red-600 dark:text-[#F06575]">
          Price snapshot error: {loadError}
        </div>
      ) : (
        <>
          <PriceChart ticker={ticker} history={priceItem?.history_1y ?? []} theme={theme} />

          <div className="grid gap-4 lg:grid-cols-2">
            <ConvictionCard conviction={conviction} />

            <section className="saas-card space-y-4 p-5">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  Factor Sensitivities ({sector})
                </h2>
                <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-3">
                  {(factorMap?.factors ?? []).map((f) => {
                    const weight = tickerFactors[f.key] ?? 0;
                    return (
                      <div
                        key={f.key}
                        className="saas-card-subtle px-3 py-2 num-tabular"
                      >
                        <div className="truncate text-[10px] font-medium uppercase text-slate-500 dark:text-[#A0AEC0]">
                          {f.label}
                        </div>
                        <div className="mt-0.5 text-xs font-semibold text-slate-900 dark:text-[#E8EDF5]">
                          {weight >= 0 ? `+${weight.toFixed(2)}` : weight.toFixed(2)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-slate-200 pt-3.5 dark:border-[#263149]">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  1Y Return Correlations (Peers)
                </h3>
                {peerCorr.length === 0 ? (
                  <div className="mt-2 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                    n/a (insufficient aligned daily history)
                  </div>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2 text-xs">
                    {peerCorr.map((p) => (
                      <Link
                        key={p.peer}
                        to={`/stock/${p.peer}`}
                        className={`rounded-lg border px-2.5 py-1 font-medium transition num-tabular ${
                          p.corr > 0.8
                            ? "border-[#8585F5]/30 bg-[#1B1A45] text-[#8585F5]"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-[#8585F5] hover:text-[#8585F5] dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0] dark:hover:border-[#8585F5] dark:hover:text-[#E8EDF5]"
                        }`}
                      >
                        {p.peer}: {p.corr.toFixed(2)}
                        {p.corr > 0.8 ? " (!)" : ""}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </div>

          <ForecastPanel forecast={forecast} ltp={priceItem?.ltp ?? null} />

          <section className="saas-card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3.5 dark:border-[#263149]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                    Sell-Side Broker Target Prices &amp; Research Factors ({stockReports.length})
                  </h2>
                  <span className="rounded-md bg-[#1B1A45] px-2 py-0.5 text-[10px] font-medium text-[#8585F5]">
                    Separate from Yahoo Forecasts
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] font-normal text-slate-500 dark:text-[#A0AEC0]">
                  Source: Telegram @{reports?.channel ?? "EquityResearchReportsbyMWIZ"} PDFs (last {reports?.stats?.lookback_days ?? 90} days) · Distinct from Yahoo Finance consensus in 3-Year Forecast above.
                </p>
              </div>
              <Link to="/reports" className="text-xs font-medium text-[#8585F5] hover:text-[#9292FF] hover:underline">
                Open Research PDFs →
              </Link>
            </div>

            {stockReports.length === 0 ? (
              <div className="px-5 py-4 text-xs text-slate-500 dark:text-[#A0AEC0]">
                {reports?.reason
                  ? `No broker PDFs loaded (${reports.reason}).`
                  : `No sell-side PDF reports matched ${ticker} in the last ${reports?.stats?.lookback_days ?? 90} days.`}
              </div>
            ) : (
              <div className="space-y-4 p-5">
                <div className="grid gap-3 sm:grid-cols-4">
                  <div className="saas-card-subtle p-3">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
                      Avg Broker PDF Target Price
                    </div>
                    <div className="mt-1 text-base font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                      {reportStats.avgTp !== null ? formatInr(reportStats.avgTp, "exact") : "n/a"}
                      {reportStats.avgUpside !== null ? (
                        <span
                          className={`ml-1.5 text-xs ${
                            reportStats.avgUpside >= 0
                              ? "text-emerald-600 dark:text-[#20C997]"
                              : "text-red-600 dark:text-[#F06575]"
                          }`}
                        >
                          ({formatSignedPct(reportStats.avgUpside)})
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-[#A0AEC0]">
                      Source: {reportStats.tpCount} broker PDF{reportStats.tpCount === 1 ? "" : "s"}
                    </div>
                  </div>

                  <div className="saas-card-subtle p-3">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
                      Broker TP Range
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                      {reportStats.minTp !== null && reportStats.maxTp !== null
                        ? `${formatInr(reportStats.minTp, "exact")} – ${formatInr(reportStats.maxTp, "exact")}`
                        : "n/a"}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-[#A0AEC0]">
                      Low to high across reports
                    </div>
                  </div>

                  <div className="saas-card-subtle p-3">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
                      Broker Rating Mix
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                      {reportStats.buy} Buy · {reportStats.hold} Hold · {reportStats.sell} Sell
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-[#A0AEC0]">
                      Source: Individual sell-side notes
                    </div>
                  </div>

                  <div className="saas-card-subtle p-3">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:text-[#A0AEC0]">
                      Yahoo Forecast TP (Compare)
                    </div>
                    <div className="mt-1 text-sm font-semibold text-slate-700 dark:text-[#CBD5E1] num-tabular">
                      {reportStats.yahooTp !== null ? formatInr(reportStats.yahooTp, "exact") : "n/a"}
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-[#A0AEC0]">
                      Source: {forecast?.source ?? "forecasts.json"} (Separate)
                    </div>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-[#263149]">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-medium uppercase tracking-wider text-slate-500 dark:border-[#263149] dark:bg-[#182238] dark:text-[#A0AEC0]">
                        <th className="px-3 py-2">Source (Broker · Date)</th>
                        <th className="px-3 py-2">Rating</th>
                        <th className="px-3 py-2 text-right">Target Price</th>
                        <th className="px-3 py-2 text-right">Upside vs LTP</th>
                        <th className="px-3 py-2">Valuation / Key Factors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-[#263149]">
                      {stockReports.map((r) => {
                        const upside =
                          typeof r.target_price === "number" &&
                          typeof priceItem?.ltp === "number" &&
                          priceItem.ltp > 0
                            ? ((r.target_price - priceItem.ltp) / priceItem.ltp) * 100
                            : null;
                        const factorNote =
                          r.valuation_basis ||
                          r.financial_highlights?.[0] ||
                          r.key_points[0] ||
                          r.summary;
                        return (
                          <tr key={`tbl-${r.id}`} className="hover:bg-slate-50 dark:hover:bg-[#182238]/60">
                            <td className="px-3 py-2">
                              <div className="font-semibold text-slate-900 dark:text-[#E8EDF5]">
                                {r.broker || "Sell-side broker"}
                              </div>
                              <div className="text-[10px] text-slate-500 dark:text-[#A0AEC0] num-tabular">
                                {r.report_date} · Telegram @{reports?.channel ?? "EquityResearchReportsbyMWIZ"}
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <span className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${ratingBadgeClass(r.rating)}`}>
                                {r.rating || "NOT RATED"}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-semibold text-slate-900 dark:text-[#E8EDF5] num-tabular">
                              {typeof r.target_price === "number" ? formatInr(r.target_price, "exact") : "n/a"}
                            </td>
                            <td
                              className={`px-3 py-2 text-right font-semibold num-tabular ${
                                upside === null
                                  ? "text-slate-500 dark:text-[#A0AEC0]"
                                  : upside >= 0
                                    ? "text-emerald-600 dark:text-[#20C997]"
                                    : "text-red-600 dark:text-[#F06575]"
                              }`}
                            >
                              {upside !== null ? formatSignedPct(upside) : "n/a"}
                            </td>
                            <td className="px-3 py-2 text-[11px] text-slate-600 dark:text-[#CBD5E1]">
                              {factorNote}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {stockReports.some(
                  (r) =>
                    (r.financial_highlights?.length ?? 0) > 0 ||
                    r.catalysts.length > 0 ||
                    r.risks.length > 0,
                ) ? (
                  <div className="grid gap-3 md:grid-cols-3">
                    <div className="saas-card-subtle p-3 text-xs">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-[#A0AEC0]">
                        Financial &amp; Valuation Factors
                      </div>
                      <ul className="mt-2 space-y-1.5 text-[11px] text-slate-700 dark:text-[#CBD5E1]">
                        {stockReports
                          .flatMap((r) =>
                            (r.financial_highlights ?? []).map((item) => ({
                              item,
                              src: `${r.broker} (${r.report_date})`,
                            })),
                          )
                          .slice(0, 6)
                          .map((entry, idx) => (
                            <li key={idx}>
                              • {entry.item}{" "}
                              <span className="text-[10px] text-slate-400 dark:text-[#8E9BB0]">
                                — Source: {entry.src}
                              </span>
                            </li>
                          ))}
                      </ul>
                    </div>

                    <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs dark:border-[#176B50]/60 dark:bg-[#10251F]/60">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-[#20C997]">
                        Broker-Cited Catalysts
                      </div>
                      <ul className="mt-2 space-y-1.5 text-[11px] text-slate-700 dark:text-[#E8EDF5]">
                        {stockReports
                          .flatMap((r) =>
                            r.catalysts.map((item) => ({
                              item,
                              src: `${r.broker} (${r.report_date})`,
                            })),
                          )
                          .slice(0, 6)
                          .map((entry, idx) => (
                            <li key={idx}>
                              • {entry.item}{" "}
                              <span className="text-[10px] text-slate-500 dark:text-[#A0AEC0]">
                                — Source: {entry.src}
                              </span>
                            </li>
                          ))}
                      </ul>
                    </div>

                    <div className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-xs dark:border-[#713047]/60 dark:bg-[#29151E]/60">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-[#F06575]">
                        Broker-Cited Risks
                      </div>
                      <ul className="mt-2 space-y-1.5 text-[11px] text-slate-700 dark:text-[#E8EDF5]">
                        {stockReports
                          .flatMap((r) =>
                            r.risks.map((item) => ({
                              item,
                              src: `${r.broker} (${r.report_date})`,
                            })),
                          )
                          .slice(0, 6)
                          .map((entry, idx) => (
                            <li key={idx}>
                              • {entry.item}{" "}
                              <span className="text-[10px] text-slate-500 dark:text-[#A0AEC0]">
                                — Source: {entry.src}
                              </span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  </div>
                ) : null}

                <div className="space-y-3">
                  <div className="text-xs font-semibold text-slate-900 dark:text-[#E8EDF5]">
                    Report Summaries &amp; Detailed Insights
                  </div>
                  {stockReports.map((r) => (
                    <StockReportCard
                      key={r.id}
                      report={r}
                      ltp={priceItem?.ltp ?? null}
                      channel={reports?.channel ?? "EquityResearchReportsbyMWIZ"}
                      showTickers={false}
                    />
                  ))}
                </div>
              </div>
            )}
          </section>

          <section className="saas-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                  Research Thesis &amp; Catalyst Checklist (GAMMA PI · localStorage)
                </h2>
                <p className="mt-1 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                  Record your variant view vs consensus, ≥5% EBIT materiality driver, timed catalyst, and exit guardrail.
                </p>
              </div>
              <button
                type="button"
                onClick={handleSaveNote}
                className="saas-btn-primary"
              >
                {savedNotice ? "Saved ✓" : "Save Note"}
              </button>
            </div>

            <div className="mt-4 grid gap-3.5 sm:grid-cols-2">
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  1. Variant View vs Consensus (FaVeS)
                </span>
                <textarea
                  rows={2}
                  value={note.variantView}
                  onChange={(e) => setNote({ ...note, variantView: e.target.value })}
                  placeholder="Where is consensus wrong, and why?"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  2. Critical Factor Materiality (EPIC ≥5% EBIT)
                </span>
                <textarea
                  rows={2}
                  value={note.materiality}
                  onChange={(e) => setNote({ ...note, materiality: e.target.value })}
                  placeholder="Pricing / Cost / Volume driver & quantified EPS impact"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  3. Timed Catalyst (6–18M Window)
                </span>
                <textarea
                  rows={2}
                  value={note.catalyst}
                  onChange={(e) => setNote({ ...note, catalyst: e.target.value })}
                  placeholder="Exact quarter/event when the market recognizes the variance"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
              <label className="space-y-1.5 text-xs">
                <span className="font-medium text-slate-600 dark:text-[#A0AEC0]">
                  4. Valuation Sanity &amp; Exit Trigger
                </span>
                <textarea
                  rows={2}
                  value={note.valuationSanity}
                  onChange={(e) => setNote({ ...note, valuationSanity: e.target.value })}
                  placeholder="Base/Upside/Downside range & what invalidates the thesis"
                  className="saas-input w-full p-2.5 text-xs"
                />
              </label>
            </div>
          </section>

          <section className="saas-card p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-[#E8EDF5]">
                Recent Tagged News ({stockNews.length})
              </h2>
              <Link to="/news" className="text-xs font-medium text-[#8585F5] hover:text-[#9292FF] hover:underline">
                Open News Feed →
              </Link>
            </div>
            {stockNews.length === 0 ? (
              <div className="mt-2.5 text-xs font-normal text-slate-500 dark:text-[#A0AEC0]">
                No recent 14-day articles tagged to {ticker}.
              </div>
            ) : (
              <ul className="mt-3 divide-y divide-slate-200 text-xs dark:divide-[#263149]">
                {stockNews.map((art) => (
                  <li key={art.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <a
                      href={art.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-slate-900 transition-colors hover:text-[#8585F5] hover:underline dark:text-[#E8EDF5] dark:hover:text-[#9292FF]"
                    >
                      {art.title}
                    </a>
                    <span className="font-normal text-[11px] text-slate-500 dark:text-[#A0AEC0]">
                      {art.event_type} · {formatIstTimestamp(art.published_at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <AskStockPanel
            ticker={ticker}
            publicContext={{
              ticker,
              sector,
              ltp: priceItem?.ltp ?? null,
              day_change_pct: dayPct,
              beta_1y: betaInfo.beta,
              momentum_6m_pct: mom6m,
              conviction_score: conviction.totalScore,
              forecast,
              factors: tickerFactors,
              recent_news: stockNews.map((a) => ({
                id: a.id,
                title: a.title,
                event_type: a.event_type,
                sentiment: a.sentiment,
                published_at: a.published_at,
              })),
              sell_side_reports: stockReports.map((r) => ({
                id: r.id,
                source: `${r.broker} (${r.report_date}) via Telegram @${reports?.channel ?? "EquityResearchReportsbyMWIZ"}`,
                filename: r.filename,
                broker: r.broker,
                rating: r.rating,
                target_price: r.target_price,
                valuation_basis: r.valuation_basis ?? "",
                financial_highlights: r.financial_highlights ?? [],
                catalysts: r.catalysts,
                risks: r.risks,
                report_date: r.report_date,
                summary: r.summary,
                detailed_summary: r.detailed_summary ?? r.summary,
              })),
            }}
          />
        </>
      )}
    </div>
  );
}
